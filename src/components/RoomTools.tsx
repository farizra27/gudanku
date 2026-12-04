'use client';

/**
 * Update 2 Des 2026 — Master Ruangan:
 *  - ProjectRoomForm: tambah / ubah ruangan proyek (nama dicari dari Master Ruangan global atau diketik baru).
 *  - OpnameRoomPicker: pilih 1+ ruangan yang dikerjakan saat opname, per ruangan "Semua" atau sisi A/B/C/D.
 *  - ProjectRoomsPanel: daftar ruangan proyek (tab "Ruangan" di Detail Proyek).
 *  - RoomMasterPanel: Master Ruangan global (Pengaturan › Master Data).
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { SearchInput } from '@/components/ui/search-input';
import {
  FLOOR_SUGGESTIONS,
  WALL_SIDES,
  addFloorMaster,
  addRoomMaster,
  deleteFloorMaster,
  groupRoomsByFloor,
  roomDisplayName,
  moveFloorMaster,
  renameFloorMaster,
  areaUnit,
  basisUsesSides,
  computeRoomAreas,
  deleteProjectRoom,
  deleteRoomMaster,
  describeRoomShape,
  fmtNum,
  formatRoomCounts,
  isCompoundRoom,
  summarizeRoomCounts,
  getProjectRooms,
  isAreaKind,
  renameRoomMaster,
  roomKindLabel,
  roomAreaFor,
  saveProjectRoom,
  searchRoomMasters,
  sideLength,
  sideWallArea,
} from '@/lib/roomEngine';
import type { AreaBasis, ProjectRecord, ProjectRoom, RoomKind, RoomSegment, WallSide } from '@/types/database';

function parseDec(v: string): number {
  const n = Number(String(v || '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function decStr(n: number | null | undefined): string {
  return n ? String(n).replace('.', ',') : '';
}
const inputCls = 'min-h-[42px] w-full min-w-0 rounded-control border border-slate-300 px-3 text-sm font-medium';

/** Update 3 Des 2026: label kecil "Area" di samping nama (Master Area = pekerjaan luar ruangan). */
function KindBadge({ kind }: { kind?: RoomKind | null }) {
  if (kind !== 'AREA') return null;
  return (
    <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[0.625rem] font-semibold text-emerald-700">Area</span>
  );
}

/** Update 3 Des 2026 22:44: label kecil lantai di samping nama ruangan/area. */
function FloorBadge({ floorId }: { floorId?: string | null }) {
  const { snapshot } = useAppData();
  if (!snapshot || !floorId) return null;
  const f = (snapshot.floor_masters || []).find((x) => x.floor_master_id === floorId);
  if (!f) return null;
  return <span className="ml-1.5 rounded-full bg-sky-50 px-1.5 py-0.5 text-[0.625rem] font-semibold text-sky-700">{f.floor_name}</span>;
}

