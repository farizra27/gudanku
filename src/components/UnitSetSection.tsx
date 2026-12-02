'use client';

/**
 * Update 2 Des 2026 — card "Unit Set" di halaman Detail Unit (di bawah card Informasi Unit).
 * Menampilkan isi kelengkapan set sebagai daftar barang; status tiap barang bisa diubah
 * (Sehat / Rusak / Servis / Dibuang) seperti status unit.
 */
import React, { useState } from 'react';
import { Layers, Loader2 } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { statusBadgeClass } from '@/lib/notulen9Engine';
import { formatShortDate, getUserName } from '@/lib/inventoryEngine';
import Link from 'next/link';
import { UNIT_SET_STATUSES, detachUnitFromSet, getParentSetUnit, getUnitSetItems, summarizeUnitSet, updateUnitSetItemStatus } from '@/lib/unitSetEngine';
import { detailHref } from '@/lib/notulen9Engine';
import type { AssetRecord, AssetUnit, UnitSetItemStatus } from '@/types/database';

export function UnitSetSection({ unit, sku }: { unit: AssetUnit; sku: AssetRecord | null }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  if (!snapshot || !activeUser) return null;

  const items = getUnitSetItems(sku, unit, snapshot);
  if (!sku?.is_set && items.length === 0) return null;
  const canEdit = ['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role);
  const unitLocked = ['Dibuang', 'Hilang'].includes(unit.condition_status);
  const sum = summarizeUnitSet(items);
  const summary = UNIT_SET_STATUSES.filter((s) => sum[s] > 0)
    .map((s) => `${sum[s]} ${s}`)
    .join(' · ');

  const change = async (key: string, label: string, status: UnitSetItemStatus) => {
    setBusyKey(key);
    try {
      await updateUnitSetItemStatus(snapshot, unit.unit_id, key, status);
      notify(`${label} (${unit.unit_id}) → ${status}.`, 'success');
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengubah status Unit Set', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section aria-label="Unit Set" className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Layers className="h-4 w-4 shrink-0 text-primary-ink" /> Unit Set
        </h2>
        {items.length > 0 && <span className="text-xs text-slate-500">{summary}</span>}
      </div>

      {items.length === 0 ? (
        <div className="rounded-control border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500">
          Isi kelengkapan set belum ditulis. Isi lewat Edit SKU di halaman SKU Aset, contoh: 1x Mesin Bor, 2x Baterai, 1x Charger.
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-200 rounded-control border border-slate-200">
          {items.map((it) => {
            const busy = busyKey === it.key;
            return (
              <li key={it.key} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="flex min-w-0 flex-col">
                  {it.unit_id ? (
                    <Link href={detailHref(it.unit_id)} className="break-words text-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2">
                      {it.label} <span className="font-mono text-xs font-medium text-slate-500">{it.unit_id}</span>
                    </Link>
                  ) : (
                    <span className="break-words text-sm font-semibold text-slate-900">{it.label}</span>
                  )}
                  {it.unit_id && canEdit && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={async () => {
                        setBusyKey(it.key);
                        try {
                          await detachUnitFromSet(snapshot, it.unit_id!);
                          notify(`${it.unit_id} dikeluarkan dari Unit Set ${unit.unit_id}.`, 'success');
                          await reload();
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Gagal mengeluarkan unit', 'error');
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                      className="w-fit border-0 bg-transparent p-0 text-xs font-semibold text-slate-500 underline shadow-none hover:text-slate-900"
                    >
                      Keluarkan dari set
                    </button>
                  )}
                  {it.updated_at && (
                    <span className="text-xs text-slate-500">
                      Diubah {formatShortDate(it.updated_at)}
                      {it.updated_by ? ` · ${getUserName(snapshot, it.updated_by)}` : ''}
                    </span>
                  )}
                </div>
                {canEdit && !unitLocked ? (
                  <div className="relative shrink-0">
                    <select
                      aria-label={`Status ${it.label}`}
                      value={it.status}
                      disabled={busy || busyKey !== null}
                      onChange={(e) => change(it.key, it.label, e.target.value as UnitSetItemStatus)}
                      className={`min-h-[36px] cursor-pointer appearance-none rounded-full border-0 py-1 pl-3 pr-8 text-xs font-semibold ${statusBadgeClass(it.status)}`}
                    >
                      {UNIT_SET_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    {busy && (
                      <Loader2 className="pointer-events-none absolute right-8 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin" />
                    )}
                  </div>
                ) : (
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(it.status)}`}>{it.status}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {unitLocked && items.length > 0 && (
        <div className="text-xs text-slate-500">Unit berstatus {unit.condition_status}, status isi set tidak bisa diubah.</div>
      )}
    </section>
  );
}

/** Card kecil di Detail Unit Consumable yang berada di Unit Set unit lain. */
export function ParentSetNotice({ unit }: { unit: AssetUnit }) {
  const { snapshot } = useAppData();
  if (!snapshot) return null;
  const parent = getParentSetUnit(snapshot, unit);
  if (!parent) return null;
  const parentSku = snapshot.assets.find((a) => a.asset_id === parent.asset_id);
  const st = parent.set_item_status?.[`unit:${unit.unit_id}`]?.status || 'Sehat';
  return (
    <section aria-label="Bagian dari Unit Set" className="flex items-center justify-between gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex min-w-0 items-start gap-2 text-sm text-slate-700">
        <Layers className="mt-0.5 h-4 w-4 shrink-0 text-primary-ink" />
        <span className="min-w-0">
          Bagian dari Unit Set{' '}
          <Link href={detailHref(parent.unit_id)} className="font-bold text-slate-900 underline underline-offset-2">
            {parentSku?.asset_name || parent.asset_id} ({parent.unit_id})
          </Link>
        </span>
      </div>
      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(st)}`}>{st}</span>
    </section>
  );
}
