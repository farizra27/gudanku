/**
 * RaB.Ku Tahap 4: tangga lurus/modular (anak tangga, bordes, winder otomatis) dan tangga putar (spiral).
 *
 * - Rumus kenyamanan internasional: 2R + G ≈ 60–65 cm (R = tinggi optrede, G = lebar antrede/injakan).
 * - Optrede (R) = tinggi lantai ke lantai ÷ jumlah optrede; jumlah optrede = jumlah injakan (anak tangga + winder + bordes) + 1.
 * - Dua rangkaian anak tangga yang disambung dengan belokan tanpa bordes → anak tangga diagonal (winder) di sudutnya.
 * - Luas tapak tangga = void pada dak di atasnya.
 *
 * Koordinat dunia (m), y ke bawah (layar). Sudut dalam derajat, 0 = ke kanan, + = searah jarum jam.
 */
import type { RabStair, RabStairSegment } from '@/types/rab';
import type { Prim } from './rabPlan';
import { normRot, pointInPoly, polyArea, type Pt } from './rabGeom';

export const STAIR_RISER_TARGET = 0.175;
export const STAIR_RULE_MIN = 0.6;
export const STAIR_RULE_MAX = 0.65;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const pos = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const dirOf = (deg: number): Pt => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
const add = (a: Pt, b: Pt, k = 1): Pt => [a[0] + b[0] * k, a[1] + b[1] * k];
const rnd = (p: Pt): Pt => [r3(p[0]), r3(p[1])];

export interface StairPiece {
  kind: 'STEP' | 'WINDER' | 'BORDES';
  poly: Pt[];
  /** Pijakan ini setinggi berapa optrede dari lantai (1 = anak tangga pertama). Bordes datar = sama dengan pijakan sebelumnya. */
  lv: number;
}

export interface StairGeometry {
  pieces: StairPiece[];
  /** Garis jalan (tengah) dari titik naik ke atas. */
  walk: Pt[];
  /** LURUS & TRAP: ujung atas tangga dan arah naiknya di sana (°). */
  end?: { p: Pt; h: number };
  /** Jumlah injakan yang naik (anak tangga + winder + bordes yang tidak datar) dan optrede. */
  treads: number;
  risers: number;
  /** Tinggi optrede (m). */
  riser: number;
  /** Lebar injakan per rangkaian (m), urut segmen FLIGHT. PUTAR: injakan di garis jalan. */
  goings: number[];
  /** 2R + G per rangkaian (m). */
  rule: number[];
  /** Luas tapak (m²) = void dak di atasnya. */
  area: number;
  /** Poligon tapak untuk void & hit-test (PUTAR: lingkaran didekati poligon). */
  footprint: Pt[][];
  /** PUTAR: pusat, jari-jari luar & tiang, sudut total (°). */
  spiral?: { c: Pt; ro: number; ri: number; sweep: number; a0: number; dir: 1 | -1 };
}

/** Jumlah optrede & G otomatis dari tinggi lantai ke lantai (2R + G ≈ 63 cm). */
export function autoRiseGoing(height: number): { risers: number; riser: number; going: number } {
  const H = pos(height, 3);
  const risers = Math.max(2, Math.round(H / STAIR_RISER_TARGET));
  const riser = H / risers;
  const going = Math.min(0.32, Math.max(0.22, Math.round((0.63 - 2 * riser) * 100) / 100));
  return { risers, riser, going };
}

let segSeq = 0;
const segId = () => `sg${Date.now().toString(36)}${(segSeq++).toString(36)}`;

export type StairPreset = 'LURUS' | 'L_BORDES' | 'L_WINDER' | 'U_BORDES';

export const STAIR_PRESET_LABEL: Record<StairPreset, string> = {
  LURUS: 'Lurus',
  L_BORDES: 'L + bordes',
  L_WINDER: 'L + winder',
  U_BORDES: 'U + bordes',
};

/**
 * Tukar urutan rangkaian (`from` → `to`). Belokan milik SELA antar kartu, bukan milik kartunya, jadi bentuk denah tangga
 * (lurus, L, U) tetap sama saat anak tangga dan bordes ditukar.
 */
export function moveRun(segs: RabStairSegment[], from: number, to: number): RabStairSegment[] {
  const turns = segs.map((s) => s.turn);
  const list = [...segs];
  list.splice(to, 0, ...list.splice(from, 1));
  return list.map((s, i) => ({ ...s, turn: turns[i], ...(i === 0 && s.flat ? { flat: undefined } : {}) }));
}

