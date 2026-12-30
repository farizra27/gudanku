'use client';

/** DWG Editor: daftar denah tiap proyek (versi utama RAB-nya), dengan tombol buka editor layar penuh dan unduh. */
import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Search } from 'lucide-react';
import type { DwgRow } from '@/components/rab/DwgCards';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { useAccessVersion } from '@/lib/live/hooks';
import { levelOf } from '@/lib/live/access';
import { normalizeWorkName } from '@/lib/rab/rabCalc';
import { primaryVersion, projectVersions } from '@/lib/rab/rabVersions';

/** Kartu denah memuat mesin hitung denah (±800 KB), jadi diambil terpisah supaya daftar dan pencarian tampil dulu. */
const DwgCards = dynamic(() => import('@/components/rab/DwgCards').then((m) => m.DwgCards), {
  ssr: false,
  loading: () => (
    <section className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,26rem),1fr))] gap-4" aria-busy="true" aria-label="Memuat denah">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-[24rem] animate-pulse rounded-2xl border border-slate-200 bg-white motion-reduce:animate-none" />
      ))}
    </section>
  ),
});

export default function DwgListPage() {
  const { snapshot, activeUser, onlineMode } = useAppData();
  const { rab } = useRabData();
  const access = useAccessVersion();
  const [query, setQuery] = useState('');

  const rows = useMemo<DwgRow[]>(() => {
    if (!snapshot || !rab) return [];
    return snapshot.projects
      .flatMap((project): DwgRow[] => {
        if (onlineMode && levelOf(project.project_id, activeUser?.role) < 1) return [];
        const versions = projectVersions(rab.rab_headers, project.project_id);
        const { header } = primaryVersion(versions);
        return header ? [{ project, header, site: header.site?.rooms.length ? header.site : null, versions: versions.length }] : [];
      })
      .sort((a, b) => Number(!!b.site) - Number(!!a.site) || (b.header.updated_at || '').localeCompare(a.header.updated_at || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, rab, onlineMode, activeUser?.role, access]);

  if (!snapshot || !rab) return <div className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Memuat denah…</div>;
  const words = normalizeWorkName(query).split(' ').filter(Boolean);
  const shown = rows.filter((r) => {
    const hay = normalizeWorkName([r.project.project_name, r.project.owner_name, r.project.address, r.header.rab_code].join(' '));
    return words.every((w) => hay.includes(w));
  });

  return (
    <div className="flex flex-col gap-4" data-testid="dwg-list">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">DWG Editor</h1>
          <p className="text-sm text-slate-500">
            {rows.filter((r) => r.site).length} denah dari {rows.length} proyek
          </p>
        </div>
        <label className="relative md:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari proyek, pemilik, atau alamat…"
            aria-label="Cari denah"
            className="h-11 w-full rounded-control border-[1.5px] border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
          />
        </label>
      </div>
      {!shown.length && (
        <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
          {query ? `Tidak ada denah yang cocok dengan "${query}".` : 'Belum ada proyek yang punya RAB. Buat RAB dulu untuk mulai menggambar denah.'}
        </p>
      )}
      {shown.length > 0 && <DwgCards rows={shown} />}
    </div>
  );
}

