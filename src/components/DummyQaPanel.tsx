'use client';

import React, { useMemo, useState } from 'react';
import { FlaskConical, Trash2, Wand2 } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import {
  deleteAllDummyData,
  deleteDummyUnit,
  generateDummyAssets,
  getDummyUnits,
  getLocationOptions,
  getDefaultWarehouseName,
} from '@/lib/inventoryEngine';
import { NumberInput } from '@/components/ui/number-input';

/** Notulen 5 — Data Dummy QA (OWNER): generate unit Sehat/Rusak untuk uji alur Perbaiki tanpa nota/video. */
export function DummyQaPanel() {
  const { snapshot, reload, notify } = useAppData();
  const [mode, setMode] = useState<'SATUAN' | 'BATCH'>('SATUAN');
  const [count, setCount] = useState(5);
  const [damaged, setDamaged] = useState(1);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);

  const units = useMemo(() => (snapshot ? getDummyUnits(snapshot) : []), [snapshot]);
  if (!snapshot) return null;
  const locations = getLocationOptions(snapshot);
  const loc = location || getDefaultWarehouseName();
  const total = mode === 'SATUAN' ? 1 : count;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const res = await generateDummyAssets(snapshot, {
              mode,
              count: total,
              damaged: Math.min(damaged, total),
              location: loc,
              name,
            });
            notify(`${res.units.length} unit dummy dibuat (SKU ${res.sku.asset_id}).`, 'success');
            setName('');
            await reload();
          } catch (err) {
            notify((err as Error).message, 'error');
          } finally {
            setBusy(false);
          }
        }}
        className="flex h-fit flex-col gap-3 rounded-card border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <FlaskConical className="h-4 w-4 text-primary-ink" /> Generate Data Dummy QA
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Unit dummy ditandai <strong>DUMMY</strong>, SKU berawalan DMY. Unit Rusak dummy bisa langsung diuji lewat tombol
            Perbaiki tanpa wajib unggah nota/video.
          </p>
        </div>
        <div className="flex gap-2">
          {(['SATUAN', 'BATCH'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`min-h-[38px] flex-1 rounded-control border text-xs font-bold ${
                mode === m ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {m === 'SATUAN' ? 'Satuan (1 unit)' : 'Batch (banyak unit)'}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
          Nama Barang (opsional)
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Kosongkan untuk nama otomatis"
            className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {mode === 'BATCH' && (
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Jumlah Unit (maks 50)
              <NumberInput
                min={1}
                max={50}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
            Jumlah Rusak
            <NumberInput
              min={0}
              max={total}
              value={Math.min(damaged, total)}
              onChange={(e) => setDamaged(Math.max(0, Number(e.target.value) || 0))}
              className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
            />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
          Lokasi
          <select
            value={loc}
            onChange={(e) => setLocation(e.target.value)}
            className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm font-medium"
          >
            <optgroup label="Gudang">
              {locations.filter((l) => l.kind === 'GUDANG').map((l) => (
                <option key={l.value} value={l.value}>{l.label}</option>
              ))}
            </optgroup>
            <optgroup label="Proyek Aktif">
              {locations.filter((l) => l.kind === 'PROYEK').map((l) => (
                <option key={l.value} value={l.value}>{l.label}</option>
              ))}
            </optgroup>
          </select>
        </label>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
        >
          <Wand2 className="h-4 w-4" /> Generate {total} Unit Dummy
        </button>
      </form>

      <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Unit Dummy ({units.length})</h2>
          {units.length > 0 &&
            (confirmAll ? (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const n = await deleteAllDummyData(snapshot);
                      notify(`${n} unit dummy beserta SKU & riwayatnya dihapus.`, 'success');
                      setConfirmAll(false);
                      await reload();
                    } catch (err) {
                      notify((err as Error).message, 'error');
                    }
                  }}
                  className="min-h-[36px] rounded-lg bg-red-600 px-3 text-xs font-bold text-white"
                >
                  Ya, hapus semua
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAll(false)}
                  className="min-h-[36px] rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-700"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAll(true)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-300 bg-white px-3 text-xs font-bold text-slate-900"
              >
                <Trash2 className="h-3.5 w-3.5 text-red-600" /> Hapus Semua Dummy
              </button>
            ))}
        </div>
        <p className="text-[0.6875rem] text-slate-500">Hanya data bertanda dummy yang bisa dihapus di sini. Data asli tidak tersentuh.</p>
        <div className="flex max-h-[480px] flex-col gap-1.5 overflow-y-auto">
          {units.length === 0 && <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Belum ada data dummy.</div>}
          {units.map((u) => {
            const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
            return (
              <div key={u.unit_id} className="flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-slate-900">{u.unit_id}</strong>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        u.condition_status === 'Rusak' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {u.condition_status}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">DUMMY</span>
                  </div>
                  <div className="truncate text-slate-500">
                    {sku?.asset_name || u.asset_id} · {u.current_location || getDefaultWarehouseName()}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Hapus ${u.unit_id}`}
                  onClick={async () => {
                    try {
                      await deleteDummyUnit(snapshot, u.unit_id);
                      notify(`Unit dummy ${u.unit_id} dihapus.`, 'success');
                      await reload();
                    } catch (err) {
                      notify((err as Error).message, 'error');
                    }
                  }}
                  className="shrink-0 rounded-lg bg-red-100 p-2 text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
