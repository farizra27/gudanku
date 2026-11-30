'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { getTodayIsoDate, savePriceReference } from '@/lib/inventoryEngine';
import type { DiscountStatus, PriceSourceCategory } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';

export interface PriceDraft {
  kind: 'ASET' | 'MATERIAL';
  itemId: string;
  price?: number;
  store?: string;
  date?: string;
  url?: string | null;
  source?: PriceSourceCategory;
  notes?: string;
}

/** Notulen 5 — modal "Tambah Harga": Aset/Material, Harga, Toko, Tanggal, Diskon Member. */
export function PriceReferenceModal({
  draft,
  onClose,
  onSaved,
}: {
  draft: PriceDraft | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { snapshot, reload, notify } = useAppData();
  const [kind, setKind] = useState<'ASET' | 'MATERIAL'>('MATERIAL');
  const [itemId, setItemId] = useState('');
  const [price, setPrice] = useState(0);
  const [store, setStore] = useState('');
  const [date, setDate] = useState(getTodayIsoDate());
  const [discount, setDiscount] = useState<DiscountStatus>('UNKNOWN');
  const [percent, setPercent] = useState(0);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setKind(draft.kind);
    setItemId(draft.itemId);
    setPrice(draft.price || 0);
    setStore(draft.store || '');
    setDate(draft.date || getTodayIsoDate());
    setDiscount('UNKNOWN');
    setPercent(0);
    setNotes(draft.notes || '');
  }, [draft]);

  const options = useMemo(() => {
    if (!snapshot) return [];
    return kind === 'ASET'
      ? snapshot.assets
          .filter((a) => !a.is_archived)
          .map((a) => ({ id: a.asset_id, label: `${a.asset_name} (${a.size})`, unit: 'Unit' }))
      : snapshot.materials.filter((m) => !m.is_archived).map((m) => ({ id: m.material_id, label: `${m.material_name} (${m.size})`, unit: m.purchase_unit }));
  }, [snapshot, kind]);

  const stores = useMemo(() => {
    if (!snapshot) return [];
    const set = new Set<string>();
    snapshot.material_stocks.forEach((s) => s.supplier_name && set.add(s.supplier_name));
    snapshot.asset_units.forEach((u) => u.supplier_name && set.add(u.supplier_name));
    (snapshot.price_references || []).forEach((r) => r.store_name && r.store_name !== '-' && set.add(r.store_name));
    return Array.from(set).sort();
  }, [snapshot]);

  if (!draft || !snapshot) return null;
  const selected = options.find((o) => o.id === itemId) || options[0];
  const source = draft.source || 'TRANSAKSI_MANUAL';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            await savePriceReference(snapshot, {
              item_type: kind,
              item_id: selected?.id || '',
              price,
              store_name: store,
              price_date: date,
              source_category: source,
              discount_status: discount,
              discount_percent: discount === 'MEMBER_DISCOUNT' ? percent : null,
              source_url: draft.url || null,
              notes,
            });
            notify('Harga tersimpan di Riwayat Harga.', 'success');
            onSaved?.();
            onClose();
            await reload();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Gagal simpan harga', 'error');
          } finally {
            setSaving(false);
          }
        }}
        className="flex max-h-[92vh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-2xl"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            {source === 'TRANSAKSI_MANUAL' ? 'Tambah Harga' : 'Simpan Harga dari Internet'}
          </h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg border p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1.5">
          {(['MATERIAL', 'ASET'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setKind(k);
                setItemId('');
              }}
              className={`min-h-[38px] flex-1 rounded-control border text-xs font-bold ${
                kind === k ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {k === 'ASET' ? 'Aset' : 'Material'}
            </button>
          ))}
        </div>

        <label className="flex flex-col gap-1 font-bold text-slate-700">
          {kind === 'ASET' ? 'Aset (SKU)' : 'Material'} *
          <select
            value={selected?.id || ''}
            onChange={(e) => setItemId(e.target.value)}
            className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm"
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Harga / {selected?.unit || 'Unit'} (Rp) *
            <NumberInput
              min={1}
              required
              value={price || ''}
              onChange={(e) => setPrice(Number(e.target.value))}
              className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Tanggal *
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Toko *
          <input
            type="text"
            required
            list="price-store-list"
            value={store}
            onChange={(e) => setStore(e.target.value)}
            placeholder="Misal: TB Sinar Jaya"
            className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
          />
          <datalist id="price-store-list">
            {stores.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>

        <fieldset className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-3">
          <legend className="px-1 font-bold text-slate-700">Diskon Member</legend>
          <label className="flex items-center gap-2 font-semibold">
            <input type="radio" checked={discount === 'MEMBER_DISCOUNT'} onChange={() => setDiscount('MEMBER_DISCOUNT')} />
            Diskon Member
            {discount === 'MEMBER_DISCOUNT' && (
              <span className="inline-flex items-center gap-1">
                <NumberInput
                  min={0}
                  max={100}
                  value={percent}
                  onChange={(e) => setPercent(Number(e.target.value))}
                  aria-label="Persen diskon"
                  className="h-8 w-16 rounded-lg border border-slate-300 px-2 text-sm"
                />
                %
              </span>
            )}
          </label>
          <label className="flex items-center gap-2 font-semibold">
            <input type="radio" checked={discount === 'NO_DISCOUNT'} onChange={() => setDiscount('NO_DISCOUNT')} />
            Tanpa Diskon
          </label>
          <label className="flex items-center gap-2 font-semibold">
            <input type="radio" checked={discount === 'UNKNOWN'} onChange={() => setDiscount('UNKNOWN')} />
            Tidak Diketahui
          </label>
        </fieldset>

        {draft.url && (
          <div className="truncate rounded-lg bg-slate-50 px-2 py-1.5 text-[0.6875rem] text-slate-500">Sumber: {draft.url}</div>
        )}

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Catatan (opsional)"
          className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm"
        />

        <button
          type="submit"
          disabled={saving}
          className="min-h-[46px] rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
        >
          Simpan Harga
        </button>
      </form>
    </div>
  );
}
