/**
 * KasKu — penyimpanan lokal di perangkat (IndexedDB "KasKu"), terpisah dari Dexie GudanKu.
 * Catatan kas belum disinkronkan. Yang diambil dari luar hanya nama proyek & material (lihat acuan.ts).
 */
import Dexie, { type Table } from 'dexie';
import { cocokkanProyek, gabung, type Acuan, type Buku, type Catatan, type HitungLaci, type IsiBuku, type Proyek } from './hitung';

class KasKuDb extends Dexie {
  buku!: Table<Buku, string>;
  proyek!: Table<Proyek, string>;
  catatan!: Table<Catatan, string>;
  hitung!: Table<HitungLaci, string>;
  /** Salinan nama material dari GudanKu, supaya bisa dicari tanpa internet */
  material!: Table<Acuan['material'][number], string>;

  constructor() {
    super('KasKu');
    this.version(1).stores({ buku: 'id', proyek: 'id', catatan: 'id, tanggal', hitung: 'id, tanggal' });
    this.version(2).stores({ material: 'id' });
    // Tidak ada hapus, dan catatan hanya boleh dicoret: dijaga di sini, bukan hanya di tampilan.
    this.catatan.hook('deleting', () => {
      throw new Error('Catatan tidak boleh dihapus, hanya dicoret.');
    });
    this.catatan.hook('updating', (ubahan, _id, lama) => {
      const kunci = Object.keys(ubahan);
      if (kunci.some((k) => k !== 'dicoret') || (lama.dicoret && kunci.length > 0)) {
        throw new Error('Catatan tidak boleh diubah, hanya dicoret.');
      }
    });
  }
}

export const db = new KasKuDb();

export const idBaru = () => crypto.randomUUID();
const kini = () => new Date().toISOString();

export async function bacaSemua(): Promise<IsiBuku> {
  return db.transaction('r', db.buku, db.proyek, db.catatan, db.hitung, async () => {
    const [buku, proyek, catatan, hitung] = await Promise.all([
      db.buku.toCollection().first(),
      db.proyek.toArray(),
      db.catatan.toArray(),
      db.hitung.toArray(),
    ]);
    return { buku: buku ?? null, proyek, catatan, hitung };
  });
}

export async function mulaiBuku(saldoAwal: number, tanggal: string): Promise<void> {
  await db.transaction('rw', db.buku, async () => {
    if ((await db.buku.count()) > 0) return;
    await db.buku.add({ id: idBaru(), nama: 'Buku kas', saldo_awal: saldoAwal, tanggal_mulai: tanggal, diubah: kini() });
  });
  // Minta browser tidak membuang data saat memori HP penuh. Ditolak pun aplikasi tetap jalan.
  void navigator.storage?.persist?.().catch(() => false);
}

export async function simpanBuku(b: Buku): Promise<void> {
  await db.buku.put({ ...b, diubah: kini() });
}

export type IsianCatatan = Omit<Catatan, 'dibuat' | 'dicoret'>;

/** ID dibuat sebelum disimpan, jadi ketukan ganda tidak membuat dua baris. */
export async function simpanCatatan(c: IsianCatatan): Promise<void> {
  await db.transaction('rw', db.catatan, async () => {
    if (await db.catatan.get(c.id)) return;
    await db.catatan.add({ ...c, dibuat: kini(), dicoret: null });
  });
}

export async function coretCatatan(id: string): Promise<void> {
  await db.transaction('rw', db.catatan, async () => {
    const c = await db.catatan.get(id);
    if (c && !c.dicoret) await db.catatan.update(id, { dicoret: kini() });
  });
}

/** Baris lama dicoret dan baris baru dibuat di proyek yang benar, sekaligus atau tidak sama sekali. */
export async function pindahkanCatatan(id: string, proyekId: string | null): Promise<void> {
  await db.transaction('rw', db.catatan, async () => {
    const c = await db.catatan.get(id);
    if (!c || c.dicoret || c.proyek_id === proyekId) return;
    await db.catatan.update(id, { dicoret: kini() });
    await db.catatan.add({ ...c, id: idBaru(), proyek_id: proyekId, dibuat: kini(), dicoret: null });
  });
}

/** Mencatat hasil hitung laci; bila ada selisih, saldo ikut uang fisik. */
export async function simpanHitung(id: string, tanggal: string, saldoBuku: number, uangFisik: number): Promise<void> {
  const selisih = uangFisik - saldoBuku;
  await db.transaction('rw', db.catatan, db.hitung, async () => {
    if (await db.hitung.get(id)) return;
    await db.hitung.add({ id, tanggal, saldo_buku: saldoBuku, uang_fisik: uangFisik, selisih, dibuat: kini() });
    if (selisih !== 0) {
      await db.catatan.add({
        id, tanggal, jenis: 'selisih', nominal: selisih, proyek_id: null, dari: 'laci',
        keterangan: selisih < 0 ? 'Uang kurang' : 'Uang lebih', foto: null, dibuat: kini(), dicoret: null,
      });
    }
  });
}

/** Hanya nilai milik KasKu. Proyek baru dan nama proyek dibuat di GudanKu atau RaB.Ku. */
export async function simpanNilaiProyek(id: string, nilai: Pick<Proyek, 'nilai_kontrak' | 'diterima_klien' | 'status'>): Promise<void> {
  const n = await db.proyek.update(id, { ...nilai, diubah: kini() });
  if (n === 0 && !(await db.proyek.get(id))) throw new Error('Proyek tidak ditemukan.');
}

export async function terapkanAcuan(a: Acuan): Promise<void> {
  await db.transaction('rw', db.proyek, db.material, async () => {
    const ubah = cocokkanProyek(await db.proyek.toArray(), a.proyek);
    if (ubah.length > 0) await db.proyek.bulkPut(ubah);
    await db.material.clear();
    await db.material.bulkPut(a.material);
  });
}

export async function namaMaterial(): Promise<string[]> {
  return (await db.material.toArray()).map((m) => m.nama);
}

export async function masukkanSalinan(baru: IsiBuku): Promise<number> {
  return db.transaction('rw', db.buku, db.proyek, db.catatan, db.hitung, async () => {
    const lama: IsiBuku = {
      buku: (await db.buku.toCollection().first()) ?? null,
      proyek: await db.proyek.toArray(),
      catatan: await db.catatan.toArray(),
      hitung: await db.hitung.toArray(),
    };
    const g = gabung(lama, baru);
    if (g.buku) await db.buku.put(g.buku);
    await db.proyek.bulkPut(g.proyek);
    const ada = new Map(lama.catatan.map((c) => [c.id, c]));
    for (const c of g.catatan) {
      const l = ada.get(c.id);
      if (!l) await db.catatan.add(c);
      else if (!l.dicoret && c.dicoret) await db.catatan.update(c.id, { dicoret: c.dicoret });
    }
    const adaHitung = new Set(lama.hitung.map((h) => h.id));
    await db.hitung.bulkAdd(g.hitung.filter((h) => !adaHitung.has(h.id)));
    return g.catatan.length - lama.catatan.length;
  });
}
