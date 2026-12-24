/**
 * UpahKu — import tukang, tarif, dan absen dari Excel (fungsi murni, diuji di tests/upahku-import.test.mjs).
 * File dibaca menjadi rencana dulu, lalu ditampilkan, baru disimpan. Data yang sudah ada di UpahKu tidak pernah
 * ditimpa, jadi file yang sama aman diunggah lagi.
 */
import type { XSheet } from '../rab/xlsxWriter';
import type { XlsxBook, XlsxSheet } from '../spreadsheetParser';
import type { BarisAbsen, Keahlian, Tukang } from './data';
import { rupiah, tgl } from './format.ts';
import { putusanAbsen, tarifPada, type Sesi, type StatusAbsen, type Tarif } from './hitung.ts';

export interface Catatan {
  /** Nama sheet dan nomor baris Excel; baris null = seluruh sheet */
  sheet: string;
  baris: number | null;
  pesan: string;
}

export interface AbsenBaru {
  baris: number;
  tukang_id: string;
  tanggal: string;
  sesi: Sesi;
  proyek_id: string;
  status: StatusAbsen;
}

export interface Rencana {
  keahlian: string[];
  /** keahlian berisi nama, karena yang baru belum punya id */
  tukang: { id: string; nama: string; telepon: string; keahlian: string[] }[];
  tarif: { tukang_id: string; harian: number; mulai: string }[];
  absen: AbsenBaru[];
  /** Baris yang isinya sudah sama dengan UpahKu */
  sudahAda: { tukang: number; tarif: number; absen: number };
  /** Harus diperbaiki di Excel; selama ada, tidak ada yang bisa disimpan */
  galat: Catatan[];
  /** Tidak menghalangi import */
  peringatan: Catatan[];
  namaTukang: Map<string, string>;
}

export interface DataUpahku {
  proyek: { id: string; nama: string }[];
  tukang: Tukang[];
  keahlian: Keahlian[];
  tarif: Tarif[];
  hariIni: string;
}

const rapi = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim();
const kunci = (s: string) => rapi(s).toLowerCase();

// ------------------------------------------------------------------ Isi sel

const BULAN = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des'];

/** Sel tanggal Excel, 24/12/2026, 2026-12-24, atau 24 Des 2026. null = tidak terbaca (tidak pernah ditebak). */
export function bacaTanggal(sel: string, date1904 = false): string | null {
  const s = rapi(sel);
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + (Math.floor(Number(s)) + (date1904 ? 1462 : 0)) * 86_400_000).toISOString().slice(0, 10);
  let y = 0, b = 0, h = 0;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) [y, b, h] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/))) [h, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = s.match(/^(\d{1,2})[ -]([a-z]{3,9})[ -](\d{4}|\d{2})$/i))) [h, b, y] = [Number(m[1]), BULAN.indexOf(m[2].toLowerCase().slice(0, 3)) + 1, Number(m[3])];
  else return null;
  if (y < 100) y += 2000;
  const d = new Date(Date.UTC(y, b - 1, h));
  return d.getUTCFullYear() === y && d.getUTCMonth() === b - 1 && d.getUTCDate() === h ? d.toISOString().slice(0, 10) : null;
}

/** 180000, 180.000, atau Rp. 180.000. null = bukan rupiah bulat. */
export function bacaRupiah(sel: string): number | null {
  const s = rapi(sel).replace(/^rp\.?\s*/i, '').replace(/,-$/, '');
  const n = /^\d{1,3}([.,]\d{3})+$/.test(s) ? Number(s.replace(/[.,]/g, '')) : /^\d+(\.0+)?(e\+?\d+)?$/i.test(s) || /^\d\.\d+e\+?\d+$/i.test(s) ? Number(s) : NaN;
  return Number.isSafeInteger(n) ? n : null;
}

/** undefined = tidak dikenal, null = kosong (belum diisi) */
export function bacaStatus(sel: string): StatusAbsen | null | undefined {
  const s = kunci(sel);
  if (s === '') return null;
  if (['h', 'hadir', '1', 'v', '✓', '✔'].includes(s)) return 'hadir';
  if (['a', 'absen', '0'].includes(s)) return 'absen';
  return undefined;
}

