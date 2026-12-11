'use client';

import { isOwnerLike } from '@/lib/roles';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  QrCode,
  ArrowLeftRight,
  PackagePlus,
  AlertTriangle,
  ShieldCheck,
  History,
  Camera,
  Plus,
  Trash2,
  Save,
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  Truck,
  Check,
  ClipboardCheck,
  ShoppingCart,
  Link2,
} from 'lucide-react';
import { ArrowRight, Search } from 'lucide-react';
import { MutationTraceModal } from '@/components/MutationTraceModal';
import { CrosscheckPanel } from '@/components/CrosscheckPanel';
import { DiscrepancyReport } from '@/components/DiscrepancyReport';
import { applyCrosscheckRule, getOpenDiscrepancies, getPendingCrosscheckBatches } from '@/lib/crosscheckEngine';
import {
  createPurchaseRequest,
  findOpenPrForItem,
  getPoDestinationName,
  getPoItemPendingQty,
  getPoItemRemaining,
  getPoItems,
  getReceivablePurchaseOrders,
  getSupplierName,
  getWarehouseStockInfo,
} from '@/lib/procurementEngine';
import { SearchInput } from '@/components/ui/search-input';
import { useAppData } from '@/context/AppDataContext';
import { QrScannerModal } from '@/components/QrScannerModal';
import { SignatureModalField } from '@/components/SignatureModalField';
import { ItemSearchPicker, QuickCreateItemModal, type QuickCreatedLine } from '@/components/Notulen10Shared';
import { clearSupplierDraft, loadSupplierDraft, saveSupplierDraft } from '@/lib/notulen10Engine';
import { BatchDetailModal } from '@/components/BatchDetailModal';
import { SourcePickerDialog } from '@/components/SourcePickerDialog';
import {
  EMPTY_CARTS,
  EMPTY_MODE_TEXT,
  TRANSFER_MODE_LABEL,
  TransferCart,
  lineKey,
  type CartLine,
  type Carts,
  type TransferMode,
} from '@/components/TransferCart';
import {
  compressEvidenceFile,
  formatBytes,
  generateSamplePhoto,
  type CompressedPhotoResult,
} from '@/lib/imageCompression';
import {
  canViewPrices,
  computeIdleReturnSuggestions,
  computeProjectRequirementStatuses,
  formatRupiah,
  formatShortDate,
  getBatchDirection,
  getBatchItemLines,
  getBatchRoute,
  getCurrentProjectInstance,
  getMaterialAvailableTotal,
  getProjectMaterialBalance,
  getSelectableUnits,
  getUnseenHistoryCount,
  getUserName,
  getWarehouses,
  markHistorySeen,
  markIdleSuggestionsSeen,
  normalizeLocation,
  reviewAssetDisposal,
  submitSupplierBatch,
  type SourceOption,
  getPendingRepairs, formatProjectWithOwner, getBaseUnitLabel } from '@/lib/inventoryEngine';
import type { MutationDirection, ProjectRecord, SuratJalanBatch } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';
import { BaseConversionModal } from '@/components/BaseConversionModal';
import {
  basePerUnit,
  getUncertainScale,
  isUncertainMaterial,
  needsBaseConversion,
  supplierQtyLabel,
} from '@/lib/supplierUnitInput';
import { RepairHistoryRow } from '@/components/AssetUnitModals';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import type { MediaRef } from '@/lib/mediaRetention';
import { getProjectShortfallItemsWithSuggestion, getRequirementSuggestions, suggestionInReqUnit } from '@/lib/qtySuggestion';

/** Notulen 10: isi draf keranjang Masuk Suplier yang disimpan otomatis (localStorage, 24 jam). */
interface SupplierDraftData {
  matLines: Array<{ material_id: string; qty: number; price_per_unit: number; is_fifo: boolean; po_item_id?: string | null }>;
  assetLines: Array<{ asset_id: string; color: string; qty: number; price_per_unit: number; po_item_id?: string | null }>;
  supName: string;
  supDate: string;
  target: string;
  invoice: string;
  poId: string;
  poQty: Record<string, number>;
}

const TRANSFER_CART_STORAGE_KEY = 'gk_transfer_carts_v1';

type MainTab = 'transfer' | 'supplier' | 'urgent' | 'crosscheck' | 'approvals' | 'riwayat';

