/**
 * Mode Jalan di 3D: kaki selalu menempel pada permukaan yang bisa diinjak (lantai, dak, anak tangga, tanah).
 * Murni hitungan (tanpa three.js). Koordinat denah (x, y) dan tinggi z, dalam meter.
 *
 * - Tiap gerakan dipotong paling jauh 10 cm, jadi lari pun tidak melompati anak tangga atau dinding.
 * - Dinding, jendela, kolom & railing mendorong badan keluar (jadi bergeser sejajar penghalang).
 * - Pijakan berikutnya = permukaan di titik tujuan yang selisihnya paling dekat dengan kaki, paling jauh 30 cm.
 * - Tanpa pijakan (tepi balkon, void, tepi lahan): dicoba arah yang makin sejajar tepi, kalau gagal berhenti.
 */
import type { Pt } from './rabGeom';

/** Tinggi mata dari permukaan yang diinjak. */
export const WALK_EYE = 1.55;
/** Batas naik atau turun per langkah: optrede 20 cm + tebal keramik dak (tanjakan terakhir) masih lolos. */
export const WALK_STEP = 0.3;
/** Jarak badan ke dinding. */
export const WALK_BODY = 0.25;
/** Panjang satu pemeriksaan. */
const PIECE = 0.1;
/** Ruang tegak yang dibutuhkan di atas pijakan. */
const HEAD = 1.62;
/** Jarak badan ke railing (duduk di tepi anak tangga) & ke badan tangga dari samping. */
const RAIL_BODY = 0.12;
const SIDE_BODY = 0.2;
/** Celah sempit masih bisa dilewati dengan badan dimiringkan. */
const SLIM = 0.6;
/** Tanah yang bisa dijalani di luar bangunan & lahan. */
const YARD = 10;
const CELL = 1;

/** SLAB = lantai & dak · STEP = tangga · LAND = taman, paving, jalan · BLOCK = penghalang · RAIL = railing. */
export type WalkKind = 'SLAB' | 'STEP' | 'LAND' | 'BLOCK' | 'RAIL';
export interface WalkSolid {
  kind: WalkKind;
  floor: number;
  /** Segitiga: x, y, z berurutan (9 angka per segitiga). */
  tris: number[];
  /** Ruangan pemilik lantai, atau tangga pemilik anak tangga. */
  id?: string;
}
export interface WalkGround {
  z: (x: number, y: number) => number;
  floor: number;
  pits?: Pt[][];
  /** Kotak bangunan & lahan. */
  box: [number, number, number, number];
}
export interface Foot {
  x: number;
  y: number;
  z: number;
  floor: number;
  kind: WalkKind | 'GROUND';
  id?: string;
  /** Kepala menembus dak: tangganya belum punya void. */
  bump?: boolean;
}

const inside = (P: Pt[], x: number, y: number) => {
  let on = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) on = !on;
  return on;
};

/** Tinggi segitiga di (x, y); null bila di luar atau tegak. */
function zOf(t: number[], i: number, x: number, y: number): number | null {
  const [ax, ay, az, bx, by, bz, cx, cy, cz] = [t[i], t[i + 1], t[i + 2], t[i + 3], t[i + 4], t[i + 5], t[i + 6], t[i + 7], t[i + 8]];
  const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(d) < 1e-9) return null;
  const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
  const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
  const e = -1e-6;
  return u < e || v < e || 1 - u - v < e ? null : u * az + v * bz + (1 - u - v) * cz;
}

/** Bagian segitiga di antara tinggi lo..hi, dilihat dari atas. */
function band(t: number[], i: number, lo: number, hi: number): Pt[] {
  let P: [number, number, number][] = [0, 3, 6].map((k) => [t[i + k], t[i + k + 1], t[i + k + 2]]);
  for (const [z, s] of [[lo, 1], [hi, -1]] as const) {
    const out: typeof P = [];
    P.forEach((a, k) => {
      const b = P[(k + 1) % P.length];
      const [da, db] = [(a[2] - z) * s, (b[2] - z) * s];
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) {
        const f = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, z]);
      }
    });
    P = out;
  }
  return P.map((p) => [p[0], p[1]]);
}