const SPLIT = '~b';

/**
 * 28 Des: balik arah naik. Bentuk dan letak tapaknya tetap; ujung atas menjadi titik naik dan sebaliknya.
 * Susunan dibaca dari ujung lain, belokan berganti sisi, dan bordes datar tetap serata dengan bordes di sebelahnya.
 */
export function flipStair(st: RabStair): Partial<RabStair> {
  const g = stairGeometry(st);
  const railings = st.railings?.map((r) => ({ ...r, side: r.side === 'KIRI' ? ('KANAN' as const) : ('KIRI' as const), posts: [...r.posts].reverse() }));
  const more = railings ? { railings } : {};
  if (g.spiral) return { spin: g.spiral.dir === 1 ? 'CCW' : 'CW', rot: r3(normRot(g.spiral.a0 + g.spiral.dir * g.spiral.sweep)), ...more };
  if (!g.end) return {};
  const at = { x: g.end.p[0], y: g.end.p[1], rot: r3(normRot(g.end.h + 180)), ...more };
  if (st.kind === 'TRAP') return at;
  const W = pos(st.width, 1);
  // Bordes panjang yang berbelok: potongan sudutnya dipisah supaya jalan baliknya masuk tepat di sudut itu.
  const list = (st.segments?.length ? st.segments : autoSegments(st.height, W, 'LURUS')).flatMap((s): RabStairSegment[] => {
    const w = pos(s.width, W);
    const L = pos(s.length, w);
    const t = Math.abs(Number(s.turn) || 0);
    if (s.kind !== 'BORDES' || !t || t > 150 || L <= w + 0.01) return [s];
    return [
      { ...s, length: r3(L - w), turn: undefined },
      { ...s, id: s.id + SPLIT, length: r3(w), flat: true },
    ];
  });
  const n = list.length;
  const out = list.map((_, k): RabStairSegment => {
    const i = n - 1 - k;
    // Belokan di bordes tetap di bordes itu; belokan antar anak tangga (winder) milik sela di antaranya.
    const turn = (list[i].kind === 'BORDES' ? Number(list[i].turn) || 0 : 0) + (list[i - 1]?.kind === 'FLIGHT' ? Number(list[i - 1].turn) || 0 : 0);
    const s = { ...list[i], turn: -turn || undefined };
    if (s.kind !== 'BORDES') return s;
    // Rata atau naiknya bordes milik batas antar bordes; bordes pertama deretan memakai milik bordes terbawah semula.
    let from = i + 1;
    if (list[i + 1]?.kind !== 'BORDES') {
      from = i;
      while (list[from - 1]?.kind === 'BORDES') from--;
    }
    return { ...s, flat: (k > 0 && list[from].flat) || undefined };
  });
  const segments: RabStairSegment[] = [];
  for (const s of out) {
    const p = segments[segments.length - 1];
    // Dibalik dua kali: potongan bordes tadi disatukan lagi.
    if (p && s.id === p.id + SPLIT && !p.turn && s.flat) segments[segments.length - 1] = { ...p, length: r3(pos(p.length, W) + pos(s.length, W)), turn: s.turn };
    else segments.push(s);
  }
  return { ...at, segments };
}

/** Bentuk siap pakai yang sedang dipakai (null = susunan sendiri). */
export function stairShape(segs: RabStairSegment[]): StairPreset | null {
  const k = segs.map((s) => s.kind[0]).join('');
  const t = Math.abs(Number(segs[k === 'FBF' ? 1 : 0]?.turn) || 0);
  if (k === 'F') return 'LURUS';
  if (k === 'FF') return t === 90 ? 'L_WINDER' : null;
  return k === 'FBF' && !segs[0].turn ? (t === 90 ? 'L_BORDES' : t === 180 ? 'U_BORDES' : null) : null;
}

/** Susun rangkaian otomatis dari tinggi & bentuk (jumlah injakan = optrede − 1). */
export function autoSegments(height: number, width: number, preset: StairPreset): RabStairSegment[] {
  const { risers, going } = autoRiseGoing(height);
  const treads = risers - 1;
  if (preset === 'LURUS') return [{ id: segId(), kind: 'FLIGHT', steps: treads, tread: going }];
  if (preset === 'L_WINDER') {
    const rest = treads - 3; // 3 winder di sudut 90°
    const a = Math.max(1, Math.ceil(rest / 2));
    return [
      { id: segId(), kind: 'FLIGHT', steps: a, tread: going, turn: 90 },
      { id: segId(), kind: 'FLIGHT', steps: Math.max(1, rest - a), tread: going },
    ];
  }
  const rest = treads - 1; // 1 bordes
  const a = Math.max(1, Math.ceil(rest / 2));
  const turn = preset === 'U_BORDES' ? 180 : 90;
  return [
    { id: segId(), kind: 'FLIGHT', steps: a, tread: going },
    { id: segId(), kind: 'BORDES', length: preset === 'U_BORDES' ? pos(width, 1) : undefined, turn },
    { id: segId(), kind: 'FLIGHT', steps: Math.max(1, rest - a), tread: going },
  ];
}

