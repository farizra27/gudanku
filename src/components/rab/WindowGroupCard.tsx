'use client';

/** 28 Des: di inspektor jendela: pilih banyak, jadikan grup, dan jarak antar jendela segrup (cm, boleh minus). */
import React from 'react';
import { Group, MousePointerClick, Ungroup } from 'lucide-react';
import { btnPrimary, btnSecondary, DraftNumber } from './RabUi';
import { GAP_MAX, GAP_MIN } from '@/lib/rab/rabWindowGroup';
import { windowGroupError, type PlacedOpening } from '@/lib/rab/rabPlan';

const cm = (m: number) => Math.round(m * 1000) / 10;
const small = '!h-9 !px-3 !text-xs';

export function WindowGroupCard({
  picked,
  group,
  multi,
  mobile,
  onMulti,
  onGroup,
  onGap,
  onUngroup,
}: {
  /** Jendela yang sedang dipilih bersama (kosong = hanya satu). */
  picked: PlacedOpening[];
  /** Anggota grup jendela terpilih. */
  group: PlacedOpening[];
  multi: boolean;
  mobile: boolean;
  onMulti: (on: boolean) => void;
  onGroup: () => void;
  onGap: (m: number) => void;
  onUngroup: () => void;
}) {
  const same = group.length > 0 && picked.every((p) => group.includes(p));
  const choosing = multi || (picked.length > 1 && !same);
  const err = windowGroupError(picked);
  const gap = group[0]?.gap ?? 0;
  const total = group.length ? Math.max(...group.map((o) => o.b)) - Math.min(...group.map((o) => o.a)) : 0;
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-2.5" data-testid="window-group">
      {choosing ? (
        <>
          <p className="text-slate-700">
            <b className="text-slate-900" data-testid="window-picked">
              {Math.max(1, picked.length)} jendela dipilih.
            </b>{' '}
            {mobile ? 'Ketuk' : 'Klik'} jendela lain di dinding yang sama untuk menambah, {mobile ? 'ketuk' : 'klik'} lagi untuk melepas.
          </p>
          {picked.length > 1 && err && <p className="font-semibold text-red-700">{err}</p>}
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={`${btnPrimary} ${small}`} disabled={!!err} onClick={onGroup} data-testid="window-group-make">
              <Group /> Jadikan grup
            </button>
            <button type="button" className={`${btnSecondary} ${small}`} onClick={() => onMulti(false)} data-testid="window-multi-off">
              Selesai memilih
            </button>
          </div>
        </>
      ) : group.length ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <b className="text-slate-900" data-testid="window-group-title">
              Grup {group.length} jendela
            </b>
            <span className="tabular-nums text-slate-500">Lebar total {cm(total).toLocaleString('id-ID')} cm</span>
          </div>
          <label className="flex items-center justify-between gap-2 font-semibold text-slate-700">
            Jarak antar jendela (cm)
            <DraftNumber
              value={cm(gap)}
              decimals={1}
              allowNegative
              aria-label="Jarak antar jendela (cm)"
              data-testid="window-gap"
              onCommit={(v) => onGap(Math.max(GAP_MIN, Math.min(GAP_MAX, v / 100)))}
              className="h-9 w-20 rounded-control border border-slate-200 bg-white px-2 text-right text-sm font-bold tabular-nums text-slate-900"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                [GAP_MIN, `Satu kusen (${cm(GAP_MIN)})`],
                [0, 'Rapat (0)'],
                [0.1, 'Renggang (10)'],
              ] as const
            ).map(([g, s]) => (
              <button
                key={s}
                type="button"
                aria-pressed={gap === g}
                onClick={() => onGap(g)}
                className={`h-8 rounded-full border px-3 font-semibold ${gap === g ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'}`}
              >
                {s}
              </button>
            ))}
          </div>
          <p className="text-slate-500">Minus membuat kusen menumpuk. Pada {cm(GAP_MIN)} cm, kusen yang bersebelahan menjadi satu batang.</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={`${btnSecondary} ${small}`} onClick={() => onMulti(true)} data-testid="window-multi-on">
              <MousePointerClick /> Tambah jendela
            </button>
            <button type="button" className={`${btnSecondary} ${small}`} onClick={onUngroup} data-testid="window-ungroup">
              <Ungroup /> Lepas grup
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={`${btnSecondary} ${small}`} onClick={() => onMulti(true)} data-testid="window-multi-on">
            <MousePointerClick /> Pilih banyak jendela
          </button>
          {!mobile && <span className="text-slate-500">atau Shift + klik jendela lain</span>}
        </div>
      )}
    </div>
  );
}
