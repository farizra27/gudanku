/** 28 Des: jendela kustom: beberapa kaca menempel dalam satu kusen, tiap kaca punya ukuran & jenis bukaan sendiri. */
import type { PaneKind, RabOpeningType, RabPane, WindowVariant } from '@/types/rab';

export const PANE_LABEL: Record<PaneKind, string> = {
  MATI: 'Kaca mati',
  SWING: 'Swing samping',
  ATAS: 'Swing atas (top-hung)',
  BAWAH: 'Swing bawah',
  POROS_V: 'Middle swing tegak',
  POROS_H: 'Middle swing mendatar',
  LIPAT: 'Lipat (folded)',
  GESER: 'Geser',
};
export const paneHasHand = (v: PaneKind) => v === 'SWING' || v === 'LIPAT' || v === 'GESER';
export const paneHasDir = (v: PaneKind) => v !== 'MATI' && v !== 'GESER';

/** Setengah tebal tiang/palang antar kaca (m). */
export const MULLION = 0.025;
export const PANE_MIN = 0.1;
export const PANE_MAX = 24;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Susunan yang boleh diubah di tempat (RabPane.k sendiri readonly: tipe jalur kunci Dexie tidak sanggup array yang bersarang). */
type Node = Omit<RabPane, 'k'> & { k?: Node[] };
const size = (p: RabPane) => (Number(p.s) > 0 ? Number(p.s) : 0.6);
const kids = (p: RabPane) => (p.k?.length ? p.k : null);

export const isCustom = (t: Pick<RabOpeningType, 'kind' | 'window_variant'>) => t.kind === 'JENDELA' && t.window_variant === 'CUSTOM';

export interface PaneRect {
  path: number[];
  p: RabPane;
  v: PaneKind;
  /** x dari kiri, z dari bawah (m). */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Tepi yang dimakan tiang/palang: kiri, kanan, bawah, atas. */
  in: [number, number, number, number];
  /** Kaca geser atau kaca di sebelahnya (memakai rel): urutan relnya. */
  rail?: 0 | 1;
  /** Ruang geser ke arah bukaannya (m). */
  run?: number;
}
export interface PaneJoint {
  d: 'X' | 'Z';
  at: number;
  from: number;
  to: number;
}

const slides = (p?: RabPane) => !!p && !p.k?.length && p.v === 'GESER';

/** Kotak tiap kaca dan tiang/palangnya di bidang w × h (daun, tanpa kusen luar). */
export function paneLayout(t: Pick<RabOpeningType, 'panes'>, w: number, h: number): { rects: PaneRect[]; joints: PaneJoint[] } {
  const rects: PaneRect[] = [];
  const joints: PaneJoint[] = [];
  const walk = (p: RabPane, path: number[], x0: number, x1: number, z0: number, z1: number, inn: PaneRect['in'], rail?: 0 | 1, run?: number) => {
    const k = kids(p);
    if (!k) {
      rects.push({ path, p, v: p.v ?? 'MATI', x0, x1, z0, z1, in: inn, ...(rail != null ? { rail } : {}), ...(run != null ? { run } : {}) });
      return;
    }
    const X = p.d !== 'Z';
    const sum = k.reduce((a, q) => a + size(q), 0);
    const span = X ? x1 - x0 : z1 - z0;
    const free = (i: number) => X && (slides(k[i]) || slides(k[i + 1])) && !k[i].k?.length && !k[i + 1].k?.length;
    let at = 0;
    k.forEach((q, i) => {
      const len = (span * size(q)) / sum;
      const last = i === k.length - 1;
      const [m0, m1] = [i && !free(i - 1) ? MULLION : 0, !last && !free(i) ? MULLION : 0];
      if (X) {
        const near = (i > 0 && free(i - 1)) || (!last && free(i)) || slides(q);
        const room = q.hand === 'RIGHT' ? span - at - len : at;
        walk(q, [...path, i], x0 + at, x0 + at + len, z0, z1, [i ? m0 : inn[0], last ? inn[1] : m1, inn[2], inn[3]], near && !q.k ? ((i % 2) as 0 | 1) : undefined, slides(q) ? Math.min(len, room) : undefined);
      } else walk(q, [...path, i], x0, x1, z1 - at - len, z1 - at, [inn[0], inn[1], last ? inn[2] : m1, i ? m0 : inn[3]]);
      at += len;
      if (!last && !free(i)) joints.push(X ? { d: 'X', at: x0 + at, from: z0, to: z1 } : { d: 'Z', at: z1 - at, from: x0, to: x1 });
    });
  };
  walk(t.panes ?? { v: 'MATI' }, [], 0, w, 0, h, [0, 0, 0, 0]);
  return { rects, joints };
}

