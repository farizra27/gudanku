/**
 * Bentuk 3D gagang pintu. Ukuran acuan: rose Ø54 × 8 mm & tuas 122 mm (Assa Abloy ASL 060), as gagang 60 mm dari tepi daun,
 * panel kunci digital 386 × 76 × 21/24 mm (Xiaomi), jarak baut pull handle menurut panjangnya. Modul murni.
 */
import type { RabDoorHandle } from '@/types/rab';
import type { P3, Solid3 } from './rab3d';
import { handleColor, handleH, pullFit } from './rabHandle';

type Side = 1 | -1;
export interface HandleSpot {
  /** Titik di daun: d dari tepi bebas ke arah engsel, muka `side`, n keluar dari muka daun, z dari bawah daun (m). */
  Q: (d: number, side: Side, n: number, z: number) => P3;
  /** Lebar & tinggi daun. */
  w: number;
  H: number;
  /** Jarak as gagang dari tepi bebas. */
  back: number;
  /** Muka yang menghadap ke luar ruangan. */
  out: Side;
  /** Hanya muka ini yang menonjol; muka lain diberi pelat tanam. */
  only?: Side;
}

/** Panjang batang → jarak antar baut (m). */
const BOLTS: [number, number][] = [[0.2, 0.15], [0.3, 0.2], [0.45, 0.3], [0.6, 0.4], [0.8, 0.5], [1.2, 0.8], [1.5, 1.15], [2.4, 1.95]];
export function boltGap(L: number): number {
  const i = Math.max(1, BOLTS.findIndex(([l]) => l >= L));
  const [[a, p], [b, q]] = [BOLTS[i - 1], BOLTS[i]];
  return p + ((q - p) * (Math.max(a, Math.min(b, L)) - a)) / (b - a);
}
const DARK = '#0c0f13';

/**
 * Daun yang rangkanya dibentuk dengan dots: `shift` = jarak dari tepi bukaan `x` (ke arah `dir`) sampai masuk ke daun di
 * tinggi `z`, `top` = batas atas daun di as gagang.
 */
export function shapeFit(poly: readonly (readonly [number, number])[], x: number, dir: Side, z: number, back: number): { shift: number; top: number } | null {
  const cross = (i: 0 | 1, v: number) => {
    const j = i ? 0 : 1;
    const out: number[] = [];
    poly.forEach((a, k) => {
      const b = poly[(k + 1) % poly.length];
      if (a[i] <= v !== b[i] <= v) out.push(a[j] + ((b[j] - a[j]) * (v - a[i])) / (b[i] - a[i]));
    });
    return out.sort((m, n) => m - n);
  };
  const xs = cross(1, z);
  for (let k = 0; k + 1 < xs.length; k += 2) {
    const [a, b] = dir === 1 ? [xs[k], xs[k + 1]] : [-xs[xs.length - 1 - k], -xs[xs.length - 2 - k]];
    if (b < dir * x + back) continue;
    const shift = Math.max(0, a - dir * x);
    const zs = cross(0, x + dir * (shift + back));
    const top = zs.find((q) => q > z);
    return top == null ? null : { shift, top };
  }
  return null;
}