/** Excel membuang nol di depan bila nomor diketik sebagai angka */
function bacaTelepon(sel: string): string {
  const s = /^\d(\.\d+)?e\+?\d+$/i.test(sel.trim()) ? String(Number(sel)) : rapi(sel);
  return /^8\d{7,12}$/.test(s) ? `0${s}` : s;
}

// ------------------------------------------------------------------ Judul kolom

const KOLOM_TUKANG = {
  nama: ['nama', 'nama tukang', 'tukang'],
  keahlian: ['keahlian'],
  telepon: ['telepon', 'nomor telepon', 'no telepon', 'no hp', 'hp', 'wa'],
  harian: ['tarif per hari', 'tarif harian', 'tarif'],
  mulai: ['berlaku mulai', 'mulai berlaku', 'mulai'],
};
const KOLOM_ABSEN = {
  tanggal: ['tanggal', 'tgl'],
  proyek: ['proyek', 'nama proyek'],
  nama: ['nama', 'nama tukang', 'tukang'],
  pagi: ['pagi'],
  siang: ['siang'],
};

const judul = (s: string) => kunci(s.replace(/\(.*?\)/g, ' ').replace(/[*.:]/g, ' '));

function bacaTabel<K extends string>(sheet: XlsxSheet, kolom: Record<K, string[]>, wajib: NoInfer<K>[], galat: Catatan[]): { baris: number; isi: Record<K, string> }[] {
  const nama = Object.keys(kolom) as K[];
  const posisi = (cells: string[]) => Object.fromEntries(nama.map((k) => [k, cells.findIndex((c) => kolom[k].includes(judul(c)))])) as Record<K, number>;
  // Judul boleh didahului beberapa baris, mis. nama perusahaan
  const awal = sheet.rows.slice(0, 10).findIndex((r) => wajib.every((k) => posisi(r.cells)[k] >= 0));
  if (awal < 0) {
    if (sheet.rows.length > 0) galat.push({ sheet: sheet.name, baris: null, pesan: `Judul kolom tidak ditemukan. Yang wajib ada: ${wajib.map((k) => kolom[k][0]).join(', ')}.` });
    return [];
  }
  const p = posisi(sheet.rows[awal].cells);
  return sheet.rows
    .slice(awal + 1)
    .map((r) => ({ baris: r.number, isi: Object.fromEntries(nama.map((k) => [k, p[k] < 0 ? '' : (r.cells[p[k]] ?? '').trim()])) as Record<K, string> }))
    .filter((r) => nama.some((k) => r.isi[k] !== ''));
}

// ------------------------------------------------------------------ Susun rencana

