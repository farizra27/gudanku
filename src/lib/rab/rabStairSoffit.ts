/**
 * Revisi 17 Des: profil bawah tangga (soffit) untuk tangga LURUS.
 *
 * - PLAT_MIRING   : pelat datar miring (waist slab) + anak tangga beton segitiga di atasnya.
 * - ZIGZAG        : pelat lipat (sawtooth) — injakan & optrede pelat setebal t, bawah tangga ikut berundak.
 * - BALOK_TENGAH  : satu balok miring di tengah (mono stringer) + injakan tipis.
 * - BALOK_SAMPING : dua balok miring di kedua sisi + injakan tipis.
 * - KANTILEVER    : injakan menggantung dari dinding (tanpa penopang bawah).
 *
 * Bagian (part) dipakai bersama oleh model 3D dan perkiraan volume beton. Satuan m, z dari lantai tangga.
 */
import type { RabStair, RabStairSoffit } from '@/types/rab';
import { polyArea, type Pt } from './rabGeom';
import { stairGeometry } from './rabStairs';

export type P3 = [number, number, number];

export const SOFFIT_LABEL: Record<RabStairSoffit, string> = {
  PLAT_MIRING: 'Plat Datar Miring',
  ZIGZAG: 'Zig-Zag (Sawtooth)',
  BALOK_TENGAH: 'Balok Tengah Tunggal (Mono)',
  BALOK_SAMPING: 'Balok Samping Ganda',
  KANTILEVER: 'Kantilever',
};

export const SOFFIT_HINT: Record<RabStairSoffit, string> = {
  PLAT_MIRING: 'Pelat beton miring di bawah anak tangga. Paling umum, bawah tangga rata miring.',
  ZIGZAG: 'Pelat beton berlipat mengikuti anak tangga; bawah tangga ikut berundak.',
  BALOK_TENGAH: 'Satu balok miring di tengah menopang injakan (tampak melayang).',
  BALOK_SAMPING: 'Dua balok miring di tepi kiri & kanan, injakan di antaranya.',
  KANTILEVER: 'Injakan tertanam di dinding samping, tanpa penopang bawah (perlu dinding/kolom kuat).',
};

const DEFAULT_T: Record<RabStairSoffit, number> = { PLAT_MIRING: 0.12, ZIGZAG: 0.12, BALOK_TENGAH: 0.08, BALOK_SAMPING: 0.08, KANTILEVER: 0.1 };

export function soffitOf(st: Pick<RabStair, 'soffit'>): RabStairSoffit {
  return st.soffit && st.soffit in SOFFIT_LABEL ? st.soffit : 'PLAT_MIRING';
}

const posN = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

/** Tebal pelat / injakan (m). */
export function soffitT(st: Pick<RabStair, 'soffit' | 'soffit_t'>): number {
  return posN(st.soffit_t, DEFAULT_T[soffitOf(st)]);
}

/** Ukuran balok tangga (m). */
export function soffitBeam(st: Pick<RabStair, 'soffit' | 'soffit_bw' | 'soffit_bh'>): { bw: number; bh: number } {
  return { bw: posN(st.soffit_bw, soffitOf(st) === 'BALOK_SAMPING' ? 0.15 : 0.2), bh: posN(st.soffit_bh, 0.3) };
}

export type StairPartShape =
  | { type: 'prism'; poly: Pt[]; z0: number; z1: number }
  | { type: 'hexa'; bot: P3[]; top: P3[] }
  | { type: 'box'; p0: Pt; p1: Pt; t: number; z0: number; z1: number };

export interface StairPart {
  role: 'STEP' | 'SLAB' | 'BEAM';
  /** Perkiraan volume beton (m³). */
  vol: number;
  shape: StairPartShape;
}