/** Persegi panjang dari garis tengah S→E selebar w. */
function band(S: Pt, d: Pt, len: number, w: number, offL = -w / 2, offR = w / 2): Pt[] {
  const n: Pt = [-d[1], d[0]]; // normal kanan (layar, y ke bawah)
  const E = add(S, d, len);
  return [rnd(add(S, n, offL)), rnd(add(E, n, offL)), rnd(add(E, n, offR)), rnd(add(S, n, offR))];
}

/** Perpotongan garis p + t·u dengan q + s·v (null bila sejajar). */
function lineX(p: Pt, u: Pt, q: Pt, v: Pt): Pt | null {
  const den = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / den;
  return add(p, u, t);
}

/** Winder di sudut: kipas dari titik dalam Pi melalui sisi luar A→Q→B. */
function winderPieces(Pi: Pt, A: Pt, Q: Pt, B: Pt, n: number): Pt[][] {
  const ang = (p: Pt) => Math.atan2(p[1] - Pi[1], p[0] - Pi[0]);
  let a0 = ang(A);
  let a1 = ang(B);
  let dA = a1 - a0;
  while (dA > Math.PI) dA -= 2 * Math.PI;
  while (dA < -Math.PI) dA += 2 * Math.PI;
  a1 = a0 + dA;
  const aQ = (() => {
    let x = ang(Q) - a0;
    while (x > Math.PI) x -= 2 * Math.PI;
    while (x < -Math.PI) x += 2 * Math.PI;
    return a0 + x;
  })();
  const hit = (a: number): Pt => {
    const u: Pt = [Math.cos(a), Math.sin(a)];
    const before = (a - a0) / (aQ - a0 || 1e-9) <= 1;
    const X = before ? lineX(Pi, u, A, [Q[0] - A[0], Q[1] - A[1]]) : lineX(Pi, u, Q, [B[0] - Q[0], B[1] - Q[1]]);
    return X || Q;
  };
  const out: Pt[][] = [];
  for (let k = 0; k < n; k++) {
    const t0 = a0 + (dA * k) / n;
    const t1 = a0 + (dA * (k + 1)) / n;
    const X0 = k === 0 ? A : hit(t0);
    const X1 = k === n - 1 ? B : hit(t1);
    const poly: Pt[] = [Pi, X0];
    const inRange = (Math.min(t0, t1) < aQ && aQ < Math.max(t0, t1));
    if (inRange) poly.push(Q);
    poly.push(X1);
    out.push(poly.map(rnd));
  }
  return out;
}

/** Revisi 3D 17 Des: batas trap tangga. */
export const TRAP_MIN_H = 0.2;
export const TRAP_MAX_H = 0.5;
export const TRAP_MAX_STEPS = 3;

/** Revisi 3D 17 Des: trap tangga = satu rangkaian 1–3 anak tangga (tanpa bordes / belokan). */
export function trapSegment(st: RabStair): RabStairSegment {
  const s0 = (st.segments || []).find((x) => x.kind === 'FLIGHT');
  const n = Math.max(1, Math.min(TRAP_MAX_STEPS, Math.round(Number(s0?.steps) || 1)));
  return { id: s0?.id || 'trap', kind: 'FLIGHT', steps: n, tread: pos(s0?.tread, 0.3) };
}

