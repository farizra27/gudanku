/**
 * KasKu — penyimpanan lokal di perangkat (IndexedDB "KasKu"), terpisah dari Dexie GudanKu.
 * Semua ditulis ke sini dulu, lalu masuk antrean kirim (`antre`) dalam transaksi yang sama. Pengirimannya di sinkron.ts.
 */
import Dexie, { type Table } from 'dexie';
import { BELUM_DIUBAH, cocokkanProyek, gabung, type Acuan, type Buku, type Catatan, type HitungLaci, type IsiBuku, type Proyek } from './hitung';

/** Satu baris yang belum terkirim. `versi` berganti tiap perubahan, jadi coretan yang datang saat pengiriman berjalan tidak hilang. */
export interface Antrean {
  kunci: string;
  versi: string;
}

export type TabelKirim = 'buku' | 'proyek' | 'catatan' | 'hitung';

let sedangGantiBuku = false;

class KasKuDb extends Dexie {
  buku!: Table<Buku, string>;
  proyek!: Table<Proyek, string>;
  catatan!: Table<Catatan, string>;
  hitung!: Table<HitungLaci, string>;
  /** Salinan nama material dari GudanKu, supaya bisa dicari tanpa internet */
  material!: Table<Acuan['material'][number], string>;

  antre!: Table<Antrean, string>;
  meta!: Table<{ kunci: string; nilai: string }, string>;

  constructor() {
    super('KasKu');
    this.version(1).stores({ buku: 'id', proyek: 'id', catatan: 'id, tanggal', hitung: 'id, tanggal' });
    this.version(2).stores({ material: 'id' });
    this.version(3).stores({ antre: 'kunci', meta: 'kunci' });
    // Tidak ada hapus, dan catatan hanya boleh dicoret: dijaga di sini, bukan hanya di tampilan.
    this.catatan.hook('deleting', () => {
      if (sedangGantiBuku) return;
      throw new Error('Catatan tidak boleh dihapus, hanya dicoret.');
    });
    this.catatan.hook('updating', (ubahan, _id, lama) => {
      const kunci = Object.keys(ubahan);
      if (kunci.some((k) => k !== 'dicoret' && k !== 'oleh') || (lama.dicoret && kunci.includes('dicoret'))) {
        throw new Error('Catatan tidak boleh diubah, hanya dicoret.');
      }
    });
  }
}

export const db = new KasKuDb();

export const idBaru = () => crypto.randomUUID();
const kini = () => new Date().toISOString();

/** Panggil di dalam transaksi yang memuat db.antre. */
const antrekan = (tabel: TabelKirim, id: string) => db.antre.put({ kunci: `${tabel}:${id}`, versi: idBaru() });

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

/** `bersama`: server sudah dipastikan kosong, jadi buku ini langsung menjadi buku bersama. */
export async function mulaiBuku(saldoAwal: number, tanggal: string, bersama: boolean): Promise<void> {
  await db.transaction('rw', db.buku, db.antre, async () => {
    if ((await db.buku.count()) > 0) return;
    const id = idBaru();
    await db.buku.add({ id, nama: 'Buku kas', saldo_awal: saldoAwal, tanggal_mulai: tanggal, diubah: kini() });
    if (bersama) await antrekan('buku', id);
  });
  // Minta browser tidak membuang data saat memori HP penuh. Ditolak pun aplikasi tetap jalan.
  void navigator.storage?.persist?.().catch(() => false);
}

export async function simpanBuku(b: Buku): Promise<void> {
  await db.transaction('rw', db.buku, db.meta, db.antre, async () => {
    await db.buku.put({ ...b, diubah: kini() });
    // Buku yang belum dijadikan buku bersama tidak boleh terkirim diam-diam
    if ((await db.meta.get('buku_bersama'))?.nilai === b.id) await antrekan('buku', b.id);
  });
}

export type IsianCatatan = Omit<Catatan, 'dibuat' | 'dicoret'>;

/** ID dibuat sebelum disimpan, jadi ketukan ganda tidak membuat dua baris. */
export async function simpanCatatan(c: IsianCatatan): Promise<void> {
  await db.transaction('rw', db.catatan, db.antre, async () => {
    if (await db.catatan.get(c.id)) return;
    await db.catatan.add({ ...c, dibuat: kini(), dicoret: null });
    await antrekan('catatan', c.id);
  });
}

export async function coretCatatan(id: string): Promise<void> {
  await db.transaction('rw', db.catatan, db.antre, async () => {
    const c = await db.catatan.get(id);
    if (!c || c.dicoret) return;
    await db.catatan.update(id, { dicoret: kini() });
    await antrekan('catatan', id);
  });
}

/** Baris lama dicoret dan baris baru dibuat di proyek yang benar, sekaligus atau tidak sama sekali. */
export async function pindahkanCatatan(id: string, proyekId: string | null): Promise<void> {
  await db.transaction('rw', db.catatan, db.antre, async () => {
    const c = await db.catatan.get(id);
    if (!c || c.dicoret || c.proyek_id === proyekId) return;
    const baru = idBaru();
    await db.catatan.update(id, { dicoret: kini() });
    await db.catatan.add({ ...c, id: baru, proyek_id: proyekId, dibuat: kini(), dicoret: null, oleh: null });
    await antrekan('catatan', id);
    await antrekan('catatan', baru);
  });
}

