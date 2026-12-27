'use client';
/**
 * 27 Des: susunan tangga dari bawah ke atas sebagai antrean kartu (seperti daftar lagu): tahan pegangan lalu seret untuk
 * menukar urutan, atau pakai panah. Tiap kartu = satu rangkaian anak tangga atau satu bordes.
 */
import React from 'react';
import { ArrowDown, ArrowUp, CornerUpLeft, CornerUpRight, GripVertical, MoveUp, Plus, Trash2, Undo2, Redo2 } from 'lucide-react';
import { rabUid } from '@/lib/rab/rabId';
import { autoSegments, moveRun, STAIR_PRESET_LABEL, stairShape, type StairGeometry, type StairPreset } from '@/lib/rab/rabStairs';
import type { RabStair, RabStairSegment } from '@/types/rab';
import { DraftNumber } from './RabUi';

const field =
  'h-9 w-full min-w-0 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-right text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const icon = 'grid h-8 w-8 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 [&_svg]:h-4 [&_svg]:w-4';
const seg = (on: boolean) => `inline-flex min-h-[32px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-[7px] px-1.5 text-xs font-semibold disabled:cursor-default [&_svg]:h-3.5 [&_svg]:w-3.5 ${on ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:text-slate-900'}`;
const add = 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-control border-[1.5px] border-dashed border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:border-primary hover:bg-primary/10 [&_svg]:h-4 [&_svg]:w-4';

const TURNS: [number, string, React.ReactNode][] = [
  [-180, 'Balik kiri', <Undo2 key="a" />],
  [-90, 'Kiri', <CornerUpLeft key="b" />],
  [0, 'Lurus', <MoveUp key="c" />],
  [90, 'Kanan', <CornerUpRight key="d" />],
  [180, 'Balik kanan', <Redo2 key="e" />],
];

/** Gambar kecil bentuk tangga dilihat dari atas. */
const SHAPE: Record<StairPreset, React.ReactNode> = {
  LURUS: <path d="M14 4h12v32H14zM14 10h12M14 16h12M14 22h12M14 28h12" />,
  L_BORDES: <path d="M6 14h10v22H6zM6 4h10v10H6zM16 4h18v10H16M6 20h10M6 26h10M6 31h10M21 4v10M26 4v10M30 4v10" />,
  L_WINDER: <path d="M6 14h10v22H6zM6 4h10v10H6zM16 4h18v10H16M16 14L6 4M16 14L6 9M16 14L11 4M6 20h10M6 26h10M6 31h10M21 4v10M26 4v10" />,
  U_BORDES: <path d="M6 14h13v22H6zM21 14h13v22H21zM6 4h28v10H6zM6 20h13M6 26h13M6 31h13M21 20h13M21 26h13M21 31h13" />,
};