const lerp = (a: Pt, b: Pt, u: number): Pt => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * Bagian tangga di ruang 3D. `rise` = tinggi lantai ke lantai sebenarnya, `z0` = elevasi lantai tangga.
 * PUTAR tetap blok per anak tangga (volume tidak dihitung — umumnya besi/kayu).
 */
export function stairParts(st: RabStair, rise: number, z0 = 0): StairPart[] {
  const g = stairGeometry(st);
  const R = g.risers > 0 ? rise / g.risers : g.riser > 0 ? g.riser : 0.175;
  const out: StairPart[] = [];
  const cl = (z: number) => Math.max(z0, z);
  if (st.kind === 'PUTAR') {
    let k = 0;
    for (const p of g.pieces) {
      if (p.poly.length < 3) continue;
      k++;
      out.push({ role: 'STEP', vol: 0, shape: { type: 'prism', poly: p.poly, z0, z1: z0 + Math.min(rise, k * R) } });
    }
    return out;
  }
  if (st.kind === 'TRAP') {
    // Revisi 3D 17 Des: trap tangga = blok pejal dari lantai sampai muka tiap anak tangga.
    const Rt = g.riser;
    let k = 0;
    for (const p of g.pieces) {
      if (p.poly.length < 3) continue;
      k++;
      out.push({ role: 'STEP', vol: polyArea(p.poly) * k * Rt, shape: { type: 'prism', poly: p.poly, z0, z1: z0 + k * Rt } });
    }
    return out;
  }
  const sf = soffitOf(st);
  const t = soffitT(st);
  const { bw, bh } = soffitBeam(st);
  const W = posN(st.width, 1);
  let prev = 0;
  for (const p of g.pieces) {
    if (p.poly.length < 3) continue;
    const zt = z0 + Math.min(rise - R, p.lv * R);
    const zf = zt - R;
    const area = polyArea(p.poly);
    if (p.kind === 'BORDES') {
      out.push({ role: 'SLAB', vol: area * t, shape: { type: 'prism', poly: p.poly, z0: cl(zt - t), z1: zt } });
      // 27 Des: bordes yang naik satu optrede ditutup pelat tegak di tepi depannya, supaya tidak melayang dari pijakan sebelumnya.
      if (p.lv > prev && (sf === 'PLAT_MIRING' || sf === 'ZIGZAG') && zt - t > cl(zf - t) + 0.005) {
        const [FL, BL, , FR] = p.poly;
        const len = dist(FL, BL) || 1;
        const o = Math.min(t, len) / 2;
        const u: Pt = [((BL[0] - FL[0]) / len) * o, ((BL[1] - FL[1]) / len) * o];
        out.push({ role: 'SLAB', vol: dist(FL, FR) * (zt - t - cl(zf - t)) * t, shape: { type: 'box', p0: [FL[0] + u[0], FL[1] + u[1]], p1: [FR[0] + u[0], FR[1] + u[1]], t: Math.min(t, len), z0: cl(zf - t), z1: zt - t } });
      }
      prev = p.lv;
      continue;
    }
    prev = p.lv;
    const rect = p.kind === 'STEP' && p.poly.length === 4;
    if (!rect) {
      // Winder: tanpa arah jelas → pendekatan blok.
      if (sf === 'PLAT_MIRING') out.push({ role: 'STEP', vol: area * (R / 2 + t), shape: { type: 'prism', poly: p.poly, z0: cl(zf - t), z1: zt } });
      else out.push({ role: 'STEP', vol: area * t, shape: { type: 'prism', poly: p.poly, z0: cl(zt - t), z1: zt } });
      continue;
    }
    // band(): [depan-kiri, belakang-kiri, belakang-kanan, depan-kanan]
    const [FL, BL, BR, FR] = p.poly;
    const G = Math.max(0.01, dist(FL, BL));
    const slopeK = Math.sqrt(1 + (R / G) ** 2);
    const strip = (u0: number, u1: number, topF: number, topB: number, tv: number): StairPartShape => {
      const a = lerp(FL, FR, u0);
      const b = lerp(BL, BR, u0);
      const c = lerp(BL, BR, u1);
      const d = lerp(FL, FR, u1);
      const top: P3[] = [
        [a[0], a[1], cl(topF)],
        [b[0], b[1], cl(topB)],
        [c[0], c[1], cl(topB)],
        [d[0], d[1], cl(topF)],
      ];
      const bot: P3[] = top.map((q) => [q[0], q[1], cl(q[2] - tv)] as P3);
      return { type: 'hexa', bot, top };
    };
    if (sf === 'PLAT_MIRING') {
      out.push({ role: 'STEP', vol: (area * R) / 2, shape: { type: 'prism', poly: p.poly, z0: zf, z1: zt } });
      out.push({ role: 'SLAB', vol: area * t * slopeK, shape: strip(0, 1, zf, zt, t * slopeK) });
    } else if (sf === 'ZIGZAG') {
      out.push({ role: 'STEP', vol: area * t, shape: { type: 'prism', poly: p.poly, z0: cl(zt - t), z1: zt } });
      // Pelat optrede vertikal di tepi depan injakan.
      const u: Pt = [(BL[0] - FL[0]) / G, (BL[1] - FL[1]) / G];
      const off = Math.min(t, G) / 2;
      const a: Pt = [FL[0] + u[0] * off, FL[1] + u[1] * off];
      const b: Pt = [FR[0] + u[0] * off, FR[1] + u[1] * off];
      if (zt - t > cl(zf - t) + 0.005) out.push({ role: 'SLAB', vol: W * R * t, shape: { type: 'box', p0: a, p1: b, t: Math.min(t, G), z0: cl(zf - t), z1: zt - t } });
    } else {
      out.push({ role: 'STEP', vol: area * t, shape: { type: 'prism', poly: p.poly, z0: cl(zt - t), z1: zt } });
      if (sf === 'BALOK_TENGAH' || sf === 'BALOK_SAMPING') {
        const fw = Math.min(1, bw / W);
        const strips: [number, number][] = sf === 'BALOK_TENGAH' ? [[0.5 - fw / 2, 0.5 + fw / 2]] : [[0, fw], [1 - fw, 1]];
        for (const [u0, u1] of strips) out.push({ role: 'BEAM', vol: bw * G * bh * slopeK, shape: strip(u0, u1, zf - t, zt - t, bh * slopeK) });
      }
    }
  }
  return out;
}

