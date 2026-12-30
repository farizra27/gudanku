/**
 * Update 2 Des 2026 — Unit Set di Detail Unit.
 * SKU bertipe Set (is_set) punya teks "Isi Kelengkapan Set", misal "1x Mesin Bor, 2x Baterai, 1x Charger".
 * Teks itu dipecah menjadi daftar barang per unit (2x Baterai → Baterai 1, Baterai 2) dan setiap barang
 * punya status sendiri (Sehat / Rusak / Servis / Dibuang) yang disimpan di AssetUnit.set_item_status.
 * Barang di dalam set TIDAK menjadi SKU / unit sendiri, jadi daftar SKU Aset tetap bersih.
 * Disimpan lewat Dexie (offline-first) sehingga ikut sinkron lewat sync_records — tidak perlu SQL.
 */
import { db } from './dexieDb';
import { assertRole, createAssetWithUnits, getActiveUser, isTransitLocation, normalizeLocation } from './inventoryEngine';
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
  const removed = new Set(unit.set_removed_keys || []);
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
      if (removed.has(key)) continue; // sudah dilepas dari induk ini → jadi unit aset sendiri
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

/**
 * Update 2 Des 2026 15:15: cari unit induk untuk toggle "Masukkan ke Unit Set" di Tambah Aset.
 * Urutan: nama cocok dengan kata kunci → lokasi sama dengan lokasi barang baru → nama A-Z. Tanpa kata kunci: 5 teratas.
 */
export function searchSetParents(
  snapshot: AppDatabaseSnapshot,
  q: string,
  opts: { location?: string | null; limit?: number } = {}
): Array<{ unit: AssetUnit; sku: AssetRecord; sameLocation: boolean }> {
  const query = q.trim().toLowerCase();
  const loc = opts.location ? normalizeLocation(opts.location) : null;
  return getSetParentCandidates(snapshot)
    .map((c) => {
      const name = c.sku.asset_name.toLowerCase();
      const hay = `${name} ${c.sku.size || ''} ${c.unit.unit_id} ${c.unit.serial_number || ''} ${normalizeLocation(c.unit.current_location)}`.toLowerCase();
      const nameHit = query ? (name.startsWith(query) ? 3 : name.includes(query) ? 2 : hay.includes(query) ? 1 : 0) : 0;
      const sameLocation = Boolean(loc && normalizeLocation(c.unit.current_location) === loc);
      return { ...c, sameLocation, nameHit };
    })
    .filter((c) => !query || c.nameHit > 0)
    .sort((a, b) => b.nameHit - a.nameHit || Number(b.sameLocation) - Number(a.sameLocation) || a.sku.asset_name.localeCompare(b.sku.asset_name))
    .slice(0, opts.limit ?? 5)
    .map(({ unit, sku, sameLocation }) => ({ unit, sku, sameLocation }));
}

/** Unit Consumable yang sudah dimasukkan ke Unit Set milik unit induk. */
export function getAttachedUnits(snapshot: AppDatabaseSnapshot, parentUnitId: string): AssetUnit[] {
  return snapshot.asset_units.filter((u) => u.parent_set_unit_id === parentUnitId && !u.is_archived);
}

export function getParentSetUnit(snapshot: AppDatabaseSnapshot, unit: AssetUnit): AssetUnit | null {
  if (!unit.parent_set_unit_id) return null;
  return snapshot.asset_units.find((u) => u.unit_id === unit.parent_set_unit_id) || null;
}

/** Update 2 Des 2026 12:51: hanya unit kategori Alat Berat dan Mesin & Power Tools yang bisa menjadi induk. */
export function isParentEligibleCategory(category: string | null | undefined): boolean {
  return /alat berat|mesin|power ?tool/i.test(category || '');
}

function skuOf(snapshot: AppDatabaseSnapshot, unit: AssetUnit) {
  return snapshot.assets.find((a) => a.asset_id === unit.asset_id) || null;
}

function isActiveUnit(u: AssetUnit) {
  return !u.is_archived && !['Dibuang', 'Hilang'].includes(u.condition_status) && !isTransitLocation(u.current_location);
}

