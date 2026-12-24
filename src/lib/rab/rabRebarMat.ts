/**
 * Besi pelat: dak lantai, cakar ayam, topian (anyaman dua arah) & tangga beton (tulangan memanjang + tulangan bagi).
 * Bentuknya dipakai bersama oleh hitungan (rabRebar) dan gambar 3D/denah (rab3dRebar).
 */
import type { RabRebarMatKind, RabRebarSpec, RabStair } from '@/types/rab';
import type { Pt } from './rabGeom';
import { stairGeometry } from './rabStairs';
import { soffitBeam, soffitOf, soffitT } from './rabStairSoffit';

export type P3 = [number, number, number];
export const MAT_KINDS: RabRebarMatKind[] = ['CAKAR', 'TANGGA', 'DAK', 'TOPIAN', 'LISPLANG'];
export const isMat = (k: string): k is RabRebarMatKind => (MAT_KINDS as string[]).includes(k);

/** Anyaman besi searah `u` di dalam poligon denah: jarak `s`, masuk `inset` dari tepi, terputus di lubang. */
export function meshLines(poly: Pt[], holes: Pt[][], u: Pt, s: number, inset: number): [Pt, Pt][] {
  const v: Pt = [-u[1], u[0]];
  const to = (p: Pt): Pt => [p[0] * u[0] + p[1] * u[1], p[0] * v[0] + p[1] * v[1]];
  const back = (a: number, b: number): Pt => [a * u[0] + b * v[0], a * u[1] + b * v[1]];
  const rings = [poly, ...holes].map((r) => r.map(to));
  const vs = rings[0].map((p) => p[1]);
  const [lo, hi] = [Math.min(...vs) + inset, Math.max(...vs) - inset];
  if (hi < lo) return [];
  const n = Math.floor((hi - lo) / Math.max(0.03, s) + 1e-6) + 1;
  const start = (lo + hi) / 2 - ((n - 1) * s) / 2;
  const out: [Pt, Pt][] = [];
  for (let i = 0; i < n; i++) {
    const y = start + i * s + 1e-6;
    const xs = rings.flatMap((r) => r.flatMap((p, k) => {
      const q = r[(k + 1) % r.length];
      return p[1] > y !== q[1] > y ? [p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1])] : [];
    })).sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > 2 * inset + 0.05) out.push([back(xs[k] + inset, y), back(xs[k + 1] - inset, y)]);
  }
  return out;
}

export interface MatBar {
  /** SIKU = besi siku di hidung tiap anak tangga (tegak di optrede, mendatar di injakan). */
  role: 'UTAMA' | 'BAGI' | 'SIKU';
  d: number;
  ulir: boolean;
  /** Garis as besi (m); z relatif terhadap lantai tangga. */
  pts: P3[];
  /** Hak ditambahkan di kedua ujung. */
  hook: boolean;
}
export const barLen = (b: Pick<MatBar, 'pts'>) => b.pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - b.pts[i][0], p[1] - b.pts[i][1], p[2] - b.pts[i][2]), 0);

const lerp = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Titik di sepanjang garis patah pada jarak `t`. */
function along(pts: P3[], t: number): P3 {
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (t <= L || i === pts.length - 1) {
      const k = L ? Math.min(1, t / L) : 0;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
    t -= L;
  }
  return pts[0];
}

/**
 * Besi satu tangga beton (LURUS). Pelat miring & zig-zag: tulangan memanjang mengikuti pelat + tulangan bagi selebar tangga.
 * Balok tengah/samping & kantilever: tiap injakan bertulang melintang; balok tangganya memakai isi besi Balok Anak.
 * Tangga putar (besi/kayu) & trap tangga tidak bertulang.
 */
