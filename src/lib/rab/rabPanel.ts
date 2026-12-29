/**
 * 28 Des: Desainer Panel. Daun pagar/gerbang, pintu, dan pintu garasi dari rangka hollow yang dibagi bebas; tiap bagian punya isian sendiri
 * (bilah, papan, plat, perforasi, kaca, kosong). Satu susunan untuk seluruh lebar bukaan; daun ganda memotong susunan itu.
 * Gambar kartu, 3D, dan RAB membaca potongan yang sama (panelParts), jadi yang terlihat = yang dihitung.
 * Modul ini murni (tanpa React/store).
 */
import type { LaserMotif, PanelFillKind, PanelMat, RabGroove, RabOpeningType, RabPane, RabPanelDesign, RabPanelFill } from '@/types/rab';
import { isGarage, isTrack } from './rabGarage';
import { cutLength, grooveCuts, newGroove, shiftCuts, type Cut, type XZ } from './rabGroove';
import { LASER_LABEL, laserHoles } from './rabLaser';
import { areaOf, boxOf, clipToBox, holesIn, insetPoly, outlineOf, rectPoly } from './rabPanelShape';
import { leafSpans, SLIDE_LAP } from './rabLeaves';
import { paneLayout, type PaneJoint, type PaneRect } from './rabWindowPanes';

export const PANEL_MIN = 0.1;
export const PANEL_MAX = 24;
/** Batas bilah per bagian supaya 3D tetap ringan. */
const BAR_MAX = 160;
const PERF_MAX = 60;

export const FILL_LABEL: Record<PanelFillKind, string> = {
  BILAH: 'Bilah bercelah',
  PAPAN: 'Papan rapat',
  PLAT: 'Plat / panel solid',
  PERFORASI: 'Perforasi (berlubang)',
  LASER: 'Cutting laser (motif)',
  KACA: 'Kaca',
  KOSONG: 'Kosong',
};
export const PANEL_MAT: Record<PanelMat, string> = { BESI: 'Besi', ALUMINIUM: 'Aluminium', KAYU: 'Kayu', WPC: 'WPC' };
/** Bahan yang masuk akal per jenis isian; yang pertama = bawaan. */
export const FILL_MATS: Record<PanelFillKind, PanelMat[]> = {
  BILAH: ['BESI', 'ALUMINIUM', 'KAYU', 'WPC'],
  PAPAN: ['WPC', 'KAYU'],
  PLAT: ['BESI', 'ALUMINIUM', 'KAYU'],
  PERFORASI: ['BESI', 'ALUMINIUM'],
  LASER: ['BESI', 'ALUMINIUM'],
  KACA: [],
  KOSONG: [],
};
export const hasDir = (k: PanelFillKind) => k === 'BILAH' || k === 'PAPAN';
export const hasGap = (k: PanelFillKind) => k === 'BILAH' || k === 'PERFORASI' || k === 'LASER';
export const hasWidth = (k: PanelFillKind) => k === 'BILAH' || k === 'PAPAN' || k === 'PERFORASI' || k === 'LASER';
const DEF_W: Partial<Record<PanelFillKind, number>> = { BILAH: 0.04, PAPAN: 0.1, PERFORASI: 0.03, LASER: 0.14 };
const DEF_GAP: Partial<Record<PanelFillKind, number>> = { BILAH: 0.04, PERFORASI: 0.03, LASER: 0.012 };
const MAT_COLOR: Record<PanelMat, string> = { BESI: '#3a3d42', ALUMINIUM: '#3a3d42', KAYU: '#9a5f35', WPC: '#8a5a3a' };

/** Tebal dinding hollow yang umum dijual (mm). */
export const HOLLOW_MM = [0.8, 1, 1.2, 1.4, 1.5, 1.6, 1.8, 2, 2.3, 2.7, 3];
/**
 * Ukuran hollow hitam yang dijual di Indonesia (mm) dan tebal dinding paling tipis & paling tebal tiap ukuran.
 * Sumber: daftar hollow Brighton & detikProperti 2025, dicek 28 Des 2026.
 */
export const HOLLOW: { a: number; b: number; lo: number; hi: number }[] = [
  { a: 20, b: 20, lo: 0.8, hi: 2 },
  { a: 20, b: 40, lo: 0.8, hi: 2.7 },
  { a: 25, b: 50, lo: 0.8, hi: 2.3 },
  { a: 30, b: 30, lo: 0.8, hi: 2.7 },
  { a: 30, b: 60, lo: 0.8, hi: 3 },
  { a: 40, b: 40, lo: 0.8, hi: 3 },
  { a: 40, b: 60, lo: 1, hi: 3 },
  { a: 40, b: 80, lo: 1, hi: 3 },
  { a: 50, b: 50, lo: 1, hi: 3 },
  { a: 50, b: 100, lo: 1, hi: 3 },
  { a: 60, b: 60, lo: 1, hi: 3 },
  { a: 75, b: 75, lo: 1.2, hi: 3 },
  { a: 100, b: 100, lo: 1.2, hi: 3 },
];
export const hollowOf = (w: number, d: number) => {
  const [a, b] = [Math.round(Math.min(w, d) * 1000), Math.round(Math.max(w, d) * 1000)];
  return HOLLOW.find((h) => h.a === a && h.b === b);
};
/** Tebal yang dijual untuk ukuran ini. */
export const hollowMm = (w: number, d: number) => {
  const h = hollowOf(w, d);
  return HOLLOW_MM.filter((m) => !h || (m >= h.lo && m <= h.hi));
};
/** Tebal plat cutting laser (mm). */
export const LASER_MM = [1.5, 2, 3, 4];

/** Ukuran batang kayu: muka × dalam (m). */
export const FRAME_SIZES: { w: number; d: number }[] = [
  { w: 0.03, d: 0.03 },
  { w: 0.04, d: 0.04 },
  { w: 0.05, d: 0.05 },
  { w: 0.06, d: 0.04 },
  { w: 0.08, d: 0.04 },
  { w: 0.1, d: 0.05 },
];
/** Tebal bilah hollow (dalam) & tebal dindingnya. */
export const SLAT_D = 0.02;
export const SLAT_MM = 1.2;
export const PLATE_MM = 2;
export const HOLLOW_BAR = 6;
const DENSITY = { BESI: 7850, ALUMINIUM: 2700 } as const;

/** Tipe yang daunnya bisa didesain. Rolling door tidak: daunnya bilah baja yang digulung. */
export const canPanel = (t: Pick<RabOpeningType, 'kind' | 'garage' | 'door_variant'>) => t.kind === 'PAGAR' || (t.kind === 'PINTU' && !(t.garage && t.door_variant === 'ROLLING'));
export const isPanel = (t: RabOpeningType): t is RabOpeningType & { panel: RabPanelDesign } => canPanel(t) && !!t.panel?.root && !t.panel.off;

export interface Fill {
  k: PanelFillKind;
  mat?: PanelMat;
  color: string;
  dir: 'H' | 'V';
  w: number;
  gap: number;
  frost: boolean;
  groove?: RabGroove;
  motif?: LaserMotif;
  mm?: number;
}
const pos = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const hexOf = (v: string | undefined, d: string) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);

