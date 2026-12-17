/**
 * Notulen 02 revisi 4: peil lantai per ruangan, lantai miring (garasi) dan penahan tanah.
 *
 * - room.peil = peil lantai terhadap ±0,00 (m, negatif = lebih rendah). Kosong/0 = perilaku lama.
 * - room.peil_slope = { side, lip }: lantai miring. Peil berubah linear dari sisi terjauh (peil ruangan) ke bibir
 *   (sisi `side`, peil `lip`).
 * - Kedalaman suatu titik = max(0, −peil). Tinggi penahan tanah, tambahan dinding & kolom memakai rata-rata
 *   kedalaman dua ujung sisi (trapesium). Galian = luas × kedalaman rata-rata (nilai di titik berat).
 * - Luas finishing lantai miring = panjang miring × lebar (faktor √(1 + (Δ/D)²)).
 *
 * Modul ini hanya bergantung ke rabGeom/rabRoomShape agar bisa dipakai rabRooms, rabStructure dan rabPlan tanpa impor melingkar.
 */
import type { RabRoom, RetainKind, RabStructure } from '@/types/rab';
import { centroidOf, localPoly, polyArea, sideFromTo, type Pt } from './rabGeom';
import { roomSideLabels } from './rabRoomShape';

type PeilRoom = Pick<RabRoom, 'peil' | 'peil_slope' | 'retain' | 'peil_galian' | 'poly' | 'width' | 'length' | 'sides' | 'name'>;

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Ruangan memakai peil / lantai miring? Bila tidak, semua hitungan sama persis dengan sebelumnya. */
export function hasPeil(r: Pick<RabRoom, 'peil' | 'peil_slope'>): boolean {
  return Math.abs(num(r.peil)) > 1e-6 || !!(r.peil_slope && Math.abs(num(r.peil_slope.lip) - num(r.peil)) > 1e-6);
}

