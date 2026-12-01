'use client';

import React, { useMemo, useState } from 'react';
import { Edit3, Lock, Plus, Search, Trash2 } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { CategoryFormModal } from '@/components/CategoryFormModal';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import { deleteMasterCategory, getCategoryUsage } from '@/lib/inventoryEngine';
import type { MasterCategory } from '@/types/database';
import { SearchInput } from '@/components/ui/search-input';

type TypeFilter = 'ALL' | 'ASET' | 'MATERIAL';

/** Settings > Tab 3 "Master Kategori" (Notulen 3 B) — OWNER & ADMIN_GUDANG. */
export function MasterCategoryPanel() {
  const { snapshot, reload, notify } = useAppData();
  const [filter, setFilter] = useState<TypeFilter>('ALL');
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MasterCategory | null>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);

  const rows = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    return [...(snapshot.master_categories || [])]
      .filter((c) => filter === 'ALL' || c.category_type === filter)
      .filter(
        (c) =>
          !q ||
          c.category_name.toLowerCase().includes(q) ||
          c.prefix_code.toLowerCase().includes(q) ||
          c.auto_keywords.toLowerCase().includes(q)
      )
      .sort((a, b) => a.category_type.localeCompare(b.category_type) || a.prefix_code.localeCompare(b.prefix_code))
      .map((c) => ({ cat: c, usage: getCategoryUsage(snapshot, c) }));
  }, [snapshot, filter, search]);

  if (!snapshot) return null;
  const all = snapshot.master_categories || [];
  const counts = {
    ALL: all.length,
    ASET: all.filter((c) => c.category_type === 'ASET').length,
    MATERIAL: all.filter((c) => c.category_type === 'MATERIAL').length,
  };

  return (
    <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Master Kategori</h2>
          <p className="text-xs text-slate-500">
            Prefix 3 huruf dipakai untuk ID barang & stiker QR, dan dikunci setelah disimpan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-control bg-primary px-3.5 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
        >
          <Plus className="h-4 w-4" /> Kategori Baru
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5">
          {(
            [
              ['ALL', 'Semua'],
              ['ASET', 'Aset'],
              ['MATERIAL', 'Material'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`min-h-[38px] rounded-control border px-3 text-xs font-bold ${
                filter === k ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {label} ({counts[k]})
            </button>
          ))}
        </div>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute z-[1] left-3 top-2.5 h-4 w-4 text-slate-400" />
          <SearchInput
            value={search}
            onValueChange={setSearch}
            placeholder="Cari nama, prefix, atau kata kunci..."
            className="min-h-[38px] w-full rounded-control border border-slate-300 pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-control border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
          Tidak ada kategori yang cocok.
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100 rounded-control border border-slate-200">
          {rows.map(({ cat, usage }) => (
            <li key={cat.category_id} className="flex flex-wrap items-start justify-between gap-2 p-3 text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded bg-brand px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold text-primary">
                    <Lock className="h-2.5 w-2.5" />
                    {cat.prefix_code}
                  </span>
                  <span className="text-sm font-bold text-slate-900">{cat.category_name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      cat.category_type === 'ASET' ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {cat.category_type === 'ASET' ? 'Aset' : 'Material'}
                  </span>
                  {cat.is_default_standby && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      Stand-by Proyek
                    </span>
                  )}
                </div>
                {cat.auto_keywords && (
                  <p className="mt-1 line-clamp-2 text-[0.6875rem] text-slate-500">Kata kunci: {cat.auto_keywords}</p>
                )}
                <p className="mt-0.5 text-[0.6875rem] text-slate-500">
                  Dipakai: <strong>{usage.assetSkus.length}</strong> SKU Aset · <strong>{usage.materials.length}</strong>{' '}
                  Material
                  {cat.rack_note ? ` · Rak: ${cat.rack_note}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(cat);
                    setFormOpen(true);
                  }}
                  aria-label={`Edit kategori ${cat.category_name}`}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  disabled={usage.totalCount > 0}
                  title={usage.totalCount > 0 ? 'Kategori masih dipakai, tidak bisa dihapus' : 'Hapus kategori'}
                  aria-label={`Hapus kategori ${cat.category_name}`}
                  onClick={() =>
                    setConfirmReq({
                      title: 'Hapus kategori?',
                      message: `Kategori "${cat.category_name}" (${cat.prefix_code}) akan dihapus permanen.`,
                      confirmLabel: 'Ya, Hapus',
                      tone: 'danger',
                      onConfirm: async () => {
                        try {
                          await deleteMasterCategory(snapshot, cat.category_id);
                          notify(`Kategori ${cat.category_name} dihapus.`, 'success');
                          await reload();
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Gagal menghapus kategori', 'error');
                        }
                      },
                    })
                  }
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-red-200 px-2.5 text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <CategoryFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        initial={editing}
        defaultType={filter === 'MATERIAL' ? 'MATERIAL' : 'ASET'}
      />
      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
}
