'use client';

/**
 * RaB.Ku: halaman "Ruangan & Ukuran".
 * Urutan: Ringkasan bangunan (+ denah) → Struktur → Tipe pintu & jendela → Tipe unit → Ruangan (per lantai) → Dinding tambahan.
 * Ruangan yang sudah disimpan tampil ringkas (nama, lantai, luas, P×L×T) dan bisa diurutkan ▲▼
 * dalam lantainya. Setiap perubahan disimpan ke header RAB lalu volume baris ⚡ dihitung ulang.
 */
import React, { useMemo, useState } from 'react';
import { BrickWall, Building2, Check, ChevronDown, ChevronUp, DoorOpen, Home, Info, PencilLine, Plus, Ruler, Trash2, X, Zap } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { updateSite, rabUid } from '@/lib/rab/rabStore';
import {
  autoVolumeFor,
  emptySite,
  fmt,
  openingTypes,
  PRESETS,
  QTY_LABEL,
  QTY_UNIT,
  roomOpenings,
  roomQty,
  SIDE_LABEL,
  SIDE_NAMES,
  siteSummary,
  sizeText,
  volumeModeOf,
  type QtyKind,
  type RoomPreset,
} from '@/lib/rab/rabRooms';
import { headingContextFor, isItemRow } from '@/lib/rab/rabSheet';
import { defaultSide } from '@/lib/rab/rabPlan';
import { PlanView } from './PlanView';
import { StructurePanel } from './StructurePanel';
import { hasSlab } from '@/lib/rab/rabStructure';
import type { OpeningKind, RabRoomOpening, RabFreeWall, RabHeader, RabOpeningType, RabRoom, RabSiteModel, RabWorkItem, WallSide } from '@/types/rab';
import { DraftNumber, DraftText, Toggle, btnPrimary, btnSecondary } from './RabUi';

const field =
  'h-10 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const iconBtn = 'grid h-9 w-9 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30';
const SIDES: WallSide[] = ['LUAR', 'DEMPET_RUANG', 'DEMPET_TETANGGA', 'TERBUKA'];

const SIDE_HELP: Record<WallSide, string> = {
  LUAR: 'Sisi menghadap luar (halaman, jalan, taman). Dinding dihitung penuh; plester, acian & cat dihitung 2 muka (dalam + luar).',
  DEMPET_RUANG:
    'Sisi menempel ruangan lain di bangunan yang sama. Dinding dipakai berdua, jadi bata dihitung setengah di tiap ruangan; plester/cat 1 muka (muka sebelah dihitung oleh ruangan sebelah).',
  DEMPET_TETANGGA: 'Sisi menempel bangunan tetangga. Dinding dibangun sendiri (bata penuh), tapi hanya muka dalam yang diplester & dicat.',
  TERBUKA: 'Dinding dihapus karena ruangan menyatu dengan ruangan sebelah (mis. ruang tamu + ruang keluarga, ruang berbentuk L). Tidak ada bata, plester & cat di sisi ini.',
};

function presetOf(sides: RabRoom['sides']): RoomPreset | '' {
  const hit = (Object.keys(PRESETS) as RoomPreset[]).find((k) => PRESETS[k].sides.every((s, i) => s === sides[i]));
  return hit || '';
}

const floorTitle = (f: number | null) => `Lantai ${f ?? 1}`;