/** Unit punya Unit Set bila ada unit lain yang terpasang, atau SKU-nya bertipe Set dengan isi kelengkapan. */
export function unitHasSet(snapshot: AppDatabaseSnapshot, unit: AssetUnit): boolean {
  return getAttachedUnits(snapshot, unit.unit_id).length > 0 || getUnitSetItems(skuOf(snapshot, unit), unit, snapshot).length > 0;
}

/**
 * Unit induk yang bisa dipilih: kategori Alat Berat / Mesin & Power Tools, aktif, tidak dalam perjalanan,
 * bukan bagian dari set lain. `sameLocationAs` membatasi ke lokasi yang sama (Pindah Induk / pasang unit lama).
 */
export function getSetParentCandidates(
  snapshot: AppDatabaseSnapshot,
  opts: { excludeUnitIds?: string[]; sameLocationAs?: string | null } = {}
): Array<{ unit: AssetUnit; sku: AssetRecord }> {
  const out: Array<{ unit: AssetUnit; sku: AssetRecord }> = [];
  const loc = opts.sameLocationAs ? normalizeLocation(opts.sameLocationAs) : null;
  for (const u of snapshot.asset_units) {
    if (!isActiveUnit(u) || u.parent_set_unit_id) continue;
    if (opts.excludeUnitIds?.includes(u.unit_id)) continue;
    if (loc && normalizeLocation(u.current_location) !== loc) continue;
    const sku = skuOf(snapshot, u);
    if (!sku || sku.is_archived || !isParentEligibleCategory(sku.category)) continue;
    out.push({ unit: u, sku });
  }
  return out.sort((a, b) => a.sku.asset_name.localeCompare(b.sku.asset_name) || a.unit.unit_id.localeCompare(b.unit.unit_id));
}

export function describeParentOption(unit: AssetUnit, sku: AssetRecord): string {
  return `${sku.asset_name} · ${unit.unit_id} · ${normalizeLocation(unit.current_location)}`;
}

function nameWords(s: string) {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
}

function similarity(a: string, b: string) {
  const wa = new Set(nameWords(a));
  return nameWords(b).filter((w) => wa.has(w)).length;
}

/**
 * Unit yang bisa dimasukkan ke Unit Set induk (Tambah / Edit Unit Set): unit mandiri di lokasi yang sama,
 * bukan induk yang punya set sendiri. Diurutkan: pernah lepas dari induk ini → Consumable → nama mirip.
 */
export function getAttachCandidates(snapshot: AppDatabaseSnapshot, parent: AssetUnit): Array<{ unit: AssetUnit; sku: AssetRecord | null; hint: string | null }> {
  const parentSku = skuOf(snapshot, parent);
  const loc = normalizeLocation(parent.current_location);
  const parentIds = new Set(snapshot.asset_units.map((u) => u.parent_set_unit_id).filter(Boolean) as string[]);
  return snapshot.asset_units
    .filter((u) => u.unit_id !== parent.unit_id && u.asset_id !== parent.asset_id && isActiveUnit(u) && !u.parent_set_unit_id && !parentIds.has(u.unit_id))
    .filter((u) => normalizeLocation(u.current_location) === loc)
    // Update 2 Des 2026 15:15: hanya Aset kategori Consumables yang bisa dimasukkan lewat Edit Unit Set
    .filter((u) => isConsumableCategory(skuOf(snapshot, u)?.category))
    .map((u) => {
      const sku = skuOf(snapshot, u);
      const fromHere = u.set_detached_from === parent.unit_id;
      const cons = isConsumableCategory(sku?.category);
      const sim = similarity(parentSku?.asset_name || '', sku?.asset_name || '');
      const score = (fromHere ? 100 : 0) + (cons ? 10 : 0) + sim;
      const hint = fromHere ? 'Pernah di set ini' : sim > 0 ? 'Nama mirip' : null;
      return { unit: u, sku, hint, score };
    })
    .sort((a, b) => b.score - a.score || (a.sku?.asset_name || '').localeCompare(b.sku?.asset_name || ''))
    .map(({ unit, sku, hint }) => ({ unit, sku, hint }));
}

