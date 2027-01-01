'use client';

/**
 * Kartu lampu & alat listrik di tab Finishing: diseret ke ruangan mana pun di denah 2D atau 3D, atau diklik lalu dipasang
 * berkali-kali dengan mengklik ruangannya satu per satu.
 */
import React from 'react';
import { Check } from 'lucide-react';
import { assetId, assetName, onWall, type ElecAsset, type ElecSpot } from '@/lib/rab/rabElecDrop';
import { renderPrim } from './planPrim';
import { PaletteItem, type PlanPoint, type ToPlan } from './PaletteDrag';

export interface ElecDrag {
  /** Titik layar menjadi titik denah menurut jenis bendanya. */
  at: (a: ElecAsset) => ToPlan;
  disabled?: boolean;
  /** Yang sedang dipasang berkali-kali. */
  pick: ElecAsset | null;
  onPick: (a: ElecAsset | null) => void;
  /** null = di luar kanvas, atau seretannya selesai. */
  onAim: (a: ElecAsset, p: PlanPoint | null) => void;
  onDrop: (a: ElecAsset, p: PlanPoint) => void;
}

const INK = '#334155';
const GLOW = '#fbbf24';
const CEIL = <path d="M4 7H52" stroke="#94a3b8" strokeWidth={2.5} strokeLinecap="round" />;
const beam = (x: number, y: number, a: number, b: number) => <path d={`M${x - a} ${y}H${x + a}L${x + b} 38H${x - b}Z`} fill={GLOW} fillOpacity={0.28} />;
const PLATE = <rect x={17} y={8} width={22} height={24} rx={3} fill="#fff" stroke={INK} strokeWidth={1.6} />;
const ART: Record<string, React.ReactNode> = {
  DOWNLIGHT_TANAM: <>{CEIL}{beam(28, 9, 6, 15)}<rect x={20} y={2.5} width={16} height={6.5} rx={1.5} fill={INK} /><path d="M22 9H34" stroke={GLOW} strokeWidth={2.4} /></>,
  DOWNLIGHT_TEMPEL: <>{CEIL}{beam(28, 16, 8, 17)}<rect x={18} y={8} width={20} height={8} rx={1.5} fill={INK} /><path d="M20 16H36" stroke={GLOW} strokeWidth={2.4} /></>,
  PENDANT: <>{CEIL}{beam(28, 27, 9, 14)}<path d="M28 7V18" stroke={INK} strokeWidth={1.4} /><path d="M17 27Q18 18 28 18T39 27Z" fill={INK} /><circle cx={28} cy={28} r={2.6} fill={GLOW} /></>,
  CHANDELIER: <>{CEIL}<path d="M28 7V29M12 21Q14 30 28 29Q42 30 44 21M20 20Q21 27 28 27Q35 27 36 20" fill="none" stroke={INK} strokeWidth={1.6} />{[12, 20, 36, 44].map((x) => <circle key={x} cx={x} cy={17.5} r={3} fill={GLOW} stroke="#b45309" strokeWidth={0.8} />)}</>,
  SOROT: <>{CEIL}<path d="M32 21L46 38H22Z" fill={GLOW} fillOpacity={0.28} /><path d="M24 7V13" stroke={INK} strokeWidth={2} /><rect x={19} y={12} width={17} height={9} rx={2} fill={INK} transform="rotate(38 27 16)" /></>,
  TL_LED: <>{CEIL}{beam(28, 12, 21, 24)}<rect x={6} y={8} width={44} height={4} rx={2} fill={GLOW} stroke={INK} strokeWidth={1.2} /></>,
  TL_FLUO: <>{CEIL}{beam(28, 18, 20, 24)}<rect x={6} y={8} width={44} height={5} fill={INK} /><rect x={9} y={13.5} width={38} height={4} rx={2} fill="#fef9c3" stroke={INK} strokeWidth={1} /></>,
  LED_PUTIH: <><path d="M4 7H52V38" fill="none" stroke="#94a3b8" strokeWidth={2.5} /><path d="M6 12H47V36" fill="none" stroke={GLOW} strokeOpacity={0.35} strokeWidth={7} /><path d="M6 12H47V36" fill="none" stroke="#f59e0b" strokeWidth={2} /></>,
  LED_RGB: <><path d="M4 7H52V38" fill="none" stroke="#94a3b8" strokeWidth={2.5} /><path d="M6 12H22" stroke="#ef4444" strokeWidth={4} /><path d="M22 12H38" stroke="#22c55e" strokeWidth={4} /><path d="M38 12H47V36" fill="none" stroke="#6366f1" strokeWidth={4} /></>,
  PANEL: <><rect x={8} y={6} width={40} height={28} rx={3} fill="#fff" stroke={INK} strokeWidth={1.6} />{[13, 21, 29, 37].map((x) => <g key={x}><rect x={x} y={13} width={6} height={14} rx={1} fill="#e2e8f0" stroke={INK} strokeWidth={1} /><rect x={x + 1.5} y={15} width={3} height={5} fill={INK} /></g>)}</>,
  METER: <><rect x={16} y={3} width={24} height={34} rx={3} fill="#fff" stroke={INK} strokeWidth={1.6} /><rect x={20} y={8} width={16} height={8} rx={1} fill="#dcfce7" stroke={INK} strokeWidth={1} /><text x={28} y={14.4} fontSize={5.4} fontWeight={700} textAnchor="middle" fill={INK}>kWh</text><rect x={25} y={22} width={6} height={9} rx={1} fill={INK} /></>,
  SAKLAR: <>{PLATE}<rect x={22} y={13} width={12} height={14} rx={1.5} fill="#e2e8f0" stroke={INK} strokeWidth={1.1} /><path d="M22 20H34" stroke={INK} strokeWidth={1.1} /></>,
  STOPKONTAK: <>{PLATE}<circle cx={28} cy={20} r={7.5} fill="#e2e8f0" stroke={INK} strokeWidth={1.1} /><circle cx={25} cy={20} r={1.4} fill={INK} /><circle cx={31} cy={20} r={1.4} fill={INK} /></>,
  STOPKONTAK_AC: <>{PLATE}<circle cx={28} cy={17} r={6} fill="#e2e8f0" stroke={INK} strokeWidth={1.1} /><circle cx={25.6} cy={17} r={1.2} fill={INK} /><circle cx={30.4} cy={17} r={1.2} fill={INK} /><text x={28} y={30.4} fontSize={6} fontWeight={800} textAnchor="middle" fill="#0369a1">AC</text></>,
};
function AssetArt({ a }: { a: ElecAsset }) {
  return (
    <svg viewBox="0 0 56 40" className="h-10 w-14" aria-hidden>
      {ART[assetId(a)]}
    </svg>
  );
}

