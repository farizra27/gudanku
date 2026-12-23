'use client';
/** Kabel listrik yang diklik: ukuran kabel & conduit, ujung awal, tujuan, panjangnya, dan sorotan jalurnya di denah. */
import React from 'react';
import { ArrowRight, X } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { cablesOf, conduitMm, nymLabel } from '@/lib/rab/rabCable';
import { cableSel, segLine2, type CablePath } from '@/lib/rab/rabCablePath';
import { lampField } from './LampCards';

const m2 = (m: number) => m.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const box = 'rounded-control border border-slate-200 bg-slate-50 px-2.5 py-1.5';

export function CableCard({ site, sel, near, paths, path, onPath, onSel, onClose }: { site: RabSiteModel; sel: string; /** Kabel lain di titik klik yang sama. */ near: string[]; paths: CablePath[]; path: CablePath | null; onPath: (id: string) => void; onSel: (key: string) => void; onClose: () => void }) {
  const q = cableSel(site, sel);
  if (!q) return null;
  const { c, seg } = q;
  const s = c.segs[seg];
  const side = Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1], s.a[2] - s.b[2]);
  const others = near.flatMap((k) => cableSel(site, k)?.c ?? []);
  return (
    <div className="flex flex-col gap-2 p-1 text-xs text-slate-700">
      <div className="flex items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-full border border-slate-400" style={{ background: c.color }} aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900" data-testid="cable-title">
          {c.label}
        </p>
        <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Tutup" onClick={onClose} data-testid="cable-close">
          <X size={16} />
        </button>
      </div>
      {others.length > 1 && (
        <label className="flex flex-col gap-1 font-semibold text-slate-600">
          {others.length} kabel berdekatan di titik ini
          <select className={lampField} value={sel} onChange={(e) => onSel(e.target.value)} data-testid="cable-near">
            {near.map((k, i) => (
              <option key={k} value={k}>
                {others[i]?.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid grid-cols-2 gap-1.5">
        {[
          ['Ukuran kabel', nymLabel(c.kind), 'size'],
          ['Pipa conduit', `Ø ${conduitMm(c.kind)} mm`, 'conduit'],
          ['Panjang sisi', `${m2(side)} m`, 'side'],
          ...(path ? [['Awal ke tujuan', `${m2(path.len)} m`, 'len']] : []),
        ].map(([l, v, id]) => (
          <div key={id} className={box}>
            <div className="text-slate-600">{l}</div>
            <b className="block text-[0.8125rem] font-bold tabular-nums text-slate-900" data-testid={`cable-${id}`}>
              {v}
            </b>
          </div>
        ))}
      </div>
      {path && (
        <div className={`${box} flex items-center gap-2`}>
          {([['Ujung awal', path.from, 'bg-amber-500', 'from'], ['Tujuan', path.to, 'bg-green-600', 'to']] as const).map(([l, v, dot, id], i) => (
            <React.Fragment key={id}>
              {i > 0 && <ArrowRight size={14} className="shrink-0 text-slate-400" aria-hidden />}
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-slate-600">
                  <span className={`h-2 w-2 rounded-full ${dot}`} /> {l}
                </span>
                <b className="block font-semibold text-slate-900" data-testid={`cable-${id}`}>
                  {v}
                </b>
              </span>
            </React.Fragment>
          ))}
        </div>
      )}
      {paths.length > 1 && path && (
        <label className="flex flex-col gap-1 font-semibold text-slate-600">
          Kabel ini menuju {paths.length} tujuan
          <select className={lampField} value={path.id} onChange={(e) => onPath(e.target.value)} data-testid="cable-path-pick">
            {paths.map((p) => (
              <option key={p.id} value={p.id}>
                {p.to} · {m2(p.len)} m
              </option>
            ))}
          </select>
        </label>
      )}
      {paths.length > 1 && <p className="text-slate-600">Total kabel rangkaian ini {m2(c.len)} m.</p>}
    </div>
  );
}

/** Garis kabel yang bisa diklik di denah. */
export function CableHits({ site, floor, onPick }: { site: RabSiteModel; floor: number; onPick: (e: React.PointerEvent) => void }) {
  const d = React.useMemo(
    () =>
      cablesOf(site)
        .flatMap((c) =>
          c.segs.flatMap((s, i) => {
            if (s.floor !== floor) return [];
            const l = segLine2(c, i);
            return Math.hypot(l.x1 - l.x2, l.y1 - l.y2) > 0.002 ? [`M${l.x1} ${l.y1}L${l.x2} ${l.y2}`] : [];
          })
        )
        .join(''),
    [site, floor]
  );
  return <path d={d} fill="none" stroke="transparent" strokeWidth={0.12} pointerEvents="stroke" className="cursor-pointer" onPointerDown={onPick} data-testid="cable-hit" />;
}

/** Sorotan jalur (merah muda) dari ujung awal (kuning) ke tujuan (hijau) di denah. */
export function CableMark({ site, sel, path, floor, k }: { site: RabSiteModel; sel: string; path: CablePath | null; floor: number; k: number }) {
  const q = cableSel(site, sel);
  if (!q || !path) return null;
  const bits = path.bits.filter((b) => q.c.segs[b.seg].floor === floor).map((b) => segLine2(q.c, b.seg, b.t0, b.t1));
  const d = bits.map((l) => `M${l.x1} ${l.y1}L${l.x2} ${l.y2}`).join('');
  const [first, last] = [path.bits[0], path.bits[path.bits.length - 1]];
  const dot = (b: typeof first | undefined, end: boolean, c: string) => {
    if (!b || q.c.segs[b.seg].floor !== floor) return null;
    const l = segLine2(q.c, b.seg, b.t0, b.t1);
    return <circle cx={end ? l.x2 : l.x1} cy={end ? l.y2 : l.y1} r={0.07 * k} fill={c} stroke="#fff" strokeWidth={0.02 * k} />;
  };
  return (
    <g pointerEvents="none" data-testid="cable-mark">
      <path d={d} fill="none" stroke="#fff" strokeWidth={0.1 * k} strokeLinecap="round" strokeOpacity={0.8} />
      <path d={d} fill="none" stroke="#db2777" strokeWidth={0.07 * k} strokeLinecap="round" />
      {dot(first, false, '#f59e0b')}
      {dot(last, true, '#16a34a')}
    </g>
  );
}
