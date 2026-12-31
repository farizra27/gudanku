'use client';
/**
 * Praktek di Pustaka: panggung kecil yang bisa dicoba dengan mouse, sentuhan, dan keyboard. Tiap fitur = satu `Prak`:
 * keadaan awal (`s`), gambar (`v`), kontrol di bawah gambar (`c`), dan langkah (`t`). Tidak pernah menyentuh denah pengguna.
 */
import React, { createContext, useContext } from 'react';

export type V = number | string | boolean;
// Keadaan bebas: tiap praktek menentukan kuncinya sendiri.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type S = Record<string, any>;
export interface Mods { Shift: boolean; Ctrl: boolean; X: boolean }
export type Mod = keyof Mods;

/** Kontrol di bawah gambar, meniru isian di panel aslinya. */
export type Ctl =
  | { t: 'pick'; k: string; label: string; opts: [V, string][] }
  | { t: 'tog'; k: string; label: string }
  | { t: 'num'; k: string; label: string; min: number; max: number; step: number; unit?: string }
  | { t: 'text'; k: string; label: string; hint?: string }
  | { t: 'btn'; k: string; label: string; do: (s: S) => S };

/** Gerakan yang diminta. `on` = sasaran di gambar, atau kunci kontrol. */
export interface Step {
  say: string;
  m?: 'klik' | 'klik2' | 'seret' | 'gulir' | 'kanan' | 'ketik' | 'pilih';
  mod?: Mod[];
  key?: string;
  on?: string;
  /** Arah seretan (satuan gambar), nilai yang diketik/dipilih, atau arah gulir. */
  by?: [number, number];
  val?: V;
  n?: number;
  ok: (s: S) => boolean;
}
export interface Prak {
  s: S;
  v: (s: S) => React.ReactNode;
  c?: Ctl[];
  t: Step[];
  /** Hasil yang ikut berubah, ditulis di bawah gambar. */
  r?: (s: S) => string;
  keys?: Record<string, (s: S) => S>;
  wheel?: (s: S, up: boolean, ctrl: boolean) => S;
  /** Gambar penjelas: semua pilihan dari kontrol ini, atau daftar [keterangan, keadaan]. */
  fig?: string | [string, S][];
  /** Sasaran gambar diabaikan di gambar penjelas. */
}

// ── Pembuat langkah ───────────────────────────────────────────────────────
export const klik = (on: string, say: string, ok: Step['ok'], ...mod: Mod[]): Step => ({ m: 'klik', on, say, ok, mod });
export const klik2 = (on: string, say: string, ok: Step['ok']): Step => ({ m: 'klik2', on, say, ok });
export const seret = (on: string, by: [number, number], say: string, ok: Step['ok'], ...mod: Mod[]): Step => ({ m: 'seret', on, by, say, ok, mod });
export const tekan = (key: string, say: string, ok: Step['ok'], n = 1): Step => ({ key, say, ok, n });
export const gulir = (up: boolean, say: string, ok: Step['ok'], ...mod: Mod[]): Step => ({ m: 'gulir', by: [0, up ? -1 : 1], say, ok, mod, n: 4 });
export const pilih = (k: string, val: V, say: string): Step => ({ m: 'pilih', on: k, val, say, ok: (s) => s[k] === val });
export const nyala = (k: string, say: string, val = true): Step => ({ m: 'klik', on: k, say, ok: (s) => s[k] === val });
export const isi = (k: string, val: number | string, say: string): Step => ({ m: 'ketik', on: k, val, say, ok: (s) => s[k] === val });
export const tombol = (k: string, say: string, ok: Step['ok']): Step => ({ m: 'klik', on: k, say, ok });

// ── Pembuat kontrol ───────────────────────────────────────────────────────
export const pick = (k: string, label: string, opts: ([V, string] | string)[]): Ctl => ({ t: 'pick', k, label, opts: opts.map((o) => (typeof o === 'string' ? [o, o] : o)) });
export const tog = (k: string, label: string): Ctl => ({ t: 'tog', k, label });
export const num = (k: string, label: string, min: number, max: number, step: number, unit?: string): Ctl => ({ t: 'num', k, label, min, max, step, unit });
export const text = (k: string, label: string, hint?: string): Ctl => ({ t: 'text', k, label, hint });
export const btn = (k: string, label: string, fn: (s: S) => S): Ctl => ({ t: 'btn', k, label, do: fn });

// ── Panggung ──────────────────────────────────────────────────────────────
export const [VW, VH] = [320, 196];
interface Stage {
  s: S;
  live: boolean;
  target?: string;
  /** Tangkap penunjuk: `at` dipanggil dengan letak penunjuk di satuan gambar. */
  hit: (e: React.PointerEvent, id: string, o: { do?: (s: S, m: Mods) => S; at?: (x: number, y: number, s: S, m: Mods) => S; dbl?: (s: S) => S; x?: number; y?: number }) => void;
}
export const StageCtx = createContext<Stage>({ s: {}, live: false, hit: () => undefined });

