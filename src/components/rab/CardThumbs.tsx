/** Gambar kecil di kartu Editor DWG: simbol denah pintu/jendela, bentuk tangga, dan penampang komponen struktur. */
import React from 'react';
import { WALL_T, openingPrims, type PlacedOpening, type Prim } from '@/lib/rab/rabPlan';
import { isGarage } from '@/lib/rab/rabGarage';
import { stairPrims } from '@/lib/rab/rabStairs';
import { isPanel } from '@/lib/rab/rabPanel';
import { isCustom } from '@/lib/rab/rabWindowPanes';
import type { RabOpeningType, RabStair } from '@/types/rab';
import { GarageFace, PaneFace } from './PaneFace';
import { PanelFace } from './PanelFace';

const INK = '#27272a';
type P = [number, number];

const arcAt = (p: Extract<Prim, { k: 'A' }>, deg: number): P => [p.cx + p.r * Math.cos((deg * Math.PI) / 180), p.cy + p.r * Math.sin((deg * Math.PI) / 180)];
const arcSweep = (p: Extract<Prim, { k: 'A' }>) => (((p.a1 - p.a0) % 360) + 360) % 360;
const primPts = (p: Prim): P[] => {
  if (p.k === 'L') return [[p.x1, p.y1], [p.x2, p.y2]];
  if (p.k === 'A') return Array.from({ length: 13 }, (_, i) => arcAt(p, p.a0 + (arcSweep(p) * i) / 12));
  return [];
};
const bounds = (pts: P[]) => {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
const nss = { vectorEffect: 'non-scaling-stroke' } as const;
const draw = (prims: Prim[], w = 1.1) =>
  prims.map((p, i) => {
    if (p.k === 'L') return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} strokeWidth={w} {...nss} />;
    if (p.k !== 'A') return null;
    const [a, b] = [arcAt(p, p.a0), arcAt(p, p.a1)];
    return <path key={i} d={`M${a} A${p.r} ${p.r} 0 ${arcSweep(p) > 180 ? 1 : 0} 1 ${b}`} strokeWidth={w * 0.8} {...nss} />;
  });

/** Bingkai kertas kisi. Warnanya tetap terang juga di mode gelap, seperti lembar gambar. */
function Paper({ size, children, warm }: { size: string; children: React.ReactNode; warm?: boolean }) {
  return (
    <span className={`relative grid shrink-0 place-items-center overflow-hidden rounded-control border ${size} ${warm ? 'border-[#f5e3a3] bg-[#fef6d8]' : 'border-[#e4e4e0] bg-[#fafaf7]'}`} aria-hidden>
      {!warm && <span className="absolute inset-0" style={{ backgroundImage: 'linear-gradient(#ecebe6 1px, transparent 1px), linear-gradient(90deg, #ecebe6 1px, transparent 1px)', backgroundSize: '25% 25%' }} />}
      {children}
    </span>
  );
}

/** Pintu, jendela, pagar & roster: simbol denahnya. Jendela kustom, pintu garasi & daun berdesain: tampak depannya, karena bedanya ada di sana. */
export function OpeningThumb({ t }: { t: RabOpeningType }) {
  if (!isPanel(t) && (isCustom(t) || isGarage(t)))
    return (
      <Paper size="h-14 w-14">
        <span className="relative grid h-full w-full place-items-center p-1" data-testid="opening-thumb">
          {isGarage(t) ? <GarageFace t={t} className="max-h-full max-w-full" /> : <PaneFace t={t} className="max-h-full max-w-full" />}
        </span>
      </Paper>
    );
  if (isPanel(t))
    return (
      <Paper size="h-14 w-14">
        <span className="relative grid h-full w-full place-items-center p-1" data-testid="opening-thumb">
          <PanelFace t={t} className="absolute inset-1 h-[calc(100%-8px)] w-[calc(100%-8px)]" />
        </span>
      </Paper>
    );
  return <PlanThumb t={t} />;
}

/** Potongan dinding + simbol denah, sama seperti di kanvas. */
function PlanThumb({ t }: { t: RabOpeningType }) {
  const { prims, wall, box, up } = React.useMemo(() => {
    const w = Math.max(0.3, Number(t.width) || 1);
    const stub = w * 0.3;
    const op: PlacedOpening = { room_id: '', opening_idx: 0, unit_idx: 0, type: t, side: 0, o: 'H', c: 0, wall_a: 0, wall_b: w, a: 0, b: w, hand: t.swing_hand ?? 'LEFT', dir: t.swing_dir ?? 'IN', is_auto: true, through: null };
    const h = Math.max(WALL_T, w * 0.16) / 2;
    const all = openingPrims(op, h).filter((p) => p.k !== 'T');
    const b = bounds([...all.flatMap(primPts), [-stub, -h], [w + stub, h]]);
    // Daun digambar membuka ke atas supaya semua kartu seragam.
    const flip = b.y1 > -b.y0 + 1e-6;
    const [y0, y1] = flip ? [-b.y1, -b.y0] : [b.y0, b.y1];
    const s = Math.max(b.x1 - b.x0, y1 - y0) * 1.08;
    return { prims: all, wall: { stub, w, h }, up: flip, box: `${(b.x0 + b.x1 - s) / 2} ${(y0 + y1 - s) / 2} ${s} ${s}` };
  }, [t]);
  return (
    <Paper size="h-14 w-14">
      <svg viewBox={box} className="relative h-full w-full" fill="none" stroke={INK} strokeLinecap="round" data-testid="opening-thumb">
        {[-wall.stub, wall.w].map((x) => (
          <g key={x}>
            <rect x={x} y={-wall.h} width={wall.stub} height={wall.h * 2} fill="#dcdad3" strokeWidth={1} {...nss} />
          </g>
        ))}
        <g transform={up ? 'scale(1 -1)' : undefined}>{draw(prims)}</g>
      </svg>
    </Paper>
  );
}

