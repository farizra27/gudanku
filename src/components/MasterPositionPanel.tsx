'use client';

import React, { useMemo, useState } from 'react';
import { MapPin, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { deleteAccuratePosition, getWarehouses, saveAccuratePosition } from '@/lib/inventoryEngine';
import type { AccuratePosition, PositionScope } from '@/types/database';

/** Notulen 5 — Master Posisi Akurat: posisi per gudang (GUDANG) dan posisi bersama semua proyek (PROYEK). */
export function MasterPositionPanel() {
  const { snapshot, reload, notify } = useAppData();
  const warehouses = snapshot ? getWarehouses(snapshot) : [];
  const [scope, setScope] = useState<PositionScope>('GUDANG');
  const [warehouseId, setWarehouseId] = useState<string>('');
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<AccuratePosition | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const activeWarehouseId = warehouseId || warehouses[0]?.warehouse_id || '';

  const list = useMemo(() => {
    const all = snapshot?.accurate_positions || [];
    return all
      .filter((p) => p.scope_type === scope && (scope === 'PROYEK' || p.warehouse_id === activeWarehouseId))
      .sort((a, b) => a.position_name.localeCompare(b.position_name));
  }, [snapshot, scope, activeWarehouseId]);

  if (!snapshot) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveAccuratePosition(snapshot, {
        position_id: editing?.position_id,
        scope_type: scope,
        warehouse_id: scope === 'GUDANG' ? activeWarehouseId : null,
        position_name: name,
      });
      notify(editing ? 'Posisi akurat diperbarui.' : 'Posisi akurat ditambahkan.', 'success');
      setName('');
      setEditing(null);
      await reload();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <MapPin className="h-4 w-4 text-primary-ink" /> Master Posisi Akurat
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Posisi Gudang berlaku untuk satu gudang. Posisi Proyek dipakai bersama oleh semua proyek. Daftar ini muncul sebagai
          saran saat memilih Posisi Akurat di form barang dan mutasi.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(['GUDANG', 'PROYEK'] as PositionScope[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setScope(s);
              setEditing(null);
              setName('');
            }}
            className={`min-h-[38px] rounded-control border px-3 text-xs font-bold ${
              scope === s ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            {s === 'GUDANG' ? 'Per Gudang' : 'Proyek (Shared)'}
          </button>
        ))}
        {scope === 'GUDANG' && (
          <select
            aria-label="Pilih gudang"
            value={activeWarehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            className="min-h-[38px] rounded-control border border-slate-300 bg-white px-3 text-xs font-bold"
          >
            {warehouses.map((w) => (
              <option key={w.warehouse_id} value={w.warehouse_id}>
                {w.warehouse_name}
              </option>
            ))}
          </select>
        )}
      </div>

      <form onSubmit={submit} className="flex flex-wrap gap-2">
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={scope === 'GUDANG' ? 'contoh: di rak A bagian depan' : 'contoh: di lantai 3'}
          className="min-h-[42px] min-w-0 flex-1 rounded-control border border-slate-300 px-3 text-sm"
        />
        <button
          type="submit"
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg"
        >
          {editing ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {editing ? 'Simpan' : 'Tambah'}
        </button>
        {editing && (
          <button
            type="button"
            aria-label="Batal edit"
            onClick={() => {
              setEditing(null);
              setName('');
            }}
            className="inline-flex min-h-[42px] items-center rounded-control border border-slate-300 px-3 text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </form>

      <div className="flex flex-col gap-1.5">
        {list.length === 0 && <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Belum ada posisi.</div>}
        {list.map((p) => (
          <div
            key={p.position_id}
            className="flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
          >
            <span className="font-semibold text-slate-800">{p.position_name}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={`Edit ${p.position_name}`}
                onClick={() => {
                  setEditing(p);
                  setName(p.position_name);
                }}
                className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              {confirmDelete === p.position_id ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await deleteAccuratePosition(snapshot, p.position_id);
                      notify('Posisi dihapus.', 'success');
                      setConfirmDelete(null);
                      await reload();
                    } catch (err) {
                      notify((err as Error).message, 'error');
                    }
                  }}
                  className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white"
                >
                  Yakin hapus?
                </button>
              ) : (
                <button
                  type="button"
                  aria-label={`Hapus ${p.position_name}`}
                  onClick={() => setConfirmDelete(p.position_id)}
                  className="rounded-lg bg-red-100 p-2 text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
