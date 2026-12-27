'use client';

/** Tanah & Jalan (sidebar): kelandaian tanah serta jalan di sisi bangunan. Dipindah dari Settings top bar 2 (Revisi 24 Des). */
import { roadSideName, type Compass } from '@/lib/rab/rabFacing';
import React from 'react';
import type { RabGroundSlope, RabRoad } from '@/types/rab';
import { DraftNumber, Toggle } from './RabUi';

const DIRS: RabGroundSlope['dir'][] = ['DEPAN', 'KANAN', 'BELAKANG', 'KIRI'];

const card = 'flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-3 shadow-sm';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const field = 'h-11 w-full rounded-control border border-slate-200 bg-white px-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-50 disabled:text-slate-500';

/** Ikon rail: jalan berpetak di atas lapisan tanah. */
export function RoadGroundIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.5 3 4 14h16L15.5 3" />
      <path d="M12 4v1.5M12 8v2M12 12.5V14" />
      <path d="M3 18c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0" />
      <path d="M6 21.5h.01M12 21.5h.01M18 21.5h.01" />
    </svg>
  );
}

export function GroundRoadPanel({
  front,
  elev0Cm,
  ground,
  road,
  readOnly,
  onGround,
  onRoad,
}: {
  /** Elevasi lantai utama lantai 1 dari muka tanah (cm), hanya info. */
  /** Sisi fasad: sebutan Depan / Belakang mengikutinya. */
  front: Compass;
  elev0Cm: number;
  ground?: RabGroundSlope;
  road?: RabRoad;
  readOnly: boolean;
  onGround: (g: RabGroundSlope | undefined) => void;
  onRoad: (r: RabRoad | undefined) => void;
}) {
  const pct = Number(ground?.slope_pct) || 0;
  const dir = ground?.dir || 'DEPAN';
  const setG = (p: number, d: RabGroundSlope['dir']) => onGround(p > 0 ? { slope_pct: Math.min(100, Math.round(p * 10) / 10), dir: d } : undefined);
  const r: RabRoad = road || { side: 'DEPAN' };
  const setR = (p: Partial<RabRoad>) => onRoad({ ...r, ...p });
  const horiz = r.side === 'DEPAN' || r.side === 'BELAKANG';
  return (
    <div className="flex flex-col gap-3" data-testid="ground-road-panel">
      <section className={card} data-testid="ground-slope" aria-label="Tanah">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Tanah</h3>
          <span className="text-xs text-slate-500" title="Elevasi lantai utama Lt. 1 dari muka tanah (atur di Edit Ruangan)">
            Lantai ±0,00 = +{elev0Cm} cm dari tanah
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className={lbl}>
            Kelandaian (%)
            <DraftNumber value={pct} decimals={1} disabled={readOnly} onCommit={(v) => setG(Math.max(0, v), dir)} className={`${field} text-right tabular-nums`} aria-label="Kelandaian tanah (%)" data-testid="ground-slope-pct" />
          </label>
          <label className={lbl}>
            Turun ke
            <select value={dir} disabled={readOnly} onChange={(e) => setG(pct || 1, e.target.value as RabGroundSlope['dir'])} className={field} aria-label="Arah tanah turun" data-testid="ground-slope-dir">
              {DIRS.map((k) => (
                <option key={k} value={k}>
                  {roadSideName(front, k)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs text-slate-500">0% = tanah rata. Titik tengah kemiringan ada di tengah bangunan.</p>
      </section>

      <section className={card} data-testid="road-field" aria-label="Jalan">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Jalan</h3>
          <span data-testid="road-on">
            <Toggle checked={!!road} disabled={readOnly} label="Tampilkan jalan" onChange={(v) => onRoad(v ? { side: 'DEPAN', width: 5, gap: 2 } : undefined)} />
          </span>
        </div>
        {!road ? (
          <p className="text-xs text-slate-500">Nyalakan untuk menggambar jalan di salah satu sisi bangunan (2D dan 3D). Jalan tidak masuk RAB.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              Sisi bangunan
              <select value={r.side} disabled={readOnly} onChange={(e) => setR({ side: e.target.value as RabRoad['side'] })} className={field} aria-label="Sisi jalan" data-testid="road-side">
                {DIRS.map((k) => (
                  <option key={k} value={k}>
                    {roadSideName(front, k)}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Lebar (m)
              <DraftNumber value={Number(r.width ?? 5)} decimals={2} disabled={readOnly} onCommit={(v) => v > 0 && setR({ width: v })} className={`${field} text-right tabular-nums`} aria-label="Lebar jalan (m)" data-testid="road-width" />
            </label>
            <label className={lbl}>
              Jarak ke bangunan (m)
              <DraftNumber value={Number(r.gap ?? 2)} decimals={2} disabled={readOnly} onCommit={(v) => v >= 0 && setR({ gap: v })} className={`${field} text-right tabular-nums`} aria-label="Jarak jalan ke bangunan (m)" data-testid="road-gap" />
            </label>
            <label className={lbl} title="Elevasi jalan di depan tengah bangunan terhadap tanah di tengah bangunan. Ketik minus bila jalan lebih rendah, mis. -20">
              Elevasi (cm)
              <DraftNumber value={r.elev_cm ?? 0} decimals={0} allowNegative disabled={readOnly} onCommit={(v) => setR({ elev_cm: v })} className={`${field} text-right tabular-nums`} aria-label="Elevasi jalan (cm), boleh minus" data-testid="road-elev" />
            </label>
            <label className={lbl}>
              Kelandaian (%)
              <DraftNumber value={Number(r.slope_pct ?? 0)} decimals={1} disabled={readOnly} onCommit={(v) => setR({ slope_pct: Math.min(30, Math.max(0, v)) || undefined })} className={`${field} text-right tabular-nums`} aria-label="Kelandaian jalan (%)" data-testid="road-slope" />
            </label>
            <label className={lbl}>
              Naik ke
              <select value={r.up || 'AKHIR'} disabled={readOnly} onChange={(e) => setR({ up: e.target.value as RabRoad['up'] })} className={field} aria-label="Ujung jalan yang naik" data-testid="road-up">
                <option value="AWAL">{horiz ? 'Kiri' : 'Atas'}</option>
                <option value="AKHIR">{horiz ? 'Kanan' : 'Bawah'}</option>
              </select>
            </label>
          </div>
        )}
      </section>
    </div>
  );
}
