'use client';

import React, { useState } from 'react';
import { Edit3, Plus, Ruler, Trash2, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import { NumberInput } from '@/components/ui/number-input';
import { deleteUnitScale, saveUnitScale } from '@/lib/notulen9Engine';
import { describeScale } from '@/lib/unitScales';
import type { MasterUnitScale, UnitScaleScope } from '@/types/database';

type Draft = {
  scale_id?: string;
  scale_name: string;
  item_scope: UnitScaleScope;
  level_1_unit: string;
  level_2_unit: string;
  default_l1_to_l2: number | null;
  level_3_unit: string;
  default_l2_to_l3: number | null;
  notes: string;
};

const EMPTY: Draft = {
  scale_name: '',
  item_scope: 'MATERIAL',
  level_1_unit: '',
  level_2_unit: '',
  default_l1_to_l2: null,
  level_3_unit: '',
  default_l2_to_l3: null,
  notes: '',
};

/**
 * Notulen 9: Settings › Master Data › Master Skala Satuan (CRUD).
 * Material: satuan beli + konversi 1–3 tingkat (Kubik → Lonjor, Box → Pack → Biji, Botol/Kaleng/Pail, Kg, ...).
 * Aset: tipe Set (isi kelengkapan ditulis per SKU di form Aset).
 */
export function MasterUnitScalePanel() {
  const { snapshot, reload, notify } = useAppData();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [scope, setScope] = useState<UnitScaleScope>('MATERIAL');
  if (!snapshot) return null;
  const scales = (snapshot.master_unit_scales || []).filter((s) => s.item_scope === scope);

  const usage = (s: MasterUnitScale) =>
    s.item_scope === 'MATERIAL'
      ? snapshot.materials.filter((m) => m.unit_scale_id === s.scale_id).length
      : snapshot.assets.filter((a) => a.unit_scale_id === s.scale_id).length;

  const edit = (s: MasterUnitScale) =>
    setDraft({
      scale_id: s.scale_id,
      scale_name: s.scale_name,
      item_scope: s.item_scope,
      level_1_unit: s.level_1_unit,
      level_2_unit: s.level_2_unit || '',
      default_l1_to_l2: s.default_l1_to_l2,
      level_3_unit: s.level_3_unit || '',
      default_l2_to_l3: s.default_l2_to_l3,
      notes: s.notes || '',
    });

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Ruler className="h-4 w-4 text-primary-ink" /> Master Skala Satuan
            </h2>
            <p className="text-xs text-slate-500">
              Templat satuan beli & konversi berjenjang. Saat dipilih di form Material, angka konversi terisi otomatis dan tetap
              bisa diedit per barang / merk / toko.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDraft({ ...EMPTY, item_scope: scope, level_1_unit: scope === 'ASET' ? 'Set' : '' })}
            className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover sm:w-auto"
          >
            <Plus className="h-4 w-4" /> Tambah Skala
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {(['MATERIAL', 'ASET'] as const).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setScope(sc)}
              className={`min-h-[40px] rounded-control border px-3 text-xs font-bold ${
                scope === sc ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {sc === 'MATERIAL' ? 'Material' : 'Aset (Set)'} • {(snapshot.master_unit_scales || []).filter((s) => s.item_scope === sc).length}
            </button>
          ))}
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          {scales.length === 0 && (
            <div className="rounded-control border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">Belum ada skala.</div>
          )}
          {scales.map((s) => (
            <article key={s.scale_id} className="flex items-start justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900">{s.scale_name}</div>
                <div className="font-semibold text-slate-700">{describeScale(s)}</div>
                {s.notes && <div className="text-slate-500">{s.notes}</div>}
                <div className="mt-0.5 text-slate-400">Dipakai {usage(s)} barang</div>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  aria-label={`Edit ${s.scale_name}`}
                  onClick={() => edit(s)}
                  className="grid h-9 w-9 place-items-center rounded-control border border-slate-200 bg-white text-slate-700"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Hapus ${s.scale_name}`}
                  onClick={() =>
                    setConfirm({
                      title: 'Hapus skala satuan?',
                      message: `"${s.scale_name}" dihapus dari master. ${usage(s)} barang yang sudah memakainya tetap menyimpan satuan & konversinya sendiri.`,
                      confirmLabel: 'Ya, Hapus',
                      tone: 'danger',
                      onConfirm: async () => {
                        try {
                          await deleteUnitScale(snapshot, s.scale_id);
                          notify(`Skala ${s.scale_name} dihapus.`, 'success');
                          await reload();
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
                        }
                      },
                    })
                  }
                  className="grid h-9 w-9 place-items-center rounded-control border border-slate-200 bg-white text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setDraft(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await saveUnitScale(snapshot, {
                  scale_id: draft.scale_id,
                  scale_name: draft.scale_name,
                  item_scope: draft.item_scope,
                  level_1_unit: draft.level_1_unit,
                  level_2_unit: draft.item_scope === 'ASET' ? null : draft.level_2_unit || null,
                  default_l1_to_l2: draft.default_l1_to_l2,
                  level_3_unit: draft.item_scope === 'ASET' ? null : draft.level_3_unit || null,
                  default_l2_to_l3: draft.default_l2_to_l3,
                  notes: draft.notes || null,
                });
                notify(`Skala ${draft.scale_name} ${draft.scale_id ? 'diperbarui' : 'ditambahkan'}.`, 'success');
                setDraft(null);
                await reload();
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal menyimpan skala', 'error');
              }
            }}
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">{draft.scale_id ? 'Edit' : 'Tambah'} Skala Satuan</h2>
              <button type="button" aria-label="Tutup" onClick={() => setDraft(null)} className="rounded-lg border p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Nama Skala *
              <input
                required
                value={draft.scale_name}
                onChange={(e) => setDraft({ ...draft, scale_name: e.target.value })}
                placeholder="Misal: Granit 60x60 (Box → Biji)"
                className="min-h-[44px] w-full rounded-control border border-slate-300 px-3"
              />
            </label>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Untuk
              <select
                value={draft.item_scope}
                onChange={(e) => setDraft({ ...draft, item_scope: e.target.value as UnitScaleScope })}
                className="min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-2"
              >
                <option value="MATERIAL">Material</option>
                <option value="ASET">Aset (Set)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Satuan Tingkat 1 (satuan beli) *
              <input
                required
                value={draft.level_1_unit}
                onChange={(e) => setDraft({ ...draft, level_1_unit: e.target.value })}
                placeholder="Kubik / Box / Botol / Kaleng / Pail / Kg / Set"
                className="min-h-[44px] w-full rounded-control border border-slate-300 px-3"
              />
            </label>
            {draft.item_scope === 'MATERIAL' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 font-bold text-slate-700">
                    Satuan Tingkat 2
                    <input
                      value={draft.level_2_unit}
                      onChange={(e) => setDraft({ ...draft, level_2_unit: e.target.value })}
                      placeholder="Lonjor / Pack / Liter"
                      className="min-h-[44px] w-full rounded-control border border-slate-300 px-3"
                    />
                  </label>
                  <label className="flex flex-col gap-1 font-bold text-slate-700">
                    Isi per {draft.level_1_unit || 'tingkat 1'}
                    <NumberInput
                      min={0}
                      decimals={3}
                      disabled={!draft.level_2_unit}
                      value={draft.default_l1_to_l2 ?? ''}
                      onChange={(e) => setDraft({ ...draft, default_l1_to_l2: e.target.value === '' ? null : Number(e.target.value) })}
                      className="min-h-[44px] w-full rounded-control border border-slate-300 px-3 disabled:bg-slate-100"
                    />
                  </label>
                </div>
                {draft.level_2_unit && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1 font-bold text-slate-700">
                      Satuan Tingkat 3
                      <input
                        value={draft.level_3_unit}
                        onChange={(e) => setDraft({ ...draft, level_3_unit: e.target.value })}
                        placeholder="Biji"
                        className="min-h-[44px] w-full rounded-control border border-slate-300 px-3"
                      />
                    </label>
                    <label className="flex flex-col gap-1 font-bold text-slate-700">
                      Isi per {draft.level_2_unit}
                      <NumberInput
                        min={0}
                        decimals={3}
                        disabled={!draft.level_3_unit}
                        value={draft.default_l2_to_l3 ?? ''}
                        onChange={(e) => setDraft({ ...draft, default_l2_to_l3: e.target.value === '' ? null : Number(e.target.value) })}
                        className="min-h-[44px] w-full rounded-control border border-slate-300 px-3 disabled:bg-slate-100"
                      />
                    </label>
                  </div>
                )}
                <p className="text-[0.6875rem] text-slate-500">
                  Konversi bulat (52, 10, 5) dipakai menghitung stok di satuan terkecil. Konversi pecahan (0,5) disimpan sebagai catatan dan stok
                  dihitung per satuan tingkat 1.
                </p>
              </>
            )}
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Catatan
              <textarea
                rows={2}
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Misal: granit 2–6 biji/box, keramik 10–16 biji/box"
                className="w-full rounded-control border border-slate-300 px-3 py-2"
              />
            </label>
            <button type="submit" className="min-h-[46px] rounded-control bg-primary text-sm font-semibold text-primary-fg hover:bg-primary-hover">
              Simpan Skala
            </button>
          </form>
        </div>
      )}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