/** Isian dengan semua nilai bawaan terisi. */
export function fillOf(f?: RabPanelFill): Fill {
  const k = f?.k ?? 'BILAH';
  const mats = FILL_MATS[k];
  const mat = mats.length ? (f?.mat && mats.includes(f.mat) ? f.mat : mats[0]) : undefined;
  return {
    k,
    mat,
    color: hexOf(f?.color, mat ? MAT_COLOR[mat] : '#dbeafe'),
    dir: f?.dir === 'V' ? 'V' : 'H',
    w: clamp(pos(f?.w, DEF_W[k] ?? 0.04), 0.01, 0.5),
    gap: clamp(f?.gap != null && Number(f.gap) >= 0 ? Number(f.gap) : (DEF_GAP[k] ?? 0), k === 'PERFORASI' ? 0.01 : k === 'LASER' ? 0.005 : 0, k === 'LASER' ? 0.1 : 0.5),
    frost: !!f?.frost,
    ...(k === 'PLAT' && f?.groove && f.groove.mode !== 'OFF' ? { groove: f.groove } : {}),
    ...(k === 'LASER' ? { motif: f?.motif && f.motif in LASER_LABEL ? f.motif : 'DAUN', mm: clamp(pos(f?.mm, 2), 1, 10) } : {}),
  };
}

export interface PanelPart {
  k: 'FRAME' | 'SLAT' | 'BOARD' | 'PLATE' | 'PERF' | 'LASER' | 'GLASS';
  /** x dari kiri (dilihat dari luar), z dari bawah (m). */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Tebal ke arah dalam (m). */
  th: number;
  mat?: PanelMat;
  color: string;
  /** Arah memanjang batang. */
  ax?: 'X' | 'Z';
  frost?: boolean;
  /** Tali air di muka plat ini. */
  cuts?: Cut[];
  /** Bentuknya bukan kotak penuh (dipotong garis luar rangka); x0..z1 = kotak terkecil yang memuatnya. */
  poly?: XZ[];
  /** Lubang cutting laser. */
  holes?: XZ[][];
  /** Lebar batang sebelum dipotong (hanya bila `poly`). */
  face?: number;
  /** Tebal plat yang dibeli (mm), cutting laser. */
  mm?: number;
}

/** Bilah selebar w bercelah ≈ gap di bentang L: jumlah bulat, celahnya dibagi rata (termasuk ke rangka). */
export function slats(L: number, w: number, gap: number): [number, number][] {
  if (L <= 0.005) return [];
  if (w >= L) return [[0, L]];
  const n = clamp(Math.round((L - gap) / (w + gap)), 1, Math.min(BAR_MAX, Math.floor(L / w + 1e-6)));
  const g = (L - n * w) / (n + 1);
  return Array.from({ length: n }, (_, i) => [g + i * (w + g), g + i * (w + g) + w]);
}

const EPS = 1e-4;
type Box = Pick<PanelPart, 'x0' | 'x1' | 'z0' | 'z1'>;

/** `all` = bidang bagian ini di seluruh bukaan (pola tali air tidak berubah oleh garis pisah daun); `flush` = tebal daun rata. */
function fillParts(f: Fill, b: Box, all: Box, flush?: number): PanelPart[] {
  const [W, H] = [b.x1 - b.x0, b.z1 - b.z0];
  if (f.k === 'KOSONG' || W < 0.005 || H < 0.005) return [];
  const base = { mat: f.mat, color: f.color };
  if (f.k === 'PLAT') {
    const cuts = grooveCuts(f.groove, all);
    // Plat tipis yang beralur dalam ditekuk mesin, jadi profilnya lebih tebal dari platnya.
    const deep = cuts.reduce((v, c) => Math.max(v, c.d * (c.both ? 2 : 1) + 0.002), 0);
    return [{ k: 'PLATE', ...b, th: Math.max(flush ?? (f.mat === 'KAYU' ? 0.018 : 0.006), deep), ...base, ...(cuts.length ? { cuts } : {}) }];
  }
  if (f.k === 'LASER') return [{ k: 'LASER', ...b, th: Math.max(0.004, f.mm! / 1000), mm: f.mm, ...base, holes: holesIn(laserHoles(f.motif!, all, f.w, f.gap), rectPoly(b), f.gap) }];
  if (f.k === 'KACA') return [{ k: 'GLASS', ...b, th: 0.008, color: f.color, ...(f.frost ? { frost: true } : {}) }];
  if (f.k === 'PERFORASI') {
    // Kisi jaringan antar lubang; jumlahnya dibatasi, jadi lubang sangat kecil di bidang besar digambar lebih besar.
    const cells = (L: number) => clamp(Math.round((L - f.gap) / (f.w + f.gap)), 1, PERF_MAX);
    const bars = (L: number) => {
      const n = cells(L);
      const web = Math.min((L * f.gap) / (n * f.w + (n + 1) * f.gap), L / 3);
      const hole = (L - (n + 1) * web) / n;
      return Array.from({ length: n + 1 }, (_, i): [number, number] => [i * (hole + web), i * (hole + web) + web]);
    };
    return [
      ...bars(W).map(([p, q]): PanelPart => ({ k: 'PERF', x0: b.x0 + p, x1: b.x0 + q, z0: b.z0, z1: b.z1, th: 0.006, ax: 'Z', ...base })),
      ...bars(H).map(([p, q]): PanelPart => ({ k: 'PERF', x0: b.x0, x1: b.x1, z0: b.z0 + p, z1: b.z0 + q, th: 0.005, ax: 'X', ...base })),
    ];
  }
  const V = f.dir === 'V';
  const L = V ? W : H;
  let run: [number, number][];
  if (f.k === 'PAPAN') {
    const n = clamp(Math.round(L / f.w), 1, BAR_MAX);
    run = Array.from({ length: n }, (_, i) => [(L * i) / n + (i ? 0.002 : 0), (L * (i + 1)) / n - (i < n - 1 ? 0.002 : 0)]);
  } else run = slats(L, f.w, f.gap);
  const k = f.k === 'PAPAN' ? 'BOARD' : 'SLAT';
  return run.map(([p, q]): PanelPart => (V ? { k, x0: b.x0 + p, x1: b.x0 + q, z0: b.z0, z1: b.z1, th: SLAT_D, ax: 'Z', ...base } : { k, x0: b.x0, x1: b.x1, z0: b.z0 + p, z1: b.z0 + q, th: SLAT_D, ax: 'X', ...base }));
}

/** Potongan yang jatuh di dalam bidang-bidang ini. */
function clipShape(p: PanelPart, regions: XZ[][]): PanelPart[] {
  const full = (p.x1 - p.x0) * (p.z1 - p.z0);
  return regions.flatMap((r) =>
    clipToBox(r, p).map((poly): PanelPart => {
      if (areaOf(poly) > full * (1 - 1e-5)) return p;
      return { ...p, ...boxOf(poly), poly, face: Math.min(p.x1 - p.x0, p.z1 - p.z0), ...(p.holes ? { holes: holesIn(p.holes, poly, 0.01) } : {}) };
    }),
  );
}
/** Rangka keliling satu daun berbentuk bebas: satu batang per rusuk, ujungnya dipotong miring. */
function shapeFrame(r: XZ[], fw: number): { bars: XZ[][]; inner: XZ[] } {
  // Ukuran bukaan bisa mengecil sesudah bentuknya dibuat: rangkanya menipis sampai muat.
  for (const k of [1, 0.5, 0.25]) {
    const q = insetPoly(r, fw * k);
    if (q) return { bars: r.map((a, i) => [a, r[(i + 1) % r.length], q[(i + 1) % r.length], q[i]]), inner: q };
  }
  return { bars: [], inner: r };
}

