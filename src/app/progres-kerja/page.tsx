'use client';

import { MasterSubTaskPanel, SubTaskEditor } from '@/components/TaskTools';
import { TaskOrderList } from '@/components/TaskOrderList';
import { CopyRequirementsModal } from '@/components/CopyRequirementsModal';
import { ListToolbar, RoomAreaPicker, SearchPickList, matchesQuery, roomLabels } from '@/components/ProgresKerjaTools';
import type { SubTaskDraft } from '@/lib/taskEngine';

import { isOwnerLike } from '@/lib/roles';
import { getPhaseFloor } from '@/lib/phaseFloor';
import { isDefaultRepeatName, masterRepeatsPerRoom } from '@/lib/roomRepeat';
import React, { useState } from 'react';
import { getSkuDependencySuggestions } from '@/lib/unitSetEngine';
import {
  Plus,
  Trash2,
  Edit3,
  Clock,
  Layers,
  GitBranch,
  ListChecks,
  CheckSquare,
  Square,
  ShieldAlert,
  Maximize2,
  X,
  Copy,
  ChevronDown,
  MapPin,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import {
  computeProgressDeduplicatedRequirements,
  deleteTaskMaster,
  deleteWorkProgressMaster,
  saveTaskMaster,
  durationToDays,
  formatTaskDuration,
  saveWorkProgressMaster,
  saveProgressTaskOrder,
  getSelectableUnits,
} from '@/lib/inventoryEngine';
import type { AreaBasis, DurationUnit, ItemType, TaskMaster, WorkProgressMaster } from '@/types/database';
import { AREA_BASIS_OPTIONS, areaBasisLabel } from '@/lib/roomEngine';
import { NumberInput } from '@/components/ui/number-input';
import { SearchInput } from '@/components/ui/search-input';
import { BulkImportPanel } from '@/components/BulkImportPanel';
import { QuickCreateItemModal } from '@/components/Notulen10Shared';
import { ImportBadge, ImportFilterChips } from '@/components/ImportBadge';
import { isImported, listImportBatches, matchesImportFilter, type ImportFilter } from '@/lib/importInfo';
import { ManualTaskMergeBox } from '@/components/Notulen11Shared';
import { bulkCreateProgressMasters, bulkCreateTaskMasters } from '@/lib/notulen9Engine';

interface ReqDraft {
  item_type: ItemType;
  asset_id: string | null;
  material_id: string | null;
  item_name: string;
  item_size: string;
  // Update 4 Des 2026: jumlah tidak diisi lagi (tetap 1 untuk kompatibilitas data)
  qty_required: number;
  unit: string;
  // Update 4 Des 2026: induk task (khusus kebutuhan langsung Progres Kerja)
  parent_task_master_id?: string | null;
}

/** Update 4 Des 2026: cari di daftar kebutuhan yang sudah dipilih (nama / ukuran). */
function filterReqs<T extends { item_name: string; item_size: string }>(list: T[], q: string): Array<{ r: T; idx: number }> {
  return list.map((r, idx) => ({ r, idx })).filter(({ r }) => matchesQuery(q, r.item_name, r.item_size));
}

/** Aset yang sama tidak ditambahkan dua kali ke Kebutuhan Barang (misal dari saran Alat Pendamping). */
type ProgressSort = 'ORDER' | 'NAME_ASC' | 'NAME_DESC' | 'NEWEST' | 'OLDEST';
const PROGRESS_SORTS: ReadonlyArray<readonly [ProgressSort, string]> = [
  ['ORDER', 'Urutan Fase'],
  ['NAME_ASC', 'Nama A-Z'],
  ['NAME_DESC', 'Nama Z-A'],
  ['NEWEST', 'Terbaru'],
  ['OLDEST', 'Terlama'],
];
type TaskSort = 'NAME_ASC' | 'NAME_DESC' | 'NEWEST' | 'OLDEST' | 'DUR_ASC' | 'DUR_DESC';
const TASK_SORTS: ReadonlyArray<readonly [TaskSort, string]> = [
  ['NAME_ASC', 'Nama A-Z'],
  ['NAME_DESC', 'Nama Z-A'],
  ['NEWEST', 'Terbaru'],
  ['OLDEST', 'Terlama'],
  ['DUR_ASC', 'Durasi terpendek'],
  ['DUR_DESC', 'Durasi terlama'],
];

function isDepDuplicate(
  list: Array<{ item_type: string; asset_id: string | null; material_id?: string | null }>,
  item: { item_type: string; asset_id: string | null; material_id?: string | null }
) {
  if (item.item_type === 'ASET') return list.some((r) => r.item_type === 'ASET' && r.asset_id === item.asset_id);
  // Update 4 Des 2026: material yang sama juga tidak dobel (jumlah sudah tidak diisi)
  return Boolean(item.material_id) && list.some((r) => r.item_type === 'MATERIAL' && r.material_id === item.material_id);
}

/** Update 4 Des 2026: label kecil Aset / Material di daftar kebutuhan. */
function ReqKindTag({ type }: { type: ItemType }) {
  return (
    <span
      className={`inline-block rounded px-1.5 py-0.5 align-middle text-[0.5625rem] font-bold uppercase ${
        type === 'ASET' ? 'bg-amber-50 text-amber-800' : 'bg-sky-50 text-sky-800'
      }`}
    >
      {type === 'ASET' ? 'Aset' : 'Material'}
    </span>
  );
}

/** Nama barang di daftar Kebutuhan; di mode Pilih menjadi kotak centang. */
function ReqRowLabel({
  r,
  selecting,
  checked,
  onToggle,
}: {
  r: { item_type: ItemType; item_name: string; item_size: string };
  selecting: boolean;
  checked: boolean;
  onToggle: () => void;
}) {
  const label = (
    <>
      <ReqKindTag type={r.item_type} /> <strong>{r.item_name}</strong> ({r.item_size})
    </>
  );
  if (!selecting) return <span className="min-w-0">{label}</span>;
  return (
    <button type="button" onClick={onToggle} aria-pressed={checked} className="flex min-h-[34px] min-w-0 items-center gap-1.5 text-left">
      {checked ? <CheckSquare className="h-4 w-4 shrink-0 text-red-600" /> : <Square className="h-4 w-4 shrink-0 text-slate-400" />}
      <span className="min-w-0">{label}</span>
    </button>
  );
}

/** Update 4 Des 2026 19:26: tombol Salin dari… + mode Pilih (hapus banyak) di daftar Kebutuhan. */
function ReqListTools({
  count,
  selecting,
  selectedCount,
  onCopy,
  onToggleSelect,
  onSelectAll,
  onDeleteSelected,
}: {
  count: number;
  selecting: boolean;
  selectedCount: number;
  onCopy: () => void;
  onToggleSelect: () => void;
  onSelectAll: () => void;
  onDeleteSelected: () => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {!selecting && (
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
        >
          <Copy className="h-3.5 w-3.5" /> Salin dari…
        </button>
      )}
      {count > 0 && (
        <button
          type="button"
          onClick={onToggleSelect}
          className={`inline-flex min-h-[38px] items-center gap-1 rounded-control border px-3 text-xs font-bold ${
            selecting ? 'border-slate-300 bg-white text-slate-700' : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          <CheckSquare className="h-3.5 w-3.5" /> {selecting ? 'Batal Pilih' : 'Pilih'}
        </button>
      )}
      {selecting && (
        <>
          <button type="button" onClick={onSelectAll} className="min-h-[38px] px-2 text-xs font-bold text-slate-600 underline">
            Pilih semua
          </button>
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={onDeleteSelected}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-control bg-red-600 px-3 text-xs font-bold text-white disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> Hapus {selectedCount} terpilih
          </button>
        </>
      )}
    </div>
  );
}

/** Update 4 Des 2026: search bar untuk Kebutuhan Alat/Material yang sudah dipilih. */
function SelectedReqSearch({ value, onChange, count }: { value: string; onChange: (v: string) => void; count: number }) {
  return (
    <SearchInput
      value={value}
      onValueChange={onChange}
      placeholder={`Cari di ${count} barang terpilih...`}
      aria-label="Cari kebutuhan yang sudah dipilih"
      wrapperClassName="mt-2"
      className="min-h-[40px] w-full rounded-control border border-slate-300 bg-white px-3 text-sm"
    />
  );
}

export default function ProgresKerjaPage() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [activeTab, setActiveTab] = useState<'progress' | 'tasks' | 'subtasks'>('progress');
  // Notulen 11: filter Master Task (Semua / Input Manual dari Opname) & tombol Lihat Semua Task di form Progres
  const [taskFilter, setTaskFilter] = useState<'ALL' | 'MANUAL' | 'IMPORT' | 'TYPED'>('ALL');
  const [progressImportFilter, setProgressImportFilter] = useState<ImportFilter>('ALL');
  // Update 4 Des 2026: card Progres Kerja yang daftar Kebutuhan Barangnya dibuka semua
  const [expandedReqCards, setExpandedReqCards] = useState<Set<string>>(new Set());
  // Update 5 Des 2026: satu barang kebutuhan terbuka (lihat task yang butuh) di seluruh halaman; klik lain = tutup yang lama
  const [openReqKey, setOpenReqKey] = useState<string | null>(null);
  const [showAllTasks, setShowAllTasks] = useState(false);
  // Update 3 Des 2026 21:00: search + sort tiap tab, search di Pilih Task
  const [progressQuery, setProgressQuery] = useState('');
  const [progressSort, setProgressSort] = useState<ProgressSort>('ORDER');
  const [taskQuery, setTaskQuery] = useState('');
  const [taskSort, setTaskSort] = useState<TaskSort>('NAME_ASC');
  const [pickTaskQuery, setPickTaskQuery] = useState('');

  const [taskModal, setTaskModal] = useState<{
    task_master_id?: string;
    task_name: string;
    task_detail: string;
    estimated_duration_days: number;
    scale_by_land_area: boolean;
    duration_unit: DurationUnit;
    duration_value: number;
    area_basis: AreaBasis | null;
    // Update 5 Des 2026: Ulangi per Ruangan (null = otomatis dari nama task)
    repeat_per_room: boolean | null;
    requirements: ReqDraft[];
    // Update 3 Des 2026: Master Sub-Task & dependensi
    subtasks: SubTaskDraft[];
    room_master_ids: string[];
  } | null>(null);

  const [progressModal, setProgressModal] = useState<{
    progress_master_id?: string;
    sequence_order: number;
    progress_name: string;
    description: string;
    task_master_ids: string[];
    // Update 4 Des 2026: task yang dikerjakan bareng task sebelumnya (nomor langkah sama)
    parallel_task_ids: string[];
    // Update 5 Des 2026: Lantai fase (Master Lantai), '' = tanpa lantai
    floor_master_id: string;
    direct_requirements: ReqDraft[];
  } | null>(null);
  // Update 4 Des 2026: search bar daftar kebutuhan yang sudah dipilih
  const [selReqQuery, setSelReqQuery] = useState('');
  // Update 4 Des 2026 19:26: pop-up Salin Kebutuhan + mode Pilih untuk hapus banyak (indeks daftar)
  const [copyOpen, setCopyOpen] = useState(false);
  const [bulkSel, setBulkSel] = useState<Set<number> | null>(null);
  const toggleBulk = (idx: number) =>
    setBulkSel((prev) => {
      if (!prev) return prev;
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  // Update 4 Des 2026: buat barang baru dari pencarian gabungan → pilih Aset / Material dulu
  const [reqCreateName, setReqCreateName] = useState<string | null>(null);

  const [phaseFocus, setPhaseFocus] = useState(false);
  const [reqKind, setReqKind] = useState<ItemType>('ASET');
  const [reqTargetId, setReqTargetId] = useState('');
  // Update 2 Des 2026 12:51: dependensi aset saat ditambahkan ke Kebutuhan Barang (switch + saran)
  const [reqDepOn, setReqDepOn] = useState(false);
  const [reqDepIds, setReqDepIds] = useState<string[]>([]);
  // Update 4 Des 2026: buat Aset/Material baru langsung dari Kebutuhan Alat/Material (aturan sama dengan Masuk Suplier)
  const [reqQuickCreate, setReqQuickCreate] = useState<{ kind: ItemType; name: string } | null>(null);

  if (!snapshot || !activeUser) return null;

  const isOwner = isOwnerLike(activeUser.role);

  const buildReqFromPicker = (): ReqDraft | null => {
    if (reqKind === 'ASET') {
      const a = snapshot.assets.find((x) => x.asset_id === reqTargetId);
      if (!a) return null;
      return {
        item_type: 'ASET',
        asset_id: a.asset_id,
        material_id: null,
        item_name: a.asset_name,
        item_size: a.size,
        qty_required: 1,
        unit: a.is_set ? 'Set' : 'Unit',
      };
    }
    const m = snapshot.materials.find((x) => x.material_id === reqTargetId);
    if (!m) return null;
    return {
      item_type: 'MATERIAL',
      asset_id: null,
      material_id: m.material_id,
      item_name: m.material_name,
      item_size: m.size,
      qty_required: 1,
      unit: getSelectableUnits(m)[0] || m.purchase_unit,
    };
  };

  const openTaskEditor = (existing?: TaskMaster) => {
    if (existing) {
      const reqs = snapshot.task_master_requirements
        .filter((r) => r.task_master_id === existing.task_master_id)
        .map((r) => ({
          item_type: r.item_type,
          asset_id: r.asset_id,
          material_id: r.material_id,
          item_name: r.item_name,
          item_size: r.item_size,
          qty_required: r.qty_required,
          unit: r.unit,
        }));
      setTaskModal({
        task_master_id: existing.task_master_id,
        task_name: existing.task_name,
        task_detail: existing.task_detail || '',
        estimated_duration_days: existing.estimated_duration_days,
        scale_by_land_area: Boolean(existing.scale_by_land_area),
        duration_unit: existing.duration_unit || 'HARI',
        duration_value: existing.duration_value || existing.estimated_duration_days,
        area_basis: existing.area_basis || null,
        repeat_per_room: typeof existing.repeat_per_room === 'boolean' ? existing.repeat_per_room : null,
        requirements: reqs,
        subtasks: (existing.subtasks || []).map((st) => ({
          subtask_id: st.subtask_id,
          name: st.name,
          is_parallel: st.is_parallel,
          subtask_master_id: st.subtask_master_id,
          room_master_ids: st.room_master_ids,
        })),
        room_master_ids: existing.room_master_ids || [],
      });
    } else {
      setTaskModal({
        task_name: '',
        task_detail: '',
        estimated_duration_days: 2,
        scale_by_land_area: false,
        duration_unit: 'HARI',
        duration_value: 2,
        area_basis: null,
        repeat_per_room: null,
        requirements: [],
        subtasks: [],
        room_master_ids: [],
      });
    }
    setReqKind('ASET');
    setReqTargetId('');
    setSelReqQuery('');
    setBulkSel(null);
    setCopyOpen(false);
  };

  const openProgressEditor = (existing?: WorkProgressMaster) => {
    if (existing) {
      const linkedMaps = snapshot.progress_task_mappings
        .filter((m) => m.progress_master_id === existing.progress_master_id)
        .sort((a, b) => a.task_order - b.task_order);
      const linkedTaskIds = linkedMaps.map((m) => m.task_master_id);
      const directReqs = snapshot.progress_master_requirements
        .filter((r) => r.progress_master_id === existing.progress_master_id)
        .map((r) => ({
          item_type: r.item_type,
          asset_id: r.asset_id,
          material_id: r.material_id,
          item_name: r.item_name,
          item_size: r.item_size,
          qty_required: r.qty_required,
          unit: r.unit,
          parent_task_master_id: r.parent_task_master_id || null,
        }));
      setProgressModal({
        progress_master_id: existing.progress_master_id,
        sequence_order: existing.sequence_order,
        progress_name: existing.progress_name,
        description: existing.description || '',
        task_master_ids: linkedTaskIds,
        parallel_task_ids: linkedMaps.filter((m, i) => i > 0 && m.is_parallel).map((m) => m.task_master_id),
        floor_master_id: existing.floor_master_id || '',
        direct_requirements: directReqs,
      });
    } else {
      const nextOrder =
        snapshot.work_progress_masters.length > 0
          ? Math.max(...snapshot.work_progress_masters.map((w) => w.sequence_order)) + 1
          : 1;
      setProgressModal({
        sequence_order: nextOrder,
        progress_name: '',
        description: '',
        task_master_ids: [],
        parallel_task_ids: [],
        floor_master_id: '',
        direct_requirements: [],
      });
    }
    setReqKind('ASET');
    setReqTargetId('');
    setPickTaskQuery('');
    setSelReqQuery('');
    setBulkSel(null);
    setCopyOpen(false);
  };


  /**
   * Update 4 Des 2026: picker Kebutuhan Alat/Material — satu search bar untuk Aset & Material sekaligus
   * (seperti Transfer Barang, tanpa filter jenis) dan tanpa input jumlah/satuan.
   */
  const renderReqPicker = (onAdd: (item: ReqDraft) => void) =>
    !snapshot ? null : (
      <div className="flex w-full flex-col gap-2">
        {(() => {
          const chosen =
            reqKind === 'ASET'
              ? snapshot.assets.find((x) => x.asset_id === reqTargetId)
              : snapshot.materials.find((x) => x.material_id === reqTargetId);
          const chosenLabel = chosen
            ? `${'asset_name' in chosen ? chosen.asset_name : chosen.material_name} (${chosen.size})`
            : '';
          const options = [
            ...snapshot.assets
              .filter((a) => !a.is_archived)
              .map((a) => ({ id: `ASET:${a.asset_id}`, label: `${a.asset_name} (${a.size})`, hint: `Aset · ${a.asset_id}` })),
            ...snapshot.materials
              .filter((m) => !m.is_archived)
              .map((m) => ({ id: `MATERIAL:${m.material_id}`, label: `${m.material_name} (${m.size})`, hint: `Material · ${m.material_id}` })),
          ];
          return (
            <div className="flex flex-col gap-1.5">
              {chosen && (
                <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-control border border-primary bg-primary-soft px-3 text-sm">
                  <span className="min-w-0 truncate font-bold text-slate-900">
                    <span className="mr-1.5 rounded bg-white px-1.5 py-0.5 text-[0.625rem] font-bold text-slate-600">
                      {reqKind === 'ASET' ? 'Aset' : 'Material'}
                    </span>
                    {chosenLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReqTargetId('');
                      setReqDepIds([]);
                    }}
                    aria-label="Ganti barang"
                    className="shrink-0 text-xs font-bold text-slate-600 underline"
                  >
                    Ganti
                  </button>
                </div>
              )}
              {!chosen && (
                <SearchPickList
                  options={options}
                  limit={10}
                  onPick={(o) => {
                    const [kind, ...rest] = o.id.split(':');
                    setReqKind(kind as ItemType);
                    setReqTargetId(rest.join(':'));
                    setReqDepIds([]);
                  }}
                  placeholder="Cari nama aset / material, ID..."
                  emptyText="Aset / material tidak ditemukan."
                  createLabel="aset / material"
                  onCreateNew={isOwner ? (keyword) => setReqCreateName(keyword) : undefined}
                />
              )}
              {reqCreateName !== null && (
                <div className="flex flex-col gap-1.5 rounded-control border border-primary bg-primary-soft p-2.5 text-xs">
                  <span className="font-bold text-slate-800">Buat &lsquo;{reqCreateName}&rsquo; sebagai:</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['ASET', 'MATERIAL'] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          setReqQuickCreate({ kind: k, name: reqCreateName });
                          setReqCreateName(null);
                        }}
                        className="min-h-[40px] rounded-control bg-primary px-2 font-bold text-primary-fg"
                      >
                        {k === 'ASET' ? 'Aset' : 'Material'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setReqCreateName(null)}
                      className="min-h-[40px] rounded-control border border-slate-300 bg-white px-2 font-bold text-slate-700"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
        {reqKind === 'ASET' &&
          reqTargetId &&
          (() => {
            const fromData = getSkuDependencySuggestions(snapshot, reqTargetId);
            const target = snapshot.assets.find((a) => a.asset_id === reqTargetId);
            const words = new Set((target?.asset_name || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
            const similar = snapshot.assets.filter(
              (a) =>
                !a.is_archived &&
                a.asset_id !== reqTargetId &&
                !fromData.some((f) => f.asset_id === a.asset_id) &&
                a.asset_name.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length >= 3 && words.has(w))
            );
            const suggestions = [...fromData, ...similar].filter((a) => !reqDepIds.includes(a.asset_id)).slice(0, 5);
            const others = snapshot.assets.filter((a) => !a.is_archived && a.asset_id !== reqTargetId && !reqDepIds.includes(a.asset_id));
            return (
              <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 text-xs font-bold text-slate-700">
                    Alat Pendamping <span className="font-medium text-slate-500">— ikut tambahkan alat yang dibutuhkan</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={reqDepOn}
                    aria-label="Alat pendamping kebutuhan aset"
                    onClick={() => setReqDepOn((v) => !v)}
                    className={`relative h-7 w-12 shrink-0 rounded-full border-0 p-0 shadow-none transition ${reqDepOn ? 'bg-emerald-500' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${reqDepOn ? 'left-[22px]' : 'left-0.5'}`} />
                  </button>
                </div>
                {reqDepOn && (
                  <>
                    {reqDepIds.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {reqDepIds.map((id) => {
                          const a = snapshot.assets.find((x) => x.asset_id === id);
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setReqDepIds((v) => v.filter((x) => x !== id))}
                              className="inline-flex min-h-[36px] max-w-full items-center gap-1 rounded-full bg-primary-soft px-3 text-xs font-semibold text-slate-900"
                            >
                              <span className="truncate">{a?.asset_name || id}</span> ✕
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <span className="text-[0.6875rem] font-medium text-slate-500">Saran (ketuk untuk memilih):</span>
                    <div className="flex flex-wrap gap-1.5">
                      {suggestions.length === 0 && <span className="text-xs text-slate-500">Belum ada saran untuk aset ini.</span>}
                      {suggestions.map((a) => (
                        <button
                          key={a.asset_id}
                          type="button"
                          onClick={() => setReqDepIds((v) => [...v, a.asset_id])}
                          className="inline-flex min-h-[36px] max-w-full items-center rounded-full border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                        >
                          <span className="truncate">+ {a.asset_name}</span>
                        </button>
                      ))}
                    </div>
                    <SearchPickList
                      options={others.map((a) => ({ id: a.asset_id, label: `${a.asset_name} (${a.size})` }))}
                      onPick={(o) => setReqDepIds((v) => [...v, o.id])}
                      placeholder="Cari aset lain..."
                    />
                  </>
                )}
              </div>
            );
          })()}
        <button
          type="button"
          onClick={() => {
            const item = buildReqFromPicker();
            if (item) onAdd(item);
            if (item && item.item_type === 'ASET' && reqDepOn) {
              for (const id of reqDepIds) {
                const a = snapshot.assets.find((x) => x.asset_id === id);
                if (!a) continue;
                onAdd({
                  item_type: 'ASET',
                  asset_id: a.asset_id,
                  material_id: null,
                  item_name: a.asset_name,
                  item_size: a.size,
                  qty_required: 1,
                  unit: a.is_set ? 'Set' : 'Unit',
                });
              }
              setReqDepIds([]);
            }
            if (item) setReqTargetId('');
          }}
          disabled={!reqTargetId}
          className="min-h-[44px] w-full rounded-control bg-brand px-3 text-sm font-bold text-white disabled:opacity-40"
        >
          + Tambah
        </button>
      </div>
    );

  const taskNameOf = (id: string) => snapshot.task_masters.find((t) => t.task_master_id === id)?.task_name;
  const progressList = snapshot.work_progress_masters
    .filter((pm) => matchesImportFilter(pm.import_info, progressImportFilter))
    .filter((pm) =>
      matchesQuery(
        progressQuery,
        pm.progress_name,
        pm.description,
        ...snapshot.progress_task_mappings.filter((m) => m.progress_master_id === pm.progress_master_id).map((m) => taskNameOf(m.task_master_id))
      )
    )
    .sort((a, b) => {
      switch (progressSort) {
        case 'NAME_ASC':
          return a.progress_name.localeCompare(b.progress_name);
        case 'NAME_DESC':
          return b.progress_name.localeCompare(a.progress_name);
        case 'NEWEST':
          return (b.created_at || '').localeCompare(a.created_at || '');
        case 'OLDEST':
          return (a.created_at || '').localeCompare(b.created_at || '');
        default:
          return a.sequence_order - b.sequence_order;
      }
    });
  const roomNames = (ids?: string[] | null) => roomLabels(snapshot.room_masters || [], ids);
  const taskList = snapshot.task_masters
    .filter((t) =>
      taskFilter === 'ALL'
        ? true
        : taskFilter === 'MANUAL'
        ? t.is_manual_opname_input
        : matchesImportFilter(t.import_info, taskFilter === 'IMPORT' ? 'IMPORT' : 'MANUAL')
    )
    .filter((t) =>
      matchesQuery(taskQuery, t.task_name, t.task_detail, ...(t.subtasks || []).map((st) => st.name), ...roomNames(t.room_master_ids))
    )
    .sort((a, b) => {
      switch (taskSort) {
        case 'NAME_DESC':
          return b.task_name.localeCompare(a.task_name);
        case 'NEWEST':
          return (b.created_at || '').localeCompare(a.created_at || '');
        case 'OLDEST':
          return (a.created_at || '').localeCompare(b.created_at || '');
        case 'DUR_ASC':
          return a.estimated_duration_days - b.estimated_duration_days || a.task_name.localeCompare(b.task_name);
        case 'DUR_DESC':
          return b.estimated_duration_days - a.estimated_duration_days || a.task_name.localeCompare(b.task_name);
        default:
          return a.task_name.localeCompare(b.task_name);
      }
    });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Master Progres Kerja & Master Task
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Mendukung skala luas tanah (acuan 100 m²), pemilihan task satuan/batch, akumulasi durasi, & deduplikasi alat.
          </p>
        </div>

        {isOwner && (
          /* Notulen 8: 2 tombol berdampingan memenuhi lebar layar di HP */
          <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto">
            <button
              type="button"
              onClick={() => {
                setActiveTab('progress');
                openProgressEditor();
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control px-3 text-sm font-semibold ${
                activeTab === 'progress'
                  ? 'bg-primary text-primary-fg hover:bg-primary-hover'
                  : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Plus className="h-4 w-4 shrink-0" /> Tambah Progres Kerja
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('tasks');
                openTaskEditor();
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control px-3 text-sm font-semibold ${
                activeTab === 'tasks'
                  ? 'bg-primary text-primary-fg hover:bg-primary-hover'
                  : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Plus className="h-4 w-4 shrink-0" /> Tambah Master Task
            </button>
          </div>
        )}
      </div>

      {!isOwner && (
        <div className="flex items-start gap-2.5 rounded-card border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium text-amber-950">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <span>
            Mode Lihat Saja: CRUD <strong>Master Progres Kerja</strong> dan <strong>Master Task</strong> khusus akun <strong>OWNER</strong>.
          </span>
        </div>
      )}

      {/* Update 3 Des 2026 18:30: tab ke-3 Master Sub-task (geser horizontal di HP) */}
      <div className="-mx-3 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <div className="flex w-max gap-2">
          {(
            [
              ['progress', <Layers key="i" className="h-4 w-4" />, `Master Progres Kerja (${snapshot.work_progress_masters.length})`],
              ['tasks', <ListChecks key="i" className="h-4 w-4" />, `Master Task (${snapshot.task_masters.length})`],
              [
                'subtasks',
                <GitBranch key="i" className="h-4 w-4" />,
                `Master Sub-task (${(snapshot.subtask_masters || []).length})`,
              ],
            ] as const
          ).map(([id, icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-control border px-4 text-xs font-bold ${
                activeTab === id ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {icon} {label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'subtasks' && <MasterSubTaskPanel />}

      {activeTab === 'progress' && (
        <div className="flex flex-col gap-4">
          {/* Notulen 9: impor banyak fase Master Progres Kerja dari Excel / Google Sheet */}
          {isOwner && (
            <BulkImportPanel
              title="Impor Master Progres Kerja (Excel / Google Sheet)"
              description="Buat banyak fase sekaligus. Kolom Task diisi nama Master Task yang sudah ada, dipisah koma."
              columns={[
                { key: 'order', label: 'Urutan', aliases: ['urutan', 'no', 'sequence', 'order'] },
                { key: 'name', label: 'Nama Progres', aliases: ['nama progres', 'progres', 'fase', 'tahap', 'nama'], required: true },
                { key: 'description', label: 'Deskripsi', aliases: ['deskripsi', 'keterangan', 'catatan'] },
                { key: 'tasks', label: 'Task', aliases: ['task', 'tugas', 'pekerjaan'] },
              ]}
              history={listImportBatches(snapshot.work_progress_masters.map((w) => w.import_info))}
              onImport={async (rows, meta) => {
                const res = await bulkCreateProgressMasters(
                  snapshot,
                  rows.map((r) => ({
                    order: Number(r.order) || null,
                    name: r.name,
                    description: r.description,
                    taskNames: (r.tasks || '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean),
                  })),
                  meta
                );
                notify(`${res.created} Master Progres Kerja diimpor${res.skipped ? `, ${res.skipped} nama sudah ada dilewati` : ''}.`, 'success', {
                  title: 'Impor berhasil',
                  lines: res.unknownTasks.length ? [`Task belum terdaftar (dilewati): ${res.unknownTasks.join(', ')}`] : undefined,
                });
                await reload();
              }}
            />
          )}
          <ListToolbar
            query={progressQuery}
            onQuery={setProgressQuery}
            sort={progressSort}
            onSort={setProgressSort}
            sortOptions={PROGRESS_SORTS}
            placeholder="Cari progres kerja atau task..."
          />
          <ImportFilterChips
            value={progressImportFilter}
            onChange={setProgressImportFilter}
            importedCount={snapshot.work_progress_masters.filter((w) => isImported(w.import_info)).length}
          />
          {progressList.length === 0 && snapshot.work_progress_masters.length > 0 && (
            <div className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
              Tidak ada progres kerja yang cocok.
            </div>
          )}
          {progressList
            .map((pm) => {
            const linkedMappings = snapshot.progress_task_mappings
              .filter((m) => m.progress_master_id === pm.progress_master_id)
              .sort((a, b) => a.task_order - b.task_order);
            const linkedTasks = linkedMappings
              .map((m) => snapshot.task_masters.find((t) => t.task_master_id === m.task_master_id))
              .filter((t): t is TaskMaster => Boolean(t));
            const dedupReqs = computeProgressDeduplicatedRequirements(snapshot, pm.progress_master_id);
            // Update 4 Des 2026: tampilkan kebutuhan sebanyak jumlah task di card (min. 1), sisanya lewat "Lihat Semua"
            const reqLimit = Math.max(1, linkedTasks.length);
            const reqExpanded = expandedReqCards.has(pm.progress_master_id);
            const shownReqs = reqExpanded ? dedupReqs : dedupReqs.slice(0, reqLimit);

            return (
              <article
                key={pm.progress_master_id}
                className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
              >
                {/* Notulen 8: Edit & Delete tetap di kanan; judul & deskripsi turun ke bawah bila sempit */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-brand px-2.5 py-0.5 text-xs font-bold text-white">
                        Fase #{pm.sequence_order}
                      </span>
                      {(() => {
                        const fl = getPhaseFloor(snapshot, pm.progress_master_id);
                        return fl ? (
                          <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-800">{fl.floorName}</span>
                        ) : null;
                      })()}
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                        <Clock className="h-3.5 w-3.5" /> Durasi Otomatis: {pm.duration_days} Hari
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-lg font-bold text-slate-900">
                      {pm.progress_name} <ImportBadge info={pm.import_info} className="ml-1" />
                    </h2>
                    {pm.description && <p className="break-words text-sm text-slate-500">{pm.description}</p>}
                  </div>

                  {isOwner && (
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          openProgressEditor(pm);
                          setCopyOpen(true);
                        }}
                        title="Salin Kebutuhan dari Progres Kerja / Task lain"
                        aria-label="Salin Kebutuhan"
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
                      >
                        <Copy className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Salin Kebutuhan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openProgressEditor(pm)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteWorkProgressMaster(snapshot, pm.progress_master_id);
                          notify('Master Progres Kerja dihapus.', 'success');
                          await reload();
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-control bg-red-100 px-3 text-xs font-bold text-red-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 text-xs font-bold uppercase text-slate-500">
                      Daftar Task ({linkedTasks.length})
                    </div>
                    {/* Update 4 Des 2026: urutan langkah (geser seperti antrean lagu) + buka task untuk lihat sub-task & kebutuhan */}
                    <TaskOrderList
                      items={linkedTasks.map((t) => ({
                        id: t.task_master_id,
                        name: t.task_name,
                        meta: (
                          <>
                            {t.scale_by_land_area && (
                              <span className="mr-1 rounded bg-blue-50 px-1.5 py-0.5 text-[0.625rem] text-blue-700">Skala Luas</span>
                            )}
                            {formatTaskDuration(t)}
                          </>
                        ),
                      }))}
                      parallelIds={linkedMappings.filter((m, i) => i > 0 && m.is_parallel).map((m) => m.task_master_id)}
                      editable={isOwner}
                      onChange={async (ids, par) => {
                        try {
                          await saveProgressTaskOrder(snapshot, pm.progress_master_id, ids, par);
                          // tanpa pop-up sukses: geser berulang tidak terganggu pop-up
                          await reload();
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Gagal menyimpan urutan', 'error');
                        }
                      }}
                      renderExpanded={(taskId) => {
                        const t = linkedTasks.find((x) => x.task_master_id === taskId);
                        const own = snapshot.task_master_requirements.filter((r) => r.task_master_id === taskId);
                        const fromProgress = snapshot.progress_master_requirements.filter(
                          (r) => r.progress_master_id === pm.progress_master_id && r.parent_task_master_id === taskId
                        );
                        return (
                          <div className="flex flex-col gap-2 text-xs">
                            <div>
                              <div className="font-bold uppercase text-slate-400">Sub-task</div>
                              {(t?.subtasks || []).length === 0 ? (
                                <span className="text-slate-400">- Tidak ada sub-task -</span>
                              ) : (
                                <ol className="list-decimal pl-5 text-slate-700">
                                  {(t?.subtasks || []).map((st, i) => (
                                    <li key={st.subtask_id}>
                                      {st.name}
                                      {st.is_parallel && i > 0 ? (
                                        <span className="ml-1 text-[0.625rem] font-semibold text-blue-700">(paralel)</span>
                                      ) : null}
                                    </li>
                                  ))}
                                </ol>
                              )}
                            </div>
                            <div>
                              <div className="font-bold uppercase text-slate-400">Kebutuhan Alat / Material</div>
                              {own.length + fromProgress.length === 0 ? (
                                <span className="text-slate-400">- Tidak ada -</span>
                              ) : (
                                <ul className="flex flex-col gap-0.5">
                                  {own.map((r) => (
                                    <li key={r.task_req_id} className="text-slate-800">
                                      <ReqKindTag type={r.item_type} /> {r.item_name} <span className="text-slate-500">({r.item_size})</span>
                                    </li>
                                  ))}
                                  {fromProgress.map((r) => (
                                    <li key={r.req_master_id} className="text-slate-800">
                                      <ReqKindTag type={r.item_type} /> {r.item_name} <span className="text-slate-500">({r.item_size})</span>
                                      <span className="ml-1 text-[0.625rem] font-semibold text-emerald-700">dari Progres</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        );
                      }}
                      emptyText="Belum ada task."
                      compact
                    />
                  </div>

                  <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 text-xs font-bold uppercase text-slate-500">
                      Kebutuhan Alat & Material (Terdeduplikasi: {dedupReqs.length})
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {shownReqs.map((r) => {
                        const openKey = `${pm.progress_master_id}|${r.key}`;
                        const isOpen = openReqKey === openKey;
                        return (
                          <div key={r.key} className="rounded-lg border border-slate-200 bg-white text-[0.78125rem]">
                            <button
                              type="button"
                              onClick={() => setOpenReqKey(isOpen ? null : openKey)}
                              aria-expanded={isOpen}
                              className="flex w-full items-center justify-between gap-2 border-0 bg-transparent px-3 py-2 text-left shadow-none hover:bg-slate-50"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="text-slate-900">{r.item_name}</span>{' '}
                                <span className="text-slate-500">({r.item_size})</span>
                              </span>
                              <ReqKindTag type={r.item_type} />
                              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                            </button>
                            {isOpen && (
                              <div className="border-t border-slate-100 px-3 py-2">
                                <div className="mb-1 text-[0.625rem] font-semibold uppercase text-slate-400">Dibutuhkan oleh</div>
                                <ul className="flex flex-col gap-0.5">
                                  {r.sources.map((src) => (
                                    <li key={src} className="text-slate-700">
                                      • {src.startsWith('Task: ') ? src.slice(6) : src}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {dedupReqs.length > reqLimit && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReqCards((prev) => {
                              const next = new Set(prev);
                              if (next.has(pm.progress_master_id)) next.delete(pm.progress_master_id);
                              else next.add(pm.progress_master_id);
                              return next;
                            })
                          }
                          aria-expanded={reqExpanded}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-primary-ink hover:bg-primary-soft"
                        >
                          {reqExpanded
                            ? 'Tampilkan Lebih Sedikit'
                            : `Lihat Semua Barang Kebutuhan (+${dedupReqs.length - reqLimit} lagi)`}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {activeTab === 'tasks' && isOwner && (
        <div>
          {/* Notulen 9: impor banyak Master Task dari Excel / Google Sheet */}
          <BulkImportPanel
            title="Impor Master Task (Excel / Google Sheet)"
            description="Buat banyak Master Task sekaligus. Satuan Durasi: Hari / Minggu / Bulan. Skala Luas: Ya / Tidak."
            columns={[
              { key: 'name', label: 'Nama Task', aliases: ['nama task', 'task', 'tugas', 'pekerjaan', 'nama'], required: true },
              { key: 'duration', label: 'Durasi', aliases: ['durasi', 'lama', 'duration'] },
              { key: 'unit', label: 'Satuan Durasi', aliases: ['satuan', 'unit'] },
              { key: 'detail', label: 'Detail', aliases: ['detail', 'standar', 'keterangan', 'deskripsi'] },
              { key: 'land', label: 'Skala Luas', aliases: ['skala luas', 'luas'] },
            ]}
            history={listImportBatches(snapshot.task_masters.map((t) => t.import_info))}
            onImport={async (rows, meta) => {
              const res = await bulkCreateTaskMasters(
                snapshot,
                rows.map((r) => {
                  const u = (r.unit || '').toLowerCase();
                  return {
                    name: r.name,
                    duration: Number(String(r.duration).replace(',', '.')) || 1,
                    unit: (/bulan/.test(u) ? 'BULAN' : /minggu/.test(u) ? 'MINGGU' : 'HARI') as DurationUnit,
                    detail: r.detail,
                    scaleByLand: /^(ya|y|yes|true|1)$/i.test((r.land || '').trim()),
                  };
                }),
                meta
              );
              notify(`${res.created} Master Task diimpor${res.skipped ? `, ${res.skipped} nama sudah ada dilewati` : ''}.`, 'success');
              await reload();
            }}
          />
        </div>
      )}
      {activeTab === 'tasks' && (
        <ListToolbar
          query={taskQuery}
          onQuery={setTaskQuery}
          sort={taskSort}
          onSort={setTaskSort}
          sortOptions={TASK_SORTS}
          placeholder="Cari task, sub-task, ruangan..."
        />
      )}
      {activeTab === 'tasks' && (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['ALL', `Semua (${snapshot.task_masters.length})`],
              ['IMPORT', `Hasil Impor (${snapshot.task_masters.filter((t) => isImported(t.import_info)).length})`],
              ['TYPED', `Ketik Manual (${snapshot.task_masters.filter((t) => !isImported(t.import_info)).length})`],
              ['MANUAL', `Input Manual Opname (${snapshot.task_masters.filter((t) => t.is_manual_opname_input).length})`],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTaskFilter(k)}
              className={`min-h-[40px] rounded-control border px-3 text-xs font-bold ${
                taskFilter === k ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {l}
            </button>
          ))}
          {taskFilter === 'MANUAL' && (
            <span className="text-[0.6875rem] text-slate-500">Task yang diketik manual saat Opname — referensi progres kerja ke depan.</span>
          )}
        </div>
      )}
      {activeTab === 'tasks' && (
        <div className="grid gap-4 md:grid-cols-2">
          {taskFilter === 'MANUAL' && !snapshot.task_masters.some((t) => t.is_manual_opname_input) && (
            <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Belum ada task Input Manual dari Opname.</div>
          )}
          {taskList.length === 0 && (taskFilter !== 'MANUAL' || snapshot.task_masters.some((t) => t.is_manual_opname_input)) && (
            <div className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 md:col-span-2">
              Tidak ada task yang cocok.
            </div>
          )}
          {taskList.map((t) => {
            const reqs = snapshot.task_master_requirements.filter(
              (r) => r.task_master_id === t.task_master_id
            );
            return (
              <article
                key={t.task_master_id}
                className="flex flex-col justify-between gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                          <Clock className="h-3.5 w-3.5" /> {formatTaskDuration(t)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            t.scale_by_land_area
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          <Maximize2 className="h-3 w-3" /> Skala Luas Tanah: {t.scale_by_land_area ? 'Ya' : 'Tidak'}
                        </span>
                        {masterRepeatsPerRoom(t) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700">
                            <MapPin className="h-3 w-3" /> Ulangi per Ruangan
                          </span>
                        )}
                        {t.area_basis && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            Luas: {areaBasisLabel(t.area_basis)}
                          </span>
                        )}
                      </div>
                      <h2 className="mt-1.5 text-base font-bold text-slate-900">
                        {t.task_name} <ImportBadge info={t.import_info} className="ml-1" />
                      </h2>
                      {t.task_detail && <p className="mt-1 break-words text-sm text-slate-600">{t.task_detail}</p>}
                      {(t.subtasks || []).length > 0 && (
                        <ol className="mt-1.5 list-decimal pl-5 text-xs text-slate-700">
                          {(t.subtasks || []).map((st, i) => (
                            <li key={st.subtask_id}>
                              {st.name}
                              {roomNames(st.room_master_ids).length > 0 && (
                                <span className="ml-1 text-[0.625rem] text-slate-500">· {roomNames(st.room_master_ids).join(', ')}</span>
                              )}
                              {st.is_parallel && i > 0 ? <span className="ml-1 text-[0.625rem] font-semibold text-blue-700">(paralel)</span> : null}
                            </li>
                          ))}
                        </ol>
                      )}
                      {roomNames(t.room_master_ids).length > 0 && (
                        <p className="mt-1 text-xs font-semibold text-slate-600">Ruang/Area: {roomNames(t.room_master_ids).join(', ')}</p>
                      )}
                      {t.is_manual_opname_input && (
                        <div className="mt-2">
                          <ManualTaskMergeBox task={t} canMerge={isOwner} />
                        </div>
                      )}
                    </div>
                    {isOwner && (
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            openTaskEditor(t);
                            setCopyOpen(true);
                          }}
                          title="Salin Kebutuhan dari Progres Kerja / Task lain"
                          aria-label="Salin Kebutuhan"
                          className="rounded-lg border p-2 text-slate-700 hover:bg-slate-50"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openTaskEditor(t)}
                          className="rounded-lg border p-2 text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteTaskMaster(snapshot, t.task_master_id);
                            notify('Master Task dihapus.', 'success');
                            await reload();
                          }}
                          className="rounded-lg bg-red-50 p-2 text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="mt-3 flex flex-col gap-1">
                    <span className="text-[0.6875rem] font-bold uppercase text-slate-400">Kebutuhan Alat / Material:</span>
                    {reqs.length === 0 ? (
                      <span className="text-xs text-slate-400">- Tidak ada -</span>
                    ) : (
                      reqs.map((r) => (
                        <div key={r.task_req_id} className="text-sm font-semibold text-slate-800">
                          • {r.item_name} ({r.item_size})
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {copyOpen && (taskModal || progressModal) && (
        <CopyRequirementsModal
          exclude={
            taskModal?.task_master_id
              ? { kind: 'TASK', id: taskModal.task_master_id }
              : progressModal?.progress_master_id
              ? { kind: 'PROGRESS', id: progressModal.progress_master_id }
              : null
          }
          existing={taskModal ? taskModal.requirements : progressModal?.direct_requirements || []}
          onClose={() => setCopyOpen(false)}
          onCopy={(items, from) => {
            if (taskModal) {
              setTaskModal((prev) =>
                prev
                  ? {
                      ...prev,
                      requirements: [
                        ...prev.requirements,
                        ...items
                          .filter((it) => !isDepDuplicate(prev.requirements, it))
                          .map(({ parent_task_master_id: _p, ...it }) => it),
                      ],
                    }
                  : prev
              );
            } else {
              setProgressModal((prev) =>
                prev
                  ? {
                      ...prev,
                      direct_requirements: [
                        ...prev.direct_requirements,
                        ...items
                          .filter((it) => !isDepDuplicate(prev.direct_requirements, it))
                          .map((it) => ({
                            ...it,
                            // induk task ikut bila task itu juga ada di progres ini, selain itu Umum
                            parent_task_master_id:
                              it.parent_task_master_id && prev.task_master_ids.includes(it.parent_task_master_id)
                                ? it.parent_task_master_id
                                : null,
                          })),
                      ],
                    }
                  : prev
              );
            }
            notify(`${items.length} barang disalin dari ${from}. Periksa lalu Simpan.`, 'success');
          }}
        />
      )}

      {reqQuickCreate && (
        <QuickCreateItemModal
          kind={reqQuickCreate.kind}
          initialName={reqQuickCreate.name}
          purpose="REQUIREMENT"
          originLabel={
            taskModal
              ? `Master Task: ${taskModal.task_name.trim() || '(task baru)'}`
              : progressModal
              ? `Master Progres Kerja: ${progressModal.progress_name.trim() || '(progres baru)'}`
              : 'Master Progres Kerja'
          }
          onClose={() => setReqQuickCreate(null)}
          onCreated={(line) => {
            setReqKind(line.kind);
            setReqTargetId(line.id);
            setReqDepIds([]);
          }}
        />
      )}

      {/* MODAL: CRUD MASTER TASK (dengan Skala Luas Tanah Ya / Tidak) */}
      {taskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setTaskModal(null)}>
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-card bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                {taskModal.task_master_id ? 'Edit Master Task' : 'Tambah Master Task'}
              </h2>
              <button type="button" onClick={() => setTaskModal(null)} className="rounded-lg border p-2">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveTaskMaster(snapshot, taskModal);
                setTaskModal(null);
                notify('Master Task & durasi Progres Kerja diperbarui.', 'success');
                await reload();
              }}
              className="flex flex-col gap-3 overflow-y-auto p-5 text-xs"
            >
              {/* Notulen 9: Nama Task w-full; Durasi Standar + Hari/Minggu/Bulan grid-cols-2 selebar layar */}
              <div className="flex w-full flex-col gap-3">
                <label className="flex w-full flex-col gap-1 font-bold text-slate-700">
                  Nama Task *
                  <input
                    type="text"
                    required
                    value={taskModal.task_name}
                    onChange={(e) => setTaskModal({ ...taskModal, task_name: e.target.value })}
                    className="min-h-[44px] w-full rounded-control border border-slate-300 px-3 text-sm"
                  />
                </label>
                <div className="flex w-full flex-col gap-1 font-bold text-slate-700">
                  <span>Durasi Standar *</span>
                  {/* Notulen 8: satuan Hari / Minggu / Bulan (disimpan juga dalam hari untuk jadwal) */}
                  <div className="grid w-full grid-cols-2 gap-2">
                    <NumberInput
                      aria-label="Durasi standar"
                      min={1}
                      required
                      value={taskModal.duration_value}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setTaskModal({
                          ...taskModal,
                          duration_value: v,
                          estimated_duration_days: durationToDays(v, taskModal.duration_unit),
                        });
                      }}
                      className="h-11 min-h-[44px] rounded-control border border-slate-300 px-3"
                    />
                    <select
                      aria-label="Satuan durasi"
                      value={taskModal.duration_unit}
                      onChange={(e) => {
                        const unit = e.target.value as DurationUnit;
                        setTaskModal({
                          ...taskModal,
                          duration_unit: unit,
                          estimated_duration_days: durationToDays(taskModal.duration_value, unit),
                        });
                      }}
                      className="rounded-control border border-slate-300"
                    >
                      <option value="HARI">Hari</option>
                      <option value="MINGGU">Minggu</option>
                      <option value="BULAN">Bulan</option>
                    </select>
                  </div>
                  {taskModal.duration_unit !== 'HARI' && (
                    <span className="text-[0.6875rem] font-medium text-slate-500">
                      = {taskModal.estimated_duration_days} hari (1 Minggu = 7 hari, 1 Bulan = 30 hari)
                    </span>
                  )}
                </div>
              </div>

              {/* Skala Luas Tanah Option */}
              <div className="rounded-control border border-blue-200 bg-blue-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-blue-950">Skala Luas Tanah</span>
                    <p className="text-[0.6875rem] text-blue-800">
                      Jika Ya, durasi dihitung proporsional acuan 100 m²: Math.ceil(durasi × (luas_tanah / 100))
                    </p>
                  </div>
                  <select
                    aria-label="Skala Luas Tanah"
                    value={taskModal.scale_by_land_area ? 'YA' : 'TIDAK'}
                    onChange={(e) =>
                      setTaskModal({ ...taskModal, scale_by_land_area: e.target.value === 'YA' })
                    }
                    className="min-h-[38px] rounded-lg border border-blue-300 bg-white px-3 font-bold text-slate-900"
                  >
                    <option value="TIDAK">Tidak</option>
                    <option value="YA">Ya</option>
                  </select>
                </div>
              </div>

              {/* Update 5 Des 2026: Ulangi per Ruangan (repetisi pengawasan di setiap ruangan proyek) */}
              {(() => {
                const on = taskModal.repeat_per_room ?? isDefaultRepeatName(taskModal.task_name);
                return (
                  <label className="flex items-start justify-between gap-3 rounded-control border border-slate-200 bg-slate-50 p-3">
                    <span>
                      <span className="flex items-center gap-1 font-bold text-slate-900">
                        <MapPin className="h-3.5 w-3.5" /> Ulangi per Ruangan
                      </span>
                      <span className="block text-[0.6875rem] font-normal text-slate-500">
                        Di proyek, task ini dicentang per ruangan (ruangan yang dipilih di Ruang/Area, atau semua ruangan proyek bila
                        kosong). Task selesai bila semua ruangan sudah dicentang.
                        {taskModal.repeat_per_room === null && on ? ' Menyala otomatis dari nama task.' : ''}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={on}
                      onChange={(e) => setTaskModal({ ...taskModal, repeat_per_room: e.target.checked })}
                      className="mt-1 h-5 w-5 shrink-0 accent-primary"
                    />
                  </label>
                );
              })()}

              {/* PR Master Ruangan: Dasar Hitung Luas untuk opname material */}
              <div className="flex flex-col gap-1 rounded-control border border-slate-200 bg-slate-50 p-3">
                <span className="font-bold text-slate-900">Dasar Hitung Luas (opname material)</span>
                <div className="flex flex-wrap gap-1">
                  {AREA_BASIS_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      title={o.hint}
                      onClick={() => setTaskModal({ ...taskModal, area_basis: taskModal.area_basis === o.value ? null : o.value })}
                      className={`min-h-[34px] rounded-full border px-2.5 text-[0.6875rem] font-bold ${
                        taskModal.area_basis === o.value ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <p className="text-[0.6875rem] text-slate-500">
                  {taskModal.area_basis
                    ? AREA_BASIS_OPTIONS.find((o) => o.value === taskModal.area_basis)?.hint
                    : 'Belum dipilih (opname memakai Manual). Contoh: plester, acian & cat → Dinding; wiremesh & pengecoran → Lantai.'}
                </p>
              </div>

              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Detail Standar Pengerjaan
                <textarea
                  rows={2}
                  value={taskModal.task_detail}
                  onChange={(e) => setTaskModal({ ...taskModal, task_detail: e.target.value })}
                  className="rounded-control border border-slate-300 p-2.5 text-sm"
                />
              </label>

              {/* Update 3 Des 2026: Master Sub-Task (berurutan / paralel) & dependensi antar task */}
              <RoomAreaPicker
                value={taskModal.room_master_ids}
                onChange={(room_master_ids) => setTaskModal((prev) => (prev ? { ...prev, room_master_ids } : prev))}
              />
              <SubTaskEditor
                value={taskModal.subtasks}
                onChange={(subtasks) => setTaskModal((prev) => (prev ? { ...prev, subtasks } : prev))}
              />
              <p className="rounded-control bg-blue-50 p-2.5 text-[0.6875rem] font-medium text-blue-900">
                Urutan pengerjaan task (berurutan / bareng) sekarang diatur di <strong>Master Progres Kerja</strong> › Daftar Task.
              </p>

              <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 font-bold text-slate-700">Tambah Alat / Material Dibutuhkan</div>
                {renderReqPicker((item) =>
                  setTaskModal((prev) =>
                    prev && !isDepDuplicate(prev.requirements, item)
                      ? { ...prev, requirements: [...prev.requirements, item] }
                      : prev
                  )
                )}

                <ReqListTools
                  count={taskModal.requirements.length}
                  selecting={bulkSel !== null}
                  selectedCount={bulkSel?.size || 0}
                  onCopy={() => setCopyOpen(true)}
                  onToggleSelect={() => setBulkSel((v) => (v ? null : new Set()))}
                  onSelectAll={() => setBulkSel(new Set(filterReqs(taskModal.requirements, selReqQuery).map((x) => x.idx)))}
                  onDeleteSelected={() => {
                    const sel = bulkSel || new Set<number>();
                    setTaskModal((prev) => (prev ? { ...prev, requirements: prev.requirements.filter((_, i) => !sel.has(i)) } : prev));
                    notify(`${sel.size} barang dihapus dari daftar (belum tersimpan).`, 'success');
                    setBulkSel(null);
                  }}
                />
                {taskModal.requirements.length > 0 && (
                  <SelectedReqSearch value={selReqQuery} onChange={setSelReqQuery} count={taskModal.requirements.length} />
                )}
                <div className="mt-2 flex flex-col gap-1">
                  {filterReqs(taskModal.requirements, selReqQuery).length === 0 && taskModal.requirements.length > 0 && (
                    <span className="text-[0.6875rem] text-slate-500">Tidak ada barang yang cocok.</span>
                  )}
                  {filterReqs(taskModal.requirements, selReqQuery).map(({ r, idx }) => (
                    <div key={idx} className="flex items-center justify-between gap-2 rounded border bg-white px-2.5 py-1.5">
                      <ReqRowLabel r={r} selecting={bulkSel !== null} checked={Boolean(bulkSel?.has(idx))} onToggle={() => toggleBulk(idx)} />
                      <button
                        type="button"
                        hidden={bulkSel !== null}
                        onClick={() =>
                          setTaskModal({
                            ...taskModal,
                            requirements: taskModal.requirements.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <button type="submit" className="min-h-[46px] rounded-control bg-primary text-sm font-bold text-primary-fg">
                Simpan Master Task
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CRUD MASTER PROGRES KERJA */}
      {progressModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setProgressModal(null)}>
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-card bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                {progressModal.progress_master_id ? 'Edit Master Progres Kerja' : 'Tambah Master Progres Kerja'}
              </h2>
              <button type="button" onClick={() => setProgressModal(null)} className="rounded-lg border p-2">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveWorkProgressMaster(snapshot, progressModal);
                setProgressModal(null);
                notify('Master Progres Kerja tersimpan.', 'success');
                await reload();
              }}
              className="flex flex-col gap-3 overflow-y-auto p-5 text-xs"
            >
              <div className="grid grid-cols-4 gap-3">
                <div className="relative flex flex-col gap-1 font-bold text-slate-700">
                  <label htmlFor="phase-order-input">Urutan Fase *</label>
                  <NumberInput
                    id="phase-order-input"
                    min={1}
                    required
                    autoComplete="off"
                    value={progressModal.sequence_order}
                    onFocus={() => setPhaseFocus(true)}
                    onBlur={() => setTimeout(() => setPhaseFocus(false), 150)}
                    onChange={(e) =>
                      setProgressModal({ ...progressModal, sequence_order: Number(e.target.value) })
                    }
                    className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm"
                  />
                  {/* Notulen 5: autocomplete fase yang sudah ada */}
                  {phaseFocus && snapshot.work_progress_masters.length > 0 && (
                    <div className="absolute left-0 top-full z-20 mt-1 max-h-56 w-72 overflow-y-auto rounded-control border border-slate-200 bg-white p-1 shadow-xl">
                      <div className="px-2 py-1 text-[0.625rem] font-bold uppercase text-slate-400">Fase yang sudah ada</div>
                      {[...snapshot.work_progress_masters]
                        .sort((a, b) => a.sequence_order - b.sequence_order)
                        .map((pm) => (
                          <button
                            key={pm.progress_master_id}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setProgressModal({ ...progressModal, sequence_order: pm.sequence_order });
                              setPhaseFocus(false);
                            }}
                            className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-primary-soft ${
                              pm.sequence_order === progressModal.sequence_order ? 'bg-amber-50' : ''
                            }`}
                          >
                            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand text-[0.6875rem] font-bold text-white">
                              {pm.sequence_order}
                            </span>
                            <span className="truncate font-semibold text-slate-800">{pm.progress_name}</span>
                          </button>
                        ))}
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setProgressModal({
                            ...progressModal,
                            sequence_order: Math.max(...snapshot.work_progress_masters.map((w) => w.sequence_order)) + 1,
                          });
                          setPhaseFocus(false);
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg border-t px-2 py-1.5 text-left text-xs font-bold text-brand hover:bg-primary-soft"
                      >
                        + Fase baru (urutan {Math.max(...snapshot.work_progress_masters.map((w) => w.sequence_order)) + 1})
                      </button>
                    </div>
                  )}
                  {(() => {
                    const clash = snapshot.work_progress_masters.find(
                      (w) =>
                        w.sequence_order === progressModal.sequence_order &&
                        w.progress_master_id !== progressModal.progress_master_id
                    );
                    return clash ? (
                      <span className="text-[0.625rem] font-semibold text-brand">Dipakai: {clash.progress_name}</span>
                    ) : null;
                  })()}
                </div>
                <label className="col-span-3 flex flex-col gap-1 font-bold text-slate-700">
                  Nama Progres Kerja *
                  <input
                    type="text"
                    required
                    value={progressModal.progress_name}
                    onChange={(e) => setProgressModal({ ...progressModal, progress_name: e.target.value })}
                    className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm"
                  />
                </label>
              </div>
              <input
                type="text"
                value={progressModal.description}
                onChange={(e) => setProgressModal({ ...progressModal, description: e.target.value })}
                placeholder="Deskripsi fase..."
                className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm"
              />
              {/* Update 5 Des 2026: Lantai fase, pembeda fase dengan pekerjaan sama (mis. Struktur Kolom Lantai 1 vs Lantai 2) */}
              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Lantai (opsional)
                <select
                  value={progressModal.floor_master_id}
                  onChange={(e) => setProgressModal({ ...progressModal, floor_master_id: e.target.value })}
                  className="h-11 min-h-[44px] rounded-control border border-slate-300 bg-white px-3 text-sm font-medium"
                >
                  <option value="">Tanpa lantai</option>
                  {[...(snapshot.floor_masters || [])]
                    .sort((a, b) => a.sort_order - b.sort_order)
                    .map((f) => (
                      <option key={f.floor_master_id} value={f.floor_master_id}>
                        {f.floor_name}
                      </option>
                    ))}
                </select>
                <span className="text-[0.625rem] font-normal text-slate-500">
                  Tampil sebagai label &quot;Fase {progressModal.sequence_order} · Lantai …&quot;. Daftar lantai dari Settings › Master Data › Master Ruangan &amp; Area › Lantai.
                </span>
              </label>

              <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-bold text-slate-800">Pilih Task (Satuan / Batch)</span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-700">
                    Akumulasi:{' '}
                    {progressModal.task_master_ids.reduce((sum, id) => {
                      const t = snapshot.task_masters.find((x) => x.task_master_id === id);
                      return sum + (t ? t.estimated_duration_days : 0);
                    }, 0)}{' '}
                    Hari
                  </span>
                </div>
                {/* Update 4 Des 2026: task terpilih bernomor langkah, geser untuk mengubah urutan (pengganti dependensi) */}
                <div className="mb-3 flex flex-col gap-1.5 rounded-control border border-slate-200 bg-white p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-bold text-slate-800">Urutan Pengerjaan ({progressModal.task_master_ids.length} task)</span>
                    <span className="text-[0.625rem] text-slate-500">Geser ⋮⋮ / ↑↓ · &ldquo;Bareng&rdquo; = nomor sama</span>
                  </div>
                  <TaskOrderList
                    items={progressModal.task_master_ids
                      .map((id) => snapshot.task_masters.find((t) => t.task_master_id === id))
                      .filter((t): t is TaskMaster => Boolean(t))
                      .map((t) => ({ id: t.task_master_id, name: t.task_name, meta: `${t.estimated_duration_days} hr` }))}
                    parallelIds={progressModal.parallel_task_ids}
                    onChange={(task_master_ids, parallel_task_ids) =>
                      setProgressModal((prev) => (prev ? { ...prev, task_master_ids, parallel_task_ids } : prev))
                    }
                    onRemove={(id) =>
                      setProgressModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              task_master_ids: prev.task_master_ids.filter((x) => x !== id),
                              parallel_task_ids: prev.parallel_task_ids.filter((x) => x !== id),
                              direct_requirements: prev.direct_requirements.map((r) =>
                                r.parent_task_master_id === id ? { ...r, parent_task_master_id: null } : r
                              ),
                            }
                          : prev
                      )
                    }
                    emptyText="Belum ada task dipilih. Pilih task di bawah, urutannya bisa digeser setelah dipilih."
                  />
                </div>
                {/* Update 3 Des 2026 21:00: search bar Pilih Task */}
                <SearchInput
                  value={pickTaskQuery}
                  onValueChange={setPickTaskQuery}
                  placeholder="Cari task..."
                  aria-label="Cari task"
                  wrapperClassName="mb-2"
                  className="min-h-[42px] w-full rounded-control border border-slate-300 bg-white px-3 text-sm"
                />
                <div className={`grid gap-1.5 overflow-y-auto sm:grid-cols-2 ${showAllTasks ? 'max-h-none' : 'max-h-80'}`}>
                  {snapshot.task_masters.filter((t) => matchesQuery(pickTaskQuery, t.task_name)).length === 0 && (
                    <span className="text-[0.6875rem] text-slate-500">Tidak ada task yang cocok.</span>
                  )}
                  {snapshot.task_masters.filter((t) => matchesQuery(pickTaskQuery, t.task_name)).map((t) => {
                    const selected = progressModal.task_master_ids.includes(t.task_master_id);
                    return (
                      <button
                        key={t.task_master_id}
                        type="button"
                        onClick={() => {
                          setProgressModal({
                            ...progressModal,
                            task_master_ids: selected
                              ? progressModal.task_master_ids.filter((id) => id !== t.task_master_id)
                              : [...progressModal.task_master_ids, t.task_master_id],
                            parallel_task_ids: progressModal.parallel_task_ids.filter((id) => id !== t.task_master_id),
                            direct_requirements: selected
                              ? progressModal.direct_requirements.map((r) =>
                                  r.parent_task_master_id === t.task_master_id ? { ...r, parent_task_master_id: null } : r
                                )
                              : progressModal.direct_requirements,
                          });
                        }}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left ${
                          selected ? 'border-primary bg-primary-soft font-bold' : 'border-slate-200 bg-white'
                        }`}
                      >
                        {selected ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-primary-ink" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <span className="flex-1 truncate">{t.task_name}</span>
                        <span className="text-[0.6875rem] text-slate-500">{t.estimated_duration_days} hr</span>
                      </button>
                    );
                  })}
                </div>
                {snapshot.task_masters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllTasks((v) => !v)}
                    className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-transparent px-3 text-xs font-bold text-slate-700 md:w-auto"
                  >
                    <ListChecks className="h-4 w-4" />
                    {showAllTasks ? 'Ringkas Daftar Task' : `Lihat Semua Task (${snapshot.task_masters.length})`}
                  </button>
                )}
              </div>

              <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 font-bold text-slate-800">
                  Alat / Material Tambahan Langsung (Otomatis Terdeduplikasi)
                </div>
                <p className="mb-2 text-[0.6875rem] text-slate-500">
                  Tanpa jumlah (tiap proyek beda luas). Tiap barang bisa diinduk-kan ke salah satu task di progres ini.
                </p>
                {renderReqPicker((item) =>
                  setProgressModal((prev) =>
                    prev && !isDepDuplicate(prev.direct_requirements, item)
                      ? { ...prev, direct_requirements: [...prev.direct_requirements, item] }
                      : prev
                  )
                )}

                <ReqListTools
                  count={progressModal.direct_requirements.length}
                  selecting={bulkSel !== null}
                  selectedCount={bulkSel?.size || 0}
                  onCopy={() => setCopyOpen(true)}
                  onToggleSelect={() => setBulkSel((v) => (v ? null : new Set()))}
                  onSelectAll={() => setBulkSel(new Set(filterReqs(progressModal.direct_requirements, selReqQuery).map((x) => x.idx)))}
                  onDeleteSelected={() => {
                    const sel = bulkSel || new Set<number>();
                    setProgressModal((prev) =>
                      prev ? { ...prev, direct_requirements: prev.direct_requirements.filter((_, i) => !sel.has(i)) } : prev
                    );
                    notify(`${sel.size} barang dihapus dari daftar (belum tersimpan).`, 'success');
                    setBulkSel(null);
                  }}
                />
                {progressModal.direct_requirements.length > 0 && (
                  <div className="mt-2 flex flex-col gap-1">
                    <SelectedReqSearch value={selReqQuery} onChange={setSelReqQuery} count={progressModal.direct_requirements.length} />
                    {filterReqs(progressModal.direct_requirements, selReqQuery).length === 0 && (
                      <span className="text-[0.6875rem] text-slate-500">Tidak ada barang yang cocok.</span>
                    )}
                    {filterReqs(progressModal.direct_requirements, selReqQuery).map(({ r, idx }) => (
                      <div key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded border bg-white px-2.5 py-1.5">
                        <span className="min-w-0 flex-1">
                          <ReqRowLabel r={r} selecting={bulkSel !== null} checked={Boolean(bulkSel?.has(idx))} onToggle={() => toggleBulk(idx)} />
                        </span>
                        {/* Update 4 Des 2026: induk-kan kebutuhan ke salah satu task di progres ini */}
                        <select
                          aria-label={`Untuk task (${r.item_name})`}
                          value={r.parent_task_master_id || ''}
                          onChange={(e) =>
                            setProgressModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    direct_requirements: prev.direct_requirements.map((x, i) =>
                                      i === idx ? { ...x, parent_task_master_id: e.target.value || null } : x
                                    ),
                                  }
                                : prev
                            )
                          }
                          className="min-h-[34px] max-w-[11rem] rounded-lg border border-slate-300 bg-white px-1.5 text-[0.6875rem] font-semibold text-slate-700"
                        >
                          <option value="">Umum (semua task)</option>
                          {progressModal.task_master_ids.map((id) => (
                            <option key={id} value={id}>
                              Untuk: {snapshot.task_masters.find((t) => t.task_master_id === id)?.task_name || id}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          hidden={bulkSel !== null}
                          onClick={() =>
                            setProgressModal({
                              ...progressModal,
                              direct_requirements: progressModal.direct_requirements.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button type="submit" className="min-h-[46px] rounded-control bg-primary text-sm font-bold text-primary-fg">
                Simpan Master Progres Kerja
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