export function susunRencana(buku: XlsxBook, data: DataUpahku, idBaru: () => string): Rencana {
  const r: Rencana = { keahlian: [], tukang: [], tarif: [], absen: [], sudahAda: { tukang: 0, tarif: 0, absen: 0 }, galat: [], peringatan: [], namaTukang: new Map(data.tukang.map((t) => [t.id, t.nama])) };
  const sheetTukang = buku.sheets.find((s) => kunci(s.name) === 'tukang');
  const sheetAbsen = buku.sheets.find((s) => kunci(s.name) === 'absen');
  if (!sheetTukang && !sheetAbsen) {
    r.galat.push({ sheet: 'File', baris: null, pesan: 'Tidak ada sheet bernama "Tukang" atau "Absen".' });
    return r;
  }

  const tukang = new Map<string, string[]>(); // nama -> id; lebih dari satu id = nama kembar di UpahKu
  for (const t of data.tukang) tukang.set(kunci(t.nama), [...(tukang.get(kunci(t.nama)) ?? []), t.id]);
  const cariTukang = (nama: string, catat: (pesan: string) => void): string | null => {
    const ids = tukang.get(kunci(nama)) ?? [];
    if (ids.length === 1) return ids[0];
    catat(ids.length > 1 ? `Ada ${ids.length} tukang bernama "${nama}" di UpahKu. Bedakan dulu namanya di layar Tukang.` : `Tukang "${nama}" belum terdaftar. Tambahkan di sheet Tukang atau samakan ejaannya.`);
    return null;
  };

  // --- Tukang dan tarif
  const keahlianAda = new Map(data.keahlian.map((k) => [kunci(k.nama), k.nama]));
  const tarifDiFile = new Map<string, number>();
  const lamaDisebut = new Set<string>();
  for (const { baris, isi } of sheetTukang ? bacaTabel(sheetTukang, KOLOM_TUKANG, ['nama'], r.galat) : []) {
    const salah = (pesan: string) => r.galat.push({ sheet: 'Tukang', baris, pesan });
    const nama = rapi(isi.nama);
    if (!nama) { salah('Nama belum diisi.'); continue; }
    if (nama.length > 100) { salah('Nama paling panjang 100 huruf.'); continue; }
    const telepon = bacaTelepon(isi.telepon);
    if (telepon.length > 30) salah('Nomor telepon paling panjang 30 karakter.');
    const keahlian = isi.keahlian.split(/[,;]/).map(rapi).filter(Boolean);
    if (keahlian.some((k) => k.length > 60)) salah('Nama keahlian paling panjang 60 huruf. Pisahkan beberapa keahlian dengan koma.');

    let id: string | null;
    if (tukang.has(kunci(nama))) id = cariTukang(nama, salah);
    else {
      id = idBaru();
      tukang.set(kunci(nama), [id]);
      r.tukang.push({ id, nama, telepon: '', keahlian: [] });
      r.namaTukang.set(id, nama);
    }
    if (id === null) continue;
    const baru = r.tukang.find((t) => t.id === id);
    if (baru) {
      // Nama yang sama boleh ditulis beberapa baris untuk riwayat tarif
      baru.telepon ||= telepon;
      for (const k of keahlian) {
        if (!keahlianAda.has(kunci(k))) {
          keahlianAda.set(kunci(k), k);
          r.keahlian.push(k);
        }
        const resmi = keahlianAda.get(kunci(k))!;
        if (!baru.keahlian.includes(resmi)) baru.keahlian.push(resmi);
      }
    } else lamaDisebut.add(id);

    if (isi.harian === '' && isi.mulai === '') continue;
    const harian = bacaRupiah(isi.harian);
    const mulai = bacaTanggal(isi.mulai, buku.date1904);
    if (isi.harian === '') salah('Berlaku mulai terisi, tetapi tarifnya kosong.');
    else if (harian === null) salah(`Tarif "${isi.harian}" tidak terbaca. Tulis rupiah bulat, mis. 180000.`);
    else if (harian < 1000 || harian > 100_000_000) salah(`Tarif ${rupiah(harian)} tidak wajar. Isi rupiah penuh per hari, mis. 180000.`);
    else if (isi.mulai === '') salah('Berlaku mulai wajib diisi bila ada tarif.');
    else if (mulai === null) salah(`Tanggal "${isi.mulai}" tidak terbaca. Tulis tanggal/bulan/tahun, mis. 24/12/2026.`);
    else {
      const k = `${id}|${mulai}`;
      const lama = data.tarif.find((t) => t.tukang_id === id && t.mulai === mulai && !t.dicoret);
      if (tarifDiFile.has(k)) {
        if (tarifDiFile.get(k) !== harian) salah(`${nama} punya dua tarif berbeda yang mulai ${tgl(mulai)}.`);
      } else {
        tarifDiFile.set(k, harian);
        if (!lama) r.tarif.push({ tukang_id: id, harian, mulai });
        else if (lama.harian === harian) r.sudahAda.tarif += 1;
        else r.peringatan.push({ sheet: 'Tukang', baris, pesan: `Tarif ${nama} mulai ${tgl(mulai)} di UpahKu ${rupiah(lama.harian)}, di Excel ${rupiah(harian)}. Yang di UpahKu dipertahankan.` });
      }
    }
  }
  r.sudahAda.tukang = lamaDisebut.size;

  // --- Absen
  const proyek = new Map<string, string[]>();
  for (const p of data.proyek) proyek.set(kunci(p.nama), [...(proyek.get(kunci(p.nama)) ?? []), p.id]);
  const absen = new Map<string, AbsenBaru>();
  let tanpaIsi = 0;
  for (const { baris, isi } of sheetAbsen ? bacaTabel(sheetAbsen, KOLOM_ABSEN, ['tanggal', 'proyek', 'nama', 'pagi', 'siang'], r.galat) : []) {
    const salah = (pesan: string) => r.galat.push({ sheet: 'Absen', baris, pesan });
    if (isi.pagi === '' && isi.siang === '') { tanpaIsi += 1; continue; }
    const tanggal = bacaTanggal(isi.tanggal, buku.date1904);
    if (tanggal === null) salah(isi.tanggal ? `Tanggal "${isi.tanggal}" tidak terbaca. Tulis tanggal/bulan/tahun, mis. 24/12/2026.` : 'Tanggal belum diisi.');
    else if (tanggal > data.hariIni) salah(`${tgl(tanggal)} belum tiba.`);
    const pid = proyek.get(kunci(isi.proyek)) ?? [];
    if (!isi.proyek) salah('Proyek belum diisi.');
    else if (pid.length !== 1) salah(pid.length ? `Ada ${pid.length} proyek bernama "${isi.proyek}" di GudanKu. Bedakan dulu namanya.` : `Proyek "${isi.proyek}" tidak ada di GudanKu. Samakan ejaannya.`);
    const tid = isi.nama ? cariTukang(rapi(isi.nama), salah) : (salah('Nama belum diisi.'), null);
    for (const sesi of ['pagi', 'siang'] as const) {
      const status = bacaStatus(isi[sesi]);
      if (status === undefined) salah(`Isi ${sesi} "${isi[sesi]}" tidak dikenal. Pakai H (hadir), A (absen), atau kosong.`);
      if (!status || tanggal === null || tanggal > data.hariIni || pid.length !== 1 || tid === null) continue;
      const k = `${tid}|${tanggal}|${sesi}`;
      const ini: AbsenBaru = { baris, tukang_id: tid, tanggal, sesi, proyek_id: pid[0], status };
      const lain = absen.get(k);
      if (!lain) absen.set(k, ini);
      else if (lain.proyek_id === ini.proyek_id ? lain.status !== status : lain.status === 'hadir' && status === 'hadir')
        salah(`${rapi(isi.nama)}, ${tgl(tanggal)} ${sesi}, bertentangan dengan baris ${lain.baris}. Satu sesi hanya untuk satu proyek dan satu status.`);
      else if (lain.status === 'absen' && status === 'hadir') absen.set(k, ini); // hadir mengalahkan absen
    }
  }
  r.absen = [...absen.values()];
  if (tanpaIsi > 0) r.peringatan.push({ sheet: 'Absen', baris: null, pesan: `${tanpaIsi} baris tanpa isi Pagi dan Siang dilewati.` });

  // Tanpa tarif, sesinya tetap tersimpan tetapi upahnya belum terhitung
  const semuaTarif = [...data.tarif, ...r.tarif];
  const kurang = new Map<string, { sesi: number; awal: string }>();
  for (const a of r.absen) {
    if (a.status !== 'hadir' || tarifPada(semuaTarif, a.tukang_id, a.tanggal) !== null) continue;
    const k = kurang.get(a.tukang_id);
    kurang.set(a.tukang_id, { sesi: (k?.sesi ?? 0) + 1, awal: k && k.awal < a.tanggal ? k.awal : a.tanggal });
  }
  for (const [id, k] of kurang) r.peringatan.push({ sheet: 'Absen', baris: null, pesan: `${r.namaTukang.get(id)} hadir ${k.sesi} sesi tanpa tarif yang berlaku, mulai ${tgl(k.awal)}. Upah sesi itu belum bisa dihitung.` });
  return r;
}

