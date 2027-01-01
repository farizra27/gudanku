/**
 * DWG Notulen 01 Tahap 7: Pemipaan dan Sanitasi.
 * Titik sanitasi (kloset, wastafel, ...) dan jalur pipa digambar di denah; panjang & jumlahnya
 * dihitung otomatis dan menggantikan taksiran kasar di Saran RAB bila gambar pemipaan sudah ada.
 * Fungsi murni; tanpa data pemipaan, semua keluaran lama tetap sama.
 */
import { assetFor, assetPrims } from './rabAssetReg';
import type { Prim } from './rabPlan';
import type { Pt } from './rabGeom';
import { beamDimsAt } from './rabElevation';
import type { MasterMaterialSpec, RabPipeKind, RabPlumbPipe, RabPlumbPointKind, RabSiteModel } from '@/types/rab';
import { pipeBatang, pipeRef } from './rabPieceQty';
import { floorKey } from './rabPlan';
import { FIXTURE_POINT, fixtureSnapPts } from './rabFurniture';
import type { RabPlumbPoint } from '@/types/rab';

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
  KRAN_WC: 'Kran WC (jet shower)',
  WATER_HEATER: 'Water heater',
  ROOF_DRAIN: 'Roof drain',
  BUANG_HUJAN: 'Pembuangan air hujan',
  BUANG_GOT: 'Pembuangan got / selokan',
  SUMUR_BOR: 'Sumur bor',
  POMPA_TARIK: 'Pompa tarik',
  POMPA_DORONG: 'Pompa dorong',
  GROUND_TANK: 'Ground tank',
  METERAN_AIR: 'Meteran PDAM',
  PIPA_ANGIN: 'Ujung pipa angin',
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
  KRAN_WC: 'KW',
  WATER_HEATER: 'WH',
  ROOF_DRAIN: 'RD',
  BUANG_HUJAN: 'PAH',
  BUANG_GOT: 'PG',
  SUMUR_BOR: 'SB',
  POMPA_TARIK: 'PT',
  POMPA_DORONG: 'PD',
  GROUND_TANK: 'GT',
  METERAN_AIR: 'MA',
  PIPA_ANGIN: 'PA',
};
export const POINT_KINDS = Object.keys(POINT_LABEL) as RabPlumbPointKind[];
/** Revisi 15 Des: titik sanitasi yang digambar di tab Pemipaan (kloset/wastafel/shower/kran pindah ke Finishing). */
export const SAN_KINDS: RabPlumbPointKind[] = ['SEPTIC', 'RESAPAN', 'KONTROL', 'FLOOR_DRAIN', 'ROOF_DRAIN', 'BUANG_HUJAN', 'BUANG_GOT', 'SUMUR_BOR', 'POMPA_TARIK', 'POMPA_DORONG', 'GROUND_TANK', 'METERAN_AIR', 'PIPA_ANGIN'];
/** Titik yang tertanam di tanah: tampil di tab Ground (2D & 3D), bukan di Lantai 1. */
export const BURIED_KINDS: RabPlumbPointKind[] = ['SEPTIC', 'RESAPAN', 'KONTROL', 'GROUND_TANK'];
/** Tebal tutup beton septictank, resapan & bak kontrol (m); sudah termasuk dalam kedalaman yang diisi. */
export const SAN_LID = 0.1;
/** Ukuran bawaan titik sanitasi: P × L × kedalaman (m). */
export const SAN_SIZE: Partial<Record<RabPlumbPointKind, [number, number, number]>> = {
  SEPTIC: [1.2, 2.0, 1.5],
  RESAPAN: [1.0, 1.0, 1.5],
  KONTROL: [0.4, 0.4, 0.5],
  FLOOR_DRAIN: [0.12, 0.12, 0.08],
  BUANG_HUJAN: [0.3, 0.3, 0.3],
  BUANG_GOT: [0.3, 0.3, 0.3],
  SUMUR_BOR: [0.6, 0.6, 30],
  POMPA_TARIK: [0.45, 0.28, 0.35],
  POMPA_DORONG: [0.3, 0.24, 0.3],
  GROUND_TANK: [2, 1.5, 1.8],
  METERAN_AIR: [0.4, 0.25, 0.25],
};
/** Ukuran pipa bawaan titik air hujan (inci). */
const POINT_INCH: Partial<Record<RabPlumbPointKind, string>> = { ROOF_DRAIN: '2', BUANG_HUJAN: '3', BUANG_GOT: '3', PIPA_ANGIN: '2' };
export const hasPointInch = (k: RabPlumbPointKind) => !!POINT_INCH[k];
export const pointInch = (q: Pick<RabPlumbPoint, 'kind' | 'inch'>) => q.inch || POINT_INCH[q.kind] || '3';
/** Diameter luar pipa PVC (m) per ukuran inci. */
const OD: Record<string, number> = { '0.5': 0.022, '0.75': 0.026, '1': 0.032, '1.5': 0.048, '2': 0.06, '3': 0.089, '4': 0.114 };
export const wallOd = (inch: string) => OD[inch] ?? 0.089;
/** Pembuangan ke luar rumah (air hujan & got). */
export const OUTLET_KINDS: RabPlumbPointKind[] = ['BUANG_HUJAN', 'BUANG_GOT'];
/** Tampilan pembuangan: 1 = bak bergril di tanah, 2 = ujung pipa. Di lantai atas selalu ujung pipa. */
export const outletLook = (q: Pick<RabPlumbPoint, 'floor' | 'look'>): 1 | 2 => (q.floor > 1 ? 2 : q.look ?? 1);
/** Tinggi as ujung pipa pembuangan air hujan dari lantainya (m). */
export const SPOUT_Z = 0.15;
/** Badan roof drain di dalam dak (m); di bawahnya pipa turun jaringan otomatis. */
export const DRAIN_STUB = 0.05;
/** Atur panjang pipa turun satu roof drain (null = otomatis); `mates` = roof drain di rangkaian pipa yang sama, yang mengikutinya. */
export function setDrop(site: RabSiteModel, id: string, drop: number | null, mates: string[]): RabSiteModel {
  const pl = site.plumbing;
  if (!pl) return site;
  const points = pl.points.map((q) => {
    if (q.id !== id && !mates.includes(q.id)) return q;
    const { drop: _old, ...rest } = q;
    return q.id === id && drop != null ? { ...rest, drop: r3(drop) } : rest;
  });
  return { ...site, plumbing: { ...pl, points } };
}
/** Tinggi bawaan ujung pipa angin septictank dari lantai / tanah (m). */
export const VENT_Z = 2;
/** Titik yang elevasinya bisa diatur. */
export const ELEV_KINDS: RabPlumbPointKind[] = ['SUMUR_BOR', 'METERAN_AIR', 'POMPA_TARIK', 'POMPA_DORONG', 'PIPA_ANGIN'];
/** Elevasi sumber air dari muka tanah / lantai (m). Sumur bor bawaannya tertanam di bawah tutup bak. */
export const pointElev = (q: Pick<RabPlumbPoint, 'kind' | 'elev'>): number => (!ELEV_KINDS.includes(q.kind) ? 0 : Number.isFinite(q.elev) ? Number(q.elev) : q.kind === 'SUMUR_BOR' ? -0.7 : q.kind === 'PIPA_ANGIN' ? VENT_Z : 0);
/** Batas elevasi titik (m): ujung pipa angin selalu di atas lantai. */
export const elevRange = (q: Pick<RabPlumbPoint, 'kind'>): [number, number] => (q.kind === 'PIPA_ANGIN' ? [0.3, 12] : [-3, 2]);
/** Tertanam di dalam bak bertutup rata tanah. */
export const inPit = (q: Pick<RabPlumbPoint, 'kind' | 'elev'>) => pointElev(q) < -0.05;
/** Ukuran titik sanitasi (m). Titik lama tanpa ukuran = kotak 0,2 m. */
export function sanBox(q: Pick<RabPlumbPoint, 'kind' | 'w' | 'l' | 'd' | 'inch'>): { w: number; l: number; d: number } {
  if (q.kind === 'ROOF_DRAIN' || q.kind === 'PIPA_ANGIN') {
    const s = r3(wallOd(pointInch(q)) * 2.1);
    return { w: s, l: s, d: 0 };
  }
  const dflt = SAN_SIZE[q.kind] || [0.2, 0.2, 0];
  const pos = (v: unknown, d: number) => (Number(v) > 0 ? Number(v) : d);
  return { w: pos(q.w, dflt[0]), l: pos(q.l, dflt[1]), d: pos(q.d, dflt[2]) };
}
export const TANK_DEFAULT = { mat: 'BETON' as const, wall: 0.15, base: 0.15, lid: 0.12, hole: 0.6, finish: 'ACI' as const, bar_d: 10, bar_s: 0.15 };
/** Ruang udara di atas muka air ground tank (m), tempat pelampung & pipa luber. */
export const TANK_AIR = 0.2;
/** Bentuk ground tank dari ukuran luarnya: tebal, ruang dalam, lubang orang [u, v, sisi], dan isi air (liter). */
export function tankShape(q: Pick<RabPlumbPoint, 'kind' | 'w' | 'l' | 'd' | 'inch' | 'tank'>) {
  const { w, l, d } = sanBox(q);
  const o = { ...TANK_DEFAULT, ...q.tank };
  const iw = r3(Math.max(0.1, w - 2 * o.wall));
  const il = r3(Math.max(0.1, l - 2 * o.wall));
  const ih = r3(Math.max(0.1, d - o.base - o.lid));
  const m = r3(Math.min(o.hole, iw, il));
  const water = r3(Math.max(0, ih - TANK_AIR));
  return { ...o, w, l, d, iw, il, ih, water, hole: [r3(-iw / 2 + m / 2), r3(-il / 2 + m / 2), m] as [number, number, number], liter: iw * il * water * 1000 };
}
/** Titik acuan snap pipa: pusat & tengah sisi titik sanitasi, titik sambung furnitur sanitasi & lubang tower air. */
export function plumbSnapPts(site: RabSiteModel, floor: number): Pt[] {
  const out: Pt[] = [];
  for (const q of site.plumbing?.points || []) {
    if (q.floor !== floor) continue;
    out.push([q.x, q.y]);
    if (BURIED_KINDS.includes(q.kind)) {
      const { w, l } = sanBox(q);
      out.push([r3(q.x - w / 2), q.y], [r3(q.x + w / 2), q.y], [q.x, r3(q.y - l / 2)], [q.x, r3(q.y + l / 2)]);
    }
  }
  out.push(...fixtureSnapPts(site, floor));
  return out;
}
export function nearestSnap(pts: Pt[], p: Pt, tol = 0.25): Pt | null {
  let best: Pt | null = null;
  let bd = tol;
  for (const q of pts) {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  return best;
}
export const PIPE_LABEL: Record<RabPipeKind, string> = { BERSIH: 'Air bersih', KOTOR: 'Air kotor / bekas', HUJAN: 'Air hujan' };
export const PIPE_KINDS = Object.keys(PIPE_LABEL) as RabPipeKind[];
export const PIPE_DEFAULT_DIA: Record<RabPipeKind, number> = { BERSIH: 20, KOTOR: 75, HUJAN: 75 };
export const PIPE_COLOR: Record<RabPipeKind, string> = { BERSIH: '#0284c7', KOTOR: '#78350f', HUJAN: '#0d9488' };
/** Pipa air bersih: makin besar pipanya makin gelap birunya. */
const CLEAN_SHADE: Record<string, string> = { '0.5': '#5cc8fa', '0.75': '#0284c7', '1': '#1e3a8a', '1.5': '#172554', '2': '#0f1a3d' };
export const pipeShade = (kind: RabPipeKind, inch: string): string => (kind === 'BERSIH' && CLEAN_SHADE[inch]) || PIPE_COLOR[kind];

/** Revisi 14 Des: ukuran pipa dalam inci (chip), dengan padanan diameter nominal mm untuk data lama. */
export const INCH_SIZES = ['0.5', '0.75', '1', '1.5', '2', '3', '4'] as const;
export const INCH_LABEL: Record<string, string> = { '0.5': '½"', '0.75': '¾"', '1': '1"', '1.5': '1½"', '2': '2"', '3': '3"', '4': '4"' };
export const INCH_CHIP: Record<string, string> = { '0.5': '0.5"', '0.75': '0.75" (3/4")', '1': '1"', '1.5': '1.5"', '2': '2"', '3': '3"', '4': '4"' };
export const INCH_MM: Record<string, number> = { '0.5': 15, '0.75': 20, '1': 25, '1.5': 40, '2': 50, '3': 80, '4': 100 };
export const PIPE_DEFAULT_INCH: Record<RabPipeKind, string> = { BERSIH: '0.75', KOTOR: '3', HUJAN: '3' };
/** Label ukuran pipa: inci (baru) atau Ø mm (data lama). */
export const pipeSize = (p: Pick<RabPlumbPipe, 'inch' | 'dia'>) => (p.inch ? INCH_LABEL[p.inch] ?? `${p.inch}"` : `Ø${p.dia} mm`);
/** Elevasi titik ke-i (cm). */
export const zAt = (p: Pick<RabPlumbPipe, 'z'>, i: number) => Number(p.z?.[i]) || 0;

/** Batas atas elevasi lantai: tinggi dinding + setengah tinggi balok (as balok induk), cm. */
export function elevMax(site: RabSiteModel, floor: number): number {
  const hs = site.rooms.filter((r) => floorKey(r) === floor).map((r) => Number(r.height) || 0);
  const wall = hs.length ? Math.max(...hs) : 3;
  const beam = beamDimsAt(site, floor).h;
  return Math.round((wall + beam / 2) * 100);
}

/** Tinggi dasar lantai dari ±0,00 (m): jumlah (tinggi dinding + tebal dak) lantai-lantai di bawahnya. */
export function floorBase(site: RabSiteModel, floor: number): number {
  const fl = [...new Set(site.rooms.map(floorKey))].sort((a, b) => a - b);
  const slab = Number(site.structure?.slab_t) || 0.12;
  let base = 0;
  for (const f of fl) {
    if (f >= floor || f < 1) continue;
    const hs = site.rooms.filter((r) => floorKey(r) === f).map((r) => Number(r.height) || 0);
    base += (hs.length ? Math.max(...hs) : 3) + slab;
  }
  return base;
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (v: number[]) => '#' + v.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
/** Warna pipa menurut elevasi: makin dalam makin gelap, makin tinggi makin cerah. */
export function elevColor(kind: RabPipeKind, zcm: number, maxcm = 315): string {
  const base = hex(PIPE_COLOR[kind]);
  if (zcm <= 0) {
    const t = Math.min(1, -zcm / 150) * 0.6;
    return toHex(base.map((x) => x * (1 - t)));
  }
  const t = Math.min(1, zcm / Math.max(50, maxcm)) * 0.6;
  return toHex(base.map((x) => x + (255 - x) * t));
}

export interface Knee {
  i: number;
  deg: 45 | 90;
  x: number;
  y: number;
}
/** Revisi 14 Des: knee 45°/90° di tiap belokan pipa (sudut belok antar ruas, 3D termasuk elevasi). */
export function pipeKnees(p: Pick<RabPlumbPipe, 'pts' | 'z' | 'vert'>): Knee[] {
  if (p.vert) return [];
  const out: Knee[] = [];
  const P = p.pts.map((q, i) => [q[0], q[1], zAt(p, i) / 100]);
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i].map((v, k) => v - P[i - 1][k]);
    const b = P[i + 1].map((v, k) => v - P[i][k]);
    const la = Math.hypot(...a);
    const lb = Math.hypot(...b);
    if (la < 1e-6 || lb < 1e-6) continue;
    const cos = Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)));
    const bend = (Math.acos(cos) * 180) / Math.PI;
    if (Math.abs(bend - 90) <= 8) out.push({ i, deg: 90, x: P[i][0], y: P[i][1] });
    else if (Math.abs(bend - 45) <= 8) out.push({ i, deg: 45, x: P[i][0], y: P[i][1] });
  }
  return out;
}

