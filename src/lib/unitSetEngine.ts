/**
 * Update 2 Des 2026 — Unit Set di Detail Unit.
 * SKU bertipe Set (is_set) punya teks "Isi Kelengkapan Set", misal "1x Mesin Bor, 2x Baterai, 1x Charger".
 * Teks itu dipecah menjadi daftar barang per unit (2x Baterai → Baterai 1, Baterai 2) dan setiap barang
 * punya status sendiri (Sehat / Rusak / Servis / Dibuang) yang disimpan di AssetUnit.set_item_status.
 * Barang di dalam set TIDAK menjadi SKU / unit sendiri, jadi daftar SKU Aset tetap bersih.
 * Disimpan lewat Dexie (offline-first) sehingga ikut sinkron lewat sync_records — tidak perlu SQL.
 */
import { db } from './dexieDb';
import { assertRole, getActiveUser, isTransitLocation, normalizeLocation } from './inventoryEngine';
import type { AppDatabaseSnapshot, AssetRecord, AssetUnit, UnitSetItemLog, UnitSetItemStatus } from '@/types/database';

export const UNIT_SET_STATUSES: UnitSetItemStatus[] = ['Sehat', 'Rusak', 'Servis', 'Dibuang'];
const MAX_EXPAND = 20; // "50x Mata Bor" tidak dipecah jadi 50 baris
const MAX_LOG = 50;

export interface UnitSetItem {
  key: string; // stabil: nama dinormalkan + urutan, misal "baterai#2"
  label: string; // "Baterai 2"
  name: string; // "Baterai"
  qty: number; // qty di baris ini (1 kecuali barang qty besar yang tidak dipecah)
  unit_id: string | null; // terisi bila barang ini unit Consumable yang dimasukkan ke set (link ke Detail Unit)
  status: UnitSetItemStatus;
  updated_at: string | null;
  updated_by: string | null;
}

interface ParsedPart {
  name: string;
  qty: number;
}

/** "2x Baterai" / "2 Baterai" / "Baterai x2" / "Baterai (2)" / "Charger" → { name, qty }. */
function parsePart(raw: string): ParsedPart | null {
  let t = raw.replace(/^[\s\-•*·]+/, '').trim();
  if (!t) return null;
  let qty = 1;
  let m = t.match(/^(\d+)\s*(?:x|×|pcs|buah|bh|unit|pc)?\.?\s+(.+)$/i) || t.match(/^(\d+)\s*[x×]\s*(.+)$/i);
  if (m) {
    qty = Number(m[1]);
    t = m[2].trim();
  } else {
    m = t.match(/^(.+?)\s*(?:[x×]\s*(\d+)|\((\d+)\))$/i);
    if (m) {
      qty = Number(m[2] || m[3]);
      t = m[1].trim();
    }
  }
  if (!t) return null;
  return { name: t, qty: Number.isFinite(qty) && qty > 0 ? qty : 1 };
}

export function parseSetContents(text: string | null | undefined): ParsedPart[] {
  if (!text) return [];
  return text
    .split(/[,;\n]+/)
    .map(parsePart)
    .filter((p): p is ParsedPart => Boolean(p));
}

