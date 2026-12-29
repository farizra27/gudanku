/** Daftar lembar gambar kerja: urutan, kelompok & penjelasannya. Tanpa three.js supaya jendela pilihannya ringan. */
export type SheetGroup = 'ARS' | 'STR' | 'MEP' | 'BLJ' | 'TPK';
export const GROUP_LABEL: Record<SheetGroup, string> = { ARS: 'Arsitektur', STR: 'Struktur', MEP: 'Listrik & Air', BLJ: 'Volume & Belanja', TPK: 'Analisa Tapak' };

const DEF = [
  ['DAFTAR', 'ARS', 'Daftar gambar', 'semua lembar & data bangunan'],
  ['DENAH', 'ARS', 'Denah', 'tiap lantai, dengan ukuran'],
  ['ATAP', 'ARS', 'Denah atap', 'nok, jurai, kemiringan, talang'],
  ['TAMPAK', 'ARS', 'Tampak', 'depan, belakang, kanan, kiri'],
  ['POTONGAN', 'ARS', 'Potongan', 'A–A memanjang, B–B melintang'],
  ['LANTAI', 'ARS', 'Penutup lantai', 'keramik, pola, elevasi tiap ruangan'],
  ['PLAFON', 'ARS', 'Rencana plafon', 'tinggi plafon, level, titik lampu'],
  ['KUSEN', 'ARS', 'Detail kusen', 'pintu, jendela, pagar'],
  ['TABEL', 'ARS', 'Tabel pintu & jendela', 'ukuran, jumlah, bahan, letak'],
  ['TANGGA', 'ARS', 'Detail tangga', 'denah, potongan, dan ukuran anak tangga'],
  ['DINDING', 'ARS', 'Tipe dinding', 'letak & susunan lapisan'],
  ['BAHAN', 'ARS', 'Jadwal bahan', 'lantai, plint, dinding, plafon tiap ruangan'],
  ['S_HITUNG', 'STR', 'Perhitungan struktur', 'pemeriksaan awal balok, pelat, kolom, pondasi'],
  ['S_DAFTAR', 'STR', 'Daftar elemen struktur', 'kode, ukuran, besi, jumlah'],
  ['S_PONDASI', 'STR', 'Denah pondasi & sloof', 'telapak, batu kali, sloof, as kolom'],
  ['S_KOLOM', 'STR', 'Denah kolom', 'tiap lantai, dengan kodenya'],
  ['S_BALOK', 'STR', 'Denah balok & pelat', 'tiap lantai atas'],
  ['S_RING', 'STR', 'Denah ring balok', 'lantai teratas'],
  ['S_DPONDASI', 'STR', 'Detail pondasi', 'telapak, batu kali & sloof, penahan tanah'],
  ['S_DKOLOM', 'STR', 'Detail kolom', 'penampang, begel, urutan kerja'],
  ['S_DBALOK', 'STR', 'Detail balok', 'penampang tiap kode'],
  ['S_BESI', 'STR', 'Detail pembesian', 'kait, sambungan, selimut beton'],
  ['S_ATAP', 'STR', 'Rangka atap', 'kuda-kuda, reng, dan bahannya'],
  ['M_PANEL', 'MEP', 'Panel & daftar grup', 'MCB, kabel, arus, diagram satu garis'],
  ['LISTRIK', 'MEP', 'Denah listrik', 'titik, kabel, dan keterangan'],
  ['M_LAMPU', 'MEP', 'Rencana lampu & saklar', 'tiap lantai, lampu berkode saklarnya'],
  ['M_KONTAK', 'MEP', 'Rencana stop kontak & AC', 'tiap lantai, dengan jalur kabelnya'],
  ['M_DAYA', 'MEP', 'Hitungan listrik, AC & lampu', 'daya PLN, saran PK, terang ruang'],
  ['M_BERSIH', 'MEP', 'Rencana air bersih', 'pipa, pompa, dan alatnya'],
  ['M_BUANG', 'MEP', 'Rencana air kotor & hujan', 'pipa, kemiringan, arah aliran'],
  ['M_ISO', 'MEP', 'Isometri pipa', 'air bersih, air kotor, air hujan'],
  ['M_AIR', 'MEP', 'Hitungan air & pipa', 'kebutuhan, tekanan, kemiringan, septictank'],
  ['B_DAFTAR', 'BLJ', 'Daftar belanja per tahap', 'bernomor, dengan pemeriksaannya'],
  ['B_LETAK', 'BLJ', 'Denah letak bahan', 'tiap pekerjaan: denah, isometri, tabel barang'],
  ['T_MATAHARI', 'TPK', 'Matahari tiap jendela', 'jam sinar per bulan dan sore hari'],
  ['T_BAYANGAN', 'TPK', 'Bayangan di halaman', 'pukul 09.00, 12.00, 15.00 di tiga tanggal'],
  ['T_LUAS', 'TPK', 'KDB, KLB & KDH', 'pemakaian tanah dan batasnya'],
  ['T_HUJAN', 'TPK', 'Air hujan', 'limpasan, tampungan, sumur resapan'],
] as const;

export type SheetKind = (typeof DEF)[number][0];
export interface SheetDef {
  k: SheetKind;
  g: SheetGroup;
  label: string;
  note: string;
}
export const SHEETS: SheetDef[] = DEF.map(([k, g, label, note]) => ({ k, g, label, note }));
export const SHEET_KINDS = SHEETS.map((s) => s.k);
export const SHEET_LABEL = Object.fromEntries(SHEETS.map((s) => [s.k, s.label])) as Record<SheetKind, string>;
export const GROUPS = (Object.keys(GROUP_LABEL) as SheetGroup[]).filter((g) => SHEETS.some((s) => s.g === g));