export function StairRuns({ st, g, readOnly, view, onPatch }: { st: RabStair; g: StairGeometry; readOnly: boolean; /** Tangga tampilan: urutan, jenis, dan jumlah anak tangga saja yang bisa diubah. */ view: boolean; onPatch: (p: Partial<RabStair>) => void }) {
  const lock = readOnly || view;
  const segs = st.segments || [];
  const [drag, setDrag] = React.useState<{ from: number; to: number; dy: number; y: number } | null>(null);
  const box = React.useRef<HTMLOListElement>(null);
  // Selama diseret semua kartu diringkas menjadi satu baris; gulir panelnya disesuaikan supaya kartunya tetap di bawah jari.
  const from = drag ? drag.from : -1;
  const startY = drag?.y || 0;
  const wasDrag = React.useRef(-1);
  React.useLayoutEffect(() => {
    const el = box.current?.children[from >= 0 ? from : wasDrag.current] as HTMLElement | undefined;
    if (from >= 0 && el) {
      let sc = el.parentElement;
      while (sc && !(sc.scrollHeight > sc.clientHeight && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      const r = el.getBoundingClientRect();
      if (sc) sc.scrollTop += ((r.top + r.height / 2 - startY) * el.offsetHeight) / (r.height || 1);
    } else if (el) el.scrollIntoView({ block: 'nearest' });
    wasDrag.current = -1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);
  const put = (i: number, p: Partial<RabStairSegment>) => onPatch({ segments: segs.map((s, k) => (k === i ? { ...s, ...p } : s)) });
  const go = (from: number, to: number) => from !== to && to >= 0 && to < segs.length && onPatch({ segments: moveRun(segs, from, to) });
  const push = (kind: RabStairSegment['kind']) => {
    const list = [...segs];
    const last = list[list.length - 1];
    if (last) list[list.length - 1] = { ...last, turn: last.turn ?? 90 };
    // Bordes yang menyambung bordes lain bawaannya datar: keduanya jadi satu lantai.
    list.push(kind === 'FLIGHT' ? { id: rabUid(), kind, steps: 4 } : { id: rabUid(), kind, ...(last?.kind === 'BORDES' ? { flat: true } : {}) });
    onPatch({ segments: list });
  };
  const shape = stairShape(segs);
  // Tinggi pijakan (cm) di awal dan akhir tiap kartu.
  const ends = React.useMemo(() => {
    let lv = 0;
    return segs.map((s, i) => {
      const from = lv;
      const prev = segs[i - 1];
      if (prev?.kind === 'FLIGHT' && prev.turn) {
        const a = Math.abs(prev.turn);
        if (s.kind === 'FLIGHT' && a <= 150) lv += Math.max(2, Math.round(a / 30));
        else if (a > 150) lv += 1;
      }
      if (s.kind === 'FLIGHT') lv += view ? Math.max(0, s.steps ?? 1) : Math.max(1, s.steps ?? 1);
      else if (!s.flat || !lv) lv += 1;
      return [from, lv].map((v) => Math.round(v * g.riser * 100));
    });
  }, [segs, g.riser, view]);

  return (
    <div className="flex flex-col gap-3" data-testid="stair-runs">
      {!lock && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-slate-600">Bentuk tangga (jumlah anak tangga dihitung otomatis)</span>
          <div className="grid grid-cols-4 gap-1.5">
            {(Object.keys(STAIR_PRESET_LABEL) as StairPreset[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={shape === k}
                onClick={() => onPatch({ segments: autoSegments(st.height, st.width, k) })}
                className={`flex min-w-0 flex-col items-center gap-1 rounded-control border-[1.5px] px-1 py-1.5 text-xs font-semibold leading-tight ${shape === k ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}`}
                data-testid={`stair-preset-${k}`}
              >
                <svg viewBox="0 0 40 40" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" aria-hidden>
                  {SHAPE[k]}
                </svg>
                {STAIR_PRESET_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-bold text-slate-900">Urutan dari bawah ke atas</span>
        {!readOnly && segs.length > 1 && <span className="text-xs text-slate-500">Seret pegangan untuk menukar</span>}
      </div>
      <ol ref={box} className="flex flex-col gap-2">
        {segs.map((s, i) => {
          const fl = s.kind === 'FLIGHT';
          const last = i === segs.length - 1;
          const turn = Number(s.turn) || 0;
          const me = drag?.from === i;
          const target = !!drag && drag.to === i && !me;
          return (
            <li
              key={s.id}
              className={`relative rounded-card border-[1.5px] bg-white p-2.5 ${me ? 'z-10 border-primary shadow-lg' : 'border-slate-200'}`}
              style={me ? { transform: `translateY(${drag.dy}px)` } : undefined}
              data-testid="stair-run"
              data-kind={s.kind}
            >
              {target && <span className={`absolute inset-x-0 h-1 rounded-full bg-primary ${drag.to < drag.from ? '-top-[7px]' : '-bottom-[7px]'}`} aria-hidden />}
              <div className="flex items-center gap-1.5">
                {!readOnly && (
                  <span
                    className="grid h-9 w-7 shrink-0 cursor-grab touch-none place-items-center rounded-control text-slate-400 hover:bg-slate-100 hover:text-slate-700 active:cursor-grabbing [&_svg]:h-4 [&_svg]:w-4"
                    title="Seret untuk menukar urutan"
                    data-testid="stair-run-grip"
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDrag({ from: i, to: i, dy: 0, y: e.clientY });
                    }}
                    onPointerMove={(e) => {
                      if (!drag) return;
                      const li = [...(box.current?.children || [])] as HTMLElement[];
                      const mine = li[drag.from];
                      const k = mine ? mine.getBoundingClientRect().height / (mine.offsetHeight || 1) || 1 : 1;
                      const dy = (e.clientY - drag.y) / k;
                      const mid = mine ? mine.offsetTop + mine.offsetHeight / 2 + dy : 0;
                      // Tujuan = kartu yang tengahnya sudah dilewati.
                      let to = drag.from;
                      li.forEach((el, n) => {
                        const c = el.offsetTop + el.offsetHeight / 2;
                        if (n < drag.from && mid < c) to = Math.min(to, n);
                        if (n > drag.from && mid > c) to = Math.max(to, n);
                      });
                      setDrag({ ...drag, dy, to });
                    }}
                    onPointerUp={() => {
                      if (!drag) return;
                      wasDrag.current = drag.to;
                      go(drag.from, drag.to);
                      setDrag(null);
                    }}
                    onPointerCancel={() => setDrag(null)}
                  >
                    <GripVertical />
                  </span>
                )}
                <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-[#fdf0c4] px-1 text-xs font-bold tabular-nums text-[#6b4f00]">{i + 1}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-bold text-slate-900">{fl ? `${s.steps ?? 1} anak tangga` : s.flat ? 'Bordes datar' : 'Bordes'}</span>
                  <span className="truncate text-xs tabular-nums text-slate-500" data-testid="stair-run-level">
                    {ends[i][0] === ends[i][1] ? `Tinggi ${ends[i][1]} cm` : `Naik ${ends[i][0]} ke ${ends[i][1]} cm`}
                  </span>
                </span>
                {!readOnly && (
                  <span className="flex shrink-0">
                    <button type="button" className={icon} disabled={i === 0} aria-label={`Naikkan urutan ${i + 1}`} title="Pindah ke atas daftar" onClick={() => go(i, i - 1)} data-testid="stair-run-up">
                      <ArrowUp />
                    </button>
                    <button type="button" className={icon} disabled={last} aria-label={`Turunkan urutan ${i + 1}`} title="Pindah ke bawah daftar" onClick={() => go(i, i + 1)} data-testid="stair-run-down">
                      <ArrowDown />
                    </button>
                    {!view && (
                    <button type="button" className={`${icon} hover:!bg-red-50 hover:!text-red-700`} disabled={segs.length < 2} aria-label={`Hapus rangkaian ${i + 1}`} title="Hapus" onClick={() => onPatch({ segments: segs.filter((_, k) => k !== i) })} data-testid="stair-run-del">
                      <Trash2 />
                    </button>
                    )}
                  </span>
                )}
              </div>

              {!drag && !readOnly && (
                <div className="mt-2 flex rounded-control bg-slate-100 p-0.5" role="radiogroup" aria-label={`Jenis rangkaian ${i + 1}`}>
                  {(
                    [
                      ['Anak tangga', fl, { kind: 'FLIGHT', steps: s.steps ?? 4, flat: undefined, length: undefined }],
                      ['Bordes naik', !fl && !s.flat, { kind: 'BORDES', flat: undefined }],
                      ['Bordes datar', !fl && !!s.flat, { kind: 'BORDES', flat: true }],
                    ] as [string, boolean, Partial<RabStairSegment>][]
                  ).map(([t, on, p]) => (
                    <button key={t} type="button" role="radio" aria-checked={on} disabled={i === 0 && t === 'Bordes datar'} className={`${seg(on)} disabled:opacity-40`} title={t === 'Bordes naik' ? 'Bordes menjadi satu anak tangga: naik satu optrede dari pijakan sebelumnya' : t === 'Bordes datar' ? 'Setinggi pijakan sebelumnya' : undefined} onClick={() => !on && put(i, p)} data-testid={`stair-run-${t === 'Anak tangga' ? 'flight' : t === 'Bordes naik' ? 'rise' : 'flat'}`}>
                      {t}
                    </button>
                  ))}
                </div>
              )}

              {!drag && <div className={`mt-2 grid gap-2 ${fl ? 'grid-cols-3' : 'grid-cols-2'}`}>
                {fl && (
                  <label className={lbl}>
                    Jumlah
                    <DraftNumber value={s.steps ?? 1} disabled={readOnly} onCommit={(v) => put(i, { steps: Math.max(view ? 0 : 1, Math.round(v)) })} className={field} aria-label={`Jumlah anak tangga ${i + 1}`} />
                  </label>
                )}
                <label className={lbl}>
                  {fl ? 'Injakan (m)' : 'Panjang (m)'}
                  <DraftNumber
                    value={fl ? s.tread ?? g.goings[0] ?? 0.28 : s.length ?? s.width ?? st.width}
                    decimals={2}
                    disabled={lock}
                    onCommit={(v) => put(i, fl ? { tread: v > 0 ? v : undefined } : { length: v > 0 ? v : undefined })}
                    className={field}
                    aria-label={fl ? `P anak tangga ${i + 1}` : `Panjang bordes ${i + 1}`}
                  />
                </label>
                <label className={lbl}>
                  Lebar (m)
                  <DraftNumber value={s.width ?? st.width} decimals={2} disabled={lock} onCommit={(v) => put(i, { width: v > 0 && v !== st.width ? v : undefined })} className={field} aria-label={`L rangkaian ${i + 1}`} />
                </label>
              </div>}

              {!drag && !last && (
                <div className="mt-2 flex flex-col gap-1">
                  <span className="text-xs font-semibold text-slate-600">Belok setelah ini</span>
                  <div className="flex items-center gap-1.5">
                    <div className="flex min-w-0 flex-1 rounded-control bg-slate-100 p-0.5" role="radiogroup" aria-label={`Belok setelah rangkaian ${i + 1}`}>
                      {TURNS.map(([v, t, ic]) => (
                        <button key={v} type="button" role="radio" aria-checked={turn === v} aria-label={t} title={v ? `${t} ${Math.abs(v)}°` : t} disabled={lock} className={seg(turn === v)} onClick={() => put(i, { turn: v || undefined })} data-testid={`stair-turn-${v}`}>
                          {ic}
                        </button>
                      ))}
                    </div>
                    <span className="relative w-16 shrink-0">
                      <DraftNumber value={turn} disabled={lock} onCommit={(v) => put(i, { turn: v ? Math.max(-180, Math.min(180, v)) : undefined })} className={`${field} pr-5`} aria-label={`Derajat belok setelah rangkaian ${i + 1}`} title="Minus = kiri" />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-500">°</span>
                    </span>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!lock && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={add} onClick={() => push('FLIGHT')} data-testid="stair-add-flight">
            <Plus /> Anak tangga
          </button>
          <button type="button" className={add} onClick={() => push('BORDES')} data-testid="stair-add-bordes">
            <Plus /> Bordes
          </button>
        </div>
      )}
      {view ? (
        <p className="text-xs font-semibold text-sky-800" data-testid="stair-view-hint">
          Tangga tampilan: urutan, jenis bordes, arah naik, putaran, jumlah anak tangga (boleh 0, winder tetap), dan posisi X/Y bisa diubah. Ukuran dan belokannya mengikuti saat disalin.
        </p>
      ) : (
        <p className="text-xs text-slate-500">Dua rangkaian anak tangga yang langsung berbelok tanpa bordes disambung anak tangga diagonal (winder). Balik 180° = tangga U.</p>
      )}
    </div>
  );
}