function MutasiBarangContent() {
  const searchParams = useSearchParams();
  const { snapshot, activeUser, reload, notify } = useAppData();

  const [activeTab, setActiveTab] = useState<MainTab>('transfer');
  const [repairLightbox, setRepairLightbox] = useState<{ src: string; title: string; media: MediaRef } | null>(null);
  const [transferMode, setTransferMode] = useState<TransferMode>('outbound');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Urgent & Saran Retur sub-view
  const [urgentSubTab, setUrgentSubTab] = useState<'urgent' | 'retur'>('urgent');
  const [pickSourceFor, setPickSourceFor] = useState<ProjectRecord | null>(null);

  // Riwayat filter & modal detail
  const [historyFilter, setHistoryFilter] = useState<'ALL' | MutationDirection>('ALL');
  // Update 3 Des 2026: search bar di tab Riwayat
  const [historySearch, setHistorySearch] = useState('');
  const [selectedBatch, setSelectedBatch] = useState<SuratJalanBatch | null>(null);
  // Notulen 9: trace barang per ID dari tombol Search di card Riwayat
  const [traceBatch, setTraceBatch] = useState<SuratJalanBatch | null>(null);

  // Notulen 5: 3 keranjang transfer (Kirim Barang ke Proyek, Transfer Antar Proyek, Retur Sisa & Alat)
  const [carts, setCarts] = useState<Carts>(EMPTY_CARTS);
  const [dest, setDest] = useState<Record<TransferMode, string>>({ ...EMPTY_MODE_TEXT });
  const [destPosition, setDestPosition] = useState<Record<TransferMode, string>>({ ...EMPTY_MODE_TEXT });
  // Update 2 Des 2026 20:52: keranjang Transfer disimpan di sessionStorage (tab browser ini) agar unit yang
  // dimasukkan dari Detail Unit (menu Transfer Unit) tidak hilang saat pindah halaman untuk menambah unit lain.
  const [cartsRestored, setCartsRestored] = useState(false);
  const [pendingUnit, setPendingUnit] = useState<{ unitId: string; mode: TransferMode } | null>(null);
  useEffect(() => {
    if (!snapshot || cartsRestored) return;
    try {
      const raw = window.sessionStorage.getItem(TRANSFER_CART_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Carts>;
        const unitById = new Map(snapshot.asset_units.map((u) => [u.unit_id, u]));
        const valid = (l: Carts[TransferMode][number]) =>
          l.kind !== 'ASET' ||
          (l.unit_ids || []).every((id) => {
            const u = unitById.get(id);
            return Boolean(u && !u.is_archived && normalizeLocation(u.current_location) === l.origin);
          });
        const next: Carts = { ...EMPTY_CARTS };
        (Object.keys(EMPTY_CARTS) as TransferMode[]).forEach((m) => {
          next[m] = Array.isArray(saved[m]) ? (saved[m] as Carts[TransferMode]).filter(valid) : [];
        });
        setCarts(next);
      }
    } catch {
      /* sessionStorage tidak tersedia — keranjang mulai kosong */
    }
    setCartsRestored(true);
  }, [snapshot, cartsRestored]);
  useEffect(() => {
    if (!cartsRestored) return;
    try {
      window.sessionStorage.setItem(TRANSFER_CART_STORAGE_KEY, JSON.stringify(carts));
    } catch {
      /* abaikan */
    }
  }, [carts, cartsRestored]);

  // Supplier state: 1 nota/batch kedatangan = banyak item Material and/or Aset
  const [supMatId, setSupMatId] = useState('');
  const [supQty, setSupQty] = useState(1);
  const [supPrice, setSupPrice] = useState(0);
  const [supFifo, setSupFifo] = useState(false);
  const [supAssetId, setSupAssetId] = useState('');
  const [supAssetColor, setSupAssetColor] = useState('');
  const [supAssetQty, setSupAssetQty] = useState(1);
  const [supAssetPrice, setSupAssetPrice] = useState(0);
  const [supMatLines, setSupMatLines] = useState<
    Array<{
      material_id: string;
      qty: number;
      price_per_unit: number;
      is_fifo: boolean;
      po_item_id?: string | null;
      // Update 10 Des 2026: skala di Masuk Suplier (satuan input / isi Kubik & Biji)
      base_qty?: number | null;
      input_unit?: string | null;
      input_qty?: number | null;
      l1_qty?: number | null;
    }>
  >([]);
  // Update 10 Des 2026: satuan input material + jumlah satuan kecil nyata (hebel: Biji)
  const [supUnit, setSupUnit] = useState('');
  const [supBaseQty, setSupBaseQty] = useState<number | null>(null);
  const [convertFor, setConvertFor] = useState<{ materialId: string; scaleId: string } | null>(null);
  const [supAssetLines, setSupAssetLines] = useState<
    Array<{ asset_id: string; color: string; qty: number; price_per_unit: number; po_item_id?: string | null }>
  >([]);
  // Notulen 6: Tautkan Nomor PO (opsional) + jumlah kiriman per baris PO (partial delivery)
  const [supPoId, setSupPoId] = useState('');
  const [supPoQty, setSupPoQty] = useState<Record<string, number>>({});
  const [supInvoice, setSupInvoice] = useState('');
  // Notulen 6: pilihan barang Urgent yang diajukan PR (key = project|kind|id)
  const [prPick, setPrPick] = useState<Record<string, boolean>>({});
  const [prBusy, setPrBusy] = useState(false);
  const [supName, setSupName] = useState('');
  const [supDate, setSupDate] = useState(new Date().toISOString().slice(0, 10));
  const [supTargetLocation, setSupTargetLocation] = useState('Gudang Utama');
  const [supPhoto, setSupPhoto] = useState<CompressedPhotoResult | null>(null);
  const [supSig, setSupSig] = useState('');
  const [supSigReset, setSupSigReset] = useState(0);
  // Notulen 10: pop-up Buat Barang Cepat + draf keranjang Masuk Suplier (localStorage, retensi 24 jam)
  const [quickCreate, setQuickCreate] = useState<{ kind: 'ASET' | 'MATERIAL'; name: string } | null>(null);
  const [supDraftInfo, setSupDraftInfo] = useState<{ createdAt: number; expiresAt: number; updatedAt: number } | null>(null);
  const supDraftLoaded = useRef(false);
  const [supDraftReady, setSupDraftReady] = useState(false);
  const draftUserId = activeUser?.user_id || null;

  // Pulihkan draf saat halaman dibuka (sebelum 24 jam). Draf kosong / kedaluwarsa otomatis dihapus.
  useEffect(() => {
    if (!draftUserId || supDraftLoaded.current) return;
    supDraftLoaded.current = true;
    // simpan otomatis baru aktif di render berikutnya (setelah isi draf dipulihkan)
    setSupDraftReady(true);
    const d = loadSupplierDraft<SupplierDraftData>(draftUserId);
    if (!d) return;
    const x = d.data;
    if (Array.isArray(x.matLines)) setSupMatLines(x.matLines);
    if (Array.isArray(x.assetLines)) setSupAssetLines(x.assetLines);
    if (typeof x.supName === 'string') setSupName(x.supName);
    if (typeof x.supDate === 'string' && x.supDate) setSupDate(x.supDate);
    if (typeof x.target === 'string' && x.target) setSupTargetLocation(x.target);
    if (typeof x.invoice === 'string') setSupInvoice(x.invoice);
    if (typeof x.poId === 'string') setSupPoId(x.poId);
    if (x.poQty && typeof x.poQty === 'object') setSupPoQty(x.poQty);
    setSupDraftInfo({ createdAt: d.createdAt, expiresAt: d.expiresAt, updatedAt: d.updatedAt });
  }, [draftUserId]);

  // Simpan otomatis setiap isi keranjang berubah
  useEffect(() => {
    if (!draftUserId || !supDraftReady) return;
    if (supMatLines.length + supAssetLines.length === 0) {
      clearSupplierDraft(draftUserId);
      setSupDraftInfo(null);
      return;
    }
    const saved = saveSupplierDraft<SupplierDraftData>(
      draftUserId,
      {
        matLines: supMatLines,
        assetLines: supAssetLines,
        supName,
        supDate,
        target: supTargetLocation,
        invoice: supInvoice,
        poId: supPoId,
        poQty: supPoQty,
      },
      supDraftInfo?.createdAt
    );
    if (saved && (!supDraftInfo || saved.createdAt !== supDraftInfo.createdAt || saved.updatedAt - supDraftInfo.updatedAt > 30_000)) {
      setSupDraftInfo({ createdAt: saved.createdAt, expiresAt: saved.expiresAt, updatedAt: saved.updatedAt });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftUserId, supDraftReady, supMatLines, supAssetLines, supName, supDate, supTargetLocation, supInvoice, supPoId, supPoQty]);

  // Draf otomatis terhapus setelah 24 jam meski halaman tetap terbuka
  useEffect(() => {
    if (!supDraftInfo || !draftUserId) return;
    const ms = supDraftInfo.expiresAt - Date.now();
    const t = window.setTimeout(() => {
      clearSupplierDraft(draftUserId);
      setSupMatLines([]);
      setSupAssetLines([]);
      setSupDraftInfo(null);
    }, Math.max(0, Math.min(ms, 2_147_000_000)));
    return () => window.clearTimeout(t);
  }, [supDraftInfo, draftUserId]);

  /**
   * Isi keranjang otomatis dengan kebutuhan Urgent sebuah proyek dari sumber terpilih
   * (Notulen 5: setelah konfirmasi "Ambil dari Gudang / Proyek mana?").
   */
  const applyAutofill = (project: ProjectRecord, source: Pick<SourceOption, 'location' | 'kind'>) => {
    if (!snapshot) return;
    // Update 4 Des 2026: jumlah isi otomatis = saran dari data opname / proyek mirip
    const items = getProjectShortfallItemsWithSuggestion(snapshot, project);
    const mode: TransferMode = source.kind === 'PROYEK' ? 'inter' : 'outbound';
    const origin = source.location;
    const lines: CartLine[] = [];
    let skipped = 0;
    for (const it of items) {
      let avail = 0;
      if (it.item_type === 'ASET' && it.asset_id) {
        avail = snapshot.asset_units.filter(
          (u) => u.asset_id === it.asset_id && normalizeLocation(u.current_location) === origin && u.condition_status === 'Sehat'
        ).length;
      } else if (it.material_id) {
        if (source.kind === 'GUDANG') {
          avail = getMaterialAvailableTotal(it.material_id, snapshot.material_stocks, origin);
        } else {
          const proj = snapshot.projects.find((p) => p.project_name === origin);
          avail = proj ? getProjectMaterialBalance(snapshot, proj.project_id, it.material_id) : 0;
        }
      }
      const take = Math.min(avail, it.qty);
      if (take <= 0) {
        skipped += 1;
        continue;
      }
      const kind = it.item_type;
      const id = (it.asset_id || it.material_id)!;
      lines.push({ key: lineKey(kind, id, origin), kind, id, origin, qty: take, unit: it.unit });
    }
    setCarts((prev) => ({ ...prev, [mode]: lines }));
    setDest((prev) => ({ ...prev, [mode]: project.project_name }));
    setDestPosition((prev) => ({ ...prev, [mode]: '' }));
    setTransferMode(mode);
    setActiveTab('transfer');
    notify(
      `${lines.length} barang kebutuhan ${project.project_name} dimuat dari ${origin}${
        skipped > 0 ? ` (${skipped} barang tidak tersedia di lokasi ini)` : ''
      }.`,
      lines.length > 0 ? 'success' : 'info'
    );
  };

  // Sinkron URL query -> tab/mode. HANYA bergantung pada searchParams (bukan snapshot) agar
  // reload data (misal klik sub-tab Saran Retur) tidak melempar user kembali ke Transfer Barang.
  const appliedQuery = useRef<string>('');
  useEffect(() => {
    const qs = searchParams.toString();
    const tabParam = searchParams.get('tab');
    const modeParam = searchParams.get('mode');
    const projectParam = searchParams.get('project');
    const dirParam = searchParams.get('dir');

    if (tabParam === 'transfer') setActiveTab('transfer');
    else if (tabParam === 'supplier') setActiveTab('supplier');
    else if (tabParam === 'urgent') setActiveTab('urgent');
    else if (tabParam === 'approvals') setActiveTab('approvals');
    else if (tabParam === 'crosscheck') setActiveTab('crosscheck');
    else if (tabParam === 'riwayat') setActiveTab('riwayat');

    if (modeParam === 'outbound' || modeParam === 'return' || modeParam === 'inter' || modeParam === 'warehouse') {
      setTransferMode(modeParam);
      const unitParam = searchParams.get('unit');
      if (unitParam) setPendingUnit({ unitId: unitParam, mode: modeParam });
    }
    if (dirParam === 'MASUK' || dirParam === 'KELUAR' || dirParam === 'REFUND') {
      setHistoryFilter(dirParam);
    }
    appliedQuery.current = qs;
    void projectParam;
  }, [searchParams]);

  // Parameter yang butuh data (proyek tujuan, auto-fill, batch) diterapkan SEKALI per URL.
  const appliedDataQuery = useRef<string>('');
  useEffect(() => {
    if (!snapshot) return;
    const qs = searchParams.toString();
    if (appliedDataQuery.current === qs) return;
    appliedDataQuery.current = qs;
    const projectParam = searchParams.get('project');
    const batchParam = searchParams.get('batch');
    const modeParam = searchParams.get('mode');
    const proj = projectParam ? snapshot.projects.find((p) => p.project_id === projectParam) : undefined;
    if (proj) {
      if (searchParams.get('autofill') === '1' && searchParams.get('origin')) {
        const origin = searchParams.get('origin')!;
        const isProject = snapshot.projects.some((p) => p.project_name === origin);
        applyAutofill(proj, { location: origin, kind: isProject ? 'PROYEK' : 'GUDANG' });
      } else if (modeParam === 'return') {
        setDest((prev) => ({ ...prev, return: prev.return || getWarehouses(snapshot)[0]?.warehouse_name || '' }));
      } else {
        setDest((prev) => ({ ...prev, outbound: proj.project_name }));
      }
    }
    if (batchParam) {
      const found = snapshot.surat_jalan_batches.find((b) => b.batch_id === batchParam);
      if (found) setSelectedBatch(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, snapshot]);

  // Mark Riwayat seen when Riwayat tab is active
  useEffect(() => {
    if (activeTab === 'riwayat' && snapshot && getUnseenHistoryCount(snapshot) > 0) {
      void markHistorySeen().then(() => reload());
    }
  }, [activeTab, snapshot, reload]);

  const urgentRows = useMemo(() => {
    if (!snapshot) return [];
    const rows: Array<{
      project_id: string;
      project_name: string;
      progress_name: string;
      item_type: 'ASET' | 'MATERIAL';
      asset_id: string | null;
      material_id: string | null;
      item_name: string;
      item_size: string;
      qty_required: number;
      unit: string;
    }> = [];

    for (const proj of snapshot.projects.filter((p) => p.status === 'BERJALAN')) {
      const inst = getCurrentProjectInstance(snapshot, proj.project_id);
      if (!inst) continue;

      const reqs = computeProjectRequirementStatuses(snapshot, proj, inst.progress_master_id);
      // Update 4 Des 2026: jumlah Ajukan PR = saran dari data opname / proyek mirip (bila ada)
      const sugg = getRequirementSuggestions(snapshot, proj, inst.progress_master_id, reqs);
      for (const r of reqs) {
        if (r.urgency_status === 'URGENT') {
          rows.push({
            project_id: proj.project_id,
            project_name: proj.project_name,
            progress_name: inst.progress_name,
            item_type: r.item_type,
            asset_id: r.asset_id,
            material_id: r.material_id,
            item_name: r.item_name,
            item_size: r.item_size,
            qty_required: suggestionInReqUnit(snapshot, r, sugg.get(r.key)) ?? r.qty_required,
            unit: r.unit,
          });
        }
      }
    }
    return rows;
  }, [snapshot]);

  const idleSuggestions = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.projects.flatMap((p) => computeIdleReturnSuggestions(snapshot, p));
  }, [snapshot]);

  const newIdleReturnCount = useMemo(() => {
    if (!snapshot) return 0;
    let seenKeys: string[] = [];
    try {
      const raw = snapshot.meta?.seen_idle_keys;
      if (typeof raw === 'string') seenKeys = JSON.parse(raw);
    } catch {
      seenKeys = [];
    }
    const seenSet = new Set(seenKeys);
    return idleSuggestions.filter((s) => !seenSet.has(`${s.project_id}:${s.key}`)).length;
  }, [snapshot, idleSuggestions]);

  if (!snapshot || !activeUser) return null;

  const canTransact = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);
  const showPrices = canViewPrices(snapshot);
  const pendingCrosscheck = getPendingCrosscheckBatches(snapshot);
  const openDiscrepancies = getOpenDiscrepancies(snapshot);
  const receivablePos = getReceivablePurchaseOrders(snapshot);
  const linkedPo = supPoId ? snapshot.proc_purchase_orders.find((p) => p.po_id === supPoId) : undefined;
  const activeProjects = snapshot.projects.filter((p) => p.status === 'BERJALAN');
  // Notulen 8: antrean Approval = penghapusan aset + ACC Servis (perbaikan dari ADMIN_GUDANG)
  const pendingRepairs = getPendingRepairs(snapshot);
  const pendingApprovals = [
    ...snapshot.asset_disposal_requests.filter((r) => r.approval_status === 'PENDING'),
    ...pendingRepairs,
  ];
  const unseenHistoryCount = getUnseenHistoryCount(snapshot);
  const warehouseList = getWarehouses(snapshot);

  const selectedSupMat = snapshot.materials.find((m) => m.material_id === supMatId);
  // Notulen 10: opsi Search Bar Nota Kedatangan
  const supMatOptions = snapshot.materials
    .filter((m) => !m.is_archived)
    .map((m) => ({ id: m.material_id, name: m.material_name, detail: `${m.material_id}${m.size && m.size !== '-' ? ` · ${m.size}` : ''} · ${m.purchase_unit}` }));
  const supAssetOptions = snapshot.assets
    .filter((a) => !a.is_archived)
    .map((a) => ({ id: a.asset_id, name: a.asset_name, detail: `${a.asset_id}${a.size && a.size !== '-' ? ` · ${a.size}` : ''}` }));
  const supAllOptions = [
    ...supMatOptions.map((o) => ({ ...o, kind: 'MATERIAL' as const })),
    ...supAssetOptions.map((o) => ({ ...o, kind: 'ASET' as const })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const pickSupMaterial = (id: string) => {
    setSupMatId(id);
    setSupBaseQty(null);
    const m = snapshot.materials.find((x) => x.material_id === id);
    setSupUnit(m?.purchase_unit || '');
    if (m) {
      setSupPrice(m.harga_beli_terakhir);
      setSupFifo(Boolean(m.is_fifo));
    }
  };
  // Update 10 Des 2026: mode input material di nota
  const supUncertain = isUncertainMaterial(selectedSupMat, snapshot.master_unit_scales);
  const supNeedsConvert = needsBaseConversion(selectedSupMat, snapshot.master_unit_scales);
  const supUnitOptions = selectedSupMat && !supUncertain ? getSelectableUnits(selectedSupMat) : [];
  const supInputUnit = selectedSupMat && supUnitOptions.includes(supUnit) ? supUnit : selectedSupMat?.purchase_unit || '';
  const supBaseLabel = selectedSupMat ? getBaseUnitLabel(selectedSupMat) : 'Biji';
  const supBaseSuggest = selectedSupMat ? Math.round(Number(supQty || 0) * Math.max(1, Number(selectedSupMat.packs_per_box || 1))) : 0;
  const supBaseValue = supBaseQty ?? supBaseSuggest;
  const changeSupUnit = (u: string) => {
    if (!selectedSupMat) return;
    const factor = basePerUnit(selectedSupMat, selectedSupMat.purchase_unit);
    setSupUnit(u);
    // harga ikut satuan input: harga per Satuan Beli × isi satuan input ÷ isi Satuan Beli
    setSupPrice(Math.round((Number(selectedSupMat.harga_beli_terakhir || 0) * basePerUnit(selectedSupMat, u)) / factor));
  };
  const buildSupMatLine = () => {
    const m = selectedSupMat!;
    const pu = m.purchase_unit;
    if (supUncertain) {
      return {
        material_id: supMatId,
        qty: supQty,
        price_per_unit: supPrice,
        is_fifo: supFifo,
        base_qty: Math.round(supBaseValue),
        l1_qty: supQty,
        input_unit: pu,
        input_qty: supQty,
      };
    }
    if (supInputUnit && supInputUnit !== pu) {
      const factor = basePerUnit(m, pu);
      const bpu = basePerUnit(m, supInputUnit);
      const base = Math.round(supQty * bpu);
      return {
        material_id: supMatId,
        qty: base / factor,
        price_per_unit: (supPrice * factor) / bpu,
        is_fifo: supFifo,
        base_qty: base,
        input_unit: supInputUnit,
        input_qty: supQty,
      };
    }
    return { material_id: supMatId, qty: supQty, price_per_unit: supPrice, is_fifo: supFifo };
  };
  const pickSupAsset = (id: string) => {
    setSupAssetId(id);
    const a = snapshot.assets.find((x) => x.asset_id === id);
    if (a) {
      setSupAssetPrice(a.purchase_price);
      const lastColor = snapshot.asset_units.find((u) => u.asset_id === a.asset_id)?.color || '';
      setSupAssetColor(lastColor);
    }
  };
  const addQuickCreatedLine = (l: QuickCreatedLine) => {
    if (l.kind === 'MATERIAL') {
      setSupMatLines((prev) => [
        ...prev,
        {
          material_id: l.id,
          qty: l.qty,
          price_per_unit: l.price,
          is_fifo: l.isFifo,
          // Update 11 Des 2026: hebel dibuat cepat → Kubik + Biji nyata
          ...(l.baseQty ? { base_qty: l.baseQty, l1_qty: l.qty, input_unit: l.unit || null, input_qty: l.qty } : {}),
        },
      ]);
    } else {
      setSupAssetLines((prev) => [...prev, { asset_id: l.id, color: l.color || 'Standar', qty: l.qty, price_per_unit: l.price }]);
    }
  };
  const formatDraftTime = (ms: number) =>
    new Date(ms).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const handlePhotoUpload = async (
    file: File | undefined,
    setter: (val: CompressedPhotoResult | null) => void
  ) => {
    if (!file) return;
    try {
      const res = await compressEvidenceFile(file);
      setter(res);
      notify(`Foto bukti terkompresi menjadi ${formatBytes(res.compressedBytes)}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal kompres foto', 'error');
    }
  };

  /** Tambah 1 baris ke keranjang mode tertentu dengan aturan Single-Origin & Lokasi Sama. */
  const pushLine = (mode: TransferMode, line: CartLine): boolean => {
    const cur = carts[mode];
    if (cur.length > 0 && cur[0].origin !== line.origin) {
      notify(
        `Keranjang ${TRANSFER_MODE_LABEL[mode]} berisi barang dari ${cur[0].origin}. 1 keranjang = 1 lokasi asal — kirim barang dari ${line.origin} terpisah.`,
        'error'
      );
      return false;
    }
    if (dest[mode] && dest[mode] === line.origin) {
      notify(`Lokasi asal ${line.origin} sama dengan lokasi tujuan.`, 'error');
      return false;
    }
    setCarts((prev) => {
      const list = prev[mode];
      const ex = list.find((l) => l.key === line.key && l.unit === line.unit && l.condition === line.condition);
      return {
        ...prev,
        [mode]: ex ? list.map((l) => (l === ex ? { ...l, qty: l.qty + line.qty } : l)) : [...list, line],
      };
    });
    return true;
  };

  const handleScannedCode = (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    const assetBySku = snapshot.assets.find((a) => a.asset_id.toUpperCase() === code);
    const unitMatch = snapshot.asset_units.find(
      (u) => u.unit_id.toUpperCase() === code || (u.serial_number || '').toUpperCase() === code
    );
    const assetFound = assetBySku || (unitMatch ? snapshot.assets.find((a) => a.asset_id === unitMatch.asset_id) : undefined);
    // Notulen 7: SKU yang diarsipkan (Recycle Bin) tidak bisa dipakai di operasional aktif
    if (assetFound?.is_archived) {
      notify(`SKU ${assetFound.asset_name} sudah diarsipkan (Recycle Bin). Pulihkan dulu di Settings › Arsip SKU.`, 'error');
      return;
    }
    const asset = assetFound;
    const mat = snapshot.materials.find(
      (m) => m.material_id.toUpperCase() === code || (m.factory_code || '').toUpperCase() === code
    );

    if (!asset && !mat) {
      notify(`Kode QR ${code} tidak terdaftar.`, 'error');
      return;
    }

    if (!canTransact) {
      notify(
        asset
          ? `Scan OK: ${asset.asset_name} (${asset.status})`
          : `Scan OK: ${mat!.material_name} (Stok ${getMaterialAvailableTotal(mat!.material_id, snapshot.material_stocks)})`,
        'info'
      );
      return;
    }

    if (activeTab === 'supplier' && (mat || asset)) {
      if (mat) {
        setSupMatId(mat.material_id);
        setSupPrice(mat.harga_beli_terakhir);
        setSupFifo(Boolean(mat.is_fifo));
        notify(`Material ${mat.material_name} dipilih.`, 'success');
      } else if (asset) {
        setSupAssetId(asset.asset_id);
        setSupAssetPrice(asset.purchase_price);
        notify(`Aset ${asset.asset_name} dipilih.`, 'success');
      }
      return;
    }

    setActiveTab('transfer');
    const mode = transferMode;
    const cartOrigin = carts[mode][0]?.origin || null;
    if (asset) {
      const origin = unitMatch
        ? normalizeLocation(unitMatch.current_location)
        : cartOrigin ||
          normalizeLocation(
            snapshot.asset_units.find((u) => u.asset_id === asset.asset_id && u.condition_status === 'Sehat')?.current_location
          );
      if (pushLine(mode, { key: lineKey('ASET', asset.asset_id, origin), kind: 'ASET', id: asset.asset_id, origin, qty: 1, unit: 'Unit', condition: mode === 'return' ? 'Sehat' : undefined })) {
        notify(`${asset.asset_name} (${origin}) masuk ke ${TRANSFER_MODE_LABEL[mode]}.`, 'success');
      }
    } else if (mat) {
      const units = getSelectableUnits(mat);
      const origin =
        cartOrigin ||
        (mode === 'outbound'
          ? warehouseList.find((w) => getMaterialAvailableTotal(mat.material_id, snapshot.material_stocks, w.warehouse_name) > 0)
              ?.warehouse_name || warehouseList[0]?.warehouse_name || 'Gudang Utama'
          : snapshot.projects.find((p) => getProjectMaterialBalance(snapshot, p.project_id, mat.material_id) > 0)?.project_name || '');
      if (!origin) {
        notify(`${mat.material_name} tidak ada di proyek mana pun.`, 'error');
        return;
      }
      if (pushLine(mode, { key: lineKey('MATERIAL', mat.material_id, origin), kind: 'MATERIAL', id: mat.material_id, origin, qty: 1, unit: units.includes('Pack') ? 'Pack' : units[0] })) {
        notify(`${mat.material_name} (${origin}) masuk ke ${TRANSFER_MODE_LABEL[mode]}.`, 'success');
      }
    }
  };

  // Update 3 Des 2026: search (ID, nama barang, sumber/penerima, asal/tujuan) + jumlah riwayat per filter
  const historyQ = historySearch.trim().toLowerCase();
  const searchedBatches = [...snapshot.surat_jalan_batches]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .filter((b) => {
      if (!historyQ) return true;
      const route = getBatchRoute(snapshot, b);
      const hay = [
        b.batch_id,
        b.items_summary,
        b.handed_by,
        b.received_by,
        b.notes,
        b.invoice_number,
        route.from,
        route.to,
        ...getBatchItemLines(snapshot, b).flatMap((l) => [l.name, l.code, ...l.unitIds]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(historyQ);
    });
  const historyCounts: Record<'ALL' | MutationDirection, number> = { ALL: searchedBatches.length, MASUK: 0, KELUAR: 0, REFUND: 0 };
  for (const b of searchedBatches) historyCounts[getBatchDirection(b)] += 1;
  const filteredBatches = searchedBatches.filter((b) => historyFilter === 'ALL' || getBatchDirection(b) === historyFilter);

  const urgentByProject = Array.from(
    urgentRows.reduce((map, r) => {
      const arr = map.get(r.project_id) || [];
      arr.push(r);
      map.set(r.project_id, arr);
      return map;
    }, new Map<string, typeof urgentRows>())
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Mutasi Barang</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Kirim barang ke proyek / antar gudang, transfer antar proyek, retur, barang masuk suplier, urgent, approval, dan riwayat.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="inline-flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 rounded-control bg-primary px-4 py-2 text-sm font-bold text-primary-fg shadow-sm hover:bg-primary-hover md:w-auto"
        >
          <QrCode className="h-5 w-5" /> Pindai QR (AST / MAT)
        </button>
      </div>

      {/* Notulen 7: 6 tab dalam 1 baris horizontal-scroll (tanpa wrap), jarak antar tab seragam
          (Riwayat tidak lagi didorong ke kanan dengan ml-auto). */}
      <div
        role="tablist"
        aria-label="Menu Mutasi Barang"
        className="no-scrollbar -mx-3 flex items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-slate-200 px-3 pb-2 md:mx-0 md:px-0"
      >
        <button
          type="button"
          onClick={() => setActiveTab('transfer')}
          className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-control border px-3.5 text-xs font-bold transition ${
            activeTab === 'transfer'
              ? 'border-slate-900 bg-brand text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ArrowLeftRight className="h-4 w-4" />
          <span>Transfer Barang</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('supplier')}
          className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-control border px-3.5 text-xs font-bold transition ${
            activeTab === 'supplier'
              ? 'border-slate-900 bg-brand text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <PackagePlus className="h-4 w-4" />
          <span>Masuk Suplier</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('urgent')}
          className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-control border px-3.5 text-xs font-bold transition ${
            activeTab === 'urgent'
              ? 'border-slate-900 bg-brand text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          <span>Urgent & Saran Retur</span>
          {urgentRows.length > 0 && (
            <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[0.6875rem] font-bold text-white">
              {urgentRows.length}
            </span>
          )}
          {newIdleReturnCount > 0 && (
            <span className="rounded-full bg-slate-400 px-1.5 py-0.5 text-[0.6875rem] font-bold text-white">
              {newIdleReturnCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('crosscheck')}
          className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-control border px-3.5 text-xs font-bold transition ${
            activeTab === 'crosscheck'
              ? 'border-slate-900 bg-brand text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ClipboardCheck className="h-4 w-4" />
          <span>Cross-Check</span>
          {pendingCrosscheck.length > 0 && (
            <span className="rounded-full bg-sky-600 px-1.5 py-0.5 text-[0.6875rem] font-bold text-white">
              {pendingCrosscheck.length}
            </span>
          )}
          {isOwnerLike(activeUser.role) && openDiscrepancies.length > 0 && (
            <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[0.6875rem] font-bold text-white">
              {openDiscrepancies.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('approvals')}
          className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-control border px-3.5 text-xs font-bold transition ${
            activeTab === 'approvals'
              ? 'border-slate-900 bg-brand text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Approval</span>
          {pendingApprovals.length > 0 && (
            <span className="rounded-full bg-primary px-1.5 py-0.5 text-[0.6875rem] font-bold text-primary-fg">
              {pendingApprovals.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('riwayat')}
          className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-control border px-3.5 text-xs font-bold transition ${
            activeTab === 'riwayat'
              ? 'border-slate-900 bg-brand text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <History className="h-4 w-4" />
          <span>Riwayat</span>
          {unseenHistoryCount > 0 && (
            <span className="rounded-full bg-slate-400 px-1.5 py-0.5 text-[0.6875rem] font-bold text-white">
              {unseenHistoryCount}
            </span>
          )}
        </button>
      </div>


      {/* TAB 1: TRANSFER BARANG — 3 mode (Notulen 5) */}
      {activeTab === 'transfer' && (
        <TransferCart
          snapshot={snapshot}
          activeUser={activeUser}
          canTransact={canTransact}
          mode={transferMode}
          setMode={setTransferMode}
          carts={carts}
          setCarts={setCarts}
          dest={dest}
          setDest={setDest}
          position={destPosition}
          setPosition={setDestPosition}
          notify={notify}
          onDone={reload}
          pendingUnit={cartsRestored ? pendingUnit : null}
          onPendingHandled={() => setPendingUnit(null)}
        />
      )}

      {/* TAB 2: MASUK SUPLIER — Multi-Item Batch (1 nota = banyak Material and/or Aset) */}
      {activeTab === 'supplier' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const res = await submitSupplierBatch(snapshot, {
                supplier_name: supName,
                entry_date: supDate,
                target_location: supTargetLocation,
                notes: '',
                document_photo_url: supPhoto?.dataUrl || '',
                signature_url: supSig,
                materialItems: supMatLines,
                assetItems: supAssetLines,
                po_id: supPoId || null,
                invoice_number: supInvoice,
              });
              setSupMatLines([]);
              setSupAssetLines([]);
              clearSupplierDraft(draftUserId);
              setSupDraftInfo(null);
              setSupPhoto(null);
              setSupPoId('');
              setSupPoQty({});
              setSupInvoice('');
              setSupSigReset((v) => v + 1);
              // Notulen 11: Masuk Suplier TIDAK masuk antrean Cross-Check — stok langsung bertambah
              await applyCrosscheckRule(res.batchId);
              notify(
                `Nota ${res.batchId}: ${res.itemCount} jenis barang (${res.totalUnits} unit/satuan dasar) langsung masuk stok ${supTargetLocation}.`,
                'success'
              );
              await reload();
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal input suplier', 'error');
            }
          }}
          className="grid gap-4 lg:grid-cols-2"
        >
          <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h2 className="text-base font-bold text-slate-900">1. Item dalam Nota Kedatangan</h2>
              <p className="text-xs text-slate-500">
                Tambahkan 2 atau lebih jenis Material dan/atau Aset — tiap material menjadi batch terpisah.
              </p>
            </div>

            {/* Notulen 6: Tautkan Nomor PO (opsional) — partial delivery */}
            <div className="flex flex-col gap-2 rounded-control border border-sky-200 bg-sky-50/60 p-3">
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                <span className="inline-flex items-center gap-1">
                  <Link2 className="h-4 w-4 text-sky-700" /> Tautkan Nomor PO (Opsional — Kosongkan jika beli eceran tanpa PO)
                </span>
                <select
                  value={supPoId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSupPoId(id);
                    setSupMatLines([]);
                    setSupAssetLines([]);
                    const po = snapshot.proc_purchase_orders.find((p) => p.po_id === id);
                    if (po) {
                      setSupName(getSupplierName(snapshot, po.supplier_id));
                      setSupTargetLocation(getPoDestinationName(snapshot, po));
                      setSupPoQty(
                        Object.fromEntries(getPoItems(snapshot, po.po_id).map((it) => [it.po_item_id, getPoItemRemaining(snapshot, it)]))
                      );
                    } else {
                      setSupPoQty({});
                    }
                  }}
                  className="min-h-[42px] rounded-control border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="">Tanpa PO (beli eceran)</option>
                  {receivablePos.map((po) => (
                    <option key={po.po_id} value={po.po_id}>
                      {po.po_number} — {getSupplierName(snapshot, po.supplier_id)} ({po.status === 'DIKIRIM' ? 'Dikirim' : 'Diterima Sebagian'})
                    </option>
                  ))}
                </select>
              </label>
              {linkedPo && (
                <div className="flex flex-col gap-1.5">
                  {getPoItems(snapshot, linkedPo.po_id).map((it) => {
                    const remaining = getPoItemRemaining(snapshot, it);
                    const transit = getPoItemPendingQty(snapshot, it);
                    const mat = it.material_id ? snapshot.materials.find((m) => m.material_id === it.material_id) : undefined;
                    const unit = it.sku_id ? 'Unit' : mat?.purchase_unit || '';
                    return (
                      <div key={it.po_item_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-100 bg-white px-2.5 py-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900">{it.item_name}</div>
                          <div className="text-slate-500">
                            Dipesan {it.qty_ordered} · Diterima {it.qty_received}
                            {transit > 0 ? ` · Dalam perjalanan ${transit}` : ''} · <strong>Sisa {remaining}</strong> {unit}
                          </div>
                        </div>
                        <label className="flex items-center gap-1 text-[0.6875rem] font-bold text-slate-600">
                          Kirim kali ini
                          <NumberInput
                            min={0}
                            max={remaining}
                            step={it.sku_id ? 1 : 'any'}
                            value={supPoQty[it.po_item_id] ?? 0}
                            disabled={remaining <= 0}
                            onChange={(e) =>
                              setSupPoQty((p) => ({ ...p, [it.po_item_id]: Math.min(remaining, Math.max(0, Number(e.target.value))) }))
                            }
                            className="min-h-[36px] w-20 rounded-lg border border-slate-300 px-2 text-sm"
                          />
                        </label>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      const items = getPoItems(snapshot, linkedPo.po_id);
                      const mats: typeof supMatLines = [];
                      const assets: typeof supAssetLines = [];
                      for (const it of items) {
                        const q = Number(supPoQty[it.po_item_id] || 0);
                        if (q <= 0) continue;
                        if (it.material_id) {
                          const m = snapshot.materials.find((x) => x.material_id === it.material_id);
                          mats.push({ material_id: it.material_id, qty: q, price_per_unit: it.agreed_unit_price, is_fifo: Boolean(m?.is_fifo), po_item_id: it.po_item_id });
                        } else if (it.sku_id) {
                          const color = snapshot.asset_units.find((u) => u.asset_id === it.sku_id)?.color || 'Standar';
                          assets.push({ asset_id: it.sku_id, color, qty: Math.floor(q), price_per_unit: it.agreed_unit_price, po_item_id: it.po_item_id });
                        }
                      }
                      if (mats.length + assets.length === 0) {
                        notify('Isi jumlah kiriman minimal 1 baris PO.', 'error');
                        return;
                      }
                      setSupMatLines(mats);
                      setSupAssetLines(assets);
                      notify(`${mats.length + assets.length} baris PO ${linkedPo.po_number} dimasukkan ke nota.`, 'success');
                    }}
                    className="min-h-[38px] rounded-control bg-sky-700 px-3 text-xs font-bold text-white hover:bg-sky-800"
                  >
                    Masukkan Kiriman PO ke Nota
                  </button>
                  <p className="text-[0.6875rem] text-slate-500">
                    Harga mengikuti harga sepakat PO. Saat Cross-Check selesai, jumlah diterima PO & status PO diperbarui otomatis.
                  </p>
                </div>
              )}
            </div>

            {/* Notulen 11: 1 Search Bar terpadu — cari Aset & Material sekaligus (seperti Transfer Barang) */}
            <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-bold text-slate-700">+ Tambah Barang (Aset / Material)</div>
              <ItemSearchPicker
                kind="ALL"
                options={supAllOptions}
                selectedId={supMatId || supAssetId}
                onSelect={(id, k) => {
                  if (k === 'ASET') {
                    setSupMatId('');
                    pickSupAsset(id);
                  } else {
                    setSupAssetId('');
                    pickSupMaterial(id);
                  }
                }}
                onClear={() => {
                  setSupMatId('');
                  setSupAssetId('');
                }}
                canCreate={canTransact}
                onCreateNew={(name) => setQuickCreate({ kind: 'MATERIAL', name })}
              />
              {!supMatId && !supAssetId && (
                <p className="text-[0.6875rem] text-slate-500">
                  Ketik nama / kode barang. Belum ada di database? Ketik minimal 3 huruf lalu pilih &ldquo;Buat database barang baru&rdquo;.
                </p>
              )}
            </div>

            {/* Tambah Material (muncul setelah Material dipilih) */}
            {supMatId && (
            <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-bold text-slate-700">
                Material: <span className="text-slate-900">{selectedSupMat?.material_name || supMatId}</span>
              </div>
              {supNeedsConvert && selectedSupMat && (
                <div className="flex flex-col gap-2 rounded-control border border-amber-300 bg-amber-50 p-2.5 text-[0.6875rem] text-amber-900">
                  <span>
                    Skala <strong>{getUncertainScale(selectedSupMat, snapshot.master_unit_scales)?.scale_name}</strong> dihitung nyata per{' '}
                    {getUncertainScale(selectedSupMat, snapshot.master_unit_scales)?.level_2_unit}, tetapi stok material ini masih per{' '}
                    {selectedSupMat.purchase_unit}. Ubah stoknya dulu agar bisa mengisi dua satuan.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setConvertFor({
                        materialId: selectedSupMat.material_id,
                        scaleId: getUncertainScale(selectedSupMat, snapshot.master_unit_scales)?.scale_id || '',
                      })
                    }
                    className="min-h-[36px] self-start rounded-control border border-amber-400 bg-white px-3 font-bold text-amber-900"
                  >
                    Ubah Stok ke Satuan Terkecil
                  </button>
                </div>
              )}
              {/* Update 11 Des 2026: material satuan Manual (satu satuan) bisa dipindah ke skala bertingkat, mis. Hebel Kubik → Biji */}
              {selectedSupMat && !supUncertain && !supNeedsConvert && supUnitOptions.length <= 1 && (
                <button
                  type="button"
                  onClick={() => setConvertFor({ materialId: selectedSupMat.material_id, scaleId: '' })}
                  className="self-start text-[0.6875rem] font-bold text-primary-ink underline underline-offset-2"
                >
                  Satuan masih {selectedSupMat.purchase_unit} saja? Pakai skala lain (misal Kubik → Biji)
                </button>
              )}
              {supUncertain && selectedSupMat ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-slate-600">
                    Jumlah {selectedSupMat.purchase_unit}
                    <NumberInput decimals={3}
                      min={0}
                      value={supQty}
                      onChange={(e) => setSupQty(Number(e.target.value))}
                      className="min-h-[40px] rounded-control border border-slate-300 bg-white px-2.5 text-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-slate-600">
                    Jumlah {supBaseLabel} nyata
                    <NumberInput
                      min={0}
                      value={supBaseValue}
                      onChange={(e) => setSupBaseQty(Number(e.target.value))}
                      className="min-h-[40px] rounded-control border border-slate-300 bg-white px-2.5 text-sm"
                    />
                  </label>
                  <p className="col-span-2 text-[0.6875rem] text-slate-500">
                    Saran otomatis ±{selectedSupMat.packs_per_box} {supBaseLabel} per {selectedSupMat.purchase_unit}; ubah sesuai hitungan saat
                    bongkar. Stok bertambah {supBaseValue.toLocaleString('id-ID')} {supBaseLabel}.
                  </p>
                </div>
              ) : null}
              <div className={`grid gap-2 ${showPrices ? 'grid-cols-[1fr_1.4fr]' : 'grid-cols-1'}`}>
                {!supUncertain && (
                <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-slate-600">
                  Jumlah{supUnitOptions.length > 1 ? '' : ` (${selectedSupMat?.purchase_unit || 'satuan'})`}
                  <div className="flex gap-1">
                    <NumberInput decimals={2}
                      min={0}
                      value={supQty}
                      onChange={(e) => setSupQty(Number(e.target.value))}
                      className="min-h-[40px] w-full min-w-0 rounded-control border border-slate-300 bg-white px-2.5 text-sm"
                    />
                    {supUnitOptions.length > 1 && (
                      <select
                        aria-label="Satuan input"
                        value={supInputUnit}
                        onChange={(e) => changeSupUnit(e.target.value)}
                        className="min-h-[40px] shrink-0 rounded-control border border-slate-300 bg-white px-1.5 text-sm"
                      >
                        {supUnitOptions.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </label>
                )}
                {showPrices && (
                  <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-slate-600">
                    Harga Beli / {supUncertain ? selectedSupMat?.purchase_unit : supInputUnit || 'satuan'} (Rp)
                    <NumberInput
                      min={0}
                      value={supPrice}
                      onChange={(e) => setSupPrice(Number(e.target.value))}
                      className="min-h-[40px] rounded-control border border-slate-300 bg-white px-2.5 text-sm"
                    />
                  </label>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <input type="checkbox" checked={supFifo} onChange={(e) => setSupFifo(e.target.checked)} />
                  Metode FIFO (material bisa mengeras)
                </label>
                <button
                  type="button"
                  disabled={!supMatId || !selectedSupMat || supQty <= 0 || (supUncertain && supBaseValue < 1)}
                  onClick={() => {
                    const line = buildSupMatLine();
                    setSupMatLines((prev) => [...prev, line]);
                    setSupMatId('');
                    setSupQty(1);
                    setSupBaseQty(null);
                    setSupUnit('');
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" /> Tambah ke Nota
                </button>
              </div>
            </div>
            )}

            {/* Tambah Aset (muncul setelah Aset dipilih) */}
            {supAssetId && (
            <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-bold text-slate-700">
                Aset (unit satuan baru):{' '}
                <span className="text-slate-900">{snapshot.assets.find((a) => a.asset_id === supAssetId)?.asset_name || supAssetId}</span>
              </div>
              <div className={`grid gap-2 ${showPrices ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-slate-600">
                  Warna
                  <input
                    type="text"
                    value={supAssetColor}
                    onChange={(e) => setSupAssetColor(e.target.value)}
                    placeholder="Biru"
                    className="min-h-[40px] rounded-control border border-slate-300 bg-white px-2.5 text-sm"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-slate-600">
                  Jumlah Unit
                  <NumberInput
                    min={1}
                    value={supAssetQty}
                    onChange={(e) => setSupAssetQty(Math.max(1, Number(e.target.value)))}
                    className="min-h-[40px] rounded-control border border-slate-300 bg-white px-2.5 text-sm"
                  />
                </label>
                {showPrices && (
                  <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-slate-600">
                    Harga / Unit (Rp)
                    <NumberInput
                      min={0}
                      value={supAssetPrice}
                      onChange={(e) => setSupAssetPrice(Number(e.target.value))}
                      className="min-h-[40px] rounded-control border border-slate-300 bg-white px-2.5 text-sm"
                    />
                  </label>
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!supAssetId}
                  onClick={() => {
                    setSupAssetLines((prev) => [
                      ...prev,
                      {
                        asset_id: supAssetId,
                        color: supAssetColor || 'Standar',
                        qty: supAssetQty,
                        price_per_unit: supAssetPrice,
                      },
                    ]);
                    setSupAssetId('');
                    setSupAssetQty(1);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" /> Tambah ke Nota
                </button>
              </div>
            </div>
            )}

            {/* Notulen 10: indikator draf keranjang tersimpan otomatis (24 jam) + Hapus Keranjang */}
            {supMatLines.length + supAssetLines.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-slate-200 px-3 py-2 text-[0.6875rem] text-slate-600">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Save className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>
                    Draf keranjang tersimpan otomatis
                    {supDraftInfo ? ` · terhapus ${formatDraftTime(supDraftInfo.expiresAt)}` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSupMatLines([]);
                    setSupAssetLines([]);
                    setSupPoId('');
                    setSupPoQty({});
                    setSupInvoice('');
                    clearSupplierDraft(draftUserId);
                    setSupDraftInfo(null);
                    notify('Keranjang Masuk Suplier dikosongkan.', 'info');
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-control border border-slate-400 bg-transparent px-2.5 font-bold text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Hapus Keranjang
                </button>
              </div>
            )}

            {/* Isi nota */}
            <div className="flex flex-col gap-2">
              {supMatLines.length === 0 && supAssetLines.length === 0 ? (
                <div className="rounded-control border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
                  Nota kedatangan masih kosong.
                </div>
              ) : (
                <>
                  {supMatLines.map((l, idx) => {
                    const m = snapshot.materials.find((x) => x.material_id === l.material_id);
                    return (
                      <div key={`m-${idx}`} className="flex items-center justify-between gap-2 rounded-control border border-slate-200 p-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[0.6875rem] font-bold text-slate-500">{l.material_id}</span>
                            {l.is_fifo && (
                              <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[0.625rem] font-bold text-violet-800">FIFO</span>
                            )}
                          </div>
                          <div className="text-sm font-bold text-slate-900">
                            {m?.material_name} — {supplierQtyLabel(m, l)}
                          </div>
                          {/* Update 10 Des 2026: baris hebel dari PO / Buat Barang Cepat — isi jumlah Biji nyata di sini */}
                          {m && isUncertainMaterial(m, snapshot.master_unit_scales) && (
                            <label className="mt-1 flex items-center gap-1.5 text-[0.6875rem] font-bold text-slate-600">
                              {getBaseUnitLabel(m)} nyata
                              <NumberInput
                                min={1}
                                value={l.base_qty ?? Math.round(l.qty * Math.max(1, Number(m.packs_per_box || 1)))}
                                onChange={(e) => {
                                  const v = Math.max(0, Math.round(Number(e.target.value)));
                                  setSupMatLines((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, base_qty: v, l1_qty: x.qty, input_unit: m.purchase_unit, input_qty: x.qty } : x))
                                  );
                                }}
                                className="min-h-[32px] w-24 rounded-lg border border-slate-300 px-2 text-sm"
                              />
                            </label>
                          )}
                          <div className="text-xs text-slate-500">
                            @ {formatRupiah(l.price_per_unit)}/{m?.purchase_unit} = {formatRupiah(l.qty * l.price_per_unit)}
                            {l.base_qty && m && l.base_qty !== l.qty ? ` · ${formatRupiah((l.qty * l.price_per_unit) / l.base_qty)}/${getBaseUnitLabel(m)}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label="Hapus item"
                          onClick={() => setSupMatLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                  {supAssetLines.map((l, idx) => {
                    const a = snapshot.assets.find((x) => x.asset_id === l.asset_id);
                    return (
                      <div key={`a-${idx}`} className="flex items-center justify-between gap-2 rounded-control border border-slate-200 p-3">
                        <div className="min-w-0">
                          <span className="font-mono text-[0.6875rem] font-bold text-slate-500">{l.asset_id}</span>
                          <div className="text-sm font-bold text-slate-900">
                            {a?.asset_name} — {l.qty} Unit ({l.color})
                          </div>
                          <div className="text-xs text-slate-500">
                            @ {formatRupiah(l.price_per_unit)} = {formatRupiah(l.qty * l.price_per_unit)}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label="Hapus item"
                          onClick={() => setSupAssetLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                  <div className="flex justify-between rounded-control bg-brand px-3 py-2 text-xs font-bold text-white">
                    <span>{supMatLines.length + supAssetLines.length} jenis barang</span>
                    <span>
                      Total{' '}
                      {formatRupiah(
                        supMatLines.reduce((s2, l) => s2 + l.qty * l.price_per_unit, 0) +
                          supAssetLines.reduce((s2, l) => s2 + l.qty * l.price_per_unit, 0)
                      )}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">2. Info Nota, Foto & Tanda Tangan</h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                Sumber (Toko / Supplier)
                <input
                  type="text"
                  list="sup-name-list"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  placeholder="Opsional"
                  className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
                />
                <datalist id="sup-name-list">
                  {Array.from(
                    new Set([
                      ...snapshot.material_stocks.map((x) => x.supplier_name || ''),
                      ...snapshot.asset_units.map((x) => x.supplier_name || ''),
                    ])
                  )
                    .filter(Boolean)
                    .map((n) => (
                      <option key={n} value={n} />
                    ))}
                </datalist>
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                Tanggal Masuk
                <input
                  type="date"
                  value={supDate}
                  onChange={(e) => setSupDate(e.target.value)}
                  className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
                />
              </label>
            </div>
            {linkedPo && (
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                No. Nota / Invoice Supplier (untuk 3-Way Matching)
                <input
                  type="text"
                  value={supInvoice}
                  onChange={(e) => setSupInvoice(e.target.value)}
                  placeholder="Opsional"
                  className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
                />
              </label>
            )}
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Lokasi Tujuan (Gudang / Proyek Aktif) *
              <select
                value={supTargetLocation}
                onChange={(e) => setSupTargetLocation(e.target.value)}
                className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
                required
              >
                <optgroup label="Gudang">
                  {warehouseList.map((w) => (
                    <option key={w.warehouse_id} value={w.warehouse_name}>
                      {w.warehouse_name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Proyek Aktif">
                  {activeProjects.map((p) => (
                    <option key={p.project_id} value={p.project_name}>
                      {formatProjectWithOwner(p)}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto md:flex-wrap">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-control border border-slate-300 px-3 text-center text-xs font-bold">
                <Camera className="h-4 w-4" /> Foto Nota
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoUpload(e.target.files?.[0], setSupPhoto)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => void generateSamplePhoto('Nota Suplier').then(setSupPhoto)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-control border border-slate-300 px-3 text-center text-xs font-bold"
              >
                Foto Sampel Cepat
              </button>
            </div>
            {supPhoto && (
              <div className="flex items-center gap-3 rounded-control border border-emerald-200 bg-emerald-50 p-2 text-xs">
                <img src={supPhoto.dataUrl} alt="Nota" className="h-10 w-14 rounded object-cover" />
                <span className="font-bold text-emerald-800">Siap ({formatBytes(supPhoto.compressedBytes)})</span>
              </div>
            )}
            <SignatureModalField onChange={setSupSig} resetSignal={supSigReset} />
            <button
              type="submit"
              disabled={!canTransact || supMatLines.length + supAssetLines.length === 0}
              className="min-h-[48px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
            >
              Catat Nota Kedatangan ({supMatLines.length + supAssetLines.length} item)
            </button>
            <p className="text-[0.6875rem] text-slate-500">
              Barang berstatus <strong>Dalam Perjalanan</strong> dan stok tujuan baru bertambah setelah Cross-Check Bongkar Muat di lokasi tujuan.
            </p>
          </div>
        </form>
      )}


      {/* Notulen 10: pop-up Buat Barang Cepat (di luar <form> Masuk Suplier agar tidak bersarang) */}
      {convertFor && (
        <BaseConversionModal
          materialId={convertFor.materialId}
          scaleId={convertFor.scaleId}
          onClose={() => setConvertFor(null)}
          onDone={() => setSupBaseQty(null)}
        />
      )}
      {quickCreate && (
        <QuickCreateItemModal
          kind={quickCreate.kind}
          allowKindSwitch
          initialName={quickCreate.name}
          onClose={() => setQuickCreate(null)}
          onCreated={addQuickCreatedLine}
        />
      )}

      {/* TAB 3: URGENT & SARAN RETUR */}
      {activeTab === 'urgent' && (
        <div className="flex flex-col gap-4">
          <div className="flex gap-2" role="tablist" aria-label="Urgent & Saran Retur">
            <button
              type="button"
              role="tab"
              aria-selected={urgentSubTab === 'urgent'}
              onClick={(e) => {
                e.preventDefault();
                setUrgentSubTab('urgent');
              }}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-control border px-3.5 text-xs font-bold ${
                urgentSubTab === 'urgent' ? 'bg-brand text-white' : 'bg-white text-slate-700'
              }`}
            >
              Kebutuhan Urgent ({urgentRows.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={urgentSubTab === 'retur'}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setUrgentSubTab('retur');
                const keys = idleSuggestions.map((s) => `${s.project_id}:${s.key}`);
                void markIdleSuggestionsSeen(keys).then(() => reload());
              }}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-control border px-3.5 text-xs font-bold ${
                urgentSubTab === 'retur' ? 'bg-brand text-white' : 'bg-white text-slate-700'
              }`}
            >
              Saran Retur ({idleSuggestions.length})
            </button>
          </div>

          {urgentSubTab === 'urgent' ? (
            <div className="flex flex-col gap-3">
              {urgentByProject.length === 0 ? (
                <div className="rounded-card border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
                  Semua kebutuhan proyek aktif telah terpenuhi.
                </div>
              ) : (
                urgentByProject.map(([projectId, rows]) => {
                  const proj = snapshot.projects.find((p) => p.project_id === projectId)!;
                  // Notulen 6: barang yang stok gudangnya 0 / Rusak / Hilang semua bisa diajukan PR
                  const prRows = rows.map((r) => {
                    const id = (r.asset_id || r.material_id) || '';
                    const info = id ? getWarehouseStockInfo(snapshot, r.item_type, id) : null;
                    const openPr = id ? findOpenPrForItem(snapshot, projectId, r.item_type, id) : undefined;
                    const key = `${projectId}|${r.item_type}|${id}`;
                    return { r, id, info, openPr, key, eligible: Boolean(id && info?.canRequestPr && !openPr) };
                  });
                  const picked = prRows.filter((x) => x.eligible && prPick[x.key] !== false);
                  return (
                    <div key={projectId} className="rounded-card border border-red-200 bg-white p-4 shadow-sm">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900">{proj.project_name}</div>
                          <div className="text-xs text-red-700">
                            {rows[0].progress_name} · {rows.length} barang Urgent
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          {/* Update 4 Des 2026: estimasi nominal kebutuhan dihapus (jumlah kebutuhan tidak diisi lagi) */}
                          <button
                            type="button"
                            disabled={!canTransact}
                            onClick={() => setPickSourceFor(proj)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-control bg-primary px-3 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
                          >
                            <Truck className="h-4 w-4" /> Kirim Barang
                          </button>
                          <button
                            type="button"
                            disabled={prBusy || picked.length === 0}
                            title={
                              picked.length === 0
                                ? 'Aktif bila stok barang di gudang 0, berstatus Rusak, atau Hilang semua'
                                : `Ajukan ${picked.length} barang ke Modul Pembelian`
                            }
                            onClick={async () => {
                              setPrBusy(true);
                              try {
                                const pr = await createPurchaseRequest(snapshot, {
                                  project_id: projectId,
                                  source_type: 'URGENT_GUDANG',
                                  notes: `Urgent ${proj.project_name} · ${rows[0].progress_name}`,
                                  items: picked.map((x) => ({
                                    item_type: x.r.item_type,
                                    sku_id: x.r.asset_id,
                                    material_id: x.r.material_id,
                                    custom_item_name: `${x.r.item_name}${x.r.item_size ? ` ${x.r.item_size}` : ''}`,
                                    qty_requested: x.r.qty_required,
                                    unit: x.r.unit,
                                  })),
                                });
                                notify(`Draf ${pr.pr_number} (${picked.length} barang) dikirim ke Pembelian, menunggu Owner.`, 'success');
                                await reload();
                              } catch (err) {
                                notify(err instanceof Error ? err.message : 'Gagal membuat PR', 'error');
                              } finally {
                                setPrBusy(false);
                              }
                            }}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-control border border-sky-300 bg-sky-50 px-3 text-xs font-bold text-sky-900 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <ShoppingCart className="h-4 w-4" /> Ajukan Pembelian (PR){picked.length > 0 ? ` (${picked.length})` : ''}
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {prRows.map(({ r: u, info, openPr, key, eligible }, idx) => (
                          <div
                            key={idx}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-100 bg-red-50/50 px-3 py-2 text-xs"
                          >
                            <span className="inline-flex items-center gap-2 font-bold text-slate-900">
                              {eligible && (
                                <input
                                  type="checkbox"
                                  aria-label={`Ajukan PR ${u.item_name}`}
                                  checked={prPick[key] !== false}
                                  onChange={(e) => setPrPick((p) => ({ ...p, [key]: e.target.checked }))}
                                />
                              )}
                              <span>
                                {u.item_name} <span className="font-medium text-slate-500">({u.item_size})</span>
                              </span>
                              {info && (
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-xs font-medium ${
                                    info.canRequestPr ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {info.label}
                                </span>
                              )}
                              {openPr && (
                                <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-700">
                                  Sudah diajukan {openPr.pr_number}
                                </span>
                              )}
                            </span>
                            <span className="font-bold text-red-700">Belum ada</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              {idleSuggestions.length === 0 ? (
                <div className="text-sm text-slate-500">
                  Belum ada barang menganggur yang memenuhi aturan +1 skip (&ge;2 fase setelah +1 tidak terpakai).
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {idleSuggestions.map((s) => {
                    const sugKey = `${s.project_id}:${s.key}`;
                    const inCart = carts.return.some(
                      (l) =>
                        l.suggestion_key === sugKey ||
                        (l.origin === s.project_name && l.id === (s.asset_id || s.material_id))
                    );
                    return (
                      <div
                        key={`${s.project_id}-${s.key}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-amber-300 bg-amber-50 p-3"
                      >
                        <div>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                            Saran Kembalikan ke Gudang
                          </span>
                          <div className="mt-1 text-sm font-bold text-slate-900">
                            {s.item_name} ({s.qty_at_project} {s.unit}) — {s.project_name}
                          </div>
                          <div className="text-xs text-amber-900">{s.reason}</div>
                        </div>
                        <button
                          type="button"
                          disabled={!canTransact || inCart}
                          onClick={() => {
                            const kind = s.item_type;
                            const id = (s.asset_id || s.material_id)!;
                            const ok = pushLine('return', {
                              key: lineKey(kind, id, s.project_name),
                              kind,
                              id,
                              origin: s.project_name,
                              qty: s.qty_at_project,
                              unit: s.unit,
                              condition: kind === 'ASET' ? 'Sehat' : undefined,
                              suggestion_key: sugKey,
                            });
                            if (ok) {
                              setDest((prev) => ({ ...prev, return: prev.return || warehouseList[0]?.warehouse_name || '' }));
                              notify(`${s.item_name} masuk ke keranjang Retur Sisa & Alat.`, 'success');
                            }
                          }}
                          className={`inline-flex min-h-[40px] items-center gap-1 rounded-control px-3 text-sm font-semibold ${
                            inCart ? 'bg-slate-200 text-slate-500' : 'bg-primary text-primary-fg hover:bg-primary-hover'
                          } disabled:cursor-not-allowed`}
                        >
                          {inCart ? (
                            <>
                              <Check className="h-4 w-4" /> Sudah di Keranjang
                            </>
                          ) : (
                            <>
                              <Plus className="h-4 w-4" /> Tambah ke Retur
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                  {carts.return.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTransferMode('return');
                        setActiveTab('transfer');
                      }}
                      className="min-h-[42px] rounded-control bg-brand px-3 text-xs font-bold text-white"
                    >
                      Buka Keranjang Retur ({carts.return.length} barang)
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB: CROSS-CHECK BONGKAR MUAT (Notulen 6) */}
      {activeTab === 'crosscheck' && (
        <div className="flex flex-col gap-4">
          <CrosscheckPanel snapshot={snapshot} activeUser={activeUser} notify={notify} onDone={reload} />
          <DiscrepancyReport snapshot={snapshot} activeUser={activeUser} notify={notify} onDone={reload} />
        </div>
      )}

      {/* TAB 4: APPROVAL */}
      {activeTab === 'approvals' && (
        <div className="flex flex-col gap-4">
        <div className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-1 text-base font-bold text-slate-900">ACC Servis Aset (Perbaiki)</h2>
          <p className="mb-3 text-xs text-slate-500">
            Perbaikan yang diinput Staff Gudang. Unit tetap Rusak (Menunggu ACC Servis) sampai Owner menekan ACC.
          </p>
          <div className="flex flex-col gap-2.5">
            {pendingRepairs.length === 0 ? (
              <div className="text-sm text-slate-500">Tidak ada perbaikan yang menunggu ACC.</div>
            ) : (
              pendingRepairs.map((r) => (
                <div key={r.repair_id} className="flex flex-col gap-1">
                  <div className="text-sm font-bold text-slate-900">
                    {snapshot.assets.find((a) => a.asset_id === r.asset_id)?.asset_name || r.asset_id}
                  </div>
                  <RepairHistoryRow repair={r} onOpenPhoto={(src, media, title) => setRepairLightbox({ src, media, title })} />
                </div>
              ))
            )}
          </div>
          <PhotoLightbox src={repairLightbox?.src || null} title={repairLightbox?.title} media={repairLightbox?.media} onClose={() => setRepairLightbox(null)} />
        </div>
        <div className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-base font-bold text-slate-900">
            Persetujuan Owner (Status Dibuang / Hilang)
          </h2>
          <div className="flex flex-col gap-2.5">
            {snapshot.asset_disposal_requests.length === 0 ? (
              <div className="text-sm text-slate-500">Belum ada pengajuan penghapusan aset.</div>
            ) : (
              snapshot.asset_disposal_requests.map((req) => {
                const asset = snapshot.assets.find((a) => a.asset_id === req.asset_id);
                return (
                  <div key={req.request_id} className="rounded-control border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-xs font-bold">
                        {req.unit_id || req.asset_id}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          req.approval_status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : req.approval_status === 'REJECTED'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {req.approval_status}
                      </span>
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                        Target: {req.requested_status}
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900">
                      {asset?.asset_name || req.asset_id}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{req.reason}</p>
                    <div className="mt-1 text-xs text-slate-500">
                      Pengaju: {getUserName(snapshot, req.requested_by)}
                    </div>
                    {req.approval_status === 'PENDING' && isOwnerLike(activeUser.role) && (
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await reviewAssetDisposal(snapshot, req.request_id, 'APPROVED');
                            notify('Penghapusan disetujui.', 'success');
                            await reload();
                          }}
                          className="min-h-[38px] rounded-control bg-emerald-600 px-3 text-xs font-bold text-white"
                        >
                          Setujui (Approve)
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await reviewAssetDisposal(snapshot, req.request_id, 'REJECTED');
                            notify('Pengajuan ditolak.', 'success');
                            await reload();
                          }}
                          className="min-h-[38px] rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
                        >
                          Tolak
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
        </div>
      )}

      {/* TAB 5: RIWAYAT (Direction Symbols Masuk/Keluar/Refund + Highlighted Item Names + Clickable Detail) */}
      {activeTab === 'riwayat' && (
        <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Riwayat Mutasi & Surat Jalan</h2>
          {/* Update 3 Des 2026: search bar + filter geser horizontal dengan jumlah riwayat */}
          <SearchInput
            value={historySearch}
            onValueChange={setHistorySearch}
            placeholder="Cari ID, nama barang, sopir, proyek..."
            aria-label="Cari riwayat mutasi"
          />
          <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex w-max gap-1.5">
              {[
                { id: 'ALL' as const, label: 'Semua' },
                { id: 'MASUK' as const, label: 'Barang Masuk / Datang' },
                { id: 'KELUAR' as const, label: 'Keluar' },
                { id: 'REFUND' as const, label: 'Refund / Sisa' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id)}
                  className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-bold ${
                    historyFilter === f.id
                      ? 'border-slate-900 bg-brand text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {f.label} · {historyCounts[f.id]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            {filteredBatches.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                Belum ada riwayat transaksi untuk filter ini.
              </div>
            ) : (
              filteredBatches.map((b) => {
                const dir = getBatchDirection(b);
                const lines = getBatchItemLines(snapshot, b);
                const units = lines.filter((l) => l.kind === 'Aset').reduce((s2, l) => s2 + l.qtyNumber, 0);
                const mats = lines.filter((l) => l.kind === 'Material');
                // Notulen 9: jumlah barang (5 Unit / 40 Sak) — 1 material saja = jumlah + satuannya
                const nominal =
                  lines.length === 0
                    ? `${b.total_units_moved} Unit`
                    : units === 0 && mats.length === 1
                    ? mats[0].qtyLabel.replace(/\s*\(.*\)$/, '')
                    : [units > 0 ? `${units} Unit` : null, mats.length > 0 ? `${mats.length} Material` : null].filter(Boolean).join(' + ');
                const names =
                  lines.length === 0
                    ? b.items_summary || '-'
                    : lines.length > 2
                    ? `${lines[0].name}, ${lines[1].name}, +${lines.length - 2} barang lain`
                    : lines.map((l) => l.name).join(', ');
                const route = getBatchRoute(snapshot, b);
                const cc =
                  b.crosscheck_status === 'MENUNGGU_CROSSCHECK'
                    ? 'Menunggu Cross-Check'
                    : b.crosscheck_status === 'SELISIH'
                    ? 'Selisih'
                    : b.crosscheck_status === 'SESUAI'
                    ? 'Sesuai'
                    : 'Selesai';
                return (
                  <div
                    key={b.batch_id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedBatch(b)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedBatch(b);
                      }
                    }}
                    className="flex w-full cursor-pointer flex-col gap-2 rounded-control border border-slate-200 bg-slate-50/70 p-3.5 text-left transition hover:border-primary hover:bg-amber-50/30"
                  >
                    {/* Baris 1: arah + ID riwayat (kiri) · tanggal (kanan) */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            dir === 'MASUK'
                              ? 'bg-emerald-50 text-emerald-700'
                              : dir === 'REFUND'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {dir === 'MASUK' ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                          ) : dir === 'REFUND' ? (
                            <RotateCcw className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          )}
                          {dir === 'MASUK' ? 'Masuk' : dir === 'REFUND' ? 'Refund/Sisa' : 'Keluar'}
                        </span>
                        <span className="truncate font-mono text-xs font-bold text-slate-700">{b.batch_id}</span>
                      </div>
                      <span className="shrink-0 text-xs text-slate-500">{formatShortDate(b.created_at)}</span>
                    </div>

                    {/* Baris 2: jumlah + nama barang (kiri, bertumpuk) · tombol Search trace (kanan) */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col">
                        <span className="text-lg font-bold leading-tight tracking-tight text-slate-900">{nominal}</span>
                        <span className="line-clamp-2 text-xs font-semibold text-slate-700">{names}</span>
                      </div>
                      <button
                        type="button"
                        aria-label={`Trace barang ${b.batch_id}`}
                        title="Trace status & lokasi barang"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTraceBatch(b);
                        }}
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-slate-300 bg-white text-slate-700 hover:border-primary hover:bg-primary-soft"
                      >
                        <Search className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Baris 3: Sumber · Penerima */}
                    <div className="text-xs text-slate-500">
                      Sumber: {dir === 'MASUK' ? b.handed_by : route.from} · Penerima: {b.received_by || '-'}
                    </div>

                    {/* Baris 4-5: garis pemisah · Asal → Tujuan (kiri) · Status Cross-Check (kanan) */}
                    <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2">
                      <span className="flex min-w-0 items-center gap-1 text-xs font-semibold text-slate-800">
                        <span className="truncate">{route.from}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{route.to}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                          cc === 'Menunggu Cross-Check'
                            ? 'bg-amber-50 text-amber-700'
                            : cc === 'Selisih'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {cc}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* DETAIL MODAL SURAT JALAN (Notulen 4 B.2) */}
      <BatchDetailModal batch={selectedBatch} onClose={() => setSelectedBatch(null)} />
      <MutationTraceModal batch={traceBatch} onClose={() => setTraceBatch(null)} />

      {pickSourceFor && (
        <SourcePickerDialog
          snapshot={snapshot}
          project={pickSourceFor}
          onClose={() => setPickSourceFor(null)}
          onConfirm={(src) => {
            const p = pickSourceFor;
            setPickSourceFor(null);
            applyAutofill(p, src);
          }}
        />
      )}

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        assets={snapshot.assets}
        materials={snapshot.materials}
        onScanned={handleScannedCode}
      />
    </div>
  );
}

export default function MutasiBarangPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat Mutasi Barang...
        </div>
      }
    >
      <MutasiBarangContent />
    </Suspense>
  );
}

