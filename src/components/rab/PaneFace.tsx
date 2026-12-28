'use client';

/** 28 Des: gambar tampak depan jendela kustom (dilihat dari dalam ruangan) dan pintu garasi. Satuan gambar: cm. */
import React from 'react';
import type { RabOpeningType } from '@/types/rab';
import { paneLayout, paneText, type PaneRect } from '@/lib/rab/rabWindowPanes';
import { garageFront } from '@/lib/rab/rabGarage';
import { splitOf } from '@/lib/rab/rabLeaves';

const nss = { vectorEffect: 'non-scaling-stroke' } as const;
const K = 5;
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('id-ID');

/** Tanda bukaan: garis putus bertemu di sisi engsel; panah = arah geser. */
function sign(q: PaneRect, x: number, y: number, w: number, h: number): string {
  const [l, r, t, b, cx, cy] = [x + w * 0.08, x + w * 0.92, y + h * 0.06, y + h * 0.94, x + w / 2, y + h / 2];
  const left = q.p.hand !== 'RIGHT';
  const a = Math.min(w, h) * 0.12;
  if (q.v === 'SWING') return left ? `M${r} ${t}L${l} ${cy}L${r} ${b}` : `M${l} ${t}L${r} ${cy}L${l} ${b}`;
  if (q.v === 'ATAS') return `M${l} ${b}L${cx} ${t}L${r} ${b}`;
  if (q.v === 'BAWAH') return `M${l} ${t}L${cx} ${b}L${r} ${t}`;
  if (q.v === 'POROS_V') return `M${cx} ${t}V${b}M${l} ${t}L${cx} ${cy}L${l} ${b}M${r} ${t}L${cx} ${cy}L${r} ${b}`;
  if (q.v === 'POROS_H') return `M${l} ${cy}H${r}M${l} ${t}L${cx} ${cy}L${r} ${t}M${l} ${b}L${cx} ${cy}L${r} ${b}`;
  if (q.v === 'LIPAT') return `M${cx} ${y}V${y + h}M${left ? cx : l} ${t}L${left ? l : cx} ${cy}L${left ? cx : l} ${b}M${left ? cx : r} ${t}L${left ? r : cx} ${cy}L${left ? cx : r} ${b}`;
  if (q.v === 'GESER') {
    const [s, e, d] = left ? [cx + w * 0.22, cx - w * 0.22, 1] : [cx - w * 0.22, cx + w * 0.22, -1];
    return `M${s} ${cy}H${e}M${e + d * a} ${cy - a}L${e} ${cy}L${e + d * a} ${cy + a}`;
  }
  return '';
}

export function PaneFace({ t, sel, onPick, sizes, className }: { t: RabOpeningType; sel?: string; onPick?: (path: number[]) => void; sizes?: boolean; className?: string }) {
  const [W, H] = [(Number(t.width) || 1) * 100, (Number(t.height) || 1) * 100];
  const { rects, joints } = paneLayout(t, W / 100, H / 100);
  const m = sizes ? Math.max(W, H) * 0.11 : 0;
  const fs = Math.max(W, H) * 0.055;
  return (
    <svg viewBox={`${-K - m} ${-K - (sizes ? 1 : 0)} ${W + 2 * K + m + 1} ${H + 2 * K + m + 1}`} className={className} role="img" aria-label="Tampak jendela dari dalam ruangan" data-testid="pane-face">
      <rect x={-K} y={-K} width={W + 2 * K} height={H + 2 * K} fill="#3f3f46" />
      {rects.map((q) => {
        const id = q.path.join('.');
        const [x, y, w, h] = [q.x0 * 100, H - q.z1 * 100, (q.x1 - q.x0) * 100, (q.z1 - q.z0) * 100];
        const on = sel === id;
        return (
          <g
            key={id}
            {...(onPick
              ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-pressed': on,
                  'aria-label': `Kaca ${n1(w)} × ${n1(h)} cm, ${paneText(q)}`,
                  className: 'cursor-pointer outline-none [&:focus-visible>rect]:stroke-[#141414]',
                  onClick: () => onPick(q.path),
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    onPick(q.path);
                  },
                }
              : {})}
            data-testid="pane"
          >
            <rect x={x} y={y} width={w} height={h} fill={on ? '#fde68a' : '#dbeafe'} stroke="#52525b" strokeWidth={q.rail != null ? 2 : 1} {...nss} />
            <path d={sign(q, x, y, w, h)} fill="none" stroke="#1d4ed8" strokeWidth={sizes ? 1.4 : 0.9} strokeDasharray={q.v === 'GESER' || !sizes ? undefined : '5 3'} strokeLinejoin="round" strokeLinecap="round" {...nss} />
          </g>
        );
      })}
      {joints.map((j, i) =>
        j.d === 'X' ? (
          <rect key={i} x={j.at * 100 - 2.5} y={H - j.to * 100} width={5} height={(j.to - j.from) * 100} fill="#3f3f46" pointerEvents="none" />
        ) : (
          <rect key={i} x={j.from * 100} y={H - j.at * 100 - 2.5} width={(j.to - j.from) * 100} height={5} fill="#3f3f46" pointerEvents="none" />
        ),
      )}
      {sizes && (
        <g fontSize={fs} fontWeight={700} fill="#334155" textAnchor="middle" pointerEvents="none">
          <text x={W / 2} y={H + K + m * 0.8}>
            {n1(W)} cm
          </text>
          <text transform={`translate(${-K - m * 0.35} ${H / 2}) rotate(-90)`}>{n1(H)} cm</text>
          {rects.length > 1 &&
            rects.map((q) => {
              const [w, h] = [(q.x1 - q.x0) * 100, (q.z1 - q.z0) * 100];
              const f = Math.min(fs * 0.85, w / 5, h / 3);
              return (
                <text key={q.path.join('.')} x={(q.x0 + q.x1) * 50} y={H - q.z0 * 100 - f * 0.6 - 2.5} fontSize={f} stroke="#fff" strokeWidth={f * 0.22} paintOrder="stroke">
                  {n1(w)}×{n1(h)}
                </text>
              );
            })}
        </g>
      )}
    </svg>
  );
}