export function hasPlumbing(site: RabSiteModel): boolean {
  const p = site.plumbing;
  // Ground tank punya bagian RAB sendiri (Pekerjaan Ground Tank), jadi tidak mengganti taksiran sanitasi.
  return !!p && (p.points.some((q) => q.kind !== 'GROUND_TANK') || p.pipes.length > 0);
}

export function pipeLength(pts: [number, number][]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}

/** Panjang satu pipa: datar = panjang jalur; Pipa Tegak = tinggi naik/turun. */
export function pipeLen(p: Pick<RabPlumbPipe, 'pts' | 'vert' | 'z'>): number {
  if (p.vert) return Math.max(0, Number(p.vert.h) || 0);
  if (!p.z?.length) return pipeLength(p.pts);
  // Revisi 14 Des: panjang 3D (selisih elevasi ikut dihitung).
  let L = 0;
  for (let i = 1; i < p.pts.length; i++) L += Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1], (zAt(p, i) - zAt(p, i - 1)) / 100);
  return L;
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
    const mx = elevMax(site, floor);
    for (let i = 1; i < p.pts.length; i++) {
      const a = p.pts[i - 1];
      const b = p.pts[i];
      const za = zAt(p, i - 1);
      const zb = zAt(p, i);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.005) {
        // Revisi 14 Des: ruas tegak (titik sama, elevasi berbeda) → lingkaran + keterangan naik/turun.
        const r = 0.08;
        out.push({ k: 'A', layer: 'PIPA', cx: r3(b[0]), cy: r3(b[1]), r, a0: 0, a1: 359.9 });
        out.push({ k: 'T', layer: 'PIPA', x: r3(b[0]), y: r3(b[1] + r + 0.1), h: 0.1, text: `${zb > za ? '↑' : '↓'} ${Math.round(Math.abs(zb - za))} cm` });
        continue;
      }
      const c = p.z?.length ? elevColor(p.kind, (za + zb) / 2, mx) : undefined;
      out.push({ k: 'L', layer: 'PIPA', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]), ...(c ? { c } : {}) });
    }
    if (p.pts.length >= 2) {
      const a = p.pts[0];
      const b = p.pts[1];
      const lbl = `${p.kind === 'BERSIH' ? 'AB' : p.kind === 'KOTOR' ? 'AK' : 'AH'} ${p.inch ? INCH_LABEL[p.inch] ?? p.inch : `\u00d8${p.dia}`}`;
      out.push({ k: 'T', layer: 'PIPA', x: r3((a[0] + b[0]) / 2), y: r3((a[1] + b[1]) / 2 - 0.08), h: 0.12, text: lbl });
    }
    if (p.z?.length) {
      // Elevasi di ujung-ujung pipa.
      for (const i of [0, p.pts.length - 1]) out.push({ k: 'T', layer: 'PIPA', x: r3(p.pts[i][0] + 0.12), y: r3(p.pts[i][1] + 0.12), h: 0.09, text: `EL ${zAt(p, i) > 0 ? '+' : ''}${Math.round(zAt(p, i))}` });
    }
    for (const k of pipeKnees(p)) out.push({ k: 'T', layer: 'PIPA', x: r3(k.x), y: r3(k.y - 0.1), h: 0.09, text: `K${k.deg}` });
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
    if (SAN_KINDS.includes(q.kind)) {
      out.push(...sanPrims(q));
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
  pipes: { kind: RabPipeKind; dia: number; inch?: string; size: string; m: number }[];
  pipeTotal: Record<RabPipeKind, number>;
  /** Revisi 14 Des: jumlah knee per jenis, ukuran & sudut. */
  knees: { kind: RabPipeKind; size: string; deg: 45 | 90; n: number }[];
}

