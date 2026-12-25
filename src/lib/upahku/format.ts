/** UpahKu — tulisan tanggal dan uang. Tanggal selalu teks YYYY-MM-DD (WITA), jadi diformat sebagai UTC agar tidak bergeser. */
import type { Periode } from './hitung';

const fmt = (tanggal: string, opsi: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', ...opsi }).format(new Date(`${tanggal}T00:00:00Z`));

/** Kam, 24 Des */
export const tglPendek = (t: string) => fmt(t, { weekday: 'short', day: 'numeric', month: 'short' });
/** Kamis, 24 Desember 2026 */
export const tglPanjang = (t: string) => fmt(t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** 24 Des 2026 */
export const tgl = (t: string) => fmt(t, { day: 'numeric', month: 'short', year: 'numeric' });
export const hariSingkat = (t: string) => fmt(t, { weekday: 'short' });
export const angkaHari = (t: string) => String(Number(t.slice(8)));
export const namaBulan = (t: string) => fmt(t, { month: 'long', year: 'numeric' });
/** 13 Des - 26 Des 2026 */
export const teksPeriode = (p: Periode) =>
  `${fmt(p.mulai, p.mulai.slice(0, 4) === p.selesai.slice(0, 4) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })} - ${tgl(p.selesai)}`;
/** 13 - 26 Des, atau 29 Nov - 12 Des */
export const teksPeriodePendek = (p: Periode) =>
  `${p.mulai.slice(0, 7) === p.selesai.slice(0, 7) ? angkaHari(p.mulai) : fmt(p.mulai, { day: 'numeric', month: 'short' })} - ${fmt(p.selesai, { day: 'numeric', month: 'short' })}`;

export const titik = (n: number) => Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const rupiah = (n: number) => `${n < 0 ? '-' : ''}Rp. ${titik(n)}`;
/** Angka dari kolom isian "180.000"; 0 bila kosong */
export const keAngka = (teks: string) => Number(teks.replace(/\D/g, '').slice(0, 12)) || 0;