/** Bagian gambar yang bisa diklik. */
export function Hot({ id, do: act, dbl, children }: { id: string; do?: (s: S, m: Mods) => S; dbl?: (s: S) => S; children: React.ReactNode }) {
  const c = useContext(StageCtx);
  if (!c.live) return <>{children}</>;
  return (
    <g data-prak={id} style={{ cursor: 'pointer' }} className={c.target === id ? 'prak-target' : undefined} onPointerDown={(e) => c.hit(e, id, { do: act, dbl })}>
      {children}
    </g>
  );
}
/** Pegangan atau benda yang bisa diseret. x, y = letaknya sekarang. */
export function Grab({ id, x, y, at, do: act, children }: { id: string; x: number; y: number; at: (x: number, y: number, s: S, m: Mods) => S; do?: (s: S, m: Mods) => S; children?: React.ReactNode }) {
  const c = useContext(StageCtx);
  const body = children ?? <circle cx={x} cy={y} r={5} fill="#fff" stroke="#141414" strokeWidth={1.8} />;
  if (!c.live) return children ? <>{children}</> : null;
  return (
    <g data-prak={id} style={{ cursor: 'grab' }} className={c.target === id ? 'prak-target' : undefined} onPointerDown={(e) => c.hit(e, id, { at, do: act, x, y })}>
      {!children && <circle cx={x} cy={y} r={13} fill="transparent" />}
      {body}
    </g>
  );
}

export const snap = (v: number, g: number) => Math.round(v / g) * g;
export const lim = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const N = (v: V) => Number(v) || 0;
export const id2 = (v: number, d = 2) => v.toFixed(d).replace('.', ',');

// ── Bahan gambar ──────────────────────────────────────────────────────────
export const INK = '#27272a';
export const SOFT = '#a1a1aa';
export const YEL = '#FAD000';
export const FILL = '#fbf6e0';
export const CON = '#c9ccd1';
export const BLUE = '#2563eb';
export const RED = '#dc2626';
export const GREEN = '#16a34a';
export const BROWN = '#92400e';

export const T = ({ x, y, s, size = 8, c = INK, a = 'middle', b }: { x: number; y: number; s: React.ReactNode; size?: number; c?: string; a?: 'start' | 'middle' | 'end'; b?: boolean }) => (
  <text x={x} y={y} fontSize={size} fill={c} textAnchor={a} fontWeight={b ? 700 : 500} style={{ pointerEvents: 'none', userSelect: 'none' }}>{s}</text>
);
export const L = ({ d, c = INK, w = 1, dash }: { d: string; c?: string; w?: number; dash?: string }) => <path d={d} stroke={c} strokeWidth={w} fill="none" strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" />;
export const R = ({ x, y, w, h, f = '#fff', c = INK, sw = 1, rx = 0, dash, o }: { x: number; y: number; w: number; h: number; f?: string; c?: string; sw?: number; rx?: number; dash?: string; o?: number }) => <rect x={x} y={y} width={Math.max(0, w)} height={Math.max(0, h)} fill={f} stroke={c} strokeWidth={sw} rx={rx} strokeDasharray={dash} fillOpacity={o} />;
/** Garis ukur mendatar atau tegak dengan angkanya. */
export const Dim = ({ x1, y1, x2, y2, s, off = 0 }: { x1: number; y1: number; x2: number; y2: number; s: string; off?: number }) => {
  const v = Math.abs(x2 - x1) < Math.abs(y2 - y1);
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const t = 3;
  return (
    <g>
      <L d={`M${x1} ${y1}L${x2} ${y2}`} c="#52525b" w={0.8} />
      {[[x1, y1], [x2, y2]].map(([x, y], i) => <L key={i} d={v ? `M${x - t} ${y}H${x + t}` : `M${x} ${y - t}V${y + t}`} c="#52525b" w={0.8} />)}
      {v ? <T x={mx + 5 + off} y={my + 3} s={s} a="start" size={7.5} /> : <T x={mx} y={my - 4 + off} s={s} size={7.5} />}
    </g>
  );
};
/** Dinding denah: dua garis. */
export const W = ({ pts, w = 6, c = INK, open }: { pts: [number, number][]; w?: number; c?: string; open?: boolean }) => {
  const d = `M${pts.map((p) => p.join(' ')).join('L')}${open ? '' : 'Z'}`;
  return <g><path d={d} fill="none" stroke={c} strokeWidth={w} strokeLinejoin="miter" /><path d={d} fill="none" stroke="#fff" strokeWidth={Math.max(0, w - 2)} strokeLinejoin="miter" /></g>;
};
/** Ruangan persegi di denah. */
export const Room = ({ x, y, w, h, n, on, f = FILL, wall = 6 }: { x: number; y: number; w: number; h: number; n?: string; on?: boolean; f?: string; wall?: number }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} fill={on ? '#fff1b0' : f} />
    <W pts={[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]} w={wall} />
    {on && <rect x={x - 5} y={y - 5} width={w + 10} height={h + 10} fill="none" stroke={BLUE} strokeWidth={1.6} />}
    {n && <T x={x + w / 2} y={y + h / 2 + 3} s={n} b />}
  </g>
);
/** Pintu di dinding mendatar (y tetap); `dir` 1 = membuka ke bawah. */
export const DoorP = ({ x, y, w, dir = 1, flip }: { x: number; y: number; w: number; dir?: number; flip?: boolean }) => {
  const [h, e] = flip ? [x + w, x] : [x, x + w];
  return <g><rect x={x} y={y - 4} width={w} height={8} fill="#fff" /><L d={`M${h} ${y}V${y + dir * w}A${w} ${w} 0 0 ${(flip ? dir > 0 : dir < 0) ? 1 : 0} ${e} ${y}`} c={GREEN} w={1.2} /></g>;
};
export const WinP = ({ x, y, w }: { x: number; y: number; w: number }) => <g><rect x={x} y={y - 4} width={w} height={8} fill="#fff" stroke={BLUE} strokeWidth={1} /><L d={`M${x} ${y}H${x + w}`} c={BLUE} /></g>;
export const Tree = ({ x, y, h = 40 }: { x: number; y: number; h?: number }) => <g><rect x={x - 1.5} y={y - h * 0.45} width={3} height={h * 0.45} fill="#7c5a3a" /><circle cx={x} cy={y - h * 0.65} r={h * 0.32} fill="#4d8b4a" /></g>;
export const Man = ({ x, y, h = 42 }: { x: number; y: number; h?: number }) => <g fill="#71717a"><circle cx={x} cy={y - h * 0.9} r={h * 0.09} /><path d={`M${x - h * 0.1} ${y - h * 0.78}h${h * 0.2}l${h * 0.02} ${h * 0.38}h-${h * 0.05}l-${h * 0.01} ${h * 0.4}h-${h * 0.12}l-${h * 0.01} -${h * 0.4}h-${h * 0.05}z`} /></g>;

