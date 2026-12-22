/**
 * Update 22 Des: kabel NYM Eterna & Supreme untuk Master Barang Material GudanKu. Ukurannya sama dengan jenis kabel yang
 * dihitung Editor DWG RaB.Ku (rabCable.ts). Stok 0 dan harga kosong; nama + ukuran yang sudah ada dilewati.
 */
import { db } from './dexieDb';
import { saveMaterialRecord } from './inventoryEngine';
import type { AppDatabaseSnapshot } from '@/types/database';

export const CABLE_BRANDS = ['Eterna', 'Supreme'] as const;
export const CABLE_SIZES = ['2 x 1,5 mm²', '3 x 1,5 mm²', '2 x 2,5 mm²', '3 x 2,5 mm²', '4 x 6 mm²'] as const;
/** Panjang satu roll (m); bisa diubah per barang. */
export const CABLE_ROLL_M = 50;

export const CABLE_ITEMS = CABLE_BRANDS.flatMap((b) => CABLE_SIZES.map((size) => ({ name: `Kabel NYM ${b}`, size })));

const norm = (s: string) => s.toLowerCase().replace(/×/g, 'x').replace(/\./g, ',').replace(/mm2|mm²|\s+/g, '');

/** Kabel yang belum ada di Master Barang (termasuk yang diarsipkan dianggap ada). */
export function missingCables(snapshot: Pick<AppDatabaseSnapshot, 'materials'>) {
  const has = new Set(snapshot.materials.map((m) => `${norm(m.material_name)}|${norm(m.size)}`));
  return CABLE_ITEMS.filter((c) => !has.has(`${norm(c.name)}|${norm(c.size)}`));
}

export async function seedCables(snapshot: AppDatabaseSnapshot): Promise<number> {
  const cats = (snapshot.master_categories || []).filter((c) => c.category_type === 'MATERIAL');
  const category = (cats.find((c) => /listrik/i.test(c.category_name)) ?? cats.find((c) => /kabel/i.test(c.auto_keywords || '')))?.category_name || 'Kelistrikan';
  let snap = snapshot;
  let n = 0;
  for (const c of missingCables(snapshot)) {
    const res = await saveMaterialRecord(
      snap,
      {
        material_name: c.name,
        size: c.size,
        category,
        factory_code: null,
        color_motif: null,
        motif_photo_url: null,
        purchase_unit: 'Roll',
        packs_per_box: CABLE_ROLL_M,
        pcs_per_pack: 1,
        qty_purchased: 0,
        price_per_unit: 0,
        is_fifo: false,
        entry_date: new Date().toISOString().slice(0, 10),
        placement_location: '',
        position_detail: null,
        supplier_name: null,
        level_2_unit: 'Meter',
        level_3_unit: null,
      },
      true,
    );
    // ID barang berikutnya harus melihat ID yang baru dibuat.
    const fresh = await db.materials.get(res.material_id);
    if (fresh) snap = { ...snap, materials: [...snap.materials, fresh] };
    n++;
  }
  return n;
}