/** Bentuk tangga dari atas. Hanya gambar. */
export function StairThumb({ st }: { st: RabStair }) {
  const { prims, box } = React.useMemo(() => {
    const all = stairPrims({ ...st, sloof: undefined }, 0.15, false);
    const b = bounds(all.flatMap(primPts).concat([[Number(st.x) || 0, Number(st.y) || 0]]));
    const s = Math.max(b.x1 - b.x0, b.y1 - b.y0, 0.5) * 1.16;
    return { prims: all, box: `${(b.x0 + b.x1 - s) / 2} ${(b.y0 + b.y1 - s) / 2} ${s} ${s}` };
  }, [st]);
  return (
    <Paper size="h-20 w-20">
      <svg viewBox={box} className="relative h-full w-full" fill="none" stroke={INK} strokeLinecap="round" data-testid="stair-thumb">
        {draw(prims, 0.9)}
      </svg>
    </Paper>
  );
}

const DIM = '#eab308';
const CON = '#e7e4db';
/** Penampang beton bertulang: selimut, begel, tulangan pokok. */
const Section = ({ x, y, w, h, mid, dim }: { x: number; y: number; w: number; h: number; mid?: boolean; dim?: boolean }) => (
  <>
    <rect x={x} y={y} width={w} height={h} fill={CON} />
    <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={1.5} fill="none" />
    {[x + 5, x + w - 5].flatMap((cx) => (mid ? [y + 5, y + h / 2, y + h - 5] : [y + 5, y + h - 5]).map((cy) => <circle key={`${cx},${cy}`} cx={cx} cy={cy} r={1.2} fill={INK} stroke="none" />))}
    {dim && <path stroke={DIM} strokeWidth={1.1} d={`M${x - 6} ${y}v${h}M${x - 8.5} ${y}h5M${x - 8.5} ${y + h}h5M${x} ${y + h + 6}h${w}M${x} ${y + h + 3.500}v5M${x + w} ${y + h + 3.500}v5`} />}
  </>
);
const hatch = (x: number, y: number, w: number, h: number, id: string) => (
  <>
    <clipPath id={id}>
      <rect x={x} y={y} width={w} height={h} />
    </clipPath>
    <path clipPath={`url(#${id})`} stroke="#a8a59b" strokeWidth={0.7} d={Array.from({ length: Math.ceil((w + h) / 4) }, (_, i) => `M${x + i * 4} ${y}l${-h} ${h}`).join('')} />
  </>
);

const ART: Record<string, (id: string) => React.ReactNode> = {
  cakar: () => (
    <>
      <path fill="#d8d4c8" d="M6 34v7l22 11v-7z" />
      <path fill="#c5c0b2" d="M50 34v7L28 52v-7z" />
      <path fill={CON} d="M6 34l22-11 22 11-22 11z" />
      <path fill="#d8d4c8" d="M20 14v20l8 4V18z" />
      <path fill="#c5c0b2" d="M36 14v20l-8 4V18z" />
      <path fill={CON} d="M20 14l8-4 8 4-8 4z" />
    </>
  ),
  sloof: (id) => (
    <>
      {hatch(5, 24, 46, 24, id)}
      <path fill={CON} d="M5 17h46v7H5z" />
      <Section x={18} y={17} w={20} h={26} />
    </>
  ),
  kolom_induk: () => <Section x={18} y={11} w={20} h={34} mid />,
  kolom_tanam: (id) => (
    <>
      {hatch(6, 27, 44, 21, id)}
      <path d="M6 27h44" />
      <path fill={CON} d="M23 8h10v34H23z" />
    </>
  ),
  kolom_praktis: () => (
    <>
      <Section x={14} y={14} w={28} h={28} />
      <path d="M35 21l-5 5M32 18l-5 5" />
    </>
  ),
  balok_induk: () => <Section x={21} y={9} w={20} h={32} mid dim />,
  ring_balok: () => <Section x={22} y={11} w={18} h={29} dim />,
  balok_anak: () => <Section x={22} y={13} w={17} h={25} dim />,
  balok_gantung: () => <Section x={22} y={15} w={17} h={21} dim />,
  dak: () => (
    <>
      <path fill={CON} d="M7 33l16-12h27L36 33z" />
      <path fill="#d8d4c8" d="M7 33h29v5H7z" />
      <path fill="#c5c0b2" d="M36 33l14-12v5L36 38z" />
      <path stroke={DIM} strokeWidth={1.1} d="M7 44h29M7 41.500v5M36 41.500v5" />
    </>
  ),
  dinding: () => (
    <>
      <path fill={CON} d="M12 20l26-11 6 3-26 11z" />
      <path fill="#c5c0b2" d="M12 20l6 3v25l-6-3z" />
      <path fill="#d8d4c8" d="M18 23l26-11v25L18 48z" />
      <path strokeWidth={0.9} d="M18 29.300l26-11M18 35.500l26-11M18 41.800l26-11M27 19.200v6.200M36 15.400v6.200M23 27.200v6.200M32 23.400v6.200M40 20v6.200M27 31.700v6.200M36 27.900v6.200M23 39.700v6.200M32 35.900v6.200M40 32.500v6.200" />
    </>
  ),
};

export function StructThumb({ id }: { id: string }) {
  const uid = React.useId();
  const art = ART[id];
  if (!art) return null;
  return (
    <Paper size="h-14 w-14" warm={id === 'cakar' || id === 'sloof'}>
      <svg viewBox="0 0 56 56" className="relative h-full w-full" fill="none" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" strokeLinecap="round" data-testid="struct-thumb">
        {art(uid)}
      </svg>
    </Paper>
  );
}