/** Buang absen yang sudah tercatat. Catatan yang berbeda dipertahankan dan dilaporkan, tidak ditimpa. */
export function bandingkanAbsen(r: Rencana, ada: BarisAbsen[], namaProyek: (id: string) => string): Rencana {
  const lama = new Map(ada.map((a) => [`${a.tukang_id}|${a.tanggal}|${a.sesi}`, a]));
  const absen: AbsenBaru[] = [];
  const peringatan = [...r.peringatan];
  let sudah = 0;
  for (const a of r.absen) {
    const l = lama.get(`${a.tukang_id}|${a.tanggal}|${a.sesi}`) ?? null;
    const putusan = putusanAbsen(l, a);
    if (l && (putusan === 'abaikan' || (putusan === 'simpan' && l.status === a.status))) sudah += 1;
    else if (l && putusan !== 'ganti')
      peringatan.push({ sheet: 'Absen', baris: a.baris, pesan: `${r.namaTukang.get(a.tukang_id)}, ${tgl(a.tanggal)} ${a.sesi}, sudah tercatat ${l.status} di ${namaProyek(l.proyek_id)}. Yang di UpahKu dipertahankan.` });
    else absen.push(a);
  }
  return { ...r, absen, peringatan, sudahAda: { ...r.sudahAda, absen: sudah } };
}