/** Titik terdekat di tepi poligon. */
function nearest(P: Pt[], x: number, y: number): [number, number, number] {
  let best: [number, number, number] = [0, 0, Infinity];
  P.forEach((a, k) => {
    const b = P[(k + 1) % P.length];
    const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
    const l = ux * ux + uy * uy;
    const s = l > 1e-12 ? Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / l)) : 0;
    const [px, py] = [a[0] + ux * s, a[1] + uy * s];
    const d = Math.hypot(x - px, y - py);
    if (d < best[2]) best = [px, py, d];
  });
  return best;
}

interface Tier {
  s: number;
  kind: WalkKind | 'GROUND';
  lo: number;
  hi: number;
}

export class WalkWorld {
  private top = new Map<string, [number, number][]>();
  private side = new Map<string, [number, number][]>();

  private solids: WalkSolid[];
  private ground: WalkGround | null;

  constructor(solids: WalkSolid[], ground: WalkGround | null) {
    this.solids = solids;
    this.ground = ground;
    solids.forEach((s, k) => {
      const solid = s.kind === 'BLOCK' || s.kind === 'RAIL';
      for (let i = 0; i + 8 < s.tris.length; i += 9) {
        const t = s.tris;
        const [x0, x1] = [Math.min(t[i], t[i + 3], t[i + 6]), Math.max(t[i], t[i + 3], t[i + 6])];
        const [y0, y1] = [Math.min(t[i + 1], t[i + 4], t[i + 7]), Math.max(t[i + 1], t[i + 4], t[i + 7])];
        const flat = Math.abs((t[i + 3] - t[i]) * (t[i + 7] - t[i + 1]) - (t[i + 6] - t[i]) * (t[i + 4] - t[i + 1])) > 1e-9;
        const put = (m: Map<string, [number, number][]>, pad: number) => {
          for (let a = Math.floor((x0 - pad) / CELL); a <= Math.floor((x1 + pad) / CELL); a++)
            for (let b = Math.floor((y0 - pad) / CELL); b <= Math.floor((y1 + pad) / CELL); b++) {
              const key = `${a},${b}`;
              const l = m.get(key);
              if (l) l.push([k, i]);
              else m.set(key, [[k, i]]);
            }
        };
        if (solid || (s.kind === 'STEP' && !flat)) put(this.side, WALK_BODY);
        if (!solid && flat) put(this.top, 0);
      }
    });
  }

