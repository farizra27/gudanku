'use client';
/** Ukuran Begel Universal: satu diameter untuk semua begel kolom & balok; tiap jenis dan tiap titik bisa diputus. */
import React from 'react';
import type { RabRebar, RabRebarKind, RabSiteModel } from '@/types/rab';
import { BAR_DIAS, REBAR_KINDS, REBAR_LABEL, begelUni, isBegelKind, linkAllBegel, rebarPieces, rebarSpec, setBegelUni, setRebarSpec, setSpanDia } from '@/lib/rab/rabRebar';
import { LinkIcon, ListHead, Master, small } from './UniversalControls';
import { mostCommon } from '@/lib/rab/rabUniversal';
import { btnGhostSm } from './RabUi';

const Dia = ({ value, disabled, label, onPick, testId, wide }: { value: number; disabled: boolean; label: string; onPick: (d: number) => void; testId: string; wide?: boolean }) => (
  <select className={`${small} ${wide ? 'w-full' : 'w-28'}`} value={value} disabled={disabled} onChange={(e) => onPick(Number(e.target.value))} aria-label={label} data-testid={testId}>
    {[...new Set([...BAR_DIAS, value])].sort((a, b) => a - b).map((d) => (
      <option key={d} value={d}>
        Ø{d} mm
      </option>
    ))}
  </select>
);

const KINDS = REBAR_KINDS.filter(isBegelKind);

export function BegelUniversal({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: (r: RabRebar | undefined) => void }) {
  const uni = begelUni(site);
  const on = uni != null;
  const { used, own } = React.useMemo(() => {
    const used = new Set<RabRebarKind>();
    const own = new Map<RabRebarKind, string[]>();
    for (const p of rebarPieces(site)) {
      used.add(p.kind);
      for (const q of p.spans) if (q.own_d) own.set(p.kind, [...(own.get(p.kind) || []), q.key]);
    }
    return { used, own };
  }, [site]);
  const cut = (k: RabRebarKind) => !!site.structure?.rebar?.spec?.[k]?.begel_free;
  const free = KINDS.filter((k) => cut(k) || own.has(k)).length;
  return (
    <div className="flex flex-col gap-2" data-testid="begel-universal">
      <Master
        title="Ukuran Begel Universal"
        desc={on ? 'Semua begel memakai besi ini, kecuali yang diputus.' : 'Nyalakan untuk memakai satu ukuran besi begel di semua kolom dan balok.'}
        on={on}
        readOnly={readOnly}
        onToggle={(v) => onSave(setBegelUni(site, v ? mostCommon(KINDS.filter((k) => used.has(k)).map((k) => rebarSpec(site, k).begel_d), 8) : undefined))}
        testId="uni-begel"
      >
        <Dia wide value={uni ?? 8} disabled={readOnly} label="Ukuran Begel Universal" onPick={(d) => onSave(setBegelUni(site, d))} testId="uni-begel-d" />
      </Master>
      {on && (
        <div className="flex flex-col gap-1.5" data-testid="uni-begel-list">
          <ListHead title="Jenis" free={free} total={KINDS.length} on readOnly={readOnly} onAll={() => onSave(linkAllBegel(site))} />
          {KINDS.map((k) => {
            const d = rebarSpec(site, k).begel_d;
            const linked = !cut(k);
            const pts = own.get(k) || [];
            return (
              <div key={k} className="flex flex-wrap items-center gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs" data-testid={`uni-begel-${k}`}>
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block truncate text-slate-900">{REBAR_LABEL[k]}</b>
                  {!used.has(k) && <span className="text-slate-500">Tidak ada di denah</span>}
                </span>
                <Dia value={d} disabled={readOnly || linked} label={`Diameter begel ${REBAR_LABEL[k]}`} onPick={(v) => onSave(setRebarSpec(site, k, { begel_d: v }))} testId="uni-begel-row-d" />
                <LinkIcon testId="uni-begel-link" linked={linked} disabled={readOnly} name={`begel ${REBAR_LABEL[k]}`} onChange={(v) => onSave(setRebarSpec(site, k, v ? { begel_free: undefined } : { begel_free: true, begel_d: d }))} />
                {pts.length > 0 && (
                  <div className="flex w-full items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-slate-600" data-testid="uni-begel-own">
                    {pts.length} titik memakai besi begel sendiri.
                    {!readOnly && (
                      <button type="button" className={btnGhostSm} onClick={() => onSave(setSpanDia(site, pts, null))}>
                        Sambungkan lagi
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <p className="text-xs text-slate-500">Untuk memutus satu kolom atau satu ruas balok, nyalakan filter Besi Tulangan di denah lalu klik strukturnya.</p>
        </div>
      )}
    </div>
  );
}