/** Satu kiriman upahku_simpan_absen() = satu proyek, satu tanggal, satu sesi. */
export function kelompokAbsen(absen: AbsenBaru[]) {
  const k = new Map<string, { proyek_id: string; tanggal: string; sesi: Sesi; baris: AbsenBaru[] }>();
  for (const a of absen) {
    const id = `${a.tanggal}|${a.sesi}|${a.proyek_id}`;
    if (!k.has(id)) k.set(id, { proyek_id: a.proyek_id, tanggal: a.tanggal, sesi: a.sesi, baris: [] });
    k.get(id)!.baris.push(a);
  }
  return [...k.values()];
}

// ------------------------------------------------------------------ Template

const kepala = (...v: string[]) => v.map((x) => ({ v: x, s: 'header' as const }));
/** Nomor serial Excel, supaya selnya benar-benar tanggal */
const serial = (t: string) => ({ v: Math.round(Date.parse(`${t}T00:00:00Z`) / 86_400_000) + 25_569, s: 'date' as const });
const BARIS_ISIAN = 5000;

/** Template berisi tukang yang sudah terdaftar dan pilihan proyek. Tanpa data, isinya hanya judul dan petunjuk. */
export function templateImport(data?: Pick<DataUpahku, 'proyek' | 'tukang' | 'keahlian' | 'tarif'>): XSheet[] {
  const tukang = (data?.tukang ?? []).filter((t) => t.aktif);
  const proyek = data?.proyek ?? [];
  const namaKeahlian = new Map((data?.keahlian ?? []).map((k) => [k.id, k.nama]));
  const teks = (v: string) => ({ v, s: 'asText' as const });
  return [
    {
      name: 'Tukang',
      colWidths: [26, 26, 18, 16, 16],
      colStyles: ['asText', 'asText', 'asText', 'plainMoney', 'date'],
      freezeHeader: true,
      rows: [
        kepala('Nama', 'Keahlian', 'Telepon', 'Tarif per hari', 'Berlaku mulai'),
        ...tukang.flatMap((t) => {
          const tarif = (data?.tarif ?? []).filter((x) => x.tukang_id === t.id && !x.dicoret);
          const awal = [teks(t.nama), teks(t.keahlian.map((k) => namaKeahlian.get(k)).filter(Boolean).join(', ')), teks(t.telepon)];
          return tarif.length ? tarif.map((x) => [...awal, { v: x.harian, s: 'plainMoney' as const }, serial(x.mulai)]) : [awal];
        }),
      ],
    },
    {
      name: 'Absen',
      colWidths: [14, 30, 26, 10, 10],
      colStyles: ['date', 'asText', 'asText', 'center', 'center'],
      freezeHeader: true,
      rows: [kepala('Tanggal', 'Proyek', 'Nama', 'Pagi', 'Siang')],
      dropdowns: [
        ...(proyek.length ? [{ rentang: `B2:B${BARIS_ISIAN}`, sumber: `'Daftar Proyek'!$A$2:$A$${proyek.length + 1}` }] : []),
        { rentang: `C2:C${BARIS_ISIAN}`, sumber: 'Tukang!$A$2:$A$500' },
        { rentang: `D2:E${BARIS_ISIAN}`, sumber: '"H,A"' },
      ],
    },
    ...(proyek.length ? [{ name: 'Daftar Proyek', colWidths: [40], freezeHeader: true, rows: [kepala('Proyek di GudanKu'), ...proyek.map((p) => [teks(p.nama)])] }] : []),
    {
      name: 'Petunjuk',
      colWidths: [18, 18, 16, 16, 16],
      rows: [
        [{ v: 'Petunjuk import UpahKu', s: 'title' }],
        [{ v: 'Isi sheet Tukang dan Absen. Sheet ini tidak ikut diimport. Jangan ubah nama sheet dan judul kolom.' }],
        [],
        kepala('Sheet', 'Kolom', 'Wajib', 'Cara mengisi'),
        ...PETUNJUK.map((b) => b.map((v) => ({ v }))),
        [],
        [{ v: 'Contoh sheet Tukang', s: 'bold' }],
        kepala('Nama', 'Keahlian', 'Telepon', 'Tarif per hari', 'Berlaku mulai'),
        [teks('Contoh Satu'), teks('Batu, Keramik'), teks('081200000000'), { v: 180_000, s: 'plainMoney' }, serial('2026-12-13')],
        [teks('Contoh Dua'), teks('Kayu'), teks(''), { v: 170_000, s: 'plainMoney' }, serial('2026-12-13')],
        [],
        [{ v: 'Contoh sheet Absen', s: 'bold' }],
        kepala('Tanggal', 'Proyek', 'Nama', 'Pagi', 'Siang'),
        [serial('2026-12-14'), teks('Proyek Contoh'), teks('Contoh Satu'), { v: 'H', s: 'center' }, { v: 'H', s: 'center' }],
        [serial('2026-12-14'), teks('Proyek Contoh'), teks('Contoh Dua'), { v: 'H', s: 'center' }, { v: 'A', s: 'center' }],
      ],
    },
  ];
}

