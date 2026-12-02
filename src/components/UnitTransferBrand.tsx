'use client';

/**
 * Update 2 Des 2026 20:52 — komponen Transfer Unit (pilih jenis transfer → keranjang) & input Merk unit.
 */
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Pencil, Tag, Truck, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ModalShell } from '@/components/Notulen10Shared';
import { normalizeLocation } from '@/lib/inventoryEngine';
import { getAttachedUnits } from '@/lib/unitSetEngine';
import { BrandInput } from '@/components/BrandInput';
import { cleanBrand, getUnitTransferChoices, setUnitsBrand, unitTransferHref } from '@/lib/unitTransferBrand';
import type { AssetUnit } from '@/types/database';

/** Pop-up pilih jenis transfer, lalu buka Mutasi Barang dengan unit sudah masuk keranjang. */
export function TransferUnitModal({ unit, onClose }: { unit: AssetUnit; onClose: () => void }) {
  const { snapshot } = useAppData();
  const router = useRouter();
  if (!snapshot) return null;
  const choices = getUnitTransferChoices(snapshot, unit);
  const sku = snapshot.assets.find((a) => a.asset_id === unit.asset_id);
  const setCount = getAttachedUnits(snapshot, unit.unit_id).length;
  const go = (mode: (typeof choices)[number]['mode']) => {
    onClose();
    router.push(unitTransferHref(mode, unit.unit_id));
  };
  return (
    <ModalShell title={`Transfer Unit ${unit.unit_id}`} icon={<Truck className="h-5 w-5 text-primary-ink" />} onClose={onClose}>
      <p className="text-slate-500">
        {sku?.asset_name || unit.asset_id} · lokasi sekarang <strong className="text-slate-800">{normalizeLocation(unit.current_location)}</strong>
        {setCount > 0 ? ` · punya ${setCount} unit di Unit Set (dikonfirmasi di keranjang)` : ''}
      </p>
      <div className="flex flex-col gap-2">
        {choices.map((c) => (
          <button
            key={c.mode}
            type="button"
            disabled={Boolean(c.disabledReason)}
            onClick={() => go(c.mode)}
            className="flex min-h-[52px] flex-col items-start justify-center gap-0.5 rounded-control border border-slate-300 px-3.5 py-2 text-left enabled:hover:border-primary enabled:hover:bg-primary-soft disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:opacity-70"
          >
            <span className="text-sm font-bold text-slate-900">{c.label}</span>
            <span className="text-[0.6875rem] font-medium text-slate-500">{c.disabledReason || c.hint}</span>
          </button>
        ))}
      </div>
      <p className="text-[0.6875rem] text-slate-500">Unit langsung masuk keranjang Transfer Barang. Lokasi tujuan dipilih di keranjang.</p>
    </ModalShell>
  );
}

/** Merk unit di daftar Unit Set: tampil "Merk: X" + tombol ubah (inline). */
export function BrandInlineEdit({ unit, canEdit }: { unit: AssetUnit; canEdit: boolean }) {
  const { snapshot, reload, notify } = useAppData();
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(unit.brand || '');
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  if (!editing) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-slate-600">
        <Tag className="h-3 w-3" /> Merk: <strong className="font-semibold text-slate-800">{cleanBrand(unit.brand) || '-'}</strong>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setVal(unit.brand || '');
              setEditing(true);
            }}
            className="inline-flex min-h-[28px] items-center gap-1 rounded-control border border-slate-300 px-2 text-[0.6875rem] font-bold text-slate-700"
          >
            <Pencil className="h-3 w-3" /> {unit.brand ? 'Ubah' : 'Isi merk'}
          </button>
        )}
      </span>
    );
  }
  const save = async () => {
    setBusy(true);
    try {
      const saved = await setUnitsBrand(snapshot, [unit.unit_id], val);
      notify(saved ? `Merk ${unit.unit_id}: ${saved}.` : `Merk ${unit.unit_id} dikosongkan.`, 'success');
      setEditing(false);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan merk', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-start gap-1.5">
      <div className="min-w-0 flex-1">
        <BrandInput value={val} onChange={setVal} disabled={busy} />
      </div>
      <button type="button" aria-label="Simpan merk" disabled={busy} onClick={save} className="grid h-11 w-11 shrink-0 place-items-center rounded-control border border-slate-300 text-emerald-700">
        <Check className="h-4 w-4" />
      </button>
      <button type="button" aria-label="Batal ubah merk" disabled={busy} onClick={() => setEditing(false)} className="grid h-11 w-11 shrink-0 place-items-center rounded-control border border-slate-300 text-slate-600">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