/** Saran induk untuk unit yang lepas dari set: induk lama dulu, lalu lokasi sama, lalu nama mirip. */
export function suggestParentsFor(snapshot: AppDatabaseSnapshot, unit: AssetUnit, limit = 5) {
  const sku = skuOf(snapshot, unit);
  const loc = normalizeLocation(unit.current_location);
  return getSetParentCandidates(snapshot, { excludeUnitIds: [unit.unit_id] })
    .map((c) => {
      const same = normalizeLocation(c.unit.current_location) === loc;
      const prev = c.unit.unit_id === unit.set_detached_from;
      const score = (prev ? 100 : 0) + (same ? 20 : 0) + similarity(c.sku.asset_name, sku?.asset_name || '');
      return { ...c, sameLocation: same, previous: prev, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function setLog(parent: AssetUnit, entry: UnitSetItemLog) {
  return [entry, ...(parent.set_item_log || [])].slice(0, MAX_LOG);
}

export const DETACH_REASONS = ['Tidak butuh', 'Rusak', 'Hilang'] as const;

/** Masukkan unit ke Unit Set unit induk. Unit lama hanya boleh dari lokasi yang sama dengan induk. */
export async function attachUnitsToSet(snapshot: AppDatabaseSnapshot, unitIds: string[], parentUnitId: string): Promise<void> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Masukkan ke Unit Set');
  const parent = (await db.asset_units.get(parentUnitId)) || snapshot.asset_units.find((u) => u.unit_id === parentUnitId);
  if (!parent) throw new Error('Unit induk tidak ditemukan.');
  if (unitIds.includes(parentUnitId)) throw new Error('Unit tidak bisa dimasukkan ke set miliknya sendiri.');
  const parentSku = skuOf(snapshot, parent);
  if (!isParentEligibleCategory(parentSku?.category)) {
    throw new Error('Induk Unit Set hanya untuk unit kategori Alat Berat atau Mesin & Power Tools.');
  }
  if (parent.parent_set_unit_id) throw new Error('Unit induk sedang berada di Unit Set unit lain.');
  const now = new Date().toISOString();
  let log = parent.set_item_log || [];
  const statusMap = { ...(parent.set_item_status || {}) };
  await db.transaction('rw', [db.asset_units], async () => {
    for (const id of unitIds) {
      const child = (await db.asset_units.get(id)) || snapshot.asset_units.find((u) => u.unit_id === id);
      if (!child) throw new Error(`Unit ${id} tidak ditemukan.`);
      if (snapshot.asset_units.some((u) => u.parent_set_unit_id === id)) {
        throw new Error(`${id} punya Unit Set sendiri, tidak bisa dimasukkan ke set lain.`);
      }
      await db.asset_units.update(id, {
        parent_set_unit_id: parentUnitId,
        set_detached_from: null,
        set_detached_reason: null,
        set_detached_at: null,
        // ikut lokasi induk (unit baru dibuat di lokasi induk; unit lama dipilih dari lokasi yang sama)
        current_location: parent.current_location,
        warehouse_id: parent.warehouse_id ?? null,
        updated_at: now,
      });
      statusMap[`unit:${id}`] = { status: 'Sehat', updated_at: now, updated_by: user!.user_id };
      log = setLog({ ...parent, set_item_log: log }, { key: `unit:${id}`, label: `${id} masuk Unit Set`, from: 'Sehat', to: 'Sehat', at: now, by: user!.user_id });
    }
    await db.asset_units.update(parentUnitId, { set_item_status: statusMap, set_item_log: log, updated_at: now });
  });
}

/**
 * Lepas Induk: unit keluar dari Unit Set dan berdiri sendiri di SKU-nya. Alasan (Tidak butuh / Rusak / Hilang / lainnya)
 * dicatat di unit & riwayat induk; unit mendapat saran induk lain di Detail Unit.
 */
export async function detachUnitFromSet(snapshot: AppDatabaseSnapshot, unitId: string, reason = 'Tidak butuh'): Promise<void> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG', 'MANDOR'], 'Lepas Induk Unit Set');
  const unit = (await db.asset_units.get(unitId)) || snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit?.parent_set_unit_id) throw new Error('Unit ini tidak berada di Unit Set.');
  const parent = (await db.asset_units.get(unit.parent_set_unit_id)) || snapshot.asset_units.find((u) => u.unit_id === unit.parent_set_unit_id);
  const why = reason.trim() || 'Tidak butuh';
  const now = new Date().toISOString();
  await db.transaction('rw', [db.asset_units], async () => {
    await db.asset_units.update(unitId, {
      parent_set_unit_id: null,
      set_detached_from: unit.parent_set_unit_id,
      set_detached_reason: why,
      set_detached_at: now,
      updated_at: now,
    });
    if (parent) {
      const statusMap = { ...(parent.set_item_status || {}) };
      const prev = statusMap[`unit:${unitId}`]?.status || 'Sehat';
      delete statusMap[`unit:${unitId}`];
      await db.asset_units.update(parent.unit_id, {
        set_item_status: statusMap,
        set_item_log: setLog(parent, { key: `unit:${unitId}`, label: `${unitId} lepas induk (${why})`, from: prev, to: prev, at: now, by: user!.user_id }),
        updated_at: now,
      });
    }
  });
}

/**
 * Update 2 Des 2026 15:15: Lepas Induk untuk barang dari teks Isi Kelengkapan Set (misal Kabel Massa di Mesin Las).
 * Barang itu menjadi unit aset sendiri (1 ID) dengan SKU sendiri kategori Consumables di lokasi induk.
 * Bila barang bernama sama pernah dilepas lebih dulu, unit barunya masuk ke SKU yang sama.
 * Hanya berlaku untuk unit induk ini (teks Isi Kelengkapan Set di SKU tidak berubah).
 * Bila `moveToParentId` diisi, unit baru langsung dimasukkan ke Unit Set induk lain (Pindah Induk).
 */
export async function detachTextSetItem(
  snapshot: AppDatabaseSnapshot,
  parentUnitId: string,
  itemKey: string,
  reason = 'Tidak butuh',
  moveToParentId?: string | null
): Promise<AssetUnit[]> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Lepas Induk Unit Set');
  const parent = (await db.asset_units.get(parentUnitId)) || snapshot.asset_units.find((u) => u.unit_id === parentUnitId);
  if (!parent) throw new Error('Unit induk tidak ditemukan.');
  const item = getUnitSetItems(skuOf(snapshot, parent), parent, snapshot).find((i) => i.key === itemKey);
  if (!item || item.unit_id) throw new Error('Barang Isi Kelengkapan Set tidak ditemukan.');
  if (moveToParentId && moveToParentId === parentUnitId) throw new Error('Pilih induk lain untuk Pindah Induk.');
  const why = reason.trim() || 'Tidak butuh';
  const originName = normKey(item.name);

  // SKU tujuan: SKU hasil lepas dengan nama sama → SKU Consumables bernama sama → SKU baru
  const existing =
    snapshot.assets.find((a) => !a.is_archived && a.set_origin_name === originName) ||
    snapshot.assets.find((a) => !a.is_archived && isConsumableCategory(a.category) && normKey(a.asset_name) === originName) ||
    null;
  const cats = snapshot.master_categories || [];
  const consCat =
    cats.find((c) => c.category_type === 'ASET' && isConsumableCategory(c.category_name)) ||
    cats.find((c) => isConsumableCategory(c.category_name));
  if (!existing && !consCat) throw new Error('Kategori Consumables belum ada di Master Kategori.');
  const res = await createAssetWithUnits(snapshot, {
    asset_name: existing ? existing.asset_name : item.name.trim(),
    size: existing ? existing.size : '',
    category: existing ? existing.category : consCat!.category_name,
    color: 'Standar',
    qty_total: Math.max(1, item.qty),
    purchase_date: (parent.purchase_date || new Date().toISOString()).slice(0, 10),
    purchase_price: 0,
    target_location: parent.current_location,
    existing_sku_id: existing?.asset_id || null,
    supplier_name: null,
    record_inbound_batch: false,
  });

  const now = new Date().toISOString();
  const fresh = (await db.asset_units.get(parentUnitId)) || parent;
  const statusMap = { ...(fresh.set_item_status || {}) };
  const prev = statusMap[itemKey]?.status || item.status;
  delete statusMap[itemKey];
  await db.transaction('rw', [db.asset_units, db.assets], async () => {
    if (!existing) await db.assets.update(res.sku.asset_id, { set_origin_name: originName });
    for (const u of res.units) {
      await db.asset_units.update(u.unit_id, {
        warehouse_id: parent.warehouse_id ?? null,
        condition_status: why === 'Hilang' ? 'Hilang' : prev === 'Dibuang' ? 'Dibuang' : prev === 'Rusak' || prev === 'Servis' || why === 'Rusak' ? 'Rusak' : 'Sehat',
        set_detached_from: parentUnitId,
        set_detached_reason: why,
        set_detached_at: now,
        updated_at: now,
      });
    }
    await db.asset_units.update(parentUnitId, {
      set_removed_keys: Array.from(new Set([...(fresh.set_removed_keys || []), itemKey])),
      set_item_status: statusMap,
      set_item_log: setLog(fresh, {
        key: itemKey,
        label: `${item.label} lepas induk → ${res.units.map((u) => u.unit_id).join(', ')} (${why})`,
        from: prev,
        to: prev,
        at: now,
        by: user!.user_id,
      }),
      updated_at: now,
    });
  });

  if (moveToParentId) {
    const snap2 = { ...snapshot, asset_units: await db.asset_units.toArray(), assets: await db.assets.toArray() };
    await attachUnitsToSet(snap2, res.units.map((u) => u.unit_id), moveToParentId);
  }
  return res.units;
}

