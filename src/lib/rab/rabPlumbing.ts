/**
 * DWG Notulen 01 Tahap 7: Pemipaan dan Sanitasi.
 * Titik sanitasi (kloset, wastafel, ...) dan jalur pipa digambar di denah; panjang & jumlahnya
 * dihitung otomatis dan menggantikan taksiran kasar di Saran RAB bila gambar pemipaan sudah ada.
 * Fungsi murni; tanpa data pemipaan, semua keluaran lama tetap sama.
 */
import { assetFor, assetPrims } from './rabAssets';
import type { Prim } from './rabPlan';
import type { Pt } from './rabGeom';
import type { RabPipeKind, RabPlumbPipe, RabPlumbPointKind, RabSiteModel } from '@/types/rab';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;

export const POINT_LABEL: Record<RabPlumbPointKind, string> = {
  KLOSET: 'Kloset',
  WASTAFEL: 'Wastafel',
  SHOWER: 'Shower',
  KRAN: 'Kran',
  FLOOR_DRAIN: 'Floor drain',
  SEPTIC: 'Septictank',
  RESAPAN: 'Resapan',
  KONTROL: 'Bak kontrol',
};
export const POINT_SHORT: Record<RabPlumbPointKind, string> = {
  KLOSET: 'KL',
  WASTAFEL: 'WF',
  SHOWER: 'SH',
  KRAN: 'KR',
  FLOOR_DRAIN: 'FD',
  SEPTIC: 'ST',
  RESAPAN: 'RS',
  KONTROL: 'BK',
};
export const POINT_KINDS = Object.keys(POINT_LABEL) as RabPlumbPointKind[];
export const PIPE_LABEL: Record<RabPipeKind, string> = { BERSIH: 'Air bersih', KOTOR: 'Air kotor / bekas', HUJAN: 'Air hujan' };
export const PIPE_KINDS = Object.keys(PIPE_LABEL) as RabPipeKind[];
export const PIPE_DEFAULT_DIA: Record<RabPipeKind, number> = { BERSIH: 20, KOTOR: 75, HUJAN: 75 };
export const PIPE_COLOR: Record<RabPipeKind, string> = { BERSIH: '#0284c7', KOTOR: '#78350f', HUJAN: '#0d9488' };

export function hasPlumbing(site: RabSiteModel): boolean {
  const p = site.plumbing;
  return !!p && (p.points.length > 0 || p.pipes.length > 0);
}

export function pipeLength(pts: [number, number][]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}

/** Panjang satu pipa: datar = panjang jalur; Pipa Tegak = tinggi naik/turun. */
export function pipeLen(p: Pick<RabPlumbPipe, 'pts' | 'vert'>): number {
  return p.vert ? Math.max(0, Number(p.vert.h) || 0) : pipeLength(p.pts);
}

/** Notulen 02: kunci arah pipa ke kelipatan 45° dari titik sebelumnya. */
export function snapPipe45(prev: Pt, q: Pt): Pt {
  const dx = q[0] - prev[0];
  const dy = q[1] - prev[1];
  const L = Math.hypot(dx, dy);
  if (L < 1e-6) return q;
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const t = dx * ux + dy * uy;
  return [r3(prev[0] + ux * t), r3(prev[1] + uy * t)];
}

/**
 * Notulen 02: tempelkan titik pipa ke muka dalam dinding ruangan (as dinding digeser ke dalam ½ tebal dinding).
 * Dengan prev, titik digeser sepanjang arah prev→q (sudut 45° tetap) sampai muka dinding; tanpa prev, diproyeksikan tegak lurus.
 */
