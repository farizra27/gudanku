'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { compressEvidenceFile } from '@/lib/imageCompression';
import {
  cancelExtraProjectUnits,
  createProject,
  formatShortDate,
  getActiveExtraUnitRequests,
  requestExtraProjectUnits,
  updateProjectDetails,
} from '@/lib/inventoryEngine';
import type { ProjectRecord } from '@/types/database';
import { DistrictSelect, StoreySelect } from '@/components/DistrictSelect';
import { OwnerInput } from '@/components/OwnerInput';
import { NumberInput } from '@/components/ui/number-input';
import { isOwnerLike } from '@/lib/roles';
import { AccessBadge } from '@/components/live/AccessPicker';
import { ACCESS, ACCESS_HINT, ACCESS_LABEL, refreshAccessMap, saveAccess, type Access } from '@/lib/live/access';
import { ORIGIN_LABEL, deleteBlocker, deleteSharedProject, projectOrigin, type AppOrigin } from '@/lib/projectShare';

/**
 * Modal "Edit Detail Proyek" (Notulen 4 B.3).
 * QA 11 Des 2026: proyek dipakai bersama GudanKu & RaB.Ku → modal juga untuk Buat Proyek (project kosong)
 * dan Hapus Proyek (hanya di aplikasi asal, ditolak bila sudah dipakai aplikasi lain).
 */