export function RoomsPanel({ header, rows, readOnly }: { header: RabHeader; rows: RabWorkItem[]; readOnly: boolean }) {
  const { activeUser } = useAppData();
  const { run } = useRabData();
  const site: RabSiteModel = header.site || emptySite();
  /** Model terakhir yang dikirim: edit beruntun (blur → blur) tidak saling menimpa sebelum data tersegarkan. */
  const latest = React.useRef(site);
  React.useEffect(() => {
    latest.current = header.site || emptySite();
  }, [header.site]);
  const base = () => latest.current;
  const save = (next: RabSiteModel) => {
    latest.current = next;
    void run(() => updateSite(activeUser, header.id, next));
  };
  /** Ruangan yang sedang dibuka (form lengkap). Ruangan lain tampil ringkas. */
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const [help, setHelp] = useState(false);

  const types = openingTypes(site);
  /** Data lama tanpa daftar tipe → simpan daftar P1/J1 dulu sebelum diubah. */
  const withTypes = (s: RabSiteModel): RabSiteModel => (s.opening_types && s.opening_types.length ? s : { ...s, opening_types: openingTypes(s) });

  const setRoom = (id: string, p: Partial<RabRoom>) => save({ ...base(), rooms: base().rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const setWall = (id: string, p: Partial<RabFreeWall>) => save({ ...base(), walls: base().walls.map((w) => (w.id === id ? { ...w, ...p } : w)) });
  const setOpenings = (r: RabRoom, list: RabRoomOpening[]) => {
    const s = withTypes(base());
    save({ ...s, rooms: s.rooms.map((x) => (x.id === r.id ? { ...x, openings: list, doors: 0, windows: 0 } : x)) });
  };
  const currentOpenings = (r: RabRoom): RabRoomOpening[] => {
    const fresh = base().rooms.find((x) => x.id === r.id) || r;
    if (fresh.openings) return fresh.openings.map((o) => ({ ...o }));
    return roomOpenings(fresh, base()).map((o) => ({ type_id: o.type.id, count: o.count }));
  };
  const removeRoom = (id: string) => save({ ...base(), rooms: base().rooms.filter((x) => x.id !== id) });
  const closeRoom = (id: string) =>
    setOpenIds((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });

  const addRoom = () => {
    const s = withTypes(base());
    const last = s.rooms[s.rooms.length - 1];
    const door = s.opening_types!.find((t) => t.kind === 'PINTU');
    const win = s.opening_types!.find((t) => t.kind === 'JENDELA');
    const id = rabUid();
    save({
      ...s,
      rooms: [
        ...s.rooms,
        {
          id,
          name: `Ruang ${s.rooms.length + 1}`,
          floor: last?.floor ?? null,
          unit_type_id: last?.unit_type_id ?? null,
          length: 3,
          width: 3,
          height: last?.height || 3,
          sides: [...PRESETS.PINGGIR.sides],
          doors: 0,
          windows: 0,
          openings: [...(door ? [{ type_id: door.id, count: 1 }] : []), ...(win ? [{ type_id: win.id, count: 1 }] : [])],
        },
      ],
    });
    // Ruangan lain menciut, hanya ruangan baru yang terbuka
    setOpenIds(new Set([id]));
  };
  /** ▲▼ seperti antrean lagu: tukar dengan ruangan sebelumnya/berikutnya di lantai yang sama. */
  const moveRoom = (id: string, dir: -1 | 1) => {
    const list = [...base().rooms];
    const i = list.findIndex((r) => r.id === id);
    const fl = list[i].floor ?? 1;
    let j = i + dir;
    while (j >= 0 && j < list.length && (list[j].floor ?? 1) !== fl) j += dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    save({ ...base(), rooms: list });
  };
  const addWall = () =>
    save({ ...base(), walls: [...base().walls, { id: rabUid(), name: base().walls.length ? `Dinding ${base().walls.length + 1}` : 'Parapet', floor: null, unit_type_id: null, length: 5, height: 1, side: 'LUAR' }] });
  const addUnit = () => save({ ...base(), unit_types: [...base().unit_types, { id: rabUid(), name: `Tipe ${String.fromCharCode(65 + base().unit_types.length)}`, count: 1 }] });

  const addType = (kind: OpeningKind) => {
    const s = withTypes(base());
    const prefix = kind === 'PINTU' ? 'P' : 'J';
    let k = 1;
    while (s.opening_types!.some((t) => t.code === `${prefix}${k}`)) k++;
    const t: RabOpeningType = { id: rabUid(), code: `${prefix}${k}`, kind, name: kind === 'PINTU' ? 'Pintu' : 'Jendela', width: kind === 'PINTU' ? 0.9 : 1.2, height: kind === 'PINTU' ? 2.2 : 1.2 };
    save({ ...s, opening_types: [...s.opening_types!, t] });
  };
  const setType = (id: string, p: Partial<RabOpeningType>) => {
    const s = withTypes(base());
    save({ ...s, opening_types: s.opening_types!.map((t) => (t.id === id ? { ...t, ...p } : t)) });
  };
  const delType = (id: string) => {
    const s = withTypes(base());
    // Ruangan lama (doors/windows) dibekukan dulu ke daftar bukaan agar tidak berubah diam-diam
    const rooms = s.rooms.map((r) => {
      const ops = r.openings ?? roomOpenings(r, s).map((o) => ({ type_id: o.type.id, count: o.count }));
      return { ...r, openings: ops.filter((o) => o.type_id !== id), doors: 0, windows: 0 };
    });
    save({ ...s, rooms, opening_types: s.opening_types!.filter((t) => t.id !== id) });
  };
  const typeUsed = (id: string) => site.rooms.reduce((a, r) => a + roomOpenings(r, site).filter((o) => o.type.id === id).reduce((b, o) => b + o.count, 0), 0);

  const summary = useMemo(() => siteSummary(site), [site]);
  const linked = useMemo(
    () =>
      rows
        .filter(isItemRow)
        .map((it) => ({ it, auto: autoVolumeFor(it, headingContextFor(rows, it.id), site) }))
        .filter((x) => x.auto),
    [rows, site]
  );
  const floors = useMemo(() => {
    const m = new Map<number, RabRoom[]>();
    site.rooms.forEach((r) => m.set(r.floor ?? 1, [...(m.get(r.floor ?? 1) || []), r]));
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [site.rooms]);

  const unitSelect = (value: string | null, onChange: (v: string | null) => void, label: string) =>
    site.unit_types.length > 0 && (
      <label className={lbl}>
        {label}
        <select className={field} disabled={readOnly} value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Semua / tunggal</option>
          {site.unit_types.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ×{u.count}
            </option>
          ))}
        </select>
      </label>
    );

  // ---------- Kartu ruangan ringkas ----------
  const collapsedRoom = (r: RabRoom, idx: number, count: number) => {
    const q = roomQty(r, site);
    return (
      <div key={r.id} className="flex items-center gap-2 rounded-card border border-slate-200 bg-white px-2 py-2 shadow-sm" data-testid="room-collapsed">
        {!readOnly && (
          <div className="flex flex-col">
            <button type="button" aria-label={`Naikkan ${r.name}`} className="grid h-6 w-7 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30" disabled={idx === 0} onClick={() => moveRoom(r.id, -1)}>
              <ChevronUp className="h-4 w-4" />
            </button>
            <button type="button" aria-label={`Turunkan ${r.name}`} className="grid h-6 w-7 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30" disabled={idx === count - 1} onClick={() => moveRoom(r.id, 1)}>
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-900">{r.name}</div>
          <div className="text-xs text-slate-500">{floorTitle(r.floor)}</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-right">
            <div className="text-sm font-bold tabular-nums text-slate-900">{fmt(q.LANTAI)} m²</div>
            <div className="text-xs tabular-nums text-slate-500">{sizeText(r)}</div>
          </div>
          {!readOnly && (
            <div className="flex">
              <button type="button" aria-label={`Edit ${r.name}`} className={iconBtn} onClick={() => setOpenIds((s) => new Set(s).add(r.id))}>
                <PencilLine className="h-4 w-4" />
              </button>
              <button type="button" aria-label={`Hapus ${r.name}`} className={`${iconBtn} hover:bg-red-50 hover:text-red-700`} onClick={() => removeRoom(r.id)}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ---------- Kartu ruangan lengkap ----------
  const openRoom = (r: RabRoom) => {
    const q = roomQty(r, site);
    const preset = presetOf(r.sides);
    return (
      <div key={r.id} className="flex flex-col gap-3 rounded-card border-2 border-primary/60 bg-slate-50/60 p-3" data-testid="room-open">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6 lg:grid-cols-[minmax(0,2fr)_80px_repeat(3,90px)_minmax(0,1.2fr)]">
          <label className={`${lbl} col-span-2 sm:col-span-3 lg:col-span-1`}>
            Nama ruangan
            <DraftText value={r.name} disabled={readOnly} onCommit={(v) => setRoom(r.id, { name: v || r.name })} className={field} aria-label="Nama ruangan" />
          </label>
          <label className={lbl}>
            Lantai
            <DraftNumber value={r.floor ?? 1} disabled={readOnly} onCommit={(v) => setRoom(r.id, { floor: v > 0 ? Math.round(v) : null })} className={`${field} text-right`} aria-label="Lantai" />
          </label>
          <label className={lbl}>
            P (m)
            <DraftNumber value={r.length} decimals={2} disabled={readOnly} onCommit={(v) => setRoom(r.id, { length: v })} className={`${field} text-right`} aria-label="Panjang" />
          </label>
          <label className={lbl}>
            L (m)
            <DraftNumber value={r.width} decimals={2} disabled={readOnly} onCommit={(v) => setRoom(r.id, { width: v })} className={`${field} text-right`} aria-label="Lebar" />
          </label>
          <label className={lbl}>
            T (m)
            <DraftNumber value={r.height} decimals={2} disabled={readOnly} onCommit={(v) => setRoom(r.id, { height: v })} className={`${field} text-right`} aria-label="Tinggi" />
          </label>
          {unitSelect(r.unit_type_id, (v) => setRoom(r.id, { unit_type_id: v }), 'Tipe unit') || <span className="hidden lg:block" />}
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-600">Posisi:</span>
            {(Object.keys(PRESETS) as RoomPreset[]).map((k) => (
              <button
                key={k}
                type="button"
                disabled={readOnly}
                title={PRESETS[k].hint}
                onClick={() => setRoom(r.id, { sides: [...PRESETS[k].sides] })}
                className={`min-h-[32px] rounded-full border px-3 font-semibold ${preset === k ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
              >
                {PRESETS[k].label}
              </button>
            ))}
            {!preset && <span className="text-slate-500">· atur sendiri</span>}
            <button
              type="button"
              aria-label="Penjelasan sisi dinding"
              aria-expanded={help}
              onClick={() => setHelp((v) => !v)}
              className="ml-auto inline-flex min-h-[32px] items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 font-semibold text-sky-800"
            >
              <Info className="h-3.5 w-3.5" /> Luar / Dempet?
            </button>
          </div>
          {help && (
            <div className="grid gap-2 rounded-card border border-sky-200 bg-sky-50 p-3 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-4" role="note">
              {SIDES.map((s) => (
                <div key={s}>
                  <div className="font-bold text-slate-900">{SIDE_LABEL[s]}</div>
                  <p>{SIDE_HELP[s]}</p>
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SIDE_NAMES.map((nm, i) => (
              <label key={nm} className={lbl}>
                {nm} ({fmt(i % 2 === 0 ? r.width : r.length)} m)
                <select
                  className={field}
                  disabled={readOnly}
                  value={r.sides[i]}
                  aria-label={`Sisi ${nm}`}
                  onChange={(e) => {
                    const sides = [...r.sides] as RabRoom['sides'];
                    sides[i] = e.target.value as WallSide;
                    setRoom(r.id, { sides });
                  }}
                >
                  {SIDES.map((s) => (
                    <option key={s} value={s}>
                      {SIDE_LABEL[s]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>

        <label className="inline-flex min-h-[36px] items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="h-4 w-4 accent-primary"
            checked={hasSlab(r, site)}
            disabled={readOnly}
            onChange={(e) => setRoom(r.id, { slab: e.target.checked })}
            aria-label="Dak beton di atas ruangan"
          />
          Dak beton di atas ruangan ini
          <span className="text-xs text-slate-500">{typeof r.slab === 'boolean' ? '(diatur manual)' : '(otomatis: ada lantai di atasnya, balkon tanpa dak)'}</span>
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-slate-600">Pintu & jendela di ruangan ini</span>
          <div className="flex flex-wrap items-center gap-2">
            {currentOpenings(r).map((o, idx) => {
              const t = types.find((x) => x.id === o.type_id);
              if (!t) return null;
              const side = o.side ?? defaultSide(r, t.kind);
              const patch = (p: Partial<RabRoomOpening>) => setOpenings(r, currentOpenings(r).map((x, j) => (j === idx ? { ...x, ...p } : x)).filter((x) => x.count > 0));
              return (
                <span key={`${o.type_id}-${idx}`} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2.5 pr-1 text-xs" data-testid="opening-chip">
                  <b>{t.code}</b> {t.name} {fmt(t.width)}×{fmt(t.height)} ×
                  <DraftNumber value={o.count} disabled={readOnly} aria-label={`Jumlah ${t.code}`} onCommit={(v) => patch({ count: Math.max(0, Math.round(v)) })} className="h-7 w-10 rounded border border-slate-200 px-1 text-right" />
                  <select
                    aria-label={`Sisi ${t.code}`}
                    disabled={readOnly}
                    value={side}
                    onChange={(e) => patch({ side: Number(e.target.value) as RabRoomOpening['side'] })}
                    className="h-7 rounded border border-slate-200 bg-white px-1"
                    title="Sisi dinding tempat pintu/jendela"
                  >
                    {SIDE_NAMES.map((nm, i) => (
                      <option key={nm} value={i} disabled={r.sides[i] === 'TERBUKA'}>
                        {nm}
                      </option>
                    ))}
                  </select>
                  {!readOnly && (
                    <button type="button" aria-label={`Hapus ${t.code}`} className="grid h-6 w-6 place-items-center rounded-full text-slate-400 hover:text-red-700" onClick={() => setOpenings(r, currentOpenings(r).filter((_, j) => j !== idx))}>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              );
            })}
            {!readOnly && (
              <select
                aria-label="Tambah pintu/jendela"
                className="h-8 rounded-full border border-dashed border-slate-300 bg-white px-2 text-xs"
                value=""
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) return;
                  const cur = currentOpenings(r);
                  const hit = cur.find((x) => x.type_id === id && x.side == null);
                  setOpenings(r, hit ? cur.map((x) => (x === hit ? { ...x, count: x.count + 1 } : x)) : [...cur, { type_id: id, count: 1 }]);
                }}
              >
                <option value="">+ pintu / jendela</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} · {t.name} {fmt(t.width)}×{fmt(t.height)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs leading-relaxed text-slate-600">
            Lantai <b>{fmt(q.LANTAI)} m²</b> · Bata <b>{fmt(q.BATA)} m²</b> · Plester/cat <b>{fmt(q.PLESTER)} m²</b> · Keliling <b>{fmt(q.KELILING)} m&apos;</b>
          </p>
          {!readOnly && (
            <div className="flex gap-2">
              <button type="button" className={`${btnSecondary} text-red-700`} onClick={() => removeRoom(r.id)}>
                <Trash2 /> Hapus
              </button>
              <button type="button" className={btnPrimary} onClick={() => closeRoom(r.id)}>
                <Check /> Simpan
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Ruler className="h-4 w-4" /> Ruangan & Ukuran
          <span className="text-sm font-normal text-slate-500">· {site.rooms.length} ruangan</span>
        </h2>
        <p className="text-xs text-slate-500">Volume baris ⚡ di lembar RAB dihitung dari sini. Baris yang diketik manual (✎) tidak ditimpa.</p>
      </div>

      {/* Ringkasan */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900">
          Ringkasan bangunan {site.unit_types.length > 0 && <span className="font-normal text-slate-500">(sudah dikali jumlah unit)</span>}
        </h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {(['LANTAI', 'PLAFON', 'BATA', 'PLESTER', 'KELILING', 'PINTU', 'JENDELA'] as QtyKind[]).map((k) => (
            <div key={k} className="rounded-control border border-slate-200 px-3 py-2">
              <div className="text-xs text-slate-500">{k === 'PLESTER' ? 'Plester / acian / cat' : QTY_LABEL[k]}</div>
              <div className="font-bold tabular-nums text-slate-900">
                {fmt(summary[k])} <span className="text-xs font-normal text-slate-500">{QTY_UNIT[k]}</span>
              </div>
            </div>
          ))}
        </div>
        <PlanView site={site} readOnly={readOnly} onChange={save} title={header.rab_code || 'RAB'} />
        <details>
          <summary className="cursor-pointer text-sm font-bold text-slate-900">Baris RAB yang dihitung dari ruangan · {linked.length}</summary>
          {linked.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              Belum ada. Baris dengan uraian seperti &quot;Pasangan bata&quot;, &quot;Plesteran&quot;, &quot;Pasang keramik lantai&quot; atau &quot;Plafon gypsum&quot; dengan satuan m² akan
              terhubung otomatis. Sebut nama ruangan atau &quot;lt.2&quot; di uraian untuk membatasi.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {linked.map(({ it, auto }) => {
                const manual = volumeModeOf(it) === 'MANUAL';
                return (
                  <li key={it.id} className="flex flex-wrap items-start gap-2 py-2">
                    {manual ? <PencilLine className="mt-0.5 h-4 w-4 text-slate-400" aria-label="manual" /> : <Zap className="mt-0.5 h-4 w-4 text-amber-500" aria-label="otomatis" />}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900">{it.work_name}</div>
                      <div className="text-xs text-slate-500">{auto!.explain}</div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {fmt(Number(it.volume))} {it.unit}
                      </div>
                      {manual && <div className="text-xs text-amber-700">hitungan: {fmt(auto!.value)}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </details>
      </section>

      <StructurePanel site={site} readOnly={readOnly} onChange={(st) => save({ ...base(), structure: st })} />

      {/* Tipe pintu & jendela */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <DoorOpen className="h-4 w-4" /> Tipe pintu & jendela
          </h3>
          {!readOnly && (
            <div className="flex gap-2">
              <button type="button" className={btnSecondary} onClick={() => addType('PINTU')}>
                <Plus /> Pintu
              </button>
              <button type="button" className={btnSecondary} onClick={() => addType('JENDELA')}>
                <Plus /> Jendela
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          <Toggle checked={site.deduct_openings} disabled={readOnly} label="Kurangi bukaan" onChange={(v) => save({ ...base(), deduct_openings: v })} />
          <span className="text-sm text-slate-700">Kurangi luas pintu & jendela dari bata, plester, acian dan cat</span>
        </div>
        <div className="flex flex-col gap-1.5 overflow-x-auto">
          <div className="grid min-w-[460px] grid-cols-[64px_minmax(0,1fr)_80px_80px_64px_40px] gap-2 text-xs font-semibold text-slate-500">
            <span>Kode</span>
            <span>Nama</span>
            <span className="text-right">Lebar (m)</span>
            <span className="text-right">Tinggi (m)</span>
            <span className="text-right">Dipakai</span>
            <span />
          </div>
          {types.map((t) => (
            <div key={t.id} className="grid min-w-[460px] grid-cols-[64px_minmax(0,1fr)_80px_80px_64px_40px] items-center gap-2 text-sm">
              <DraftText value={t.code} disabled={readOnly} aria-label="Kode" onCommit={(v) => setType(t.id, { code: v || t.code })} className={`${field} font-bold`} />
              <DraftText value={t.name} disabled={readOnly} aria-label="Nama tipe" onCommit={(v) => setType(t.id, { name: v || t.name })} className={field} />
              <DraftNumber value={t.width} decimals={2} disabled={readOnly} aria-label={`Lebar ${t.code}`} onCommit={(v) => setType(t.id, { width: v })} className={`${field} text-right`} />
              <DraftNumber value={t.height} decimals={2} disabled={readOnly} aria-label={`Tinggi ${t.code}`} onCommit={(v) => setType(t.id, { height: v })} className={`${field} text-right`} />
              <span className="text-right text-xs text-slate-500">{typeUsed(t.id)} bh</span>
              {!readOnly ? (
                <button type="button" aria-label={`Hapus tipe ${t.code}`} className={`${iconBtn} hover:bg-red-50 hover:text-red-700`} onClick={() => delType(t.id)}>
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
          <p className="text-xs text-slate-500">Pintu antar-ruangan cukup diisi di salah satu ruangan.</p>
        </div>
      </section>

      {/* Tipe unit */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Home className="h-4 w-4" /> Tipe unit <span className="font-normal text-slate-500">(opsional, untuk rumah deret)</span>
          </h3>
          {!readOnly && (
            <button type="button" className={btnSecondary} onClick={addUnit}>
              <Plus /> Tipe unit
            </button>
          )}
        </div>
        {site.unit_types.length === 0 ? (
          <p className="text-sm text-slate-500">Satu bangunan saja. Tambahkan tipe unit bila ada unit kembar, mis. Tipe 36 × 8 unit.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {site.unit_types.map((u) => (
              <div key={u.id} className="grid grid-cols-[minmax(0,1fr)_110px_44px] items-end gap-2">
                <label className={lbl}>
                  Nama tipe
                  <DraftText value={u.name} disabled={readOnly} onCommit={(v) => save({ ...base(), unit_types: base().unit_types.map((x) => (x.id === u.id ? { ...x, name: v || x.name } : x)) })} className={field} />
                </label>
                <label className={lbl}>
                  Jumlah unit
                  <DraftNumber value={u.count} disabled={readOnly} onCommit={(v) => save({ ...base(), unit_types: base().unit_types.map((x) => (x.id === u.id ? { ...x, count: Math.max(0, Math.round(v)) } : x)) })} className={`${field} text-right`} />
                </label>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={`Hapus ${u.name}`}
                    className={`${iconBtn} h-10 w-10 hover:bg-red-50 hover:text-red-700`}
                    onClick={() =>
                      save({
                        ...base(),
                        unit_types: base().unit_types.filter((x) => x.id !== u.id),
                        rooms: base().rooms.map((r) => (r.unit_type_id === u.id ? { ...r, unit_type_id: null } : r)),
                        walls: base().walls.map((w) => (w.unit_type_id === u.id ? { ...w, unit_type_id: null } : w)),
                      })
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Ruangan per lantai */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Building2 className="h-4 w-4" /> Ruangan
          </h3>
          {!readOnly && (
            <button type="button" className={btnSecondary} onClick={addRoom}>
              <Plus /> Ruangan
            </button>
          )}
        </div>
        {site.rooms.length === 0 && (
          <p className="rounded-card border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            Belum ada ruangan. Tambahkan ruangan dengan panjang × lebar × tinggi, lalu tandai sisi yang menghadap luar.
          </p>
        )}
        {floors.map(([fl, list]) => (
          <div key={fl} className="flex flex-col gap-2" data-testid="floor-group">
            <div className="flex items-baseline justify-between border-b border-slate-200 pb-1">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">{floorTitle(fl)}</span>
              <span className="text-xs tabular-nums text-slate-500">
                {list.length} ruangan · {fmt(list.reduce((a, r) => a + roomQty(r, site).LANTAI, 0))} m²
              </span>
            </div>
            {list.map((r, i) => (openIds.has(r.id) && !readOnly ? openRoom(r) : collapsedRoom(r, i, list.length)))}
          </div>
        ))}
      </section>

      {/* Dinding bebas */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <BrickWall className="h-4 w-4" /> Dinding tambahan <span className="font-normal text-slate-500">(gevel, parapet, pagar)</span>
          </h3>
          {!readOnly && (
            <button type="button" className={btnSecondary} onClick={addWall}>
              <Plus /> Dinding
            </button>
          )}
        </div>
        {site.walls.length === 0 && <p className="text-sm text-slate-500">Belum ada dinding tambahan.</p>}
        {site.walls.map((w) => (
          <div key={w.id} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,2fr)_80px_90px_90px_minmax(0,1.2fr)_44px]">
            <label className={`${lbl} col-span-2 sm:col-span-1`}>
              Nama
              <DraftText value={w.name} disabled={readOnly} onCommit={(v) => setWall(w.id, { name: v || w.name })} className={field} />
            </label>
            <label className={lbl}>
              Lantai
              <DraftNumber value={w.floor ?? 1} disabled={readOnly} onCommit={(v) => setWall(w.id, { floor: v > 0 ? Math.round(v) : null })} className={`${field} text-right`} />
            </label>
            <label className={lbl}>
              Panjang (m)
              <DraftNumber value={w.length} decimals={2} disabled={readOnly} onCommit={(v) => setWall(w.id, { length: v })} className={`${field} text-right`} />
            </label>
            <label className={lbl}>
              Tinggi (m)
              <DraftNumber value={w.height} decimals={2} disabled={readOnly} onCommit={(v) => setWall(w.id, { height: v })} className={`${field} text-right`} />
            </label>
            <label className={lbl}>
              Muka plester
              <select className={field} disabled={readOnly} value={w.side} onChange={(e) => setWall(w.id, { side: e.target.value as WallSide })}>
                <option value="LUAR">2 muka (luar)</option>
                <option value="DEMPET_TETANGGA">1 muka</option>
              </select>
            </label>
            {!readOnly && (
              <button type="button" aria-label={`Hapus ${w.name}`} className={`${iconBtn} h-10 w-10 hover:bg-red-50 hover:text-red-700`} onClick={() => save({ ...base(), walls: base().walls.filter((x) => x.id !== w.id) })}>
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