/** Pindah Induk: lepas dari induk lama lalu masuk ke Unit Set induk baru (lokasi sama). */
export async function moveUnitToParent(snapshot: AppDatabaseSnapshot, unitId: string, newParentId: string): Promise<void> {
  const unit = snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit) throw new Error('Unit tidak ditemukan.');
  if (unit.parent_set_unit_id === newParentId) throw new Error('Unit sudah berada di Unit Set induk ini.');
  if (unit.parent_set_unit_id) await detachUnitFromSet(snapshot, unitId, `Pindah induk ke ${newParentId}`);
  await attachUnitsToSet(snapshot, [unitId], newParentId);
}

/**
 * Unit di dalam Unit Set ikut lokasi induknya (termasuk status Dalam Perjalanan saat induk dikirim).
 * Dipanggil setiap data dimuat ulang dengan baris yang sudah dibaca (foto unit ±10 MB, jangan dibaca dua kali);
 * hanya menulis bila ada yang berbeda.
 */
export async function syncSetChildrenLocations(all: AssetUnit[]): Promise<number> {
  const byId = new Map(all.map((u) => [u.unit_id, u]));
  const fields = ['current_location', 'warehouse_id', 'transit_batch_id', 'transit_destination', 'transit_position'] as const;
  let changed = 0;
  for (const child of all) {
    if (!child.parent_set_unit_id) continue;
    const parent = byId.get(child.parent_set_unit_id);
    if (!parent) continue;
    const patch: Partial<AssetUnit> = {};
    for (const f of fields) {
      if ((child[f] ?? null) !== (parent[f] ?? null)) (patch as Record<string, unknown>)[f] = parent[f] ?? null;
    }
    if (Object.keys(patch).length === 0) continue;
    if (patch.current_location !== undefined) {
      patch.previous_location = child.current_location;
      patch.position_detail = null;
    }
    patch.updated_at = new Date().toISOString();
    await db.asset_units.update(child.unit_id, patch);
    changed += 1;
  }
  return changed;
}