export function plumbingSummary(site: RabSiteModel): PlumbSummary {
  const points = Object.fromEntries(POINT_KINDS.map((k) => [k, 0])) as Record<RabPlumbPointKind, number>;
  const pipeTotal = { BERSIH: 0, KOTOR: 0, HUJAN: 0 } as Record<RabPipeKind, number>;
  const by = new Map<string, { kind: RabPipeKind; dia: number; inch?: string; size: string; m: number }>();
  const kn = new Map<string, { kind: RabPipeKind; size: string; deg: 45 | 90; n: number }>();
  for (const q of site.plumbing?.points || []) points[q.kind]++;
  // Revisi 15 Des: kloset / wastafel / shower / kran digambar di Finishing (furnitur sanitasi).
  for (const f of site.furniture || []) {
    const k = FIXTURE_POINT[f.kind];
    if (k) points[k]++;
  }
  for (const p of site.plumbing?.pipes || []) {
    const L = pipeLen(p);
    pipeTotal[p.kind] += L;
    const size = pipeSize(p);
    const key = `${p.kind}|${size}`;
    const e = by.get(key) || { kind: p.kind, dia: p.inch ? INCH_MM[p.inch] ?? p.dia : p.dia, ...(p.inch ? { inch: p.inch } : {}), size, m: 0 };
    e.m += L;
    by.set(key, e);
    for (const k of pipeKnees(p)) {
      const kk = `${p.kind}|${size}|${k.deg}`;
      const ke = kn.get(kk) || { kind: p.kind, size, deg: k.deg, n: 0 };
      ke.n++;
      kn.set(kk, ke);
    }
  }
  for (const k of PIPE_KINDS) pipeTotal[k] = r2(pipeTotal[k]);
  return {
    points,
    pipes: [...by.values()].map((e) => ({ ...e, m: r2(e.m) })).sort((a, b) => a.kind.localeCompare(b.kind) || a.dia - b.dia),
    pipeTotal,
    knees: [...kn.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.size.localeCompare(b.size) || a.deg - b.deg),
  };
}

