'use client';

/**
 * Update 3 Des 2026 — Detail Unit Material:
 * - Total Stok + Stok Gudang / Stok Proyek (gaya card Master Material), selalu terbuka
 * - Tombol Opname → pilih proyek yang punya stok → form Opname Proyek
 * - Harga pembelian terakhir + pop-up Riwayat Harga
 */
import React, { useState } from 'react';
import Link from 'next/link';
import { ExternalLink, MapPin, SlidersHorizontal, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import {
  formatPcsBreakdown,
  formatRupiah,
  formatShortDate,
  getBaseUnitLabel,
  getMaterialAvailableTotal,
  getPriceHistory,
  getProjectMaterialBalance,
  isWarehouseLocation,
  type PricePoint,
} from '@/lib/inventoryEngine';
import { describeScale } from '@/lib/unitScales';
import { ProjectOpnameModal } from '@/components/ProjectOpnameModal';
import type { AppDatabaseSnapshot, MaterialRecord, ProjectRecord } from '@/types/database';

export function getMaterialStockOverview(snapshot: AppDatabaseSnapshot, m: MaterialRecord) {
  const totalAvail = getMaterialAvailableTotal(m.material_id, snapshot.material_stocks);
  const transitTotal = snapshot.material_stocks
    .filter((s) => s.material_id === m.material_id && Number(s.qty_in_transit || 0) > 0 && isWarehouseLocation(s.location_name))
    .reduce((sum, s) => sum + Number(s.qty_in_transit || 0), 0);
  const projectRows = snapshot.projects
    .map((p) => ({ project: p, bal: getProjectMaterialBalance(snapshot, p.project_id, m.material_id) }))
    .filter((r) => r.bal > 0)
    .sort((a, b) => b.bal - a.bal);
  const projectTotal = projectRows.reduce((sum, r) => sum + r.bal, 0);
  return { totalAvail, transitTotal, projectRows, projectTotal, total: totalAvail + projectTotal };
}

/** Teks konversi satuan yang sama dengan card Master Material. */
export function getMaterialConversionText(snapshot: AppDatabaseSnapshot, m: MaterialRecord): string {
  const baseUnit = getBaseUnitLabel(m);
  const conv =
    m.packs_per_box > 1 && m.pcs_per_pack > 1
      ? `1 ${m.purchase_unit} = ${m.packs_per_box} ${m.level_2_unit || 'Pack'} × ${m.pcs_per_pack} ${baseUnit}`
      : m.packs_per_box > 1 || m.pcs_per_pack > 1
      ? `1 ${m.purchase_unit} = ${m.packs_per_box * m.pcs_per_pack} ${baseUnit}`
      : `Satuan: ${m.purchase_unit}${m.custom_conversion_note ? ` (${m.custom_conversion_note})` : ''}`;
  const sc = m.unit_scale_id ? snapshot.master_unit_scales.find((x) => x.scale_id === m.unit_scale_id) : undefined;
  return sc ? `${conv} · Skala: ${sc.scale_name} (${describeScale(sc)})` : conv;
}

/** Harga pembelian terakhir (Barang Masuk Suplier). Belum pernah beli → Harga Awal (harga_beli_terakhir). */
export function getLastMaterialPurchase(snapshot: AppDatabaseSnapshot, m: MaterialRecord): { price: number; point: PricePoint | null } {
  const pts = getPriceHistory(snapshot, 'MATERIAL', m.material_id).filter((p) => p.price > 0);
  const last = pts[pts.length - 1] || null;
  return { price: last ? last.price : Number(m.harga_beli_terakhir || 0), point: last };
}

export function MaterialStockSection({ material, canEdit }: { material: MaterialRecord; canEdit: boolean }) {
  const { snapshot } = useAppData();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [opname, setOpname] = useState<{ project: ProjectRecord; current: number } | null>(null);
  if (!snapshot) return null;
  const m = material;
  const ov = getMaterialStockOverview(snapshot, m);
  const isLow = m.min_stock_alert > 0 && ov.totalAvail <= m.min_stock_alert;
  return (
    <section aria-label="Stok Material" className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      {/* Total Stok (semua gudang + semua proyek), latar abu-abu — sama dengan card Master Material */}
      <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-[0.6875rem] font-bold uppercase text-slate-500">Total Stok</span>
          <strong className={`text-sm font-bold ${isLow ? 'text-red-700' : 'text-slate-900'}`}>{formatPcsBreakdown(m, ov.total)}</strong>
        </div>
        <div className="mt-1 text-xs text-slate-500">{getMaterialConversionText(snapshot, m)}</div>
        {ov.transitTotal > 0 && (
          <div className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
            +{formatPcsBreakdown(m, ov.transitTotal)} dalam perjalanan (menunggu Cross-Check)
          </div>
        )}
      </div>

      {/* Stok Gudang (atas) & Stok Proyek (bawah) */}
      <div className="flex flex-col rounded-control border border-slate-200 text-xs">
        <div className="flex items-baseline justify-between gap-2 px-3 py-2.5">
          <span className="font-bold text-slate-600">Stok Gudang</span>
          <strong className="text-slate-900">{formatPcsBreakdown(m, ov.totalAvail)}</strong>
        </div>
        <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 px-3 py-2.5">
          <span className="font-bold text-slate-600">
            Stok Proyek{ov.projectRows.length > 0 ? <span className="font-medium text-slate-500"> · {ov.projectRows.length} proyek</span> : null}
          </span>
          <strong className="text-slate-900">{formatPcsBreakdown(m, ov.projectTotal)}</strong>
        </div>
      </div>

      {canEdit && (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-50"
        >
          <SlidersHorizontal className="h-4 w-4" /> Opname
        </button>
      )}

      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setPickerOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Pilih proyek untuk opname ${m.material_name}`}
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-card bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">Opname Proyek</h2>
                <p className="text-xs text-slate-500">Pilih proyek yang akan diopname · {m.material_name}</p>
              </div>
              <button type="button" onClick={() => setPickerOpen(false)} aria-label="Tutup" className="rounded-lg border p-2">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col gap-2 overflow-y-auto p-4 text-xs">
              {ov.projectRows.length === 0 ? (
                <div className="rounded-control border border-dashed p-4 text-center text-slate-500">
                  Belum ada stok {m.material_name} di proyek mana pun.
                </div>
              ) : (
                ov.projectRows.map(({ project, bal }) => (
                  <section key={project.project_id} className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1 text-sm font-bold text-slate-900">
                        <MapPin className="h-4 w-4 shrink-0 text-blue-600" /> <span className="min-w-0 break-words">{project.project_name}</span>
                      </span>
                      <strong className="shrink-0 text-right text-sm text-slate-900">{formatPcsBreakdown(m, bal)}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPickerOpen(false);
                        setOpname({ project, current: bal });
                      }}
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" /> Opname
                    </button>
                  </section>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {opname && (
        <ProjectOpnameModal
          key={opname.project.project_id}
          project={opname.project}
          mat={m}
          current={opname.current}
          onClose={() => setOpname(null)}
        />
      )}
    </section>
  );
}

export function MaterialPriceHistoryModal({ material, onClose }: { material: MaterialRecord; onClose: () => void }) {
  const { snapshot } = useAppData();
  if (!snapshot) return null;
  const pts = [...getPriceHistory(snapshot, 'MATERIAL', material.material_id)].reverse();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Riwayat Harga ${material.material_name}`}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-card bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">Riwayat Harga</h2>
            <p className="text-xs text-slate-500">
              {material.material_name} · per {material.purchase_unit}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg border p-2">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-col gap-2 overflow-y-auto p-4 text-xs">
          {pts.length === 0 ? (
            <div className="rounded-control border border-dashed p-4 text-center text-slate-500">
              Belum ada pembelian dari suplier. Harga Awal: {formatRupiah(material.harga_beli_terakhir)} / {material.purchase_unit}
            </div>
          ) : (
            <ol className="flex flex-col divide-y rounded-control border border-slate-200">
              {pts.map((p, i) => {
                const prev = pts[i + 1];
                const delta = prev ? p.price - prev.price : 0;
                return (
                  <li key={p.id} className="flex items-start justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">{formatShortDate(p.date)}</div>
                      <div className="text-slate-500">
                        {p.supplier} · {p.qtyLabel}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <strong className="block text-sm text-slate-900">{formatRupiah(p.price)}</strong>
                      {prev && delta !== 0 && (
                        <span className={`text-[0.6875rem] font-semibold ${delta > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                          {delta > 0 ? '+' : '-'}
                          {formatRupiah(Math.abs(delta))}
                        </span>
                      )}
                      {i === 0 && <span className="block text-[0.625rem] font-bold uppercase text-primary-ink">Terakhir</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <Link
            href={`/riwayat-harga?kind=MATERIAL&id=${encodeURIComponent(material.material_id)}`}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-control border border-slate-300 px-3 font-bold text-slate-800 hover:bg-slate-50"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Buka di Riwayat Harga
          </Link>
        </div>
      </div>
    </div>
  );
}
