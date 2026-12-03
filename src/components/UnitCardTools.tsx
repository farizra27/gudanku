'use client';

/**
 * Update 3 Des 2026 12:03 — perangkat card unit di Barang di Proyek / Barang di Gudang:
 * - seluruh card = tombol Detail Barang (tombol Detail dihapus)
 * - tombol Gambar terpisah dari baris badge
 * - shortcut Transfer (aset) / Opname (material)
 * - ikon keranjang bila barang sedang ada di keranjang Transfer Barang (klik → buka keranjangnya)
 */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Image as ImageIcon, MapPin, ShoppingCart, SlidersHorizontal, Truck, Warehouse as WarehouseIcon } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ModalShell } from '@/components/Notulen10Shared';
import { ProjectOpnameModal } from '@/components/ProjectOpnameModal';
import { TransferUnitModal } from '@/components/UnitTransferBrand';
import { NumberInput } from '@/components/ui/number-input';
import { detailHref } from '@/lib/notulen9Engine';
import {
  describeStockLocation,
  formatPcsBreakdown,
  getBaseUnitLabel,
  normalizeLocation,
  performStockOpname,
} from '@/lib/inventoryEngine';
import type { AssetUnit, MaterialRecord, MaterialStock, ProjectRecord } from '@/types/database';

const TRANSFER_CART_STORAGE_KEY = 'gk_transfer_carts_v1';
const MODE_ORDER = ['outbound', 'inter', 'return', 'warehouse'] as const;
type CartMode = (typeof MODE_ORDER)[number];
type SavedLine = { kind: 'ASET' | 'MATERIAL'; id: string; origin: string; unit_ids?: string[] };

export interface CartLookup {
  unit: (unitId: string) => CartMode | null;
  material: (materialId: string, origins: string[]) => CartMode | null;
}

