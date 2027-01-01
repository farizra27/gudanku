/** Update 22 Des: bentuk 3D saklar, stopkontak, Rumah MCB, meteran & kabel. */
import type { RabMcb, RabSiteModel } from '@/types/rab';
import type { Item3, P3, Solid3 } from './rab3d';
import { gangOf, MCB_META, MCB_W, panelMcbs, type PlacedElec } from './rabElec';
import type { Cable } from './rabCable';

const WHITE = '#f7f7f5';
const EDGE = '#d4d4d0';
const DARK = '#3f3f46';
/** Warna tuas MCB per arus supaya mudah dibedakan. */
export const AMP_COLOR = { C20: '#1d4ed8', C16: '#0f766e', C10: '#b45309' } as const;

type Frame = Pick<PlacedElec, 'x' | 'y' | 'z' | 'u' | 'n'>;

/** Kotak di muka dinding: a = geser kiri-kanan, b = geser atas-bawah (m) dari titik tengah; keluar dari k0 sampai k1. */
const slab = (f: Frame, a0: number, a1: number, b0: number, b1: number, k0: number, k1: number): Solid3 => {
  const k = (k0 + k1) / 2;
  const P = (a: number): [number, number] => [f.x + f.u[0] * a + f.n[0] * k, f.y + f.u[1] * a + f.n[1] * k];
  return { type: 'box', p0: P(a0), p1: P(a1), t: k1 - k0, z0: f.z + b0, z1: f.z + b1 };
};
const at = (f: Frame, a: number, b: number, k: number): P3 => [f.x + f.u[0] * a + f.n[0] * k, f.y + f.u[1] * a + f.n[1] * k, f.z + b];

/** Posisi MCB ke-i di rel (m dari tengah panel). */
export const mcbX = (i: number, n: number) => (i - (n - 1) / 2) * MCB_W;

/** Alat listrik. `open` = Rumah MCB tanpa tutup, terlihat isi & kabelnya (halaman Edit Rumah MCB). */
export function elecItems(site: RabSiteModel, p: PlacedElec, open = false, selected?: string | null): Item3[] {
  const out: Item3[] = [];
  const add = (solid: Solid3, color: string, extra: Partial<Item3> = {}) => out.push({ kind: 'ELEC', floor: p.floor, roomId: p.room.id, elec: p.d.id, solid, color, ...extra });
  const [w, h, t] = [p.w / 2, p.h / 2, p.t];
  if (p.d.kind === 'SAKLAR') {
    add(slab(p, -w, w, -h, h, 0, 0.007), WHITE);
    const n = gangOf(p.d);
    const g = 0.004;
    const bw = (p.w - 0.018 - g * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const a = -w + 0.009 + i * (bw + g);
      add(slab(p, a - 0.0015, a + bw + 0.0015, -h + 0.0075, h - 0.0075, 0.007, 0.0078), '#a8a29e');
      add(slab(p, a, a + bw, -h + 0.009, h - 0.009, 0.007, t), '#fdfdfc');
    }
    return out;
  }
  if (p.d.kind === 'STOPKONTAK') {
    const ac = p.d.use === 'AC';
    add(slab(p, -w, w, -h, h, 0, 0.009), WHITE);
    add({ type: 'tube', a: at(p, 0, 0, 0.004), b: at(p, 0, 0, t), r: 0.029 }, ac ? '#dbeafe' : EDGE);
    add({ type: 'tube', a: at(p, 0, 0, 0.006), b: at(p, 0, 0, t + 0.0008), r: 0.022 }, ac ? '#93c5fd' : '#e7e5e4');
    for (const s of [-1, 1]) add({ type: 'tube', a: at(p, s * 0.0095, 0, 0.008), b: at(p, s * 0.0095, 0, t + 0.0016), r: 0.0032 }, DARK);
    for (const s of [-1, 1]) add(slab(p, -0.003, 0.003, s * 0.019 - 0.004, s * 0.019 + 0.004, 0.008, t + 0.0016), '#a16207');
    return out;
  }
  if (p.d.kind === 'METER') {
    add(slab(p, -w, w, -h, h, 0, 0.02), '#9ca3af');
    add(slab(p, -w + 0.02, w - 0.02, -0.06, h - 0.015, 0.02, t), '#e5e7eb');
    add(slab(p, -w + 0.04, w - 0.04, 0.04, 0.095, t, t + 0.002), '#a3b18a');
    add(slab(p, -w + 0.05, w - 0.05, -0.04, 0.02, t, t + 0.003), '#cbd5e1');
    add(slab(p, -w + 0.03, w - 0.03, -h + 0.015, -0.075, 0.02, 0.075), '#f3f4f6');
    add(slab(p, -0.018, 0.018, -h + 0.028, -0.09, 0.075, 0.083), '#1f2937');
    add(slab(p, -0.008, 0.008, -h + 0.045, -h + 0.06, 0.083, 0.094), AMP_COLOR.C20, { lever: 0.012 });
    return out;
  }
  const mcbs = panelMcbs(site, p.d, p.floor);
  const n = mcbs.length;
  if (!open) {
    add(slab(p, -w, w, -h, h, 0, t - 0.012), WHITE);
    // Tutup dengan jendela gelap di depan barisan MCB.
    add(slab(p, -w - 0.006, w + 0.006, -h - 0.006, h + 0.006, t - 0.012, t), '#fafaf9');
    add(slab(p, -w + 0.025, w - 0.025, -0.045, 0.045, t, t + 0.003), '#57534e');
    mcbs.forEach((m, i) => add(slab(p, mcbX(i, n) - 0.006, mcbX(i, n) + 0.006, -0.01, 0.014, t + 0.003, t + 0.006), AMP_COLOR[MCB_META[m.role].amp], { mcb: m.id, lever: 0.012 }));
    return out;
  }
  // Kotak terbuka: punggung + 4 dinding, rel, MCB, terminal netral (biru) & arde (hijau).
  add(slab(p, -w, w, -h, h, 0, 0.004), '#ececea');
  add(slab(p, -w, -w + 0.004, -h, h, 0, t), WHITE);
  add(slab(p, w - 0.004, w, -h, h, 0, t), WHITE);
  add(slab(p, -w, w, -h, -h + 0.004, 0, t), WHITE);
  add(slab(p, -w, w, h - 0.004, h, 0, t), WHITE);
  add(slab(p, -w + 0.012, w - 0.012, -0.0175, 0.0175, 0.004, 0.012), '#a1a1aa');
  const bar = (b: number, color: string) => {
    add(slab(p, -w + 0.025, w - 0.025, b - 0.005, b + 0.005, 0.012, 0.024), color);
    for (let a = -w + 0.035; a < w - 0.03; a += 0.012) add({ type: 'tube', a: at(p, a, b, 0.024), b: at(p, a, b, 0.027), r: 0.003 }, '#d4af37');
  };
  bar(-0.072, '#2563eb');
  bar(-0.092, '#16a34a');
  mcbs.forEach((m, i) => {
    const x = mcbX(i, n);
    const sel = m.id === selected;
    const body = sel ? '#fde68a' : '#fafafa';
    const e = { mcb: m.id };
    add(slab(p, x - 0.0085, x + 0.0085, -0.042, 0.042, 0.012, 0.05), body, e);
    add(slab(p, x - 0.0085, x + 0.0085, -0.0225, 0.0225, 0.05, 0.058), body, e);
    add(slab(p, x - 0.0045, x + 0.0045, 0.0, 0.013, 0.058, 0.069), AMP_COLOR[MCB_META[m.role].amp], { ...e, lever: 0.015 });
    add(slab(p, x - 0.0065, x + 0.0065, -0.017, -0.006, 0.058, 0.0586), AMP_COLOR[MCB_META[m.role].amp], e);
    for (const s of [-1, 1]) add({ type: 'tube', a: at(p, x, s * 0.033, 0.05), b: at(p, x, s * 0.033, 0.052), r: 0.0035 }, '#71717a', e);
  });
  // Sisir penghubung (busbar) dari MCB sumber ke MCB lain.
  if (n > 1) add(slab(p, mcbX(0, n) - 0.004, mcbX(n - 1, n) + 0.004, -0.05, -0.046, 0.03, 0.036), '#b45309');
  return out;
}