/** Jarak titik ke garis sisi bibir + jarak terjauh titik sudut (D). */
function slopeFrame(r: PeilRoom, poly: Pt[]) {
  const s = r.peil_slope;
  if (!s || poly.length < 3) return null;
  const N = poly.length;
  const side = Math.max(0, Math.min(N - 1, Math.round(num(s.side))));
  const [ia, ib] = sideFromTo(N, side);
  const A = poly[ia];
  const B = poly[ib];
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  const dist = ([x, y]: Pt) => Math.abs((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / len;
  const D = Math.max(...poly.map(dist));
  if (!(D > 1e-6)) return null;
  return { dist, D, side };
}

/** Peil di titik (x, y) pada poligon `poly` ruangan (lokal atau dunia, asal satu bingkai). */
export function peilAt(r: PeilRoom, poly: Pt[], x: number, y: number): number {
  const base = num(r.peil);
  const fr = slopeFrame(r, poly);
  if (!fr) return base;
  const lip = num(r.peil_slope!.lip);
  const t = Math.max(0, Math.min(1, fr.dist([x, y]) / fr.D));
  return lip + (base - lip) * t;
}

export const depthAt = (r: PeilRoom, poly: Pt[], x: number, y: number) => Math.max(0, -peilAt(r, poly, x, y));

/** Kedalaman rata-rata sisi ke-i (rata-rata dua ujungnya). */
export function sideAvgDepth(r: PeilRoom, side: number, poly: Pt[] = localPoly(r)): number {
  const [a, b] = sideFromTo(poly.length, side);
  const pa = poly[a];
  const pb = poly[b];
  if (!pa || !pb) return 0;
  return (depthAt(r, poly, pa[0], pa[1]) + depthAt(r, poly, pb[0], pb[1])) / 2;
}

function sideLength(poly: Pt[], side: number): number {
  const [a, b] = sideFromTo(poly.length, side);
  const pa = poly[a];
  const pb = poly[b];
  return pa && pb ? Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) : 0;
}

export const RETAIN_LABEL: Record<RetainKind, string> = {
  SLOOF: 'Sloof tambahan',
  BETON: 'Pondasi beton',
  BATU_KALI: 'Pondasi batu kali',
};

/** Lebar penampang penahan tanah (m). Batu kali = rata-rata trapesium. */
export function retainWidth(ret: NonNullable<RabRoom['retain']>[number], st?: Pick<RabStructure, 'sloof_w'>): number {
  if (ret.kind === 'BATU_KALI') return ((num(ret.w_top) || 0.3) + (num(ret.w_bot) || 0.6)) / 2;
  if (ret.kind === 'SLOOF') return num(ret.w) || num(st?.sloof_w) || 0.15;
  return num(ret.w) || 0.2;
}

export interface RetainRow {
  side: number;
  kind: RetainKind;
  /** Panjang sisi (m'). */
  len: number;
  /** Tinggi rata-rata (m) = beda peil rata-rata dua ujung sisi. */
  h: number;
  /** Lebar penampang (m). */
  w: number;
  m3: number;
}

/** Penahan tanah ruangan (satu unit). Kosong bila ruangan tidak lebih rendah. */
export function retainRows(r: PeilRoom, st?: Pick<RabStructure, 'sloof_w'>): RetainRow[] {
  if (!hasPeil(r) || !r.retain?.length) return [];
  const poly = localPoly(r);
  const out: RetainRow[] = [];
  for (const ret of r.retain) {
    if (ret.side < 0 || ret.side >= poly.length) continue;
    const len = sideLength(poly, ret.side);
    const h = sideAvgDepth(r, ret.side, poly);
    const w = retainWidth(ret, st);
    if (!(len > 0 && h > 0)) continue;
    out.push({ side: ret.side, kind: ret.kind, len: r3(len), h: r3(h), w: r3(w), m3: len * h * w });
  }
  return out;
}

/** Kedalaman rata-rata seluruh lantai (nilai di titik berat; tepat untuk bidang miring linear). */
export function avgDepth(r: PeilRoom): number {
  if (!hasPeil(r)) return 0;
  const poly = localPoly(r);
  const [cx, cy] = centroidOf(poly);
  if (!r.peil_slope) return Math.max(0, -num(r.peil));
  // Bila sebagian di atas ±0,00, rata-rata kedalaman titik sudut + titik berat (cukup untuk estimasi galian).
  const ds = [...poly.map(([x, y]) => depthAt(r, poly, x, y)), depthAt(r, poly, cx, cy)];
  const allBelow = poly.every(([x, y]) => peilAt(r, poly, x, y) <= 0);
  return allBelow ? depthAt(r, poly, cx, cy) : ds.reduce((a, b) => a + b, 0) / ds.length;
}

/**
 * Galian tanah ruangan rendah (m³, satu unit). 0 bila dimatikan atau tidak lebih rendah.
 * Revisi 17 Des: `e0` = elevasi ±0,00 dari tanah (m); yang digali hanya bagian di bawah muka tanah.
 */
export function peilGalian(r: PeilRoom, area = polyArea(localPoly(r)), e0 = 0): number {
  if (!hasPeil(r) || r.peil_galian === false) return 0;
  return area * Math.max(0, avgDepth(r) - Math.max(0, e0));
}

/** Nama sisi untuk keterangan: Depan/Kanan/Belakang/Kiri (4 sisi) atau Sisi n. */
export function peilSideName(r: Pick<RabRoom, 'poly' | 'rot'>, i: number): string {
  return roomSideLabels(r)[i] ?? `Sisi ${i + 1}`;
}

/** Faktor luas lantai miring: panjang miring / panjang datar. 1 bila datar. */
export function slopeFactor(r: PeilRoom): number {
  if (!r.peil_slope) return 1;
  const fr = slopeFrame(r, localPoly(r));
  if (!fr) return 1;
  const d = Math.abs(num(r.peil_slope.lip) - num(r.peil));
  return Math.sqrt(1 + (d / fr.D) ** 2);
}

/**
 * Tambahan tinggi dinding ruangan rendah: dinding turun sampai lantai ruangan (luas = Σ panjang tertutup × kedalaman
 * rata-rata sisi). Sisi yang memakai penahan tanah tidak menambah bata (bagian bawahnya diisi penahan), tetapi
 * muka dalamnya tetap diplester.
 */
export function peilWallExtra(r: PeilRoom, closedLen: (side: number) => number, bataFactor: (side: number) => number): { bata: number; face: number } {
  if (!hasPeil(r)) return { bata: 0, face: 0 };
  const poly = localPoly(r);
  let bata = 0;
  let face = 0;
  for (let i = 0; i < r.sides.length; i++) {
    if (r.sides[i] === 'TERBUKA') continue;
    const a = closedLen(i) * sideAvgDepth(r, i, poly);
    if (!(a > 0)) continue;
    face += a;
    if (!r.retain?.some((x) => x.side === i)) bata += a * bataFactor(i);
  }
  return { bata, face };
}

/** Teks peil, mis. −0,50 / ±0,00 / +0,15. */
export function fmtPeil(v: number): string {
  const a = Math.abs(Math.round(v * 100) / 100);
  const s = a.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return a < 0.005 ? `±${s}` : `${v < 0 ? '-' : '+'}${s}`;
}

/** Ringkasan teks peil untuk label denah. */
export function peilLabel(r: PeilRoom): string {
  if (r.peil_slope) return `Peil ${fmtPeil(num(r.peil))} s/d ${fmtPeil(num(r.peil_slope.lip))}`;
  return `Peil ${fmtPeil(num(r.peil))}`;
}
