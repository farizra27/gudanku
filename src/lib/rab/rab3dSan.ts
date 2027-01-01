/** Pemipaan: bentuk 3D alat sanitasi (kran, shower dinding, kran WC, kloset, water heater) & titik pemipaan. */
import type { FurnitureKind, RabFurniture, RabPlumbPoint } from '@/types/rab';
import type { DoorAnim, Item3, P3, Solid3 } from './rab3d';
import { furnSize } from './rabFurniture';
import { DRAIN_STUB, inPit, lidSpot, outletLook, PIPE_COLOR, pipeShade, pointElev, pointInch, sanBox, SAN_LID, SPOUT_Z, tankShape, wallOd } from './rabPlumbing';

export type SanPart = { solid: Solid3; color: string; mat?: Item3['mat']; /** Bagian yang tertanam di bawah lantai (tab Ground). */ deep?: boolean; /** Tuas kran: gerak dari tertutup ke terbuka. */ turn?: DoorAnim };

const BLACK = '#1f2328';
const CHROME = '#c9ced6';
const CERAMIC = '#fbfbf9';
const CONCRETE = '#c9c6bf';
const PVC = '#e5e7eb';

/** Alat gambar di bingkai lokal: u = kiri-kanan, v = maju dari dinding, z = naik (m). */
function local(x: number, y: number, rot: number, z0: number, out: SanPart[]) {
  const a = (rot * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const P = (u: number, v: number, z: number): P3 => [x + u * c - v * s, y + u * s + v * c, z0 + z];
  const push = (solid: Solid3, color: string, mat?: Item3['mat'], deep?: boolean) => out.push({ solid, color, ...(mat ? { mat } : {}), ...(deep ? { deep } : {}) });
  return {
    P,
    /** Bagian yang baru digambar = tuas yang berputar di sumbu lewat (u, v, z): tegak, atau mendatar searah u. */
    turn: (u: number, v: number, z: number, axis: 'Z' | 'U', ang: number) => {
      const p = P(u, v, z);
      out[out.length - 1].turn = axis === 'Z' ? { mode: 'ROT', px: p[0], py: p[1], ang } : { mode: 'AXIS', px: p[0], py: p[1], pz: p[2], ax: c, ay: s, ang };
    },
    box: (u: number, v: number, w: number, l: number, za: number, zb: number, color: string, mat?: Item3['mat'], round = 0, deep = false) => {
      const p = P(u, v, 0);
      push({ type: 'obox', x: p[0], y: p[1], w, l, rot, z0: z0 + za, z1: z0 + zb, ...(round ? { round } : {}) }, color, mat, deep);
    },
    /** Batang mengikuti titik-titik. */
    rod: (pts: [number, number, number][], r: number, color: string, mat?: Item3['mat'], deep = false) => {
      for (let i = 1; i < pts.length; i++) push({ type: 'tube', a: P(...pts[i - 1]), b: P(...pts[i]), r }, color, mat, deep);
    },
    cyl: (u: number, v: number, r: number, za: number, zb: number, color: string, mat?: Item3['mat'], deep = false) => {
      const p = P(u, v, 0);
      push({ type: 'cyl', x: p[0], y: p[1], r, z0: z0 + za, z1: z0 + zb }, color, mat, deep);
    },
    /** Selimut halus antar penampang (tiap penampang = titik lokal u, v di ketinggian z). */
    loft: (rings: { z: number; pts: [number, number][] }[], color: string, mat?: Item3['mat']) => push({ type: 'loft', rings: rings.map((q) => q.pts.map(([u, v]) => P(u, v, q.z))) }, color, mat),
  };
}

/** Penampang bulat telur: lebar 2a, dari v0 (belakang, tumpul) sampai v1 (depan). */
const egg = (a: number, v0: number, v1: number, n = 28): [number, number][] => {
  const vc = v0 + (v1 - v0) * 0.42;
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    const [cu, sv] = [Math.cos(t), Math.sin(t)];
    // Belakang lebih persegi (superelips), depan membulat.
    const k = sv < 0 ? 0.62 : 0.94;
    const f = (q: number) => Math.sign(q) * Math.abs(q) ** k;
    return [a * f(cu), vc + (sv < 0 ? vc - v0 : v1 - vc) * f(sv)] as [number, number];
  });
};

