'use client';

/** Pustaka: penjelasan semua fitur & logika Editor DWG. Di panel samping (daftar → artikel) atau layar penuh (daftar + artikel). */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, ChevronRight, Expand, LocateFixed, Search, X } from 'lucide-react';
import { findPustaka, PUSTAKA, PUSTAKA_CATS, type Pustaka, type PustakaCat } from '@/lib/rab/rabPustaka';
import type { SearchGo } from '@/lib/rab/rabSearch';
import { Keys } from './HelpPanel';

/** Diingat selama editor terbuka: kata pencarian & kelompok yang sedang dibuka. */
let lastQ = '';
let lastCat: PustakaCat | null = null;

const byId = new Map(PUSTAKA.map((p) => [p.id, p]));
const catLabel = (c: PustakaCat) => PUSTAKA_CATS.find((x) => x.id === c)?.label ?? '';
const ofCat = (c: PustakaCat) => PUSTAKA.filter((p) => p.cat === c);

/** *Nama tombol* menjadi tebal. */
const rich = (s: string) => s.split(/\*([^*]+)\*/).map((t, i) => (i % 2 ? <b key={i} className="font-semibold text-slate-900">{t}</b> : t));

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-sm font-bold text-slate-900">{title}</h4>
      {children}
    </section>
  );
}
const Dots = ({ rows }: { rows: string[] }) => (
  <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-slate-400">
    {rows.map((r) => <li key={r}>{rich(r)}</li>)}
  </ul>
);

function Article({ p, onOpen, onGo }: { p: Pustaka; onOpen: (id: string) => void; onGo: (go: SearchGo) => void }) {
  const mates = ofCat(p.cat);
  const next = mates[mates.indexOf(p) + 1];
  return (
    <article className="flex max-w-[42rem] flex-col gap-5 text-sm leading-relaxed text-slate-700" data-testid="pustaka-article">
      <header className="flex flex-col gap-2">
        <h3 className="text-lg font-bold leading-snug text-slate-900" tabIndex={-1} data-pustaka-title="">{p.title}</h3>
        <p>{rich(p.sum)}</p>
        {p.go && (
          <button type="button" className="mt-1 inline-flex min-h-[44px] items-center gap-2 self-start rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50" onClick={() => onGo(p.go!)} data-testid="pustaka-go">
            <LocateFixed className="h-4 w-4" aria-hidden /> Tunjukkan di editor
          </button>
        )}
      </header>
      {p.how && (
        <Part title="Cara memakai">
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 marker:font-semibold marker:text-slate-500">
            {p.how.map((r) => <li key={r}>{rich(r)}</li>)}
          </ol>
        </Part>
      )}
      {p.logic && <Part title="Cara kerjanya"><Dots rows={p.logic} /></Part>}
      {p.calc && (
        <Part title="Rumus">
          <ul className="flex flex-col gap-2 rounded-card bg-slate-100 px-3 py-2.5 text-slate-900">
            {p.calc.map((r) => <li key={r} className={/^Contoh/.test(r) ? 'text-slate-600' : 'font-semibold'}>{r}</li>)}
          </ul>
        </Part>
      )}
      {p.num && (
        <Part title="Bawaan dan batas">
          <dl className="divide-y divide-slate-200 border-y border-slate-200">
            {p.num.map(([a, b]) => (
              <div key={a} className="flex items-baseline justify-between gap-4 py-1.5">
                <dt>{a}</dt>
                <dd className="text-right font-semibold tabular-nums text-slate-900">{b}</dd>
              </div>
            ))}
          </dl>
        </Part>
      )}
      {p.keys && (
        <Part title="Tombol pintas">
          <ul className="flex flex-col gap-2">
            {p.keys.map(([k, t]) => (
              <li key={k.join() + t} className="flex flex-wrap items-center justify-between gap-x-4"><span>{t}</span><Keys list={k} /></li>
            ))}
          </ul>
        </Part>
      )}
      {p.rab && <Part title="Pengaruh ke RAB"><p>{rich(p.rab)}</p></Part>}
      {p.note && <Part title="Perlu diingat"><Dots rows={p.note} /></Part>}
      {p.rel && (
        <Part title="Terkait">
          <div className="flex flex-wrap gap-2">
            {p.rel.map((id) => (
              <button key={id} type="button" className="min-h-[36px] rounded-control border border-slate-200 bg-white px-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50" onClick={() => onOpen(id)} data-testid="pustaka-rel">
                {byId.get(id)?.title}
              </button>
            ))}
          </div>
        </Part>
      )}
      {next && (
        <button type="button" className="flex min-h-[44px] items-center justify-between gap-3 border-t border-slate-200 pt-3 text-left font-semibold text-slate-900 hover:underline" onClick={() => onOpen(next.id)} data-testid="pustaka-next">
          <span>Berikutnya: {next.title}</span> <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
        </button>
      )}
    </article>
  );
}