function straightGeometry(st: RabStair): StairGeometry {
  const W = pos(st.width, 1);
  const trap = st.kind === 'TRAP';
  const segs = (trap ? [trapSegment(st)] : st.segments && st.segments.length ? st.segments : autoSegments(st.height, W, 'LURUS')) as RabStairSegment[];
  const autoG = autoRiseGoing(st.height).going;
  const pieces: StairPiece[] = [];
  let lv = 0;
  const put = (kind: StairPiece['kind'], poly: Pt[], flat = false) => void pieces.push({ kind, poly, lv: flat && lv ? lv : ++lv });
  const walk: Pt[] = [];
  const goings: number[] = [];
  let S: Pt = [Number(st.x) || 0, Number(st.y) || 0];
  let h = normRot(st.rot);
  walk.push(S);
  let prevKind: RabStairSegment['kind'] | null = null;
  let prevW = W;
  let pendingTurn = 0;
  let prevBordesLen = 0;

  segs.forEach((sg) => {
    const w = pos(sg.width, W);
    // Belok dari segmen sebelumnya.
    if (pendingTurn) {
      const th = pendingTurn;
      const s = th > 0 ? 1 : -1;
      const d = dirOf(h);
      const nR: Pt = [-d[1], d[0]];
      if (prevKind === 'FLIGHT' && sg.kind === 'FLIGHT' && Math.abs(th) <= 150) {
        // Winder: poros di sudut dalam.
        const nI: Pt = [nR[0] * s, nR[1] * s];
        const Pi = add(S, nI, prevW / 2);
        const A = add(S, nI, -prevW / 2);
        const h2 = h + th;
        const d2 = dirOf(h2);
        const nR2: Pt = [-d2[1], d2[0]];
        const nI2: Pt = [nR2[0] * s, nR2[1] * s];
        const S2 = add(Pi, nI2, -w / 2);
        const B = add(S2, nI2, -w / 2);
        const Q = lineX(A, d, B, d2) || add(A, d, prevW);
        const n = Math.max(2, Math.round(Math.abs(th) / 30));
        for (const poly of winderPieces(Pi, A, Q, B, n)) put('WINDER', poly);
        const mid = add(Pi, [(A[0] + B[0]) / 2 - Pi[0], (A[1] + B[1]) / 2 - Pi[1]], 0.6);
        walk.push(rnd(mid));
        S = S2;
        h = h2;
      } else if (Math.abs(th) > 150) {
        // Putar balik: rangkaian berikut sejajar di samping. Tanpa bordes → bordes otomatis selebar tangga.
        if (prevKind !== 'BORDES') {
          put('BORDES', band(S, d, prevW, prevW, s < 0 ? -prevW / 2 - w : -prevW / 2, s > 0 ? prevW / 2 + w : prevW / 2));
          walk.push(rnd(add(S, d, prevW / 2)));
        } else {
          S = add(S, d, -prevBordesLen);
          walk.push(rnd(add(add(S, d, prevBordesLen / 2), nR, (s * (prevW + w)) / 2)));
        }
        S = add(S, nR, (s * (prevW + w)) / 2);
        h = h + th;
      } else {
        // Belok di bordes: keluar dari sisi bujur sangkar terakhir bordes.
        const c = add(S, d, prevKind === 'BORDES' ? -prevW / 2 : 0);
        const d2 = dirOf(h + th);
        S = add(c, d2, prevKind === 'BORDES' ? prevW / 2 : 0);
        h = h + th;
      }
      walk.push(rnd(S));
    }
    const d = dirOf(h);
    if (sg.kind === 'FLIGHT') {
      // Revisi 10 Des malam: tangga Tampilan boleh 0 anak tangga di rangkaian (winder tetap digambar).
      const n = st.view_only ? Math.max(0, Math.round(sg.steps == null ? 1 : Number(sg.steps) || 0)) : Math.max(1, Math.round(Number(sg.steps) || 1));
      const g = pos(sg.tread, autoG);
      goings.push(g);
      for (let i = 0; i < n; i++) put('STEP', band(add(S, d, i * g), d, g, w));
      S = add(S, d, n * g);
      walk.push(rnd(S));
    } else {
      const L = pos(sg.length, w);
      const th = Number(sg.turn) || 0;
      // Bordes putar balik dilebarkan ke samping agar rangkaian berikut muat.
      const sgn = th > 0 ? 1 : -1;
      const extra = Math.abs(th) > 150 ? w : 0;
      const poly = band(S, d, L, w, sgn < 0 ? -w / 2 - extra : -w / 2, sgn > 0 ? w / 2 + extra : w / 2);
      put('BORDES', poly, !!sg.flat);
      // Garis jalan lewat tengah bordes (bujur sangkar terakhir bila berbelok).
      walk.push(rnd(add(S, d, th && Math.abs(th) <= 150 ? L - w / 2 : L / 2)));
      S = add(S, d, L);
      prevBordesLen = L;
    }
    prevKind = sg.kind;
    prevW = w;
    pendingTurn = Number(sg.turn) || 0;
  });

  // Bordes datar tidak menambah optrede.
  const treads = lv;
  // Revisi 3D 17 Des: trap — tiap anak tangga satu optrede; puncak anak tangga teratas = tinggi trap.
  const risers = trap ? treads : treads + 1;
  const riser = pos(st.height, trap ? 0.2 : 3) / risers;
  const area = pieces.reduce((a, p) => a + polyArea(p.poly), 0);
  return {
    pieces,
    walk,
    end: { p: rnd(S), h },
    treads,
    risers,
    riser,
    goings,
    rule: goings.map((g) => 2 * riser + g),
    area,
    footprint: pieces.map((p) => p.poly),
  };
}