/** Mencatat hasil hitung laci; bila ada selisih, saldo ikut uang fisik. */
export async function simpanHitung(id: string, tanggal: string, saldoBuku: number, uangFisik: number): Promise<void> {
  const selisih = uangFisik - saldoBuku;
  await db.transaction('rw', db.catatan, db.hitung, db.antre, async () => {
    if (await db.hitung.get(id)) return;
    await db.hitung.add({ id, tanggal, saldo_buku: saldoBuku, uang_fisik: uangFisik, selisih, dibuat: kini() });
    await antrekan('hitung', id);
    if (selisih !== 0) {
      await db.catatan.add({
        id, tanggal, jenis: 'selisih', nominal: selisih, proyek_id: null, dari: 'laci',
        keterangan: selisih < 0 ? 'Uang kurang' : 'Uang lebih', foto: null, dibuat: kini(), dicoret: null,
      });
      await antrekan('catatan', id);
    }
  });
}

/** Hanya nilai milik KasKu. Proyek baru dan nama proyek dibuat di GudanKu atau RaB.Ku. */
export async function simpanNilaiProyek(id: string, nilai: Pick<Proyek, 'nilai_kontrak' | 'diterima_klien' | 'status'>): Promise<void> {
  await db.transaction('rw', db.proyek, db.antre, async () => {
    if (!(await db.proyek.get(id))) throw new Error('Proyek tidak ditemukan.');
    await db.proyek.update(id, { ...nilai, diubah: kini() });
    await antrekan('proyek', id);
  });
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
  return db.transaction('rw', [db.buku, db.proyek, db.catatan, db.hitung, db.antre], async () => {
    const lama: IsiBuku = {
      buku: (await db.buku.toCollection().first()) ?? null,
      proyek: await db.proyek.toArray(),
      catatan: await db.catatan.toArray(),
      hitung: await db.hitung.toArray(),
    };
    const g = gabung(lama, baru);
    if (g.buku) await db.buku.put(g.buku);
    await db.proyek.bulkPut(g.proyek);
    const diubahLama = new Map(lama.proyek.map((p) => [p.id, p.diubah]));
    for (const p of g.proyek) if (p.diubah > (diubahLama.get(p.id) ?? BELUM_DIUBAH)) await antrekan('proyek', p.id);
    const ada = new Map(lama.catatan.map((c) => [c.id, c]));
    for (const c of g.catatan) {
      const l = ada.get(c.id);
      if (!l) await db.catatan.add(c);
      else if (!l.dicoret && c.dicoret) await db.catatan.update(c.id, { dicoret: c.dicoret });
      else continue;
      await antrekan('catatan', c.id);
    }
    const adaHitung = new Set(lama.hitung.map((h) => h.id));
    const hitungBaru = g.hitung.filter((h) => !adaHitung.has(h.id));
    await db.hitung.bulkAdd(hitungBaru);
    for (const h of hitungBaru) await antrekan('hitung', h.id);
    return g.catatan.length - lama.catatan.length;
  });
}

// ---------- Buku bersama ----------

/** Jadikan buku di perangkat ini buku bersama: seluruh isinya masuk antrean kirim. */
export async function jadikanBukuBersama(): Promise<void> {
  await db.transaction('rw', [db.buku, db.proyek, db.catatan, db.hitung, db.antre], async () => {
    const b = await db.buku.toCollection().first();
    if (!b) return;
    await antrekan('buku', b.id);
    for (const c of await db.catatan.toCollection().primaryKeys()) await antrekan('catatan', c);
    for (const h of await db.hitung.toCollection().primaryKeys()) await antrekan('hitung', h);
    for (const p of await db.proyek.toArray()) if (p.diubah > BELUM_DIUBAH) await antrekan('proyek', p.id);
  });
}

/** Ganti buku di perangkat ini dengan buku bersama. Satu-satunya tempat catatan lokal boleh dibersihkan. */
export async function pakaiBukuBersama(b: Buku): Promise<void> {
  sedangGantiBuku = true;
  try {
    await db.transaction('rw', [db.buku, db.proyek, db.catatan, db.hitung, db.antre, db.meta], async () => {
      await Promise.all([db.buku.clear(), db.catatan.clear(), db.hitung.clear(), db.antre.clear(), db.meta.clear()]);
      const proyek = await db.proyek.toArray();
      await db.proyek.bulkPut(proyek.map((p) => ({ ...p, nilai_kontrak: 0, diterima_klien: 0, status: 'berjalan' as const, diubah: BELUM_DIUBAH })));
      await db.buku.add(b);
      await db.meta.put({ kunci: 'buku_bersama', nilai: b.id });
    });
  } finally {
    sedangGantiBuku = false;
  }
}