const arc = (n: number, f: (t: number) => [number, number, number]) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

/** Jenis furnitur yang digambar di sini. */
export const SAN_FURN: FurnitureKind[] = ['WC', 'KRAN', 'SHOWER', 'KRAN_WC', 'WATER_HEATER'];

/** `z` = elevasi pasang yang berlaku (fixtureZ). */
export function fixtureParts(f: RabFurniture, z0: number, z: number): SanPart[] {
  const out: SanPart[] = [];
  const { w, l } = furnSize(f);
  const B = -l / 2; // muka dinding
  const g = local(f.x, f.y, Number(f.rot) || 0, z0, out);
  if (f.kind === 'WC') {
    const a = w / 2;
    const tk = Math.min(0.19, l * 0.3);
    const V1 = l / 2;
    // Kaki menyatu dengan mangkuk, menyempit di bawah.
    g.loft(
      [
        { z: 0, pts: egg(a * 0.72, B + 0.05, V1 - 0.14) },
        { z: 0.05, pts: egg(a * 0.7, B + 0.05, V1 - 0.15) },
        { z: 0.16, pts: egg(a * 0.71, B + 0.05, V1 - 0.13) },
        { z: 0.27, pts: egg(a * 0.84, B + 0.04, V1 - 0.06) },
        { z: 0.35, pts: egg(a * 0.93, B + 0.04, V1 - 0.015) },
        { z: 0.39, pts: egg(a * 0.95, B + 0.04, V1 - 0.01) },
      ],
      CERAMIC,
      'KERAMIK',
    );
    // Dudukan & tutup.
    g.loft([{ z: 0.394, pts: egg(a * 0.96, B + tk + 0.02, V1 - 0.004) }, { z: 0.41, pts: egg(a * 0.96, B + tk + 0.02, V1 - 0.004) }], '#eef0f1', 'KERAMIK');
    g.loft([{ z: 0.414, pts: egg(a * 0.97, B + tk + 0.02, V1) }, { z: 0.428, pts: egg(a * 0.97, B + tk + 0.02, V1) }, { z: 0.436, pts: egg(a * 0.9, B + tk + 0.03, V1 - 0.02) }], CERAMIC, 'KERAMIK');
    // Tangki, tutup tangki & tombol siram ganda.
    g.box(0, B + tk / 2 + 0.005, w * 0.92, tk - 0.01, 0.37, 0.75, CERAMIC, 'KERAMIK', 0.025);
    g.box(0, B + tk / 2 + 0.005, w * 0.96, tk + 0.012, 0.75, 0.785, CERAMIC, 'KERAMIK', 0.012);
    g.cyl(0, B + tk / 2, 0.026, 0.785, 0.79, CHROME, 'LOGAM');
    g.box(0, B + tk / 2, 0.003, 0.05, 0.79, 0.792, '#6b7280');
    return out;
  }
  if (f.kind === 'KRAN') {
    const v = B + 0.075;
    g.rod([[0, B - 0.02, z], [0, B + 0.012, z]], 0.028, CHROME, 'LOGAM');
    g.rod([[0, B + 0.01, z], [0, v + 0.02, z]], 0.013, CHROME, 'LOGAM');
    // Badan, tangkai & tuas putar.
    g.cyl(0, v, 0.017, z - 0.02, z + 0.032, CHROME, 'LOGAM');
    g.cyl(0, v, 0.007, z + 0.032, z + 0.052, CHROME, 'LOGAM');
    g.box(0, v, 0.075, 0.016, z + 0.05, z + 0.062, CHROME, 'LOGAM', 0.006);
    g.turn(0, v, z, 'Z', Math.PI / 2);
    // Mulut kran melengkung ke bawah.
    g.rod([[0, v + 0.01, z], ...arc(4, (t): [number, number, number] => [0, v + 0.03 + 0.035 * Math.sin((t * Math.PI) / 2), z - 0.035 * (1 - Math.cos((t * Math.PI) / 2))]), [0, v + 0.065, z - 0.065]], 0.011, CHROME, 'LOGAM');
    g.cyl(0, v + 0.065, 0.014, z - 0.075, z - 0.055, CHROME, 'LOGAM');
    return out;
  }
  if (f.kind === 'KRAN_WC') {
    // Stop kran + jet shower di gantungan, selang melengkung.
    const us = w / 2 - 0.02;
    g.rod([[-us, B - 0.02, z], [-us, B + 0.01, z]], 0.026, CHROME, 'LOGAM');
    g.rod([[-us, B, z], [-us, B + 0.055, z]], 0.012, CHROME, 'LOGAM');
    g.cyl(-us, B + 0.05, 0.015, z - 0.03, z + 0.022, CHROME, 'LOGAM');
    g.box(-us, B + 0.05, 0.05, 0.014, z + 0.022, z + 0.034, CHROME, 'LOGAM', 0.005);
    g.turn(-us, B + 0.05, z, 'Z', Math.PI / 2);
    g.box(us, B + 0.008, 0.04, 0.055, z + 0.02, z + 0.07, CHROME, 'LOGAM', 0.008);
    g.rod([[us, B + 0.05, z - 0.03], [us, B + 0.05, z + 0.075]], 0.012, PVC, 'KERAMIK');
    g.rod([[us, B + 0.05, z + 0.075], [us, B + 0.085, z + 0.105]], 0.016, PVC, 'KERAMIK');
    g.box(us, B + 0.026, 0.008, 0.012, z + 0.0, z + 0.07, CHROME, 'LOGAM');
    g.rod(arc(12, (t) => [-us + 2 * us * t, B + 0.05, z - 0.03 - 0.33 * Math.sin(Math.PI * t) ** 0.8]), 0.006, CHROME, 'LOGAM');
    return out;
  }
  if (f.kind === 'SHOWER') {
    // Shower dinding bergagang: kran campur, tiang naik, kepala hujan persegi, gagang & selang, semprotan kecil, mulut kran bawah.
    const v = B + 0.065;
    const top = z + 1.12;
    const arm = Math.max(0.2, l - 0.065 - 0.13);
    for (const u of [-0.075, 0.075]) {
      g.rod([[u, B - 0.02, z], [u, B + 0.012, z]], 0.032, BLACK, 'LOGAM');
      g.rod([[u, B, z], [u, v, z]], 0.014, BLACK, 'LOGAM');
    }
    g.rod([[-0.105, v, z], [0.105, v, z]], 0.024, BLACK, 'LOGAM');
    g.box(0.125, v + 0.028, 0.028, 0.085, z - 0.012, z + 0.012, BLACK, 'LOGAM', 0.006); // tuas
    g.turn(0, v, z, 'U', Math.PI / 3);
    g.rod([[0, v, z - 0.01], [0, v + 0.02, z - 0.075], [0, v + 0.13, z - 0.1]], 0.014, BLACK, 'LOGAM'); // mulut kran
    // Tiang & lengan atas melengkung.
    const R = 0.07;
    g.rod([[0, v, z], [0, v, top - R], ...arc(5, (t): [number, number, number] => [0, v + R * (1 - Math.cos((t * Math.PI) / 2)), top - R + R * Math.sin((t * Math.PI) / 2)]), [0, v + arm - 0.03, top], [0, v + arm, top - 0.03]], 0.011, BLACK, 'LOGAM');
    const hs = Math.min(0.25, Math.max(0.18, w * 0.85));
    g.rod([[0, v + arm, top - 0.055], [0, v + arm, top - 0.025]], 0.018, BLACK, 'LOGAM');
    g.box(0, v + arm, hs, hs, top - 0.068, top - 0.055, BLACK, 'LOGAM');
    g.box(0, v + arm, hs - 0.03, hs - 0.03, top - 0.07, top - 0.067, '#4b5563');
    // Penyangga ke dinding.
    g.rod([[0, B - 0.02, z + 0.8], [0, B + 0.012, z + 0.8]], 0.026, BLACK, 'LOGAM');
    g.rod([[0, B, z + 0.8], [0, v, z + 0.8]], 0.011, BLACK, 'LOGAM');
    // Dudukan geser + gagang shower.
    g.rod([[-0.045, v, z + 0.62], [0.055, v, z + 0.62]], 0.017, BLACK, 'LOGAM');
    g.rod([[0.055, v + 0.012, z + 0.55], [0.055, v + 0.05, z + 0.76]], 0.011, BLACK, 'LOGAM');
    g.box(0.055, v + 0.062, 0.075, 0.022, z + 0.75, z + 0.87, BLACK, 'LOGAM', 0.008);
    // Selang: dari kran turun, melengkung, naik ke gagang.
    g.rod(arc(16, (t) => [0.03 + 0.12 * Math.sin(Math.PI * t) + 0.025 * t, v + 0.012 + 0.012 * Math.sin(Math.PI * t), z - 0.02 + 0.57 * t - 0.62 * Math.sin(Math.PI * t) * (1 - 0.45 * t)]), 0.0065, BLACK, 'LOGAM');
    // Semprotan kecil di kiri + selang spiral.
    g.rod([[-0.15, v, z + 0.02], [-0.15, v + 0.01, z + 0.12]], 0.01, BLACK, 'LOGAM');
    g.rod([[-0.15, v + 0.01, z + 0.12], [-0.15, v + 0.045, z + 0.14]], 0.014, BLACK, 'LOGAM');
    g.rod([[-0.105, v, z], [-0.15, v, z + 0.02]], 0.01, BLACK, 'LOGAM');
    g.rod(arc(40, (t) => [-0.13 + 0.018 * Math.cos(t * Math.PI * 10), v + 0.018 * Math.sin(t * Math.PI * 10), z - 0.03 - 0.12 * t]), 0.004, BLACK, 'LOGAM');
    return out;
  }
  // Water heater: badan membulat, panel depan, lampu/putaran suhu, pipa dingin (biru) & panas (merah) di bawah.
  const h = Math.max(0.25, Math.min(0.6, w));
  g.box(0, 0, w, l, z, z + h, '#f8fafc', 'KERAMIK', 0.045);
  g.box(0, B - 0.005, w * 0.6, 0.05, z + h - 0.1, z + h - 0.06, CHROME, 'LOGAM');
  g.box(0, l / 2 - 0.004, w * 0.55, 0.014, z + 0.035, z + 0.085, '#334155', 'KERAMIK', 0.004);
  g.rod([[w * 0.17, l / 2, z + 0.06], [w * 0.17, l / 2 + 0.016, z + 0.06]], 0.017, CHROME, 'LOGAM');
  g.rod([[-w * 0.18, l / 2, z + 0.06], [-w * 0.18, l / 2 + 0.006, z + 0.06]], 0.006, '#f97316');
  for (const [u, col] of [[-0.05, '#2563eb'], [0.05, '#dc2626']] as const) {
    g.rod([[u, B + 0.08, z + 0.02], [u, B + 0.08, z - 0.05]], 0.012, CHROME, 'LOGAM');
    g.rod([[u, B + 0.08, z - 0.018], [u, B + 0.08, z - 0.006]], 0.0165, col);
    g.rod([[u, B + 0.08, z - 0.05], [u, B + 0.045, z - 0.1], [u, B - 0.02, z - 0.1]], 0.009, CHROME, 'LOGAM');
  }
  return out;
}