export function handleParts(h: RabDoorHandle, s: HandleSpot): { solid: Solid3; color: string }[] {
  if (h.kind === 'NONE') return [];
  const out: { solid: Solid3; color: string }[] = [];
  const color = handleColor(h);
  const w = Math.max(0.2, s.w);
  const d0 = Math.min(h.kind === 'SMART' ? Math.max(0.042, s.back) : s.back, w / 3);
  const zc = Math.min(handleH(h), s.H - 0.15);
  for (const side of [1, -1] as Side[]) {
    const box = (d1: number, d2: number, n1: number, n2: number, z1: number, z2: number, c = color) => {
      const [a, b] = [s.Q(d1, side, (n1 + n2) / 2, z1), s.Q(d2, side, (n1 + n2) / 2, z2)];
      out.push({ color: c, solid: { type: 'box', p0: [a[0], a[1]], p1: [b[0], b[1]], t: n2 - n1, z0: a[2], z1: b[2] } });
    };
    const pin = (d: number, z: number, n1: number, n2: number, r: number, c = color) => out.push({ color: c, solid: { type: 'tube', a: s.Q(d, side, n1, z), b: s.Q(d, side, n2, z), r } });
    const lever = (z: number, n: number) => {
      pin(d0, z, 0, n + 0.045, 0.0095);
      box(d0 - 0.0095, Math.min(w - 0.03, d0 + 0.112), n + 0.035, n + 0.049, z - 0.0095, z + 0.0095);
    };
    /** Rumah kunci bulat; lubang kuncinya gelap. */
    const key = (z: number) => {
      pin(d0, z, 0, 0.008, 0.025);
      box(d0 - 0.003, d0 + 0.003, -0.002, 0.01, z - 0.011, z + 0.009, DARK);
    };
    if (s.only && side !== s.only) {
      box(d0 - 0.02, d0 + 0.02, -0.007, 0.003, zc - 0.09, zc + 0.09);
      box(d0 - 0.012, d0 + 0.012, -0.006, 0.0045, zc - 0.075, zc + 0.075, DARK);
      continue;
    }
    if (h.kind === 'LEVER') {
      pin(d0, zc, 0, 0.008, 0.027);
      lever(zc, 0);
      key(zc - 0.08);
    } else if (h.kind === 'KNOB') {
      pin(d0, zc, 0, 0.008, 0.032);
      pin(d0, zc, 0, 0.034, 0.011);
      const ring = (n: number, r: number): P3[] => Array.from({ length: 20 }, (_, i) => s.Q(d0 + r * Math.cos((i / 10) * Math.PI), side, n, zc + r * Math.sin((i / 10) * Math.PI)));
      out.push({ color, solid: { type: 'loft', rings: ([[0.028, 0.012], [0.034, 0.02], [0.042, 0.0255], [0.05, 0.027], [0.058, 0.0245], [0.063, 0.019], [0.065, 0.012]] as const).map(([n, r]) => ring(n, r)) } });
      box(d0 - 0.002, d0 + 0.002, 0.058, 0.068, zc - 0.007, zc + 0.007, DARK);
    } else if (h.kind === 'PULL') {
      const L = pullFit(h, s.H);
      const mid = Math.max(0.1 + L / 2, Math.min(s.H - 0.1 - L / 2, zc));
      const g = boltGap(L) / 2;
      for (const k of [-g, g]) pin(d0, mid + k, 0, 0.05, 0.008);
      if (h.flat) box(d0 - 0.015, d0 + 0.015, 0.045, 0.057, mid - L / 2, mid + L / 2);
      else out.push({ color, solid: { type: 'tube', a: s.Q(d0, side, 0.06, mid - L / 2), b: s.Q(d0, side, 0.06, mid + L / 2), r: 0.016 } });
      // Kunci tanam persegi di bawah batang; batang yang panjang: di belakangnya setinggi 1 m.
      const zk = mid - L / 2 - 0.08;
      const zl = zk > 0.6 ? zk : Math.min(1, s.H - 0.2);
      box(d0 - 0.026, d0 + 0.026, -0.002, 0.008, zl - 0.026, zl + 0.026);
      pin(d0, zl, 0, 0.0105, 0.009, DARK);
    } else {
      const [hw, hh, t] = [0.038, 0.193, side === s.out ? 0.021 : 0.024];
      const [z1, z2] = [zc - hh, zc + hh];
      box(d0 - hw, d0 + hw, 0, t, z1, z2);
      if (side === s.out) {
        // Panel sentuh gelap dan pemindai sidik jari.
        box(d0 - 0.031, d0 + 0.031, t - 0.008, t + 0.002, zc - 0.03, z2 - 0.012, DARK);
        for (let r = 0; r < 4; r++) for (let c = -1; c <= 1; c++) pin(d0 + c * 0.017, z2 - 0.06 - r * 0.03, t, t + 0.0035, 0.0032, '#cfe6ff');
        pin(d0, zc - 0.055, 0, t + 0.002, 0.011, DARK);
      } else box(d0 - 0.02, d0 + 0.02, t - 0.004, t + 0.014, zc + 0.05, zc + 0.062);
      lever(zc - 0.11, t);
    }
  }
  return out;
}
