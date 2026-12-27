'use client';
/** 27 Des: klik kartu Pintu/Jendela/Pagar → daftar proyek yang memakai spesifikasi yang sama. */
import React from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { fmt } from '@/lib/rab/rabRooms';
import { openingUses, specLabel, type OpeningUse } from '@/lib/rab/rabOpeningUse';
import type { RabOpeningType } from '@/types/rab';
import { OpeningThumb } from './CardThumbs';
import { RabModal } from './RabUi';

export function OpeningProjects({ t, label, onClose }: { t: RabOpeningType; /** "Pintu", "Jendela", ... */ label: string; onClose: () => void }) {
  const { rab } = useRabData();
  const { snapshot } = useAppData();
  const uses = React.useMemo(() => openingUses(rab?.rab_headers || [], t), [rab?.rab_headers, t]);
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  const exact = uses.filter((u) => u.exact);
  const other = uses.filter((u) => !u.exact);
  const nProj = new Set(exact.map((u) => u.header.project_id)).size;

  const row = (u: OpeningUse) => {
    const p = snapshot?.projects.find((x) => x.project_id === u.header.project_id);
    return (
      <li key={`${u.header.id}:${u.type.id}`}>
        <a
          href={`/rab/${u.header.id}?dwg=1`}
          target="_blank"
          rel="noopener"
          className="group flex items-center gap-3 rounded-card border border-slate-200 bg-white p-3 hover:border-primary hover:bg-primary/5"
          data-testid="opening-project"
        >
          <OpeningThumb t={u.type} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-bold text-slate-900">{p?.project_name || u.header.rab_code}</span>
            <span className="text-xs text-slate-600">
              <b className="font-semibold text-slate-800">{u.type.code}</b> · {u.type.name}
              {!u.exact && <> · {specLabel(u.type)}</>}
            </span>
            <span className="text-xs text-slate-500">
              {u.rooms.map((r) => `${r.name}${r.n > 1 ? ` (${r.n})` : ''}`).join(', ')}
            </span>
            <span className="text-xs text-slate-500">
              {u.header.rab_code}
              {u.header.revision_label ? ` · ${u.header.revision_label}` : ''}
              {p?.owner_name ? ` · ${p.owner_name}` : ''}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            <span className="text-sm font-bold tabular-nums text-slate-900">{u.n} bh</span>
            <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-slate-900" aria-hidden />
          </span>
        </a>
      </li>
    );
  };

  return createPortal(
    <RabModal
      title={`Proyek yang memakai ${label.toLowerCase()} ini`}
      subtitle={
        <span data-testid="opening-spec">
          {fmt(t.width)} × {fmt(t.height)} m{specLabel(t) ? ` · ${specLabel(t)}` : ''}
        </span>
      }
      onClose={onClose}
    >
      <div className="flex flex-col gap-4" data-testid="opening-projects">
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Spesifikasi sama {exact.length > 0 && <span className="font-semibold text-slate-500">· {nProj} proyek, {exact.reduce((a, u) => a + u.n, 0)} bh</span>}
          </h3>
          {exact.length ? <ul className="flex flex-col gap-2">{exact.map(row)}</ul> : <p className="text-sm text-slate-500">Belum ada proyek yang memasang {label.toLowerCase()} dengan spesifikasi ini.</p>}
        </section>
        {other.length > 0 && (
          <section className="flex flex-col gap-2" data-testid="opening-projects-other">
            <h3 className="text-sm font-bold text-slate-900">Ukuran sama, model atau bahan lain</h3>
            <ul className="flex flex-col gap-2">{other.map(row)}</ul>
          </section>
        )}
        <p className="text-xs text-slate-500">Dihitung dari denah versi aktif setiap RAB. Klik proyeknya untuk membuka Editor DWG di tab baru.</p>
      </div>
    </RabModal>,
    document.body,
  );
}