export function ElecPalette({ title, list, drag }: { title: string; list: ElecAsset[]; drag: ElecDrag }) {
  const on = drag.pick && assetId(drag.pick);
  const wall = list.every(onWall);
  return (
    <div className="flex flex-col gap-2" data-testid="elec-palette">
      <span className="text-sm font-bold text-slate-900">{title}</span>
      <p className="text-xs text-slate-500">
        {drag.disabled
          ? 'Buka denah 2D atau 3D dan matikan Lock Edit untuk memasang dari sini.'
          : `Seret ke ${wall ? 'dinding' : 'ruangan'} mana pun di denah atau 3D. Atau klik kartunya, lalu klik ${wall ? 'dindingnya' : 'ruangannya'} satu per satu.`}
      </p>
      <div className="grid grid-cols-3 gap-1.5">
        {list.map((a) => {
          const id = assetId(a);
          return (
            <PaletteItem
              key={id}
              testId={`elec-asset-${id}`}
              title={`Seret ${assetName(a)} ke ${onWall(a) ? 'dinding' : 'ruangan'}, atau klik untuk memasang berkali-kali`}
              toPlan={drag.at(a)}
              disabled={drag.disabled}
              above
              preview={<AssetArt a={a} />}
              className={`flex min-w-0 cursor-grab flex-col items-center gap-1 rounded-control border-[1.5px] bg-white px-1 py-2 text-center text-[0.6875rem] font-semibold leading-tight text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 ${on === id ? 'border-[#b8860b] bg-primary/15' : 'border-slate-200 hover:border-primary hover:bg-primary/5'}`}
              onTap={() => drag.onPick(on === id ? null : a)}
              onAim={(p) => drag.onAim(a, p)}
              onDrop={(p) => drag.onDrop(a, p)}
            >
              <AssetArt a={a} />
              {assetName(a)}
            </PaletteItem>
          );
        })}
      </div>
    </div>
  );
}