/** Isometri: x ke kanan bawah, y ke kiri bawah, z ke atas. */
export interface IsoO { ox: number; oy: number; k: number }
export const iso = (o: IsoO, x: number, y: number, z: number): [number, number] => [o.ox + (x - y) * 0.866 * o.k, o.oy + ((x + y) * 0.5 - z) * o.k];
const mix = (hex: string, m: number) => { const n = parseInt(hex.slice(1), 16); const f = (v: number) => Math.round(m > 0 ? v + (255 - v) * m : v * (1 + m)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
/** Kotak isometri; gambar dari belakang (x+y kecil) ke depan. */
export const Box = ({ o, x, y, z = 0, w, d, h, c = '#e4e4e7', a = 1 }: { o: IsoO; x: number; y: number; z?: number; w: number; d: number; h: number; c?: string; a?: number }) => {
  const P = (...p: [number, number, number][]) => p.map((q) => iso(o, ...q).map((v) => v.toFixed(1)).join(',')).join(' ');
  const l = { stroke: mix(c, -0.45), strokeWidth: 0.7, strokeLinejoin: 'round' as const, fillOpacity: a };
  return (
    <g>
      <polygon points={P([x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h])} fill={mix(c, 0.45)} {...l} />
      <polygon points={P([x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h])} fill={mix(c, 0.15)} {...l} />
      <polygon points={P([x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h])} fill={mix(c, -0.12)} {...l} />
    </g>
  );
};
export const Poly3 = ({ o, p, c, a = 1, line }: { o: IsoO; p: [number, number, number][]; c: string; a?: number; line?: string }) => <polygon points={p.map((q) => iso(o, ...q).map((v) => v.toFixed(1)).join(',')).join(' ')} fill={c} fillOpacity={a} stroke={line ?? mix(c.startsWith('#') ? c : '#888888', -0.45)} strokeWidth={0.7} strokeLinejoin="round" />;
export const Grid = () => (
  <g stroke="#eef0f3" strokeWidth={0.6}>
    {Array.from({ length: 15 }, (_, i) => <path key={`x${i}`} d={`M${(i + 1) * 20} 0V${VH}`} />)}
    {Array.from({ length: 9 }, (_, i) => <path key={`y${i}`} d={`M0 ${(i + 1) * 20}H${VW}`} />)}
  </g>
);
/** Tombol di dalam gambar, meniru tombol di layar. */
export const Btn = ({ id, x, y, w, t, on, do: act }: { id: string; x: number; y: number; w: number; t: string; on?: boolean; do: (s: S, m: Mods) => S }) => (
  <Hot id={id} do={act}>
    <rect x={x} y={y} width={w} height={19} rx={5} fill={on ? '#141414' : '#fff'} stroke={on ? '#141414' : '#a1a1aa'} strokeWidth={1} />
    <T x={x + w / 2} y={y + 12.7} s={t} c={on ? '#fff' : INK} size={8.5} b />
  </Hot>
);
export const jsonPts = (v: V): [number, number][] => JSON.parse(String(v));
export const area = (p: [number, number][]) => Math.abs(p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
/** Tambah atau lepas huruf penanda di pilihan banyak. */
export const flip = (v: V, k: string) => (String(v).includes(k) ? String(v).replace(k, '') : String(v) + k);
export const has = (v: V, k: string) => String(v).includes(k);
