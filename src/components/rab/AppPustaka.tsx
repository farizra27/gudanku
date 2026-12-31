'use client';

/** Halaman Pustaka: daftar topik di kiri, artikel di kanan (HP: bergantian). Tampilannya sama dengan Pustaka di Editor DWG. */
import React, { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, FileText, FolderKanban, PencilRuler, Settings2, ShoppingCart, Table2, Tag, Wallet, type LucideIcon } from 'lucide-react';
import { PUSTAKA } from '@/lib/rab/rabPustaka';
import { APP_CATS, APP_GUIDE, type AppCat } from '@/lib/rab/rabPustakaApp';
import { DWG_GROUPS, makePustaka, PustakaArticle, PustakaIndex, PustakaProvider } from './PustakaPanel';

const ICON: Record<AppCat, LucideIcon> = { 'app-mulai': FolderKanban, 'app-denah': PencilRuler, 'app-lembar': Table2, 'app-harga': Tag, 'app-modal': Wallet, 'app-kirim': FileText, 'app-jalan': ShoppingCart, 'app-atur': Settings2 };
const LIB = makePustaka('Pustaka RaB.Ku', [...APP_GUIDE, ...PUSTAKA], [...APP_CATS.map((c) => ({ ...c, icon: ICON[c.id] })), ...DWG_GROUPS.map((g) => ({ ...g, label: `DWG: ${g.label}` }))]);

export function AppPustaka() {
  const router = useRouter();
  const pathname = usePathname();
  const id = useSearchParams().get('topik');
  const p = id ? LIB.byId.get(id) : undefined;
  const shown = useRef(id);
  const open = (to: string) => router.push(`${pathname}?topik=${encodeURIComponent(to)}`, { scroll: false });
  // Artikel baru dibaca dari atas.
  useEffect(() => {
    if (shown.current === id) return;
    shown.current = id;
    window.scrollTo(0, 0);
  }, [id]);
  return (
    <PustakaProvider value={LIB}>
      <div className="flex flex-col gap-4" data-testid="app-pustaka">
        <div className={p ? 'max-lg:hidden' : ''}>
          <h1 className="text-xl font-bold text-slate-900">Pustaka</h1>
          <p className="text-sm text-slate-600">
            {LIB.items.length} topik tentang semua fitur RaB.Ku dan DWG Editor: cara memakai, praktek, cara kerja, dan rumusnya.
          </p>
        </div>
        <div className="flex items-start gap-6">
          <nav className={`w-full shrink-0 lg:sticky lg:top-[calc(var(--gk-topbar-h,56px)+1rem)] lg:max-h-[calc(100dvh-var(--gk-topbar-h,56px)-2rem)] lg:w-[21rem] lg:overflow-y-auto ${p ? 'max-lg:hidden' : ''}`} aria-label="Daftar isi Pustaka">
            <PustakaIndex id={p ? p.id : null} onOpen={open} />
          </nav>
          <div className={`min-w-0 flex-1 rounded-card border border-slate-200 bg-white p-4 lg:px-8 lg:py-6 ${p ? '' : 'max-lg:hidden'}`}>
            {p ? (
              <>
                <button type="button" className="mb-3 inline-flex min-h-[44px] items-center gap-2 rounded-control pr-2 text-sm font-semibold text-slate-900 hover:underline lg:hidden" onClick={() => router.push(pathname, { scroll: false })} data-testid="pustaka-back">
                  <ArrowLeft className="h-4 w-4" aria-hidden /> Daftar isi
                </button>
                <PustakaArticle key={p.id} p={p} onOpen={open} />
              </>
            ) : (
              <p className="max-w-[42rem] text-sm leading-relaxed text-slate-600">Pilih topik di sebelah kiri. Kelompok berawalan DWG menjelaskan DWG Editor, sisanya menjelaskan proyek, lembar RAB, harga, modal, dan belanja.</p>
            )}
          </div>
        </div>
      </div>
    </PustakaProvider>
  );
}
