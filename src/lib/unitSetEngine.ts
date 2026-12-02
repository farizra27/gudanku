/**
 * Update 2 Des 2026 — Unit Set di Detail Unit.
 * SKU bertipe Set (is_set) punya teks "Isi Kelengkapan Set", misal "1x Mesin Bor, 2x Baterai, 1x Charger".
 * Teks itu dipecah menjadi daftar barang per unit (2x Baterai → Baterai 1, Baterai 2) dan setiap barang
 * punya status sendiri (Sehat / Rusak / Servis / Dibuang) yang disimpan di AssetUnit.set_item_status.
 * Barang di dalam set TIDAK menjadi SKU / unit sendiri, jadi daftar SKU Aset tetap bersih.
 * Disimpan lewat Dexie (offline-first) sehingga ikut sinkron lewat sync_records — tidak perlu SQL.
 */
import { db } from './dexieDb';
import { assertRole, getActiveUser } from './inventoryEngine';
import type { AppDatabaseSnapshot, AssetRecord, AssetUnit, UnitSetItemLog, UnitSetItemStatus } from '@/types/database';

export const UNIT_SET_STATUSES: UnitSetItemStatus[] = ['Sehat', 'Rusak', 'Servis', 'Dibuang'];
const MAX_EXPAND = 20; // "50x Mata Bor" tidak dipecah jadi 50 baris
const MAX_LOG = 50;

export interface UnitSetItem {
  key: string; // stabil: nama dinormalkan + urutan, misal "baterai#2"
  label: string; // "Baterai 2"
  name: string; // "Baterai"
  qty: number; // qty di baris ini (1 kecuali barang qty besar yang tidak dipecah)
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
export function getUnitSetItems(sku: AssetRecord | null | undefined, unit: AssetUnit): UnitSetItem[] {
  if (!sku?.is_set) return [];
  const parts = parseSetContents(sku.set_contents);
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
        status: st?.status || 'Sehat',
        updated_at: st?.updated_at || null,
        updated_by: st?.updated_by || null,
      });
    }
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
  const item = getUnitSetItems(sku, unit).find((i) => i.key === itemKey);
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