export function stairBars(st: RabStair, rise: number, spec: RabRebarSpec, beam: RabRebarSpec, cover: number, begelHook: number): MatBar[] {
  if (st.kind !== 'LURUS') return [];
  const g = stairGeometry(st);
  const R = g.risers > 0 ? rise / g.risers : 0.175;
  const sf = soffitOf(st);
  const t = soffitT(st);
  const s = Math.max(0.05, spec.begel_s);
  const c = cover + spec.d / 2000;
  const low = (z: number) => Math.max(c, z);
  const out: MatBar[] = [];
  const main = (pts: P3[]) => out.push({ role: 'UTAMA', d: spec.d, ulir: !!spec.ulir, pts, hook: true });
  const dist2 = (pts: P3[]) => out.push({ role: 'BAGI', d: spec.begel_d, ulir: false, pts, hook: false });
  const spread = (w: number, step: number) => {
    const n = Math.max(2, Math.floor((w - 2 * c) / step + 1e-6) + 1);
    return Array.from({ length: n }, (_, i) => (c + ((w - 2 * c) * i) / (n - 1)) / w);
  };
  /** Satu rangkaian anak tangga lurus: tepi kiri & kanan soffit/injakan sebagai garis patah. */
  type Run = { FL: Pt; BL: Pt; BR: Pt; FR: Pt; zf: number; zt: number }[];
  const flush = (run: Run) => {
    if (!run.length) return;
    const W = dist(run[0].FL, run[0].FR) || 1;
    const line = (u: number): P3[] => {
      const pts: P3[] = [];
      for (const p of run) {
        const [f, b] = [lerp(p.FL, p.FR, u), lerp(p.BL, p.BR, u)];
        const G = dist(f, b) || 0.01;
        if (sf === 'ZIGZAG') {
          // Tulangan di tengah tebal pelat: naik di optrede, mendatar di injakan.
          const o = Math.min(t, G) / 2;
          const q = lerp(f, b, o / G);
          pts.push([q[0], q[1], low(p.zf - t / 2)], [q[0], q[1], low(p.zt - t / 2)]);
          if (p === run[run.length - 1]) pts.push([...lerp(f, b, 1 - c / G), low(p.zt - t / 2)] as P3);
        } else {
          const k = Math.sqrt(1 + (R / G) ** 2);
          pts.push([f[0], f[1], low(p.zf - t * k + c * k)], [b[0], b[1], low(p.zt - t * k + c * k)]);
        }
      }
      // Titik segaris dibuang supaya satu batang = satu ruas.
      return pts.filter((p, i) => {
        if (!i || i === pts.length - 1) return true;
        const [a, b] = [pts[i - 1], pts[i + 1]];
        const [x, y] = [[p[0] - a[0], p[1] - a[1], p[2] - a[2]], [b[0] - a[0], b[1] - a[1], b[2] - a[2]]];
        return Math.hypot(x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]) > 1e-4;
      });
    };
    for (const u of spread(W, s)) main(line(u));
    const [l, r] = [line(c / W), line(1 - c / W)];
    const up = spec.d / 2000 + spec.begel_d / 2000;
    for (const k of spread(barLen({ pts: l }), s)) {
      const [a, b] = [along(l, k * barLen({ pts: l })), along(r, k * barLen({ pts: r }))];
      dist2([[a[0], a[1], a[2] + up], [b[0], b[1], b[2] + up]]);
    }
  };
  /** Tulangan siku satu anak tangga: `front(u)` = titik di tepi depan, `back(u)` = ujung belakang injakan, `zb` = kaki tegaknya. */
  const siku = (W: number, front: (u: number) => Pt, back: (u: number) => Pt, zb: number, zt: number, u0 = 0, u1 = 1) => {
    const n = spec.siku ?? 0;
    const [a, b] = [Math.max(u0, c / W), Math.min(u1, 1 - c / W)];
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? a + ((b - a) * i) / (n - 1) : 0.5;
      const [f, e] = [front(u), back(u)];
      const G = dist(f, e);
      if (G < 2 * c + 0.02) continue;
      const [p, q] = [lerp(f, e, c / G), lerp(f, e, 1 - c / G)];
      const z = zt - cover - spec.begel_d / 2000;
      out.push({ role: 'SIKU', d: spec.begel_d, ulir: false, pts: [[...p, Math.min(z - 0.03, low(zb))], [...p, z], [...q, z]], hook: false });
    }
  };
  let run: Run = [];
  const beams: Run[] = [];
  let k = 0;
  for (const p of g.pieces) {
    if (p.poly.length < 3) continue;
    k++;
    const zt = Math.min(rise - R, k * R);
    const zf = zt - R;
    if (p.kind === 'STEP' && p.poly.length === 4) {
      const [FL, BL, BR, FR] = p.poly;
      const q = { FL, BL, BR, FR, zf, zt };
      // Kaki tegaknya terikat ke tulangan pelat miring / zig-zag; injakan lepas: setebal injakannya.
      const G0 = dist(FL, BL) || 0.01;
      const kk = Math.sqrt(1 + (R / G0) ** 2);
      siku(dist(FL, FR) || 1, (u) => lerp(FL, FR, u), (u) => lerp(BL, BR, u), sf === 'PLAT_MIRING' ? zf - t * kk + c * kk + (R / G0) * c : sf === 'ZIGZAG' ? zf - t + c : zt - t + c, zt);
      const last = run[run.length - 1];
      if (last && (dist(last.BL, FL) > 0.02 || dist(last.BR, FR) > 0.02)) {
        beams.push(run);
        run = [];
      }
      run.push(q);
      continue;
    }
    if (run.length) beams.push(run);
    run = [];
    if (p.kind === 'WINDER') {
      // Anak tangga kipas: tepi depannya dari poros ke tepi luar; dekat poros terlalu sempit untuk besi siku.
      const [O, X] = p.poly;
      const W = dist(O, X) || 1;
      const mid = p.poly.reduce((m, q) => [m[0] + q[0] / p.poly.length, m[1] + q[1] / p.poly.length] as Pt, [0, 0] as Pt);
      const e: Pt = [(X[0] - O[0]) / W, (X[1] - O[1]) / W];
      const side = (mid[0] - O[0]) * -e[1] + (mid[1] - O[1]) * e[0] > 0 ? 1 : -1;
      const v: Pt = [-e[1] * side, e[0] * side];
      const front = (u: number) => lerp(O, X, u);
      const back = (u: number): Pt => {
        const f = front(u);
        let far = 0;
        p.poly.forEach((a, i) => {
          const b = p.poly[(i + 1) % p.poly.length];
          const s = (q: Pt) => (q[0] - f[0]) * e[0] + (q[1] - f[1]) * e[1];
          const d = (q: Pt) => (q[0] - f[0]) * v[0] + (q[1] - f[1]) * v[1];
          const [sa, sb] = [s(a), s(b)];
          if (sa > 0 !== sb > 0) far = Math.max(far, d(a) + ((d(b) - d(a)) * sa) / (sa - sb));
        });
        return [f[0] + v[0] * Math.min(far, 0.3), f[1] + v[1] * Math.min(far, 0.3)];
      };
      const deep = (u: number) => dist(front(u), back(u)) >= 0.14;
      let [u0, u1] = [0, 1];
      while (u0 < 0.7 && !deep(u0)) u0 += 0.05;
      while (u1 > u0 + 0.1 && !deep(u1)) u1 -= 0.02;
      siku(W, front, back, (sf === 'PLAT_MIRING' ? zf : zt) - t + c, zt, u0, u1);
    }
    // Bordes & anak tangga kipas: anyaman dua arah di sisi bawah pelat.
    const [a, b] = p.poly;
    const L = dist(a, b) || 1;
    const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const z = low((p.kind !== 'BORDES' && sf === 'PLAT_MIRING' ? zf : zt) - t + c);
    for (const [x, y] of meshLines(p.poly, [], u, s, c)) main([[...x, z], [...y, z]]);
    for (const [x, y] of meshLines(p.poly, [], [-u[1], u[0]], s, c)) dist2([[...x, z + spec.d / 2000 + spec.begel_d / 2000], [...y, z + spec.d / 2000 + spec.begel_d / 2000]]);
  }
  if (run.length) beams.push(run);
  for (const q of beams) {
    if (sf === 'PLAT_MIRING' || sf === 'ZIGZAG') {
      flush(q);
      continue;
    }
    for (const p of q) {
      const [W, G] = [dist(p.FL, p.FR) || 1, dist(p.FL, p.BL) || 0.01];
      // Injakan kantilever tertarik di atas; yang duduk di balok samping tertarik di bawah.
      const z = low(sf === 'BALOK_SAMPING' ? p.zt - t + c : p.zt - c);
      const dz = (sf === 'BALOK_SAMPING' ? 1 : -1) * (spec.d / 2000 + spec.begel_d / 2000);
      for (const v of spread(G, s)) main([[...lerp(lerp(p.FL, p.BL, v), lerp(p.FR, p.BR, v), c / W), z], [...lerp(lerp(p.FL, p.BL, v), lerp(p.FR, p.BR, v), 1 - c / W), z]]);
      for (const u of spread(W, s)) dist2([[...lerp(lerp(p.FL, p.FR, u), lerp(p.BL, p.BR, u), c / G), z + dz], [...lerp(lerp(p.FL, p.FR, u), lerp(p.BL, p.BR, u), 1 - c / G), z + dz]]);
    }
    if (sf === 'KANTILEVER') continue;
    const { bw, bh } = soffitBeam(st);
    const W = dist(q[0].FL, q[0].FR) || 1;
    const e = cover + beam.begel_d / 1000 + beam.d / 2000;
    const fw = Math.min(1, bw / W);
    const [first, last] = [q[0], q[q.length - 1]];
    const slope = Math.sqrt(1 + (R / (dist(first.FL, first.BL) || 0.01)) ** 2);
    for (const uc of sf === 'BALOK_TENGAH' ? [0.5] : [fw / 2, 1 - fw / 2]) {
      const at = (kk: number, x: number, h: number): P3 => {
        const p = lerp(lerp(first.FL, first.FR, uc + x / W), lerp(last.BL, last.BR, uc + x / W), kk);
        return [p[0], p[1], Math.max(cover, first.zf - t + (last.zt - first.zf) * kk - h * slope)];
      };
      const [x, y0, y1] = [Math.max(0.01, bw / 2 - e), e, Math.max(e + 0.02, bh - e)];
      const len = dist(first.FL, last.BL) * slope;
      for (const [px, h] of [[-x, y0], [x, y0], [x, y1], [-x, y1]] as const) out.push({ role: 'UTAMA', d: beam.d, ulir: !!beam.ulir, pts: [at(0, px, h), at(1, px, h)], hook: true });
      const n = Math.max(1, Math.ceil(len / Math.max(0.05, beam.begel_s)));
      const [bx, b0, b1] = [Math.max(0.01, bw / 2 - cover), cover, Math.max(cover + 0.02, bh - cover)];
      for (let i = 0; i < n; i++) {
        const kk = (i + 0.5) / n;
        out.push({ role: 'BAGI', d: beam.begel_d, ulir: false, pts: [at(kk, -bx, b0), at(kk, bx, b0), at(kk, bx, b1), at(kk, -bx, b1), at(kk, -bx, b0), at(kk, -bx + begelHook * 0.7, b0 + begelHook * 0.7)], hook: false });
      }
    }
  }
  return out;
}

