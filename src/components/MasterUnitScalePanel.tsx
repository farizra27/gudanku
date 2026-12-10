'use client';

import React, { useState } from 'react';
import { Edit3, Plus, Ruler, Scale, Trash2, X } from 'lucide-react';
import { BaseConversionModal } from '@/components/BaseConversionModal';
import { useAppData } from '@/context/AppDataContext';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import { NumberInput } from '@/components/ui/number-input';
import { deleteUnitScale, saveUnitScale } from '@/lib/notulen9Engine';
import { cleanUnitList, describeScale, isManualScale } from '@/lib/unitScales';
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
  // Notulen 10: skala "Manual" = daftar satuan bebas
  is_manual?: boolean;
  custom_units?: string[];
  // Update 10 Des 2026: konversi tidak pasti (hebel) — Masuk Suplier isi dua satuan
  uncertain_conversion?: boolean;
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
  const [newUnit, setNewUnit] = useState('');
  const [convertScaleId, setConvertScaleId] = useState<string | null>(null);
  if (!snapshot) return null;
  // Notulen 10: skala Manual selalu di urutan pertama
  const scales = (snapshot.master_unit_scales || [])
    .filter((s) => s.item_scope === scope)
    .sort((a, b) => Number(isManualScale(b)) - Number(isManualScale(a)));
  const addUnit = () => {
    if (!draft || !newUnit.trim()) return;
    setDraft({ ...draft, custom_units: cleanUnitList([...(draft.custom_units || []), newUnit]) });
    setNewUnit('');
  };

  const usage = (s: MasterUnitScale) =>
    isManualScale(s)
      ? snapshot.materials.filter((m) => !m.unit_scale_id && !m.is_archived).length
      : s.item_scope === 'MATERIAL'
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
      is_manual: isManualScale(s),
      custom_units: cleanUnitList(s.custom_units || []),
      uncertain_conversion: Boolean(s.uncertain_conversion),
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
              {sc === 'MATERIAL' ? 'Material' : 'Aset (Set)'} · {(snapshot.master_unit_scales || []).filter((s) => s.item_scope === sc).length}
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
                <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  {s.scale_name}
                  {isManualScale(s) && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[0.6875rem] font-medium text-slate-700">Satuan bebas</span>}
                  {s.uncertain_conversion && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[0.6875rem] font-medium text-amber-800">Hitung nyata</span>
                  )}
                </div>
                <div className="font-semibold text-slate-700">{describeScale(s)}</div>
                {s.notes && <div className="text-slate-500">{s.notes}</div>}
                <div className="mt-0.5 text-slate-400">Dipakai {usage(s)} barang</div>
                {s.uncertain_conversion && (
                  <button
                    type="button"
                    onClick={() => setConvertScaleId(s.scale_id)}
                    className="mt-1.5 inline-flex min-h-[32px] items-center gap-1 rounded-control border border-slate-300 bg-white px-2.5 text-[0.6875rem] font-bold text-slate-700"
                  >
                    <Scale className="h-3.5 w-3.5" /> Ubah stok barang lama ke skala ini
                  </button>
                )}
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
                {!isManualScale(s) && (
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
                )}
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
                  custom_units: draft.is_manual ? cleanUnitList(draft.custom_units || []) : null,
                  uncertain_conversion: !draft.is_manual && draft.item_scope === 'MATERIAL' && Boolean(draft.uncertain_conversion),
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
              <h2 className="text-base font-bold text-slate-900">
                {draft.is_manual ? 'Edit Skala Manual' : `${draft.scale_id ? 'Edit' : 'Tambah'} Skala Satuan`}
              </h2>
              <button type="button" aria-label="Tutup" onClick={() => setDraft(null)} className="rounded-lg border p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            {draft.is_manual ? (
              <div className="flex flex-col gap-2">
                <p className="text-slate-500">
                  Satuan di bawah muncul di pilihan <strong>Manual</strong> pada form Material (Satuan Beli). Tambahkan misalnya{' '}
                  <strong>Batang</strong> untuk pipa atau <strong>Lembar</strong> untuk triplek.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(draft.custom_units || []).map((u) => (
                    <span key={u} className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-slate-300 pl-3 pr-1 text-xs font-semibold text-slate-800">
                      {u}
                      <button
                        type="button"
                        aria-label={`Hapus satuan ${u}`}
                        onClick={() => setDraft({ ...draft, custom_units: (draft.custom_units || []).filter((x) => x !== u) })}
                        className="grid h-7 w-7 place-items-center rounded-full text-slate-500 hover:bg-slate-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addUnit();
                      }
                    }}
                    placeholder="Satuan baru, misal Batang"
                    aria-label="Satuan baru"
                    className="min-h-[44px] w-full min-w-0 flex-1 rounded-control border border-slate-300 px-3 text-base sm:text-sm"
                  />
                  <button
                    type="button"
                    onClick={addUnit}
                    disabled={!newUnit.trim()}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-control border border-slate-300 px-3 font-bold text-slate-800 disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" /> Tambah
                  </button>
                </div>
              </div>
            ) : (
            <>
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
                {draft.level_2_unit && !draft.level_3_unit && (
                  <label className="flex items-start gap-2 rounded-control border border-amber-200 bg-amber-50 p-2.5 text-[0.6875rem] text-amber-900">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={Boolean(draft.uncertain_conversion)}
                      onChange={(e) => setDraft({ ...draft, uncertain_conversion: e.target.checked })}
                    />
                    <span>
                      <strong>Konversi tidak pasti, hitung nyata saat datang</strong> (misal hebel: 1 Kubik ≈ 83 Biji). Stok dihitung per{' '}
                      {draft.level_2_unit || 'tingkat 2'}, dan di Masuk Suplier diisi dua angka: jumlah {draft.level_1_unit || 'tingkat 1'} dan
                      jumlah {draft.level_2_unit || 'tingkat 2'} yang benar-benar datang. Isi per {draft.level_1_unit || 'tingkat 1'} di atas
                      menjadi saran otomatis.
                    </span>
                  </label>
                )}
              </>
            )}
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
      {convertScaleId && <BaseConversionModal scaleId={convertScaleId} onClose={() => setConvertScaleId(null)} />}
    </div>
  );
}