/** Baca keranjang Transfer Barang (sessionStorage tab ini). Diperbarui saat halaman kembali aktif. */
export function useTransferCartLookup(): CartLookup {
  const [carts, setCarts] = useState<Partial<Record<CartMode, SavedLine[]>>>({});
  useEffect(() => {
    const read = () => {
      try {
        const raw = window.sessionStorage.getItem(TRANSFER_CART_STORAGE_KEY);
        setCarts(raw ? (JSON.parse(raw) as Partial<Record<CartMode, SavedLine[]>>) : {});
      } catch {
        setCarts({});
      }
    };
    read();
    const onVis = () => {
      if (document.visibilityState === 'visible') read();
    };
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  const find = (pred: (l: SavedLine) => boolean): CartMode | null => {
    for (const m of MODE_ORDER) {
      const lines = carts[m];
      if (Array.isArray(lines) && lines.some(pred)) return m;
    }
    return null;
  };
  return {
    unit: (unitId) => find((l) => l.kind === 'ASET' && (l.unit_ids || []).includes(unitId)),
    material: (materialId, origins) => {
      const set = new Set(origins.map((o) => normalizeLocation(o)));
      return find((l) => l.kind === 'MATERIAL' && l.id === materialId && set.has(normalizeLocation(l.origin)));
    },
  };
}

/** Menahan klik/tombol di dalam pop-up agar tidak ikut membuka Detail Barang dari card. */
function StopBubble({ children }: { children: React.ReactNode }) {
  return (
    <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

/** Card yang bisa diklik → Detail Barang. Elemen interaktif di dalamnya harus stopPropagation. */
export function ClickableCard({ id, label, className = '', children }: { id: string; label: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  const go = () => router.push(detailHref(id));
  return (
    <article
      role="link"
      tabIndex={0}
      aria-label={`Buka detail ${label}`}
      onClick={go}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          go();
        }
      }}
      className={`cursor-pointer transition hover:border-primary hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${className}`}
    >
      {children}
    </article>
  );
}

export function CardPhotoButton({ name, onPhoto }: { name: string; onPhoto: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Lihat foto ${name}`}
      title="View Gambar"
      onClick={(e) => {
        e.stopPropagation();
        onPhoto();
      }}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
    >
      <ImageIcon className="h-4 w-4" />
    </button>
  );
}

/** Ikon keranjang (pojok kanan bawah card) — tampil hanya bila barang ada di keranjang Transfer. */
export function CartIndicator({ mode }: { mode: CartMode | null }) {
  if (!mode) return null;
  return (
    <Link
      href={`/mutasi-barang?tab=transfer&mode=${mode}`}
      onClick={(e) => e.stopPropagation()}
      aria-label="Ada di keranjang Transfer Barang — buka keranjang"
      title="Ada di keranjang Transfer Barang"
      className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-primary text-primary-fg shadow-sm hover:bg-primary-hover"
    >
      <ShoppingCart className="h-4 w-4" />
    </Link>
  );
}

const actionBtn =
  'inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:border-primary hover:bg-primary-soft';

/** Shortcut Transfer Aset → pop-up pilih jenis transfer (unit langsung masuk keranjang). */
export function CardTransferButton({ unit }: { unit: AssetUnit }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={actionBtn}
      >
        <Truck className="h-3.5 w-3.5" /> Transfer
      </button>
      {open && (
        <StopBubble>
          <TransferUnitModal unit={unit} onClose={() => setOpen(false)} />
        </StopBubble>
      )}
    </>
  );
}

/** Shortcut Opname Material di proyek: 1 proyek → langsung form opname proyek; >1 proyek → pilih proyek dulu. */
export function CardProjectOpnameButton({ mat, rows }: { mat: MaterialRecord; rows: Array<{ project: string; qty: number }> }) {
  const { snapshot } = useAppData();
  const [picker, setPicker] = useState(false);
  const [target, setTarget] = useState<{ project: ProjectRecord; current: number } | null>(null);
  if (!snapshot) return null;
  const options = rows
    .map((r) => ({ project: snapshot.projects.find((p) => p.project_name === r.project), qty: r.qty }))
    .filter((o): o is { project: ProjectRecord; qty: number } => Boolean(o.project));
  if (options.length === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (options.length === 1) setTarget({ project: options[0].project, current: options[0].qty });
          else setPicker(true);
        }}
        className={actionBtn}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" /> Opname
      </button>
      {picker && (
        <StopBubble>
          <ModalShell title={`Opname ${mat.material_name}`} icon={<SlidersHorizontal className="h-5 w-5 text-primary-ink" />} onClose={() => setPicker(false)}>
            <p className="text-slate-500">Pilih proyek yang akan diopname.</p>
            <div className="flex flex-col gap-2">
              {options.map((o) => (
                <button
                  key={o.project.project_id}
                  type="button"
                  onClick={() => {
                    setPicker(false);
                    setTarget({ project: o.project, current: o.qty });
                  }}
                  className="flex min-h-[48px] items-center justify-between gap-2 rounded-control border border-slate-300 px-3.5 py-2 text-left hover:border-primary hover:bg-primary-soft"
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-bold text-slate-800">
                    <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{o.project.project_name}</span>
                  </span>
                  <strong className="shrink-0 text-slate-900">{formatPcsBreakdown(mat, o.qty)}</strong>
                </button>
              ))}
            </div>
          </ModalShell>
        </StopBubble>
      )}
      {target && (
        <StopBubble>
          <ProjectOpnameModal
            key={target.project.project_id}
            project={target.project}
            mat={mat}
            current={target.current}
            onClose={() => setTarget(null)}
          />
        </StopBubble>
      )}
    </>
  );
}

/** Form Stok Opname satu batch stok gudang (sama dengan Opname di Master Material). */
export function StockOpnameModal({ stock, mat, onClose }: { stock: MaterialStock; mat: MaterialRecord; onClose: () => void }) {
  const { snapshot, reload, notify } = useAppData();
  const [qty, setQty] = useState(stock.qty_available);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            await performStockOpname(snapshot, { stock_id: stock.stock_id, physical_qty: qty, notes });
            onClose();
            notify('Penyesuaian stok opname tersimpan.', 'success');
            await reload();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Opname gagal disimpan.', 'error');
          } finally {
            setBusy(false);
          }
        }}
        className="flex w-full max-w-sm flex-col gap-3 rounded-card bg-white p-5 text-xs shadow-2xl"
      >
        <h2 className="text-base font-bold text-slate-900">Stok Opname: {mat.material_name}</h2>
        <p className="text-slate-500">
          {describeStockLocation(stock)} · Stok sistem {formatPcsBreakdown(mat, stock.qty_available)}
        </p>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Jumlah Fisik ({getBaseUnitLabel(mat)})
          <NumberInput
            min={0}
            value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
            className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
          />
        </label>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Catatan opname..."
          className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
        />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-control border px-4 py-2 font-bold">
            Batal
          </button>
          <button type="submit" disabled={busy} className="rounded-control bg-primary px-4 py-2 font-bold text-primary-fg">
            Simpan Opname
          </button>
        </div>
      </form>
    </div>
  );
}

/** Shortcut Opname Material di gudang: 1 batch stok → langsung form; >1 batch (FIFO) → pilih batch dulu. */
export function CardWarehouseOpnameButton({ mat, warehouse }: { mat: MaterialRecord; warehouse: string }) {
  const { snapshot } = useAppData();
  const [picker, setPicker] = useState(false);
  const [stock, setStock] = useState<MaterialStock | null>(null);
  if (!snapshot) return null;
  const stocks = snapshot.material_stocks.filter(
    (s) => s.material_id === mat.material_id && normalizeLocation(s.location_name) === warehouse && Number(s.qty_available) > 0,
  );
  if (stocks.length === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (stocks.length === 1) setStock(stocks[0]);
          else setPicker(true);
        }}
        className={actionBtn}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" /> Opname
      </button>
      {picker && (
        <StopBubble>
          <ModalShell title={`Opname ${mat.material_name}`} icon={<SlidersHorizontal className="h-5 w-5 text-primary-ink" />} onClose={() => setPicker(false)}>
            <p className="text-slate-500">Pilih batch stok di {warehouse} yang akan diopname.</p>
            <div className="flex flex-col gap-2">
              {stocks.map((s) => (
                <button
                  key={s.stock_id}
                  type="button"
                  onClick={() => {
                    setPicker(false);
                    setStock(s);
                  }}
                  className="flex min-h-[48px] items-center justify-between gap-2 rounded-control border border-slate-300 px-3.5 py-2 text-left hover:border-primary hover:bg-primary-soft"
                >
                  <span className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                      <WarehouseIcon className="h-3.5 w-3.5 shrink-0" /> {describeStockLocation(s)}
                    </span>
                    <span className="block text-[0.6875rem] text-slate-500">
                      Masuk {s.entry_date || '-'}
                      {s.supplier_name ? ` · ${s.supplier_name}` : ''}
                    </span>
                  </span>
                  <strong className="shrink-0 text-slate-900">{formatPcsBreakdown(mat, s.qty_available)}</strong>
                </button>
              ))}
            </div>
          </ModalShell>
        </StopBubble>
      )}
      {stock && (
        <StopBubble>
          <StockOpnameModal key={stock.stock_id} stock={stock} mat={mat} onClose={() => setStock(null)} />
        </StopBubble>
      )}
    </>
  );
}
