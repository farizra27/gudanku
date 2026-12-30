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
  ['LISTRIK', 'MEP', 'Denah listrik', 'titik, kabel, dan keterangan'],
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
