'use client';
/** 28 Des: panel Ukur jarak: pilihan ujung ukuran, daftar ukuran, dan selisihnya terhadap patokan. */
import React from 'react';
import { Eye, EyeOff, Pin, Ruler, Trash2, X } from 'lucide-react';
import { END_LABEL, measureText, type MeasureHit, type MeasureRow } from '@/lib/rab/rabMeasure';
import type { RabMeasure, RabMeasureEnd } from '@/types/rab';
import { toCssPx } from '@/lib/uiScale';
import type { MeasureTool } from './useMeasure';

const ENDS: RabMeasureEnd[] = ['AS', 'DALAM'];
const seg = (on: boolean) => `min-h-[32px] flex-1 whitespace-nowrap rounded-control px-2.5 text-xs font-semibold ${on ? 'bg-[#141414] text-[#fff]' : 'text-slate-600 hover:bg-slate-100'}`;
const icon = 'grid h-9 w-9 shrink-0 place-items-center rounded-control';

function Ends({ value, label, onChange, testId }: { value: RabMeasureEnd | null; label: string; onChange: (e: RabMeasureEnd) => void; testId: string }) {
  return (
    <span className="flex shrink-0 rounded-control border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label={label}>
      {ENDS.map((e) => (
        <button key={e} type="button" role="radio" aria-checked={value === e} className={seg(value === e)} onClick={() => onChange(e)} data-testid={`${testId}-${e}`}>
          {END_LABEL[e]}
        </button>
      ))}
    </span>
  );
}

/** Selisih terhadap patokan, dalam cm. */
function Diff({ len, base }: { len: number; base: number }) {
  const cm = Math.round(len * 100) - Math.round(base * 100);
  return <span className={`text-xs font-semibold tabular-nums ${cm ? 'text-amber-800' : 'text-emerald-700'}`} data-testid="measure-diff">{cm ? `${cm > 0 ? '+' : '−'}${Math.abs(cm)} cm` : 'Sama'}</span>;
}

function Detail({ m, hit, tool }: { m: RabMeasure; hit: MeasureHit; tool: MeasureTool }) {
  const end = (k: 'ea' | 'eb', name: string) => (
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0 truncate text-xs text-slate-700">{name}</span>
      <Ends value={m[k]} label={`Ujung di ${name}`} onChange={(e) => tool.patch(m.id, { [k]: e })} testId={`measure-${k}`} />
    </div>
  );
  return (
    <div className="flex flex-col gap-1.5 border-t border-slate-200 px-3 py-2" data-testid="measure-detail">
      {end('ea', hit.a.name)}
      {end('eb', hit.b.name)}
      {hit.free && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-700">Arah ukur</span>
          <span className="flex rounded-control border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label="Arah ukur">
            {([[undefined, 'Lurus'], ['X', 'Mendatar'], ['Y', 'Tegak']] as const).map(([a, t]) => (
              <button key={t} type="button" role="radio" aria-checked={m.axis === a} className={seg(m.axis === a)} onClick={() => tool.patch(m.id, { axis: a, off: undefined })} data-testid={`measure-axis-${a ?? 'L'}`}>
                {t}
              </button>
            ))}
          </span>
        </div>
      )}
      {hit.skew && <p className="text-xs text-amber-800">Kedua dinding tidak sejajar. Angka ini berlaku di letak garis ukurnya; tarik labelnya untuk mengukur di titik lain.</p>}
    </div>
  );
}