export function EditProjectModal({
  project,
  open,
  onClose,
  app = 'GUDANKU',
  onDeleted,
  onCreated,
}: {
  project: ProjectRecord | null;
  open: boolean;
  onClose: () => void;
  app?: AppOrigin;
  onDeleted?: () => void;
  onCreated?: (p: ProjectRecord) => void;
}) {
  const { snapshot, reload, notify, activeUser, onlineMode } = useAppData();
  const [access, setAccess] = useState<Access>('PUBLIC');
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [address, setAddress] = useState('');
  const [maps, setMaps] = useState('');
  const [land, setLand] = useState('');
  const [banner, setBanner] = useState('');
  const [start, setStart] = useState('');
  const [estEnd, setEstEnd] = useState('');
  const [district, setDistrict] = useState('');
  const [storeys, setStoreys] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(project?.project_name || '');
    setOwner(project?.owner_name || '');
    setAddress(project?.address || '');
    setMaps(project?.google_maps_link || '');
    setLand(project?.land_area_m2 ? String(project.land_area_m2) : '');
    setBanner(project?.banner_photo_url || '');
    setStart(project?.start_date || new Date().toISOString().slice(0, 10));
    setEstEnd(project?.estimated_end_date || '');
    setDistrict(project?.district || '');
    setStoreys(project?.storeys ? String(project.storeys) : '');
    setAccess('PUBLIC');
  }, [open, project]);

  if (!open || !snapshot) return null;
  const input = 'min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-normal';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Edit Detail Proyek"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            if (!project) {
              const created = await createProject(
                snapshot,
                { project_name: name, owner_name: owner, address, google_maps_link: maps || null, land_area_m2: land ? Number(land) : null, banner_photo_url: banner || null, start_date: start, estimated_end_date: estEnd || null, district: district || null, storeys: Number(storeys) || null },
                { origin_app: app }
              );
              try {
                if (access !== 'PUBLIC') {
                  await saveAccess(created.project_id, access);
                  await refreshAccessMap();
                }
                notify(`Proyek "${created.project_name}" dibuat.`, 'success');
              } catch (err) {
                notify(`Proyek dibuat, tetapi aksesnya masih Public. ${err instanceof Error ? err.message : ''}`, 'error');
              }
              await reload();
              onCreated?.(created);
              onClose();
              return;
            }
            await updateProjectDetails(snapshot, project.project_id, {
              project_name: name,
              owner_name: owner,
              address,
              google_maps_link: maps || null,
              land_area_m2: land ? Number(land) : null,
              banner_photo_url: banner || null,
              start_date: start,
              estimated_end_date: estEnd || null,
              district: district || null,
              storeys: Number(storeys) || null,
            });
            notify('Detail proyek diperbarui.', 'success');
            await reload();
            onClose();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Gagal menyimpan detail proyek', 'error');
          } finally {
            setSaving(false);
          }
        }}
        className="flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">{project ? 'Edit Detail Proyek' : 'Buat Proyek Baru'}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg border p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Nama Proyek *
          <input required value={name} onChange={(e) => setName(e.target.value)} className={input} />
          {project && name.trim() !== project.project_name && (
            <span className="text-[0.6875rem] font-normal text-slate-500">
              Lokasi barang di proyek ini ikut diganti ke nama baru.
            </span>
          )}
        </label>
        {project && (
          <span className="text-[0.6875rem] font-normal text-slate-500">
            Proyek dibuat di <b>{ORIGIN_LABEL[projectOrigin(project)]}</b>. Data proyek dipakai bersama GudanKu &amp; RaB.Ku.
          </span>
        )}
        {!project && app === 'RABKU' && (
          <span className="text-[0.6875rem] font-normal text-slate-500">Proyek baru juga tampil di GudanKu dengan status Terjadwal.</span>
        )}
        <div className="flex flex-col gap-1 font-bold text-slate-700">
          Pemilik Rumah *
          <OwnerInput required value={owner} onChange={setOwner} />
        </div>
        {!project && app === 'RABKU' && onlineMode && (
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Access Permission
            {isOwnerLike(activeUser?.role) ? (
              <select value={access} onChange={(e) => setAccess(e.target.value as Access)} className={input} data-testid="project-access-new">
                {ACCESS.map((a) => (
                  <option key={a} value={a}>
                    {ACCESS_LABEL[a]}: {ACCESS_HINT[a]}
                  </option>
                ))}
              </select>
            ) : (
              <span className="flex items-center gap-2 font-normal text-slate-500">
                <AccessBadge access="PUBLIC" /> Bisa dibuka Admin dan semua Staff RaB.Ku.
              </span>
            )}
          </label>
        )}
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Alamat
          <input value={address} onChange={(e) => setAddress(e.target.value)} className={input} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex min-w-0 flex-col gap-1 font-bold text-slate-700">
            Lokasi (Kecamatan)
            <DistrictSelect value={district} address={address} onChange={setDistrict} className={input} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 font-bold text-slate-700">
            Tingkat Rumah
            <StoreySelect value={storeys} onChange={setStoreys} className={input} />
          </label>
        </div>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Link Google Maps
          <input value={maps} onChange={(e) => setMaps(e.target.value)} placeholder="https://maps.app.goo.gl/..." className={input} />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Luas Tanah (m²)
            <NumberInput decimals={2} min={0} value={land} onChange={(e) => setLand(e.target.value)} className={input} />
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Tanggal Mulai
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={input} />
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Estimasi Selesai
            <input type="date" value={estEnd} onChange={(e) => setEstEnd(e.target.value)} className={input} />
          </label>
        </div>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Banner Proyek (URL atau unggah foto)
          <input value={banner.startsWith('data:') ? '(foto diunggah)' : banner} onChange={(e) => setBanner(e.target.value)} className={input} />
          <input
            type="file"
            accept="image/*"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const res = await compressEvidenceFile(f);
                setBanner(res.dataUrl);
              } catch {
                notify('Gagal memproses foto banner', 'error');
              }
            }}
            className="text-[0.6875rem] font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
        >
          {project ? 'Simpan Perubahan' : 'Buat Proyek'}
        </button>
        {project && projectOrigin(project) === app && isOwnerLike(activeUser?.role) && (
          <button
            type="button"
            data-testid="project-delete"
            disabled={deleting}
            onClick={async () => {
              const why = await deleteBlocker(snapshot, project, app);
              if (why) {
                notify(why, 'error');
                return;
              }
              if (!window.confirm(`Hapus proyek "${project.project_name}"?${app === 'RABKU' ? ' Semua versi RAB proyek ini ikut terhapus.' : ''}`)) return;
              setDeleting(true);
              try {
                await deleteSharedProject(snapshot, project.project_id, app);
                notify('Proyek dihapus.', 'success');
                await reload();
                onClose();
                onDeleted?.();
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal menghapus proyek', 'error');
              } finally {
                setDeleting(false);
              }
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-control border border-red-200 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" /> Hapus Proyek
          </button>
        )}
      </form>
    </div>
  );
}

