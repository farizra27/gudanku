'use client';
/**
 * Revisi 17 Des: tab "Lantai & Plafon" di Edit Ruangan — tebal pasangan lantai/keramik (jenis CRUD per proyek,
 * tebal sendiri, miring ke satu sisi) dan Ceiling Clearance + ringkasan tinggi bersih ruangan.
 */
import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { RabFloorFinishType, RabRoom, RabRoomFloorFinish, RabSiteModel } from '@/types/rab';
import { finishTypes, roomFinishType, roomHeights } from '@/lib/rab/rabFloorFinish';
import { areaGrass } from '@/lib/rab/rabGrass';
import { fmtElev } from '@/lib/rab/rabElevation';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { ceilingCanFollow, ceilingCm, linkCeiling, parentCeiling } from '@/lib/rab/rabUniversal';
import { CeilingLevels } from './CeilingLevels';
import { LinkRow } from './UniversalControls';
import { RoomWallTileCard } from './TileUniversal';
import { RoomTileCard } from './RoomTileCard';
import { DraftNumber, Toggle } from './RabUi';
import { roomSideBeams } from '@/lib/rab/rabStructure';
import { floorKey, floorsOf } from '@/lib/rab/rabPlan';
import { ceilShorts, ceilShortText, raiseCeilings } from '@/lib/rab/rabPipeCeil';
import { usePipeSite } from '@/lib/rab/rabPipeWork';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const cm = (m: number) => Math.round(m * 1000) / 10;
const fm = (m: number) => m.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function RoomFloorCeilingSection({
  site,
  room: r,
  readOnly,
  onSite,
}: {
  site: RabSiteModel;
  room: RabRoom;
  readOnly?: boolean;
  onSite: (s: RabSiteModel) => void;
}) {
  const types = finishTypes(site);
  const type = roomFinishType(site, r);
  const ff = r.floor_finish || {};
  const H = roomHeights(site, r);
  const linked = parentCeiling(site, r) != null;
  const piped = usePipeSite(site);
  const short = ceilShorts(piped).find((x) => x.room === r.id);
  const [manage, setManage] = React.useState(false);
  const setRoom = (p: Partial<RabRoom>) => onSite({ ...site, rooms: site.rooms.map((x) => (x.id === r.id ? { ...x, ...p } : x)) });
  // 29 Des: Area tanpa pengaturan = tanpa pasangan (lantai rata peil); mengisi salah satunya memakai jenis yang tampil.
  const bare = !!r.area && !r.floor_finish;
  const setFF = (p: Partial<RabRoomFloorFinish>) => {
    const next: RabRoomFloorFinish = { ...(r.area ? { type_id: type.id } : {}), ...ff, ...p };
    (Object.keys(next) as (keyof RabRoomFloorFinish)[]).forEach((k) => next[k] === undefined && delete next[k]);
    setRoom({ floor_finish: Object.keys(next).length ? next : undefined });
  };
  const setTypes = (list: RabFloorFinishType[]) => onSite({ ...site, floor_finish_types: list });
  const sides = roomSideLabels(r, site);

  // Update 23 Des: balok bisa dimatikan per sisi.
  const beams = roomSideBeams(site, r);
  const someOff = r.slab_beam !== false && !!r.slab_beam_off?.length;
  const toggleSide = (i: number) => {
    // Dari ruangan OFF: sisi yang sekarang tanpa balok tetap tanpa balok, hanya sisi yang diketuk yang berubah.
    const cur = r.slab_beam === false ? beams.flatMap((b, k) => (b.can && !b.on ? [k] : [])) : r.slab_beam_off || [];
    const next = cur.includes(i) ? cur.filter((k) => k !== i) : [...cur, i].sort((a, b) => a - b);
    setRoom({ slab_beam: undefined, slab_beam_off: next.length ? next : undefined });
  };

  // Revisi 20 Des: opsi balok di puncak dinding ruangan ini (penopang dak lantai di atasnya) — hanya bila ada lantai di atas.
  const upper = floorsOf(site).some((f) => f > floorKey(r));
  return (
    <div className="flex flex-col gap-3" data-testid="room-floor-ceiling">
      {upper && !r.area && (
        <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-3" data-testid="slab-beam-card">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 text-xs">
            <b className="block text-slate-900">Balok Lantai untuk Dak Di Atas Ruangan Ini</b>
            <span className="text-slate-500">
              {r.slab_beam === false
                ? 'OFF: sisi-sisi ruangan ini tidak diberi balok di puncak dinding (3D, denah & RAB). Sisi yang dipakai bersama ruangan lain yang ON tetap berbalok, kecuali yang di atasnya void tangga.'
                : 'ON: balok di puncak dinding ruangan ini menopang dak lantai di atasnya.'}
            </span>
          </div>
          <Toggle checked={r.slab_beam !== false} disabled={readOnly} label="Balok Lantai untuk Dak Di Atas Ruangan Ini" onChange={(v) => setRoom({ slab_beam: v ? undefined : false, slab_beam_off: undefined })} />
        </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Balok per sisi (ketuk untuk menghapus / memasang)</span>
            <div className="grid grid-cols-2 gap-2">
              {sides.map((s, i) => {
                const { on, can, by } = beams[i] || { on: false, can: false };
                return (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={on}
                    disabled={readOnly || !can}
                    title={by ? `Dimatikan dari ${by}` : undefined}
                    onClick={() => toggleSide(i)}
                    data-testid={`slab-beam-side-${i}`}
                    className={`flex h-9 min-w-0 items-center justify-between gap-2 rounded-control border-[1.5px] px-2.5 text-xs font-semibold disabled:opacity-60 ${on ? 'border-primary bg-primary/5 text-slate-900' : 'border-dashed border-slate-300 bg-white text-slate-500'}`}
                  >
                    <span className="shrink-0">{s}</span>
                    <span className="min-w-0 truncate font-normal">{on ? 'Ada balok' : by ? `Mati dari ${by}` : can ? 'Tanpa balok' : 'Tidak ada dinding'}</span>
                  </button>
                );
              })}
            </div>
            {someOff && <span className="text-xs text-slate-500">Balok di sisi yang dimatikan hilang walaupun dindingnya dipakai bersama ruangan lain.</span>}
          </div>
        </div>
      )}
      <RoomTileCard site={site} room={r} readOnly={readOnly} onSite={onSite} />
      <RoomWallTileCard site={site} room={r} readOnly={!!readOnly} onSave={onSite} />
      {!areaGrass(r) && <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3">
        <b className="text-xs text-slate-900">Pasangan lantai / keramik (tebal dari dak)</b>
        <div className="grid grid-cols-2 gap-2">
          <label className={lbl}>
            Jenis
            <select className={field} disabled={readOnly} value={bare ? '' : type.id} onChange={(e) => (e.target.value ? setFF({ type_id: e.target.value }) : setRoom({ floor_finish: undefined }))} data-testid="finish-type">
              {r.area && <option value="">Tanpa pasangan (rata peil)</option>}
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.t_cm} cm
                </option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            Tebal ruangan ini (cm)
            <DraftNumber
              value={bare ? 0 : ff.t_cm ?? type.t_cm}
              decimals={1}
              disabled={readOnly}
              onCommit={(v) => setFF({ t_cm: v >= 0 && v !== type.t_cm ? v : undefined })}
              className={`${field} text-right`}
              aria-label="Tebal pasangan lantai ruangan (cm)"
              data-testid="finish-t"
            />
          </label>
          <label className={lbl}>
            Miring ke sisi
            <select
              className={field}
              disabled={readOnly}
              value={ff.slope_side == null ? '' : String(ff.slope_side)}
              onChange={(e) => setFF(e.target.value === '' ? { slope_side: undefined, slope_cm: undefined } : { slope_side: Number(e.target.value), slope_cm: ff.slope_cm ?? 2 })}
              data-testid="finish-slope-side"
            >
              <option value="">Datar</option>
              {sides.map((s, i) => (
                <option key={i} value={i}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            Lebih tipis di sisi itu (cm)
            <DraftNumber
              value={ff.slope_cm ?? 0}
              decimals={1}
              disabled={readOnly || ff.slope_side == null}
              onCommit={(v) => setFF({ slope_cm: v > 0 ? v : undefined })}
              className={`${field} text-right`}
              aria-label="Selisih tebal di sisi miring (cm)"
              data-testid="finish-slope-cm"
            />
          </label>
        </div>
        <p className="text-[0.6875rem] leading-snug text-slate-500">Biasanya 5 cm dari dak sudah termasuk keramik. Miring dipakai untuk ruang luar (teras, balkon) supaya air tidak mengendap.</p>
        <button type="button" className="self-start text-xs font-semibold text-primary underline" onClick={() => setManage((v) => !v)} data-testid="finish-manage">
          {manage ? 'Tutup kelola jenis' : 'Kelola jenis tebal lantai'}
        </button>
        {manage && (
          <div className="flex flex-col gap-1.5 rounded-control bg-slate-50 p-2" data-testid="finish-types">
            {types.map((t, i) => (
              <div key={t.id} className="flex items-center gap-1.5">
                <input
                  className={`${field} h-8 flex-1`}
                  disabled={readOnly}
                  defaultValue={t.name}
                  aria-label={`Nama jenis ${i + 1}`}
                  onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && setTypes(types.map((x) => (x.id === t.id ? { ...x, name: e.target.value.trim() } : x)))}
                />
                <DraftNumber
                  value={t.t_cm}
                  decimals={1}
                  disabled={readOnly}
                  onCommit={(v) => v >= 0 && setTypes(types.map((x) => (x.id === t.id ? { ...x, t_cm: v } : x)))}
                  className={`${field} h-8 w-20 text-right`}
                  aria-label={`Tebal jenis ${i + 1} (cm)`}
                />
                <span className="text-xs text-slate-500">cm</span>
                <button
                  type="button"
                  className="grid h-8 w-8 place-items-center rounded-full text-red-600 hover:bg-red-50 disabled:opacity-30"
                  disabled={readOnly || types.length < 2}
                  onClick={() =>
                    onSite({
                      ...site,
                      floor_finish_types: types.filter((x) => x.id !== t.id),
                      rooms: site.rooms.map((x) => (x.floor_finish?.type_id === t.id ? { ...x, floor_finish: { ...x.floor_finish, type_id: undefined } } : x)),
                    })
                  }
                  aria-label={`Hapus jenis ${t.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {!readOnly && (
              <button
                type="button"
                className="inline-flex min-h-[32px] items-center gap-1 self-start rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => setTypes([...types, { id: `FF_${Date.now().toString(36)}`, name: 'Jenis baru', t_cm: 5 }])}
                data-testid="finish-add"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah jenis
              </button>
            )}
          </div>
        )}
      </div>}

      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3">
        <b className="text-xs text-slate-900">Plafon</b>
        {site.universal?.ceiling_cm != null && ceilingCanFollow(site, r) && (
          <LinkRow
            linked={linked}
            readOnly={readOnly}
            text={linked ? `Ikut Ceiling Clearance universal (${site.universal.ceiling_cm.toLocaleString('id-ID')} cm)` : 'Diatur sendiri, tidak ikut universal'}
            onChange={(v) => onSite(linkCeiling(site, r.id, v))}
            testId="ceiling-link"
          />
        )}
        <label className={`${lbl} w-48`}>
          Ceiling Clearance (cm)
          <DraftNumber
            value={ceilingCm(site, r)}
            decimals={1}
            disabled={readOnly || linked}
            onCommit={(v) => setRoom({ ceiling_cm: v > 0 ? v : undefined })}
            className={`${field} text-right`}
            aria-label="Ceiling Clearance (cm)"
            data-testid="ceiling-cm"
          />
        </label>
        {short && (
          <div className="flex flex-col gap-2 rounded-control bg-amber-50 px-2.5 py-2 text-xs text-amber-900" data-testid="ceiling-pipe-short">
            {ceilShortText(short)}
            {!readOnly && (
              <button type="button" className="min-h-[36px] self-start rounded-control border border-amber-300 bg-white px-3 font-semibold hover:bg-amber-100" onClick={() => onSite(raiseCeilings(site, [short]))} data-testid="ceiling-pipe-fix">
                Jadikan {short.need} cm
              </button>
            )}
          </div>
        )}
        <p className="text-[0.6875rem] leading-snug text-slate-500">Diukur dari bawah balok induk ke plafon. Makin tebal lantai dan makin besar Ceiling Clearance, makin rendah tinggi bersih ruangan.</p>
        <CeilingLevels site={site} room={r} readOnly={readOnly} onSite={onSite} />
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-card border border-slate-200 bg-slate-50 p-3 text-xs" data-testid="room-heights">
        <span className="text-slate-500">Tinggi dinding (s/d bawah balok)</span>
        <b className="text-right tabular-nums">{fm(H.wall)} m</b>
        <span className="text-slate-500">Tebal lantai</span>
        <b className="text-right tabular-nums">
          {cm(H.finish)} cm{H.finishLow < H.finish ? ` → ${cm(H.finishLow)} cm` : ''}
        </b>
        <span className="text-slate-500">Ceiling Clearance</span>
        <b className="text-right tabular-nums">{cm(H.ceiling)} cm</b>
        <span className="font-semibold text-slate-800">Tinggi bersih (keramik → plafon)</span>
        <b className="text-right text-sm tabular-nums text-slate-900" data-testid="room-clear-h">
          {fm(H.clear)} m
        </b>
        {H.clearLow < H.clear && (
          <>
            <span className="text-slate-500">Terendah, di level plafon yang turun</span>
            <b className={`text-right tabular-nums ${H.clearLow < 2.4 ? 'text-amber-800' : ''}`} data-testid="room-clear-low">
              {fm(H.clearLow)} m{H.clearLow < 2.4 ? ' (rendah)' : ''}
            </b>
          </>
        )}
        <span className="text-slate-500">Elevasi keramik jadi / plafon</span>
        <b className="text-right tabular-nums">
          {fmtElev(H.elevFinish)} / {fmtElev(H.elevCeiling)}
        </b>
      </div>
    </div>
  );
}