export const paneRects = (t: Pick<RabOpeningType, 'panes' | 'width' | 'height'>) => paneLayout(t, Number(t.width) || 1, Number(t.height) || 1).rects;

/** Panjang tiang & palang di antara kaca (m'). */
export const jointLen = (t: RabOpeningType) => (isCustom(t) ? r3(paneLayout(t, t.width, t.height).joints.reduce((a, j) => a + j.to - j.from, 0)) : 0);

const cm = (m: number) => (Math.round(m * 1000) / 10).toLocaleString('id-ID');
export const paneText = (q: Pick<PaneRect, 'v' | 'p'>) =>
  `${PANE_LABEL[q.v]}${paneHasHand(q.v) ? (q.p.hand === 'RIGHT' ? ' kanan' : ' kiri') : ''}${paneHasDir(q.v) ? (q.p.dir === 'IN' ? ' ke dalam' : ' ke luar') : ''}`;
/** "60 × 120 Kaca mati | 60 × 120 Swing samping kiri ke luar" (cm, dari kiri dilihat dari dalam). */
export const paneSummary = (t: RabOpeningType) =>
  paneRects(t)
    .map((q) => `${cm(q.x1 - q.x0)} × ${cm(q.z1 - q.z0)} ${paneText(q)}`)
    .join(' | ');

type Tree = Pick<RabOpeningType, 'panes' | 'width' | 'height'>;

const at = (root: Node, path: number[]): Node => path.reduce((p, i) => p.k![i], root);
const clone = (p: RabPane): Node => {
  const { k, ...me } = p;
  return { ...me, ...(k ? { k: k.map(clone) } : {}) };
};

/** Semua `s` disamakan dengan ukuran sebenarnya, supaya menambah satu kaca tidak mengubah kaca lain. */
function real(t: Tree): Node {
  const walk = (p: RabPane, w: number, h: number): Node => {
    const k = kids(p);
    const { k: _, ...me } = p;
    void _;
    if (!k) return me;
    const X = p.d !== 'Z';
    const sum = k.reduce((a, q) => a + size(q), 0);
    return {
      ...me,
      k: k.map((q) => {
        const s = ((X ? w : h) * size(q)) / sum;
        return { ...walk(q, X ? s : w, X ? h : s), s };
      }),
    };
  };
  return walk(t.panes ?? { v: 'MATI' }, Number(t.width) || 1, Number(t.height) || 1);
}

const done = (root: Node, width: number, height: number): Required<Tree> => {
  const tidy = (p: RabPane): RabPane => ({ ...p, ...(p.s != null ? { s: r3(p.s) } : {}), ...(p.k ? { k: p.k.map(tidy) } : {}) });
  return { panes: tidy(root), width: r3(width), height: r3(height) };
};

/** Ukuran baru (m) merambat ke atas: kaca sebelahnya tetap, jendelanya yang membesar/mengecil. */
function grow(root: Node, t: Tree, path: number[], d: 'X' | 'Z', v: number): Required<Tree> {
  let [w, h] = [Number(t.width) || 1, Number(t.height) || 1];
  let cur = v;
  for (let i = path.length - 1; i >= 0; i--) {
    const par = at(root, path.slice(0, i));
    if ((par.d === 'Z' ? 'Z' : 'X') !== d) continue;
    par.k![path[i]].s = cur;
    cur = par.k!.reduce((a, q) => a + size(q), 0);
  }
  if (d === 'X') w = cur;
  else h = cur;
  return done(root, w, h);
}

export const setPaneSize = (t: Tree, path: number[], d: 'X' | 'Z', v: number) => grow(real(t), t, path, d, Math.max(PANE_MIN, v));

export function patchPane(t: Tree, path: number[], p: Partial<Pick<RabPane, 'v' | 'hand' | 'dir'>>): RabPane {
  const root = clone(t.panes ?? { v: 'MATI' });
  Object.assign(at(root, path), p);
  return root;
}

export type PaneSide = 'KIRI' | 'KANAN' | 'ATAS' | 'BAWAH';
/**
 * Tambah kaca di sebelah kaca `path`. Searah susunannya: jendela bertambah besar seukuran kaca itu;
 * melintang susunannya: kaca itu dibagi dua, ukuran jendela tetap.
 */
