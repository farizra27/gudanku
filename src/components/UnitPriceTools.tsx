'use client';

/**
 * Update 2 Des 2026 21:19:
 *  - UnitPriceEditor: bagian "Edit Harga" (atau "Input Harga Awal Beli" bila harga Rp0) di modal Edit Unit
 *  - PriceChangeHistory: riwayat kenaikan / penurunan harga (seperti data inflasi) di Detail Unit & Riwayat Harga
 */
import React, { useState } from 'react';
import { Banknote, Ruler, TrendingDown, TrendingUp } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { NumberInput } from '@/components/ui/number-input';
import { formatRupiah, formatShortDate, getUserName } from '@/lib/inventoryEngine';
import { changeUnitSpec, getPriceChanges, updateUnitPurchasePrice } from '@/lib/unitPriceEngine';
import type { AssetUnit } from '@/types/database';

const inputCls = 'min-h-[44px] w-full rounded-control border border-slate-300 px-3 text-sm';

export function UnitPriceEditor({ unit }: { unit: AssetUnit }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const current = Number(unit.purchase_price || 0);
  const isInitial = !(current > 0);
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState<number>(current);
  const [date, setDate] = useState<string>((unit.purchase_date || new Date().toISOString()).slice(0, 10));
  const [busy, setBusy] = useState(false);
  if (!snapshot || !activeUser || !['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role)) return null;
  const title = isInitial ? 'Input Harga Awal Beli' : 'Edit Harga';
  const save = async () => {
    setBusy(true);
    try {
      await updateUnitPurchasePrice(snapshot, unit.unit_id, price, date);
      notify(`${title} ${unit.unit_id}: ${formatRupiah(price)} tersimpan & tercatat di Riwayat Harga.`, 'success');
      await reload();
      setOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan harga', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5 font-bold text-slate-700">
            <Banknote className="h-4 w-4 text-primary-ink" /> {title}
          </span>
          <span className="text-[0.6875rem] text-slate-500">
            {isInitial ? 'Harga beli unit ini masih Rp0.' : `Saat ini ${formatRupiah(current)}${unit.purchase_date ? ` · ${formatShortDate(unit.purchase_date)}` : ''}`}
          </span>
        </div>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="min-h-[40px] shrink-0 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700">
            {isInitial ? 'Input' : 'Ubah'}
          </button>
        )}
      </div>
      {open && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Harga (Rp) *
              <NumberInput min={0} value={price} onChange={(e) => setPrice(Number(e.target.value))} placeholder="0" className={inputCls} />
            </label>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Tanggal beli
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            </label>
          </div>
          <span className="text-[0.6875rem] text-slate-500">Harga lama tetap tersimpan di riwayat perubahan harga. Total nilai barang ikut memakai harga baru.</span>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-[40px] rounded-control border border-slate-300 bg-white text-xs font-bold text-slate-700">
              Batal
            </button>
            <button
              type="button"
              disabled={busy || !(price > 0)}
              onClick={save}
              className="min-h-[40px] rounded-control bg-primary text-xs font-bold text-primary-fg disabled:opacity-50"
            >
              {busy ? 'Menyimpan...' : 'Simpan Harga'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Edit Spesifikasi / Ukuran khusus unit ini. Karena ukuran tersimpan di SKU, unit pindah ke SKU dengan ukuran baru
 * (SKU yang sudah ada atau SKU baru). Unit lain di SKU lama tetap.
 */
export function UnitSpecEditor({ unit }: { unit: AssetUnit }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const sku = snapshot?.assets.find((a) => a.asset_id === unit.asset_id) || null;
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState(sku?.size || '');
  const [busy, setBusy] = useState(false);
  if (!snapshot || !activeUser || !sku || !['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role)) return null;
  const others = snapshot.asset_units.filter((u) => u.asset_id === sku.asset_id && u.unit_id !== unit.unit_id && !u.is_archived).length;
  const save = async () => {
    setBusy(true);
    try {
      const res = await changeUnitSpec(snapshot, unit.unit_id, size);
      notify(
        `Spesifikasi ${unit.unit_id} → ${size.trim()}. Unit pindah ke ${res.created ? 'SKU baru' : 'SKU'} ${res.skuId}.`,
        'success'
      );
      await reload();
      setOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan spesifikasi', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5 font-bold text-slate-700">
            <Ruler className="h-4 w-4 text-primary-ink" /> Edit Spesifikasi / Ukuran
          </span>
          <span className="text-[0.6875rem] text-slate-500">
            Saat ini {sku.size || '-'} · SKU {sku.asset_id}
          </span>
        </div>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="min-h-[40px] shrink-0 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700">
            Ubah
          </button>
        )}
      </div>
      {open && (
        <>
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Spesifikasi / Ukuran baru *
            <input value={size} onChange={(e) => setSize(e.target.value)} placeholder="Misal 350 Liter" className={inputCls} />
          </label>
          <span className="text-[0.6875rem] text-slate-500">
            Khusus unit {unit.unit_id}: unit ini pindah ke SKU {sku.asset_name} {size.trim() || '…'} (SKU yang sudah ada, atau SKU baru).
            ID unit tetap{others > 0 ? `, ${others} unit lain tetap di SKU ${sku.asset_id}` : ''}.
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-[40px] rounded-control border border-slate-300 bg-white text-xs font-bold text-slate-700">
              Batal
            </button>
            <button
              type="button"
              disabled={busy || !size.trim() || size.trim() === (sku.size || '').trim()}
              onClick={save}
              className="min-h-[40px] rounded-control bg-primary text-xs font-bold text-primary-fg disabled:opacity-50"
            >
              {busy ? 'Menyimpan...' : 'Simpan Spesifikasi'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Riwayat perubahan harga: per unit (Detail Unit) atau semua unit satu SKU (Riwayat Harga). */
export function PriceChangeHistory({ unitId, assetId, showUnit = false }: { unitId?: string; assetId?: string; showUnit?: boolean }) {
  const { snapshot } = useAppData();
  if (!snapshot) return null;
  const rows = getPriceChanges(snapshot, { unitId, assetId });
  if (rows.length === 0) return null;
  return (
    <section aria-label="Riwayat Perubahan Harga" className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <TrendingUp className="h-4 w-4 text-primary-ink" /> Riwayat Perubahan Harga
      </h2>
      <ul className="flex flex-col divide-y divide-slate-200 rounded-control border border-slate-200">
        {rows.map((r, i) => {
          const up = r.to_price >= r.from_price;
          return (
            <li key={`${r.unit_id}-${r.at}-${i}`} className="flex items-start justify-between gap-2 px-3 py-2">
              <div className="flex min-w-0 flex-col">
                {showUnit && <span className="font-mono text-[0.625rem] text-slate-500">{r.unit_id}</span>}
                <span className="break-words text-sm font-semibold text-slate-900">
                  {r.from_price > 0 ? `${formatRupiah(r.from_price)} → ` : 'Harga awal '}
                  {formatRupiah(r.to_price)}
                </span>
                <span className="text-xs text-slate-500">
                  Diubah {formatShortDate(r.at)} · {getUserName(snapshot, r.by)}
                  {r.to_date && r.to_date !== r.from_date ? ` · tgl beli ${formatShortDate(r.to_date)}` : ''}
                </span>
              </div>
              {r.pct !== null && (
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                    up ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                  {r.pct > 0 ? '+' : ''}
                  {r.pct.toLocaleString('id-ID')}%
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