/** Kabel di dalam Rumah MCB terbuka: dari atas kotak turun ke terminal MCB masing-masing. */
export function panelWires(p: PlacedElec, mcbs: RabMcb[], color: (m: RabMcb) => string | null): Item3[] {
  return mcbs.flatMap((m, i) => {
    const c = color(m);
    if (!c) return [];
    const x = mcbX(i, mcbs.length);
    const pts: P3[] = [at(p, x, p.h / 2 + 0.09, 0.02), at(p, x, p.h / 2 - 0.02, 0.02), at(p, x, 0.058, 0.038), at(p, x, 0.036, 0.046)];
    return pts.slice(1).map((b, k): Item3 => ({ kind: 'CABLE', floor: p.floor, elec: p.d.id, mcb: m.id, solid: { type: 'tube', a: pts[k], b, r: 0.0028 }, color: c }));
  });
}

/** Jalur arus di dalam Rumah MCB terbuka: dari kabel di atas kotak, lewat muka MCB ke-i, sampai sisir penghubung. */
export function mcbLead(p: PlacedElec, i: number, n: number): P3[] {
  const x = mcbX(i, n);
  return [at(p, x, p.h / 2, 0.006), at(p, x, p.h / 2 - 0.02, 0.022), at(p, x, 0.058, 0.041), at(p, x, 0.042, 0.053), at(p, x + 0.0068, 0.024, 0.0605), at(p, x + 0.0068, -0.024, 0.0605), at(p, x, -0.042, 0.053), at(p, x, -0.048, 0.039)];
}

export const cableItems = (cs: Cable[], floor?: number): Item3[] =>
  cs.flatMap((c) =>
    c.segs.flatMap((s, i): Item3[] => (floor != null && s.floor !== floor ? [] : [{ kind: 'CABLE', floor: s.floor, pk: `cab:${c.id}#${i}`, elec: c.sw ?? c.panel, mcb: c.mcb, cable: c.id, solid: { type: 'tube', a: s.a, b: s.b, r: 0.011 }, color: c.color }])),
  );