export function snapPipeToInnerWall(rooms: Pt[][], wallT: number, q: Pt, prev: Pt | null, tol = 0.3): Pt {
  let best: { p: Pt; d: number } | null = null;
  for (const poly of rooms) {
    if (poly.length < 3) continue;
    // arah normal ke dalam bergantung orientasi poligon
    const signed = poly.reduce((a, p, i) => {
      const b = poly[(i + 1) % poly.length];
      return a + (p[0] * b[1] - b[0] * p[1]);
    }, 0);
    const ccw = signed > 0;
    for (let i = 0; i < poly.length; i++) {
      const A = poly[i];
      const B = poly[(i + 1) % poly.length];
      const ex = B[0] - A[0];
      const ey = B[1] - A[1];
      const L = Math.hypot(ex, ey);
      if (L < 1e-6) continue;
      const ux = ex / L;
      const uy = ey / L;
      // normal kiri (-uy, ux) menunjuk ke dalam bila poligon CCW (sumbu y dunia ke bawah tetap konsisten dengan tanda luas)
      const nx = ccw ? -uy : uy;
      const ny = ccw ? ux : -ux;
      const off = wallT / 2;
      const A2: Pt = [A[0] + nx * off, A[1] + ny * off];
      // jarak titik ke garis muka dalam
      const s = (q[0] - A2[0]) * nx + (q[1] - A2[1]) * ny;
      const t = (q[0] - A2[0]) * ux + (q[1] - A2[1]) * uy;
      if (Math.abs(s) > tol || t < -off - 1e-6 || t > L + off + 1e-6) continue;
      let p: Pt = [q[0] - nx * s, q[1] - ny * s];
      if (prev) {
        const dx = q[0] - prev[0];
        const dy = q[1] - prev[1];
        const den = dx * nx + dy * ny;
        if (Math.abs(den) < 1e-9) continue; // sejajar muka dinding: jarak tidak bisa dikoreksi tanpa merusak sudut
        const k = ((A2[0] - prev[0]) * nx + (A2[1] - prev[1]) * ny) / den;
        if (k <= 0) continue;
        p = [prev[0] + dx * k, prev[1] + dy * k];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) > tol) continue;
      }
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (!best || d < best.d) best = { p: [r3(p[0]), r3(p[1])], d };
    }
  }
  return best ? best.p : q;
}

/** Gambar titik (kotak kecil + kode) dan pipa (garis) di lantai ini. Layer SANITASI & PIPA. */
export function plumbingPrims(site: RabSiteModel, floor: number): Prim[] {
  const pl = site.plumbing;
  if (!pl) return [];
  const out: Prim[] = [];
  for (const p of pl.pipes) {
    if (p.floor !== floor) continue;
    if (p.vert && p.pts.length) {
      // Pipa Tegak: lingkaran + silang, keterangan arah & tinggi.
      const [x, y] = p.pts[0];
      const r = 0.09;
      out.push({ k: 'A', layer: 'PIPA', cx: r3(x), cy: r3(y), r, a0: 0, a1: 359.9 });
      out.push({ k: 'L', layer: 'PIPA', x1: r3(x - r * 0.7), y1: r3(y - r * 0.7), x2: r3(x + r * 0.7), y2: r3(y + r * 0.7) });
      out.push({ k: 'L', layer: 'PIPA', x1: r3(x - r * 0.7), y1: r3(y + r * 0.7), x2: r3(x + r * 0.7), y2: r3(y - r * 0.7) });
      out.push({ k: 'T', layer: 'PIPA', x: r3(x), y: r3(y + r + 0.12), h: 0.11, text: `PT ${p.vert.dir === 'NAIK' ? 'naik' : 'turun'} ${String(r2(p.vert.h)).replace('.', ',')} m \u00d8${p.dia}` });
      continue;
    }
    for (let i = 1; i < p.pts.length; i++) out.push({ k: 'L', layer: 'PIPA', x1: r3(p.pts[i - 1][0]), y1: r3(p.pts[i - 1][1]), x2: r3(p.pts[i][0]), y2: r3(p.pts[i][1]) });
    if (p.pts.length >= 2) {
      const a = p.pts[0];
      const b = p.pts[1];
      out.push({ k: 'T', layer: 'PIPA', x: r3((a[0] + b[0]) / 2), y: r3((a[1] + b[1]) / 2 - 0.08), h: 0.12, text: `${p.kind === 'BERSIH' ? 'AB' : p.kind === 'KOTOR' ? 'AK' : 'AH'} \u00d8${p.dia}` });
    }
  }
  const h = 0.1;
  for (const q of pl.points) {
    if (q.floor !== floor) continue;
    const as = assetFor(q.kind);
    if (as) {
      // Master Finishing: simbol titik sanitasi diganti aset impor.
      out.push(...assetPrims(as, q.x, q.y, as.w_m, as.l_m, 0, 'SANITASI'));
      out.push({ k: 'T', layer: 'SANITASI', x: r3(q.x), y: r3(q.y - as.l_m / 2 - 0.06), h: 0.12, text: POINT_SHORT[q.kind] });
      continue;
    }
    const c: [number, number][] = [[q.x - h, q.y - h], [q.x + h, q.y - h], [q.x + h, q.y + h], [q.x - h, q.y + h]];
    for (let i = 0; i < 4; i++) out.push({ k: 'L', layer: 'SANITASI', x1: r3(c[i][0]), y1: r3(c[i][1]), x2: r3(c[(i + 1) % 4][0]), y2: r3(c[(i + 1) % 4][1]) });
    out.push({ k: 'T', layer: 'SANITASI', x: r3(q.x), y: r3(q.y - h - 0.06), h: 0.12, text: POINT_SHORT[q.kind] });
  }
  return out;
}