/**
 * Potongan satu daun. Desain mencakup seluruh bukaan W × H; daun = rentang [u0, u1] (bagian 0..1) dan punya rangka keliling
 * sendiri. x hasilnya tetap diukur dari tepi kiri bukaan.
 */
export function panelParts(p: RabPanelDesign, W: number, H: number, u0 = 0, u1 = 1): PanelPart[] {
  const flush = !!p.frame.flush;
  const fw = flush ? 0 : Math.min(pos(p.frame.w, 0.04), W / 6, H / 6);
  const fd = pos(p.frame.d, 0.04);
  const [X0, X1] = [W * u0, W * u1];
  const shape = outlineOf(p.frame.pts, W, H);
  const { rects, joints } = paneLayout({ panes: p.root }, W, H);
  const bar = (b: Box, ax: 'X' | 'Z', th = fd): PanelPart => ({ k: 'FRAME', ...b, th, ax, mat: p.frame.mat, color: p.frame.color });
  const out: PanelPart[] = flush || shape ? [] : [
    bar({ x0: X0, x1: X0 + fw, z0: 0, z1: H }, 'Z'),
    bar({ x0: X1 - fw, x1: X1, z0: 0, z1: H }, 'Z'),
    bar({ x0: X0 + fw, x1: X1 - fw, z0: 0, z1: fw }, 'X'),
    bar({ x0: X0 + fw, x1: X1 - fw, z0: H - fw, z1: H }, 'X'),
  ];
  const [ix0, ix1, iz0, iz1] = [X0 + fw, X1 - fw, fw, H - fw];
  for (const j of flush ? [] : joints) {
    const b: Box =
      j.d === 'X'
        ? { x0: Math.max(ix0, j.at - fw / 2), x1: Math.min(ix1, j.at + fw / 2), z0: Math.max(iz0, j.from), z1: Math.min(iz1, j.to) }
        : { x0: Math.max(ix0, j.from), x1: Math.min(ix1, j.to), z0: Math.max(iz0, j.at - fw / 2), z1: Math.min(iz1, j.at + fw / 2) };
    // Tiang yang jatuh di batas daun sudah menjadi rangka daun itu.
    const thin = j.d === 'X' ? b.x1 - b.x0 : b.z1 - b.z0;
    if (thin > fw * 0.3 && b.x1 - b.x0 > EPS && b.z1 - b.z0 > EPS) out.push(bar(b, j.d === 'X' ? 'Z' : 'X', fd - 0.002));
  }
  for (const q of rects) {
    if (q.x1 <= X0 + EPS || q.x0 >= X1 - EPS) continue;
    const b: Box = {
      x0: q.x0 <= X0 + EPS ? ix0 : Math.max(ix0, q.x0 + fw / 2),
      x1: q.x1 >= X1 - EPS ? ix1 : Math.min(ix1, q.x1 - fw / 2),
      z0: q.z0 <= EPS ? iz0 : q.z0 + fw / 2,
      z1: q.z1 >= H - EPS ? iz1 : q.z1 - fw / 2,
    };
    const all: Box = { ...b, x0: q.x0 <= EPS ? fw : q.x0 + fw / 2, x1: q.x1 >= W - EPS ? W - fw : q.x1 - fw / 2 };
    if (b.x1 - b.x0 > EPS && b.z1 - b.z0 > EPS) out.push(...fillParts(fillOf(q.p.f), b, all, flush ? fd : undefined));
  }
  if (!shape) return out;
  const leaf = clipToBox(shape, { x0: X0, x1: X1, z0: -1, z1: H + 1 }).map((r) => (flush ? { bars: [], inner: r } : shapeFrame(r, fw)));
  const edge = leaf.flatMap((l) => l.bars.map((poly): PanelPart => ({ ...bar(boxOf(poly), Math.abs(poly[1][0] - poly[0][0]) > Math.abs(poly[1][1] - poly[0][1]) ? 'X' : 'Z'), poly, face: fw })));
  return [...edge, ...out.flatMap((q) => clipShape(q, leaf.map((l) => l.inner)))];
}

/** Potongan yang jatuh di dalam kotak ini (lembar garasi sectional dipotong dari satu desain utuh). */
export function clipParts(parts: PanelPart[], c: Box): PanelPart[] {
  return parts.flatMap((p) => {
    if (p.poly || p.holes) return clipToBox(p.poly ?? rectPoly(p), c).map((poly): PanelPart => ({ ...p, ...boxOf(poly), poly, face: p.face ?? Math.min(p.x1 - p.x0, p.z1 - p.z0), ...(p.holes ? { holes: holesIn(p.holes, poly, 0.01) } : {}) }));
    const q = { ...p, x0: Math.max(p.x0, c.x0), x1: Math.min(p.x1, c.x1), z0: Math.max(p.z0, c.z0), z1: Math.min(p.z1, c.z1) };
    return q.x1 - q.x0 > 1e-3 && q.z1 - q.z0 > 1e-3 ? [q] : [];
  });
}

/** Pindahkan titik x potongan (tali air tidak ikut). */
export const mapX = (p: PanelPart, fn: (x: number) => number): PanelPart => {
  const at = (q: XZ[]) => q.map((v): XZ => [fn(v[0]), v[1]]);
  return { ...p, x0: fn(p.x0), x1: fn(p.x1), ...(p.poly ? { poly: at(p.poly) } : {}), ...(p.holes ? { holes: p.holes.map(at) } : {}) };
};

/** Semua daun satu bukaan tertutup, dari kiri ke kanan dilihat dari luar. */
export function panelLeaves(t: RabOpeningType, W = Number(t.width) || 1, H = Number(t.height) || 1): PanelPart[][] {
  if (!t.panel) return [];
  return leafSpans(t).map(([u0, u1]) => panelParts(t.panel!, W, H, u0, u1));
}

// ---- Mengubah susunan. Ukuran bukaan selalu tetap: bagian di sebelahnya yang menyesuaikan. ----

type Node = Omit<RabPane, 'k'> & { k?: Node[] };
type Dims = { width: number; height: number };
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const sizeOf = (p: RabPane) => pos(p.s, 0.6);
const axis = (p: RabPane) => (p.d === 'Z' ? 'Z' : 'X');
const at = (root: Node, path: number[]): Node => path.reduce((p, i) => p.k![i], root);

/** Salinan yang tiap `s`-nya = ukuran sebenarnya (m). */
function real(root: RabPane, t: Dims): Node {
  const walk = (p: RabPane, w: number, h: number): Node => {
    const { k, ...me } = p;
    if (!k?.length) return { ...me };
    const X = axis(p) === 'X';
    const sum = k.reduce((a, q) => a + sizeOf(q), 0);
    return {
      ...me,
      k: k.map((q) => {
        const s = r4(((X ? w : h) * sizeOf(q)) / sum);
        return { ...walk(q, X ? s : w, X ? h : s), s };
      }),
    };
  };
  return walk(root, t.width, t.height);
}

