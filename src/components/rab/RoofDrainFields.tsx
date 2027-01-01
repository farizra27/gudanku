'use client';
/** Panjang pipa turun roof drain: angka & penggeser. Pipa mendatar dan semua roof drain di rangkaian yang sama ikut naik / turun. */
import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { RabPlumbPoint, RabSiteModel } from '@/types/rab';
import { ceilShorts } from '@/lib/rab/rabPipeCeil';
import { pipeAutoOn, pipeNetOf } from '@/lib/rab/rabPipeNet';
import { setDrop } from '@/lib/rab/rabPlumbing';
import { usePipeSite } from '@/lib/rab/rabPipeWork';
import { DraftNumber } from './RabUi';
import { lampField } from './LampCards';

const cm = (m: number) => Math.round(m * 1000) / 10;
const t1 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 });
const ghost = 'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50';

export function RoofDrainFields({ site, q, readOnly, onSite }: { site: RabSiteModel; q: RabPlumbPoint; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const shown = usePipeSite(site);
  const net = pipeNetOf(shown);
  const d = net.drains.get(q.id);
  const [drag, setDrag] = React.useState<number | null>(null);
  if (!d) return pipeAutoOn(site) ? <p className="text-xs text-slate-500">Panjang pipa turun bisa diatur setelah roof drain ini tersambung ke Pembuangan Air Hujan lewat pipa mendatar.</p> : null;
  const mates = [...net.drains].filter(([, x]) => x.group === d.group).map(([id]) => id);
  const [lo, hi] = [Math.ceil(d.min * 1000 - 1e-6) / 10, Math.floor(d.max * 1000 + 1e-6) / 10];
  const put = (v: number) => {
    setDrag(null);
    const n = Math.max(lo, Math.min(hi, v));
    if (Math.abs(n - cm(d.len)) > 0.04) onSite(setDrop(site, q.id, n / 100, mates));
  };
  const level = net.segs.filter((s) => s.kind === 'HUJAN' && Math.abs(Math.min(s.a[2], s.b[2]) - d.knee) < 0.02)[0]?.floor;
  const short = ceilShorts(shown).filter((x) => x.kind === 'HUJAN' && x.floor === level);
  const out = Math.max(0, ...short.filter((x) => x.now > 0).map((x) => x.out));
  const bare = short.filter((x) => !(x.now > 0));
  const fit = Math.floor((cm(d.len) - out) * 10) / 10;
  const now = drag ?? cm(d.len);
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600" data-testid="roof-drop">
      <label className="flex items-center justify-between gap-2 font-semibold">
        Panjang pipa turun (cm)
        <DraftNumber value={now} decimals={1} disabled={readOnly} onCommit={put} className={`${lampField} !w-20`} aria-label="Panjang pipa turun roof drain (cm)" data-testid="roof-drop-cm" />
      </label>
      <input
        type="range"
        className="h-6 w-full accent-slate-900"
        min={lo}
        max={Math.min(hi, Math.max(100, now))}
        step={0.5}
        value={now}
        disabled={readOnly}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={(e) => put(Number(e.currentTarget.value))}
        onKeyUp={(e) => put(Number(e.currentTarget.value))}
        onBlur={(e) => drag != null && put(Number(e.currentTarget.value))}
        aria-label="Geser panjang pipa turun roof drain"
        data-testid="roof-drop-bar"
      />
      <p>
        Dari atas dak ke pipa mendatar. Paling pendek {t1(lo)} cm.{mates.length > 1 ? ` ${mates.length} roof drain yang bergabung ikut naik atau turun.` : ''}
      </p>
      {out > 0 && <p className="font-semibold text-amber-800" data-testid="roof-drop-out">Pipa masih keluar {t1(out)} cm dari plafon.</p>}
      {bare.length > 0 && <p className="text-amber-800">{bare.map((x) => x.name).join(', ')} belum punya plafon, jadi pipanya terlihat.</p>}
      {out === 0 && !bare.length && <p className="font-semibold text-emerald-700" data-testid="roof-drop-ok">Seluruh pipa mendatar sudah di atas plafon.</p>}
      {d.hits > 0 && (
        <p className="text-amber-800" data-testid="roof-drop-hit">
          Menembus {d.hits} balok atau struktur lain. Siapkan lubang pipa (sparing) sebelum cor dan minta persetujuan perencana struktur.
        </p>
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-1.5">
          {out > 0 && fit >= lo && (
            <button type="button" className={ghost} onClick={() => put(fit)} data-testid="roof-drop-fit">
              Naikkan ke atas plafon ({t1(fit)} cm)
            </button>
          )}
          {d.set && (
            <button type="button" className={ghost} onClick={() => onSite(setDrop(site, q.id, null, mates))} data-testid="roof-drop-auto">
              <RotateCcw size={14} /> Otomatis ({t1(cm(d.auto))} cm)
            </button>
          )}
        </div>
      )}
      {out > 0 && fit < lo && <p>Agar seluruhnya tertutup, tambah Ceiling Clearance atau kecilkan kemiringan pipa.</p>}
    </div>
  );
}