export function addPane(t: Tree, path: number[], side: PaneSide): Required<Tree> & { path: number[] } {
  const root = real(t);
  const d = side === 'KIRI' || side === 'KANAN' ? 'X' : 'Z';
  const after = side === 'KANAN' || side === 'BAWAH' ? 1 : 0;
  const me = at(root, path);
  const q = paneRects(t).find((x) => x.path.join() === path.join());
  const own = q ? (d === 'X' ? q.x1 - q.x0 : q.z1 - q.z0) : 0.6;
  const fresh: Node = { v: me.v ?? 'MATI', ...(me.hand ? { hand: me.hand } : {}), ...(me.dir ? { dir: me.dir } : {}) };
  const par = path.length ? at(root, path.slice(0, -1)) : null;
  const i = path[path.length - 1];
  if (par && (par.d === 'Z' ? 'Z' : 'X') === d) {
    par.k!.splice(i + after, 0, { ...fresh, s: own });
    const np = [...path.slice(0, -1), i + after];
    return { ...grow(root, t, np, d, own), path: np };
  }
  // Satu kaca saja: jendela melebar/meninggi. Selain itu: kaca ini dibagi dua.
  const s = par ? own / 2 : own;
  const { s: ms, ...leaf } = me;
  const pair = [{ ...leaf, s }, { ...fresh, s }];
  for (const key of ['v', 'hand', 'dir'] as const) delete me[key];
  Object.assign(me, { d, k: after ? pair : pair.reverse(), ...(ms != null ? { s: ms } : {}) });
  const np = [...path, after];
  return { ...(par ? done(root, t.width, t.height) : grow(root, t, np, d, s)), path: np };
}

/** Kaca selebar/setinggi seluruh jendela di atas atau di bawah susunan sekarang (mis. bouven). */
export function addFullRow(t: Tree, side: 'ATAS' | 'BAWAH', h = 0.4): Required<Tree> & { path: number[] } {
  const root = real(t);
  const row: Node = { v: 'MATI', s: h };
  const k = root.d === 'Z' && root.k ? root.k : [{ ...root, s: Number(t.height) || 1 }];
  const next: Node = { d: 'Z', k: side === 'ATAS' ? [row, ...k] : [...k, row] };
  return { ...done(next, t.width, (Number(t.height) || 1) + h), path: [side === 'ATAS' ? 0 : k.length] };
}

export function removePane(t: Tree, path: number[]): Required<Tree> {
  const root = real(t);
  if (!path.length) return done(root, t.width, t.height);
  const pp = path.slice(0, -1);
  const par = at(root, pp);
  const d = par.d === 'Z' ? 'Z' : 'X';
  par.k!.splice(path[path.length - 1], 1);
  const total = par.k!.reduce((a, q) => a + size(q), 0);
  const out = grow(root, t, pp, d, total);
  // Sisa satu kaca: pembagiannya dilepas; bila searah induknya, isinya digabung ke induk.
  const flat = (p: RabPane): RabPane => {
    if (!p.k) return p;
    const k = p.k.map(flat);
    if (k.length === 1) {
      const one = { ...k[0] };
      if (p.s != null) one.s = p.s;
      else delete one.s;
      return one;
    }
    return { ...p, k: k.flatMap((q) => (q.k && q.d === p.d ? q.k : [q])) };
  };
  return { ...out, panes: flat(out.panes) };
}

/** Susunan awal dari model lama supaya tampilannya tidak berubah mendadak. */
export function panesFrom(t: RabOpeningType): RabPane {
  const v: WindowVariant = t.window_variant || 'STANDARD';
  const n = v === 'DOUBLE_SWING' ? 2 : Math.max(1, Math.min(6, Math.round(Number(t.leaf_count) || 1)));
  const dir = t.swing_dir ?? 'OUT';
  const leaf = (i: number): RabPane =>
    v === 'SWING_H' ? { v: 'SWING', hand: t.swing_hand ?? 'LEFT', dir } : v === 'DOUBLE_SWING' ? { v: 'SWING', hand: i ? 'RIGHT' : 'LEFT', dir } : v === 'SWING_V' ? { v: 'ATAS', dir } : { v: 'MATI' };
  return n === 1 ? leaf(0) : { d: 'X', k: Array.from({ length: n }, (_, i) => ({ ...leaf(i), s: r3(t.width / n) })) };
}
