'use client';

/** Pustaka: penjelasan semua fitur & logika Editor DWG. Di panel samping (daftar → artikel) atau layar penuh (daftar + artikel). */
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, BookOpen, Box, BrickWall, Calculator, ChevronDown, ChevronRight, Columns3, DoorOpen, Droplets, Expand, Flower2, Grid3x3, Home, Layers, Lightbulb, LocateFixed, Paintbrush, PanelsTopLeft, Search, Share2, SquareDashed, TreePalm, Workflow, X, type LucideIcon } from 'lucide-react';
import { findPustaka, PUSTAKA, PUSTAKA_CATS, type Pustaka } from '@/lib/rab/rabPustaka';
import type { SearchGo } from '@/lib/rab/rabSearch';
import { Keys } from './HelpPanel';
import { Praktek, PustakaFigs } from './praktek/Praktek';
import { useModalKeys } from './useModalKeys';

/** Satu topik. Pustaka lain (misalnya untuk seluruh RaB.Ku) boleh memakai nama kelompoknya sendiri. */
export type PustakaTopic = Omit<Pustaka, 'cat'> & { cat: string; /** Halaman fiturnya: [tulisan tombol, alamat]. */ open?: [string, string] };
export interface PustakaGroup { id: string; label: string; icon?: LucideIcon }
/** Isi satu Pustaka beserta yang diingat selama halaman terbuka (kata pencarian & kelompok yang dibuka). */
export interface PustakaLib { name: string; items: PustakaTopic[]; cats: PustakaGroup[]; byId: Map<string, PustakaTopic>; q: string; cat: string | null }
export const makePustaka = (name: string, items: PustakaTopic[], cats: PustakaGroup[]): PustakaLib => ({ name, items, cats, byId: new Map(items.map((p) => [p.id, p])), q: '', cat: null });

const CAT_ICON: Record<Pustaka['cat'], LucideIcon> = { mulai: PanelsTopLeft, ruangan: SquareDashed, lantai: Layers, dinding: BrickWall, bukaan: DoorOpen, fasad: Flower2, struktur: Columns3, besi: Grid3x3, tangga: Home, finishing: Paintbrush, listrik: Lightbulb, pipa: Droplets, taman: TreePalm, tiga: Box, berbagi: Share2, logic: Workflow, rab: Calculator };
export const DWG_GROUPS: PustakaGroup[] = PUSTAKA_CATS.map((c) => ({ ...c, icon: CAT_ICON[c.id] }));
export const DWG_PUSTAKA = makePustaka('Pustaka Editor DWG', PUSTAKA, DWG_GROUPS);
const Lib = createContext<PustakaLib>(DWG_PUSTAKA);
/** Mengganti isi Pustaka untuk `PustakaIndex`, `PustakaArticle`, dan `PustakaPanel` di dalamnya. */
export const PustakaProvider = Lib.Provider;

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

