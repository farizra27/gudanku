'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, Archive, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import {
  FORCE_ARCHIVE_PHRASE,
  forceArchiveSku,
  getSkuLinkedUnitStats,
  getUnitConditionLabel,
  restoreArchivedSku,
} from '@/lib/inventoryEngine';
import type { AssetRecord } from '@/types/database';
import { Boxes, Package, Wrench } from 'lucide-react';
import { SuperDeleteDialog, SUPER_DELETE_OUTLINE_CLASS, type SuperDeleteTarget } from '@/components/Notulen9Shared';
import { getMaterialTotalStock, restoreArchivedMaterial, restoreArchivedUnit } from '@/lib/notulen9Engine';
import { SearchInput } from '@/components/ui/search-input';

/**
 * Notulen 9: Arsip SKU & Material (Recycle Bin) dibagi 2 tab:
 *  - Master Aset (SKU): Super Delete SKU (Notulen 7) + Recycle Bin SKU & unit Hilang/Dibuang.
 *  - Master Material : Super Delete material berstok 0 + Recycle Bin material.
 */
export function SkuArchivePanel() {
  const [tab, setTab] = useState<'ASET' | 'MATERIAL'>('ASET');
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="Arsip" className="grid grid-cols-2 gap-2 md:flex">
        {(
          [
            { id: 'ASET', label: 'Master Aset (SKU)', icon: Wrench },
            { id: 'MATERIAL', label: 'Master Material', icon: Package },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border px-3 text-xs font-bold ${
              tab === t.id ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>
      {tab === 'ASET' ? <AssetSkuArchiveTab /> : <MaterialArchiveTab />}
    </div>
  );
}

function MaterialArchiveTab() {
  const { snapshot, reload, notify } = useAppData();
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<SuperDeleteTarget | null>(null);
  if (!snapshot) return null;
  const q = query.trim().toLowerCase();
  const zeroStock = snapshot.materials
    .filter((m) => !m.is_archived && getMaterialTotalStock(snapshot, m.material_id) <= 0)
    .filter((m) => !q || m.material_name.toLowerCase().includes(q) || m.material_id.toLowerCase().includes(q))
    .sort((a, b) => a.material_name.localeCompare(b.material_name));
  const archived = snapshot.materials
    .filter((m) => m.is_archived)
    .sort((a, b) => (b.archived_at || '').localeCompare(a.archived_at || ''));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Boxes className="h-4 w-4 text-primary-ink" /> Material Stok 0 ({zeroStock.length})
        </h2>
        <p className="text-xs text-slate-500">
          Hanya Master Material yang stoknya <strong>0</strong> di semua gudang & proyek yang bisa di-Super Delete. Riwayat
          transaksinya tetap tersimpan dan bisa dipulihkan.
        </p>
        <SearchInput
          value={query}
          onValueChange={setQuery}
          placeholder="Cari nama atau kode material..."
          className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
        />
        <div className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto">
          {zeroStock.length === 0 && <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Tidak ada material berstok 0.</div>}
          {zeroStock.map((m) => (
            <div key={m.material_id} className="flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="min-w-0">
                <strong className="block truncate text-slate-900">{m.material_name}</strong>
                <div className="truncate text-slate-500">
                  {m.material_id} · {m.size || '-'} · stok 0
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTarget({ kind: 'MATERIAL', id: m.material_id, name: m.material_name })}
                className={SUPER_DELETE_OUTLINE_CLASS}
              >
                <ShieldAlert className="h-3.5 w-3.5 text-red-600" /> Super Delete
              </button>
            </div>
          ))}
        </div>
      </section>
      <section className="flex h-fit flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Archive className="h-4 w-4 text-slate-600" /> Recycle Bin Material ({archived.length})
        </h2>
        {archived.length === 0 && <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Belum ada material di Recycle Bin.</div>}
        {archived.map((m) => (
          <div key={m.material_id} className="flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <div className="min-w-0">
              <strong className="block truncate text-slate-900">{m.material_name}</strong>
              <div className="truncate text-slate-500">
                {m.material_id} · {m.archived_at ? new Date(m.archived_at).toLocaleDateString('id-ID') : '-'}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await restoreArchivedMaterial(snapshot, m.material_id);
                  notify(`Material ${m.material_name} dipulihkan.`, 'success');
                  await reload();
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Gagal memulihkan material', 'error');
                }
              }}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-control border border-slate-300 bg-white px-3 font-bold text-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Pulihkan
            </button>
          </div>
        ))}
      </section>
      <SuperDeleteDialog target={target} onClose={() => setTarget(null)} />
    </div>
  );
}