  /** Benda pejal di satu titik denah, dari bawah ke atas. */
  private tiers(x: number, y: number): Tier[] {
    const zs = new Map<number, number[]>();
    for (const [k, i] of this.top.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) || []) {
      const z = zOf(this.solids[k].tris, i, x, y);
      if (z == null) continue;
      const l = zs.get(k) ?? [];
      if (!l.some((q) => Math.abs(q - z) < 1e-3)) l.push(z);
      zs.set(k, l);
    }
    const out: Tier[] = [];
    for (const [s, l] of zs) {
      l.sort((a, b) => a - b);
      const kind = this.solids[s].kind;
      if (l.length % 2) out.push({ s, kind, lo: l[0], hi: l[l.length - 1] });
      else for (let i = 0; i < l.length; i += 2) out.push({ s, kind, lo: l[i], hi: l[i + 1] });
    }
    const g = this.ground;
    if (g && x > g.box[0] - YARD && y > g.box[1] - YARD && x < g.box[2] + YARD && y < g.box[3] + YARD && !g.pits?.some((p) => inside(p, x, y))) {
      const z = g.z(x, y);
      out.push({ s: -1, kind: 'GROUND', lo: z, hi: z });
    }
    return out;
  }

  /** Semua pijakan di satu titik yang punya ruang tegak di atasnya. */
  spots(x: number, y: number): Foot[] {
    const T = this.tiers(x, y);
    const out: Foot[] = [];
    for (const t of T) {
      let bump = false;
      const free = T.every((o) => {
        if (o === t || o.hi <= t.hi + 0.005 || o.lo >= t.hi + HEAD) return true;
        // Tangga tanpa void: tetap bisa dinaiki, kepala menembus dak.
        if (t.kind !== 'STEP') return false;
        // Tangga lain yang berdiri tepat di atasnya (tangga putar bertumpuk digambar pejal dari lantainya).
        if (o.kind === 'STEP') return o.lo > t.hi + 0.02 && this.solids[o.s].id !== this.solids[t.s].id;
        if (o.kind !== 'SLAB') return false;
        if (o.hi > t.hi + WALK_STEP) bump = true;
        return true;
      });
      const s = t.s < 0 ? null : this.solids[t.s];
      if (free) out.push({ x, y, z: t.hi, floor: s?.floor ?? this.ground!.floor, kind: t.kind, ...(s?.id ? { id: s.id } : {}), ...(bump ? { bump } : {}) });
    }
    return out;
  }

  /** Pijakan yang tingginya paling dekat dengan z. */
  at(x: number, y: number, z: number, tol = WALK_STEP): Foot | null {
    let best: Foot | null = null;
    for (const q of this.spots(x, y)) {
      const d = Math.abs(q.z - z);
      if (d <= tol + 1e-6 && (!best || d < Math.abs(best.z - z))) best = q;
    }
    return best;
  }

  /** Dorong badan keluar dari penghalang di sekitar kaki setinggi z. null = tidak muat. */
  private push(x: number, y: number, z: number, on: Foot['kind'], k = 1): Pt | null {
    for (let n = 0; n < 6; n++) {
      let deep = 0.002;
      let to: Pt | null = null;
      for (const [s, i] of this.side.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) || []) {
        const { kind, tris: t } = this.solids[s];
        // Badan tangga hanya menahan orang yang berdiri di luar tangga.
        if (kind === 'STEP' && on === 'STEP') continue;
        const lo = z + WALK_STEP + 0.01;
        const hi = Math.max(t[i + 2], t[i + 5], t[i + 8]);
        const bot = Math.min(t[i + 2], t[i + 5], t[i + 8]);
        // Di tangga: dinding yang hanya setinggi kepala (di atas void yang sempit) tidak menahan.
        if (hi <= lo || bot >= z + (on === 'STEP' ? 1.2 : HEAD)) continue;
        const P = band(t, i, lo, z + HEAD);
        if (!P.length) continue;
        const r = (kind === 'RAIL' ? RAIL_BODY : kind === 'STEP' ? SIDE_BODY : WALK_BODY) * k;
        const [px, py, d] = nearest(P, x, y);
        if (r - d <= deep || d < 1e-6) continue;
        deep = r - d;
        to = [px + ((x - px) / d) * r, py + ((y - py) / d) * r];
      }
      if (!to) return [x, y];
      if (n === 5) return deep < 0.01 ? [x, y] : null;
      [x, y] = to;
    }
    return null;
  }
  private fit(x: number, y: number, z: number, on: Foot['kind']): Pt | null {
    return this.push(x, y, z, on) ?? this.push(x, y, z, on, SLIM);
  }

  /** Berjalan sejauh (dx, dy) dari f. Mengembalikan f yang sama bila tidak bisa bergerak. */
  move(f: Foot, dx: number, dy: number): Foot {
    const L = Math.hypot(dx, dy);
    if (L < 1e-6) return f;
    const n = Math.ceil(L / PIECE);
    const [ux, uy, l] = [dx / L, dy / L, L / n];
    for (let i = 0; i < n; i++) {
      let next: Foot | null = null;
      for (const deg of [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75]) {
        const a = (deg * Math.PI) / 180;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        let p = this.fit(f.x + (ux * c - uy * s) * l * c, f.y + (ux * s + uy * c) * l * c, f.z, f.kind);
        // Harus maju: didorong balik ke tempat semula berarti menghadap penghalang.
        if (!p || (p[0] - f.x) * ux + (p[1] - f.y) * uy < l * 0.04) continue;
        // Dinding yang baru terasa setelah naik (dinding lantai atas di tepi tangga) mendorong sedikit demi sedikit, tidak sekaligus.
        const far = Math.hypot(p[0] - f.x, p[1] - f.y);
        if (far > l + 0.05) p = [f.x + ((p[0] - f.x) * (l + 0.05)) / far, f.y + ((p[1] - f.y) * (l + 0.05)) / far];
        next = this.at(p[0], p[1], f.z);
        if (next) break;
      }
      if (!next) return f;
      f = next;
    }
    return f;
  }

  /** Pindah ke titik yang diklik (z = tinggi titik itu). null = bukan pijakan. */
  place(x: number, y: number, z: number): Foot | null {
    const q = this.at(x, y, z, 0.06);
    if (!q) return null;
    const p = this.fit(x, y, q.z, q.kind);
    return (p && this.at(p[0], p[1], q.z)) || q;
  }

  /** Mendarat dari mode terbang: permukaan tepat di bawah kamera, paling jauh setinggi satu lantai. */
  land(x: number, y: number, z: number): Foot | null {
    const l = this.spots(x, y).filter((q) => q.z < z - 0.3 && q.z > z - 4).sort((a, b) => b.z - a.z);
    return l.length ? this.place(x, y, l[0].z) : null;
  }

  /** Jarak lurus yang bisa dijalani dari f ke satu arah tanpa keluar dari ruangannya, paling jauh `max`. */
  private reach(f: Foot, ux: number, uy: number, max: number): number {
    let q = f;
    for (let d = 0; d < max; d += 0.3) {
      const n = this.move(q, ux * 0.3, uy * 0.3);
      if (n.id !== f.id || Math.hypot(n.x - q.x, n.y - q.y) < 0.2) break;
      q = n;
    }
    return Math.hypot(q.x - f.x, q.y - f.y);
  }

  /** Titik awal satu lantai: tempat paling lapang di ruangan terluas; `rank` kecil didahulukan. `dir` = arah paling lapang. */
  start(floor: number, rank: (id: string) => number = () => 0): { foot: Foot; dir: Pt } | null {
    const rooms = new Map<string, { area: number; x0: number; y0: number; x1: number; y1: number; z: number[] }>();
    for (const s of this.solids) {
      if (s.kind !== 'SLAB' || s.floor !== floor) continue;
      const r = rooms.get(s.id ?? '') ?? { area: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, z: [] };
      const t = s.tris;
      let hi = -Infinity;
      for (let i = 0; i + 8 < t.length; i += 9) {
        r.area += Math.abs((t[i + 3] - t[i]) * (t[i + 7] - t[i + 1]) - (t[i + 6] - t[i]) * (t[i + 4] - t[i + 1])) / 4;
        for (const k of [0, 3, 6]) {
          r.x0 = Math.min(r.x0, t[i + k]);
          r.x1 = Math.max(r.x1, t[i + k]);
          r.y0 = Math.min(r.y0, t[i + k + 1]);
          r.y1 = Math.max(r.y1, t[i + k + 1]);
          hi = Math.max(hi, t[i + k + 2]);
        }
      }
      r.z.push(hi);
      rooms.set(s.id ?? '', r);
    }
    const order = [...rooms].sort(([a, p], [b, q]) => rank(a) - rank(b) || q.area - p.area);
    for (const [id, r] of order) {
      const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
      const g = Math.max(0.3, Math.sqrt(((r.x1 - r.x0) * (r.y1 - r.y0)) / 150));
      const spots: Foot[] = [];
      for (let x = r.x0 + g / 2; x < r.x1; x += g)
        for (let y = r.y0 + g / 2; y < r.y1; y += g) {
          const q = this.spots(x, y).find((o) => o.kind === 'SLAB' && o.floor === floor && (o.id ?? '') === id);
          const p = q && this.push(x, y, q.z, q.kind);
          if (q && p && Math.hypot(p[0] - x, p[1] - y) < 0.01) spots.push(q);
        }
      spots.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
      // Dekat tengah ruangan, dan tidak terjepit di antara penghalang.
      const foot = spots.find((q) => [[1, 0], [0, 1], [-1, 0], [0, -1]].every(([a, b]) => this.reach(q, a, b, 0.6) > 0.5)) ?? spots[0];
      if (!foot) continue;
      let dir: Pt = [0, -1];
      let far = -1;
      for (let i = 0; i < 8; i++) {
        const u: Pt = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)];
        const d = this.reach(foot, u[0], u[1], 8);
        if (d > far + 0.05) [far, dir] = [d, u];
      }
      return { foot, dir };
    }
    return null;
  }
}