/** Satu artikel: gambar, cara memakai, praktek, lalu cara kerjanya. Tanpa `onGo`, tombol Tunjukkan tidak tampil. */
export function PustakaArticle({ p, onOpen, onGo }: { p: PustakaTopic; onOpen: (id: string) => void; onGo?: (go: SearchGo) => void }) {
  const { items, byId } = useContext(Lib);
  const mates = items.filter((x) => x.cat === p.cat);
  const next = mates[mates.indexOf(p) + 1];
  return (
    <article className="flex max-w-[42rem] flex-col gap-5 text-sm leading-relaxed text-slate-700" data-testid="pustaka-article">
      <header className="flex flex-col gap-2">
        <h3 className="text-lg font-bold leading-snug text-slate-900" tabIndex={-1} data-pustaka-title="">{p.title}</h3>
        <p>{rich(p.sum)}</p>
        {p.go && onGo && (
          <button type="button" className="mt-1 inline-flex min-h-[44px] items-center gap-2 self-start rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50" onClick={() => onGo(p.go!)} data-testid="pustaka-go">
            <LocateFixed className="h-4 w-4" aria-hidden /> Tunjukkan di editor
          </button>
        )}
        {p.open && (
          <Link href={p.open[1]} className="mt-1 inline-flex min-h-[44px] items-center gap-2 self-start rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50" data-testid="pustaka-open">
            <LocateFixed className="h-4 w-4" aria-hidden /> {p.open[0]}
          </Link>
        )}
      </header>
      <PustakaFigs id={p.id} />
      {p.how && (
        <Part title="Cara memakai">
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 marker:font-semibold marker:text-slate-500">
            {p.how.map((r) => <li key={r}>{rich(r)}</li>)}
          </ol>
        </Part>
      )}
      <Praktek id={p.id} />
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

/** Baris topik. `dot` = di bawah judul kelompok: garis tegak dengan titik di tiap baris. */
function Row({ p, on, sub, dot, onOpen }: { p: PustakaTopic; on: boolean; sub?: string; dot?: boolean; onOpen: (id: string) => void }) {
  return (
    <li className="group/row relative">
      {dot && (
        <>
          <span className="pointer-events-none absolute bottom-0 left-[21px] top-0 w-px bg-slate-300 group-last/row:bottom-1/2" aria-hidden />
          <span className={`pointer-events-none absolute left-[21px] top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${on ? 'h-3 w-3 bg-slate-900 ring-4 ring-slate-200' : 'h-2 w-2 bg-slate-400 group-hover/row:bg-slate-900'}`} aria-hidden />
        </>
      )}
      <button type="button" className={`flex min-h-[44px] w-full items-center gap-2 py-2 pr-3 text-left ${dot ? 'pl-10' : 'pl-3'} ${on ? 'bg-slate-100' : 'hover:bg-slate-50'}`} aria-current={on || undefined} onClick={() => onOpen(p.id)} data-testid="pustaka-row">
        <span className="min-w-0 flex-1">
          <span className={`block text-sm leading-snug text-slate-900 ${on ? 'font-bold' : 'font-semibold'}`}>{p.title}</span>
          {sub && <span className="block text-xs text-slate-600">{sub}</span>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
      </button>
    </li>
  );
}

/** Daftar isi: pencarian dan kelompok yang bisa dibuka. */
export function PustakaIndex({ id, onOpen }: { id: string | null; onOpen: (id: string) => void }) {
  const lib = useContext(Lib);
  const { byId } = lib;
  const [q, setQ] = useState(lib.q);
  const [cat, setCat] = useState<string | null>(() => (id ? byId.get(id)?.cat ?? lib.cat : lib.cat));
  const hits = useMemo(() => findPustaka(q, lib.items), [q, lib]);
  // Artikel dari kelompok lain dibuka (Terkait): kelompoknya ikut terbuka.
  useEffect(() => {
    const c = id && byId.get(id)?.cat;
    if (c) setCat((lib.cat = c));
  }, [id, lib, byId]);
  const put = (v: string) => setQ((lib.q = v));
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
            {hits.map((p) => <Row key={p.id} p={p} on={p.id === id} sub={lib.cats.find((c) => c.id === p.cat)?.label} onOpen={onOpen} />)}
          </ul>
        ) : (
          <p className="text-sm text-slate-600" data-testid="pustaka-empty">Tidak ada penjelasan yang cocok dengan &quot;{q}&quot;. Coba kata yang lebih pendek.</p>
        )
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-card border border-slate-200 bg-white">
          {lib.cats.map((c) => {
            const rows = lib.items.filter((p) => p.cat === c.id);
            const open = cat === c.id;
            const Icon = c.icon ?? BookOpen;
            return (
              <section key={c.id}>
                <button type="button" className={`flex min-h-[46px] w-full items-center gap-2.5 px-3 text-left ${open ? 'tab-on' : 'text-slate-900 hover:bg-slate-50'}`} aria-expanded={open} onClick={() => setCat((lib.cat = open ? null : c.id))} data-testid={`pustaka-cat-${c.id}`}>
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 text-sm font-bold">{c.label}</span>
                  <span className={`min-w-[26px] rounded-full border px-1.5 text-center text-xs font-semibold leading-5 tabular-nums ${open ? 'border-current' : 'border-slate-300 text-slate-600'}`}>{rows.length}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 ${open ? 'rotate-180' : 'text-slate-500'}`} aria-hidden />
                </button>
                {open && <ul className="py-1">{rows.map((p) => <Row key={p.id} p={p} dot on={p.id === id} onOpen={onOpen} />)}</ul>}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Wide({ id, onOpen, onGo, onClose }: { id: string | null; onOpen: (id: string) => void; onGo?: (go: SearchGo) => void; onClose: () => void }) {
  const { name, byId } = useContext(Lib);
  const box = useRef<HTMLDivElement>(null);
  const read = useRef<HTMLDivElement>(null);
  useModalKeys(box, onClose);
  useEffect(() => {
    read.current?.scrollTo(0, 0);
  }, [id]);
  const p = id ? byId.get(id) : undefined;
  return createPortal(
    <div ref={box} tabIndex={-1} className="fixed inset-0 z-[80] flex flex-col bg-slate-50 outline-none" role="dialog" aria-modal="true" aria-label={name} data-testid="pustaka-wide">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <BookOpen className="h-5 w-5 text-slate-700" aria-hidden />
        <h2 className="flex-1 text-base font-bold text-slate-900">{name}</h2>
        <button type="button" className="inline-flex min-h-[40px] items-center gap-2 rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50" onClick={onClose} data-testid="pustaka-wide-close"><X className="h-4 w-4" aria-hidden /> Tutup</button>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav className="w-[21rem] shrink-0 overflow-y-auto border-r border-slate-200 p-3" aria-label="Daftar isi Pustaka"><PustakaIndex id={id} onOpen={onOpen} /></nav>
        <div ref={read} className="min-w-0 flex-1 overflow-y-auto bg-white px-8 py-6">
          {p ? <PustakaArticle p={p} onOpen={onOpen} onGo={onGo} /> : <p className="max-w-[42rem] text-sm leading-relaxed text-slate-600">Pilih topik di sebelah kiri. Tiap topik berisi cara memakai, praktek yang bisa dicoba dengan mouse dan keyboard, cara kerja sistem, rumus, serta nilai bawaannya.</p>}
        </div>
      </div>
    </div>,
    document.body
  );
}

export function PustakaPanel({ id, onId, onGo, mobile }: { /** Artikel yang terbuka; null = daftar isi. */ id: string | null; onId: (id: string | null) => void; onGo?: (go: SearchGo) => void; mobile: boolean }) {
  const lib = useContext(Lib);
  const [wide, setWide] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const p = id ? lib.byId.get(id) : undefined;
  useEffect(() => {
    if (id) lib.cat = lib.byId.get(id)?.cat ?? lib.cat;
    top.current?.scrollIntoView({ block: 'start' });
  }, [id, lib]);
  const go = onGo && ((g: SearchGo) => {
    setWide(false);
    onGo(g);
  });
  return (
    <div className="flex scroll-mt-3 flex-col gap-3" ref={top} data-testid="pustaka-panel">
      <div className="flex min-h-[40px] items-center justify-between gap-2">
        {p ? (
          <button type="button" className="inline-flex min-h-[40px] items-center gap-2 rounded-control pr-2 text-sm font-semibold text-slate-900 hover:underline" onClick={() => onId(null)} data-testid="pustaka-back"><ArrowLeft className="h-4 w-4" aria-hidden /> Daftar isi</button>
        ) : (
          <p className="text-xs leading-relaxed text-slate-600">{lib.items.length} topik: gambar, praktek, cara kerja, dan rumusnya.</p>
        )}
        {!mobile && (
          <button type="button" className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50" onClick={() => setWide(true)} data-testid="pustaka-wide-open"><Expand className="h-4 w-4" aria-hidden /> Layar penuh</button>
        )}
      </div>
      {wide ? null : p ? <PustakaArticle p={p} onOpen={onId} onGo={go} /> : <PustakaIndex id={null} onOpen={onId} />}
      {wide && <Wide id={id} onOpen={onId} onGo={go} onClose={() => setWide(false)} />}
    </div>
  );
}