const OK = '#16a34a';
const BAD = '#dc2626';
/** Pratinjau di denah: ruangan yang dituju, simbol bendanya, dan garis bantu sejajarnya. */
export function ElecDropLayer({ spot, k }: { spot: ElecSpot; k: number }) {
  const c = spot.error ? BAD : OK;
  const [x, y] = spot.at ?? [(spot.A[0] + spot.B[0]) / 2, (spot.A[1] + spot.B[1]) / 2];
  const mark = spot.prims.length > 0 || (!!spot.at && !!spot.error);
  return (
    <g pointerEvents="none" data-testid="elec-drop" data-ok={spot.error ? 0 : 1}>
      <polygon points={spot.poly.map((p) => p.join()).join(' ')} fill={c} fillOpacity={0.12} stroke={c} strokeWidth={0.04} />
      {spot.lines.map(([a, b], i) => (
        <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#f59e0b" strokeWidth={0.018 * k} strokeDasharray={`${0.08 * k} ${0.05 * k}`} />
      ))}
      {mark && <circle cx={x} cy={y} r={0.24} fill={c} fillOpacity={0.3} stroke={c} strokeWidth={0.03} />}
      {spot.prims.map((p, i) => renderPrim(p, i))}
    </g>
  );
}

/** Bidang klik di atas denah selama satu kartu terpilih. Sentuhan dibiarkan menggeser denah; yang dipasang hanya ketukan. */
export function ElecPlaceArea({ cx, cy, toWorld, onAim, onPlace }: { cx: number; cy: number; toWorld: (x: number, y: number) => { x: number; y: number }; onAim: (p: PlanPoint) => void; onPlace: (p: PlanPoint) => void }) {
  const touches = React.useRef(0);
  return (
    <rect
      x={cx - 500}
      y={cy - 500}
      width={1000}
      height={1000}
      fill="transparent"
      className="cursor-copy"
      data-testid="elec-place"
      onPointerMove={(e) => e.pointerType === 'mouse' && onAim(toWorld(e.clientX, e.clientY))}
      onPointerDown={(e) => {
        if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
        if (e.pointerType === 'mouse') {
          e.stopPropagation();
          return onPlace(toWorld(e.clientX, e.clientY));
        }
        const { clientX: x, clientY: y, pointerId: id } = e;
        const n = ++touches.current;
        const up = (q: PointerEvent) => {
          if (q.pointerId !== id) return;
          window.removeEventListener('pointerup', up, true);
          window.removeEventListener('pointercancel', up, true);
          // Jari kedua (cubit) atau layar yang digeser: bukan ketukan.
          const one = touches.current === n && e.isPrimary;
          if (q.type === 'pointerup' && one && Math.hypot(q.clientX - x, q.clientY - y) < 8) onPlace(toWorld(x, y));
        };
        window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', up, true);
      }}
    />
  );
}

/** Label sasaran di atas kanvas (2D & 3D), dengan tombol Selesai saat memasang berkali-kali. */
export function ElecDropNote({ a, spot, onDone }: { a: ElecAsset; spot: ElecSpot | null; onDone?: () => void }) {
  const to = onWall(a) ? 'dinding' : 'ruangan';
  return (
    <div className={`absolute left-1/2 top-2 z-[38] flex w-max max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-control px-3 py-1.5 text-xs font-semibold text-white shadow ${onDone ? '' : 'pointer-events-none'} ${spot?.error ? 'bg-red-700/95' : 'bg-slate-900/90'}`} data-testid="elec-drop-note">
      <span>{!spot ? `${assetName(a)}: ${onDone ? 'klik' : 'arahkan ke'} ${to}${onDone ? ' untuk memasang' : ''}` : spot.error ? `${spot.roomName}: ${spot.error}` : `${assetName(a)} di ${spot.roomName}${spot.hint ? ` · ${spot.hint}` : ''}`}</span>
      {onDone && (
        <button type="button" className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full bg-primary px-3 font-bold text-slate-900 hover:brightness-95" onClick={onDone} data-testid="elec-place-done">
          <Check className="h-3.5 w-3.5" /> Selesai
        </button>
      )}
    </div>
  );
}