/** Perkiraan volume beton tangga (m³), kosong untuk tangga putar. */
export function stairConcrete(st: RabStair, rise?: number): number {
  if (st.kind === 'PUTAR') return 0;
  return stairParts(st, posN(rise, posN(st.height, 3))).reduce((a, p) => a + p.vol, 0);
}

/**
 * Revisi 3D 17 Des: kebutuhan trap tangga — isi (m³, beton atau pasangan bata), keramik injakan + optrede (m²).
 * Plint trap dihitung bersama plint tangga (sisi yang menempel dinding).
 */
export function trapQty(st: RabStair): { vol: number; keramik: number; n: number; h: number; mat: 'BETON' | 'BATA' } {
  if (st.kind !== 'TRAP') return { vol: 0, keramik: 0, n: 0, h: 0, mat: 'BATA' };
  const g = stairGeometry(st);
  // QA 18 Des: trap terbenam (lantai ruangan diturunkan) tidak punya isi pasangan/beton di atas lantai.
  const vol = st.trap_mode === 'TERBENAM' ? 0 : stairParts(st, g.riser * g.treads).reduce((a, p) => a + p.vol, 0);
  const W = posN(st.width, 1);
  const H = g.riser * g.treads;
  const keramik = g.area + W * H;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return { vol: r(vol), keramik: r(keramik), n: g.treads, h: r(H), mat: st.trap_mat === 'BETON' ? 'BETON' : 'BATA' };
}