function Row({ p, on, sub, onOpen }: { p: Pustaka; on: boolean; sub?: string; onOpen: (id: string) => void }) {
  return (
    <li>
      <button type="button" className={`flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left ${on ? 'bg-primary/20' : 'hover:bg-slate-50'}`} aria-current={on || undefined} onClick={() => onOpen(p.id)} data-testid="pustaka-row">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold leading-snug text-slate-900">{p.title}</span>
          {sub && <span className="block text-xs text-slate-600">{sub}</span>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
      </button>
    </li>
  );
}

function Index({ id, onOpen }: { id: string | null; onOpen: (id: string) => void }) {
  const [q, setQ] = useState(lastQ);
  const [cat, setCat] = useState<PustakaCat | null>(() => (id ? byId.get(id)?.cat ?? lastCat : lastCat));
  const hits = useMemo(() => findPustaka(q), [q]);
  // Artikel dari kelompok lain dibuka (Terkait): kelompoknya ikut terbuka.
  useEffect(() => {
    const c = id && byId.get(id)?.cat;
    if (c) setCat((lastCat = c));
  }, [id]);
  const put = (v: string) => setQ((lastQ = v));
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          value={q}
          onChange={(e) => put(e.target.value)}
          placeholder="Cari fitur, aturan, atau rumus…"
          aria-label="Cari di Pustaka"
          className="h-11 w-full rounded-control border border-slate-300 bg-white pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          data-testid="pustaka-q"
        />
        {q && (
          <button type="button" className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-control text-slate-500 hover:bg-slate-100" onClick={() => put('')} aria-label="Kosongkan pencarian">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {q.trim() ? (
        hits.length ? (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white" aria-label="Hasil pencarian">
            {hits.map((p) => <Row key={p.id} p={p} on={p.id === id} sub={catLabel(p.cat)} onOpen={onOpen} />)}
          </ul>
        ) : (
          <p className="text-sm text-slate-600" data-testid="pustaka-empty">Tidak ada penjelasan yang cocok dengan &quot;{q}&quot;. Coba kata yang lebih pendek.</p>
        )
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-card border border-slate-200 bg-white">
          {PUSTAKA_CATS.map((c) => {
            const rows = ofCat(c.id);
            const open = cat === c.id;
            return (
              <section key={c.id}>
                <button type="button" className="flex min-h-[44px] w-full items-center gap-2 px-3 text-left hover:bg-slate-50" aria-expanded={open} onClick={() => setCat((lastCat = open ? null : c.id))} data-testid={`pustaka-cat-${c.id}`}>
                  <span className="flex-1 text-sm font-bold text-slate-900">{c.label}</span>
                  <span className="text-xs tabular-nums text-slate-600">{rows.length}</span>
                  <ChevronDown className={`h-4 w-4 text-slate-500 ${open ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                {open && <ul className="divide-y divide-slate-100 border-t border-slate-200 bg-slate-50 pl-2">{rows.map((p) => <Row key={p.id} p={p} on={p.id === id} onOpen={onOpen} />)}</ul>}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Wide({ id, onOpen, onGo, onClose }: { id: string | null; onOpen: (id: string) => void; onGo: (go: SearchGo) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const read = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    // Tombol pintas editor di baliknya (panah, X, K, Esc) tidak boleh ikut jalan.
    const key = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>('button, input')];
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      if (document.activeElement === edge || !box.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? all[all.length - 1] : all[0])?.focus();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    read.current?.scrollTo(0, 0);
  }, [id]);
  const p = id ? byId.get(id) : undefined;
  return createPortal(
    <div ref={box} tabIndex={-1} className="fixed inset-0 z-[80] flex flex-col bg-slate-50 outline-none" role="dialog" aria-modal="true" aria-label="Pustaka Editor DWG" data-testid="pustaka-wide">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <BookOpen className="h-5 w-5 text-slate-700" aria-hidden />
        <h2 className="flex-1 text-base font-bold text-slate-900">Pustaka Editor DWG</h2>
        <button type="button" className="inline-flex min-h-[40px] items-center gap-2 rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50" onClick={onClose} data-testid="pustaka-wide-close"><X className="h-4 w-4" aria-hidden /> Tutup</button>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav className="w-[21rem] shrink-0 overflow-y-auto border-r border-slate-200 p-3" aria-label="Daftar isi Pustaka"><Index id={id} onOpen={onOpen} /></nav>
        <div ref={read} className="min-w-0 flex-1 overflow-y-auto bg-white px-8 py-6">
          {p ? <Article p={p} onOpen={onOpen} onGo={onGo} /> : <p className="max-w-[42rem] text-sm leading-relaxed text-slate-600">Pilih topik di sebelah kiri. Tiap topik menjelaskan cara memakai, cara kerja sistem, rumus, serta nilai bawaannya.</p>}
        </div>
      </div>
    </div>,
    document.body
  );
}

export function PustakaPanel({ id, onId, onGo, mobile }: { /** Artikel yang terbuka; null = daftar isi. */ id: string | null; onId: (id: string | null) => void; onGo: (go: SearchGo) => void; mobile: boolean }) {
  const [wide, setWide] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const p = id ? byId.get(id) : undefined;
  useEffect(() => {
    if (id) lastCat = byId.get(id)?.cat ?? lastCat;
    top.current?.scrollIntoView({ block: 'start' });
  }, [id]);
  const go = (g: SearchGo) => {
    setWide(false);
    onGo(g);
  };
  return (
    <div className="flex scroll-mt-3 flex-col gap-3" ref={top} data-testid="pustaka-panel">
      <div className="flex min-h-[40px] items-center justify-between gap-2">
        {p ? (
          <button type="button" className="inline-flex min-h-[40px] items-center gap-2 rounded-control pr-2 text-sm font-semibold text-slate-900 hover:underline" onClick={() => onId(null)} data-testid="pustaka-back"><ArrowLeft className="h-4 w-4" aria-hidden /> Daftar isi</button>
        ) : (
          <p className="text-xs leading-relaxed text-slate-600">{PUSTAKA.length} topik: cara memakai, cara kerja, dan rumusnya.</p>
        )}
        {!mobile && (
          <button type="button" className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50" onClick={() => setWide(true)} data-testid="pustaka-wide-open"><Expand className="h-4 w-4" aria-hidden /> Layar penuh</button>
        )}
      </div>
      {wide ? null : p ? <Article p={p} onOpen={onId} onGo={go} /> : <Index id={null} onOpen={onId} />}
      {wide && <Wide id={id} onOpen={onId} onGo={go} onClose={() => setWide(false)} />}
    </div>
  );
}