/** Baris RAB: [nama, satuan, volume, penjelasan]. */
export type PlumbRow = [string, string, number, string];

export function pipeRow(site: RabSiteModel, p: PlumbSummary['pipes'][number], specs?: MasterMaterialSpec[]): PlumbRow {
  // Revisi 16 Des (B5): jumlah batang dari Master Spesifikasi (panjang per batang) ditulis di penjelasan.
  const ref = pipeRef(site, p.kind, p.size);
  const b = ref ? pipeBatang(p.m, ref, specs) : null;
  return [p.inch ? `Pipa ${PIPE_LABEL[p.kind].toLowerCase()} ${p.size}` : `Pipa ${PIPE_LABEL[p.kind].toLowerCase()} \u00d8${p.dia} mm`, "m'", p.m, `panjang jalur pipa (termasuk naik/turun elevasi) ${p.m} m${b ? ` · beli ≈ ${b.detail}` : ''}`];
}

/** Baris RAB dari gambar pemipaan. Kosong bila belum ada gambar. `s` = ringkasan yang dipakai (bisa ditambah pipa otomatis). */
export function plumbingRows(site: RabSiteModel, specs?: MasterMaterialSpec[], s: PlumbSummary = plumbingSummary(site)): PlumbRow[] {
  if (!hasPlumbing(site)) return [];
  const rows: PlumbRow[] = [];
  const unit: Partial<Record<RabPlumbPointKind, string>> = { KLOSET: 'unit', WASTAFEL: 'unit', SHOWER: 'set', KRAN: 'set', FLOOR_DRAIN: 'unit', SEPTIC: 'unit', RESAPAN: 'unit', KONTROL: 'unit', KRAN_WC: 'set', SUMUR_BOR: 'titik', BUANG_HUJAN: 'titik', BUANG_GOT: 'titik', PIPA_ANGIN: 'bh', METERAN_AIR: 'titik' };
  for (const k of POINT_KINDS) if (s.points[k] > 0 && !hasPointInch(k) && k !== 'SUMUR_BOR' && k !== 'GROUND_TANK') rows.push([POINT_LABEL[k], unit[k] || 'unit', s.points[k], `${s.points[k]} titik digambar di denah`]);
  // Roof drain & pembuangan air hujan per ukuran pipa; sumur bor per kedalaman.
  const by = new Map<string, { k: RabPlumbPointKind; n: number }>();
  for (const q of site.plumbing?.points || []) {
    if (!hasPointInch(q.kind) && q.kind !== 'SUMUR_BOR') continue;
    const name = q.kind === 'SUMUR_BOR' ? `${POINT_LABEL[q.kind]} dalam ${String(r2(sanBox(q).d)).replace('.', ',')} m` : `${POINT_LABEL[q.kind]} ${INCH_LABEL[pointInch(q)] ?? pointInch(q)}`;
    by.set(name, { k: q.kind, n: (by.get(name)?.n || 0) + 1 });
  }
  for (const [name, e] of by) rows.push([name, unit[e.k] || 'unit', e.n, `${e.n} titik digambar di denah`]);
  // Revisi 15 Des: titik sanitasi berukuran (galian & pasangan) ditulis ukurannya.
  for (const q of site.plumbing?.points || []) {
    if (!BURIED_KINDS.includes(q.kind) || q.kind === 'GROUND_TANK') continue;
    const { w, l, d } = sanBox(q);
    rows.push([`Galian ${POINT_LABEL[q.kind].toLowerCase()} ${r2(w)}×${r2(l)}×${r2(d)} m`, 'm3', r2(w * l * d), `${r2(w)} × ${r2(l)} × ${r2(d)} m`]);
    rows.push([`Tutup beton ${Math.round(SAN_LID * 100)} cm ${POINT_LABEL[q.kind].toLowerCase()} ${r2(w)}×${r2(l)} m`, 'm2', r2(w * l), `${r2(w)} × ${r2(l)} m, sudah termasuk dalam ukuran luar`]);
  }
  for (const p of s.pipes) rows.push(pipeRow(site, p, specs));
  for (const k of s.knees) rows.push([`Knee ${k.deg}° pipa ${PIPE_LABEL[k.kind].toLowerCase()} ${k.size}`, 'bh', k.n, `${k.n} belokan ${k.deg}° di jalur pipa`]);
  return rows;
}

