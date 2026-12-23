/**
 * KasKu — sinkron buku kas bersama (tabel kas_* di supabase/migration_role_staff_kasku.sql).
 *
 * Catatan selalu ditulis ke HP dulu (db.ts) lalu dikirim dari antrean; ID dibuat di HP, jadi kirim ulang tidak
 * menggandakan baris. Penggabungan tanpa konflik: catatan hanya bertambah atau dicoret, sedangkan buku dan nilai
 * proyek memakai perubahan terbaru. KasKu hanya menyentuh tabel kas_*.
 */
import { liveQuery } from 'dexie';
import { modeOnline } from './admin';
import { db, pakaiBukuBersama, type Antrean, type TabelKirim } from './db';
import { klien } from './klien';
import { type Buku, type Catatan, type HitungLaci, type Proyek } from './hitung';

export type KeadaanSinkron =
  | 'lokal' // build tanpa Supabase
  | 'belum-siap' // SQL belum dijalankan: KasKu bekerja per perangkat
  | 'memeriksa'
  | 'siap'
  | 'terputus' // tidak ada internet / server tidak menjawab
  | 'login' // sesi habis atau akun tidak lagi berhak
  | 'tawar' // server kosong, perangkat ini punya buku lama: tanya dulu
  | 'beda'; // buku di perangkat ini bukan buku bersama

export interface StatusSinkron {
  keadaan: KeadaanSinkron;
  /** catatan yang belum terkirim */
  tertunda: number;
  /** ditolak server; tetap tersimpan di perangkat */
  ditolak: number;
  /** buku di perangkat ini sudah menjadi buku bersama (tetap diketahui saat offline) */
  bersama: boolean;
}

const AWAL: StatusSinkron = { keadaan: modeOnline ? 'memeriksa' : 'lokal', tertunda: 0, ditolak: 0, bersama: false };
let status = AWAL;
const pendengar = new Set<() => void>();

export const statusSinkron = () => status;
export const statusAwal = () => AWAL;
export function dengarSinkron(f: () => void): () => void {
  pendengar.add(f);
  return () => pendengar.delete(f);
}
function ubah(x: Partial<StatusSinkron>): void {
  status = { ...status, ...x };
  pendengar.forEach((f) => f());
}

interface GalatServer {
  code?: string;
  message?: string;
}
class Galat extends Error {
  constructor(readonly kode: string, pesan: string) {
    super(pesan);
  }
}
function periksa(error: GalatServer | null): void {
  if (error) throw new Galat(error.code ?? '', error.message ?? 'Server menolak.');
}
/** Kesalahan pada isi datanya sendiri (bukan jaringan, sesi, atau server sibuk): mengulang tidak akan menolong. */
const isiDitolak = (e: unknown) => e instanceof Galat && /^(22|23)/.test(e.kode);

const iso = (t: string) => new Date(t).toISOString();
const isoAtauKosong = (t: string | null) => (t ? iso(t) : null);

type Baris = Record<string, unknown>;

const barisBuku = (b: Buku): Baris => ({ id: b.id, nama: b.nama, saldo_awal: b.saldo_awal, tanggal_mulai: b.tanggal_mulai, diubah: b.diubah });
const barisCatatan = (c: Catatan, bukuId: string): Baris => ({
  id: c.id, buku_id: bukuId, tanggal: c.tanggal, jenis: c.jenis, nominal: c.nominal, proyek_id: c.proyek_id, dari: c.dari,
  keterangan: c.keterangan, ada_foto: Boolean(c.foto), dibuat: c.dibuat, dicoret: c.dicoret,
});
const barisHitung = (h: HitungLaci, bukuId: string): Baris => ({
  id: h.id, buku_id: bukuId, tanggal: h.tanggal, saldo_buku: h.saldo_buku, uang_fisik: h.uang_fisik, selisih: h.selisih, dibuat: h.dibuat,
});
const barisProyek = (p: Proyek): Baris => ({ id: p.id, nilai_kontrak: p.nilai_kontrak, diterima_klien: p.diterima_klien, status: p.status, diubah: p.diubah });

const tambah = async (tabel: string, baris: Baris[], kunci = 'id') =>
  periksa((await klien().from(tabel).upsert(baris, { onConflict: kunci, ignoreDuplicates: true })).error);

