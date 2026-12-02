'use client';

/**
 * Update 2 Des 2026 — Master Ruangan:
 *  - ProjectRoomForm: tambah / ubah ruangan proyek (nama dicari dari Master Ruangan global atau diketik baru).
 *  - OpnameRoomPicker: pilih 1+ ruangan yang dikerjakan saat opname, per ruangan "Semua" atau sisi A/B/C/D.
 *  - ProjectRoomsPanel: daftar ruangan proyek (tab "Ruangan" di Detail Proyek).
 *  - RoomMasterPanel: Master Ruangan global (Pengaturan › Master Data).
 */
import React, { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { SearchInput } from '@/components/ui/search-input';
import {
  WALL_SIDES,
  addRoomMaster,
  areaUnit,
  basisUsesSides,
  computeRoomAreas,
  deleteProjectRoom,
  deleteRoomMaster,
  fmtNum,
  getProjectRooms,
  renameRoomMaster,
  roomAreaFor,
  saveProjectRoom,
  searchRoomMasters,
  sideLength,
  sideWallArea,
} from '@/lib/roomEngine';
import type { AreaBasis, ProjectRecord, ProjectRoom, WallSide } from '@/types/database';

function parseDec(v: string): number {
  const n = Number(String(v || '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function decStr(n: number | null | undefined): string {
  return n ? String(n).replace('.', ',') : '';
}
const inputCls = 'min-h-[42px] w-full min-w-0 rounded-control border border-slate-300 px-3 text-sm font-medium';

// ---------------------------------------------------------------------------
// Form tambah / ubah ruangan proyek
// ---------------------------------------------------------------------------
export function ProjectRoomForm({
  project,
  room,
  initialName = '',
  onDone,
  onCancel,
}: {
  project: ProjectRecord;
  room?: ProjectRoom | null;
  initialName?: string;
  onDone: (room: ProjectRoom) => void;
  onCancel: () => void;
}) {
  const { snapshot, reload, notify } = useAppData();
  const [name, setName] = useState(room?.room_name || initialName);
  const [focus, setFocus] = useState(false);
  const [L, setL] = useState(decStr(room?.length_m));
  const [W, setW] = useState(decStr(room?.width_m));
  const [H, setH] = useState(decStr(room?.height_m));
  const [showOpen, setShowOpen] = useState(Boolean(room?.openings_m2 && Object.keys(room.openings_m2).length));
  const [open, setOpen] = useState<Record<WallSide, string>>({
    A: decStr(room?.openings_m2?.A),
    B: decStr(room?.openings_m2?.B),
    C: decStr(room?.openings_m2?.C),
    D: decStr(room?.openings_m2?.D),
  });
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  const suggestions = focus ? searchRoomMasters(snapshot, name, 6).filter((r) => r.room_name !== name) : [];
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
  };
  const a = computeRoomAreas(preview);

  return (
    <div className="flex flex-col gap-2 rounded-control border border-primary/40 bg-white p-3 text-xs" onClick={(e) => e.stopPropagation()}>
      <div className="relative flex flex-col gap-1 font-bold text-slate-700">
        <label htmlFor="room-name-input">Nama Ruangan / Area</label>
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
          placeholder="Cari Master Ruangan atau ketik baru, mis. Kamar Selatan"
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
                  <span className="text-[0.625rem] font-semibold text-slate-500">Master Ruangan</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <span className="text-[0.625rem] font-medium text-slate-500">
          Nama baru otomatis masuk Master Ruangan dan bisa dipakai di proyek lain. Ukuran disimpan khusus proyek ini.
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            ['Panjang (m)', L, setL],
            ['Lebar (m)', W, setW],
            ['Tinggi dinding (m)', H, setH],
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
        Sisi A & C = panjang, B & D = lebar. Lantai {fmtNum(a.floor)} m² · Dinding {fmtNum(a.wall)} m² · Plafon {fmtNum(a.ceiling)} m² ·
        Keliling {fmtNum(a.perimeter)} m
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
              });
              await reload();
              notify(`Ruangan "${saved.room_name}" tersimpan di ${project.project_name}.`, 'success');
              onDone(saved);
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal menyimpan ruangan', 'error');
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-control bg-primary px-3 py-2 font-bold text-primary-fg disabled:opacity-50"
        >
          Simpan Ruangan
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
  const rooms = getProjectRooms(snapshot, project.project_id);
  const picked = new Set(value.map((v) => v.project_room_id));
  const q = query.trim().toLowerCase();
  const matches = rooms.filter((r) => !picked.has(r.project_room_id) && (!q || r.room_name.toLowerCase().includes(q)));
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
          placeholder={rooms.length ? 'Cari ruangan proyek ini...' : 'Belum ada ruangan — ketik nama untuk menambah'}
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
                  <span className="min-w-0 font-bold text-slate-900">{r.room_name}</span>
                  <span className="shrink-0 text-[0.625rem] font-semibold text-slate-500">
                    {fmtNum(r.length_m)} × {fmtNum(r.width_m)} m · {fmtNum(roomAreaFor(r, basis, []))} {unit}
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
                  <Plus className="h-3.5 w-3.5" /> Tambah ruangan &quot;{query.trim()}&quot; ke proyek ini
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
              <span className="min-w-0 font-bold text-slate-900">{r.room_name}</span>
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
            {useSides && (
              <div className="flex flex-wrap gap-1">
                {(['ALL', ...WALL_SIDES] as const).map((s) => {
                  const active = s === 'ALL' ? v.sides.length === 0 : v.sides.includes(s);
                  const label =
                    s === 'ALL'
                      ? 'Semua sisi'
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
                Tinggi dinding ruangan ini belum diisi, luas dinding = 0. Lengkapi di Detail Proyek › Ruangan.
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
export function ProjectRoomsPanel({ project, canEdit }: { project: ProjectRecord; canEdit: boolean }) {
  const { snapshot, reload, notify } = useAppData();
  const [editing, setEditing] = useState<ProjectRoom | 'new' | null>(null);
  if (!snapshot) return null;
  const rooms = getProjectRooms(snapshot, project.project_id);
  return (
    <div className="flex flex-col gap-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="text-slate-500">Ukuran ruangan dipakai untuk menghitung luas lantai, dinding & plafon saat opname material.</p>
        {canEdit && editing === null && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-control bg-primary px-3 font-bold text-primary-fg"
          >
            <Plus className="h-3.5 w-3.5" /> Ruangan
          </button>
        )}
      </div>
      {editing === 'new' && <ProjectRoomForm project={project} onCancel={() => setEditing(null)} onDone={() => setEditing(null)} />}
      {rooms.length === 0 && editing === null && (
        <div className="rounded-control border border-dashed border-slate-300 p-4 text-center text-slate-500">Belum ada ruangan di proyek ini.</div>
      )}
      {rooms.map((r) =>
        editing !== 'new' && editing?.project_room_id === r.project_room_id ? (
          <ProjectRoomForm key={r.project_room_id} project={project} room={r} onCancel={() => setEditing(null)} onDone={() => setEditing(null)} />
        ) : (
          <div key={r.project_room_id} className="flex items-start justify-between gap-2 rounded-control border border-slate-200 bg-white p-3">
            <div className="min-w-0">
              <span className="block text-sm font-bold text-slate-900">{r.room_name}</span>
              <span className="block text-slate-500">
                {fmtNum(r.length_m)} × {fmtNum(r.width_m)} m · tinggi {r.height_m > 0 ? `${fmtNum(r.height_m)} m` : '-'}
              </span>
              {(() => {
                const a = computeRoomAreas(r);
                return (
                  <span className="block font-semibold text-slate-700">
                    Lantai {fmtNum(a.floor)} m² · Dinding {fmtNum(a.wall)} m² · Plafon {fmtNum(a.ceiling)} m²
                  </span>
                );
              })()}
            </div>
            {canEdit && (
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  aria-label={`Ubah ${r.room_name}`}
                  onClick={() => setEditing(r)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-slate-300"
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
                      notify(`Ruangan "${r.room_name}" dihapus dari proyek (riwayat opname tetap tersimpan).`, 'info');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
                    }
                  }}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-red-300 text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </span>
            )}
          </div>
        )
      )}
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
  if (!snapshot) return null;
  const list = (snapshot.room_masters || []).filter((r) => !query.trim() || r.room_name.toLowerCase().includes(query.trim().toLowerCase()));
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
        <h3 className="text-sm font-bold text-slate-900">Master Ruangan</h3>
        <p className="text-slate-500">
          Nama ruangan dipakai ulang di semua proyek. Ukuran ruangan diisi per proyek di Detail Proyek › Ruangan.
        </p>
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nama ruangan baru, mis. Kamar Selatan"
          className={inputCls}
        />
        <button
          type="button"
          onClick={() => run(async () => { await addRoomMaster(snapshot, newName); setNewName(''); }, 'Ruangan ditambahkan ke Master Ruangan.')}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-1 rounded-control bg-primary px-3 font-bold text-primary-fg"
        >
          <Plus className="h-3.5 w-3.5" /> Tambah
        </button>
      </div>
      <SearchInput value={query} onValueChange={setQuery} placeholder="Cari ruangan..." className={inputCls} />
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
                      onClick={() => run(async () => { await renameRoomMaster(snapshot, r.room_master_id, edit.name); setEdit(null); }, 'Nama ruangan diperbarui di semua proyek.')}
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
                      onClick={() => run(() => deleteRoomMaster(snapshot, r.room_master_id), 'Ruangan dihapus dari Master Ruangan.')}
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
    </div>
  );
}
