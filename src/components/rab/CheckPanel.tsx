'use client';

/** Cek Denah: daftar peringatan otomatis (rabCheck.ts). Klik = dibawa ke lokasinya; yang disengaja bisa diabaikan. */
import React, { useMemo } from 'react';
import { AlertTriangle, ChevronRight, CircleCheck, EyeOff, Undo2 } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { useChecks } from '@/lib/rab/rabPipeWork';
import { CHECK_KINDS, CHECK_LABEL, openIssues, skipIssue, type CheckIssue } from '@/lib/rab/rabCheck';

/** Peringatan yang belum diabaikan; dihitung sesaat setelah denah berhenti diubah supaya menyeret tetap ringan. */
export function useOpenIssues(site: RabSiteModel): CheckIssue[] {
  const all = useChecks(site, 500);
  return useMemo(() => {
    const skip = new Set(site.check_skip || []);
    return (all || []).filter((q) => !skip.has(q.id));
  }, [all, site.check_skip]);
}

function Row({ q, active, skipped, readOnly, onGo, onSkip }: { q: CheckIssue; active: boolean; skipped?: boolean; readOnly: boolean; onGo: () => void; onSkip: () => void }) {
  return (
    <li className={`flex items-stretch ${active ? 'bg-primary/15' : ''}`} data-testid={skipped ? 'check-skipped' : 'check-row'}>
      <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-3 pr-1 text-left hover:bg-slate-50 focus-visible:bg-primary/10 focus-visible:outline-none" onClick={onGo} aria-current={active || undefined}>
        <span className="min-w-0 flex-1">
          <span className={`block text-sm font-semibold ${skipped ? 'text-slate-500' : 'text-slate-900'}`}>{q.title}</span>
          <span className="block text-xs leading-relaxed text-slate-600">{q.detail}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
      {!readOnly && (
        <button type="button" className="grid w-10 shrink-0 place-items-center text-slate-400 hover:bg-slate-50 hover:text-slate-700 [&_svg]:h-4 [&_svg]:w-4" onClick={onSkip} aria-label={skipped ? `Tampilkan lagi: ${q.title}` : `Abaikan: ${q.title}`} title={skipped ? 'Tampilkan lagi' : 'Abaikan, memang disengaja'} data-testid={skipped ? 'check-restore' : 'check-skip'}>
          {skipped ? <Undo2 /> : <EyeOff />}
        </button>
      )}
    </li>
  );
}

export function CheckPanel({ site, readOnly, active, onGo, onChange }: { site: RabSiteModel; readOnly: boolean; active?: string; onGo: (q: CheckIssue) => void; onChange: (s: RabSiteModel) => void }) {
  const found = useChecks(site);
  const all = found || [];
  const skip = new Set(site.check_skip || []);
  const open = all.filter((q) => !skip.has(q.id));
  const hidden = all.filter((q) => skip.has(q.id));
  const row = (q: CheckIssue, skipped?: boolean) => <Row key={q.id} q={q} skipped={skipped} active={active === q.id} readOnly={readOnly} onGo={() => onGo(q)} onSkip={() => onChange(skipIssue(site, q.id, !skipped))} />;
  return (
    <div className="flex flex-col gap-3" data-testid="check-panel">
      {!found ? (
        <p className="text-sm text-slate-600" role="status">Memeriksa denah…</p>
      ) : open.length ? (
        <p className="text-xs leading-relaxed text-slate-600">
          <b className="text-slate-900">{open.length} hal perlu dicek</b> sebelum RAB dikirim. Klik untuk menuju lokasinya. Bila memang disengaja, pilih ikon mata untuk mengabaikan.
        </p>
      ) : (
        <div className="flex items-start gap-2 rounded-card border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800" data-testid="check-clean">
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{site.rooms.length ? 'Tidak ada yang perlu dicek di semua lantai.' : 'Belum ada ruangan untuk dicek.'}</span>
        </div>
      )}
      {CHECK_KINDS.map((k) => {
        const list = open.filter((q) => q.kind === k);
        if (!list.length) return null;
        return (
          <section key={k} className="flex flex-col gap-1" aria-label={CHECK_LABEL[k]}>
            <h3 className="flex items-baseline justify-between text-xs font-semibold text-slate-600">
              {CHECK_LABEL[k]} <span className="tabular-nums text-slate-500">{list.length}</span>
            </h3>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white">{list.map((q) => row(q))}</ul>
          </section>
        );
      })}
      {hidden.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-slate-600">Diabaikan · {hidden.length}</summary>
          <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white">{hidden.map((q) => row(q, true))}</ul>
        </details>
      )}
      <p className="text-xs leading-relaxed text-slate-500">Ukuran balok dibandingkan dengan patokan awal (tinggi minimal 1/16 bentang), bukan hitungan struktur.</p>
    </div>
  );
}

/** Pengingat sebelum RAB dikirim (jendela PDF Penawaran). */
export function CheckNotice({ site, onOpen }: { site: RabSiteModel | undefined; onOpen: () => void }) {
  const list = useMemo(() => (site ? openIssues(site) : []), [site]);
  if (!list.length) return null;
  const kinds = CHECK_KINDS.map((k) => [k, list.filter((q) => q.kind === k).length] as const).filter(([, n]) => n);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-amber-200 bg-amber-50 p-3 text-sm text-slate-900" data-testid="check-notice">
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
      <span className="min-w-0 flex-1 basis-56">
        <b>{list.length} hal di denah perlu dicek</b> sebelum dikirim: {kinds.map(([k, n]) => `${CHECK_LABEL[k].toLowerCase()} (${n})`).join(', ')}.
      </span>
      <button type="button" className="inline-flex min-h-[36px] items-center gap-1 rounded-control border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50" onClick={onOpen} data-testid="check-open">
        Lihat di denah <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
