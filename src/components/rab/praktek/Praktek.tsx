'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { PRAKTEK } from './data';
import { Grid, lim, StageCtx, VH, VW, type Ctl, type Mod, type Mods, type Prak, type S, type Step } from './kit';

const KEY_NAME: Record<string, string> = { ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓' };
const comboParts = (k: string) => k.split('+').map((x) => KEY_NAME[x] ?? (x.length === 1 ? x.toUpperCase() : x));

/** Gambar mouse: tombol yang dipakai berwarna. */
function MouseArt({ use, down }: { use?: Step['m']; down: boolean }) {
  const on = down ? '#141414' : '#FAD000';
  const left = use === 'klik' || use === 'klik2' || use === 'seret' || use === 'pilih' || use === 'ketik';
  return (
    <svg viewBox="0 0 34 46" className="h-11 w-8 shrink-0" aria-hidden>
      <path d="M3 18v11a14 14 0 0 0 28 0V18z" fill="#fff" stroke="#52525b" strokeWidth="1.6" />
      <path d="M16 3.1A14 14 0 0 0 3 17h13z" fill={left ? on : '#fff'} stroke="#52525b" strokeWidth="1.6" />
      <path d="M18 3.1A14 14 0 0 1 31 17H18z" fill={use === 'kanan' ? on : '#fff'} stroke="#52525b" strokeWidth="1.6" />
      <rect x="14.2" y="6.500" width="5.600" height="9" rx="2.800" fill={use === 'gulir' ? on : '#fff'} stroke="#52525b" strokeWidth="1.4" />
      {use === 'seret' && <path d="M10 36h14M21 33l3 3-3 3M13 33l-3 3 3 3" fill="none" stroke="#52525b" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
      {use === 'gulir' && <path d="M17 26v12M14 29l3-3 3 3M14 35l3 3 3-3" fill="none" stroke="#52525b" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
const MOUSE_SAY: Record<NonNullable<Step['m']>, string> = { klik: 'Klik kiri', klik2: 'Klik dua kali', seret: 'Tahan klik kiri, lalu seret', gulir: 'Putar roda', kanan: 'Tahan klik kanan, lalu seret', ketik: 'Klik isian, lalu ketik', pilih: 'Klik pilihannya' };

function Cap({ k, on, want, onTap }: { k: string; on: boolean; want: boolean; onTap?: () => void }) {
  return (
    <button type="button" tabIndex={-1} onPointerDown={(e) => { e.preventDefault(); onTap?.(); }} aria-label={`Tombol ${k}`} data-prak-key={k}
      className={`grid h-9 min-w-9 select-none place-items-center rounded-md border px-2 text-xs font-bold transition-[transform,background-color] ${on ? 'translate-y-[2px] border-[#141414] bg-[#141414] text-[#fff]' : want ? 'border-[#b8860b] border-b-[3px] bg-[#FAD000] text-[#141414]' : 'border-slate-300 border-b-[3px] bg-white text-slate-700'}`}>
      {k}
    </button>
  );
}

function Control({ c, s, put, want }: { c: Ctl; s: S; put: (p: S) => void; want: boolean }) {
  const ring = want ? 'prak-want' : '';
  const [draft, setDraft] = useState<string | null>(null);
  if (c.t === 'pick')
    return (
      <div className={`flex flex-col gap-1.5 rounded-control ${ring}`} data-prak-ctl={c.k} role="radiogroup" aria-label={c.label}>
        <span className="text-xs font-semibold text-slate-600">{c.label}</span>
        <span className="flex flex-wrap gap-1.5">
          {c.opts.map(([v, t]) => (
            <button key={String(v)} type="button" role="radio" aria-checked={s[c.k] === v} data-prak-opt={String(v)} onClick={() => put({ [c.k]: v })}
              className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold ${s[c.k] === v ? 'border-transparent tab-on' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'}`}>{t}</button>
          ))}
        </span>
      </div>
    );
  if (c.t === 'tog')
    return (
      <button type="button" role="switch" aria-checked={!!s[c.k]} data-prak-ctl={c.k} onClick={() => put({ [c.k]: !s[c.k] })} className={`flex min-h-[40px] w-full items-center justify-between gap-3 rounded-control text-left text-sm font-semibold text-slate-900 ${ring}`}>
        {c.label}
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${s[c.k] ? 'bg-[#141414] dark:bg-[#FAD000]' : 'bg-slate-300'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-[#fff] shadow transition-[left] ${s[c.k] ? 'left-[22px]' : 'left-0.5'}`} /></span>
      </button>
    );
  if (c.t === 'btn') return <button type="button" data-prak-ctl={c.k} onClick={() => put(c.do(s))} className={`inline-flex min-h-[40px] items-center justify-center self-start rounded-control border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50 ${ring}`}>{c.label}</button>;
  if (c.t === 'text') return (
    <label className={`flex flex-col gap-1.5 text-xs font-semibold text-slate-600 ${ring}`}>{c.label}
      <input data-prak-ctl={c.k} type="text" value={String(s[c.k])} placeholder={c.hint} onChange={(e) => put({ [c.k]: e.target.value })} className="h-10 rounded-control border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 focus:border-primary focus:outline-none" />
    </label>
  );
  const commit = (raw: string) => { const v = Number(raw.replace(',', '.')); if (raw.trim() && Number.isFinite(v)) put({ [c.k]: lim(v, c.min, c.max) }); };
  return (
    <label className={`flex items-center justify-between gap-3 text-sm font-semibold text-slate-900 ${ring}`}>
      <span className="min-w-0 flex-1">{c.label}</span>
      <input type="range" tabIndex={-1} aria-hidden className="w-24 accent-[#141414] dark:accent-[#FAD000]" min={c.min} max={c.max} step={c.step} value={Number(s[c.k])} onChange={(e) => put({ [c.k]: Number(e.target.value) })} />
      <span className="flex items-center gap-1">
        <input data-prak-ctl={c.k} type="text" inputMode="decimal" value={draft ?? String(s[c.k]).replace('.', ',')} onChange={(e) => { setDraft(e.target.value); commit(e.target.value); }} onBlur={() => setDraft(null)} className="h-9 w-16 rounded-control border border-slate-300 bg-white px-2 text-right text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none" aria-label={c.label} />
        <span className="w-7 text-xs font-normal text-slate-600">{c.unit}</span>
      </span>
    </label>
  );
}

const NONE: Mods = { Shift: false, Ctrl: false, X: false };

export function Praktek({ id }: { id: string }) {
  const p = PRAKTEK[id];
  return p ? <Play key={id} p={p} /> : null;
}

function Play({ p }: { p: Prak }) {
  const [s, setS] = useState<S>(p.s);
  const [i, setI] = useState(0);
  const [tip, setTip] = useState('');
  const [mods, setMods] = useState<Mods>(NONE);
  const [down, setDown] = useState('');
  const [press, setPress] = useState(false);
  const [focus, setFocus] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const keyIn = useRef<HTMLInputElement>(null);
  const live = useRef({ s, i, mods });
  live.current = { s, i, mods };
  const step = p.t[i] as Step | undefined;

  const put = (patch: S) => {
    const next = { ...live.current.s, ...patch };
    let at = live.current.i;
    const before = at;
    while (at < p.t.length && p.t[at].ok(next)) at++;
    live.current = { ...live.current, s: next, i: at };
    setS(next);
    if (at !== before) setTip('');
    setI(at);
  };
  const putRef = useRef(put);
  putRef.current = put;
  const again = () => { live.current = { ...live.current, s: p.s, i: 0 }; setS(p.s); setI(0); setTip(''); setMods(NONE); };
  const holdMod = (m: Mod, on: boolean) => { const v = { ...live.current.mods, [m]: on }; live.current.mods = v; setMods(v); };

  /** Tombol yang dipakai praktek ini; tombol lain tetap milik halaman. */
  const combos = useMemo(() => p.keys ?? {}, [p]);
  const runKey = (combo: string) => { const f = combos[combo]; if (f) putRef.current(f(live.current.s)); };
  useEffect(() => {
    if (!focus) return;
    const name = (e: KeyboardEvent) => `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.key.length === 1 ? e.key.toLowerCase() : e.key}`;
    const dn = (e: KeyboardEvent) => {
      if (document.activeElement !== keyIn.current || e.key === 'Tab' || e.key === 'Escape') return;
      if (e.key === 'Shift') holdMod('Shift', true);
      if (e.key === 'Control' || e.key === 'Meta') holdMod('Ctrl', true);
      if (e.key.toLowerCase() === 'x' && !e.ctrlKey) holdMod('X', true);
      setDown(e.key.length === 1 ? e.key.toUpperCase() : KEY_NAME[e.key] ?? e.key);
      e.stopPropagation();
      if (combos[name(e)]) { e.preventDefault(); runKey(name(e)); } else if (/^Arrow| /.test(e.key)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Shift') holdMod('Shift', false);
      if (e.key === 'Control' || e.key === 'Meta') holdMod('Ctrl', false);
      if (e.key.toLowerCase() === 'x') holdMod('X', false);
      setDown('');
    };
    window.addEventListener('keydown', dn, true);
    window.addEventListener('keyup', up, true);
    return () => { window.removeEventListener('keydown', dn, true); window.removeEventListener('keyup', up, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, combos]);

  // Roda mouse: hanya bila praktek ini memakainya. Halaman tidak ikut bergulir.
  useEffect(() => {
    const el = svg.current;
    const f = p.wheel;
    if (!el || !f) return;
    const on = (e: WheelEvent) => { e.preventDefault(); e.stopPropagation(); putRef.current(f(live.current.s, e.deltaY < 0, e.ctrlKey || e.metaKey || live.current.mods.Ctrl)); };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, [p]);

  const pt = (e: { clientX: number; clientY: number }): [number, number] => { const b = svg.current!.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * VW, ((e.clientY - b.top) / b.height) * VH]; };
  const lastTap = useRef({ id: '', t: 0 });
  const hit: React.ContextType<typeof StageCtx>['hit'] = (e, hid, o) => {
    e.stopPropagation();
    if (e.pointerType !== 'touch') e.preventDefault();
    keyIn.current?.focus({ preventScroll: true });
    const m = (): Mods => ({ ...live.current.mods, Shift: live.current.mods.Shift || e.shiftKey, Ctrl: live.current.mods.Ctrl || e.ctrlKey || e.metaKey });
    const need = p.t[live.current.i];
    const miss = need?.on === hid ? (need.mod || []).filter((x) => !m()[x]) : [];
    if (miss.length) setTip(`Tahan tombol ${miss.join(' + ')} dulu. Tanpa keyboard, ketuk tombol ${miss.join(' + ')} di bawah gambar.`);
    setPress(true);
    const [x0, y0] = pt(e);
    let moved = false;
    const svgEl = svg.current!;
    svgEl.setPointerCapture?.(e.pointerId);
    const mv = (q: PointerEvent) => {
      const [x, y] = pt(q);
      if (!moved && Math.hypot(x - x0, y - y0) < 2.5) return;
      moved = true;
      if (o.at) putRef.current(o.at(lim((o.x ?? 0) + x - x0, 0, VW), lim((o.y ?? 0) + y - y0, 0, VH), live.current.s, m()));
    };
    const up = () => {
      svgEl.removeEventListener('pointermove', mv);
      svgEl.removeEventListener('pointerup', up);
      svgEl.removeEventListener('pointercancel', up);
      setPress(false);
      if (moved) return;
      const now = Date.now();
      const twice = lastTap.current.id === hid && now - lastTap.current.t < 450;
      lastTap.current = { id: hid, t: now };
      if (twice && o.dbl) putRef.current(o.dbl(live.current.s)); else if (o.do) putRef.current(o.do(live.current.s, m()));
    };
    svgEl.addEventListener('pointermove', mv);
    svgEl.addEventListener('pointerup', up);
    svgEl.addEventListener('pointercancel', up);
  };

  const caps = step ? [...(step.mod || []), ...(step.key ? comboParts(step.key) : [])] : [];
  const isMod = (k: string): k is Mod => k === 'Shift' || k === 'Ctrl' || k === 'X';
  const wantCtl = (c: Ctl) => step?.on === c.k;
  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-300 bg-white p-3" data-testid="praktek" data-step={i} data-total={p.t.length}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-900">Praktek</h4>
        <button type="button" onClick={again} className="inline-flex min-h-[32px] items-center gap-1.5 rounded-control px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100" data-testid="praktek-ulang"><RotateCcw className="h-3.5 w-3.5" aria-hidden /> Ulangi</button>
      </div>
      <ol className="flex flex-col gap-1.5">
        {p.t.map((t, n) => (
          <li key={t.say} className={`flex items-start gap-2 text-sm leading-snug ${n === i ? 'font-semibold text-slate-900' : n < i ? 'text-slate-500' : 'text-slate-600'}`} aria-current={n === i ? 'step' : undefined}>
            <span className={`mt-px grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full text-[0.625rem] font-bold ${n < i ? 'bg-emerald-600 text-[#fff]' : n === i ? 'tab-on' : 'bg-slate-200 text-slate-700'}`}>{n < i ? <Check className="h-3 w-3" aria-label="Selesai" /> : n + 1}</span>
            <span>{t.say}</span>
          </li>
        ))}
      </ol>
      <div className={`relative overflow-hidden rounded-control border-[1.5px] ${focus ? 'border-[#b8860b]' : 'border-slate-300'}`}>
        <input ref={keyIn} readOnly inputMode="none" aria-label="Keyboard untuk praktek" className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0" onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); live.current.mods = NONE; setMods(NONE); }} data-testid="praktek-key" />
        <svg ref={svg} viewBox={`0 0 ${VW} ${VH}`} className="block w-full touch-none select-none" style={{ background: '#fff', fontFamily: 'inherit' }} role="img" aria-label="Gambar praktek" data-testid="praktek-stage"
          onPointerDown={() => keyIn.current?.focus({ preventScroll: true })} onContextMenu={(e) => e.preventDefault()}>
          <Grid />
          <StageCtx.Provider value={{ s, live: true, target: step?.on, hit }}>{p.v(s)}</StageCtx.Provider>
        </svg>
        {p.r && <p className="border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold tabular-nums text-slate-900" data-testid="praktek-hasil" aria-live="polite">{p.r(s)}</p>}
      </div>
      {p.c && <div className="flex flex-col gap-2.5">{p.c.map((c) => <Control key={c.k} c={c} s={s} put={put} want={wantCtl(c)} />)}</div>}
      <div className="flex min-h-[52px] items-center gap-3 rounded-control bg-slate-100 px-3 py-1.5" data-testid="praktek-input">
        {step ? (
          <>
            {step.m && <MouseArt use={step.m} down={press} />}
            {caps.map((k) => <Cap key={k} k={k} want on={isMod(k) ? mods[k] : down === k} onTap={() => (isMod(k) && !step.key ? holdMod(k, !live.current.mods[k]) : step.key && runKey(step.key))} />)}
            <span className="text-xs leading-snug text-slate-700">
              {[caps.length ? (step.key ? `Tekan ${comboParts(step.key).join(' + ')}` : `Tahan ${caps.join(' + ')}`) : '', step.m ? MOUSE_SAY[step.m] : ''].filter(Boolean).join(', ')}
              {step.key && !focus ? '. Klik gambarnya dulu.' : ''}
            </span>
          </>
        ) : (
          <span className="flex items-center gap-2 text-sm font-semibold text-emerald-700" role="status" data-testid="praktek-selesai"><Check className="h-4 w-4" aria-hidden /> Selesai. Anda tetap bisa mencobanya bebas.</span>
        )}
      </div>
      {tip && <p className="text-xs font-semibold text-red-700" role="status">{tip}</p>}
      <p className="text-xs text-slate-600">Ini hanya latihan. Denah Anda tidak berubah.</p>
    </section>
  );
}

/** Gambar penjelas: semua ragam yang dijelaskan artikel. */
export function PustakaFigs({ id }: { id: string }) {
  const p = PRAKTEK[id];
  if (!p?.fig) return null;
  let list: [string, S][];
  if (typeof p.fig === 'string') { const c = p.c?.find((x) => x.k === p.fig); list = c?.t === 'pick' ? c.opts.map(([v, t]) => [t, { [c.k]: v }]) : []; } else list = p.fig;
  return (
    <section className="flex flex-col gap-2" data-testid="pustaka-figs">
      <h4 className="text-sm font-bold text-slate-900">Gambar</h4>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
        {list.map(([t, patch]) => (
          <li key={t} className="flex flex-col overflow-hidden rounded-control border border-slate-200 bg-white">
            <svg viewBox={`0 0 ${VW} ${VH}`} className="block w-full" style={{ background: '#fff' }} role="img" aria-label={t}><StageCtx.Provider value={{ s: { ...p.s, ...patch }, live: false, hit: () => undefined }}>{p.v({ ...p.s, ...patch })}</StageCtx.Provider></svg>
            <span className="border-t border-slate-200 px-2 py-1.5 text-xs font-semibold leading-snug text-slate-900">{t}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
