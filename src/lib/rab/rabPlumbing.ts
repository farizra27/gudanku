/**
 * DWG Notulen 01 Tahap 7: Pemipaan dan Sanitasi.
 * Titik sanitasi (kloset, wastafel, ...) dan jalur pipa digambar di denah; panjang & jumlahnya
 * dihitung otomatis dan menggantikan taksiran kasar di Saran RAB bila gambar pemipaan sudah ada.
 * Fungsi murni; tanpa data pemipaan, semua keluaran lama tetap sama.
 */
import type { Prim } from './rabPlan';
import type { RabPipeKind, RabPlumbPointKind, RabSiteModel } from '@/types/rab';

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

/** Gambar titik (kotak kecil + kode) dan pipa (garis) di lantai ini. Layer SANITASI & PIPA. */
export function plumbingPrims(site: RabSiteModel, floor: number): Prim[] {
  const pl = site.plumbing;
  if (!pl) return [];
  const out: Prim[] = [];
  for (const p of pl.pipes) {
    if (p.floor !== floor) continue;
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
    const L = pipeLength(p.pts);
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
