/**
 * Ganti satuan baris RAB (31 Des): volume dan harga satuannya ikut diganti.
 * - Bisa dihitung dari ukuran di uraian (pagar 4,5 × 2,5 m: 11,25 m2 = 4,5 m'): volume dikonversi.
 * - Tidak bisa dihitung (misalnya ke ls): volume 1.
 * Harganya memakai harga lama untuk satuan itu bila ada; kalau tidak, dihitung supaya jumlahnya tetap.
 */
import type { RabUnitConv, RabWorkItem } from '@/types/rab';
import { normUnit } from './rabCoefficients';

const num = (s: string) => Number(s.replace(',', '.'));
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Sebutan untuk barang hitungan: jumlahnya sama. */
const COUNT = ['bh', 'unit', 'set', 'titik'];

/** Volume baru = volume lama × hasil; null = tidak bisa dikonversi. */
export function unitFactor(name: string, from: string, to: string): number | null {
  const a = normUnit(from);
  const b = normUnit(to);
  if (a === b) return 1;
  if (COUNT.includes(a) && COUNT.includes(b)) return 1;
  // m → ukuran satu barang "(0,9 × 2,2 m)" ; cm → penampang "15/20" ; tebal "t=12cm"
  const wh = name.match(/\(\s*(\d+(?:[.,]\d+)?)\s*[×x]\s*(\d+(?:[.,]\d+)?)\s*m\s*\)/i);
  const W = wh ? num(wh[1]) : 0;
  const H = wh ? num(wh[2]) : 0;
  const cs = name.match(/(?:^|\s)(\d{1,3})\s*\/\s*(\d{1,3})(?=\s|$|\()/);
  const area = cs ? (Number(cs[1]) / 100) * (Number(cs[2]) / 100) : 0;
  const t = name.match(/\bt\s*=\s*(\d+(?:[.,]\d+)?)\s*(cm|m)\b/i);
  const T = t ? num(t[1]) * (t[2].toLowerCase() === 'cm' ? 0.01 : 1) : 0;
  /** Isi satu satuan dalam satuan dasarnya. */
  const pair = (x: string, y: string): number | null => {
    if (x === 'm2' && y === 'm' && H > 0) return 1 / H;
    if (COUNT.includes(x) && y === 'm2' && W * H > 0) return W * H;
    if (COUNT.includes(x) && y === 'm' && W > 0) return W;
    if (x === 'm3' && y === 'm' && area > 0) return 1 / area;
    if (x === 'm3' && y === 'm2' && T > 0) return 1 / T;
    return null;
  };
  const k = pair(a, b);
  if (k) return k;
  const back = pair(b, a);
  return back ? 1 / back : null;
}

export interface UnitChange {
  volume: number;
  unit: string;
  unit_price_rab: number;
  unit_price_rap: number;
  unit_conv: RabUnitConv | null;
  /** Harga lama untuk satuan baru dipakai? */
  source: string | null;
}

type Row = Pick<RabWorkItem, 'work_name' | 'unit' | 'volume' | 'unit_price_rab' | 'unit_price_rap' | 'unit_conv'>;

/** Hasil mengganti satuan; null = hanya ejaannya yang berbeda (m2 ⇄ m²), angkanya tidak perlu diubah. */
export function changeUnit(it: Row, unit: string, old: { price: number; source: string | null } | null): UnitChange | null {
  if (normUnit(it.unit) === normUnit(unit)) return null;
  const vol = Number(it.volume) || 0;
  const price = Number(it.unit_price_rab) || 0;
  const rap = Number(it.unit_price_rap) || 0;
  const conv = it.unit_conv;
  const home = !!conv && normUnit(conv.unit) === normUnit(unit);
  const k = unitFactor(it.work_name, it.unit, unit);
  // Kembali ke satuan asal: volume asal; konversi pasti lebih dulu bila volumenya sempat diubah.
  const volume = home && (conv!.k == null || Math.abs(r2(conv!.volume * conv!.k) - vol) < 0.005) ? conv!.volume : k != null ? r2(vol * k) : vol > 0 ? 1 : 0;
  const keep = (p: number) => (volume > 0 ? r2((p * vol) / volume) : p);
  const back = home && Math.abs(conv!.set - price) < 0.01;
  const useOld = !back && old && old.price > 0 ? old : null;
  const next = back ? conv!.price : useOld ? useOld.price : keep(price);
  const base = conv || { unit: it.unit, volume: vol, price };
  return {
    volume,
    unit,
    unit_price_rab: next,
    unit_price_rap: keep(rap),
    unit_conv: home ? null : { unit: base.unit, k: unitFactor(it.work_name, base.unit, unit), volume: base.volume, price: base.price, set: next },
    source: useOld?.source ?? null,
  };
}

/** Volume saran (satuan asal) dalam satuan baris sekarang. null = satuannya tidak bisa dikonversi, volume baris dibiarkan. */
export const volumeInUnit = (it: Pick<RabWorkItem, 'unit_conv'>, volume: number): number | null => (!it.unit_conv ? volume : it.unit_conv.k == null ? null : r2(volume * it.unit_conv.k));