function Row({ row, no, base, tool, mobile }: { row: MeasureRow; no: number; base: MeasureRow | undefined; tool: MeasureTool; mobile: boolean }) {
  const { m, hit } = row;
  const on = tool.sel === m.id;
  const isBase = base?.m.id === m.id;
  return (
    <li className={`rounded-control border ${on ? 'border-[#141414]' : 'border-slate-200'} bg-white`} data-testid="measure-row">
      <div className="flex items-center gap-2 py-1 pl-1.5 pr-1">
        <button
          type="button"
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-control text-sm font-bold tabular-nums ${isBase ? 'bg-primary text-slate-900' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          disabled={!hit}
          aria-pressed={isBase}
          aria-label={`Jadikan ukuran ${no} patokan`}
          title={isBase ? 'Patokan perbandingan' : 'Jadikan patokan perbandingan'}
          onClick={() => tool.setBase(m.id)}
          data-testid="measure-base"
        >
          {no}
        </button>
        <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={on} disabled={!hit} onClick={() => tool.setSel(on ? null : m.id)} data-testid="measure-open">
          {hit ? (
            <>
              <span className="flex items-baseline justify-between gap-2">
                <b className="text-base tabular-nums leading-6 text-slate-900" data-testid="measure-len">{measureText(hit.len)}</b>
                {base?.hit && (isBase ? tool.rows.length > 1 && <span className="text-xs font-semibold text-slate-600">Patokan</span> : <Diff len={hit.len} base={base.hit.len} />)}
              </span>
              <span className="block truncate text-xs text-slate-600">{hit.a.name} ke {hit.b.name}</span>
              {(!mobile || on) && <span className="block text-xs tabular-nums text-slate-600" data-testid="measure-both">As {measureText(hit.as)} · Muka dalam {measureText(hit.inner)}</span>}
            </>
          ) : (
            <span className="text-xs text-slate-600">Objeknya sudah dihapus atau sedang disembunyikan.</span>
          )}
        </button>
        <button type="button" className={`${icon} text-slate-500 hover:bg-slate-100 hover:text-red-700`} aria-label={`Hapus ukuran ${no}`} title="Hapus ukuran" onClick={() => tool.remove(m.id)} data-testid="measure-del">
          <X className="h-4 w-4" />
        </button>
      </div>
      {on && hit && <Detail m={m} hit={hit} tool={tool} />}
    </li>
  );
}

export function MeasurePanel({ tool, mobile }: { tool: MeasureTool; mobile: boolean }) {
  const { rows, first } = tool;
  const [pos, setPos] = React.useState<{ x: number; y: number } | null>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const grab = React.useRef<{ id: number; dx: number; dy: number } | null>(null);
  // Ukuran baru atau yang diketuk di denah langsung terlihat di daftar.
  React.useEffect(() => {
    const i = rows.findIndex((r) => r.m.id === tool.sel);
    const [el, box] = [list.current?.children[i] as HTMLElement | undefined, list.current];
    if (!el || !box) return;
    if (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop;
  }, [tool.sel, rows]);
  const base = rows.find((r) => r.m.id === tool.base);
  const verb = mobile ? 'Ketuk' : 'Klik';
  const say = tool.said || (first ? `${first.name}. ${verb} objek kedua.` : `${verb} dinding atau kolom pertama.`);
  return (
    <div
      ref={root}
      className={`absolute flex flex-col overflow-hidden rounded-card border border-slate-300 bg-white text-slate-900 shadow-xl ${mobile ? 'inset-x-2 bottom-2 z-[61] max-h-[45%]' : 'z-[45] w-[21rem]'}`}
      style={mobile ? undefined : pos ? { left: pos.x, top: pos.y, maxHeight: `calc(100% - ${pos.y + 8}px)` } : { right: '4.25rem', bottom: '4rem', maxHeight: 'calc(100% - 14rem)' }}
      role="dialog"
      aria-label="Ukur jarak"
      data-sheet-keep=""
      data-testid="measure-panel"
    >
      <header
        className={`flex shrink-0 items-center gap-1 bg-[#141414] py-0.5 pl-3 pr-1.5 text-[#fff] ${mobile ? '' : 'cursor-move touch-none select-none'}`}
        onPointerDown={(e) => {
          if (mobile || e.button !== 0 || (e.target as Element).closest('button')) return;
          const r = root.current!.getBoundingClientRect();
          grab.current = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const [g, el] = [grab.current, root.current];
          const host = el?.offsetParent;
          if (!g || g.id !== e.pointerId || !el || !host) return;
          const h = host.getBoundingClientRect();
          const lim = (v: number, max: number) => Math.max(8, Math.min(v, Math.max(8, max)));
          setPos({ x: lim(toCssPx(e.clientX - g.dx - h.left), host.clientWidth - el.offsetWidth - 8), y: lim(toCssPx(e.clientY - g.dy - h.top), host.clientHeight - 120) });
        }}
        onPointerUp={() => (grab.current = null)}
        onPointerCancel={() => (grab.current = null)}
        data-testid="measure-head"
      >
        <Ruler className="mr-1 h-4 w-4 shrink-0 text-primary" aria-hidden />
        <h3 className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold">Ukur jarak</h3>
        <button type="button" className={`${icon} hover:bg-white/15`} aria-pressed={tool.shown} aria-label={tool.shown ? 'Sembunyikan ukuran saat panel ditutup' : 'Tampilkan ukuran saat panel ditutup'} title={tool.shown ? 'Ukuran tetap tampil di denah saat panel ditutup' : 'Ukuran disembunyikan saat panel ditutup'} onClick={() => tool.setShown(!tool.shown)} data-testid="measure-eye">
          {tool.shown ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
        <button type="button" className={`${icon} hover:bg-white/15`} aria-label="Tutup Ukur jarak" onClick={() => tool.setOpen(false)} data-testid="measure-close">
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <p className={`text-xs font-semibold ${tool.said ? 'text-amber-800' : 'text-slate-700'}`} role="status" data-testid="measure-hint">{say}</p>
        <div className="mt-1.5 flex items-center gap-2">
          <Ends value={tool.end} label="Ujung ukuran berikutnya" onChange={tool.setEnd} testId="measure-end" />
          <button type="button" className={`inline-flex min-h-[36px] min-w-0 items-center gap-1.5 rounded-control border px-2.5 text-xs font-semibold ${tool.hold ? 'border-[#141414] bg-[#141414] text-[#fff]' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'}`} aria-pressed={tool.hold} title="Objek pertama tetap terpilih, jadi beberapa sisi bisa diukur dari objek yang sama" onClick={() => tool.setHold(!tool.hold)} data-testid="measure-hold">
            <Pin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">Tahan objek</span>
          </button>
        </div>
        {tool.temp && <p className="mt-1.5 text-xs text-slate-600" data-testid="measure-temp">Denah terkunci: ukuran ini sementara dan tidak disimpan.</p>}
      </div>

      {rows.length > 0 && (
        <>
          <ul ref={list} className="relative flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain p-2" aria-label="Daftar ukuran">
            {rows.map((r, i) => (
              <Row key={r.m.id} row={r} no={i + 1} base={base} tool={tool} mobile={mobile} />
            ))}
          </ul>
          {rows.length > 1 && (
            <div className="shrink-0 border-t border-slate-200 px-2 py-1">
              <button type="button" className="inline-flex min-h-[36px] items-center gap-1.5 rounded-control px-2 text-xs font-semibold text-red-700 hover:bg-red-50" onClick={() => tool.remove(null)} data-testid="measure-clear">
                <Trash2 className="h-3.5 w-3.5" /> Hapus {rows.length} ukuran di lantai ini
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