export const panelLayout = (root: RabPane, t: Dims): { rects: PaneRect[]; joints: PaneJoint[] } => paneLayout({ panes: root }, t.width, t.height);

/** Bidang terlihat satu bagian (tanpa rangka) di seluruh bukaan: acuan ukuran & dots tali air. */
export function sectionBox(p: RabPanelDesign, q: PaneRect, W: number, H: number): Box {
  const fw = p.frame.flush ? 0 : Math.min(pos(p.frame.w, 0.04), W / 6, H / 6);
  return { x0: q.x0 <= EPS ? fw : q.x0 + fw / 2, x1: q.x1 >= W - EPS ? W - fw : q.x1 - fw / 2, z0: q.z0 <= EPS ? fw : q.z0 + fw / 2, z1: q.z1 >= H - EPS ? H - fw : q.z1 - fw / 2 };
}

/** Induk terdekat yang membagi ke arah `d`, dan urutan cabang bagian ini di sana. */
function ownerOf(root: Node, path: number[], d: 'X' | 'Z'): { par: Node; i: number } | null {
  for (let n = path.length - 1; n >= 0; n--) {
    const par = at(root, path.slice(0, n));
    if (axis(par) === d) return { par, i: path[n] };
  }
  return null;
}
/** Bagian ini bisa diubah ukurannya ke arah itu? (tidak, bila selebar/setinggi seluruh bukaan). */
export const canSize = (root: RabPane, path: number[], d: 'X' | 'Z') => !!ownerOf(root as Node, path, d);

/** Ukuran bagian (m); bagian sesudahnya (atau sebelumnya bila ini yang terakhir) yang mengalah. */
export function setPanelSize(root: RabPane, t: Dims, path: number[], d: 'X' | 'Z', v: number): RabPane {
  const out = real(root, t);
  const o = ownerOf(out, path, d);
  if (!o) return out;
  const j = o.i < o.par.k!.length - 1 ? o.i + 1 : o.i - 1;
  if (j < 0) return out;
  const [me, by] = [o.par.k![o.i], o.par.k![j]];
  const sum = sizeOf(me) + sizeOf(by);
  if (sum < 2 * PANEL_MIN) return out;
  me.s = r4(clamp(v, PANEL_MIN, sum - PANEL_MIN));
  by.s = r4(sum - me.s);
  return out;
}

/** Belah bagian ini menjadi dua sama besar (X = kiri/kanan, Z = atas/bawah). Isiannya sama. */
export function splitPanel(root: RabPane, t: Dims, path: number[], d: 'X' | 'Z'): { root: RabPane; path: number[] } {
  const out = real(root, t);
  const q = panelLayout(root, t).rects.find((x) => x.path.join() === path.join());
  const len = q ? (d === 'X' ? q.x1 - q.x0 : q.z1 - q.z0) : 0;
  if (len < 2 * PANEL_MIN) return { root: out, path };
  const me = at(out, path);
  const half = r4(len / 2);
  const f = me.f ? { f: { ...me.f } } : {};
  const par = path.length ? at(out, path.slice(0, -1)) : null;
  if (par && axis(par) === d) {
    const i = path[path.length - 1];
    me.s = half;
    par.k!.splice(i + 1, 0, { ...f, s: half });
    return { root: out, path };
  }
  me.d = d;
  me.k = [{ ...f, s: half }, { ...(me.f ? { f: { ...me.f } } : {}), s: half }];
  delete me.f;
  return { root: out, path: [...path, 0] };
}

/** Hapus bagian; sebelahnya melebar mengisi tempatnya. */
export function removePanel(root: RabPane, t: Dims, path: number[]): RabPane {
  if (!path.length) return root;
  const out = real(root, t);
  const par = at(out, path.slice(0, -1));
  const i = path[path.length - 1];
  const [gone] = par.k!.splice(i, 1);
  const by = par.k![Math.max(0, i - 1)];
  by.s = r4(sizeOf(by) + sizeOf(gone));
  if (par.k!.length > 1) return out;
  // Sisa satu: pembagiannya dilepas; bila searah kakeknya, isinya digabung.
  const { s: _, ...only } = par.k![0];
  void _;
  const me: Node = { ...only, ...(par.s != null ? { s: par.s } : {}) };
  if (path.length === 1) return me;
  const gp = at(out, path.slice(0, -2));
  const kids = me.k && axis(gp) === axis(me) ? me.k : null;
  const sum = (kids ?? []).reduce((v, q) => v + sizeOf(q), 0);
  gp.k!.splice(path[path.length - 2], 1, ...(kids ? kids.map((q) => ({ ...q, s: r4((sizeOf(q) / sum) * sizeOf(me)) })) : [me]));
  return out;
}

const mapLeaves = (p: RabPane, fn: (p: RabPane, path: number[]) => RabPane, path: number[] = []): RabPane => (p.k?.length ? { ...p, k: p.k.map((q, i) => mapLeaves(q, fn, [...path, i])) } : fn(p, path));

/** Ganti isian satu bagian (atau semua bagian bila path kosong diberikan null). */
export const setFill = (root: RabPane, path: number[] | null, f: RabPanelFill): RabPane => mapLeaves(root, (p, at0) => (path && path.join() !== at0.join() ? p : { ...p, f: { ...f } }));

/** Cermin kiri-kanan. */
export const mirrorPanel = (p: RabPane): RabPane => (p.k?.length ? { ...p, k: (axis(p) === 'X' ? [...p.k].reverse() : [...p.k]).map(mirrorPanel) } : p);

/** Cermin kiri-kanan seluruh desain, termasuk bentuk rangkanya. */
export const mirrorDesign = (p: RabPanelDesign): RabPanelDesign => ({ ...p, root: mirrorPanel(p.root), ...(p.frame.pts ? { frame: { ...p.frame, pts: p.frame.pts.map((q) => ({ x: 1 - q.x, z: q.z })).reverse() } } : {}) });

/** Geser garis pembagi ke posisi `v` (m dari kiri, atau dari bawah untuk garis mendatar). */
export function moveJoint(root: RabPane, t: Dims, j: PaneJoint, v: number): RabPane {
  // Bagian yang tepi kanan (X) atau tepi bawahnya (Z) berada di garis ini.
  const q = panelLayout(root, t).rects.find((x) =>
    j.d === 'X' ? Math.abs(x.x1 - j.at) < 2e-3 && x.z0 >= j.from - 2e-3 && x.z1 <= j.to + 2e-3 : Math.abs(x.z0 - j.at) < 2e-3 && x.x0 >= j.from - 2e-3 && x.x1 <= j.to + 2e-3,
  );
  if (!q) return root;
  const out = real(root, t);
  // Cabang yang ujungnya tepat di garis: naik selama bagian ini anak terakhir di arah itu.
  let path = q.path;
  for (let n = path.length - 1; n >= 0; n--) {
    const par = at(out, path.slice(0, n));
    if (axis(par) === j.d && path[n] < par.k!.length - 1) {
      path = path.slice(0, n + 1);
      const s0 = sizeOf(at(out, path));
      return setPanelSize(out, t, path, j.d, s0 + (j.d === 'X' ? v - j.at : j.at - v));
    }
  }
  return root;
}