/** Hapus dari antrean hanya bila barisnya tidak berubah lagi selama dikirim. */
async function selesai(a: Antrean[]): Promise<void> {
  await db.transaction('rw', db.antre, async () => {
    for (const x of a) if ((await db.antre.get(x.kunci))?.versi === x.versi) await db.antre.delete(x.kunci);
  });
}

const idDari = (a: Antrean) => a.kunci.slice(a.kunci.indexOf(':') + 1);

async function kirimCatatan(c: Catatan[], bukuId: string): Promise<void> {
  await tambah('kas_catatan', c.map((x) => barisCatatan(x, bukuId)));
  for (const x of c) {
    if (x.dicoret) periksa((await klien().from('kas_catatan').update({ dicoret: x.dicoret }).eq('id', x.id).is('dicoret', null)).error);
    if (x.foto) await tambah('kas_foto', [{ catatan_id: x.id, data: x.foto }], 'catatan_id');
  }
}

async function kirim(bukuId: string, penuh: boolean): Promise<number> {
  const antre = await db.antre.toArray();
  const milik = (t: TabelKirim) => antre.filter((a) => a.kunci.startsWith(`${t}:`));
  let ditolak = 0;

  /** Per 50 baris; bila satu kelompok ditolak, coba satu per satu supaya baris lain tetap terkirim. */
  const kelompok = async <T>(a: Antrean[], ambil: (ids: string[]) => Promise<(T | undefined)[]>, kerja: (x: T[]) => Promise<void>) => {
    for (let i = 0; i < a.length; i += 50) {
      const potong = a.slice(i, i + 50);
      const isi = await ambil(potong.map(idDari));
      try {
        await kerja(isi.filter((x): x is Awaited<T> & T => x !== undefined));
        await selesai(potong);
      } catch (e) {
        if (!isiDitolak(e)) throw e;
        for (let n = 0; n < potong.length; n += 1) {
          const satu = isi[n];
          try {
            if (satu !== undefined) await kerja([satu]);
            await selesai([potong[n]]);
          } catch (e1) {
            if (!isiDitolak(e1)) throw e1;
            ditolak += 1;
          }
        }
      }
    }
  };

  await kelompok(milik('catatan'), (ids) => db.catatan.bulkGet(ids), (c) => (c.length ? kirimCatatan(c, bukuId) : Promise.resolve()));
  await kelompok(milik('hitung'), (ids) => db.hitung.bulkGet(ids), (h) => (h.length ? tambah('kas_hitung', h.map((x) => barisHitung(x, bukuId))) : Promise.resolve()));
  if (penuh) {
    await kelompok(milik('proyek'), (ids) => db.proyek.bulkGet(ids), async (p) => {
      for (const x of p) {
        await tambah('kas_proyek', [barisProyek(x)]);
        const { id, ...nilai } = barisProyek(x);
        periksa((await klien().from('kas_proyek').update(nilai).eq('id', id as string).lt('diubah', x.diubah)).error);
      }
    });
  }
  return ditolak;
}

const HALAMAN = 500;

/** Ambil baris yang berubah sejak terakhir, dengan tumpang tindih 2 menit untuk transaksi yang selesai terlambat. */
async function tarik(tabel: 'kas_catatan' | 'kas_hitung', kolom: string, terapkan: (b: Baris[]) => Promise<void>): Promise<void> {
  const kunci = `sampai:${tabel}`;
  const terakhir = (await db.meta.get(kunci))?.nilai;
  const sejak = terakhir ? new Date(Date.parse(terakhir) - 120_000).toISOString() : '1970-01-01T00:00:00Z';
  let sampai = terakhir;
  for (let dari = 0; ; dari += HALAMAN) {
    const { data, error } = await klien().from(tabel).select(kolom).gt('berubah', sejak).order('berubah').order('id').range(dari, dari + HALAMAN - 1);
    periksa(error);
    const baris = (data ?? []) as unknown as Baris[];
    if (baris.length > 0) {
      await terapkan(baris);
      sampai = String(baris[baris.length - 1].berubah);
    }
    if (baris.length < HALAMAN) break;
  }
  if (sampai && sampai !== terakhir) await db.meta.put({ kunci, nilai: sampai });
}