/** Septictank asal sebuah pipa angin: pilihannya, atau yang terdekat di unit yang sama. */
export function ventTank(points: RabPlumbPoint[], v: RabPlumbPoint): RabPlumbPoint | null {
  const all = points.filter((q) => q.kind === 'SEPTIC' && (q.unit_k ?? 0) === (v.unit_k ?? 0));
  const d = (q: RabPlumbPoint) => Math.hypot(q.x - v.x, q.y - v.y);
  return all.find((q) => q.id === v.of) ?? all.sort((a, b) => d(a) - d(b))[0] ?? null;
}
/** Ujung pipa angin milik satu septictank. */
export const ventsOf = (site: Pick<RabSiteModel, 'plumbing'>, id: string): RabPlumbPoint[] => {
  const pts = site.plumbing?.points || [];
  return pts.filter((v) => v.kind === 'PIPA_ANGIN' && ventTank(pts, v)?.id === id);
};
/** Tambah ujung pipa angin 40 cm di samping septictank; selanjutnya digeser user. */
export function addVent(site: RabSiteModel, tank: RabPlumbPoint, id: string): RabSiteModel {
  const { w } = sanBox(tank);
  const a = ((Number(tank.rot) || 0) * Math.PI) / 180;
  const u = w / 2 + 0.4 + 0.3 * ventsOf(site, tank.id).length;
  const v: RabPlumbPoint = { id, kind: 'PIPA_ANGIN', floor: tank.floor, x: r2(tank.x + u * Math.cos(a)), y: r2(tank.y + u * Math.sin(a)), of: tank.id, ...(tank.unit_k ? { unit_k: tank.unit_k } : {}) };
  return { ...site, plumbing: { ...site.plumbing!, points: [...site.plumbing!.points, v] } };
}
/** Hapus titik pemipaan; pipa angin ikut terhapus bersama septictanknya. */
export function dropPoint(site: RabSiteModel, id: string): RabSiteModel {
  const pl = site.plumbing;
  if (!pl) return site;
  const gone = new Set([id, ...ventsOf(site, id).map((q) => q.id)]);
  const points = pl.points.filter((q) => !gone.has(q.id));
  return { ...site, plumbing: points.length || pl.pipes.length ? { ...pl, points } : undefined };
}

