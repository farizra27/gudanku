'use client';

/** Cari di seluruh RaB.Ku. Dibuka dari sidebar (bar menu di ultrawide) atau Ctrl + K, di halaman RaB.Ku mana pun. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, Search, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { levelOf } from '@/lib/live/access';
import { appSearch, appSearchIndex, type AppHit } from '@/lib/rab/rabAppSearch';
import { loadRabData } from '@/lib/rab/rabLoad';
import type { RabDataSnapshot } from '@/types/rab';

/** Diingat selama aplikasi terbuka, supaya bisa kembali ke hasil yang sama. */
let lastQ = '';
type FindPustaka = (q: string) => AppHit[];
const PAGE = 6;

export function RabSearchDialog({ onClose }: { onClose: () => void }) {
  const { snapshot, activeUser, onlineMode } = useAppData();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(lastQ);
  const [all, setAll] = useState<Record<string, boolean>>({});
  const [at, setAt] = useState(0);
  const [rab, setRab] = useState<RabDataSnapshot | null>(null);
  const [find, setFind] = useState<FindPustaka | null>(null);
  useEffect(() => {
    let on = true;
    const back = document.activeElement as HTMLElement | null;
    input.current?.focus();
    input.current?.select();
    void loadRabData().then((d) => on && setRab(d));
    import('@/lib/rab/rabPustakaAll').then((m) => on && setFind(() => m.pustakaHits)).catch(() => undefined);
    return () => {
      on = false;
      back?.focus?.();
    };
  }, []);
  const index = useMemo(
    () => (rab && snapshot ? appSearchIndex(rab, snapshot.projects, (id) => !onlineMode || levelOf(id, activeUser?.role) >= 1) : []),
    [rab, snapshot, onlineMode, activeUser?.role]
  );
  const groups = useMemo(() => {
    const g = appSearch(index, q, 200);
    const p = find && q.trim() ? find(q) : [];
    if (p.length) g.push({ name: 'Pustaka (penjelasan)', hits: p, total: p.length });
    return g.map((x) => ({ ...x, hits: all[x.name] ? x.hits : x.hits.slice(0, PAGE) }));
  }, [index, q, find, all]);
  const flat = groups.flatMap((g) => g.hits);
  const put = (v: string) => {
    setQ((lastQ = v));
    setAll({});
    setAt(0);
  };
  const open = (h: AppHit) => {
    onClose();
    router.push(h.href);
  };
  const move = (d: number) => {
    const n = Math.max(0, Math.min(flat.length - 1, at + d));
    setAt(n);
    box.current?.querySelector(`[data-i="${n}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  // Tombol pintas halaman di belakang tidak ikut jalan; Tab tetap di dalam jendela.
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') onClose();
    if (e.key !== 'Tab' || !box.current) return;
    const els = [...box.current.querySelectorAll<HTMLElement>('button, input')];
    if (document.activeElement !== (e.shiftKey ? els[0] : els[els.length - 1])) return;
    e.preventDefault();
    (e.shiftKey ? els[els.length - 1] : els[0]).focus();
  };
  let i = -1;
  return (
    <div className="fixed inset-0 z-[80] flex justify-center bg-slate-950/60 sm:p-4 sm:pt-[8vh]" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Cari di RaB.Ku" data-testid="app-search" onKeyDown={keys} onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-2xl flex-col overflow-hidden bg-white outline-none sm:h-auto sm:max-h-[78vh] sm:self-start sm:rounded-sheet sm:shadow-2xl">
        <div className="flex items-center gap-2 border-b border-slate-200 p-3">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
            <input
              ref={input}
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={q}
              onChange={(e) => put(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && flat[at]) open(flat[at]);
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  move(e.key === 'ArrowDown' ? 1 : -1);
                }
              }}
              placeholder="Cari proyek, pekerjaan, harga, atau fitur…"
              aria-label="Cari di RaB.Ku"
              className="h-11 w-full rounded-control border border-slate-300 bg-white pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              data-testid="app-search-input"
            />
            {q && (
              <button type="button" className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-control text-slate-500 hover:bg-slate-100" onClick={() => { put(''); input.current?.focus(); }} aria-label="Kosongkan pencarian">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button type="button" className="min-h-[44px] shrink-0 rounded-control px-3 text-sm font-semibold text-slate-800 hover:bg-slate-100" onClick={onClose}>
            Tutup
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {!q.trim() ? (
            <p className="px-1 py-2 text-sm leading-relaxed text-slate-600">Ketik nama proyek, pemilik, pekerjaan, atau fitur. Contoh: &quot;bata ringan&quot;, &quot;titik lampu&quot;, &quot;ganti satuan&quot;.</p>
          ) : !rab ? (
            <p className="px-1 py-2 text-sm text-slate-600">Memuat data RAB…</p>
          ) : !flat.length ? (
            <p className="px-1 py-2 text-sm text-slate-600" data-testid="app-search-empty">
              Tidak ada yang cocok dengan &quot;{q}&quot;. Coba kata yang lebih pendek.
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {groups.map((g) => (
                <section key={g.name} aria-label={g.name} className="flex flex-col gap-1.5">
                  <h3 className="flex items-baseline justify-between px-1 text-xs font-semibold text-slate-700">
                    {g.name} <span className="tabular-nums text-slate-500">{g.total}</span>
                  </h3>
                  <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200">
                    {g.hits.map((h) => {
                      const n = ++i;
                      return (
                        <li key={h.id}>
                          <button type="button" data-i={n} data-testid="app-search-hit" aria-current={n === at || undefined} onClick={() => open(h)} className={`flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left ${n === at ? 'bg-primary/20' : 'bg-white hover:bg-slate-50'}`}>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-semibold leading-snug text-slate-900">{h.title}</span>
                              {h.sub && <span className="block truncate text-xs text-slate-600">{h.sub}</span>}
                            </span>
                            {h.right && <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-800">{h.right}</span>}
                            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                          </button>
                        </li>
                      );
                    })}
                    {g.total > g.hits.length && (
                      <li>
                        <button type="button" className="min-h-[44px] w-full px-3 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setAll((a) => ({ ...a, [g.name]: true }))}>
                          Tampilkan {Math.min(g.total, 200) - g.hits.length} lainnya
                        </button>
                      </li>
                    )}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
