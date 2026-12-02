'use client';

/**
 * Update 2 Des 2026 12:51 — alat Unit Set & Dependensi:
 *  - UnitSetBadge: badge status Unit Set di semua kartu unit aset & Detail Unit
 *  - EditUnitSetModal: Tambah / Edit Unit Set (masukkan unit di lokasi yang sama, Pindah Induk, Lepas Induk)
 *  - DetachDialog / MoveParentDialog: Lepas Induk (dengan alasan) & Pindah Induk
 *  - ParentSuggestionCard: saran pasang ke induk lain untuk unit yang lepas dari induk
 *  - DependencyPicker / DependencyModal / DependencySection: dependensi unit → unit / Unit Set lain
 */
import React, { useState } from 'react';
import Link from 'next/link';
import { GitBranch, Layers, Link2, Plus, Unlink, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ModalShell } from '@/components/Notulen10Shared';
import { SearchInput } from '@/components/ui/search-input';
import { detailHref, statusBadgeClass } from '@/lib/notulen9Engine';
import { formatShortDate, normalizeLocation } from '@/lib/inventoryEngine';
import {
  DETACH_REASONS,
  attachUnitsToSet,
  describeParentOption,
  detachUnitFromSet,
  getAttachCandidates,
  getAttachedUnits,
  getSetParentCandidates,
  getUnitSetBadge,
  moveUnitToParent,
  searchUnits,
  setUnitDependencies,
  suggestDependencies,
  suggestParentsFor,
} from '@/lib/unitSetEngine';
import type { AssetUnit } from '@/types/database';

const inputCls = 'min-h-[44px] w-full rounded-control border border-slate-300 px-3 text-sm';
const btnPrimary = 'min-h-[44px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-50';
const btnOutline = 'min-h-[44px] rounded-control border border-slate-300 px-4 text-sm font-bold text-slate-700';

function useRun() {
  const { reload, notify } = useAppData();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, ok: string, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      notify(ok, 'success');
      await reload();
      after?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan', 'error');
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

// ---------------------------------------------------------------------------- badge

export function UnitSetBadge({ unit, className = '' }: { unit: AssetUnit; className?: string }) {
  const { snapshot } = useAppData();
  if (!snapshot) return null;
  const badge = getUnitSetBadge(snapshot, unit);
  if (!badge) return null;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeClass(badge.status)} ${className}`}>
      <Layers className="h-3 w-3" /> {badge.label}
    </span>
  );
}

/** Badge untuk item kartu yang hanya punya unit_id (Barang di Gudang / Proyek). */
export function UnitSetBadgeById({ unitId }: { unitId: string }) {
  const { snapshot } = useAppData();
  const unit = snapshot?.asset_units.find((u) => u.unit_id === unitId);
  return unit ? <UnitSetBadge unit={unit} /> : null;
}

// ---------------------------------------------------------------------------- lepas & pindah induk

export function DetachDialog({ unit, onClose }: { unit: AssetUnit; onClose: () => void }) {
  const { snapshot } = useAppData();
  const { busy, run } = useRun();
  const [reason, setReason] = useState<string>(DETACH_REASONS[0]);
  const [other, setOther] = useState('');
  if (!snapshot) return null;
  const sku = snapshot.assets.find((a) => a.asset_id === unit.asset_id);
  const finalReason = reason === 'Lainnya' ? other.trim() : reason;
  return (
    <ModalShell title={`Lepas Induk ${unit.unit_id}`} icon={<Unlink className="h-5 w-5 text-primary-ink" />} onClose={() => !busy && onClose()}>
      <p className="text-slate-600">
        {sku?.asset_name || unit.asset_id} keluar dari Unit Set induknya dan berdiri sendiri di SKU {unit.asset_id}.
      </p>
      <ReasonPicker reason={reason} setReason={setReason} other={other} setOther={setOther} />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={btnOutline}>
          Batal
        </button>
        <button
          type="button"
          disabled={busy || !finalReason}
          onClick={() => run(() => detachUnitFromSet(snapshot, unit.unit_id, finalReason), `${unit.unit_id} lepas dari induk (${finalReason}).`, onClose)}
          className={btnPrimary}
        >
          Lepas Induk
        </button>
      </div>
    </ModalShell>
  );
}

export function ReasonPicker({
  reason,
  setReason,
  other,
  setOther,
}: {
  reason: string;
  setReason: (v: string) => void;
  other: string;
  setOther: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-bold text-slate-700">Alasan lepas *</span>
      <div className="flex flex-wrap gap-1.5">
        {[...DETACH_REASONS, 'Lainnya'].map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setReason(r)}
            className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold ${
              reason === r ? 'border-primary bg-primary-soft text-slate-900' : 'border-slate-300 text-slate-600'
            }`}
          >
            {r}
          </button>
        ))}
      </div>
      {reason === 'Lainnya' && (
        <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Tulis alasan…" className={inputCls} />
      )}
    </div>
  );
}