export interface PlumbSummary {
  points: Record<RabPlumbPointKind, number>;
  pipes: { kind: RabPipeKind; dia: number; m: number }[];
  pipeTotal: Record<RabPipeKind, number>;
}

export function plumbingSummary(site: RabSiteModel): PlumbSummary {
  const points = Object.fromEntries(POINT_KINDS.map((k) => [k, 0])) as Record<RabPlumbPointKind, number>;
  const pipeTotal = { BERSIH: 0, KOTOR: 0, HUJAN: 0 } as Record<RabPipeKind, number>;
  const by = new Map<string, { kind: RabPipeKind; dia: number; m: number }>();
  for (const q of site.plumbing?.points || []) points[q.kind]++;
  for (const p of site.plumbing?.pipes || []) {
    const L = pipeLen(p);
    pipeTotal[p.kind] += L;
    const key = `${p.kind}|${p.dia}`;
    const e = by.get(key) || { kind: p.kind, dia: p.dia, m: 0 };
    e.m += L;
    by.set(key, e);
  }
  for (const k of PIPE_KINDS) pipeTotal[k] = r2(pipeTotal[k]);
  return { points, pipes: [...by.values()].map((e) => ({ ...e, m: r2(e.m) })).sort((a, b) => a.kind.localeCompare(b.kind) || a.dia - b.dia), pipeTotal };
}

/** Baris RAB dari gambar pemipaan: [nama, satuan, volume, penjelasan]. Kosong bila belum ada gambar. */
export function plumbingRows(site: RabSiteModel): [string, string, number, string][] {
  if (!hasPlumbing(site)) return [];
  const s = plumbingSummary(site);
  const rows: [string, string, number, string][] = [];
  const unit: Partial<Record<RabPlumbPointKind, string>> = { KLOSET: 'unit', WASTAFEL: 'unit', SHOWER: 'set', KRAN: 'set', FLOOR_DRAIN: 'unit', SEPTIC: 'unit', RESAPAN: 'unit', KONTROL: 'unit' };
  for (const k of POINT_KINDS) if (s.points[k] > 0) rows.push([POINT_LABEL[k], unit[k] || 'unit', s.points[k], `${s.points[k]} titik digambar di denah`]);
  for (const p of s.pipes) rows.push([`Pipa ${PIPE_LABEL[p.kind].toLowerCase()} \u00d8${p.dia} mm`, "m'", p.m, `panjang jalur pipa di denah ${p.m} m`]);
  return rows;
}