export interface CantFrame {
  pts: Pt[];
  /** Muka dinding di tengah bukaan, arah sepanjang dinding & arah keluar. */
  mid: Pt;
  u: Pt;
  n: Pt;
  t: number;
}
/** Panjang kaki besi U di ujung bebas topian: 40% lebar topian, 10–40 cm. */
export const uLap = (depth: number) => Math.max(0.1, Math.min(0.4, depth * 0.4));

/**
 * Besi topian / pelat kantilever; z relatif terhadap dasar pelat. Tulangan utama berada di sisi atas (momen negatif):
 * ditekuk turun di dalam balok gantung lalu berhak di dasarnya, menerus ke ujung bebas, ditutup besi U. Tulangan bagi
 * terletak di bawah tulangan utama. `anchor` = sisi dalam begel balok [dari muka dinding, dasar balok dari dasar pelat].
 */
export function cantileverBars(g: CantFrame, spec: RabRebarSpec, cover: number, hook: number, anchor: { back: number; bottom: number } | null): MatBar[] {
  const s = Math.max(0.03, spec.begel_s);
  const [r, rb] = [spec.d / 2000, spec.begel_d / 2000];
  const top = g.t - cover - r;
  const low = Math.min(cover + r, top);
  const out = (p: Pt) => (p[0] - g.mid[0]) * g.n[0] + (p[1] - g.mid[1]) * g.n[1];
  const res: MatBar[] = [];
  const main = (pts: P3[]) => res.push({ role: 'UTAMA', d: spec.d, ulir: !!spec.ulir, pts, hook: false });
  for (const [p, q] of meshLines(g.pts, [], g.n, s, cover)) {
    const [a, b] = out(p) <= out(q) ? [p, q] : [q, p];
    const [ya, yb] = [out(a), out(b)];
    const P = (y: number, z: number, side = 0): P3 => [a[0] + g.n[0] * (y - ya) + g.u[0] * side, a[1] + g.n[1] * (y - ya) + g.u[1] * side, z];
    if (anchor && ya < cover + 0.02) {
      const zb = Math.min(anchor.bottom + r, top);
      const leg = Math.min(Math.max(hook, 0.1), anchor.back * 2);
      main([...(top - zb > 0.02 ? [P(-anchor.back + leg, zb), P(-anchor.back, zb)] : []), P(-anchor.back, top), P(yb, top)]);
    } else main([P(ya, top), P(yb, top)]);
    // Besi U di samping tulangan utama, menutup ujung bebas pelat.
    const lap = Math.min(uLap(yb), Math.max(0, yb - ya));
    if (lap > 0.03 && top - low > 0.01) main([P(yb - lap, top, 2 * r), P(yb, top, 2 * r), P(yb, low, 2 * r), P(yb - lap, low, 2 * r)]);
    if (spec.n > 1) main([P(ya, low), P(yb, low)]);
  }
  for (const [a, b] of meshLines(g.pts, [], g.u, s, cover))
    for (const z of spec.n > 1 ? [top - r - rb, low + r + rb] : [top - r - rb]) res.push({ role: 'BAGI', d: spec.begel_d, ulir: false, pts: [[a[0], a[1], z], [b[0], b[1], z]], hook: false });
  return res;
}