/** Modal "+ Minta Unit Tambahan" untuk kerja paralel (Notulen 3 A.2). */
export function ExtraUnitRequestModal({
  project,
  open,
  onClose,
}: {
  project: ProjectRecord;
  open: boolean;
  onClose: () => void;
}) {
  const { snapshot, reload, notify, activeUser } = useAppData();
  const [assetId, setAssetId] = useState('');
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const assets = useMemo(
    () => [...(snapshot?.assets || [])].sort((a, b) => a.asset_name.localeCompare(b.asset_name)),
    [snapshot]
  );

  if (!open || !snapshot) return null;
  const active = getActiveExtraUnitRequests(snapshot, project.project_id);
  const canManage = activeUser ? ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role) : false;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Minta Unit Tambahan"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Minta Unit Tambahan</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg border p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-slate-500">
          Untuk kerja paralel: jumlah kebutuhan unit SKU ini di {project.project_name} ditambah, lalu muncul di daftar
          kebutuhan & Urgent sampai unitnya dikirim.
        </p>
        <form
          className="flex flex-col gap-2.5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!assetId) return;
            setSaving(true);
            try {
              await requestExtraProjectUnits(snapshot, { project_id: project.project_id, asset_id: assetId, qty_extra: qty, note });
              notify('Permintaan unit tambahan tercatat.', 'success');
              setAssetId('');
              setQty(1);
              setNote('');
              await reload();
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal mencatat permintaan', 'error');
            } finally {
              setSaving(false);
            }
          }}
        >
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            SKU Aset *
            <select
              required
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm font-normal"
            >
              <option value="">Pilih SKU aset...</option>
              {assets.map((a) => (
                <option key={a.asset_id} value={a.asset_id}>
                  {a.asset_name} ({a.size}) · {a.asset_id}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Tambahan Unit *
              <NumberInput
                min={1}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-normal"
              />
            </label>
            <label className="col-span-2 flex flex-col gap-1 font-bold text-slate-700">
              Catatan
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Misal: 2 tim galian paralel"
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-normal"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={saving || !assetId || !canManage}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control bg-brand text-sm font-bold text-white disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Tambah Permintaan
          </button>
        </form>

        <div>
          <h3 className="mb-1.5 text-[0.6875rem] font-bold uppercase text-slate-500">Permintaan Aktif</h3>
          {active.length === 0 ? (
            <p className="text-slate-500">Belum ada permintaan unit tambahan.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-slate-100 rounded-control border border-slate-200">
              {active.map((r) => {
                const sku = snapshot.assets.find((a) => a.asset_id === r.asset_id);
                return (
                  <li key={r.request_id} className="flex items-center justify-between gap-2 p-2.5">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">
                        +{r.qty_extra} {sku?.asset_name || r.asset_id}
                      </div>
                      <div className="text-[0.6875rem] text-slate-500">
                        {formatShortDate(r.created_at)}
                        {r.note ? ` · ${r.note}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={async () => {
                        try {
                          await cancelExtraProjectUnits(snapshot, r.request_id);
                          notify('Permintaan dibatalkan.', 'success');
                          await reload();
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Gagal membatalkan', 'error');
                        }
                      }}
                      className="shrink-0 rounded-lg border border-red-200 px-2.5 py-1 text-[0.6875rem] font-bold text-red-700 disabled:opacity-50"
                    >
                      Batalkan
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
