/**
 * Versi cloud terakhir yang sudah termuat di perangkat ini, per header RAB: dasar penggabungan tiga arah
 * (lihat mergeRabHeaders di syncEngine). Database Dexie terpisah supaya skema utama tidak berubah.
 */
import Dexie, { type Table } from 'dexie';

type Rec = Record<string, unknown>;
type LiveDb = Dexie & { bases: Table<{ id: string; data: Rec }, string> };
let store: LiveDb | null = null;
function open() {
  if (!store) {
    const d = new Dexie('RabKuLive') as LiveDb;
    d.version(1).stores({ bases: 'id' });
    store = d;
  }
  return store;
}

export async function getBases(ids: string[]): Promise<Map<string, Rec>> {
  try {
    const rows = await open().bases.bulkGet(ids);
    return new Map(rows.flatMap((r) => (r ? [[r.id, r.data] as [string, Rec]] : [])));
  } catch {
    return new Map();
  }
}

export async function putBases(rows: [string, Rec][]): Promise<void> {
  if (!rows.length) return;
  try {
    await open().bases.bulkPut(rows.map(([id, data]) => ({ id, data })));
  } catch {
    /* tanpa dasar: kiriman kembali ke aturan lama (terakhir menang) */
  }
}