// ---- Contoh desain ----

const IRON = '#3a3d42';
const frame = (w = 0.04, d = 0.04): RabPanelDesign['frame'] => ({ w, d, mm: 1.6, mat: 'BESI', color: IRON });
const slatH: RabPanelFill = { k: 'BILAH', mat: 'BESI', dir: 'H', w: 0.1, gap: 0.04, color: IRON };
const slatV: RabPanelFill = { k: 'BILAH', mat: 'BESI', dir: 'V', w: 0.02, gap: 0.03, color: IRON };
const wood: RabPanelFill = { k: 'PAPAN', mat: 'WPC', dir: 'V', w: 0.08, color: '#9a5f35' };
const WOOD = '#9a5f35';
const woodFrame = (): RabPanelDesign['frame'] => ({ w: 0.08, d: 0.04, mm: 1.6, mat: 'KAYU', color: WOOD });
const solid: RabPanelFill = { k: 'PLAT', mat: 'KAYU', color: WOOD };
const board = (dir: 'H' | 'V'): RabPanelFill => ({ k: 'PAPAN', mat: 'KAYU', dir, w: 0.1, color: WOOD });
const glass: RabPanelFill = { k: 'KACA' };
/** Desain awal: pintu = rangka & panel kayu, selain itu bilah besi tegak. */
export const newPanel = (t: Pick<RabOpeningType, 'kind' | 'garage'>): RabPanelDesign => (t.kind === 'PINTU' && !t.garage ? { root: { f: { ...solid } }, frame: woodFrame() } : { root: { f: { ...slatV } }, frame: frame() });

export type PresetGroup = 'MINIMALIS' | 'KOMBINASI' | 'LASER' | 'PINTU' | 'GROOVE';
export const PRESET_GROUP: Record<PresetGroup, string> = { MINIMALIS: 'Minimalis (besi saja)', KOMBINASI: 'Kombinasi (kayu & besi)', LASER: 'Cutting laser', PINTU: 'Pintu kayu & kaca', GROOVE: 'Tali air & bevel' };
export interface PanelPreset {
  id: string;
  g: PresetGroup;
  label: string;
  make: () => RabPanelDesign;
  /** Warna kusen pintu yang ikut dipasang. */
  kusen?: string;
}
const laser = (motif: LaserMotif, w = 0.14, gap = 0.012): RabPanelFill => ({ k: 'LASER', mat: 'BESI', motif, w, gap, mm: 2, color: IRON });
const gate = () => ({ ...frame(0.04, 0.06) });
/** Motif yang sama untuk pagar, pintu garasi, dan pintu. */
export const PANEL_PRESETS: PanelPreset[] = [
  { id: 'BESI_TEGAK', g: 'MINIMALIS', label: 'Besi tegak', make: () => ({ root: { f: { ...slatV } }, frame: frame() }) },
  { id: 'BESI_DATAR', g: 'MINIMALIS', label: 'Besi mendatar', make: () => ({ root: { f: { ...slatH, w: 0.04, gap: 0.03 } }, frame: frame() }) },
  { id: 'KAYU', g: 'KOMBINASI', label: 'Papan kayu tegak', make: () => ({ root: { d: 'X', k: [{ s: 1, f: { ...wood } }, { s: 1, f: { ...wood } }] }, frame: frame(0.05, 0.05) }) },
  { id: 'BILAH_KAYU', g: 'KOMBINASI', label: 'Bilah tegak + kayu di tepi', make: () => ({ root: { d: 'X', k: [{ s: 0.14, f: { ...wood } }, { s: 0.72, f: { ...slatV } }, { s: 0.14, f: { ...wood } }] }, frame: frame() }) },
  {
    id: 'KOMBINASI',
    g: 'KOMBINASI',
    label: 'Bilah datar, kayu, bilah rapat',
    make: () => ({ root: { d: 'X', k: [{ s: 0.6, f: { ...slatH } }, { s: 0.17, f: { ...wood, w: 0.05 } }, { s: 0.23, f: { ...slatH, w: 0.04, gap: 0.03 } }] }, frame: frame() }),
  },
  { id: 'PLAT', g: 'MINIMALIS', label: 'Plat solid + bilah atas', make: () => ({ root: { d: 'Z', k: [{ s: 0.3, f: { ...slatH, w: 0.04, gap: 0.03 } }, { s: 0.7, f: { k: 'PLAT', mat: 'BESI', color: IRON } }] }, frame: frame() }) },
  { id: 'LASER_DAUN', g: 'LASER', label: 'Motif daun', make: () => ({ root: { f: laser('DAUN', 0.18) }, frame: gate() }) },
  { id: 'LASER_BINTANG', g: 'LASER', label: 'Motif bintang + bilah', make: () => ({ root: { d: 'X', k: [{ s: 0.3, f: { ...slatV } }, { s: 0.4, f: laser('BINTANG', 0.16) }, { s: 0.3, f: { ...slatV } }] }, frame: gate() }) },
  { id: 'LASER_KAYU', g: 'LASER', label: 'Garis acak + kayu', make: () => ({ root: { d: 'X', k: [{ s: 0.62, f: laser('GARIS', 0.1) }, { s: 0.38, f: { ...wood } }] }, frame: gate() }) },
  { id: 'LASER_HEKSAGON', g: 'LASER', label: 'Plat + sarang lebah', make: () => ({ root: { d: 'Z', k: [{ s: 0.4, f: laser('HEKSAGON', 0.1) }, { s: 0.6, f: { k: 'PLAT', mat: 'BESI', color: IRON } }] }, frame: gate() }) },
];