function normKey(name: string) {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Daftar barang Unit Set untuk satu unit, lengkap dengan status masing-masing. */
export function getUnitSetItems(
  sku: AssetRecord | null | undefined,
  unit: AssetUnit,
  snapshot?: AppDatabaseSnapshot | null
): UnitSetItem[] {
  const attached = snapshot ? getAttachedUnits(snapshot, unit.unit_id) : [];
  if (!sku?.is_set && attached.length === 0) return [];
  const parts = sku?.is_set ? parseSetContents(sku.set_contents) : [];
  const states = unit.set_item_status || {};
  const seen = new Map<string, number>();
  const out: UnitSetItem[] = [];
  for (const p of parts) {
    const base = normKey(p.name);
    const expand = p.qty <= MAX_EXPAND ? p.qty : 1;
    const totalSame = parts.filter((x) => normKey(x.name) === base).reduce((s, x) => s + (x.qty <= MAX_EXPAND ? x.qty : 1), 0);
    for (let i = 0; i < expand; i++) {
      const n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      const key = `${base}#${n}`;
      const st = states[key];
      out.push({
        key,
        name: p.name,
        label: p.qty > MAX_EXPAND ? `${p.qty}x ${p.name}` : totalSame > 1 ? `${p.name} ${n}` : p.name,
        qty: p.qty <= MAX_EXPAND ? 1 : p.qty,
        unit_id: null,
        status: st?.status || 'Sehat',
        updated_at: st?.updated_at || null,
        updated_by: st?.updated_by || null,
      });
    }
  }
  for (const child of attached) {
    const key = `unit:${child.unit_id}`;
    const st = states[key];
    const childSku = snapshot?.assets.find((a) => a.asset_id === child.asset_id);
    out.push({
      key,
      name: childSku?.asset_name || child.asset_id,
      label: `${childSku?.asset_name || child.asset_id}${childSku?.size ? ` ${childSku.size}` : ''}`,
      qty: 1,
      unit_id: child.unit_id,
      status: st?.status || 'Sehat',
      updated_at: st?.updated_at || null,
      updated_by: st?.updated_by || null,
    });
  }
  return out;
}

export function summarizeUnitSet(items: UnitSetItem[]) {
  const count: Record<UnitSetItemStatus, number> = { Sehat: 0, Rusak: 0, Servis: 0, Dibuang: 0 };
  for (const it of items) count[it.status] += 1;
  return count;
}

/** Ubah status satu barang di Unit Set (Owner / Admin Gudang). */
export async function updateUnitSetItemStatus(
  snapshot: AppDatabaseSnapshot,
  unitId: string,
  itemKey: string,
  status: UnitSetItemStatus
): Promise<void> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Ubah status Unit Set');
  if (!UNIT_SET_STATUSES.includes(status)) throw new Error('Status Unit Set tidak dikenal.');
  const unit = snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit) throw new Error('Unit aset tidak ditemukan.');
  if (['Dibuang', 'Hilang'].includes(unit.condition_status)) {
    throw new Error(`Unit ${unit.unit_id} berstatus ${unit.condition_status}; status isi set tidak bisa diubah.`);
  }
  const sku = snapshot.assets.find((a) => a.asset_id === unit.asset_id);
  const item = getUnitSetItems(sku, unit, snapshot).find((i) => i.key === itemKey);
  if (!item) throw new Error('Barang Unit Set tidak ditemukan. Cek Isi Kelengkapan Set di SKU induk.');
  if (item.status === status) return;
  const now = new Date().toISOString();
  const log: UnitSetItemLog = { key: itemKey, label: item.label, from: item.status, to: status, at: now, by: user!.user_id };
  await db.asset_units.update(unitId, {
    set_item_status: { ...(unit.set_item_status || {}), [itemKey]: { status, updated_at: now, updated_by: user!.user_id } },
    set_item_log: [log, ...(unit.set_item_log || [])].slice(0, MAX_LOG),
    updated_at: now,
  });
}

// ============================================================================
// UNIT CONSUMABLE MASUK KE UNIT SET (misal Mata Bor baru → Unit Set Mesin Drill)
// ============================================================================

/** Kategori Consumable (default "Consumable & Aksesoris Kerja") — boleh dimasukkan ke Unit Set unit lain. */
export function isConsumableCategory(category: string | null | undefined): boolean {
  return /consum|habis pakai/i.test(category || '');
}

/** Unit Consumable yang sudah dimasukkan ke Unit Set milik unit induk. */
export function getAttachedUnits(snapshot: AppDatabaseSnapshot, parentUnitId: string): AssetUnit[] {
  return snapshot.asset_units.filter((u) => u.parent_set_unit_id === parentUnitId && !u.is_archived);
}

export function getParentSetUnit(snapshot: AppDatabaseSnapshot, unit: AssetUnit): AssetUnit | null {
  if (!unit.parent_set_unit_id) return null;
  return snapshot.asset_units.find((u) => u.unit_id === unit.parent_set_unit_id) || null;
}