/** Tutup di muka tanah [u, v, ukuran] (m) dari pusat titiknya: dop 4" septictank, lubang orang ground tank. */
export function lidSpot(q: RabPlumbPoint): [number, number, number] | null {
  if (q.kind === 'SEPTIC') return [0, r3(-sanBox(q).l * 0.25), 0.13];
  if (q.kind === 'GROUND_TANK') {
    const [u, v, m] = tankShape(q).hole;
    return [u, v, r3(m + 0.06)];
  }
  return null;
}

/** Gambar titik pemipaan di denah: septictank 2 ruang, resapan berisi batu, bak kontrol, floor/roof drain, buang air hujan, sumur bor, pompa. */
export function sanPrims(q: RabPlumbPoint): Prim[] {
  const out: Prim[] = [];
  const { w, l, d } = sanBox(q);
  const a = ((Number(q.rot) || 0) * Math.PI) / 180;
  const W = (u: number, v: number): [number, number] => [r3(q.x + u * Math.cos(a) - v * Math.sin(a)), r3(q.y + u * Math.sin(a) + v * Math.cos(a))];
  const seg = (u1: number, v1: number, u2: number, v2: number, wt?: number) => {
    const [x1, y1] = W(u1, v1);
    const [x2, y2] = W(u2, v2);
    out.push({ k: 'L', layer: 'SANITASI', x1, y1, x2, y2, ...(wt ? { w: wt } : {}) });
  };
  const box = (u0: number, v0: number, u1: number, v1: number, wt?: number) => {
    seg(u0, v0, u1, v0, wt);
    seg(u1, v0, u1, v1, wt);
    seg(u1, v1, u0, v1, wt);
    seg(u0, v1, u0, v0, wt);
  };
  const circ = (u: number, v: number, r: number) => {
    const [cx, cy] = W(u, v);
    out.push({ k: 'A', layer: 'SANITASI', cx, cy, r: r3(r), a0: 0, a1: 359.9 });
  };
  const hw = w / 2;
  const hl = l / 2;
  const t = Math.min(0.1, w / 8, l / 8);
  const inch = INCH_LABEL[pointInch(q)] ?? pointInch(q);
  const f2 = (v: number) => String(r2(v)).replace('.', ',');
  let text = POINT_SHORT[q.kind];
  switch (q.kind) {
    case 'FLOOR_DRAIN':
      box(-hw, -hl, hw, hl);
      for (let i = 1; i < 4; i++) seg(-hw + (w * i) / 4, -hl, -hw + (w * i) / 4, hl);
      break;
    case 'ROOF_DRAIN': {
      // Lingkaran pipa sesuai ukuran inci + kerah & saringan.
      const r = wallOd(pointInch(q)) / 2;
      circ(0, 0, r);
      circ(0, 0, hw);
      for (let i = 0; i < 8; i++) {
        const b = (i / 8) * Math.PI * 2;
        seg(Math.cos(b) * r, Math.sin(b) * r, Math.cos(b) * hw, Math.sin(b) * hw);
      }
      text = `RD ${inch}`;
      break;
    }
    case 'BUANG_GOT':
    case 'BUANG_HUJAN': {
      const name = q.kind === 'BUANG_GOT' ? 'Buang got' : 'Buang air hujan';
      if (outletLook(q) === 2) {
        // Ujung pipa dengan knee menghadap keluar + panah arah buang.
        const r = wallOd(pointInch(q)) / 2;
        seg(-r, -0.12, -r, 0.06, 1.4);
        seg(r, -0.12, r, 0.06, 1.4);
        seg(-r, -0.12, r, -0.12, 1.4);
        seg(-r * 1.35, 0, r * 1.35, 0);
        seg(-r * 1.35, 0.06, r * 1.35, 0.06, 1.4);
        seg(-r * 1.35, 0, -r * 1.35, 0.06);
        seg(r * 1.35, 0, r * 1.35, 0.06);
        seg(0, 0.1, 0, 0.26, 1.4);
        seg(-0.045, 0.2, 0, 0.26, 1.4);
        seg(0.045, 0.2, 0, 0.26, 1.4);
        text = `${name} ${inch}`;
        break;
      }
      // Bak bergril + pipa dan panah arah buang.
      const r = wallOd(pointInch(q)) / 2;
      const c = 0.12;
      box(-hw, c - hl, hw, c + hl, 1.4);
      for (let i = 1; i < 6; i++) seg(-hw + (w * i) / 6, c - hl, -hw + (w * i) / 6, c + hl);
      circ(0, c - hl, r);
      seg(0, c + hl, 0, c + hl + 0.2, 1.4);
      seg(-0.05, c + hl + 0.13, 0, c + hl + 0.2, 1.4);
      seg(0.05, c + hl + 0.13, 0, c + hl + 0.2, 1.4);
      text = `${name} ${inch}`;
      break;
    }
    case 'PIPA_ANGIN': {
      // Tampak atas: pipa tegak dengan T di ujungnya.
      const r = wallOd(pointInch(q)) / 2;
      circ(0, 0, r);
      box(-r * 2.6, -r * 0.8, r * 2.6, r * 0.8);
      text = `Pipa angin ${INCH_LABEL[pointInch(q)] ?? pointInch(q)}`;
      break;
    }
    case 'SUMUR_BOR':
      box(-hw, -hl, hw, hl, 1.4);
      circ(0, 0, Math.min(hw, hl) * 0.55);
      circ(0, 0, 0.057);
      seg(-hw * 0.55, 0, hw * 0.55, 0);
      seg(0, -hl * 0.55, 0, hl * 0.55);
      text = `Sumur bor ${f2(d)} m${inPit(q) ? ` · EL ${Math.round(pointElev(q) * 100)}` : ''}`;
      break;
    case 'POMPA_TARIK':
    case 'POMPA_DORONG': {
      box(-hw, -hl, hw, hl, 1.4);
      // Simbol pompa: lingkaran dengan segitiga arah aliran.
      const r = Math.min(hw, hl) * 0.75;
      circ(0, 0, r);
      seg(-r * 0.5, -r * 0.87, r, 0);
      seg(-r * 0.5, r * 0.87, r, 0);
      seg(-r * 0.5, -r * 0.87, -r * 0.5, r * 0.87);
      text = POINT_LABEL[q.kind];
      break;
    }
    case 'GROUND_TANK': {
      const k = tankShape(q);
      const c = k.wall;
      box(-hw, -hl, hw, hl, 1.4);
      box(-hw + c, -hl + c, hw - c, hl - c);
      // Lubang orang dengan silang, dan garis muka air.
      const [u, v, m] = [k.hole[0], k.hole[1], k.hole[2] / 2];
      box(u - m, v - m, u + m, v + m);
      seg(u - m, v - m, u + m, v + m);
      seg(u - m, v + m, u + m, v - m);
      text = `Ground tank ${Math.round(k.liter).toLocaleString('id-ID')} L`;
      break;
    }
    case 'METERAN_AIR':
      box(-hw, -hl, hw, hl, 1.4);
      circ(0, 0, Math.min(hw, hl) * 0.7);
      seg(0, 0, Math.min(hw, hl) * 0.45, -Math.min(hw, hl) * 0.45);
      text = POINT_LABEL[q.kind];
      break;
    default:
      box(-hw, -hl, hw, hl, 1.4);
      box(-hw + t, -hl + t, hw - t, hl - t);
      if (q.kind === 'SEPTIC') {
        // Dua ruang: pengendapan (2/3) & pengurai (1/3), lubang kontrol tiap ruang.
        const sv = -hl + t + (l - 2 * t) * (2 / 3);
        seg(-hw + t, sv, hw - t, sv, 1.4);
        for (const v of [(-hl + sv) / 2, (sv + hl) / 2]) {
          const r = Math.min(0.15, w / 6);
          box(-r, v - r, r, v + r);
        }
      } else if (q.kind === 'RESAPAN') {
        // Isian batu/ijuk: arsir silang.
        const n = Math.max(2, Math.round(Math.max(w, l) / 0.25));
        for (let i = 1; i < n; i++) {
          const k = i / n;
          seg(-hw + t, -hl + t + (l - 2 * t) * k, -hw + t + (w - 2 * t) * k, -hl + t);
          seg(hw - t, hl - t - (l - 2 * t) * k, hw - t - (w - 2 * t) * k, hl - t);
        }
      } else if (q.kind === 'KONTROL') {
        seg(-hw + t, -hl + t, hw - t, hl - t);
        seg(-hw + t, hl - t, hw - t, -hl + t);
      }
      text = `${POINT_SHORT[q.kind]} ${f2(w)}×${f2(l)}×${f2(d)}`;
  }
  const [tx, ty] = W(0, -hl - 0.08);
  out.push({ k: 'T', layer: 'SANITASI', x: tx, y: ty, h: 0.11, text });
  if (!BURIED_KINDS.includes(q.kind)) return out;
  const deep: Prim[] = out.map((p) => ({ ...p, g: 1 as const }));
  // Tutup yang tetap terlihat di Lantai 1: dop pipa 4" septictank & tutup lubang orang ground tank.
  const lid = lidSpot(q);
  if (!lid) return deep;
  out.length = 0;
  const [u, v, s] = lid;
  if (q.kind === 'SEPTIC') {
    circ(u, v, s / 2);
    circ(u, v, s / 2 - 0.018);
    seg(u - s * 0.25, v, u + s * 0.25, v);
  } else {
    const m = s / 2;
    box(u - m, v - m, u + m, v + m, 1.4);
    seg(u - m * 0.4, v, u + m * 0.4, v);
  }
  const [lx, ly] = W(u, v - s / 2 - 0.05);
  out.push({ k: 'T', layer: 'SANITASI', x: lx, y: ly, h: 0.09, text: q.kind === 'SEPTIC' ? 'Tutup septictank 4"' : 'Tutup ground tank' });
  return [...deep, ...out];
}

/**
 * Revisi 15 Des: ubah panjang ruas datar ke-i (pts[i] → pts[i+1]) menjadi `len` m; titik sesudahnya ikut bergeser
 * searah ruas sehingga bentuk jalur pipa tetap.
 */
export function setSegLen(p: RabPlumbPipe, i: number, len: number): RabPlumbPipe {
  const a = p.pts[i];
  const b = p.pts[i + 1];
  if (!a || !b) return p;
  const cur = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (cur < 0.005 || !(len > 0)) return p;
  const ux = (b[0] - a[0]) / cur;
  const uy = (b[1] - a[1]) / cur;
  const dx = ux * (len - cur);
  const dy = uy * (len - cur);
  return { ...p, pts: p.pts.map((q, k) => (k > i ? ([r3(q[0] + dx), r3(q[1] + dy)] as [number, number]) : q)) };
}

/** Elevasi titik ke-i (cm). */
export function setPtZ(p: RabPlumbPipe, i: number, z: number): RabPlumbPipe {
  const zz = p.pts.map((_, k) => (k === i ? Math.round(z) : zAt(p, k)));
  return { ...p, z: zz.some((v) => v !== 0) ? zz : undefined };
}