function spiralGeometry(st: RabStair): StairGeometry {
  const W = pos(st.width, 0.9);
  const D = pos(st.diameter, 2 * (W + 0.15));
  const ro = D / 2;
  const ri = Math.max(0.05, ro - W);
  const H = pos(st.height, 3);
  const auto = autoRiseGoing(H);
  const treads = Math.max(2, Math.round(Number(st.steps) || auto.risers - 1));
  const risers = treads + 1;
  const riser = H / risers;
  const rw = ri + (ro - ri) * 0.6; // garis jalan
  const going = Math.min(0.32, Math.max(0.18, 0.63 - 2 * riser));
  const alpha = going / rw; // rad per injakan
  const dir: 1 | -1 = st.spin === 'CCW' ? -1 : 1;
  const a0 = (normRot(st.rot) * Math.PI) / 180;
  const c: Pt = [Number(st.x) || 0, Number(st.y) || 0];
  const pt = (r: number, a: number): Pt => rnd([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  const pieces: StairPiece[] = [];
  const walk: Pt[] = [];
  for (let i = 0; i < treads; i++) {
    const t0 = a0 + dir * alpha * i;
    const t1 = a0 + dir * alpha * (i + 1);
    const tm = (t0 + t1) / 2;
    pieces.push({ kind: 'STEP', lv: i + 1, poly: [pt(ri, t0), pt(ro, t0), pt(ro, tm), pt(ro, t1), pt(ri, t1)] });
    walk.push(pt(rw, t0));
  }
  walk.push(pt(rw, a0 + dir * alpha * treads));
  const circle: Pt[] = Array.from({ length: 36 }, (_, k) => pt(ro, (k * Math.PI * 2) / 36));
  const sweep = (alpha * treads * 180) / Math.PI;
  return {
    pieces,
    walk,
    treads,
    risers,
    riser,
    goings: [going],
    rule: [2 * riser + going],
    area: Math.PI * ro * ro,
    footprint: [circle],
    spiral: { c, ro, ri, sweep, a0: (a0 * 180) / Math.PI, dir },
  };
}

export function stairGeometry(st: RabStair): StairGeometry {
  return st.kind === 'PUTAR' ? spiralGeometry(st) : straightGeometry(st);
}

export function stairsOn(stairs: RabStair[] | undefined, floor: number): RabStair[] {
  return (stairs || []).filter((s) => (s.floor ?? 1) === floor);
}

/** Pusat tapak (untuk label & cek ruangan berdak). */
export function stairCenter(g: StairGeometry): Pt {
  if (g.spiral) return g.spiral.c;
  const pts = g.footprint.flat();
  const s = pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1]] as Pt, [0, 0] as Pt);
  return [s[0] / (pts.length || 1), s[1] / (pts.length || 1)];
}

/** Titik di dalam tapak tangga? */
export function stairHit(g: StairGeometry, x: number, y: number): boolean {
  return g.footprint.some((p) => pointInPoly(p, x, y));
}

function polyLines(layer: Prim['layer'], poly: Pt[]): Prim[] {
  return poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length];
    return { k: 'L', layer, x1: p[0], y1: p[1], x2: q[0], y2: q[1] } as Prim;
  });
}