export const PETUNJUK: [sheet: string, kolom: string, wajib: string, cara: string][] = [
  ['Tukang', 'Nama', 'Ya', 'Satu baris per tukang. Nama harus berbeda untuk tiap orang.'],
  ['Tukang', 'Keahlian', 'Tidak', 'Lebih dari satu dipisah koma, mis. Batu, Keramik.'],
  ['Tukang', 'Telepon', 'Tidak', 'Mis. 081200000000.'],
  ['Tukang', 'Tarif per hari', 'Tidak', 'Rupiah untuk 1 hari penuh (2 sesi), mis. 180000.'],
  ['Tukang', 'Berlaku mulai', 'Bila ada tarif', 'Tanggal tarif mulai dipakai. Bila tarif naik, tambah baris baru dengan nama yang sama.'],
  ['Absen', 'Tanggal', 'Ya', 'Tanggal/bulan/tahun, mis. 24/12/2026. Tidak boleh tanggal yang belum tiba.'],
  ['Absen', 'Proyek', 'Ya', 'Sama dengan nama proyek di GudanKu.'],
  ['Absen', 'Nama', 'Ya', 'Sama dengan nama di sheet Tukang atau yang sudah terdaftar di UpahKu.'],
  ['Absen', 'Pagi', 'Salah satu', 'H = hadir, A = absen, kosong = belum diisi.'],
  ['Absen', 'Siang', 'Salah satu', 'H = hadir, A = absen, kosong = belum diisi. Pindah proyek di siang hari: tulis di baris kedua.'],
];
