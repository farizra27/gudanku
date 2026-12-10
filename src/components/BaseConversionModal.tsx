'use client';

import React, { useMemo, useState } from 'react';
import { ArrowRight, Scale, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { NumberInput } from '@/components/ui/number-input';
import {
  applyBaseConversion,
  canConvertToBase,
  previewBaseConversion,
  type BaseConversionPreview,
} from '@/lib/supplierUnitInput';

/**
 * Update 10 Des 2026 — "Ubah Stok ke Satuan Terkecil".
 * Material lama yang stoknya masih dihitung per Kubik dipindah ke skala 2 tingkat (Hebel Kubik → Biji).
 * Pratinjau dulu: stok per lokasi sebelum → sesudah, jumlah riwayat transaksi yang ikut dikonversi.
 */
export function BaseConversionModal({
  materialId: initialMaterialId,
  scaleId: initialScaleId,
  onClose,
  onDone,
}: {
  materialId?: string;
  scaleId?: string;
  onClose: () => void;
  onDone?: () => void;
}) {
  const { snapshot, reload, notify } = useAppData();
  const scales = useMemo(
    () => (snapshot?.master_unit_scales || []).filter((s) => s.item_scope === 'MATERIAL' && s.level_2_unit && !s.level_3_unit),
    [snapshot]
  );
  const [materialId, setMaterialId] = useState(initialMaterialId || '');
  const [scaleId, setScaleId] = useState(initialScaleId || '');
  const scale = scales.find((s) => s.scale_id === scaleId);
  const [factor, setFactor] = useState<number>(() => {
    const sc = scales.find((s) => s.scale_id === initialScaleId);
    return sc?.default_l1_to_l2 ? Math.round(Number(sc.default_l1_to_l2)) : 0;
  });
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;

  const materials = snapshot.materials.filter((m) => !m.is_archived && canConvertToBase(m));
  let preview: BaseConversionPreview | null = null;
  let error = '';
  if (materialId && scaleId) {
    try {
      preview = previewBaseConversion(snapshot, materialId, scaleId, factor);
    } catch (e) {
      error = e instanceof Error ? e.message : 'Pratinjau gagal';
    }
  }
  const fmt = (n: number) => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 3 });
  const selectCls = 'min-h-[40px] w-full rounded-control border border-slate-300 bg-white px-2.5 text-sm';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ubah Stok ke Satuan Terkecil"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Scale className="h-4 w-4 text-primary-ink" /> Ubah Stok ke Satuan Terkecil
          </h2>
          <button type="button" aria-label="Tutup" onClick={onClose} className="rounded-lg border p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-slate-500">
          Untuk material lama yang stoknya masih dihitung per satuan besar (misal hebel per Kubik). Stok dan riwayat transaksinya dikali isi per
          satuan besar, lalu selanjutnya dihitung per satuan kecil (Biji). Cek pratinjau sebelum menyimpan.
        </p>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Material
          <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className={selectCls}>
            <option value="">Pilih material…</option>
            {materials.map((m) => (
              <option key={m.material_id} value={m.material_id}>
                {m.material_name}
                {m.size && m.size !== '-' ? ` ${m.size}` : ''} · per {m.purchase_unit}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-[1.4fr_1fr] gap-2">
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Skala tujuan
            <select
              value={scaleId}
              onChange={(e) => {
                setScaleId(e.target.value);
                const sc = scales.find((s) => s.scale_id === e.target.value);
                if (sc?.default_l1_to_l2) setFactor(Math.round(Number(sc.default_l1_to_l2)));
              }}
              className={selectCls}
            >
              <option value="">Pilih skala…</option>
              {scales.map((s) => (
                <option key={s.scale_id} value={s.scale_id}>
                  {s.scale_name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Isi per {scale?.level_1_unit || 'satuan besar'}
            <NumberInput min={2} value={factor} onChange={(e) => setFactor(Number(e.target.value))} className={selectCls} />
          </label>
        </div>
        {error && <div className="rounded-control border border-amber-300 bg-amber-50 p-2 font-semibold text-amber-900">{error}</div>}
        {preview && (
          <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
            <div className="font-bold text-slate-800">
              Pratinjau: 1 {preview.scale.level_1_unit} = {preview.factor} {preview.scale.level_2_unit}
            </div>
            {preview.stocks.length === 0 ? (
              <div className="text-slate-500">Belum ada batch stok. Hanya satuan material yang diubah.</div>
            ) : (
              <table className="w-full text-left">
                <thead className="text-[0.625rem] uppercase text-slate-500">
                  <tr>
                    <th className="py-1 pr-2">Lokasi</th>
                    <th className="py-1 pr-2 text-right">Sebelum</th>
                    <th className="py-1"></th>
                    <th className="py-1 text-right">Sesudah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {preview.stocks.map((r) => (
                    <tr key={r.stock.stock_id}>
                      <td className="py-1 pr-2">
                        {r.stock.location_name || '-'}
                        {r.stock.entry_date ? <span className="text-slate-400"> · {r.stock.entry_date}</span> : null}
                      </td>
                      <td className="py-1 pr-2 text-right">
                        {fmt(r.before)} {preview!.material.purchase_unit}
                        {r.transitBefore > 0 ? ` (+${fmt(r.transitBefore)} perjalanan)` : ''}
                      </td>
                      <td className="py-1 text-slate-400">
                        <ArrowRight className="h-3 w-3" />
                      </td>
                      <td className="py-1 text-right font-bold">
                        {fmt(r.after)} {preview!.scale.level_2_unit}
                        {r.transitAfter > 0 ? ` (+${fmt(r.transitAfter)})` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="font-semibold text-slate-700">
              Total: {fmt(preview.totalBefore)} {preview.material.purchase_unit} → {fmt(preview.totalAfter)} {preview.scale.level_2_unit} ·{' '}
              {preview.trxCount} riwayat transaksi ikut dikonversi. Angka pecahan dibulatkan.
            </div>
          </div>
        )}
        <button
          type="button"
          disabled={!preview || busy}
          onClick={async () => {
            if (!preview) return;
            setBusy(true);
            try {
              await applyBaseConversion(snapshot, preview);
              notify(
                `${preview.material.material_name} sekarang dihitung per ${preview.scale.level_2_unit} (1 ${preview.scale.level_1_unit} = ${preview.factor}).`,
                'success'
              );
              await reload();
              onDone?.();
              onClose();
            } catch (e) {
              notify(e instanceof Error ? e.message : 'Gagal mengubah stok', 'error');
            } finally {
              setBusy(false);
            }
          }}
          className="min-h-[46px] rounded-control bg-primary text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
        >
          {busy ? 'Menyimpan…' : 'Ubah Stok Sekarang'}
        </button>
      </div>
    </div>
  );
}