async function terapkanCatatan(baris: Baris[]): Promise<void> {
  await db.transaction('rw', db.catatan, async () => {
    const lama = await db.catatan.bulkGet(baris.map((b) => String(b.id)));
    for (let i = 0; i < baris.length; i += 1) {
      const b = baris[i] as unknown as Catatan & { ada_foto: boolean };
      const l = lama[i];
      const dicoret = isoAtauKosong(b.dicoret);
      if (!l) {
        await db.catatan.add({
          id: b.id, tanggal: b.tanggal, jenis: b.jenis, nominal: Number(b.nominal), proyek_id: b.proyek_id, dari: b.dari, keterangan: b.keterangan,
          foto: null, ada_foto: b.ada_foto, dibuat: iso(b.dibuat), dicoret, oleh: b.oleh ?? null,
        });
        continue;
      }
      const beda: Partial<Catatan> = {};
      if (!l.dicoret && dicoret) beda.dicoret = dicoret;
      if (b.oleh && l.oleh !== b.oleh) beda.oleh = b.oleh;
      if (Object.keys(beda).length > 0) await db.catatan.update(b.id, beda);
    }
  });
}

async function terapkanHitung(baris: Baris[]): Promise<void> {
  await db.transaction('rw', db.hitung, async () => {
    for (const b of baris as unknown as HitungLaci[]) {
      if (await db.hitung.get(b.id)) continue;
      await db.hitung.add({
        id: b.id, tanggal: b.tanggal, saldo_buku: Number(b.saldo_buku), uang_fisik: Number(b.uang_fisik), selisih: Number(b.selisih), dibuat: iso(b.dibuat),
      });
    }
  });
}

async function tarikProyek(): Promise<void> {
  const { data, error } = await klien().from('kas_proyek').select('id,nilai_kontrak,diterima_klien,status,diubah');
  periksa(error);
  await db.transaction('rw', db.proyek, async () => {
    for (const b of (data ?? []) as Proyek[]) {
      const l = await db.proyek.get(b.id);
      const nilai = { nilai_kontrak: Number(b.nilai_kontrak), diterima_klien: Number(b.diterima_klien), status: b.status, diubah: iso(b.diubah) };
      if (!l) await db.proyek.add({ id: b.id, nama: 'Proyek', hilang: true, ...nilai }); // namanya menyusul dari acuan.ts
      else if (nilai.diubah > l.diubah) await db.proyek.update(b.id, nilai);
    }
  });
}

async function ambilBukuServer(): Promise<Buku | null> {
  const { data, error } = await klien().from('kas_buku').select('id,nama,saldo_awal,tanggal_mulai,diubah').maybeSingle();
  periksa(error);
  if (!data) return null;
  const b = data as Buku;
  return { id: b.id, nama: b.nama, saldo_awal: Number(b.saldo_awal), tanggal_mulai: b.tanggal_mulai, diubah: iso(b.diubah) };
}

/** Samakan buku. Mengembalikan id buku bersama, atau keadaan yang perlu keputusan pengguna. */
async function samakanBuku(penuh: boolean): Promise<{ id: string } | 'kosong' | 'tawar' | 'beda'> {
  const lokal = await db.buku.toCollection().first();
  let server = await ambilBukuServer();
  if (!server) {
    if (!lokal) return 'kosong';
    if (!(await db.antre.get(`buku:${lokal.id}`))) return 'tawar';
    try {
      await tambah('kas_buku', [barisBuku(lokal)]);
    } catch (e) {
      if (!isiDitolak(e)) throw e; // 23505: perangkat lain baru saja memulai buku bersama
    }
    server = await ambilBukuServer();
    if (!server) throw new Galat('', 'Buku belum tersimpan di server.');
  }
  if (!lokal) await pakaiBukuBersama(server);
  else if (lokal.id !== server.id) {
    if ((await db.catatan.count()) > 0) return 'beda';
    await pakaiBukuBersama(server); // belum ada catatan apa pun: tidak ada yang hilang
  } else {
    await db.meta.put({ kunci: 'buku_bersama', nilai: server.id });
    if (server.diubah > lokal.diubah) await db.buku.put(server);
    else if (penuh && lokal.diubah > server.diubah) {
      periksa((await klien().from('kas_buku').update({ saldo_awal: lokal.saldo_awal, tanggal_mulai: lokal.tanggal_mulai, diubah: lokal.diubah }).eq('id', server.id).lt('diubah', lokal.diubah)).error);
    }
    const a = await db.antre.get(`buku:${server.id}`);
    if (a) await selesai([a]);
  }
  return { id: server.id };
}