/**
 * Notulen 7: Tab Arsip SKU (khusus OWNER).
 *  - SKU Aktif  : tombol Super Delete per SKU → arsip paksa ke Recycle Bin walau masih ada unit,
 *                 lewat 2 tahap konfirmasi (Tahap 1 dampak unit, Tahap 2 ketik "HAPUS SKU").
 *  - Recycle Bin: SKU hasil Super Delete, bisa dipulihkan.
 */
function AssetSkuArchiveTab() {
  const { snapshot, reload, notify } = useAppData();
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<AssetRecord | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);

  const q = query.trim().toLowerCase();
  const activeSkus = useMemo(
    () =>
      (snapshot?.assets || [])
        .filter((a) => !a.is_archived)
        .filter((a) => !q || a.asset_name.toLowerCase().includes(q) || a.asset_id.toLowerCase().includes(q))
        .sort((a, b) => a.asset_name.localeCompare(b.asset_name)),
    [snapshot, q]
  );
  const archivedSkus = useMemo(
    () =>
      (snapshot?.assets || [])
        .filter((a) => a.is_archived)
        .sort((a, b) => (b.archived_at || '').localeCompare(a.archived_at || '')),
    [snapshot]
  );

  if (!snapshot) return null;

  const stats = target ? getSkuLinkedUnitStats(snapshot, target.asset_id) : null;
  const close = () => {
    if (busy) return;
    setTarget(null);
    setStep(1);
    setPhrase('');
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <ShieldAlert className="h-4 w-4 text-red-600" /> SKU Aktif ({snapshot.assets.filter((a) => !a.is_archived).length})
        </h2>
        <p className="text-xs text-slate-500">
          Super Delete SKU hanya untuk SKU yang <strong>tidak punya unit</strong> atau <strong>semua unitnya Hilang / Dibuang</strong>
          (unit Sehat / Rusak / Servis menahan Super Delete). SKU & unitnya disembunyikan dari menu utama, saran autocomplete, transfer dan
          scan QR. Riwayat tetap utuh dan bisa dipulihkan. Super Delete tidak ada lagi di tampilan utama — hanya di sini.
        </p>
        <SearchInput
          value={query}
          onValueChange={setQuery}
          placeholder="Cari nama atau kode SKU..."
          className="min-h-[44px] rounded-control border border-slate-300 px-3 text-base sm:text-sm"
        />
        <div className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto">
          {activeSkus.length === 0 && (
            <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Tidak ada SKU aktif yang cocok.</div>
          )}
          {activeSkus.map((a) => {
            const st = getSkuLinkedUnitStats(snapshot, a.asset_id);
            // Update 2 Des 2026 21:11: hanya bila unit = 0 atau semua unit Hilang / Dibuang
            const liveUnits = snapshot.asset_units.filter((u) => u.asset_id === a.asset_id && !u.is_archived);
            const blocked = liveUnits.filter((u) => u.condition_status !== 'Dibuang' && u.condition_status !== 'Hilang');
            const blockReason =
              blocked.length > 0
                ? `Masih ada ${blocked.length} unit belum Hilang/Dibuang (${Array.from(new Set(blocked.map((u) => getUnitConditionLabel(u)))).join(', ')})`
                : null;
            return (
              <div
                key={a.asset_id}
                className="flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <strong className="block truncate text-slate-900">{a.asset_name}</strong>
                  <div className="truncate text-slate-500">
                    {a.asset_id} · {a.size || '-'} · {st.activeUnits} unit aktif
                  </div>
                  {blockReason && <div className="text-[0.6875rem] text-slate-500">{blockReason}</div>}
                </div>
                <button
                  type="button"
                  disabled={Boolean(blockReason)}
                  title={blockReason || undefined}
                  onClick={() => {
                    setTarget(a);
                    setStep(1);
                    setPhrase('');
                  }}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-control bg-red-600 px-3 font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                >
                  <ShieldAlert className="h-3.5 w-3.5" /> Super Delete
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <UnitSuperDeleteSection />

      <section className="flex h-fit flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Archive className="h-4 w-4 text-slate-600" /> Recycle Bin ({archivedSkus.length + snapshot.asset_units.filter((u) => u.is_archived).length})
        </h2>
        <p className="text-xs text-slate-500">
          SKU di sini disembunyikan dari Master Aset dan saran Tambah Barang, tetapi riwayatnya tetap utuh. Pulihkan bila salah arsip.
        </p>
        {archivedSkus.length === 0 && (
          <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Belum ada SKU yang diarsipkan.</div>
        )}
        {/* Notulen 9: unit Hilang/Dibuang hasil Super Delete per unit */}
        {snapshot.asset_units
          .filter((u) => u.is_archived)
          .sort((a, b) => (b.archived_at || '').localeCompare(a.archived_at || ''))
          .map((u) => {
            const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
            return (
              <div key={u.unit_id} className="flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <strong className="block truncate text-slate-900">
                    Unit {u.unit_id} · {u.condition_status}
                  </strong>
                  <div className="truncate text-slate-500">
                    {sku?.asset_name || u.asset_id} · {u.archived_at ? new Date(u.archived_at).toLocaleDateString('id-ID') : '-'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await restoreArchivedUnit(snapshot, u.unit_id);
                      notify(`Unit ${u.unit_id} dipulihkan.`, 'success');
                      await reload();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Gagal memulihkan unit', 'error');
                    }
                  }}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-control border border-slate-300 bg-white px-3 font-bold text-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Pulihkan
                </button>
              </div>
            );
          })}
        {archivedSkus.map((a) => {
          const st = getSkuLinkedUnitStats(snapshot, a.asset_id);
          return (
            <div key={a.asset_id} className="flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="min-w-0">
                <strong className="block truncate text-slate-900">{a.asset_name}</strong>
                <div className="truncate text-slate-500">
                  {a.asset_id} · {st.activeUnits} unit ikut diarsipkan · {a.archived_at ? new Date(a.archived_at).toLocaleDateString('id-ID') : '-'}
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await restoreArchivedSku(snapshot, a.asset_id);
                    notify(`SKU ${a.asset_name} dipulihkan.`, 'success');
                    await reload();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Gagal memulihkan SKU', 'error');
                  }
                }}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-control border border-slate-300 bg-white px-3 font-bold text-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Pulihkan
              </button>
            </div>
          );
        })}
      </section>

      {target && stats && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={close}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={step === 1 ? 'Super Delete Tahap 1: Peringatan dampak unit' : 'Super Delete Tahap 2: Verifikasi frasa'}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto flex w-full max-w-md flex-col gap-3 rounded-card bg-white p-5 text-sm shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-red-100 text-red-700">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[0.6875rem] font-bold uppercase tracking-wide text-red-700">Tahap {step} dari 2</div>
                  <h2 className="text-base font-bold text-slate-900">
                    {step === 1 ? 'Peringatan Dampak Unit' : 'Verifikasi Super Delete'}
                  </h2>
                </div>
              </div>
              <button type="button" aria-label="Tutup" onClick={close} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            {step === 1 ? (
              <>
                <p className="text-xs leading-relaxed text-slate-600">
                  SKU <strong className="text-slate-900">{target.asset_name}</strong> ({target.asset_id}) masih terhubung dengan:
                </p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-control bg-slate-100 p-2">
                    <div className="text-xl font-bold text-slate-900">{stats.activeUnits}</div>
                    <div className="text-[0.6875rem] font-bold text-slate-500">Total unit</div>
                  </div>
                  <div className="rounded-control bg-emerald-50 p-2">
                    <div className="text-xl font-bold text-emerald-700">{stats.healthy}</div>
                    <div className="text-[0.6875rem] font-bold text-emerald-700">Sehat</div>
                  </div>
                  <div className="rounded-control bg-red-50 p-2">
                    <div className="text-xl font-bold text-red-700">{stats.damaged}</div>
                    <div className="text-[0.6875rem] font-bold text-red-700">Rusak</div>
                  </div>
                </div>
                {stats.locations.length > 0 && (
                  <p className="text-xs text-slate-500">Lokasi: {stats.locations.join(', ')}</p>
                )}
                <p className="rounded-control border border-red-200 bg-red-50 p-3 text-xs font-semibold leading-relaxed text-red-800">
                  Seluruh {stats.activeUnits} unit di dalam SKU ini akan ikut disembunyikan dari operasional aktif (Barang di
                  Gudang/Proyek, transfer, scan QR, autocomplete) sampai SKU dipulihkan dari Recycle Bin.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={close} className="min-h-[44px] rounded-control border border-slate-300 text-xs font-bold text-slate-700">
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="min-h-[44px] rounded-control bg-red-600 text-xs font-bold text-white hover:bg-red-700"
                  >
                    Saya Mengerti, Lanjut
                  </button>
                </div>
              </>
            ) : (
              <form
                className="flex flex-col gap-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (phrase.trim() !== FORCE_ARCHIVE_PHRASE) return;
                  setBusy(true);
                  try {
                    await forceArchiveSku(snapshot, target.asset_id, phrase);
                    notify(`SKU ${target.asset_name} dipindah ke Recycle Bin (${stats.activeUnits} unit ikut diarsipkan).`, 'success');
                    setTarget(null);
                    setStep(1);
                    setPhrase('');
                    await reload();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Super Delete gagal', 'error');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <p className="text-xs leading-relaxed text-slate-600">
                  Untuk mengarsipkan <strong className="text-slate-900">{target.asset_name}</strong>, ketik frasa{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-red-700">{FORCE_ARCHIVE_PHRASE}</code> di bawah ini.
                </p>
                <input
                  type="text"
                  autoFocus
                  autoComplete="off"
                  autoCapitalize="characters"
                  value={phrase}
                  onChange={(e) => setPhrase(e.target.value)}
                  placeholder={FORCE_ARCHIVE_PHRASE}
                  aria-label={`Ketik ${FORCE_ARCHIVE_PHRASE}`}
                  className="min-h-[44px] rounded-control border border-slate-300 px-3 font-mono text-base font-bold tracking-wide"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setStep(1)}
                    className="min-h-[44px] rounded-control border border-slate-300 text-xs font-bold text-slate-700"
                  >
                    Kembali
                  </button>
                  <button
                    type="submit"
                    disabled={busy || phrase.trim() !== FORCE_ARCHIVE_PHRASE}
                    className="min-h-[44px] rounded-control bg-red-600 text-xs font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    {busy ? 'Memproses...' : 'Super Delete SKU'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Update 2 Des 2026 21:11: Super Delete per unit (hanya unit Hilang / Dibuang) dari Settings › Arsip SKU. */
function UnitSuperDeleteSection() {
  const { snapshot } = useAppData();
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<SuperDeleteTarget | null>(null);
  if (!snapshot) return null;
  const q = query.trim().toLowerCase();
  const units = snapshot.asset_units
    .filter((u) => !u.is_archived && (u.condition_status === 'Hilang' || u.condition_status === 'Dibuang'))
    .map((u) => ({ u, sku: snapshot.assets.find((a) => a.asset_id === u.asset_id) || null }))
    .filter(({ u, sku }) => !q || `${u.unit_id} ${sku?.asset_name || ''} ${u.asset_id}`.toLowerCase().includes(q))
    .sort((a, b) => (a.sku?.asset_name || '').localeCompare(b.sku?.asset_name || '') || a.u.unit_id.localeCompare(b.u.unit_id));
  return (
    <section className="flex h-fit flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
        <ShieldAlert className="h-4 w-4 text-red-600" /> Unit Hilang / Dibuang ({units.length})
      </h2>
      <p className="text-xs text-slate-500">Super Delete per unit. Unit Sehat / Rusak / Servis tidak bisa di-Super Delete. Unit Hilang minta konfirmasi dulu.</p>
      <SearchInput
        value={query}
        onValueChange={setQuery}
        placeholder="Cari ID unit atau nama barang..."
        className="min-h-[44px] rounded-control border border-slate-300 px-3 text-base sm:text-sm"
      />
      <div className="flex max-h-[24rem] flex-col gap-2 overflow-y-auto">
        {units.length === 0 && <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Tidak ada unit Hilang / Dibuang.</div>}
        {units.map(({ u, sku }) => (
          <div key={u.unit_id} className="flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <div className="min-w-0">
              <strong className="block truncate text-slate-900">
                {sku?.asset_name || u.asset_id} · {u.condition_status}
              </strong>
              <div className="truncate font-mono text-slate-500">{u.unit_id}</div>
            </div>
            <button
              type="button"
              onClick={() => setTarget({ kind: 'UNIT', id: u.unit_id, name: sku?.asset_name || u.asset_id, status: u.condition_status })}
              className={SUPER_DELETE_OUTLINE_CLASS}
            >
              <ShieldAlert className="h-3.5 w-3.5 text-red-600" /> Super Delete
            </button>
          </div>
        ))}
      </div>
      <SuperDeleteDialog target={target} onClose={() => setTarget(null)} />
    </section>
  );
}
