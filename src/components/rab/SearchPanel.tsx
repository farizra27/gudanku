'use client';

/** Revisi 24 Des: Cari di sidebar — fitur, pengaturan, dan semua isi denah di semua lantai. */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { searchHits, searchIndex, type SearchHit } from '@/lib/rab/rabSearch';

/** Kata terakhir diingat selama editor terbuka, supaya bisa kembali ke hasil yang sama. */
let lastQ = '';
/** Isi Pustaka dimuat belakangan supaya editor tetap ringan saat dibuka. */
type FindPustaka = typeof import('@/lib/rab/rabPustaka')['findPustaka'];

export function SearchPanel({ site, onGo }: { site: RabSiteModel; onGo: (h: SearchHit) => void }) {
  const [q, setQ] = useState(lastQ);
  const index = useMemo(() => searchIndex(site), [site]);
  const [find, setFind] = useState<FindPustaka | null>(null);
  useEffect(() => {
    let on = true;
    import('@/lib/rab/rabPustaka').then((m) => on && setFind(() => m.findPustaka)).catch(() => undefined);
    return () => {
      on = false;
    };
  }, []);
  const hits = useMemo(
    () => [...searchHits(index, q), ...(find ? find(q).slice(0, 8).map((p): SearchHit => ({ id: `g:${p.id}`, group: 'Pustaka (penjelasan)', title: p.title, sub: p.sum, go: { tab: 'guide', guide: p.id } })) : [])],
    [index, q, find]
  );
  const groups = useMemo(() => {
    const m = new Map<string, SearchHit[]>();
    for (const h of hits) m.set(h.group, [...(m.get(h.group) || []), h]);
    return [...m];
  }, [hits]);
  const put = (v: string) => {
    lastQ = v;
    setQ(v);
  };
  return (
    <div className="flex flex-col gap-3" data-testid="search-panel">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          value={q}
          autoFocus
          onChange={(e) => put(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hits[0]) onGo(hits[0]);
          }}
          placeholder="Cari fitur, ruangan, furniture, lampu…"
          aria-label="Cari di Editor DWG"
          className="h-11 w-full rounded-control border border-slate-300 bg-white pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          data-testid="search-input"
        />
        {q && (
          <button type="button" className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-control text-slate-500 hover:bg-slate-100" onClick={() => put('')} aria-label="Kosongkan pencarian">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {!q.trim() ? (
        <p className="text-xs leading-relaxed text-slate-600">Ketik apa saja, misalnya &quot;stopkontak&quot;, &quot;kamar mandi&quot;, &quot;besi tulangan&quot;, atau kode pintu. Klik hasilnya untuk membuka lantai, panel, dan bendanya.</p>
      ) : !hits.length ? (
        <p className="text-xs text-slate-600" data-testid="search-empty">
          Tidak ada yang cocok dengan &quot;{q}&quot;. Coba kata yang lebih pendek.
        </p>
      ) : (
        groups.map(([g, list]) => (
          <section key={g} className="flex flex-col gap-1" aria-label={g}>
            <h3 className="flex items-baseline justify-between text-xs font-semibold text-slate-600">
              {g} <span className="tabular-nums text-slate-500">{list.length}</span>
            </h3>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white">
              {list.map((h) => (
                <li key={h.id}>
                  <button type="button" className="flex min-h-[44px] w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-50 focus-visible:bg-primary/10 focus-visible:outline-none" onClick={() => onGo(h)} data-testid="search-hit">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{h.title}</span>
                      {h.sub && <span className="block truncate text-xs text-slate-500">{h.sub}</span>}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

/** Gulir ke teks ini di panel yang terbuka lalu beri kilatan supaya mudah ditemukan. */
export function flashEl(el: Element | null | undefined) {
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  (el as HTMLElement).animate?.(
    [{ boxShadow: '0 0 0 3px rgb(250 204 21 / 0.95)', backgroundColor: 'rgb(254 240 138 / 0.7)' }, { boxShadow: '0 0 0 3px rgb(250 204 21 / 0)' }],
    { duration: 1800, easing: 'ease-out' }
  );
}
export function flashText(text: string, rootSel = '[data-testid="dwg-side-panel"]') {
  const root = document.querySelector(rootSel);
  if (!root) return;
  const t = text.toLowerCase();
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let first: Element | null = null;
  while (w.nextNode()) {
    const el = w.currentNode.parentElement;
    if (!el || el.tagName === 'OPTION' || !w.currentNode.textContent?.toLowerCase().includes(t)) continue;
    if (/^(H[1-6]|SUMMARY|BUTTON|LABEL)$/.test(el.tagName) || el.closest('h1,h2,h3,h4,summary,button')) return flashEl(el.closest('h1,h2,h3,h4,summary,button') || el);
    first ||= el;
  }
  flashEl(first);
}