/** Badge ringkas Unit Set untuk kartu unit: null bila unit tidak punya Unit Set. */
export function getUnitSetBadge(snapshot: AppDatabaseSnapshot, unit: AssetUnit): { label: string; status: UnitSetItemStatus } | null {
  const items = getUnitSetItems(skuOf(snapshot, unit), unit, snapshot);
  if (items.length === 0) return null;
  const sum = summarizeUnitSet(items);
  const worst: UnitSetItemStatus = sum.Rusak > 0 ? 'Rusak' : sum.Servis > 0 ? 'Servis' : sum.Dibuang > 0 ? 'Dibuang' : 'Sehat';
  const label = worst === 'Sehat' ? `Unit Set ${sum.Sehat}/${items.length} Sehat` : `Unit Set: ${sum[worst]} ${worst}`;
  return { label, status: worst };
}

/** Teks pencarian dari isi Unit Set (nama & ID unit di dalamnya + isi kelengkapan). */
export function getSetSearchText(snapshot: AppDatabaseSnapshot, unit: AssetUnit): string {
  return getUnitSetItems(skuOf(snapshot, unit), unit, snapshot)
    .map((i) => `${i.label} ${i.unit_id || ''}`)
    .join(' ')
    .toLowerCase();
}

// ============================================================================
// DEPENDENCIES: unit bergantung pada unit / Unit Set lain (misal Mata Bor → Mesin Drill)
// ============================================================================