const FILL = { BASE: '#cbd5e1', FACE: '#eef2f6', BAR: '#94a3b8', GLASS: '#bfdbfe' } as const;
/** Daun garasi tertutup dari depan, dengan tanda gerak bukanya. */
export function GarageFace({ t, className }: { t: RabOpeningType; className?: string }) {
  const [W, H] = [(Number(t.width) || 2.5) * 100, (Number(t.height) || 2.2) * 100];
  const v = t.door_variant ?? 'SECTIONAL';
  const left = t.swing_hand !== 'RIGHT';
  const s = Math.min(W, H);
  const [cx, cy, a, L] = [W / 2, H / 2, s * 0.12, s * 0.27];
  const up = `M${cx} ${cy + L}V${cy - L}M${cx - a} ${cy - L + a}L${cx} ${cy - L}L${cx + a} ${cy - L + a}`;
  const mx = W * splitOf(t);
  const k = left ? -1 : 1;
  const side = `M${cx - k * L} ${cy}H${cx + k * L}M${cx + k * (L - a)} ${cy - a}L${cx + k * L} ${cy}L${cx + k * (L - a)} ${cy + a}`;
  const mark =
    v === 'SECTIONAL'
      ? up
      : v === 'ROLLING'
        ? `${up}M${cx + a} ${cy - L - a * 1.7}a${a} ${a} 0 1 0 ${-2 * a} 0a${a} ${a} 0 1 0 ${2 * a} 0`
        : v === 'TILT' || v === 'CANOPY'
          ? `M${cx - L} ${cy + L}L${cx} ${cy - L * 0.6}L${cx + L} ${cy + L}`
          : v === 'DOUBLE_SWING'
            ? `M${mx} ${H * 0.06}L${W * 0.04} ${cy}L${mx} ${H * 0.94}M${mx} ${H * 0.06}L${W * 0.96} ${cy}L${mx} ${H * 0.94}`
            : v === 'BIFOLD'
              ? `M${mx / 2} ${H * 0.06}L${W * 0.03} ${cy}L${mx / 2} ${H * 0.94}M${(mx + W) / 2} ${H * 0.06}L${W * 0.97} ${cy}L${(mx + W) / 2} ${H * 0.94}`
              : side;
  return (
    <svg viewBox={`${-K - 6} ${-K - 6} ${W + 2 * K + 12} ${H + K + 12}`} className={className} data-testid="garage-face" aria-hidden>
      <path d={`M${-K} ${H}V${-K}H${W + K}V${H}H${W}V0H0V${H}z`} fill="#3f3f46" />
      {garageFront(t).map((c, i) => (
        <rect key={i} x={c.x0 * 100} y={H - c.z1 * 100} width={(c.x1 - c.x0) * 100} height={(c.z1 - c.z0) * 100} fill={v === 'ROLLING' && i % 2 ? '#e2e8f0' : FILL[c.k]} stroke="#64748b" strokeWidth={0.5} {...nss} />
      ))}
      <path d={mark} fill="none" stroke="#fff" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" {...nss} />
      <path d={mark} fill="none" stroke="#1d4ed8" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...nss} />
    </svg>
  );
}