const DOOR_PRESETS: typeof PANEL_PRESETS = [
  { id: 'KACA_SAMPING', g: 'PINTU', label: 'Papan kayu + kaca samping', make: () => ({ root: { d: 'X', k: [{ s: 0.72, f: board('V') }, { s: 0.28, f: { ...glass } }] }, frame: woodFrame() }) },
  { id: 'KACA_ATAS', g: 'PINTU', label: 'Panel kayu + kaca atas', make: () => ({ root: { d: 'Z', k: [{ s: 0.4, f: { ...glass } }, { s: 0.6, f: { ...solid } }] }, frame: woodFrame() }) },
  { id: 'BILAH', g: 'PINTU', label: 'Bilah kayu mendatar', make: () => ({ root: { f: { k: 'BILAH', mat: 'KAYU', dir: 'H', w: 0.06, gap: 0.015, color: WOOD } }, frame: woodFrame() }) },
  { id: 'BESI_KACA', g: 'PINTU', label: 'Rangka besi + kaca', make: () => ({ root: { d: 'Z', k: [0.25, 0.25, 0.25, 0.25].map((s) => ({ s, f: { ...glass } })) }, frame: frame(0.03, 0.03) }) },
];
/** Tali air untuk contoh: garis bebas atau pola. */
const line = (...p: [number, number][]) => ({ pts: p.map(([x, z]) => ({ x, z })) });
const cut = (innerColor: string, p: Partial<RabGroove>, width = 10): RabGroove => {
  const d = newGroove();
  return { ...d, ...p, profile: { ...d.profile, width, ...p.profile }, layoutAndArray: { ...d.layoutAndArray, ...p.layoutAndArray }, visual: { innerColor } };
};
const flat = (color: string): RabPanelDesign['frame'] => ({ w: 0.06, d: 0.04, mm: 1.6, mat: 'KAYU', color, flush: true });
const plate = (color: string, groove?: RabGroove, mat: PanelMat = 'KAYU'): RabPanelFill => ({ k: 'PLAT', mat, color, ...(groove ? { groove } : {}) });
const bars = (count: number, p: Partial<RabGroove['layoutAndArray']> = {}) => ({ layoutAndArray: { ...newGroove().layoutAndArray, distributionMode: 'EQUAL_DIVISION' as const, count, edgeMargin: 0, ...p } });
/** Kotak bersekat empat di tengah daun. */
const LADDER = [{ ...line([0.15, 0.075], [0.85, 0.075], [0.85, 0.94], [0.15, 0.94]), closed: true }, ...[1, 2, 3].map((i) => line([0.15, 0.075 + (0.865 * i) / 4], [0.85, 0.075 + (0.865 * i) / 4]))];
const RAYS = [line([0.86, 1], [0, 0.16]), line([0, 0.657], [1, 0.895]), line([0, 0.78], [1, 0.284]), line([1, 0.485], [0.18, 0], [0, 0.218])];
const [CHAR, OAK, JATI] = ['#26272b', '#c8935a', '#8f4a26'];
const VILLA: PanelPreset = {
  id: 'VILLA',
  g: 'GROOVE',
  label: 'Dua daun kayu, strip hitam',
  make: () => {
    const w = () => plate(JATI, cut('#4a2413', bars(2), 4));
    return { root: { d: 'X', k: [{ s: 0.34, f: w() }, { s: 0.08, f: plate(CHAR) }, { s: 0.08, f: w() }, { s: 0.08, f: w() }, { s: 0.08, f: plate(CHAR) }, { s: 0.34, f: w() }] }, frame: flat(JATI) };
  },
};
/** Dari foto pintu yang dikirim Fariz 28 Des. */
const PHOTO_PRESETS: PanelPreset[] = [
  { id: 'KOTAK_PUTIH', g: 'GROOVE', label: 'Putih, tali air hitam', kusen: '#1f2937', make: () => ({ root: { f: plate('#f2f2ef', cut('#17181a', { mode: 'BEBAS', lines: LADDER }, 12)) }, frame: flat('#f2f2ef') }) },
  { id: 'KOTAK_HITAM', g: 'GROOVE', label: 'Hitam, tali air putih', kusen: '#1f2937', make: () => ({ root: { f: plate(CHAR, cut('#f2f2ef', { mode: 'BEBAS', lines: LADDER }, 12)) }, frame: flat(CHAR) }) },
  { id: 'STRIP', g: 'GROOVE', label: 'Kayu, strip hitam, 3 garis', make: () => ({ root: { d: 'X', k: [{ s: 0.32, f: plate(CHAR) }, { s: 0.68, f: plate(OAK, cut('#2a2b2f', bars(3), 15)) }] }, frame: flat(OAK) }) },
  { id: 'SILANG', g: 'GROOVE', label: 'Abu-abu, garis silang', make: () => ({ root: { f: plate('#6b6e70', cut('#1c1d20', { mode: 'BEBAS', lines: RAYS }, 6)) }, frame: flat('#6b6e70') }) },
  VILLA,
];
const GATE_GROOVES: PanelPreset[] = [
  { id: 'TALI_DATAR', g: 'GROOVE', label: 'Plat, tali air mendatar', make: () => ({ root: { f: plate(IRON, cut('#151618', { layoutAndArray: { ...newGroove().layoutAndArray, edgeMargin: 0 } }), 'BESI') }, frame: frame() }) },
  { id: 'CHEVRON', g: 'GROOVE', label: 'Plat, bevel chevron', make: () => ({ root: { f: plate(IRON, cut('#1c1d20', { ...bars(7, { orientation: 'DIAGONAL', chevron: true, diagonalAngle: 35 }), profile: { type: 'V_GROOVE', width: 20, depth: 10, bevelAngle: 45, cornerRadius: 0 } }, 20), 'BESI') }, frame: frame() }) },
  VILLA,
];
/** Contoh yang cocok untuk jenis bukaan ini. */
export const presetsOf = (t: Pick<RabOpeningType, 'kind' | 'garage'>) => (t.kind === 'PINTU' && !t.garage ? [...DOOR_PRESETS, ...PHOTO_PRESETS, ...PANEL_PRESETS] : [...PANEL_PRESETS, ...GATE_GROOVES]);

// ---- Teks & hitungan ----

const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const cm = (m: number) => nf.format(Math.round(m * 1000) / 10);
export function fillText(f0?: RabPanelFill): string {
  const f = fillOf(f0);
  if (f.k === 'KOSONG') return 'Kosong';
  if (f.k === 'KACA') return `Kaca${f.frost ? ' buram' : ''}`;
  const m = f.mat === 'WPC' ? 'WPC' : PANEL_MAT[f.mat!].toLowerCase();
  if (f.k === 'PLAT') return `${f.mat === 'KAYU' ? 'Panel solid kayu' : `Plat ${m}`}${f.groove ? (f.groove.profile.type === 'U_GROOVE' ? ' bertali air' : ' berbevel') : ''}`;
  if (f.k === 'PERFORASI') return `Perforasi ${m}`;
  if (f.k === 'LASER') return `Cutting laser ${m} motif ${LASER_LABEL[f.motif!].toLowerCase()}`;
  return `${f.k === 'BILAH' ? 'Bilah' : 'Papan'} ${f.dir === 'V' ? 'tegak' : 'datar'} ${m} ${cm(f.w)} cm`;
}
/** Ringkas untuk kartu & pencocokan spesifikasi. */
export function panelText(p: RabPanelDesign): string {
  const list: string[] = [];
  mapLeaves(p.root, (q) => {
    list.push(fillText(q.f));
    return q;
  });
  const uniq = [...new Set(list)];
  return `${list.length} bagian: ${uniq.join(', ')}`;
}

/** Berat hollow kotak a × b (m), dinding `mm` (mm), per meter (kg). */
export const hollowKg = (a: number, b: number, mm: number, mat: 'BESI' | 'ALUMINIUM') => {
  const t = Math.min(mm / 1000, a / 2, b / 2);
  return 2 * (a + b - 2 * t) * t * DENSITY[mat];
};

export interface PanelQty {
  /** Hollow per ukuran: panjang (m), berat (kg). */
  hollow: { mat: 'BESI' | 'ALUMINIUM'; label: string; m: number; kg: number }[];
  /** Luas (m²) per bahan. */
  wood: Partial<Record<'KAYU' | 'WPC', { m2: number; m: number }>>;
  /** Batang rangka kayu (m) & ukurannya. */
  woodFrame: { m: number; label: string };
  plate: Partial<Record<'BESI' | 'ALUMINIUM' | 'KAYU', number>>;
  perf: Partial<Record<'BESI' | 'ALUMINIUM', number>>;
  /** Plat cutting laser: lembar utuh (m²) per bahan & tebal. */
  laser: { mat: 'BESI' | 'ALUMINIUM'; mm: number; m2: number }[];
  glass: number;
  /** Panjang tali air / bevel, semua muka (m). */
  groove: number;
  /** Luas permukaan besi yang dicat & kayu yang difinishing (m²). */
  paintIron: number;
  finishWood: number;
}

