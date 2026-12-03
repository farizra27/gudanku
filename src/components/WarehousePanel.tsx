'use client';

import { isOwnerLike } from '@/lib/roles';
import React, { useState } from 'react';
import Link from 'next/link';
import { Boxes, MapPin, Pencil, Plus, Star, Trash2, User, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { deleteWarehouse, getWarehouseMapsUrl, getWarehouseStockSummary, getWarehouses, saveWarehouse } from '@/lib/inventoryEngine';
import type { WarehouseRecord } from '@/types/database';

/** Notulen 5 — Gudang: CRUD gudang (Nama, Alamat, PIC) + ringkasan total aset/material.
 *  Notulen 8.1: dipindah dari menu Sidebar ke Settings › Master Data › Gudang. */
export function WarehousePanel() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [editing, setEditing] = useState<WarehouseRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [pic, setPic] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  if (!snapshot || !activeUser) return null;
  const canEdit = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);
  const isOwner = isOwnerLike(activeUser.role);
  const warehouses = getWarehouses(snapshot);

  const openForm = (w: WarehouseRecord | null) => {
    setEditing(w);
    setName(w?.warehouse_name || '');
    setAddress(w?.address || '');
    setPic(w?.pic_name || '');
    setMapsUrl(w?.google_maps_url || '');
    setFormOpen(true);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Gudang</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Daftar gudang perusahaan. Barang bisa dikirim ke proyek atau dipindah antar gudang lewat Mutasi Barang.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => openForm(null)}
            className="inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg shadow-sm hover:bg-primary-hover md:self-auto"
          >
            <Plus className="h-4 w-4" /> Tambah Gudang
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {warehouses.map((w) => {
          const sum = getWarehouseStockSummary(snapshot, w.warehouse_name);
          return (
            <article key={w.warehouse_id} className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="flex items-center gap-1.5 text-base font-bold text-slate-900">
                    <Boxes className="h-4 w-4 shrink-0 text-primary-ink" />
                    <span className="truncate">{w.warehouse_name}</span>
                  </h2>
                  {w.is_default && (
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                      <Star className="h-3 w-3" /> Gudang default
                    </span>
                  )}
                </div>
                {canEdit && (
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      aria-label={`Edit ${w.warehouse_name}`}
                      onClick={() => openForm(w)}
                      className="rounded-lg border border-slate-300 p-2 text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {isOwner && !w.is_default &&
                      (confirmDelete === w.warehouse_id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteWarehouse(snapshot, w.warehouse_id);
                              notify(`Gudang ${w.warehouse_name} dihapus.`, 'success');
                              setConfirmDelete(null);
                              await reload();
                            } catch (err) {
                              notify((err as Error).message, 'error');
                              setConfirmDelete(null);
                            }
                          }}
                          className="rounded-lg bg-red-600 px-2.5 text-xs font-bold text-white"
                        >
                          Yakin?
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Hapus ${w.warehouse_name}`}
                          onClick={() => setConfirmDelete(w.warehouse_id)}
                          className="rounded-lg bg-red-100 p-2 text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1 text-xs text-slate-600">
                <span className="inline-flex items-start gap-1.5">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" /> {w.address || 'Alamat belum diisi'}
                </span>
                {w.google_maps_url && (
                  <a
                    href={getWarehouseMapsUrl(w) || w.google_maps_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-primary-ink underline-offset-2 hover:underline"
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0" /> Rute Google Maps
                  </a>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-slate-400" /> PIC: {w.pic_name || '-'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-control bg-slate-50 p-2.5">
                  <div className="text-[0.6875rem] text-slate-500">Total Aset</div>
                  <div className="text-lg font-bold text-slate-900">{sum.assetUnitCount} <span className="text-xs font-medium text-slate-500">unit</span></div>
                  <div className="text-[0.6875rem] text-slate-500">
                    {sum.healthyUnitCount} sehat · {sum.damagedUnitCount} rusak
                  </div>
                </div>
                <div className="rounded-control bg-slate-50 p-2.5">
                  <div className="text-[0.6875rem] text-slate-500">Total Material</div>
                  <div className="text-lg font-bold text-slate-900">{sum.materialCount} <span className="text-xs font-medium text-slate-500">jenis</span></div>
                  <div className="text-[0.6875rem] text-slate-500">{sum.materialBaseQty.toLocaleString('id-ID')} biji/satuan dasar</div>
                </div>
              </div>

              <Link
                href="/barang-di-gudang"
                className="inline-flex min-h-[38px] items-center justify-center rounded-control border border-slate-300 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                Lihat Barang di Gudang
              </Link>
            </article>
          );
        })}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await saveWarehouse(snapshot, {
                  warehouse_id: editing?.warehouse_id,
                  warehouse_name: name,
                  address,
                  pic_name: pic,
                  google_maps_url: mapsUrl,
                });
                notify(editing ? 'Gudang diperbarui.' : 'Gudang baru ditambahkan.', 'success');
                setFormOpen(false);
                await reload();
              } catch (err) {
                notify((err as Error).message, 'error');
              }
            }}
            className="flex w-full max-w-md flex-col gap-3 rounded-card bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">{editing ? 'Edit Gudang' : 'Tambah Gudang'}</h2>
              <button type="button" aria-label="Tutup" onClick={() => setFormOpen(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Nama Gudang *
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="contoh: Gudang Cabang Bekasi"
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
              />
            </label>
            {editing && editing.warehouse_name !== name.trim() && name.trim() && (
              <p className="rounded-lg bg-amber-50 p-2 text-[0.6875rem] text-amber-900">
                Lokasi semua barang di gudang ini ikut berganti nama. Riwayat mutasi lama tetap menampilkan nama lama.
              </p>
            )}
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Alamat
              <textarea
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                rows={2}
                className="rounded-control border border-slate-300 px-3 py-2 text-sm font-medium"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Link Google Maps (opsional)
              <input
                type="url"
                inputMode="url"
                value={mapsUrl}
                onChange={(e) => setMapsUrl(e.target.value)}
                placeholder="https://maps.app.goo.gl/..."
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
              />
              <span className="text-[0.625rem] font-medium text-slate-400">
                Dipakai tombol Pin Lokasi di Detail Riwayat Mutasi untuk membuka rute dari lokasi Anda.
              </span>
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              PIC (Penanggung Jawab)
              <input
                type="text"
                list="gudang-pic-list"
                value={pic}
                onChange={(e) => setPic(e.target.value)}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
              />
              <datalist id="gudang-pic-list">
                {snapshot.users.filter((u) => u.is_active).map((u) => (
                  <option key={u.user_id} value={u.full_name} />
                ))}
              </datalist>
            </label>
            <button type="submit" className="min-h-[46px] rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover">
              Simpan Gudang
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