/** Saran tujuan dependensi berdasarkan nama barang: unit mesin/alat berat dulu, lalu nama mirip. */
export function suggestDependencies(
  snapshot: AppDatabaseSnapshot,
  itemName: string,
  opts: { excludeUnitIds?: string[]; location?: string | null; limit?: number } = {}
): Array<{ unit: AssetUnit; sku: AssetRecord | null; reason: string }> {
  const loc = opts.location ? normalizeLocation(opts.location) : null;
  return snapshot.asset_units
    .filter((u) => !u.is_archived && !['Dibuang', 'Hilang'].includes(u.condition_status) && !opts.excludeUnitIds?.includes(u.unit_id))
    .map((u) => {
      const sku = skuOf(snapshot, u);
      const sim = similarity(itemName, sku?.asset_name || '');
      const parentish = isParentEligibleCategory(sku?.category);
      const same = loc ? normalizeLocation(u.current_location) === loc : false;
      const score = sim * 10 + (parentish ? 5 : 0) + (same ? 2 : 0);
      const reason = sim > 0 ? 'Nama mirip' : parentish ? 'Mesin / Alat Berat' : same ? 'Lokasi sama' : '';
      return { unit: u, sku, reason, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.unit.unit_id.localeCompare(b.unit.unit_id))
    .slice(0, opts.limit ?? 8)
    .map(({ unit, sku, reason }) => ({ unit, sku, reason }));
}

/** Cari unit untuk dependensi (nama SKU / ID unit / S/N). */
export function searchUnits(snapshot: AppDatabaseSnapshot, q: string, excludeUnitIds: string[] = [], limit = 8) {
  const query = q.trim().toLowerCase();
  if (!query) return [];
  return snapshot.asset_units
    .filter((u) => !u.is_archived && !excludeUnitIds.includes(u.unit_id))
    .map((u) => ({ unit: u, sku: skuOf(snapshot, u) }))
    .filter(({ unit, sku }) => `${sku?.asset_name || ''} ${sku?.size || ''} ${unit.unit_id} ${unit.serial_number || ''}`.toLowerCase().includes(query))
    .slice(0, limit);
}

export async function setUnitDependencies(snapshot: AppDatabaseSnapshot, unitIds: string[], dependencyIds: string[]): Promise<void> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Dependensi Unit');
  const now = new Date().toISOString();
  await db.transaction('rw', [db.asset_units], async () => {
    for (const id of unitIds) {
      const deps = Array.from(new Set(dependencyIds.filter((d) => d !== id)));
      await db.asset_units.update(id, { dependency_unit_ids: deps.length ? deps : null, updated_at: now });
    }
  });
}

/** SKU yang menjadi dependensi sebuah SKU (dari dependensi unit-unitnya + isi Unit Set-nya) — untuk Kebutuhan Barang Task. */
export function getSkuDependencySuggestions(snapshot: AppDatabaseSnapshot, assetId: string): AssetRecord[] {
  const units = snapshot.asset_units.filter((u) => u.asset_id === assetId);
  const ids = new Set<string>();
  for (const u of units) {
    for (const d of u.dependency_unit_ids || []) ids.add(d);
    for (const c of getAttachedUnits(snapshot, u.unit_id)) ids.add(c.unit_id);
  }
  // unit lain yang bergantung pada SKU ini
  for (const u of snapshot.asset_units) if ((u.dependency_unit_ids || []).some((d) => units.some((x) => x.unit_id === d))) ids.add(u.unit_id);
  const skuIds = new Set<string>();
  for (const id of ids) {
    const u = snapshot.asset_units.find((x) => x.unit_id === id);
    if (u && u.asset_id !== assetId) skuIds.add(u.asset_id);
  }
  return Array.from(skuIds)
    .map((sid) => snapshot.assets.find((a) => a.asset_id === sid))
    .filter((a): a is AssetRecord => Boolean(a && !a.is_archived));
}
