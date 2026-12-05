'use client';

/**
 * RaB.Ku Tahap 2: halaman "Ruangan & Ukuran".
 * Input P×L×T per ruangan, label tiap sisi dinding, pintu/jendela, dinding bebas (gevel, parapet)
 * dan tipe unit × jumlah. Setiap perubahan disimpan ke header RAB lalu volume baris ⚡ dihitung ulang.
 */
import React, { useMemo } from 'react';
import { BrickWall, Building2, DoorOpen, Home, Plus, Ruler, Trash2, Zap, PencilLine } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { updateSite, rabUid } from '@/lib/rab/rabStore';
import {
  autoVolumeFor,
  emptySite,
  fmt,
  PRESETS,
  QTY_LABEL,
  QTY_UNIT,
  roomQty,
  SIDE_LABEL,
  SIDE_NAMES,
  siteSummary,
  volumeModeOf,
  type QtyKind,
  type RoomPreset,
} from '@/lib/rab/rabRooms';
import { headingContextFor, isItemRow } from '@/lib/rab/rabSheet';
import type { RabFreeWall, RabHeader, RabRoom, RabSiteModel, RabWorkItem, WallSide } from '@/types/rab';
import { DraftNumber, DraftText, Toggle, btnSecondary } from './RabUi';

const field =
  'h-10 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const SIDES: WallSide[] = ['LUAR', 'DEMPET_RUANG', 'DEMPET_TETANGGA'];