// ---------------------------------------------------------------------------
// Form tambah / ubah ruangan proyek
// ---------------------------------------------------------------------------
export function ProjectRoomForm({
  project,
  room,
  initialName = '',
  initialKind = 'RUANGAN',
  onDone,
  onCancel,
}: {
  project: ProjectRecord;
  room?: ProjectRoom | null;
  initialName?: string;
  initialKind?: RoomKind;
  onDone: (room: ProjectRoom) => void;
  onCancel: () => void;
}) {
  const { snapshot, reload, notify } = useAppData();
  const [name, setName] = useState(room?.room_name || initialName);
  const [focus, setFocus] = useState(false);
  const [L, setL] = useState(decStr(room?.length_m));
  const [W, setW] = useState(decStr(room?.width_m));
  const [H, setH] = useState(decStr(room?.height_m));
  const [kind, setKind] = useState<RoomKind>(room?.kind === 'AREA' ? 'AREA' : room ? 'RUANGAN' : initialKind);
  const [manual, setManual] = useState(decStr(room?.manual_area_m2));
  // Update 3 Des 2026 22:44: lantai (Master Lantai) — opsional
  const [floorId, setFloorId] = useState<string>(room?.floor_master_id || '');
  const isArea = kind === 'AREA';
  const kindLabel = isArea ? 'Area' : 'Ruangan';
  const [showOpen, setShowOpen] = useState(Boolean(room?.openings_m2 && Object.keys(room.openings_m2).length));
  const [open, setOpen] = useState<Record<WallSide, string>>({
    A: decStr(room?.openings_m2?.A),
    B: decStr(room?.openings_m2?.B),
    C: decStr(room?.openings_m2?.C),
    D: decStr(room?.openings_m2?.D),
  });
  // Update 4 Des 2026: potongan Tambah/Kurangi untuk ruangan bentuk U/T/L
  type SegDraft = { id: string; op: 'ADD' | 'SUB'; l: string; w: string; position: 'SUDUT' | 'TENGAH' };
  const [segs, setSegs] = useState<SegDraft[]>(
    (room?.segments || []).map((x) => ({
      id: x.segment_id,
      op: x.op,
      l: decStr(x.length_m),
      w: decStr(x.width_m),
      position: x.position === 'TENGAH' ? 'TENGAH' : 'SUDUT',
    }))
  );
  const [manualPerim, setManualPerim] = useState(decStr(room?.manual_perimeter_m));
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  const segPayload: RoomSegment[] = segs.map((x) => ({
    segment_id: x.id,
    op: x.op,
    length_m: parseDec(x.l),
    width_m: parseDec(x.w),
    position: x.op === 'SUB' ? x.position : null,
  }));
  const otherRooms = getProjectRooms(snapshot, project.project_id).filter((r) => r.project_room_id !== room?.project_room_id);
  const newSegId = () => `seg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const suggestions = focus
    ? searchRoomMasters(snapshot, name, 12)
        .filter((r) => r.room_name !== name && isAreaKind(r) === isArea)
        .slice(0, 6)
    : [];
  const preview: ProjectRoom = {
    project_room_id: 'preview',
    project_id: project.project_id,
    room_master_id: '',
    room_name: name,
    length_m: parseDec(L),
    width_m: parseDec(W),
    height_m: parseDec(H),
    openings_m2: { A: parseDec(open.A), B: parseDec(open.B), C: parseDec(open.C), D: parseDec(open.D) },
    created_at: '',
    updated_at: '',
    kind,
    manual_area_m2: isArea ? parseDec(manual) : null,
    segments: segPayload,
    manual_perimeter_m: parseDec(manualPerim),
  };
  const a = computeRoomAreas(preview);
  const compound = isCompoundRoom(preview);

  return (
    <div className="flex flex-col gap-2 rounded-control border border-primary/40 bg-white p-3 text-xs" onClick={(e) => e.stopPropagation()}>
      {!room && (
        <div className="flex gap-1" role="group" aria-label="Jenis lokasi kerja">
          {(['RUANGAN', 'AREA'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`min-h-[34px] rounded-full border px-3 text-[0.6875rem] font-bold ${
                kind === k ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              {k === 'AREA' ? 'Area (luar ruangan)' : 'Ruangan'}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1 font-bold text-slate-700">
        <label htmlFor="room-floor-select">Lantai (opsional)</label>
        <select id="room-floor-select" value={floorId} onChange={(e) => setFloorId(e.target.value)} className={`${inputCls} bg-white`}>
          <option value="">Tanpa Lantai</option>
          {(snapshot.floor_masters || []).map((f) => (
            <option key={f.floor_master_id} value={f.floor_master_id}>
              {f.floor_name}
            </option>
          ))}
        </select>
        {(snapshot.floor_masters || []).length === 0 && (
          <span className="text-[0.625rem] font-medium text-slate-500">Belum ada Master Lantai. Tambahkan di Pengaturan › Master Ruangan & Area › Lantai.</span>
        )}
      </div>
      <div className="relative flex flex-col gap-1 font-bold text-slate-700">
        <label htmlFor="room-name-input">Nama {kindLabel}</label>
        <SearchInput
          id="room-name-input"
          type="text"
          autoComplete="off"
          value={name}
          onValueChange={(v) => {
            setName(v);
            setFocus(true);
          }}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          placeholder={isArea ? 'Cari Master Area atau ketik baru, mis. Taman Depan' : 'Cari Master Ruangan atau ketik baru, mis. Kamar Selatan'}
          className={inputCls}
        />
        {suggestions.length > 0 && (
          <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-control border border-slate-200 bg-white shadow-lg">
            {suggestions.map((r) => (
              <li key={r.room_master_id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setName(r.room_name);
                    setFocus(false);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-between px-3 text-left hover:bg-slate-50"
                >
                  <span className="font-bold text-slate-900">{r.room_name}</span>
                  <span className="text-[0.625rem] font-semibold text-slate-500">Master {kindLabel}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <span className="text-[0.625rem] font-medium text-slate-500">
          Nama baru otomatis masuk Master {kindLabel} dan bisa dipakai di proyek lain. Ukuran disimpan khusus proyek ini.
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            ['Panjang (m)', L, setL],
            ['Lebar (m)', W, setW],
            [isArea ? 'Kedalaman / Tinggi (m, opsional)' : 'Tinggi dinding (m)', H, setH],
          ] as const
        ).map(([label, v, set]) => (
          <label key={label} className="flex min-w-0 flex-col gap-1 font-bold text-slate-700">
            <span className="truncate">{label}</span>
            <input
              type="text"
              inputMode="decimal"
              value={v}
              onChange={(e) => set(e.target.value.replace(/[^0-9.,]/g, ''))}
              className={inputCls}
            />
          </label>
        ))}
      </div>
      {isArea && (
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          <span>Luas manual (m², opsional — untuk bentuk tidak persegi; menggantikan P × L)</span>
          <input
            type="text"
            inputMode="decimal"
            value={manual}
            onChange={(e) => setManual(e.target.value.replace(/[^0-9.,]/g, ''))}
            className={inputCls}
          />
        </label>
      )}
      {/* Update 4 Des 2026: bentuk U / T / L = ruangan utama ± potongan */}
      <div className="flex flex-col gap-1.5 rounded-control border border-dashed border-slate-300 p-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="font-bold text-slate-700">Bentuk U / T / L (opsional)</span>
          <span className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setSegs((x) => [...x, { id: newSegId(), op: 'ADD', l: '', w: '', position: 'SUDUT' }])}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-control border border-slate-300 bg-white px-2 font-bold text-slate-800"
            >
              <Plus className="h-3 w-3" /> Tambah potongan
            </button>
            {otherRooms.length > 0 && (
              <select
                aria-label="Salin ukuran dari ruangan lain"
                value=""
                onChange={(e) => {
                  const src = otherRooms.find((r) => r.project_room_id === e.target.value);
                  if (src)
                    setSegs((x) => [...x, { id: newSegId(), op: 'ADD', l: decStr(src.length_m), w: decStr(src.width_m), position: 'SUDUT' }]);
                }}
                className="min-h-[32px] max-w-[11rem] rounded-control border border-slate-300 bg-white px-1.5 font-semibold text-slate-700"
              >
                <option value="">Salin dari ruangan…</option>
                {otherRooms.map((r) => (
                  <option key={r.project_room_id} value={r.project_room_id}>
                    {roomDisplayName(snapshot, r)} ({fmtNum(r.length_m)} × {fmtNum(r.width_m)})
                  </option>
                ))}
              </select>
            )}
          </span>
        </div>
        {segs.length === 0 && (
          <span className="text-[0.625rem] font-medium text-slate-500">
            Untuk ruangan tidak persegi: isi P × L ruangan utama di atas, lalu tambah atau kurangi potongan. Contoh L = 5 × 4 + 3 × 2.
          </span>
        )}
        {segs.map((x, i) => (
          <div key={x.id} className="flex flex-col gap-1 rounded-control bg-slate-50 p-1.5">
            <div className="flex items-center gap-1">
              <span className="w-5 shrink-0 text-center font-bold text-slate-500">{i + 1}</span>
              {(['ADD', 'SUB'] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  aria-pressed={x.op === op}
                  onClick={() => setSegs((list) => list.map((y) => (y.id === x.id ? { ...y, op } : y)))}
                  className={`min-h-[32px] rounded-full border px-2.5 text-[0.6875rem] font-bold ${
                    x.op === op
                      ? op === 'ADD'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                        : 'border-red-400 bg-red-50 text-red-700'
                      : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  {op === 'ADD' ? '+ Tambah' : '− Kurangi'}
                </button>
              ))}
              <span className="flex-1" />
              <button
                type="button"
                aria-label={`Hapus potongan ${i + 1}`}
                onClick={() => setSegs((list) => list.filter((y) => y.id !== x.id))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-slate-300 bg-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['Panjang menempel (m)', 'l'],
                  [x.op === 'ADD' ? 'Lebar menonjol (m)' : 'Lebar masuk (m)', 'w'],
                ] as const
              ).map(([label, key]) => (
                <label key={key} className="flex min-w-0 flex-col gap-0.5 font-semibold text-slate-600">
                  <span className="truncate text-[0.625rem]">{label}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={x[key]}
                    onChange={(e) =>
                      setSegs((list) => list.map((y) => (y.id === x.id ? { ...y, [key]: e.target.value.replace(/[^0-9.,]/g, '') } : y)))
                    }
                    className={inputCls}
                  />
                </label>
              ))}
            </div>
            {x.op === 'SUB' && (
              <div className="flex flex-wrap gap-1">
                {(['SUDUT', 'TENGAH'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    aria-pressed={x.position === pos}
                    onClick={() => setSegs((list) => list.map((y) => (y.id === x.id ? { ...y, position: pos } : y)))}
                    className={`min-h-[30px] rounded-full border px-2.5 text-[0.625rem] font-bold ${
                      x.position === pos ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-300 bg-white text-slate-600'
                    }`}
                  >
                    {pos === 'SUDUT' ? 'Di sudut (bentuk L)' : 'Di tengah sisi (bentuk U)'}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {compound && (
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            <span>Keliling manual (m, opsional) — perkiraan otomatis {fmtNum(a.autoPerimeter)} m</span>
            <input
              type="text"
              inputMode="decimal"
              value={manualPerim}
              onChange={(e) => setManualPerim(e.target.value.replace(/[^0-9.,]/g, ''))}
              placeholder={fmtNum(a.autoPerimeter)}
              className={inputCls}
            />
          </label>
        )}
      </div>
      <button type="button" onClick={() => setShowOpen((x) => !x)} className="self-start font-bold text-blue-700 underline">
        {showOpen ? 'Sembunyikan' : 'Tambah'} pengurang pintu/jendela per sisi (opsional)
      </button>
      {showOpen && (
        <div className="grid grid-cols-4 gap-1.5">
          {WALL_SIDES.map((s) => (
            <label key={s} className="flex min-w-0 flex-col gap-1 font-bold text-slate-700">
              <span>Sisi {s} (m²)</span>
              <input
                type="text"
                inputMode="decimal"
                value={open[s]}
                onChange={(e) => setOpen((o) => ({ ...o, [s]: e.target.value.replace(/[^0-9.,]/g, '') }))}
                className={inputCls}
              />
            </label>
          ))}
        </div>
      )}
      <p className="rounded-control bg-slate-50 p-2 font-medium text-slate-600">
        {isArea ? (
          <>
            Sisi A & C = panjang, B & D = lebar. Luas {fmtNum(a.floor)} m² · Dinding/sisi {fmtNum(a.wall)} m² · Keliling{' '}
            {fmtNum(a.perimeter)} m
          </>
        ) : (
          <>
            Sisi A & C = panjang, B & D = lebar{compound ? ' (ruangan utama)' : ''}. Lantai {fmtNum(a.floor)} m² · Dinding {fmtNum(a.wall)} m² ·
            Plafon {fmtNum(a.ceiling)} m² · Keliling {fmtNum(a.perimeter)} m
          </>
        )}
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-control border px-3 py-2 font-bold">
          Batal
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const saved = await saveProjectRoom(snapshot, {
                project_room_id: room?.project_room_id || null,
                project_id: project.project_id,
                room_name: name,
                length_m: parseDec(L),
                width_m: parseDec(W),
                height_m: parseDec(H),
                openings_m2: showOpen
                  ? { A: parseDec(open.A), B: parseDec(open.B), C: parseDec(open.C), D: parseDec(open.D) }
                  : null,
                kind,
                manual_area_m2: isArea ? parseDec(manual) : null,
                floor_master_id: floorId || null,
                segments: segPayload,
                manual_perimeter_m: parseDec(manualPerim),
              });
              await reload();
              notify(`${kindLabel} "${saved.room_name}" tersimpan di ${project.project_name}.`, 'success');
              onDone(saved);
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal menyimpan ruangan', 'error');
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-control bg-primary px-3 py-2 font-bold text-primary-fg disabled:opacity-50"
        >
          Simpan {kindLabel}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pilih ruangan saat opname
// ---------------------------------------------------------------------------
export interface PickedRoom {
  project_room_id: string;
  sides: WallSide[];
}

export function OpnameRoomPicker({
  project,
  basis,
  value,
  onChange,
  canEdit,
}: {
  project: ProjectRecord;
  basis: AreaBasis;
  value: PickedRoom[];
  onChange: (v: PickedRoom[]) => void;
  canEdit: boolean;
}) {
  const { snapshot } = useAppData();
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  if (!snapshot) return null;
  // Update 3 Des 2026 22:44: urut per lantai; cari juga berdasarkan nama lantai
  const rooms = groupRoomsByFloor(snapshot, getProjectRooms(snapshot, project.project_id)).flatMap((g) => g.rooms);
  const picked = new Set(value.map((v) => v.project_room_id));
  const q = query.trim().toLowerCase();
  const matches = rooms.filter(
    (r) => !picked.has(r.project_room_id) && (!q || roomDisplayName(snapshot, r).toLowerCase().includes(q))
  );
  const exact = rooms.some((r) => r.room_name.toLowerCase() === q);
  const unit = areaUnit(basis);
  const useSides = basisUsesSides(basis);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative flex flex-col gap-1 font-bold text-slate-700">
        <label htmlFor="opname-room-search">Ruangan / Area yang dikerjakan (opsional, bisa lebih dari satu)</label>
        <SearchInput
          id="opname-room-search"
          type="text"
          autoComplete="off"
          value={query}
          onValueChange={(v) => {
            setQuery(v);
            setFocus(true);
          }}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          placeholder={rooms.length ? 'Cari ruangan / area proyek ini...' : 'Belum ada ruangan / area — ketik nama untuk menambah'}
          className={inputCls}
        />
        {focus && (matches.length > 0 || (q.length >= 2 && !exact && canEdit)) && (
          <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-control border border-slate-200 bg-white shadow-lg">
            {matches.slice(0, 8).map((r) => (
              <li key={r.project_room_id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange([...value, { project_room_id: r.project_room_id, sides: [] }]);
                    setQuery('');
                    setFocus(false);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-50"
                >
                  <span className="min-w-0 font-bold text-slate-900">
                    {r.room_name}
                    <KindBadge kind={r.kind} />
                    <FloorBadge floorId={r.floor_master_id} />
                  </span>
                  <span className="shrink-0 text-[0.625rem] font-semibold text-slate-500">
                    {isCompoundRoom(r) ? 'bentuk gabungan' : r.manual_area_m2 ? `luas manual` : `${fmtNum(r.length_m)} × ${fmtNum(r.width_m)} m`} ·{' '}
                    {fmtNum(roomAreaFor(r, basis, []))} {unit}
                  </span>
                </button>
              </li>
            ))}
            {q.length >= 2 && !exact && canEdit && (
              <li>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setAdding(query.trim());
                    setFocus(false);
                  }}
                  className="flex min-h-[40px] w-full items-center gap-1.5 px-3 text-left text-xs font-bold text-blue-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Tambah ruangan / area &quot;{query.trim()}&quot; ke proyek ini
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      {adding !== null && (
        <ProjectRoomForm
          project={project}
          initialName={adding}
          onCancel={() => setAdding(null)}
          onDone={(room) => {
            onChange([...value, { project_room_id: room.project_room_id, sides: [] }]);
            setAdding(null);
            setQuery('');
          }}
        />
      )}
      {value.map((v) => {
        const r = rooms.find((x) => x.project_room_id === v.project_room_id);
        if (!r) return null;
        const area = roomAreaFor(r, basis, v.sides);
        return (
          <div key={v.project_room_id} className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 font-bold text-slate-900">
                {r.room_name}
                <KindBadge kind={r.kind} />
                <FloorBadge floorId={r.floor_master_id} />
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <strong className="text-slate-900">
                  {fmtNum(area)} {unit}
                </strong>
                <button
                  type="button"
                  aria-label={`Hapus ${r.room_name}`}
                  onClick={() => onChange(value.filter((x) => x.project_room_id !== v.project_room_id))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-slate-300 bg-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            </div>
            {useSides && isCompoundRoom(r) && (
              <span className="text-[0.625rem] font-medium text-slate-500">
                Bentuk gabungan ({describeRoomShape(r)}). Sisi A–D = ruangan utama {fmtNum(r.length_m)} × {fmtNum(r.width_m)} m; Semua sisi =
                keliling total.
              </span>
            )}
            {useSides && (
              <div className="flex flex-wrap gap-1">
                {(['ALL', ...WALL_SIDES] as const).map((s) => {
                  const active = s === 'ALL' ? v.sides.length === 0 : v.sides.includes(s);
                  const label =
                    s === 'ALL'
                      ? isCompoundRoom(r)
                        ? `Semua sisi · ${fmtNum(roomAreaFor(r, basis, []))} ${unit}`
                        : 'Semua sisi'
                      : `Sisi ${s} · ${fmtNum(basis === 'METER_LARI' ? sideLength(r, s) : sideWallArea(r, s))} ${unit}`;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        let sides: WallSide[];
                        if (s === 'ALL') sides = [];
                        else {
                          sides = v.sides.includes(s) ? v.sides.filter((x) => x !== s) : [...v.sides, s].sort();
                          if (sides.length === 4) sides = [];
                        }
                        onChange(value.map((x) => (x.project_room_id === v.project_room_id ? { ...x, sides } : x)));
                      }}
                      className={`min-h-[34px] rounded-full border px-2.5 text-[0.6875rem] font-bold ${
                        active ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
            {basis === 'DINDING' && !(r.height_m > 0) && (
              <span className="text-[0.625rem] font-semibold text-amber-700">
                {isAreaKind(r) ? 'Kedalaman/tinggi area' : 'Tinggi dinding ruangan'} ini belum diisi, luas dinding = 0. Lengkapi di Detail
                Proyek › Ruangan.
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tab "Ruangan" di Detail Proyek
// ---------------------------------------------------------------------------
/** Update 4 Des 2026 20:49: ringkasan jumlah ruangan & area (nama sama = 2 kata awal sama). */
function RoomCountSummary({ rooms, compact = false }: { rooms: ProjectRoom[]; compact?: boolean }) {
  const ruang = summarizeRoomCounts(rooms.filter((r) => !isAreaKind(r)));
  const area = summarizeRoomCounts(rooms.filter((r) => isAreaKind(r)));
  if (ruang.length === 0 && area.length === 0) return null;
  if (compact) {
    return (
      <span className="block text-[0.6875rem] font-medium normal-case tracking-normal text-slate-500">
        {[formatRoomCounts(ruang), area.length ? `Area: ${formatRoomCounts(area)}` : ''].filter(Boolean).join(' · ')}
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-1 rounded-control border border-slate-200 bg-slate-50 p-2.5">
      <span className="text-[0.6875rem] font-bold uppercase tracking-wide text-slate-500">Isi proyek ini</span>
      {ruang.length > 0 && (
        <p className="text-slate-800">
          <span className="font-bold">Ruangan ({ruang.reduce((n, x) => n + x.count, 0)}):</span> {formatRoomCounts(ruang)}
        </p>
      )}
      {area.length > 0 && (
        <p className="text-slate-800">
          <span className="font-bold">Area ({area.reduce((n, x) => n + x.count, 0)}):</span> {formatRoomCounts(area)}
        </p>
      )}
    </div>
  );
}

function RoomCard({
  r,
  canEdit,
  onEdit,
}: {
  r: ProjectRoom;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const { snapshot, reload, notify } = useAppData();
  if (!snapshot) return null;
  const a = computeRoomAreas(r);
  const compound = isCompoundRoom(r);
  return (
    <div className="flex items-stretch justify-between gap-2 rounded-control border border-slate-200 bg-white p-3">
      <div className="min-w-0 self-center">
        <span className="block text-sm font-bold text-slate-900">
          {r.room_name}
          <KindBadge kind={r.kind} />
          {compound && (
            <span className="ml-1.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[0.625rem] font-semibold text-amber-700">Gabungan</span>
          )}
        </span>
        <span className="block text-slate-500">
          {compound ? `${describeRoomShape(r)} m` : r.manual_area_m2 ? `Luas manual ${fmtNum(r.manual_area_m2)} m²` : `${fmtNum(r.length_m)} × ${fmtNum(r.width_m)} m`}{' '}
          · {isAreaKind(r) ? 'kedalaman/tinggi' : 'tinggi'} {r.height_m > 0 ? `${fmtNum(r.height_m)} m` : '-'}
        </span>
        <span className="block font-semibold text-slate-700">
          {isAreaKind(r)
            ? `Luas ${fmtNum(a.floor)} m² · Dinding/sisi ${fmtNum(a.wall)} m² · Keliling ${fmtNum(a.perimeter)} m`
            : `Lantai ${fmtNum(a.floor)} m² · Dinding ${fmtNum(a.wall)} m² · Plafon ${fmtNum(a.ceiling)} m²`}
          {compound && !isAreaKind(r) ? ` · Keliling ${fmtNum(a.perimeter)} m${r.manual_perimeter_m ? ' (manual)' : ''}` : ''}
        </span>
      </div>
      {canEdit && (
        <span className="flex shrink-0 flex-col justify-between gap-1.5">
          <button
            type="button"
            aria-label={`Ubah ${r.room_name}`}
            onClick={onEdit}
            className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-slate-300 bg-white"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={`Hapus ${r.room_name}`}
            onClick={async () => {
              try {
                await deleteProjectRoom(snapshot, r.project_room_id);
                await reload();
                notify(`${roomKindLabel(r)} "${r.room_name}" dihapus dari proyek (riwayat opname tetap tersimpan).`, 'info');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
              }
            }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-red-300 bg-white text-red-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </span>
      )}
    </div>
  );
}

export function ProjectRoomsPanel({ project, canEdit }: { project: ProjectRecord; canEdit: boolean }) {
  const { snapshot } = useAppData();
  const [editing, setEditing] = useState<ProjectRoom | 'new' | 'new-area' | null>(null);
  // Update 4 Des 2026: card per lantai, tertutup saat dibuka (judul header sudah memberi ringkasan)
  const [openFloors, setOpenFloors] = useState<Set<string>>(new Set());
  if (!snapshot) return null;
  const rooms = getProjectRooms(snapshot, project.project_id);
  const isNew = editing === 'new' || editing === 'new-area';
  const floorKey = (id: string | null | undefined) => id || 'none';
  const toggleFloor = (k: string) =>
    setOpenFloors((cur) => {
      const next = new Set(cur);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  const openFloor = (id: string | null | undefined) => setOpenFloors((cur) => new Set(cur).add(floorKey(id)));
  return (
    <div className="flex flex-col gap-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="text-slate-500">
          Ukuran ruangan / area dipakai untuk menghitung luas lantai, dinding & plafon saat opname material. Area = pekerjaan luar
          ruangan (taman, kolam, ground tank, dek atap).
        </p>
        {canEdit && editing === null && (
          <span className="flex shrink-0 flex-col gap-1 sm:flex-row">
            <button
              type="button"
              onClick={() => setEditing('new')}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-control bg-primary px-3 font-bold text-primary-fg"
            >
              <Plus className="h-3.5 w-3.5" /> Ruangan
            </button>
            <button
              type="button"
              onClick={() => setEditing('new-area')}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 font-bold text-slate-800"
            >
              <Plus className="h-3.5 w-3.5" /> Area
            </button>
          </span>
        )}
      </div>
      {isNew && (
        <ProjectRoomForm
          project={project}
          initialKind={editing === 'new-area' ? 'AREA' : 'RUANGAN'}
          onCancel={() => setEditing(null)}
          onDone={(saved) => {
            openFloor(saved.floor_master_id);
            setEditing(null);
          }}
        />
      )}
      <RoomCountSummary rooms={rooms} />
      {rooms.length === 0 && editing === null && (
        <div className="rounded-control border border-dashed border-slate-300 p-4 text-center text-slate-500">Belum ada ruangan / area di proyek ini.</div>
      )}
      {groupRoomsByFloor(snapshot, rooms).map((g) => {
        const k = floorKey(g.floorId);
        const editingHere = editing !== null && typeof editing === 'object' && g.rooms.some((r) => r.project_room_id === editing.project_room_id);
        const isOpen = openFloors.has(k) || editingHere;
        const tot = g.rooms.reduce(
          (acc, r) => {
            const a = computeRoomAreas(r);
            return { floor: acc.floor + a.floor, wall: acc.wall + a.wall, ceiling: acc.ceiling + (isAreaKind(r) ? 0 : a.ceiling) };
          },
          { floor: 0, wall: 0, ceiling: 0 }
        );
        return (
          <section key={k} className="overflow-hidden rounded-card border border-slate-200 bg-white">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => toggleFloor(k)}
              className="flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-50"
            >
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  {g.label}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[0.625rem] font-semibold text-slate-600">{g.rooms.length}</span>
                </span>
                <span className="block text-[0.6875rem] font-semibold text-slate-700">
                  {tot.ceiling > 0
                    ? `Lantai ${fmtNum(tot.floor)} m² · Dinding ${fmtNum(tot.wall)} m² · Plafon ${fmtNum(tot.ceiling)} m²`
                    : `Luas ${fmtNum(tot.floor)} m² · Dinding/sisi ${fmtNum(tot.wall)} m²`}
                </span>
                <RoomCountSummary rooms={g.rooms} compact />
              </span>
              <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && (
              <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50/60 p-2">
                {g.rooms.map((r) =>
                  editing !== null && typeof editing === 'object' && editing.project_room_id === r.project_room_id ? (
                    <ProjectRoomForm
                      key={r.project_room_id}
                      project={project}
                      room={r}
                      onCancel={() => setEditing(null)}
                      onDone={(saved) => {
                        openFloor(saved.floor_master_id);
                        setEditing(null);
                      }}
                    />
                  ) : (
                    <RoomCard key={r.project_room_id} r={r} canEdit={canEdit} onEdit={() => setEditing(r)} />
                  )
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Master Ruangan global (Pengaturan › Master Data)
// ---------------------------------------------------------------------------
export function RoomMasterPanel() {
  const { snapshot, reload, notify } = useAppData();
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  // Update 3 Des 2026: tab Ruangan | Area (Master Area = pekerjaan luar ruangan)
  const [kind, setKind] = useState<RoomKind>('RUANGAN');
  // Update 3 Des 2026 22:44: tab Master Lantai (induk Ruangan & Area)
  const [tab, setTab] = useState<'LANTAI' | RoomKind>('RUANGAN');
  if (!snapshot) return null;
  const isArea = kind === 'AREA';
  const kindLabel = isArea ? 'Area' : 'Ruangan';
  const list = (snapshot.room_masters || []).filter(
    (r) => isAreaKind(r) === isArea && (!query.trim() || r.room_name.toLowerCase().includes(query.trim().toLowerCase()))
  );
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      await reload();
      notify(ok, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal', 'error');
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 text-xs">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Master Lantai, Ruangan & Area</h3>
        <p className="text-slate-500">
          Nama dipakai ulang di semua proyek. Ukuran diisi per proyek di Detail Proyek › Ruangan. Area = pekerjaan luar ruangan
          (taman, kolam, ground tank, dek atap, dll).
        </p>
      </div>
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Master Lantai, Ruangan atau Area">
        {(['LANTAI', 'RUANGAN', 'AREA'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => {
              setTab(k);
              if (k !== 'LANTAI') setKind(k);
              setEdit(null);
            }}
            className={`min-h-[36px] rounded-full border px-3.5 font-bold ${
              tab === k ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            {k === 'LANTAI'
              ? `Lantai (${(snapshot.floor_masters || []).length})`
              : `${k === 'AREA' ? 'Area' : 'Ruangan'} (${(snapshot.room_masters || []).filter((r) => isAreaKind(r) === (k === 'AREA')).length})`}
          </button>
        ))}
      </div>
      {tab === 'LANTAI' ? (
        <FloorMasterList />
      ) : (
      <>
      <div className="flex gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={isArea ? 'Nama area baru, mis. Taman Depan, Kolam Renang' : 'Nama ruangan baru, mis. Kamar Selatan'}
          className={inputCls}
        />
        <button
          type="button"
          onClick={() => run(async () => { await addRoomMaster(snapshot, newName, kind); setNewName(''); }, `${kindLabel} ditambahkan ke Master ${kindLabel}.`)}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-1 rounded-control bg-primary px-3 font-bold text-primary-fg"
        >
          <Plus className="h-3.5 w-3.5" /> Tambah
        </button>
      </div>
      <SearchInput value={query} onValueChange={setQuery} placeholder={`Cari ${kindLabel.toLowerCase()}...`} className={inputCls} />
      <ul className="flex flex-col divide-y rounded-control border border-slate-200">
        {list.length === 0 && <li className="p-3 text-center text-slate-500">Belum ada data.</li>}
        {list.map((r) => {
          const used = (snapshot.project_rooms || []).filter((x) => x.room_master_id === r.room_master_id);
          return (
            <li key={r.room_master_id} className="flex items-center justify-between gap-2 p-2.5">
              {edit?.id === r.room_master_id ? (
                <input
                  autoFocus
                  value={edit.name}
                  onChange={(e) => setEdit({ id: r.room_master_id, name: e.target.value })}
                  className={inputCls}
                />
              ) : (
                <span className="min-w-0">
                  <span className="block font-bold text-slate-900">
                    {r.room_name}
                    {r.is_manual_input && (
                      <span className="ml-1.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[0.625rem] font-semibold text-amber-800">Input Manual</span>
                    )}
                  </span>
                  <span className="block text-slate-500">
                    {used.length > 0
                      ? `Dipakai di ${used.length} proyek: ${used
                          .map((u) => snapshot.projects.find((p) => p.project_id === u.project_id)?.project_name || '-')
                          .join(', ')}`
                      : 'Belum dipakai di proyek'}
                  </span>
                </span>
              )}
              <span className="flex shrink-0 gap-1">
                {edit?.id === r.room_master_id ? (
                  <>
                    <button type="button" onClick={() => setEdit(null)} className="rounded-control border px-2.5 py-2 font-bold">
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => run(async () => { await renameRoomMaster(snapshot, r.room_master_id, edit.name); setEdit(null); }, `Nama ${kindLabel.toLowerCase()} diperbarui di semua proyek.`)}
                      className="rounded-control bg-primary px-2.5 py-2 font-bold text-primary-fg"
                    >
                      Simpan
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label={`Ubah ${r.room_name}`}
                      onClick={() => setEdit({ id: r.room_master_id, name: r.room_name })}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-slate-300"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus ${r.room_name}`}
                      disabled={used.length > 0}
                      onClick={() => run(() => deleteRoomMaster(snapshot, r.room_master_id), `${kindLabel} dihapus dari Master ${kindLabel}.`)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-red-300 text-red-700 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Update 3 Des 2026 22:44 — Master Lantai (tab di Master Ruangan & Area)
// ---------------------------------------------------------------------------
function FloorMasterList() {
  const { snapshot, reload, notify } = useAppData();
  const [newName, setNewName] = useState('');
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  if (!snapshot) return null;
  const floors = snapshot.floor_masters || [];
  const suggestions = FLOOR_SUGGESTIONS.filter((n) => !floors.some((f) => f.floor_name.toLowerCase() === n.toLowerCase()));
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      await reload();
      notify(ok, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal', 'error');
    }
  };
  return (
    <>
      <p className="text-slate-500">
        Lantai menjadi induk Ruangan & Area. Pilih lantainya saat menambah Ruangan/Area di Detail Proyek › Ruangan (opsional).
      </p>
      <div className="flex gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nama lantai baru, mis. Lantai 2, Basement"
          className={inputCls}
        />
        <button
          type="button"
          onClick={() => run(async () => { await addFloorMaster(snapshot, newName); setNewName(''); }, 'Lantai ditambahkan ke Master Lantai.')}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-1 rounded-control bg-primary px-3 font-bold text-primary-fg"
        >
          <Plus className="h-3.5 w-3.5" /> Tambah
        </button>
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-500">Saran:</span>
          {suggestions.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => run(() => addFloorMaster(snapshot, n), `${n} ditambahkan.`)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3 w-3" /> {n}
            </button>
          ))}
        </div>
      )}
      <ul className="flex flex-col divide-y rounded-control border border-slate-200">
        {floors.length === 0 && <li className="p-3 text-center text-slate-500">Belum ada lantai.</li>}
        {floors.map((f, idx) => {
          const used = (snapshot.project_rooms || []).filter((r) => r.floor_master_id === f.floor_master_id);
          return (
            <li key={f.floor_master_id} className="flex items-center justify-between gap-2 p-2.5">
              {edit?.id === f.floor_master_id ? (
                <input autoFocus value={edit.name} onChange={(e) => setEdit({ id: f.floor_master_id, name: e.target.value })} className={inputCls} />
              ) : (
                <span className="min-w-0">
                  <span className="block font-bold text-slate-900">{f.floor_name}</span>
                  <span className="block text-slate-500">{used.length > 0 ? `${used.length} ruangan/area proyek` : 'Belum dipakai di proyek'}</span>
                </span>
              )}
              <span className="flex shrink-0 gap-1">
                {edit?.id === f.floor_master_id ? (
                  <>
                    <button type="button" onClick={() => setEdit(null)} className="rounded-control border px-2.5 py-2 font-bold">
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => run(async () => { await renameFloorMaster(snapshot, f.floor_master_id, edit.name); setEdit(null); }, 'Nama lantai diperbarui.')}
                      className="rounded-control bg-primary px-2.5 py-2 font-bold text-primary-fg"
                    >
                      Simpan
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label={`Naikkan ${f.floor_name}`}
                      disabled={idx === 0}
                      onClick={() => run(() => moveFloorMaster(snapshot, f.floor_master_id, -1), 'Urutan lantai diperbarui.')}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-slate-300 disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Turunkan ${f.floor_name}`}
                      disabled={idx === floors.length - 1}
                      onClick={() => run(() => moveFloorMaster(snapshot, f.floor_master_id, 1), 'Urutan lantai diperbarui.')}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-slate-300 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Ubah ${f.floor_name}`}
                      onClick={() => setEdit({ id: f.floor_master_id, name: f.floor_name })}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-slate-300"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus ${f.floor_name}`}
                      disabled={used.length > 0}
                      onClick={() => run(() => deleteFloorMaster(snapshot, f.floor_master_id), 'Lantai dihapus dari Master Lantai.')}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-red-300 text-red-700 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