/** Unit induk yang bisa menerima barang Consumable: SKU bertipe Set, aktif, tidak dalam perjalanan. */
export function getSetParentCandidates(snapshot: AppDatabaseSnapshot): Array<{ unit: AssetUnit; sku: AssetRecord }> {
  const out: Array<{ unit: AssetUnit; sku: AssetRecord }> = [];
  for (const u of snapshot.asset_units) {
    if (u.is_archived || u.parent_set_unit_id || ['Dibuang', 'Hilang'].includes(u.condition_status)) continue;
    if (isTransitLocation(u.current_location)) continue;
    const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
    if (!sku || sku.is_archived || !sku.is_set) continue;
    out.push({ unit: u, sku });
  }
  return out.sort((a, b) => a.sku.asset_name.localeCompare(b.sku.asset_name) || a.unit.unit_id.localeCompare(b.unit.unit_id));
}

export function describeParentOption(unit: AssetUnit, sku: AssetRecord): string {
  return `${sku.asset_name} · ${unit.unit_id} · ${normalizeLocation(unit.current_location)}`;
}

function setLog(parent: AssetUnit, entry: UnitSetItemLog) {
  return [entry, ...(parent.set_item_log || [])].slice(0, MAX_LOG);
}

/** Masukkan unit Consumable ke Unit Set unit induk (dipanggil setelah unit dibuat di lokasi yang sama). */
export async function attachUnitsToSet(snapshot: AppDatabaseSnapshot, unitIds: string[], parentUnitId: string): Promise<void> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Masukkan ke Unit Set');
  const parent = snapshot.asset_units.find((u) => u.unit_id === parentUnitId);
  if (!parent) throw new Error('Unit induk (Unit Set) tidak ditemukan.');
  if (unitIds.includes(parentUnitId)) throw new Error('Unit tidak bisa dimasukkan ke set miliknya sendiri.');
  const now = new Date().toISOString();
  const fresh = await db.asset_units.get(parentUnitId);
  let log = fresh?.set_item_log || parent.set_item_log || [];
  const statusMap = { ...(fresh?.set_item_status || parent.set_item_status || {}) };
  await db.transaction('rw', [db.asset_units], async () => {
    for (const id of unitIds) {
      await db.asset_units.update(id, { parent_set_unit_id: parentUnitId, updated_at: now });
      statusMap[`unit:${id}`] = { status: 'Sehat', updated_at: now, updated_by: user!.user_id };
      log = setLog({ ...parent, set_item_log: log }, { key: `unit:${id}`, label: `${id} masuk Unit Set`, from: 'Sehat', to: 'Sehat', at: now, by: user!.user_id });
    }
    await db.asset_units.update(parentUnitId, { set_item_status: statusMap, set_item_log: log, updated_at: now });
  });
}

/** Keluarkan unit Consumable dari Unit Set (unit kembali tampil sendiri di SKU Aset). */
export async function detachUnitFromSet(snapshot: AppDatabaseSnapshot, unitId: string): Promise<void> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Keluarkan dari Unit Set');
  const unit = snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit?.parent_set_unit_id) throw new Error('Unit ini tidak berada di Unit Set.');
  const parent = snapshot.asset_units.find((u) => u.unit_id === unit.parent_set_unit_id);
  const now = new Date().toISOString();
  await db.transaction('rw', [db.asset_units], async () => {
    await db.asset_units.update(unitId, { parent_set_unit_id: null, updated_at: now });
    if (parent) {
      const statusMap = { ...(parent.set_item_status || {}) };
      const prev = statusMap[`unit:${unitId}`]?.status || 'Sehat';
      delete statusMap[`unit:${unitId}`];
      await db.asset_units.update(parent.unit_id, {
        set_item_status: statusMap,
        set_item_log: setLog(parent, { key: `unit:${unitId}`, label: `${unitId} keluar dari Unit Set`, from: prev, to: prev, at: now, by: user!.user_id }),
        updated_at: now,
      });
    }
  });
}