function presetOf(sides: RabRoom['sides']): RoomPreset | '' {
  const hit = (Object.keys(PRESETS) as RoomPreset[]).find((k) => PRESETS[k].sides.every((s, i) => s === sides[i]));
  return hit || '';
}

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

  const setRoom = (id: string, p: Partial<RabRoom>) => save({ ...base(), rooms: base().rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const setWall = (id: string, p: Partial<RabFreeWall>) => save({ ...base(), walls: base().walls.map((w) => (w.id === id ? { ...w, ...p } : w)) });

  const addRoom = () => {
    const last = site.rooms[site.rooms.length - 1];
    save({
      ...base(),
      rooms: [
        ...base().rooms,
        {
          id: rabUid(),
          name: `Ruang ${base().rooms.length + 1}`,
          floor: last?.floor ?? null,
          unit_type_id: last?.unit_type_id ?? null,
          length: 3,
          width: 3,
          height: last?.height || 3,
          sides: [...PRESETS.PINGGIR.sides],
          doors: 1,
          windows: 1,
        },
      ],
    });
  };
  const addWall = () =>
    save({ ...base(), walls: [...base().walls, { id: rabUid(), name: base().walls.length ? `Dinding ${base().walls.length + 1}` : 'Parapet', floor: null, unit_type_id: null, length: 5, height: 1, side: 'LUAR' }] });
  const addUnit = () => save({ ...base(), unit_types: [...base().unit_types, { id: rabUid(), name: `Tipe ${String.fromCharCode(65 + base().unit_types.length)}`, count: 1 }] });

  const summary = useMemo(() => siteSummary(site), [site]);
  const linked = useMemo(
    () =>
      rows
        .filter(isItemRow)
        .map((it) => ({ it, auto: autoVolumeFor(it, headingContextFor(rows, it.id), site) }))
        .filter((x) => x.auto),
    [rows, site]
  );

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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Ruler className="h-4 w-4" /> Ruangan & Ukuran
          <span className="text-sm font-normal text-slate-500">· {site.rooms.length} ruangan</span>
        </h2>
        <p className="text-xs text-slate-500">Volume baris ⚡ di lembar RAB dihitung dari sini. Baris yang diketik manual (✎) tidak ditimpa.</p>
      </div>

      {/* Pengaturan */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <DoorOpen className="h-4 w-4" /> Pintu & jendela
        </h3>
        <div className="flex items-center gap-3">
          <Toggle checked={site.deduct_openings} disabled={readOnly} label="Kurangi bukaan" onChange={(v) => save({ ...base(), deduct_openings: v })} />
          <span className="text-sm text-slate-700">Kurangi luas pintu & jendela dari bata, plester, acian dan cat</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ['door_w', 'Lebar pintu (m)'],
              ['door_h', 'Tinggi pintu (m)'],
              ['window_w', 'Lebar jendela (m)'],
              ['window_h', 'Tinggi jendela (m)'],
            ] as const
          ).map(([k, t]) => (
            <label key={k} className={lbl}>
              {t}
              <DraftNumber value={site[k]} decimals={2} disabled={readOnly} onCommit={(v) => save({ ...base(), [k]: v })} className={`${field} text-right`} />
            </label>
          ))}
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
                    className="grid h-10 w-10 place-items-center rounded-control text-slate-500 hover:bg-red-50 hover:text-red-700"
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

      {/* Ruangan */}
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
        {site.rooms.map((r) => {
          const q = roomQty(r, site);
          const preset = presetOf(r.sides);
          return (
            <div key={r.id} className="flex flex-col gap-3 rounded-card border border-slate-200 bg-slate-50/60 p-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6 lg:grid-cols-[minmax(0,2fr)_80px_repeat(3,90px)_minmax(0,1.2fr)_44px]">
                <label className={`${lbl} col-span-2 sm:col-span-3 lg:col-span-1`}>
                  Nama ruangan
                  <DraftText value={r.name} disabled={readOnly} onCommit={(v) => setRoom(r.id, { name: v || r.name })} className={field} aria-label="Nama ruangan" />
                </label>
                <label className={lbl}>
                  Lantai
                  <DraftNumber value={r.floor ?? 1} disabled={readOnly} onCommit={(v) => setRoom(r.id, { floor: v > 0 ? Math.round(v) : null })} className={`${field} text-right`} />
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
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={`Hapus ${r.name}`}
                    className="grid h-10 w-10 place-items-center self-end rounded-control text-slate-500 hover:bg-red-50 hover:text-red-700"
                    onClick={() => save({ ...base(), rooms: base().rooms.filter((x) => x.id !== r.id) })}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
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
                      className={`min-h-[32px] rounded-full border px-3 font-semibold ${
                        preset === k ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {PRESETS[k].label}
                    </button>
                  ))}
                  {!preset && <span className="text-slate-500">· atur sendiri</span>}
                </div>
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

              <div className="flex flex-wrap items-end gap-3">
                <label className={`${lbl} w-24`}>
                  Pintu
                  <DraftNumber value={r.doors} disabled={readOnly} onCommit={(v) => setRoom(r.id, { doors: Math.max(0, Math.round(v)) })} className={`${field} text-right`} />
                </label>
                <label className={`${lbl} w-24`}>
                  Jendela
                  <DraftNumber value={r.windows} disabled={readOnly} onCommit={(v) => setRoom(r.id, { windows: Math.max(0, Math.round(v)) })} className={`${field} text-right`} />
                </label>
                <p className="flex-1 text-xs leading-relaxed text-slate-600">
                  Lantai <b>{fmt(q.LANTAI)} m²</b> · Bata <b>{fmt(q.BATA)} m²</b> · Plester/cat <b>{fmt(q.PLESTER)} m²</b> · Keliling <b>{fmt(q.KELILING)} m&apos;</b>
                </p>
              </div>
            </div>
          );
        })}
        <p className="text-xs text-slate-500">
          Bata: sisi Luar dan Dempet tetangga dihitung penuh, Dempet ruang setengah (dinding dipakai dua ruangan). Plester/cat: muka dalam semua sisi, ditambah muka luar
          untuk sisi Luar. Pintu antar-ruangan cukup diisi di salah satu ruangan.
        </p>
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
              <button
                type="button"
                aria-label={`Hapus ${w.name}`}
                className="grid h-10 w-10 place-items-center rounded-control text-slate-500 hover:bg-red-50 hover:text-red-700"
                onClick={() => save({ ...base(), walls: base().walls.filter((x) => x.id !== w.id) })}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </section>

      {/* Ringkasan */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900">Ringkasan bangunan {site.unit_types.length > 0 && <span className="font-normal text-slate-500">(sudah dikali jumlah unit)</span>}</h3>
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
        <h3 className="mt-2 text-sm font-bold text-slate-900">Baris RAB yang dihitung dari ruangan · {linked.length}</h3>
        {linked.length === 0 ? (
          <p className="text-sm text-slate-500">
            Belum ada. Baris dengan uraian seperti &quot;Pasangan bata&quot;, &quot;Plesteran&quot;, &quot;Pasang keramik lantai&quot; atau &quot;Plafon gypsum&quot; dengan satuan m² akan
            terhubung otomatis. Sebut nama ruangan atau &quot;lt.2&quot; di uraian untuk membatasi.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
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
      </section>
    </div>
  );
}