export function MoveParentDialog({ unit, onClose }: { unit: AssetUnit; onClose: () => void }) {
  const { snapshot } = useAppData();
  const { busy, run } = useRun();
  const [target, setTarget] = useState('');
  if (!snapshot) return null;
  const candidates = getSetParentCandidates(snapshot, {
    excludeUnitIds: [unit.unit_id, unit.parent_set_unit_id || ''],
    sameLocationAs: unit.current_location,
  });
  return (
    <ModalShell title={`Pindah Induk ${unit.unit_id}`} icon={<GitBranch className="h-5 w-5 text-primary-ink" />} onClose={() => !busy && onClose()}>
      {candidates.length === 0 ? (
        <p className="text-slate-600">
          Belum ada unit Alat Berat / Mesin & Power Tools lain di {normalizeLocation(unit.current_location)}. Pindah induk hanya ke unit di lokasi yang sama.
        </p>
      ) : (
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Induk baru (lokasi {normalizeLocation(unit.current_location)})
          <select value={target} onChange={(e) => setTarget(e.target.value)} className={`${inputCls} bg-white`}>
            <option value="">Pilih unit induk…</option>
            {candidates.map(({ unit: u, sku }) => (
              <option key={u.unit_id} value={u.unit_id}>
                {describeParentOption(u, sku)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={btnOutline}>
          Batal
        </button>
        <button
          type="button"
          disabled={busy || !target}
          onClick={() => run(() => moveUnitToParent(snapshot, unit.unit_id, target), `${unit.unit_id} pindah ke Unit Set ${target}.`, onClose)}
          className={btnPrimary}
        >
          Pindah Induk
        </button>
      </div>
    </ModalShell>
  );
}

/** Tombol Pindah Induk & Lepas Induk untuk unit yang berada di Unit Set. */
export function SetChildActions({ unit, compact = false }: { unit: AssetUnit; compact?: boolean }) {
  const { activeUser } = useAppData();
  const [mode, setMode] = useState<'move' | 'detach' | null>(null);
  if (!activeUser || !['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role)) return null;
  const cls = compact
    ? 'w-fit border-0 bg-transparent p-0 text-xs font-semibold text-slate-500 underline shadow-none hover:text-slate-900'
    : 'inline-flex min-h-[40px] items-center gap-1 rounded-control border border-slate-300 px-3 text-xs font-bold text-slate-700';
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button type="button" onClick={() => setMode('move')} className={cls}>
          {!compact && <GitBranch className="h-3.5 w-3.5" />} Pindah Induk
        </button>
        <button type="button" onClick={() => setMode('detach')} className={cls}>
          {!compact && <Unlink className="h-3.5 w-3.5" />} Lepas Induk
        </button>
      </div>
      {mode === 'move' && <MoveParentDialog unit={unit} onClose={() => setMode(null)} />}
      {mode === 'detach' && <DetachDialog unit={unit} onClose={() => setMode(null)} />}
    </>
  );
}

// ---------------------------------------------------------------------------- tambah / edit unit set

export function EditUnitSetModal({ parent, onClose }: { parent: AssetUnit; onClose: () => void }) {
  const { snapshot } = useAppData();
  const { busy, run } = useRun();
  const [q, setQ] = useState('');
  if (!snapshot) return null;
  const children = getAttachedUnits(snapshot, parent.unit_id);
  const loc = normalizeLocation(parent.current_location);
  const query = q.trim().toLowerCase();
  const candidates = getAttachCandidates(snapshot, parent).filter(
    ({ unit, sku }) => !query || `${sku?.asset_name || ''} ${sku?.size || ''} ${unit.unit_id}`.toLowerCase().includes(query)
  );
  return (
    <ModalShell
      title={children.length > 0 ? 'Edit Unit Set' : 'Tambah Unit Set'}
      icon={<Layers className="h-5 w-5 text-primary-ink" />}
      onClose={() => !busy && onClose()}
    >
      <p className="text-slate-500">
        Induk: <strong className="text-slate-800">{parent.unit_id}</strong> · {loc}
      </p>
      <div className="flex flex-col gap-1.5">
        <span className="font-bold text-slate-700">Unit di dalam set ({children.length})</span>
        {children.length === 0 ? (
          <div className="rounded-control border border-dashed border-slate-300 p-3 text-center text-slate-500">Belum ada unit di set ini.</div>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-200 rounded-control border border-slate-200">
            {children.map((c) => {
              const sku = snapshot.assets.find((a) => a.asset_id === c.asset_id);
              return (
                <li key={c.unit_id} className="flex flex-col gap-1 px-3 py-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {sku?.asset_name || c.asset_id} <span className="font-mono text-xs font-medium text-slate-500">{c.unit_id}</span>
                  </span>
                  <SetChildActions unit={c} compact />
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-1.5 border-t border-slate-200 pt-3">
        <span className="font-bold text-slate-700">Masukkan unit dari {loc}</span>
        <SearchInput value={q} onValueChange={setQ} placeholder="Cari nama / ID unit…" className={inputCls} />
        {candidates.length === 0 ? (
          <div className="text-slate-500">Tidak ada unit lain yang bisa dimasukkan di {loc}.</div>
        ) : (
          <ul className="flex max-h-72 flex-col divide-y divide-slate-200 overflow-y-auto rounded-control border border-slate-200">
            {candidates.slice(0, 30).map(({ unit, sku, hint }) => (
              <li key={unit.unit_id} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="flex min-w-0 flex-col">
                  <span className="break-words text-sm font-semibold text-slate-900">
                    {sku?.asset_name || unit.asset_id} {sku?.size ? <span className="font-normal text-slate-500">{sku.size}</span> : null}
                  </span>
                  <span className="text-xs text-slate-500">
                    <span className="font-mono">{unit.unit_id}</span>
                    {hint ? ` · ${hint}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => attachUnitsToSet(snapshot, [unit.unit_id], parent.unit_id), `${unit.unit_id} masuk Unit Set ${parent.unit_id}.`)}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-control border border-slate-300 px-3 text-xs font-bold text-slate-700"
                >
                  <Plus className="h-3.5 w-3.5" /> Masukkan
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-[0.6875rem] text-slate-500">
        Isi kelengkapan bawaan (misal Baterai, Charger) tetap diatur lewat Edit SKU › Isi Kelengkapan Set.
      </p>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------- saran induk (unit lepas)

export function ParentSuggestionCard({ unit }: { unit: AssetUnit }) {
  const { snapshot, activeUser } = useAppData();
  const { busy, run } = useRun();
  if (!snapshot || !activeUser || unit.parent_set_unit_id || !unit.set_detached_from) return null;
  if (!['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role)) return null;
  const suggestions = suggestParentsFor(snapshot, unit);
  return (
    <section aria-label="Saran induk Unit Set" className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <Link2 className="h-4 w-4 text-primary-ink" /> Pasang ke induk lain?
      </h2>
      <p className="text-xs text-slate-500">
        Lepas dari {unit.set_detached_from}
        {unit.set_detached_reason ? ` (${unit.set_detached_reason})` : ''}
        {unit.set_detached_at ? ` · ${formatShortDate(unit.set_detached_at)}` : ''}.
      </p>
      {suggestions.length === 0 ? (
        <div className="text-xs text-slate-500">Belum ada unit Alat Berat / Mesin & Power Tools yang bisa jadi induk.</div>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-200 rounded-control border border-slate-200">
          {suggestions.map(({ unit: p, sku, sameLocation, previous }) => (
            <li key={p.unit_id} className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex min-w-0 flex-col">
                <span className="text-sm font-semibold text-slate-900">{sku.asset_name}</span>
                <span className="text-xs text-slate-500">
                  <span className="font-mono">{p.unit_id}</span> · {normalizeLocation(p.current_location)}
                  {previous ? ' · induk lama' : ''}
                </span>
              </div>
              {sameLocation ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => attachUnitsToSet(snapshot, [unit.unit_id], p.unit_id), `${unit.unit_id} masuk Unit Set ${p.unit_id}.`)}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-control border border-slate-300 px-3 text-xs font-bold text-slate-700"
                >
                  <Link2 className="h-3.5 w-3.5" /> Pasang
                </button>
              ) : (
                <span className="shrink-0 text-right text-[0.6875rem] text-slate-500">Beda lokasi:
                  <br />
                  mutasi dulu
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------- dependensi

export function DependencyPicker({
  value,
  onChange,
  itemName,
  excludeUnitIds = [],
  location,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  itemName: string;
  excludeUnitIds?: string[];
  location?: string | null;
}) {
  const { snapshot } = useAppData();
  const [q, setQ] = useState('');
  if (!snapshot) return null;
  const exclude = [...excludeUnitIds, ...value];
  const list = q.trim() ? searchUnits(snapshot, q, exclude) : suggestDependencies(snapshot, itemName, { excludeUnitIds: exclude, location });
  const label = (id: string) => {
    const u = snapshot.asset_units.find((x) => x.unit_id === id);
    const sku = u ? snapshot.assets.find((a) => a.asset_id === u.asset_id) : null;
    return `${sku?.asset_name || id} · ${id}`;
  };
  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((id) => (
            <span key={id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-slate-900">
              <span className="truncate">{label(id)}</span>
              <button
                type="button"
                aria-label={`Hapus dependensi ${id}`}
                onClick={() => onChange(value.filter((v) => v !== id))}
                className="grid h-5 w-5 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 shadow-none"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
      <SearchInput value={q} onValueChange={setQ} placeholder="Cari unit / Unit Set tujuan…" className={inputCls} />
      <span className="text-[0.6875rem] font-medium text-slate-500">{q.trim() ? 'Hasil cari' : 'Saran'} (ketuk untuk memilih):</span>
      {list.length === 0 ? (
        <span className="text-xs text-slate-500">Tidak ada saran. Cari nama atau ID unit.</span>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {list.map((x) => (
            <button
              key={x.unit.unit_id}
              type="button"
              onClick={() => {
                onChange([...value, x.unit.unit_id]);
                setQ('');
              }}
              className="inline-flex min-h-[36px] max-w-full items-center gap-1 rounded-full border border-slate-300 px-3 text-xs font-semibold text-slate-700"
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {x.sku?.asset_name || x.unit.asset_id} · {x.unit.unit_id}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DependencyModal({ unit, onClose }: { unit: AssetUnit; onClose: () => void }) {
  const { snapshot } = useAppData();
  const { busy, run } = useRun();
  const [ids, setIds] = useState<string[]>(unit.dependency_unit_ids || []);
  if (!snapshot) return null;
  const sku = snapshot.assets.find((a) => a.asset_id === unit.asset_id);
  return (
    <ModalShell title={`Dependensi ${unit.unit_id}`} icon={<Link2 className="h-5 w-5 text-primary-ink" />} onClose={() => !busy && onClose()}>
      <p className="text-slate-500">Unit / Unit Set yang dibutuhkan agar {sku?.asset_name || unit.asset_id} bisa dipakai.</p>
      <DependencyPicker value={ids} onChange={setIds} itemName={sku?.asset_name || ''} excludeUnitIds={[unit.unit_id]} location={unit.current_location} />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={btnOutline}>
          Batal
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => setUnitDependencies(snapshot, [unit.unit_id], ids), `Dependensi ${unit.unit_id} disimpan.`, onClose)}
          className={btnPrimary}
        >
          Simpan
        </button>
      </div>
    </ModalShell>
  );
}

export function DependencySection({ unit }: { unit: AssetUnit }) {
  const { snapshot } = useAppData();
  if (!snapshot) return null;
  const deps = (unit.dependency_unit_ids || [])
    .map((id) => snapshot.asset_units.find((u) => u.unit_id === id))
    .filter((u): u is AssetUnit => Boolean(u));
  const dependents = snapshot.asset_units.filter((u) => (u.dependency_unit_ids || []).includes(unit.unit_id));
  if (deps.length === 0 && dependents.length === 0) return null;
  const row = (u: AssetUnit) => {
    const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
    return (
      <li key={u.unit_id} className="flex items-center justify-between gap-2 px-3 py-2">
        <Link href={detailHref(u.unit_id)} className="min-w-0 break-words text-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2">
          {sku?.asset_name || u.asset_id} <span className="font-mono text-xs font-medium text-slate-500">{u.unit_id}</span>
        </Link>
        <span className="shrink-0 text-xs text-slate-500">{normalizeLocation(u.current_location)}</span>
      </li>
    );
  };
  return (
    <section aria-label="Dependensi" className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <Link2 className="h-4 w-4 text-primary-ink" /> Dependensi
      </h2>
      {deps.length > 0 && (
        <>
          <span className="text-xs font-semibold text-slate-500">Membutuhkan</span>
          <ul className="flex flex-col divide-y divide-slate-200 rounded-control border border-slate-200">{deps.map(row)}</ul>
        </>
      )}
      {dependents.length > 0 && (
        <>
          <span className="text-xs font-semibold text-slate-500">Dibutuhkan oleh</span>
          <ul className="flex flex-col divide-y divide-slate-200 rounded-control border border-slate-200">{dependents.map(row)}</ul>
        </>
      )}
    </section>
  );
}
