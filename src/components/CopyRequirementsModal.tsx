'use client';

/**
 * Update 4 Des 2026 19:26 — Salin Kebutuhan Alat/Material dari Progres Kerja / Master Task lain.
 *  - Satu pencarian untuk semua Master Progres Kerja & Master Task (lintas jenis).
 *  - Sumber Progres Kerja = kebutuhan langsung + kebutuhan semua task di dalamnya (tanpa duplikat, berlabel asal).
 *  - Semua barang tercentang; hilangkan centang yang tidak ikut. Barang yang sudah ada di tujuan dilewati.
 *  - parent_task_master_id dibawa (penerima memutuskan: dipakai bila task induk ada di progres tujuan).
 */
import { phaseFloorSuffix } from '@/lib/phaseFloor';
import React, { useMemo, useState } from 'react';
import { CheckSquare, Copy, Layers, ListChecks, Square, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { SearchInput } from '@/components/ui/search-input';
import { matchesQuery } from '@/components/ProgresKerjaTools';
import type { ItemType } from '@/types/database';

export interface CopiedReq {
  item_type: ItemType;
  asset_id: string | null;
  material_id: string | null;
  item_name: string;
  item_size: string;
  qty_required: number;
  unit: string;
  parent_task_master_id?: string | null;
}

type Source = { kind: 'PROGRESS' | 'TASK'; id: string };

export function reqItemKey(r: { item_type: ItemType; asset_id: string | null; material_id: string | null; item_name: string; item_size: string }) {
  if (r.item_type === 'ASET' && r.asset_id) return `ASET:${r.asset_id}`;
  if (r.item_type === 'MATERIAL' && r.material_id) return `MATERIAL:${r.material_id}`;
  return `${r.item_type}:${r.item_name.toLowerCase()}|${r.item_size.toLowerCase()}`;
}

export function CopyRequirementsModal({
  exclude,
  existing,
  onCopy,
  onClose,
}: {
  /** Progres / task yang sedang diedit (tidak muncul sebagai sumber). */
  exclude?: Source | null;
  /** Kebutuhan yang sudah ada di tujuan (dilewati). */
  existing: Array<{ item_type: ItemType; asset_id: string | null; material_id: string | null; item_name: string; item_size: string }>;
  onCopy: (items: CopiedReq[], sourceLabel: string) => void;
  onClose: () => void;
}) {
  const { snapshot } = useAppData();
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<Source | null>(null);
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());

  const existingKeys = useMemo(() => new Set(existing.map(reqItemKey)), [existing]);

  const sourceItems = useMemo(() => {
    if (!snapshot || !source) return [] as Array<CopiedReq & { key: string; origin: string }>;
    const out = new Map<string, CopiedReq & { key: string; origin: string }>();
    const push = (r: CopiedReq, origin: string) => {
      const key = reqItemKey(r);
      if (!out.has(key)) out.set(key, { ...r, qty_required: 1, key, origin });
    };
    const taskReqs = (taskId: string) => {
      const t = snapshot.task_masters.find((x) => x.task_master_id === taskId);
      for (const r of snapshot.task_master_requirements.filter((x) => x.task_master_id === taskId)) {
        push({ ...r, parent_task_master_id: taskId }, `Task: ${t?.task_name || '-'}`);
      }
    };
    if (source.kind === 'TASK') taskReqs(source.id);
    else {
      for (const r of snapshot.progress_master_requirements.filter((x) => x.progress_master_id === source.id)) {
        const parent = r.parent_task_master_id ? snapshot.task_masters.find((t) => t.task_master_id === r.parent_task_master_id) : undefined;
        push(r, parent ? `Progres · untuk ${parent.task_name}` : 'Progres langsung');
      }
      snapshot.progress_task_mappings
        .filter((m) => m.progress_master_id === source.id)
        .sort((a, b) => a.task_order - b.task_order)
        .forEach((m) => taskReqs(m.task_master_id));
    }
    return [...out.values()];
  }, [snapshot, source]);

  if (!snapshot) return null;

  const reqCount = (s: Source) =>
    s.kind === 'TASK'
      ? snapshot.task_master_requirements.filter((r) => r.task_master_id === s.id).length
      : snapshot.progress_master_requirements.filter((r) => r.progress_master_id === s.id).length +
        snapshot.progress_task_mappings
          .filter((m) => m.progress_master_id === s.id)
          .reduce((n, m) => n + snapshot.task_master_requirements.filter((r) => r.task_master_id === m.task_master_id).length, 0);

  const options: Array<Source & { name: string; count: number }> = [
    ...[...snapshot.work_progress_masters]
      .sort((a, b) => a.sequence_order - b.sequence_order)
      .map((p) => ({ kind: 'PROGRESS' as const, id: p.progress_master_id, name: `Fase ${p.sequence_order} · ${p.progress_name}${phaseFloorSuffix(snapshot, p.progress_master_id)}` })),
    ...snapshot.task_masters
      .filter((t) => !t.merged_into_task_id)
      .sort((a, b) => a.task_name.localeCompare(b.task_name))
      .map((t) => ({ kind: 'TASK' as const, id: t.task_master_id, name: t.task_name })),
  ]
    .filter((o) => !(exclude && exclude.kind === o.kind && exclude.id === o.id))
    .map((o) => ({ ...o, count: reqCount(o) }))
    .filter((o) => o.count > 0 && matchesQuery(query, o.name));

  const copyable = sourceItems.filter((r) => !existingKeys.has(r.key));
  const picked = copyable.filter((r) => !unchecked.has(r.key));
  const sourceName = source ? options.find((o) => o.kind === source.kind && o.id === source.id)?.name ||
    (source.kind === 'TASK'
      ? snapshot.task_masters.find((t) => t.task_master_id === source.id)?.task_name
      : snapshot.work_progress_masters.find((p) => p.progress_master_id === source.id)?.progress_name) || '' : '';

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Salin Kebutuhan"
        className="flex max-h-[calc(100dvh-1rem)] w-full max-w-lg flex-col overflow-hidden rounded-t-card bg-white shadow-2xl sm:rounded-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <h2 className="flex min-w-0 items-center gap-1.5 truncate text-base font-bold text-slate-900">
            <Copy className="h-4 w-4 shrink-0" /> {source ? `Salin dari ${sourceName}` : 'Salin Kebutuhan dari…'}
          </h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-slate-200">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {!source ? (
            <div className="flex flex-col gap-2">
              <SearchInput
                value={query}
                onValueChange={setQuery}
                placeholder="Cari Progres Kerja / Master Task..."
                aria-label="Cari sumber kebutuhan"
                className="min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3 text-sm"
              />
              {options.length === 0 && <p className="text-slate-500">Tidak ada Progres Kerja / Task yang punya kebutuhan.</p>}
              {options.map((o) => (
                <button
                  key={`${o.kind}:${o.id}`}
                  type="button"
                  onClick={() => {
                    setSource({ kind: o.kind, id: o.id });
                    setUnchecked(new Set());
                  }}
                  className="flex min-h-[44px] items-center gap-2 rounded-control border border-slate-200 bg-white px-3 py-2 text-left hover:bg-slate-50"
                >
                  {o.kind === 'PROGRESS' ? <Layers className="h-4 w-4 shrink-0 text-brand" /> : <ListChecks className="h-4 w-4 shrink-0 text-slate-500" />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.625rem] font-bold uppercase text-slate-400">{o.kind === 'PROGRESS' ? 'Progres Kerja' : 'Master Task'}</span>
                    <span className="font-bold text-slate-900">{o.name}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-slate-500">{o.count} barang</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => setSource(null)} className="font-bold text-primary-ink underline">
                  ← Ganti sumber
                </button>
                {copyable.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setUnchecked(picked.length === copyable.length ? new Set(copyable.map((r) => r.key)) : new Set())}
                    className="font-bold text-slate-600 underline"
                  >
                    {picked.length === copyable.length ? 'Hapus semua centang' : 'Centang semua'}
                  </button>
                )}
              </div>
              {sourceItems.map((r) => {
                const already = existingKeys.has(r.key);
                const on = !already && !unchecked.has(r.key);
                return (
                  <button
                    key={r.key}
                    type="button"
                    disabled={already}
                    onClick={() =>
                      setUnchecked((prev) => {
                        const next = new Set(prev);
                        if (next.has(r.key)) next.delete(r.key);
                        else next.add(r.key);
                        return next;
                      })
                    }
                    className={`flex min-h-[44px] items-center gap-2 rounded-control border px-3 py-1.5 text-left ${
                      on ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white'
                    } disabled:opacity-60`}
                  >
                    {on ? <CheckSquare className="h-4 w-4 shrink-0 text-primary-ink" /> : <Square className="h-4 w-4 shrink-0 text-slate-400" />}
                    <span className="min-w-0 flex-1">
                      <span className={`mr-1 rounded px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase ${r.item_type === 'ASET' ? 'bg-amber-50 text-amber-800' : 'bg-sky-50 text-sky-800'}`}>
                        {r.item_type === 'ASET' ? 'Aset' : 'Material'}
                      </span>
                      <strong className="text-slate-900">{r.item_name}</strong> <span className="text-slate-500">({r.item_size})</span>
                      <span className="block text-[0.625rem] text-slate-500">{already ? 'Sudah ada di tujuan' : r.origin}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {source && (
          <div className="flex justify-end gap-2 border-t border-slate-200 p-3">
            <button type="button" onClick={onClose} className="min-h-[42px] rounded-control border border-slate-300 px-4 text-sm font-bold">
              Batal
            </button>
            <button
              type="button"
              disabled={picked.length === 0}
              onClick={() => {
                onCopy(
                  picked.map(({ key: _k, origin: _o, ...r }) => r),
                  sourceName
                );
                onClose();
              }}
              className="min-h-[42px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-50"
            >
              Salin {picked.length} barang
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