/** Warna air di dalam ground tank. */
export const TANK_WATER = '#7cc4ec';
/** Warna dinding bata ground tank. */
export const TANK_BRICK = '#b9785a';
/** Titik pemipaan. `surf` = muka lantai/tanah di titik itu, `pipeZ` = elevasi pipa yang datang ke pembuangan, `vented` = septictank sudah punya pipa angin sendiri. */
export function pointParts(q: RabPlumbPoint, surf: number, pipeZ?: number | null, vented = false, piped = false): SanPart[] {
  const out: SanPart[] = [];
  const el = pointElev(q);
  const z0 = surf + el;
  const g = local(q.x, q.y, Number(q.rot) || 0, z0, out);
  if (inPit(q)) {
    // Sumber air tertanam: bak bata di dalam tanah dengan tutup rata muka tanah.
    const b = sanBox(q);
    const [W, L, T] = [b.w + 0.16, b.l + 0.16, 0.06];
    const lid = -el;
    g.box(0, 0, W, L, -0.05, 0, CONCRETE, undefined, 0, true);
    for (const s of [-1, 1]) {
      g.box((s * (W - T)) / 2, 0, T, L, 0, lid - 0.05, CONCRETE, undefined, 0, true);
      g.box(0, (s * (L - T)) / 2, W - 2 * T, T, 0, lid - 0.05, CONCRETE, undefined, 0, true);
    }
    g.box(0, 0, W, L, lid - 0.05, lid + 0.004, '#8f8b83');
    g.box(0, 0, W - 0.1, L - 0.1, lid + 0.004, lid + 0.007, '#a8a49b');
    g.rod([[-0.07, 0, lid + 0.01], [0.07, 0, lid + 0.01]], 0.006, '#4b5563', 'LOGAM');
    const deep: SanPart[] = [];
    for (const p of pointParts({ ...q, elev: 0 }, z0)) deep.push({ ...p, deep: true });
    return [...out, ...deep];
  }
  const { w, l, d } = sanBox(q);
  const r = wallOd(pointInch(q)) / 2;
  switch (q.kind) {
    case 'SEPTIC':
    case 'RESAPAN':
    case 'KONTROL': {
      // Ukuran = ukuran luar termasuk tutup beton.
      const t = Math.min(SAN_LID, d / 3);
      const D = Math.max(0.15, d);
      const body = q.kind === 'RESAPAN' ? '#b9a68c' : q.kind === 'SEPTIC' ? '#b8b4ac' : '#c2beb5';
      g.box(0, 0, w - 0.04, l - 0.04, -D, -t, body, undefined, 0, true);
      g.box(0, 0, w, l, -t, 0, '#dedbd4', undefined, 0, true);
      const hatch = (u: number, v: number, s: number) => {
        g.box(u, v, s, s, 0, 0.03, '#8f8b83', undefined, 0, true);
        g.rod([[u - s * 0.18, v, 0.03], [u - s * 0.18, v, 0.06], [u + s * 0.18, v, 0.06], [u + s * 0.18, v, 0.03]], 0.007, '#4b5563', 'LOGAM', true);
      };
      if (q.kind === 'SEPTIC') {
        // Dop pipa 4" di muka tanah / lantai: satu-satunya bagian yang terlihat dari Lantai 1.
        const [cu, cv, cs] = lidSpot(q)!;
        g.cyl(cu, cv, cs / 2 - 0.008, -t, 0.012, PVC, 'KERAMIK');
        g.cyl(cu, cv, cs / 2, 0.004, 0.022, '#f3f4f6', 'KERAMIK');
        g.box(cu, cv, 0.05, 0.016, 0.022, 0.032, '#d1d5db');
        const s = Math.min(0.5, w * 0.45);
        hatch(0, l * 0.29, s);
        // Pipa hawa pendek, selama ujung pipa angin belum ditaruh.
        if (!vented) g.rod([[w * 0.36, l * 0.42, 0], [w * 0.36, l * 0.42, 0.45]], 0.03, PVC, 'KERAMIK', true);
        if (!vented) g.rod([[w * 0.36, l * 0.42 - 0.07, 0.45], [w * 0.36, l * 0.42 + 0.07, 0.45]], 0.032, PVC, 'KERAMIK', true);
      } else if (q.kind === 'RESAPAN') {
        hatch(0, 0, Math.min(0.5, w * 0.5));
      } else hatch(0, 0, w * 0.62);
      return out;
    }
    case 'GROUND_TANK': {
      // Berongga: dasar, 4 dinding, tutup berlubang, air, pijakan & pipa hawa. Hanya tutup lubang orangnya yang tampak dari atas.
      const k = tankShape(q);
      const [hu, hv, m] = k.hole;
      const zb = -k.d + k.base;
      const wallC = k.mat === 'BATA' ? TANK_BRICK : '#c4c0b8';
      g.box(0, 0, k.w, k.l, -k.d, zb, '#b8b4ac', undefined, 0, true);
      for (const s of [-1, 1]) {
        g.box((s * (k.w - k.wall)) / 2, 0, k.wall, k.l, zb, -k.lid, wallC, undefined, 0, true);
        g.box(0, (s * (k.l - k.wall)) / 2, k.iw, k.wall, zb, -k.lid, wallC, undefined, 0, true);
      }
      const [u0, v0, u1, v1] = [hu - m / 2, hv - m / 2, hu + m / 2, hv + m / 2];
      const slab = (a0: number, b0: number, a1: number, b1: number) => a1 - a0 > 0.005 && b1 - b0 > 0.005 && g.box((a0 + a1) / 2, (b0 + b1) / 2, a1 - a0, b1 - b0, -k.lid, 0, '#dedbd4', undefined, 0, true);
      slab(-k.w / 2, -k.l / 2, u0, k.l / 2);
      slab(u1, -k.l / 2, k.w / 2, k.l / 2);
      slab(u0, -k.l / 2, u1, v0);
      slab(u0, v1, u1, k.l / 2);
      if (k.water > 0) g.box(0, 0, k.iw, k.il, zb, zb + k.water, TANK_WATER, undefined, 0, true);
      for (let z = -k.lid - 0.3; z > zb + 0.1; z -= 0.3) g.rod([[-k.iw / 2, hv - 0.15, z], [-k.iw / 2 + 0.12, hv - 0.15, z], [-k.iw / 2 + 0.12, hv + 0.15, z], [-k.iw / 2, hv + 0.15, z]], 0.008, CHROME, 'LOGAM', true);
      const c = [k.iw / 2 - 0.12, k.il / 2 - 0.12];
      g.rod([[c[0], c[1], -k.lid - 0.04], [c[0], c[1], 0.45], [c[0] - 0.14, c[1], 0.45], [c[0] - 0.14, c[1], 0.36]], 0.025, PVC, 'KERAMIK', true);
      g.box(hu, hv, m + 0.06, m + 0.06, 0, 0.02, '#8f8b83', 'LOGAM');
      g.rod([[hu - 0.08, hv, 0.02], [hu - 0.08, hv, 0.045], [hu + 0.08, hv, 0.045], [hu + 0.08, hv, 0.02]], 0.007, '#4b5563', 'LOGAM');
      return out;
    }
    case 'METERAN_AIR': {
      g.box(0, 0, w, l, 0, 0.05, CONCRETE);
      g.rod([[-w / 2 - 0.02, 0, 0.13], [w / 2 + 0.05, 0, 0.13]], 0.017, pipeShade('BERSIH', '1'));
      g.cyl(0, 0, 0.055, 0.09, 0.19, '#1d4ed8');
      g.cyl(0, 0, 0.048, 0.19, 0.2, '#e0f2fe', 'KERAMIK');
      g.box(-w * 0.32, 0, 0.05, 0.015, 0.16, 0.175, '#dc2626');
      return out;
    }
    case 'FLOOR_DRAIN': {
      const s = Math.max(0.1, w);
      g.box(0, 0, s, s, 0, 0.006, CHROME, 'LOGAM');
      for (let i = -2; i <= 2; i++) g.box(i * s * 0.15, 0, s * 0.05, s * 0.72, 0.006, 0.0075, '#374151');
      return out;
    }
    case 'ROOF_DRAIN': {
      // Pipa sesuai ukuran inci menembus dak, kerah & saringan kubah di atasnya.
      g.rod([[0, 0, piped ? -DRAIN_STUB : -0.38], [0, 0, 0.035]], r, PIPE_COLOR.HUJAN);
      g.cyl(0, 0, r * 2.1, 0, 0.012, '#9ca3af', 'LOGAM');
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        g.rod([[c * r * 1.35, s * r * 1.35, 0.01], [c * r * 1.3, s * r * 1.3, r * 1.1], [c * r * 0.55, s * r * 0.55, r * 1.9]], 0.0045, '#9ca3af', 'LOGAM');
      }
      g.cyl(0, 0, r * 0.65, r * 1.85, r * 1.85 + 0.01, '#9ca3af', 'LOGAM');
      return out;
    }
    case 'PIPA_ANGIN': {
      // Ujung pipa angin: T terbalik dengan dua mulut berkasa menghadap samping.
      g.rod([[0, 0, -0.12], [0, 0, 0]], r, PVC, 'KERAMIK');
      g.rod([[0, 0, -r * 2.6], [0, 0, -r * 1.2]], r * 1.22, PVC, 'KERAMIK');
      g.rod([[-r * 2.6, 0, 0], [r * 2.6, 0, 0]], r * 1.05, PVC, 'KERAMIK');
      for (const s of [-1, 1]) {
        g.rod([[s * r * 2.1, 0, 0], [s * r * 3, 0, 0]], r * 1.22, PVC, 'KERAMIK');
        g.rod([[s * r * 2.98, 0, 0], [s * r * 3.03, 0, 0]], r * 0.92, '#374151');
      }
      return out;
    }
    case 'BUANG_GOT':
    case 'BUANG_HUJAN': {
      const col = q.kind === 'BUANG_GOT' ? PIPE_COLOR.KOTOR : PIPE_COLOR.HUJAN;
      if (outletLook(q) === 2) {
        // Ujung pipa: masuk dari belakang, kerah, lalu knee condong ke bawah.
        const z = q.kind === 'BUANG_HUJAN' ? SPOUT_Z : pipeZ != null ? pipeZ - z0 : -0.35;
        const deep = z < -0.05;
        g.rod([[0, -0.14, z], [0, 0.02, z]], r, col, undefined, deep);
        g.rod([[0, -0.03, z], [0, 0.03, z]], r * 1.22, col, undefined, deep);
        g.rod([[0, 0.02, z], [0, 0.02 + r * 2.4, z - r * 2.4]], r, col, undefined, deep);
        g.rod([[0, 0.02 + r * 1.6, z - r * 1.6], [0, 0.02 + r * 2.5, z - r * 2.5]], r * 1.2, col, undefined, deep);
        g.rod([[0, 0.02 + r * 2.49, z - r * 2.49], [0, 0.02 + r * 2.53, z - r * 2.53]], r * 0.92, '#111827', undefined, deep);
        return out;
      }
      // Bak tangkap tertanam bergril: pipa air hujan masuk dari samping (di bawah tanah).
      const T = 0.04;
      const zp = pipeZ != null ? Math.min(-0.12, pipeZ - z0) : -0.3;
      const BOT = Math.min(-0.48, zp - 0.16);
      g.box(0, 0.12, w, l, BOT, BOT + T, CONCRETE);
      for (const sg of [-1, 1]) {
        g.box((sg * (w - T)) / 2, 0.12, T, l, BOT + T, 0.02, CONCRETE);
        g.box(0, 0.12 + (sg * (l - T)) / 2, w - 2 * T, T, BOT + T, 0.02, CONCRETE);
      }
      for (let i = -3; i <= 3; i++) g.box((i * w) / 8, 0.12, 0.012, l * 0.9, 0.02, 0.032, '#374151', 'LOGAM');
      g.rod([[0, 0.12 - l / 2 - 0.05, zp], [0, 0.12 - l / 2 + 0.08, zp]], r * 1.12, col);
      return out;
    }
    case 'SUMUR_BOR': {
      g.box(0, 0, w, l, -0.05, 0.06, CONCRETE);
      g.rod([[0, 0, 0.05], [0, 0, 0.38]], 0.057, '#64748b');
      g.rod([[0, 0, 0.36], [0, 0, 0.42]], 0.07, '#475569');
      g.rod([[0, 0, 0.4], [0, 0, 0.5], [0, 0.18, 0.5]], 0.017, pipeShade('BERSIH', '1'));
      // Pipa selubung menerus ke dalam tanah (digambar 4 m pertama).
      const D = Math.min(4, Math.max(1, d));
      g.rod([[0, 0, -D], [0, 0, 0.05]], 0.057, '#64748b', undefined, true);
      g.rod([[0, 0, -D], [0, 0, -D * 0.7]], 0.061, '#94a3b8', undefined, true);
      return out;
    }
    case 'POMPA_TARIK': {
      // Pompa tarik (jet) dengan tabung tekan.
      g.box(0, 0, w, l, 0, 0.05, CONCRETE);
      g.rod([[-w / 2 + 0.05, -0.03, 0.17], [w * 0.12, -0.03, 0.17]], 0.075, '#2563eb');
      g.rod([[-w / 2 + 0.035, -0.03, 0.17], [-w / 2 + 0.055, -0.03, 0.17]], 0.08, '#1e3a8a');
      g.rod([[w * 0.12, -0.03, 0.17], [w * 0.24, -0.03, 0.17]], 0.085, '#94a3b8', 'LOGAM');
      g.box(-w * 0.14, -0.03, w * 0.26, 0.09, 0.05, 0.1, '#1e3a8a');
      g.box(-w * 0.14, -0.03, 0.1, 0.07, 0.24, 0.29, '#111827');
      g.cyl(w * 0.34, 0.0, 0.075, 0.06, 0.31, '#dc2626');
      g.rod([[w * 0.18, -0.03, 0.17], [w * 0.18, l / 2 + 0.05, 0.17]], 0.017, pipeShade('BERSIH', '1'));
      g.rod([[w * 0.18, -0.03, 0.24], [w * 0.18, -0.03, 0.42]], 0.017, pipeShade('BERSIH', '1'));
      return out;
    }
    case 'POMPA_DORONG': {
      // Pompa dorong (booster) segaris pipa: badan kuningan, motor bulat & kotak otomatis.
      g.box(0, 0, w, l, 0, 0.05, CONCRETE);
      g.box(0, 0, 0.05, 0.05, 0.05, 0.14, '#64748b', 'LOGAM');
      g.rod([[-w / 2 - 0.04, 0, 0.18], [w / 2 + 0.04, 0, 0.18]], 0.017, pipeShade('BERSIH', '1'));
      g.rod([[-w * 0.3, 0, 0.18], [w * 0.3, 0, 0.18]], 0.03, '#b08d45', 'LOGAM');
      g.rod([[0, -0.03, 0.18], [0, 0.03, 0.18]], 0.06, '#b08d45', 'LOGAM');
      g.rod([[0, 0.03, 0.18], [0, 0.16, 0.18]], 0.062, '#15803d');
      g.rod([[0, 0.16, 0.18], [0, 0.17, 0.18]], 0.05, '#0f172a');
      g.box(0, 0.09, 0.085, 0.09, 0.235, 0.285, '#0f172a');
      return out;
    }
    default:
      g.box(0, 0, 0.12, 0.12, 0, 0.03, PVC);
      return out;
  }
}
