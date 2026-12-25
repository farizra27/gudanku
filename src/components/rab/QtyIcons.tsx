/** Ilustrasi kecil kartu Kuantitas & Volume dan Struktur. */
import React from 'react';

type Box = [x: number, y: number, z: number, w: number, d: number, h: number];
const iso = (x: number, y: number, z: number): [number, number] => [(x - y) * 0.866, (x + y) * 0.5 - z];
const pts = (...p: [number, number, number][]) => p.map((q) => iso(...q).map((v) => v.toFixed(1)).join(',')).join(' ');

/** Balok-balok isometrik; urutan = dari belakang ke depan. */
function Iso({ boxes, lines = [], view }: { boxes: Box[]; lines?: [number, number, number, number][]; view: string }) {
  return (
    <svg viewBox={view} className="h-14 w-14 shrink-0" aria-hidden stroke="#27272a" strokeWidth={0.9} strokeLinejoin="round">
      {boxes.map(([x, y, z, w, d, h], i) => (
        <g key={i}>
          <polygon points={pts([x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h])} fill="#f4f4f5" />
          <polygon points={pts([x + w, y, z + h], [x + w, y + d, z + h], [x + w, y + d, z], [x + w, y, z])} fill="#a1a1aa" />
          <polygon points={pts([x, y + d, z + h], [x + w, y + d, z + h], [x + w, y + d, z], [x, y + d, z])} fill="#d4d4d8" />
        </g>
      ))}
      {lines.map(([x, y, a, b], i) => {
        const [p, q] = [iso(x, y, a), iso(x, y, b)];
        return <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke="#b45309" strokeWidth={1.4} />;
      })}
    </svg>
  );
}
export const FootIcon = () => <Iso view="-30 -24 60 60" boxes={[[0, 0, 0, 32, 32, 7], [10, 10, 7, 12, 12, 6]]} lines={[[13, 13, 13, 30], [19, 13, 13, 30], [13, 19, 13, 30], [19, 19, 13, 30]]} />;
export const ColIcon = () => <Iso view="-30 -32 60 60" boxes={[[4, 4, 0, 24, 24, 6], [11, 11, 6, 10, 10, 36]]} />;
export const PracIcon = () => <Iso view="-30 -32 60 60" boxes={[[0, 12, 0, 13, 6, 26], [13, 12, 0, 6, 6, 38], [19, 12, 0, 13, 6, 26]]} />;
export const SloofIcon = () => <Iso view="-18 -18 60 60" boxes={[[0, 0, 0, 9, 9, 6], [0, 2, 6, 36, 7, 10], [28, 0, 0, 9, 11, 5]]} />;
export const BeamIcon = () => <Iso view="-30 -36 60 60" boxes={[[0, 2, 0, 6, 6, 24], [28, 2, 0, 6, 6, 24], [-2, 1, 24, 38, 8, 9]]} />;
export const SlabIcon = () => <Iso view="-34 -14 68 60" boxes={[[0, 0, 0, 36, 36, 6]]} />;

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const box = 'h-12 w-12 shrink-0 text-slate-700';
export const FloorIcon = () => (
  <svg viewBox="0 0 48 48" className={box} aria-hidden {...line}>
    <path strokeWidth={2.4} d="M8 8h32v32H28M20 40H8V8M24 8v12M24 27v-1M8 26h9M31 26h9" />
    <path strokeWidth={1} d="M24 20a7 7 0 0 1 -7 6M20 40a8 8 0 0 1 8 -8v8M3 8v32M8 3h32" opacity={0.6} />
  </svg>
);
export const CeilIcon = () => (
  <svg viewBox="0 0 48 48" className={box} aria-hidden {...line}>
    <path d="M4 10h40L33 22H15zM15 22v14h18V22M15 36l-9 8M33 36l9 8" />
    <path strokeWidth={1} d="M9.500 16h29M17 10l4 12M31 10l-4 12M6 6l3-3M14 6l3-3M22 6l3-3M30 6l3-3M38 6l3-3" opacity={0.6} />
  </svg>
);
export const WallIcon = () => (
  <svg viewBox="0 0 72 64" className="h-16 w-[4.5rem] shrink-0" aria-hidden strokeLinejoin="round">
    <path d="M8 18 56 6v40L8 60z" fill="#c2703d" stroke="#27272a" />
    <path d="M8 26l22-5.500M8 34l20-5M8 42l18-4.500M8 50l16-4M15 16.300v8M23 14.300v8M12 25v8M20 23v8M16 32v8M12 41v8M20 39v8M15 48v9" stroke="#f1d5c3" strokeWidth={1.2} fill="none" />
    <path d="M30 12.500C24 24 34 32 26 42c-3 4-3 9-4 13.900L56 46V6z" fill="#d4d4d8" stroke="#27272a" />
    <path d="M42 9.500C36 22 46 28 38 38c-3 4-3 8-4 14.400L56 46V6z" fill="#fde68a" stroke="#27272a" />
    <path d="M56 6l7 3v39l-7-2z" fill="#a1a1aa" stroke="#27272a" />
  </svg>
);
export const PerimeterIcon = () => (
  <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-slate-700" aria-hidden {...line}>
    <path d="M4 14V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M20 10v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3M17.500 8 20 10.500 22.500 8M1.500 16 4 13.500 6.500 16" />
  </svg>
);
export const DoorIcon = () => (
  <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-slate-700" aria-hidden {...line}>
    <path d="M6 21V3h12v18M6 3l8 3v18l-8-3M2 21h4M18 21h4M11.500 14v1" />
  </svg>
);
export const WindowIcon = () => (
  <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-slate-700" aria-hidden {...line}>
    <path d="M4 3h16v15H4zM12 3v15M4 10.500h16M2 18h20v3H2z" />
  </svg>
);