/**
 * Tiap daun seperti yang digambar di 3D: rentangnya di desain, lebar sebenarnya w, dan tingginya H (m).
 * Daun geser menumpang di garis pisah; daun barn dan garasi menutup kusennya.
 */
export function leafSizes(t: RabOpeningType): { u0: number; u1: number; w: number; H: number }[] {
  let [W, H] = [Number(t.width) || 1, Number(t.height) || 1];
  const v = t.door_variant;
  const lap = t.kind === 'PINTU' && v === 'SLIDING' ? SLIDE_LAP * W : 0;
  if (t.kind === 'PINTU' && v === 'BARN') [W, H] = [W + 0.1, H + 0.03];
  else if (isGarage(t) && (v == null || isTrack(v)) && v !== 'TILT' && v !== 'CANOPY') [W, H] = [W + 0.07, H + 0.035];
  return leafSpans(t).map(([u0, u1]) => ({ u0, u1, w: (u1 - u0) * W + lap, H }));
}
/** Potongan satu daun selebar w; x diukur dari tepi kiri daun itu. */
export const leafParts = (p: RabPanelDesign, l: { u0: number; u1: number; w: number; H: number }): PanelPart[] => {
  const W = l.w / (l.u1 - l.u0);
  return panelParts(p, W, l.H, l.u0, l.u1).map((q) => ({ ...mapX(q, (x) => x - W * l.u0), ...(q.cuts ? { cuts: shiftCuts(q.cuts, -W * l.u0) } : {}) }));
};

/** Kebutuhan bahan SATU bukaan. */
export function panelQty(t: RabOpeningType): PanelQty {
  const out: PanelQty = { hollow: [], woodFrame: { m: 0, label: '' }, wood: {}, plate: {}, perf: {}, laser: [], glass: 0, groove: 0, paintIron: 0, finishWood: 0 };
  const hol = new Map<string, PanelQty['hollow'][number]>();
  const bar = (mat: 'BESI' | 'ALUMINIUM', a: number, b: number, mm: number, len: number) => {
    const label = `${nf.format(a * 1000)}×${nf.format(b * 1000)}×${nf.format(mm)} mm`;
    const h = hol.get(mat + label) ?? { mat, label, m: 0, kg: 0 };
    h.m += len;
    h.kg += len * hollowKg(a, b, mm, mat);
    hol.set(mat + label, h);
    if (mat === 'BESI') out.paintIron += 2 * (a + b) * len;
  };
  const fr = t.panel?.frame;
  const leaves = t.panel ? leafSizes(t) : [];
  // Daun rata: rangkanya tetap ada di dalam, dan platnya dua lapis (muka luar & dalam).
  const skin = fr?.flush ? 2 : 1;
  const bones = (l: (typeof leaves)[number]) => (fr?.flush ? leafParts({ ...t.panel!, frame: { ...fr, flush: false } }, l).filter((q) => q.k === 'FRAME') : []);
  for (const l of leaves)
    for (const q of [...bones(l), ...leafParts(t.panel!, l)]) {
      const [w, h] = [q.x1 - q.x0, q.z1 - q.z0];
      const area = q.poly ? areaOf(q.poly) : w * h;
      // Batang yang dipotong miring dibeli sepanjang sisi terpanjangnya; batang rangka miring dihitung di garis tengahnya.
      const [len, face] = q.poly && q.k === 'FRAME' ? [area / (q.face || 1), q.face!] : q.poly ? [q.ax === 'X' ? w : h, q.face!] : q.ax === 'X' ? [w, h] : [h, w];
      if (q.k === 'FRAME' && fr!.mat === 'KAYU') {
        out.woodFrame.m += len;
        out.woodFrame.label = `${cm(fr!.w)} × ${cm(fr!.d)} cm`;
        out.finishWood += 2 * (fr!.w + fr!.d) * len;
      } else if (q.k === 'FRAME') bar(fr!.mat as 'BESI' | 'ALUMINIUM', fr!.w, fr!.d, fr!.mm, len);
      else if ((q.k === 'SLAT' || q.k === 'BOARD') && (q.mat === 'KAYU' || q.mat === 'WPC')) {
        const o = (out.wood[q.mat] ??= { m2: 0, m: 0 });
        o.m2 += q.poly ? len * face : w * h;
        o.m += len;
        if (q.mat === 'KAYU') out.finishWood += 2 * (face + SLAT_D) * len;
      } else if (q.k === 'SLAT') bar(q.mat as 'BESI' | 'ALUMINIUM', Math.round(face * 1000) / 1000, SLAT_D, SLAT_MM, len);
      else if (q.k === 'PLATE') {
        const m = q.mat as 'BESI' | 'ALUMINIUM' | 'KAYU';
        out.plate[m] = (out.plate[m] ?? 0) + area * skin;
        if (q.cuts) out.groove += cutLength(q.cuts, q, q.poly) * (q.cuts[0].both ? 2 : 1);
        if (m === 'KAYU') out.finishWood += 2 * area;
        if (m === 'BESI') out.paintIron += 2 * area;
      } else if (q.k === 'LASER') {
        const mat = q.mat as 'BESI' | 'ALUMINIUM';
        let l = out.laser.find((x) => x.mat === mat && x.mm === q.mm);
        if (!l) out.laser.push((l = { mat, mm: q.mm!, m2: 0 }));
        l.m2 += area;
        if (mat === 'BESI') out.paintIron += 2 * (area - (q.holes ?? []).reduce((v, x) => v + areaOf(x), 0));
      } else if (q.k === 'GLASS') out.glass += area;
    }
  // Perforasi dibeli sebagai lembar utuh: luas bagiannya, bukan luas jaringannya.
  for (const l of leaves) {
    const [W, H] = [l.w / (l.u1 - l.u0), l.H];
    const fw = fr?.flush ? 0 : Math.min(pos(fr?.w, 0.04), W / 6, H / 6);
    const [X0, X1] = [W * l.u0, W * l.u1];
    const shape = outlineOf(fr?.pts, W, H);
    const inner = shape && clipToBox(shape, { x0: X0, x1: X1, z0: -1, z1: H + 1 }).map((r) => (fr?.flush ? r : shapeFrame(r, fw).inner));
    for (const q of paneLayout({ panes: t.panel!.root }, W, H).rects) {
      const f = fillOf(q.p.f);
      if (f.k !== 'PERFORASI') continue;
      const m = f.mat as 'BESI' | 'ALUMINIUM';
      const x0 = q.x0 <= X0 + EPS ? X0 + fw : q.x0 + fw / 2;
      const x1 = q.x1 >= X1 - EPS ? X1 - fw : q.x1 - fw / 2;
      const [z0, z1] = [q.z0 + (q.z0 <= EPS ? fw : fw / 2), q.z1 - (q.z1 >= H - EPS ? fw : fw / 2)];
      const a = inner ? inner.reduce((v, r) => v + clipToBox(r, { x0, x1, z0, z1 }).reduce((s, p) => s + areaOf(p), 0), 0) : Math.max(0, x1 - x0) * Math.max(0, q.z1 - q.z0 - (q.z0 <= EPS ? fw : fw / 2) - (q.z1 >= H - EPS ? fw : fw / 2));
      out.perf[m] = (out.perf[m] ?? 0) + a;
      if (m === 'BESI') out.paintIron += 2 * a;
    }
  }
  out.hollow = [...hol.values()];
  return out;
}