function arrowPrims(layer: Prim['layer'], walk: Pt[]): Prim[] {
  const out: Prim[] = [];
  for (let i = 0; i + 1 < walk.length; i++) out.push({ k: 'L', layer, x1: walk[i][0], y1: walk[i][1], x2: walk[i + 1][0], y2: walk[i + 1][1] });
  if (walk.length >= 2) {
    const a = walk[walk.length - 2];
    const b = walk[walk.length - 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const n: Pt = [-u[1], u[0]];
    const s = 0.14;
    out.push({ k: 'L', layer, x1: b[0], y1: b[1], x2: r3(b[0] - u[0] * s + n[0] * s * 0.55), y2: r3(b[1] - u[1] * s + n[1] * s * 0.55) });
    out.push({ k: 'L', layer, x1: b[0], y1: b[1], x2: r3(b[0] - u[0] * s - n[0] * s * 0.55), y2: r3(b[1] - u[1] * s - n[1] * s * 0.55) });
  }
  // Lingkaran kecil di titik naik.
  if (walk.length) out.push({ k: 'A', layer, cx: walk[0][0], cy: walk[0][1], r: 0.06, a0: 0, a1: 359.9 });
  return out;
}

const idNum = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const fmt2 = (v: number) => idNum.format(Math.round(v * 100) / 100);

/** Gambar tangga di lantainya: injakan, bordes, winder, panah naik, label. */
export function stairPrims(st: RabStair, sloofW = 0.15, label = true): Prim[] {
  const g = stairGeometry(st);
  const out: Prim[] = [];
  const layer = 'TANGGA' as Prim['layer'];
  if (g.spiral) {
    const { c, ro, ri } = g.spiral;
    out.push({ k: 'A', layer, cx: c[0], cy: c[1], r: r3(ro), a0: 0, a1: 359.9 });
    out.push({ k: 'A', layer, cx: c[0], cy: c[1], r: r3(ri), a0: 0, a1: 359.9 });
    for (const p of g.pieces) out.push({ k: 'L', layer, x1: p.poly[0][0], y1: p.poly[0][1], x2: p.poly[1][0], y2: p.poly[1][1] });
    const last = g.pieces[g.pieces.length - 1];
    if (last) out.push({ k: 'L', layer, x1: last.poly[4][0], y1: last.poly[4][1], x2: last.poly[3][0], y2: last.poly[3][1] });
  } else {
    for (const p of g.pieces) out.push(...polyLines(layer, p.poly));
  }
  out.push(...arrowPrims(layer, g.walk));
  if (st.sloof && st.kind !== 'TRAP') out.push(...stairSloofPrims(st, sloofW));
  out.push(...railingPrims(st));
  // Revisi 10 Des malam: di kanvas nama & info tangga hanya tampil saat tangga dipilih.
  if (!label) return out;
  const [cx, cy] = stairCenter(g);
  out.push({ k: 'T', layer: 'TEKS', x: r3(cx), y: r3(cy - 0.12), h: 0.16, text: `${st.name || 'Tangga'} · NAIK` });
  out.push({
    k: 'T',
    layer: 'TEKS',
    x: r3(cx),
    y: r3(cy + 0.12),
    h: 0.12,
    text: `${g.risers} optrede ${fmt2(g.riser * 100)} cm · antrede ${fmt2((g.goings[0] || 0) * 100)} cm`,
  });
  return out;
}

/** Revisi 3D 17 Des: tinggi pegangan railing bawaan (m dari muka injakan). */
export const RAIL_H = 0.9;

/**
 * Revisi 3D 17 Des: tinggi muka injakan (m, relatif lantai tangga) di titik denah (x, y).
 * Di atas anak tangga/bordes ke-i = (i + 1) × optrede. Di luar tapak: titik terdekat — sebelum anak tangga
 * pertama = 0, setelah teratas = tinggi lantai ke lantai (rise).
 */
export function stairSurfaceZ(st: RabStair, x: number, y: number, rise?: number): number {
  const g = stairGeometry(st);
  const H = pos(rise, pos(st.height, 3));
  const R = st.kind === 'TRAP' ? g.riser : H / g.risers;
  let best = -1;
  for (let i = 0; i < g.pieces.length; i++) if (pointInPoly(g.pieces[i].poly, x, y)) best = Math.max(best, g.pieces[i].lv);
  if (best >= 0) return best * R;
  // Di luar tapak: piece terdekat (pusat), atau ujung garis jalan.
  let d0 = Infinity;
  let zi = 0;
  g.pieces.forEach((p, i) => {
    const c = p.poly.reduce((a, q) => [a[0] + q[0] / p.poly.length, a[1] + q[1] / p.poly.length] as Pt, [0, 0] as Pt);
    const d = Math.hypot(c[0] - x, c[1] - y);
    if (d < d0) {
      d0 = d;
      zi = g.pieces[i].lv;
    }
  });
  const w0 = g.walk[0];
  const w1 = g.walk[g.walk.length - 1];
  const dStart = w0 ? Math.hypot(w0[0] - x, w0[1] - y) : Infinity;
  const dEnd = w1 ? Math.hypot(w1[0] - x, w1[1] - y) : Infinity;
  if (dStart < d0 && dStart <= dEnd) return 0;
  if (dEnd < d0) return st.kind === 'TRAP' ? g.treads * R : H;
  return zi * R;
}

/** Revisi 3D 17 Des: railing tangga yang berlaku (minimal 2 tiang; bukan trap). */
export function stairRailings(st: RabStair): NonNullable<RabStair['railings']> {
  if (st.kind === 'TRAP') return [];
  return (st.railings || []).filter((r) => (r.posts || []).length >= 2);
}

/** Revisi 3D 17 Des: geometri railing — tiang (titik denah + z injakan) & panjang pegangan miring (m). */
export function railingGeom(st: RabStair, rise?: number): { id: string; side: 'KIRI' | 'KANAN'; h: number; posts: { p: Pt; z: number }[]; len: number }[] {
  return stairRailings(st).map((r) => {
    const h = pos(r.h, RAIL_H);
    const posts = r.posts.map((p) => ({ p: [Number(p[0]) || 0, Number(p[1]) || 0] as Pt, z: stairSurfaceZ(st, Number(p[0]) || 0, Number(p[1]) || 0, rise) }));
    let len = 0;
    for (let i = 1; i < posts.length; i++) len += Math.hypot(posts[i].p[0] - posts[i - 1].p[0], posts[i].p[1] - posts[i - 1].p[1], posts[i].z - posts[i - 1].z);
    return { id: r.id, side: r.side, h, posts, len: r3(len) };
  });
}

/** Revisi 3D 17 Des: gambar denah railing — tiang (kotak 6 cm) + garis pegangan antar tiang. */
export function railingPrims(st: RabStair): Prim[] {
  const layer = 'TANGGA' as Prim['layer'];
  const out: Prim[] = [];
  const s = 0.03;
  for (const r of stairRailings(st)) {
    r.posts.forEach((p, i) => {
      const [x, y] = [Number(p[0]) || 0, Number(p[1]) || 0];
      out.push(...polyLines(layer, [rnd([x - s, y - s]), rnd([x + s, y - s]), rnd([x + s, y + s]), rnd([x - s, y + s])]));
      const q = r.posts[i + 1];
      if (q) out.push({ k: 'L', layer, x1: r3(x), y1: r3(y), x2: r3(Number(q[0]) || 0), y2: r3(Number(q[1]) || 0) });
    });
  }
  return out;
}

/** Gambar void di lantai atas tangga: garis tapak + silang + teks VOID. */
export function stairVoidPrims(st: RabStair, label = true): Prim[] {
  const g = stairGeometry(st);
  const layer = 'TANGGA' as Prim['layer'];
  const out: Prim[] = [];
  if (g.spiral) {
    const { c, ro } = g.spiral;
    out.push({ k: 'A', layer, cx: c[0], cy: c[1], r: r3(ro), a0: 0, a1: 359.9 });
    const k = ro * Math.SQRT1_2;
    out.push({ k: 'L', layer, x1: r3(c[0] - k), y1: r3(c[1] - k), x2: r3(c[0] + k), y2: r3(c[1] + k) });
    out.push({ k: 'L', layer, x1: r3(c[0] + k), y1: r3(c[1] - k), x2: r3(c[0] - k), y2: r3(c[1] + k) });
  } else {
    // Garis tepi luar tapak saja: sisi yang dipakai bersama dua injakan dibuang.
    const key = (a: Pt, b: Pt) => {
      const ka = `${Math.round(a[0] * 100)},${Math.round(a[1] * 100)}`;
      const kb = `${Math.round(b[0] * 100)},${Math.round(b[1] * 100)}`;
      return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    };
    const count = new Map<string, number>();
    const edges: [Pt, Pt, string][] = [];
    for (const p of g.footprint) {
      p.forEach((a, i) => {
        const b = p[(i + 1) % p.length];
        const k = key(a, b);
        count.set(k, (count.get(k) || 0) + 1);
        edges.push([a, b, k]);
      });
    }
    for (const [a, b, k] of edges) if (count.get(k) === 1) out.push({ k: 'L', layer, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
  }
  const [cx, cy] = stairCenter(g);
  if (label) out.push({ k: 'T', layer: 'TEKS', x: r3(cx), y: r3(cy), h: 0.16, text: `VOID ${st.name || 'Tangga'}` });
  return out;
}

/** Titik-titik ekstrem tangga (untuk batas gambar). */
export function stairBoundsPts(st: RabStair): Pt[] {
  return stairGeometry(st).footprint.flat();
}


/**
 * Notulen 02 (Tangga): sloof tangga lantai dasar = satu balok P × L (× T) di bawah optrede paling bawah,
 * bukan lagi mengelilingi tapak. P bawaan = lebar anak tangga pertama (PUTAR: tiang → tepi luar), L = lebar sloof.
 */
export function stairSloofRect(st: RabStair, sloofW: number): { poly: Pt[]; p: number; l: number } | null {
  if (!st.sloof) return null;
  const L = pos(st.sloof_w, sloofW);
  let c: Pt;
  let along: Pt; // arah panjang P
  let P: number;
  if (st.kind === 'PUTAR') {
    const g = stairGeometry(st);
    if (!g.spiral) return null;
    const { ro, ri, a0 } = g.spiral;
    along = dirOf(a0);
    P = pos(st.sloof_l, ro - ri);
    c = add([Number(st.x) || 0, Number(st.y) || 0], along, (ro + ri) / 2);
  } else {
    const W = pos(st.width, 1);
    const w0 = pos(st.segments?.[0]?.width, W);
    const d = dirOf(normRot(st.rot));
    along = [-d[1], d[0]];
    P = pos(st.sloof_l, w0);
    c = [Number(st.x) || 0, Number(st.y) || 0];
  }
  const across: Pt = [-along[1], along[0]];
  const poly: Pt[] = [
    rnd(add(add(c, along, -P / 2), across, -L / 2)),
    rnd(add(add(c, along, P / 2), across, -L / 2)),
    rnd(add(add(c, along, P / 2), across, L / 2)),
    rnd(add(add(c, along, -P / 2), across, L / 2)),
  ];
  return { poly, p: r3(P), l: r3(L) };
}

export function stairSloofPrims(st: RabStair, sloofW: number): Prim[] {
  const r = stairSloofRect(st, sloofW);
  return r ? polyLines('SLOOF' as Prim['layer'], r.poly) : [];
}

/** Panjang sloof tangga (m') = P balok sloof di bawah optrede terbawah. */
export function stairSloofLen(st: RabStair): number {
  const r = stairSloofRect(st, 0.15);
  return r ? r.p : 0;
}

/**
 * DWG Notulen 01 T6b: saran optimal mengikuti tinggi & layout yang digambar.
 * Hijau (ok) bila tinggi optrede 15–19 cm dan 2R + G tiap rangkaian 60–65 cm.
 */
export function stairAdvice(st: RabStair): { ok: boolean; risers: number; riser: number; going: number; text: string } {
  const g = stairGeometry(st);
  if (st.kind === 'TRAP') {
    // Revisi 3D 17 Des: trap tangga — tinggi 20–50 cm, optrede ≤ 20 cm terasa nyaman.
    const H = pos(st.height, 0.2);
    const hOk = H >= TRAP_MIN_H - 1e-6 && H <= TRAP_MAX_H + 1e-6;
    const need = Math.max(1, Math.min(TRAP_MAX_STEPS, Math.ceil(H / 0.2 - 1e-6)));
    const cm1 = (v: number) => (Math.round(v * 1000) / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 });
    const ok = hOk && g.riser <= 0.2 + 1e-6;
    return {
      ok,
      risers: need,
      riser: H / need,
      going: 0.3,
      text: !hOk ? `Tinggi trap sebaiknya ${cm1(TRAP_MIN_H)}–${cm1(TRAP_MAX_H)} cm.` : ok ? `Optrede ${cm1(g.riser)} cm per anak tangga.` : `Saran: ${need} anak tangga × ${cm1(H / need)} cm.`,
    };
  }
  const auto = autoRiseGoing(st.height);
  const ruleOk = g.rule.every((r) => r >= STAIR_RULE_MIN - 1e-6 && r <= STAIR_RULE_MAX + 1e-6);
  const riserOk = g.riser >= 0.15 - 1e-6 && g.riser <= 0.19 + 1e-6;
  const ok = ruleOk && riserOk;
  const cm = (v: number) => (Math.round(v * 1000) / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 });
  return {
    ok,
    risers: auto.risers,
    riser: auto.riser,
    going: auto.going,
    text: ok
      ? `Optimal: optrede ${cm(g.riser)} cm, 2R + G dalam 60–65 cm.`
      : `Saran optimal: ${auto.risers} optrede × ${cm(auto.riser)} cm, antrede ${cm(auto.going)} cm.`,
  };
}
