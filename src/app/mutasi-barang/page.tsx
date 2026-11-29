'use client';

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
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  Truck,
  Check,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { QrScannerModal } from '@/components/QrScannerModal';
import { SignaturePadBox } from '@/components/SignaturePadBox';
import { BatchDetailModal } from '@/components/BatchDetailModal';
import { SourcePickerDialog } from '@/components/SourcePickerDialog';
import {
  EMPTY_CARTS,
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
  getProjectShortfallItems,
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
} from '@/lib/inventoryEngine';
import type { MutationDirection, ProjectRecord, SuratJalanBatch } from '@/types/database';

type MainTab = 'transfer' | 'supplier' | 'urgent' | 'approvals' | 'riwayat';

function MutasiBarangContent() {
  const searchParams = useSearchParams();
  const { snapshot, activeUser, reload, notify } = useAppData();

  const [activeTab, setActiveTab] = useState<MainTab>('transfer');
  const [transferMode, setTransferMode] = useState<TransferMode>('outbound');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Urgent & Saran Retur sub-view
  const [urgentSubTab, setUrgentSubTab] = useState<'urgent' | 'retur'>('urgent');
  const [pickSourceFor, setPickSourceFor] = useState<ProjectRecord | null>(null);

  // Riwayat filter & modal detail
  const [historyFilter, setHistoryFilter] = useState<'ALL' | MutationDirection>('ALL');
  const [selectedBatch, setSelectedBatch] = useState<SuratJalanBatch | null>(null);

  // Notulen 5: 3 keranjang transfer (Kirim Barang ke Proyek, Transfer Antar Proyek, Retur Sisa & Alat)
  const [carts, setCarts] = useState<Carts>(EMPTY_CARTS);
  const [dest, setDest] = useState<Record<TransferMode, string>>({ outbound: '', inter: '', return: '' });
  const [destPosition, setDestPosition] = useState<Record<TransferMode, string>>({ outbound: '', inter: '', return: '' });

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
    Array<{ material_id: string; qty: number; price_per_unit: number; is_fifo: boolean }>
  >([]);
  const [supAssetLines, setSupAssetLines] = useState<
    Array<{ asset_id: string; color: string; qty: number; price_per_unit: number }>
  >([]);
  const [supName, setSupName] = useState('');
  const [supDate, setSupDate] = useState(new Date().toISOString().slice(0, 10));
  const [supTargetLocation, setSupTargetLocation] = useState('Gudang Utama');
  const [supPhoto, setSupPhoto] = useState<CompressedPhotoResult | null>(null);
  const [supSig, setSupSig] = useState('');
  const [supSigReset, setSupSigReset] = useState(0);

  /**
   * Isi keranjang otomatis dengan kebutuhan Urgent sebuah proyek dari sumber terpilih
   * (Notulen 5: setelah konfirmasi "Ambil dari Gudang / Proyek mana?").
   */
  const applyAutofill = (project: ProjectRecord, source: Pick<SourceOption, 'location' | 'kind'>) => {
    if (!snapshot) return;
    const items = getProjectShortfallItems(snapshot, project);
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
    else if (tabParam === 'riwayat') setActiveTab('riwayat');

    if (modeParam === 'outbound' || modeParam === 'return' || modeParam === 'inter') {
      setTransferMode(modeParam);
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
            qty_required: r.qty_required,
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

  const canTransact = ['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role);
  const activeProjects = snapshot.projects.filter((p) => p.status === 'BERJALAN');
  const pendingApprovals = snapshot.asset_disposal_requests.filter((r) => r.approval_status === 'PENDING');
  const unseenHistoryCount = getUnseenHistoryCount(snapshot);
  const warehouseList = getWarehouses(snapshot);

  const selectedSupMat = snapshot.materials.find((m) => m.material_id === supMatId);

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
    const asset = assetBySku || (unitMatch ? snapshot.assets.find((a) => a.asset_id === unitMatch.asset_id) : undefined);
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

  const filteredBatches = [...snapshot.surat_jalan_batches]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .filter((b) => historyFilter === 'ALL' || getBatchDirection(b) === historyFilter);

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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Mutasi Barang</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Kirim barang ke proyek / antar gudang, transfer antar proyek, retur, barang masuk suplier, urgent, approval, dan riwayat.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-amber-700"
        >
          <QrCode className="h-5 w-5" /> Pindai QR (AST / MAT)
        </button>
      </div>

      {/* 5 TABS: 4 Rata Kiri + 1 Rata Kanan (ml-auto: Riwayat) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('transfer')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition ${
            activeTab === 'transfer'
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ArrowLeftRight className="h-4 w-4" />
          <span>Transfer Barang</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('supplier')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition ${
            activeTab === 'supplier'
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <PackagePlus className="h-4 w-4" />
          <span>Masuk Suplier</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('urgent')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition ${
            activeTab === 'urgent'
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          <span>Urgent & Saran Retur</span>
          {urgentRows.length > 0 && (
            <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-extrabold text-white">
              {urgentRows.length}
            </span>
          )}
          {newIdleReturnCount > 0 && (
            <span className="rounded-full bg-slate-400 px-1.5 py-0.5 text-[11px] font-extrabold text-white">
              {newIdleReturnCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('approvals')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition ${
            activeTab === 'approvals'
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Approval</span>
          {pendingApprovals.length > 0 && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-extrabold text-slate-950">
              {pendingApprovals.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('riwayat')}
          className={`ml-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition ${
            activeTab === 'riwayat'
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <History className="h-4 w-4" />
          <span>Riwayat</span>
          {unseenHistoryCount > 0 && (
            <span className="rounded-full bg-slate-400 px-1.5 py-0.5 text-[11px] font-extrabold text-white">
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
              });
              setSupMatLines([]);
              setSupAssetLines([]);
              setSupPhoto(null);
              setSupSigReset((v) => v + 1);
              notify(
                `Nota ${res.batchId}: ${res.itemCount} jenis barang (${res.totalUnits} unit/satuan dasar) masuk ke ${supTargetLocation}.`,
                'success'
              );
              await reload();
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal input suplier', 'error');
            }
          }}
          className="grid gap-4 lg:grid-cols-2"
        >
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">1. Item dalam Nota Kedatangan</h2>
              <p className="text-xs text-slate-500">
                Tambahkan 2 atau lebih jenis Material dan/atau Aset — tiap material menjadi batch terpisah.
              </p>
            </div>

            {/* Tambah Material */}
            <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-bold text-slate-700">+ Material</div>
              <select
                value={supMatId}
                onChange={(e) => {
                  setSupMatId(e.target.value);
                  const m = snapshot.materials.find((x) => x.material_id === e.target.value);
                  if (m) {
                    setSupPrice(m.harga_beli_terakhir);
                    setSupFifo(Boolean(m.is_fifo));
                  }
                }}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="">Pilih material...</option>
                {snapshot.materials.map((m) => (
                  <option key={m.material_id} value={m.material_id}>
                    {m.material_id} — {m.material_name} ({m.purchase_unit})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-[1fr_1.4fr] gap-2">
                <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-600">
                  Jumlah ({selectedSupMat?.purchase_unit || 'satuan'})
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={supQty}
                    onChange={(e) => setSupQty(Number(e.target.value))}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-sm"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-600">
                  Harga Beli / {selectedSupMat?.purchase_unit || 'satuan'} (Rp)
                  <input
                    type="number"
                    min={0}
                    value={supPrice}
                    onChange={(e) => setSupPrice(Number(e.target.value))}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-sm"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <input type="checkbox" checked={supFifo} onChange={(e) => setSupFifo(e.target.checked)} />
                  Metode FIFO (material bisa mengeras)
                </label>
                <button
                  type="button"
                  disabled={!supMatId || supQty <= 0}
                  onClick={() => {
                    setSupMatLines((prev) => [
                      ...prev,
                      { material_id: supMatId, qty: supQty, price_per_unit: supPrice, is_fifo: supFifo },
                    ]);
                    setSupMatId('');
                    setSupQty(1);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" /> Tambah ke Nota
                </button>
              </div>
            </div>

            {/* Tambah Aset */}
            <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-bold text-slate-700">+ Aset (unit satuan baru)</div>
              <select
                value={supAssetId}
                onChange={(e) => {
                  setSupAssetId(e.target.value);
                  const a = snapshot.assets.find((x) => x.asset_id === e.target.value);
                  if (a) {
                    setSupAssetPrice(a.purchase_price);
                    const lastColor = snapshot.asset_units.find((u) => u.asset_id === a.asset_id)?.color || '';
                    setSupAssetColor(lastColor);
                  }
                }}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="">Pilih SKU aset...</option>
                {snapshot.assets.map((a) => (
                  <option key={a.asset_id} value={a.asset_id}>
                    {a.asset_id} — {a.asset_name} ({a.size})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-600">
                  Warna
                  <input
                    type="text"
                    value={supAssetColor}
                    onChange={(e) => setSupAssetColor(e.target.value)}
                    placeholder="Biru"
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-sm"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-600">
                  Jumlah Unit
                  <input
                    type="number"
                    min={1}
                    value={supAssetQty}
                    onChange={(e) => setSupAssetQty(Math.max(1, Number(e.target.value)))}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-sm"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-600">
                  Harga / Unit (Rp)
                  <input
                    type="number"
                    min={0}
                    value={supAssetPrice}
                    onChange={(e) => setSupAssetPrice(Number(e.target.value))}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-sm"
                  />
                </label>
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
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" /> Tambah ke Nota
                </button>
              </div>
            </div>

            {/* Isi nota */}
            <div className="flex flex-col gap-2">
              {supMatLines.length === 0 && supAssetLines.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
                  Nota kedatangan masih kosong.
                </div>
              ) : (
                <>
                  {supMatLines.map((l, idx) => {
                    const m = snapshot.materials.find((x) => x.material_id === l.material_id);
                    return (
                      <div key={`m-${idx}`} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-slate-500">{l.material_id}</span>
                            {l.is_fifo && (
                              <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-extrabold text-violet-800">FIFO</span>
                            )}
                          </div>
                          <div className="text-sm font-bold text-slate-900">
                            {m?.material_name} — {l.qty} {m?.purchase_unit}
                          </div>
                          <div className="text-xs text-slate-500">
                            @ {formatRupiah(l.price_per_unit)} = {formatRupiah(l.qty * l.price_per_unit)}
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
                      <div key={`a-${idx}`} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-bold text-slate-500">{l.asset_id}</span>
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
                  <div className="flex justify-between rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white">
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

          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-base font-extrabold text-slate-900">2. Info Nota, Foto & Tanda Tangan</h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                Nama Toko / Supplier
                <input
                  type="text"
                  list="sup-name-list"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  placeholder="Opsional"
                  className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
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
                  className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Lokasi Tujuan (Gudang / Proyek Aktif) *
              <select
                value={supTargetLocation}
                onChange={(e) => setSupTargetLocation(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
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
                      {p.project_name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-bold">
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
                className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-300 px-3 text-xs font-bold"
              >
                Foto Sampel Cepat
              </button>
            </div>
            {supPhoto && (
              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-2 text-xs">
                <img src={supPhoto.dataUrl} alt="Nota" className="h-10 w-14 rounded object-cover" />
                <span className="font-bold text-emerald-800">Siap ({formatBytes(supPhoto.compressedBytes)})</span>
              </div>
            )}
            <SignaturePadBox onChange={setSupSig} resetSignal={supSigReset} />
            <button
              type="submit"
              disabled={!canTransact || supMatLines.length + supAssetLines.length === 0}
              className="min-h-[48px] rounded-xl bg-amber-600 px-4 text-sm font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              Catat Nota Kedatangan ({supMatLines.length + supAssetLines.length} item)
            </button>
          </div>
        </form>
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
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 text-xs font-bold ${
                urgentSubTab === 'urgent' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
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
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 text-xs font-bold ${
                urgentSubTab === 'retur' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
              }`}
            >
              Saran Retur ({idleSuggestions.length})
            </button>
          </div>

          {urgentSubTab === 'urgent' ? (
            <div className="flex flex-col gap-3">
              {urgentByProject.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
                  Semua kebutuhan proyek aktif telah terpenuhi.
                </div>
              ) : (
                urgentByProject.map(([projectId, rows]) => {
                  const proj = snapshot.projects.find((p) => p.project_id === projectId)!;
                  const nominal = getProjectShortfallItems(snapshot, proj).reduce((s2, i) => s2 + i.value, 0);
                  return (
                    <div key={projectId} className="rounded-2xl border border-red-200 bg-white p-4 shadow-sm">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-extrabold text-slate-900">{proj.project_name}</div>
                          <div className="text-xs text-red-700">
                            {rows[0].progress_name} · {rows.length} barang Urgent
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <div className="text-right leading-tight">
                            <div className="text-[10px] font-bold uppercase text-slate-400">Nominal</div>
                            <div className="text-sm font-black text-slate-900">{formatRupiah(nominal)}</div>
                          </div>
                          <button
                            type="button"
                            disabled={!canTransact}
                            onClick={() => setPickSourceFor(proj)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            <Truck className="h-4 w-4" /> Kirim Barang
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {rows.map((u, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-2 rounded-lg border border-red-100 bg-red-50/50 px-3 py-2 text-xs"
                          >
                            <span className="font-bold text-slate-900">
                              {u.item_name} <span className="font-medium text-slate-500">({u.item_size})</span>
                            </span>
                            <span className="font-extrabold text-red-700">
                              {u.qty_required} {u.unit}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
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
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3"
                      >
                        <div>
                          <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                            Saran Kembalikan ke Gudang
                          </span>
                          <div className="mt-1 text-sm font-extrabold text-slate-900">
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
                          className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-xs font-bold ${
                            inCart ? 'bg-slate-200 text-slate-500' : 'bg-amber-600 text-white hover:bg-amber-700'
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
                      className="min-h-[42px] rounded-xl bg-slate-900 px-3 text-xs font-extrabold text-white"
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

      {/* TAB 4: APPROVAL */}
      {activeTab === 'approvals' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-base font-extrabold text-slate-900">
            Persetujuan Owner (Status Dibuang / Hilang)
          </h2>
          <div className="flex flex-col gap-2.5">
            {snapshot.asset_disposal_requests.length === 0 ? (
              <div className="text-sm text-slate-500">Belum ada pengajuan penghapusan aset.</div>
            ) : (
              snapshot.asset_disposal_requests.map((req) => {
                const asset = snapshot.assets.find((a) => a.asset_id === req.asset_id);
                return (
                  <div key={req.request_id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-xs font-bold">
                        {req.unit_id || req.asset_id}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                          req.approval_status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : req.approval_status === 'REJECTED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {req.approval_status}
                      </span>
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-800">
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
                    {req.approval_status === 'PENDING' && activeUser.role === 'OWNER' && (
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await reviewAssetDisposal(snapshot, req.request_id, 'APPROVED');
                            notify('Penghapusan disetujui.', 'success');
                            await reload();
                          }}
                          className="min-h-[38px] rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white"
                        >
                          Setujui (Approve)
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await reviewAssetDisposal(snapshot, req.request_id, 'REJECTED');
                            notify('Pengajuan ditolak.', 'info');
                            await reload();
                          }}
                          className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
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
      )}

      {/* TAB 5: RIWAYAT (Direction Symbols Masuk/Keluar/Refund + Highlighted Item Names + Clickable Detail) */}
      {activeTab === 'riwayat' && (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900">Riwayat Mutasi & Surat Jalan</h2>
            <div className="flex flex-wrap gap-1.5">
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
                  className={`min-h-[36px] rounded-full border px-3 text-xs font-bold ${
                    historyFilter === f.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {f.label}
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
                return (
                  <button
                    key={b.batch_id}
                    type="button"
                    onClick={() => setSelectedBatch(b)}
                    className="flex w-full flex-col gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left transition hover:border-amber-400 hover:bg-amber-50/30"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                            dir === 'MASUK'
                              ? 'bg-emerald-100 text-emerald-800'
                              : dir === 'REFUND'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-blue-100 text-blue-800'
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
                        <span className="font-mono text-xs font-bold text-slate-700">{b.batch_id}</span>
                      </div>
                      <span className="text-xs text-slate-500">{formatShortDate(b.created_at)}</span>
                    </div>

                    {(() => {
                      const lines = getBatchItemLines(snapshot, b);
                      const units = lines.filter((l) => l.kind === 'Aset').reduce((s2, l) => s2 + l.qtyNumber, 0);
                      const mats = lines.filter((l) => l.kind === 'Material').length;
                      const nominal =
                        lines.length > 0
                          ? [units > 0 ? `${units} Unit` : null, mats > 0 ? `${mats} Material` : null].filter(Boolean).join(' + ')
                          : `${b.total_units_moved} Unit`;
                      const route = getBatchRoute(snapshot, b);
                      const dest = `${route.from} → ${route.to}`;
                      return (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-lg font-black tracking-tight text-slate-900">{nominal}</span>
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2 py-0.5 text-[11px] font-extrabold text-slate-950">
                              {dest}
                            </span>
                          </div>
                          <div className="line-clamp-2 text-xs font-semibold text-slate-700">
                            {lines.length > 0
                              ? lines.map((l) => `${l.name} (${l.qtyLabel})`).join(', ')
                              : b.items_summary || '-'}
                          </div>
                        </>
                      );
                    })()}
                    <div className="text-[11px] text-slate-500">
                      {dir === 'MASUK' ? 'Supplier' : 'Dihitung'}: {b.handed_by} · {dir === 'MASUK' ? 'Penerima' : 'Pembawa'}:{' '}
                      {b.received_by}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* DETAIL MODAL SURAT JALAN (Notulen 4 B.2) */}
      <BatchDetailModal batch={selectedBatch} onClose={() => setSelectedBatch(null)} />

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
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat Mutasi Barang...
        </div>
      }
    >
      <MutasiBarangContent />
    </Suspense>
  );
}