export interface PanelRow {
  name: string;
  unit: string;
  vol: number;
  why: string;
}
const HARDWARE: Partial<Record<string, string>> = {
  SWING: 'Engsel, kunci & grendel',
  PIVOT: 'Engsel, kunci & grendel',
  DOUBLE_SWING: 'Engsel, kunci & grendel',
  BIFOLD: 'Engsel lipat, rel, kunci & grendel',
  SLIDING: 'Roda, rel & kunci geser',
  BARN: 'Roda gantung, rel & kunci geser',
};
/** Kata depan uraian yang dibuat dari desain; dipakai mencocokkan baris lembar lama (lihat panelGone). */
const ROW_NAMES = ['Rangka & bilah hollow besi', 'Rangka & bilah hollow aluminium', 'Rangka kayu', 'Panel solid kayu', 'Bilah & papan kayu', 'Bilah & papan WPC', 'Plat solid besi', 'Plat solid aluminium', 'Plat perforasi besi', 'Plat perforasi aluminium', 'Plat cutting laser besi', 'Plat cutting laser aluminium', 'Kaca tempered 8 mm', 'Tali air & bevel', 'Cat duco besi', 'Finishing kayu', ...new Set(Object.values(HARDWARE) as string[])];

/**
 * Baris RAB daun satu tipe berdesain × n buah (kusen & kunci pintu punya baris sendiri). Uraiannya sengaja tanpa kata 'pintu', 'jendela', 'kolom', 'dak' supaya tidak
 * dikira volume otomatis dinding/struktur.
 */
export function panelRows(t: RabOpeningType, n: number): PanelRow[] {
  const q = panelQty(t);
  const door = t.kind === 'PINTU';
  const tail = `${door ? 'daun' : 'pagar'} tipe ${t.code} (${nf.format(t.width)} × ${nf.format(t.height)} m)`;
  const each = `${n} buah × `;
  const out: PanelRow[] = [];
  const row = (name: string, unit: string, one: number, why: string) => {
    if (one * n > 0.004) out.push({ name: `${name} ${tail}`, unit, vol: one * n, why });
  };
  for (const mat of ['BESI', 'ALUMINIUM'] as const) {
    const list = q.hollow.filter((h) => h.mat === mat);
    const kg = list.reduce((a, h) => a + h.kg, 0);
    row(`Rangka & bilah hollow ${PANEL_MAT[mat].toLowerCase()}`, 'kg', kg, `${each}${nf.format(kg)} kg: ${list.map((h) => `${h.label} ${nf.format(h.m)} m, total ≈ ${Math.ceil((h.m * n * 1.05) / HOLLOW_BAR - 1e-9)} batang @${HOLLOW_BAR} m`).join(' · ')} (cadangan potong 5%)`);
  }
  row('Rangka kayu', "m'", q.woodFrame.m, `${each}${nf.format(q.woodFrame.m)} m batang ${q.woodFrame.label}`);
  row('Panel solid kayu', 'm2', q.plate.KAYU ?? 0, `${each}${nf.format(q.plate.KAYU ?? 0)} m² ${t.panel?.frame.flush ? 'dua muka' : 'tebal ± 18 mm'}`);
  for (const mat of ['KAYU', 'WPC'] as const) {
    const w = q.wood[mat];
    if (w) row(`Bilah & papan ${mat === 'WPC' ? 'WPC' : 'kayu'}`, 'm2', w.m2, `${each}${nf.format(w.m2)} m² muka papan, panjang ${nf.format(w.m)} m`);
  }
  for (const mat of ['BESI', 'ALUMINIUM'] as const) {
    const m = PANEL_MAT[mat].toLowerCase();
    const p = q.plate[mat] ?? 0;
    row(`Plat solid ${m}`, 'm2', p, `${each}${nf.format(p)} m² tebal ${PLATE_MM} mm ≈ ${nf.format(p * n * (PLATE_MM / 1000) * DENSITY[mat])} kg`);
    const f = q.perf[mat] ?? 0;
    row(`Plat perforasi ${m}`, 'm2', f, `${each}${nf.format(f)} m² lembar utuh`);
  }
  for (const mat of ['BESI', 'ALUMINIUM'] as const) {
    const list = q.laser.filter((x) => x.mat === mat);
    const m2 = list.reduce((a, x) => a + x.m2, 0);
    row(`Plat cutting laser ${PANEL_MAT[mat].toLowerCase()}`, 'm2', m2, `${each}${list.map((x) => `${nf.format(x.m2)} m² tebal ${nf.format(x.mm)} mm ≈ ${nf.format(x.m2 * n * (x.mm / 1000) * DENSITY[mat])} kg`).join(' · ')}, lembar utuh sebelum dipotong`);
  }
  row('Kaca tempered 8 mm', 'm2', q.glass, `${each}${nf.format(q.glass)} m²`);
  row('Tali air & bevel', "m'", q.groove, `${each}${nf.format(q.groove)} m alur di semua muka`);
  row('Cat duco besi', 'm2', q.paintIron, `${each}${nf.format(q.paintIron)} m² permukaan rangka, bilah & plat besi`);
  row('Finishing kayu', 'm2', q.finishWood, `${each}${nf.format(q.finishWood)} m² semua muka papan`);
  const hw = !door && t.door_variant && HARDWARE[t.door_variant];
  if (hw) row(hw, 'set', 1, `${n} buah${t.door_variant === 'SLIDING' || t.door_variant === 'BARN' ? `, rel ≈ ${nf.format(2 * t.width)} m per buah` : `, ${leafSpans(t).length} daun per buah`}`);
  return out;
}

const keyOf = (s: string) => s.toLowerCase();
const GATE_REF = new RegExp(`^KUSEN\\|(?:pagar besi|kusen & daun|kusen, daun & rel garasi|kusen|kusen & rel garasi|(?:${ROW_NAMES.map((s) => keyOf(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}) (?:pagar|daun)) (tipe .+)$`);
/**
 * Baris lembar RAB milik pagar atau pintu yang hitungannya berganti cara (per m² ⇄ per bahan) atau bahannya tidak dipakai lagi:
 * volumenya harus 0 supaya bukaan yang sama tidak terhitung dua kali. Tipe yang tidak ada lagi di denah tidak disentuh.
 */
export function panelGone(sheetRefs: (string | null | undefined)[], sections: { rows: { ref?: string }[] }[]): Set<string> {
  const want = new Set(sections.flatMap((s) => s.rows.map((r) => r.ref ?? '')));
  const live = new Set([...want].map((r) => r.match(GATE_REF)?.[1]).filter(Boolean));
  return new Set(sheetRefs.filter((r): r is string => !!r && !want.has(r) && live.has(r.match(GATE_REF)?.[1])));
}