async function sekali(): Promise<void> {
  const { data: peran, error } = await klien().rpc('kasku_siap');
  periksa(error);
  const penuh = peran === 'OWNER' || peran === 'ADMIN';
  const buku = await samakanBuku(penuh);
  if (buku === 'tawar' || buku === 'beda') return ubah({ keadaan: buku });
  let ditolak = 0;
  if (buku !== 'kosong') {
    ditolak = await kirim(buku.id, penuh);
    await tarik('kas_catatan', 'id,tanggal,jenis,nominal,proyek_id,dari,keterangan,ada_foto,dibuat,dicoret,oleh,berubah', terapkanCatatan);
    await tarik('kas_hitung', 'id,tanggal,saldo_buku,uang_fisik,selisih,dibuat,berubah', terapkanHitung);
    if (penuh) await tarikProyek();
  }
  ubah({ keadaan: 'siap', ditolak });
}

let berjalan: Promise<void> | null = null;
let ulang = false;

/** Satu putaran sinkron. Panggilan saat putaran lain berjalan digabung menjadi satu putaran susulan. */
export function sinkronkan(): Promise<void> {
  if (!modeOnline) return Promise.resolve();
  if (berjalan) {
    ulang = true;
    return berjalan;
  }
  berjalan = (async () => {
    do {
      ulang = false;
      try {
        await sekali();
      } catch (e) {
        const kode = e instanceof Galat ? e.kode : '';
        if (kode === 'PGRST202' || kode === '42883') ubah({ keadaan: 'belum-siap' });
        else if (kode === '42501' || kode.startsWith('PGRST3')) ubah({ keadaan: 'login' });
        else ubah({ keadaan: 'terputus' });
        break;
      }
    } while (ulang);
  })().finally(() => {
    berjalan = null;
  });
  return berjalan;
}

/** Jalankan selama KasKu terbuka: saat dibuka, tiap ada catatan baru, saat internet kembali, dan tiap 20 detik. */
export function mulaiSinkron(): () => void {
  if (!modeOnline) return () => undefined;
  const jalan = () => {
    if (document.visibilityState === 'visible') void sinkronkan();
  };
  const antre = liveQuery(() => db.antre.toArray()).subscribe({
    next: (a) => {
      ubah({ tertunda: a.length });
      if (a.length > 0) jalan();
    },
    error: () => undefined,
  });
  const bersama = liveQuery(() => db.meta.get('buku_bersama')).subscribe({ next: (m) => ubah({ bersama: Boolean(m) }), error: () => undefined });
  jalan();
  const jam = setInterval(jalan, 20_000);
  window.addEventListener('online', jalan);
  document.addEventListener('visibilitychange', jalan);
  return () => {
    antre.unsubscribe();
    bersama.unsubscribe();
    clearInterval(jam);
    window.removeEventListener('online', jalan);
    document.removeEventListener('visibilitychange', jalan);
  };
}

/** Setelah pengguna memilih buku bersama (buku lama di perangkat ini sudah diunduh sebagai salinan). */
export async function gantiKeBukuBersama(): Promise<void> {
  const server = await ambilBukuServer();
  if (!server) throw new Error('Buku bersama tidak ditemukan.');
  await pakaiBukuBersama(server);
  await sinkronkan();
}

export async function ambilFoto(catatanId: string): Promise<string | null> {
  const { data, error } = await klien().from('kas_foto').select('data').eq('catatan_id', catatanId).maybeSingle();
  periksa(error);
  return (data as { data: string } | null)?.data ?? null;
}

/** Nama pencoret, dicatat database. null = belum terkirim atau tidak diketahui. Hanya OWNER & ADMIN yang bisa membaca nama akun lain. */
export async function ambilPencoret(catatanId: string): Promise<string | null> {
  const { data, error } = await klien().from('kas_catatan').select('dicoret_oleh').eq('id', catatanId).maybeSingle();
  periksa(error);
  const id = (data as { dicoret_oleh: string | null } | null)?.dicoret_oleh;
  if (!id) return null;
  const akun = await klien().from('app_accounts').select('full_name').eq('auth_user_id', id).maybeSingle();
  periksa(akun.error);
  return (akun.data as { full_name: string } | null)?.full_name ?? null;
}
