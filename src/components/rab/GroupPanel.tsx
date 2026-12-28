'use client';
/** 27 Des: tab Grup Ruangan (buat grup, anggota, sudut, setelan bersama) dan bar mengambang saat sebuah grup dipilih. */
import React from 'react';
import { ArrowLeft, Building2, ChevronDown, ClipboardPaste, Copy, Crosshair, Group, Layers, MousePointerClick, Plus, RotateCcw, RotateCw, Settings2, Ungroup, X } from 'lucide-react';
import type { RabRoomGroup, RabSiteModel } from '@/types/rab';
import { floorName } from '@/lib/rab/rabFloors';
import { normRot } from '@/lib/rab/rabGeom';
import { groupHasRoof, groupOfRoom, groupsOf, patchGroup, rotateGroup, ungroup } from '@/lib/rab/rabGroup';
import { changeRooms, groupSetting, groupWattKeys, linkRoom, setGroupValue, setRoomValue, type GroupKey, type GroupValue } from '@/lib/rab/rabGroupSet';
import { KELVIN_CHIPS, kelvinHex } from '@/lib/rab/rabLamp';
import { normHex } from '@/lib/rab/rabPaint';
import { floorKey, floorsOf } from '@/lib/rab/rabPlan';
import { btnGhostSm, btnSecondary, DraftText } from './RabUi';
import { handleFromKey, handleKey, handleText } from '@/lib/rab/rabHandle';
import { HandleEditor } from './HandleTools';
import { LinkIcon, wattLabel } from './UniversalControls';

const card = 'flex flex-col gap-2.5 rounded-card border border-slate-200 bg-white p-3 shadow-sm';
const field =
  'h-9 min-w-0 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 placeholder:text-xs placeholder:font-medium placeholder:text-amber-700 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const iconBtn = 'grid h-9 w-9 shrink-0 place-items-center rounded-control border-[1.5px] border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4';
const h4 = 'text-xs font-bold text-slate-900';
const show = (v: number | null) => (v == null ? '' : String(Math.round(v * 10) / 10).replace('.', ','));

/** Angka yang boleh kosong: kosong = nilai ruangan-ruangannya beragam. */
function MixNumber({ value, onCommit, className = '', ...rest }: { value: number | null; onCommit: (v: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [txt, setTxt] = React.useState<string | null>(null);
  const commit = () => {
    const v = txt == null || !txt.trim() ? NaN : Number(txt.replace(',', '.'));
    if (Number.isFinite(v) && v !== value) onCommit(v);
    setTxt(null);
  };
  return (
    <input
      {...rest}
      inputMode="text"
      className={`${field} text-right ${className}`}
      value={txt ?? show(value)}
      placeholder="Beragam"
      onChange={(e) => setTxt(e.target.value.replace(/[^\d.,-]/g, ''))}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') {
          e.stopPropagation();
          setTxt(null);
        }
      }}
    />
  );
}

/** Warna: kotak pilih warna, isian hex, salin & tempel. */
function HexField({ value, label, disabled, onCommit, testId }: { value: string | null; label: string; disabled?: boolean; onCommit: (hex: string) => void; testId: string }) {
  const [txt, setTxt] = React.useState<string | null>(null);
  const [pick, setPick] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<{ t: string; bad?: boolean } | null>(null);
  const timer = React.useRef(0);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  React.useEffect(() => setPick(null), [value]);
  React.useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(null), 2500);
    return () => window.clearTimeout(t);
  }, [msg]);
  const cur = pick ?? value;
  const commit = () => {
    if (txt == null) return;
    const h = normHex(txt);
    if (txt.trim() && !h) setMsg({ t: 'Kode hex tidak sah, contoh #F4F1EA', bad: true });
    else if (h && h !== value) onCommit(h);
    setTxt(null);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cur!.toUpperCase());
      setMsg({ t: `${cur!.toUpperCase()} disalin` });
    } catch {
      setMsg({ t: 'Browser tidak mengizinkan menyalin', bad: true });
    }
  };
  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      const h = normHex(t.match(/#?[0-9a-f]{6}\b|#?[0-9a-f]{3}\b/i)?.[0] ?? t);
      if (h) onCommit(h);
      else setMsg({ t: 'Isi clipboard bukan kode warna', bad: true });
    } catch {
      setMsg({ t: 'Browser tidak mengizinkan membaca clipboard. Tempel langsung di kotak hex.', bad: true });
    }
  };
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1.5">
        <input
          type="color"
          className="h-9 w-10 shrink-0 cursor-pointer rounded-control border-[1.5px] border-slate-200 bg-white p-0.5 disabled:cursor-default disabled:opacity-60"
          value={cur ?? '#ffffff'}
          disabled={disabled}
          onChange={(e) => {
            // Selama kursor digeser di pemilih warna, denah cukup diperbarui saat berhenti sebentar.
            const h = normHex(e.target.value)!;
            setPick(h);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => onCommit(h), 250);
          }}
          aria-label={`Pilih ${label}`}
          data-testid={`${testId}-picker`}
        />
        <input
          className={`${field} w-0 flex-1 uppercase placeholder:normal-case`}
          value={txt ?? cur?.toUpperCase() ?? ''}
          placeholder="Beragam"
          disabled={disabled}
          onChange={(e) => setTxt(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
          aria-label={`Kode hex ${label}`}
          data-testid={`${testId}-hex`}
        />
        <button type="button" className={iconBtn} disabled={!cur} onClick={() => void copy()} title="Salin kode warna" aria-label={`Salin ${label}`} data-testid={`${testId}-copy`}>
          <Copy />
        </button>
        <button type="button" className={iconBtn} disabled={disabled} onClick={() => void paste()} title="Tempel kode warna" aria-label={`Tempel ${label}`} data-testid={`${testId}-paste`}>
          <ClipboardPaste />
        </button>
      </div>
      {msg && (
        <span role="status" className={`text-xs ${msg.bad ? 'text-red-700' : 'text-slate-600'}`}>
          {msg.t}
        </span>
      )}
    </div>
  );
}

function SettingRow({ site, group, k, label, unit, color, none, readOnly, onSite }: { site: RabSiteModel; group: RabRoomGroup; k: GroupKey; label: string; unit?: string; color?: boolean; /** Keterangan bila tidak ada ruangan yang memilikinya. */ none?: string; readOnly: boolean; onSite: (s: RabSiteModel) => void }) {
  const [open, setOpen] = React.useState(false);
  const st = groupSetting(site, group, k);
  const id = `grp-${k.replace('|', '-')}`;
  const n = st.rooms.length;
  const free = st.rooms.filter((r) => !r.linked);
  const put = (v: GroupValue) => onSite(setGroupValue(site, group.id, k, v));
  if (!n && none == null) return null;
  return (
    <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-2.5 first:border-t-0 first:pt-0" data-testid={id}>
      <div className="flex min-h-[28px] items-center justify-between gap-2">
        <span className="min-w-0 text-xs font-semibold text-slate-700">{label}</span>
        {n > 0 && (
          <button type="button" className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-control px-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100" onClick={() => setOpen(!open)} aria-expanded={open} data-testid={`${id}-rooms`}>
            {free.length ? `${n - free.length} ikut, ${free.length} sendiri` : `${n} ruangan`}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {!n && <span className="text-xs text-slate-500">{none}</span>}
      {n > 0 && (
        <div className="flex min-w-0 items-center gap-1.5">
          {color ? (
            <HexField value={st.value as string | null} label={`${label.toLowerCase()} grup`} disabled={readOnly || free.length === n} onCommit={put} testId={id} />
          ) : (
            <>
              {k === 'kelvin' && <span className="h-5 w-5 shrink-0 rounded-full border border-slate-300" style={{ background: st.value == null ? '#fff' : kelvinHex(Number(st.value)) }} aria-hidden />}
              <MixNumber value={st.value as number | null} disabled={readOnly || free.length === n} onCommit={put} className="w-0 flex-1" aria-label={`${label} grup`} data-testid={`${id}-input`} />
              <span className="w-8 shrink-0 text-xs text-slate-500">{unit}</span>
            </>
          )}
        </div>
      )}
      {k === 'kelvin' && n > 0 && !readOnly && (
        <div className="flex flex-wrap gap-1">
          {KELVIN_CHIPS.map((c) => (
            <button key={c.k} type="button" disabled={free.length === n} onClick={() => put(c.k)} className={`inline-flex min-h-[28px] items-center gap-1 rounded-full border px-2 text-xs font-medium ${st.value === c.k ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
              <span className="h-2.5 w-2.5 rounded-full border border-slate-300" style={{ background: kelvinHex(c.k) }} />
              {c.label}
            </button>
          ))}
        </div>
      )}
      {open && (
        <ul className="flex flex-col gap-1 rounded-control bg-slate-50 p-2" data-testid={`${id}-list`}>
          {st.rooms.map(({ room, linked, value }) => (
            <li key={room.id} className={`flex gap-1.5 text-xs ${color && !linked ? 'flex-wrap items-center' : 'items-center'}`} data-testid={`${id}-room`}>
              <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{room.name}</span>
              {color ? (
                linked && <span className="h-5 w-5 shrink-0 rounded border border-slate-300" style={{ background: (value as string | null) ?? '#fff' }} aria-hidden />
              ) : (
                <MixNumber value={value as number | null} disabled={readOnly || linked} onCommit={(v) => onSite(setRoomValue(site, room.id, k, v))} className="w-20" aria-label={`${label} ${room.name}`} data-testid={`${id}-own`} />
              )}
              <LinkIcon testId={`${id}-link`} linked={linked} disabled={readOnly} group name={`${label.toLowerCase()} ${room.name}`} onChange={(v) => onSite(linkRoom(site, group.id, k, [room.id], v))} />
              {color && !linked && (
                <span className="flex basis-full">
                  <HexField value={value as string | null} label={`${label.toLowerCase()} ${room.name}`} disabled={readOnly} onCommit={(v) => onSite(setRoomValue(site, room.id, k, v))} testId={`${id}-own`} />
                </span>
              )}
            </li>
          ))}
          {free.length > 1 && !readOnly && (
            <button type="button" className={`${btnGhostSm} self-start`} onClick={() => onSite(linkRoom(site, group.id, k, free.map((r) => r.room.id), true))}>
              Sambungkan semua
            </button>
          )}
        </ul>
      )}
    </div>
  );
}

/** Gagang semua pintu di grup. */
function HandleRow({ site, group, readOnly, onSite }: { site: RabSiteModel; group: RabRoomGroup; readOnly: boolean; onSite: (s: RabSiteModel) => void }) {
  const [open, setOpen] = React.useState(false);
  const st = groupSetting(site, group, 'handle');
  const n = st.rooms.length;
  if (!n) return null;
  const free = st.rooms.filter((r) => !r.linked);
  const of = (v: GroupValue | null) => (v == null ? undefined : (handleFromKey(String(v)) ?? undefined));
  const text = (v: GroupValue | null) => (v == null ? 'Beragam' : handleText(of(v)));
  return (
    <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-2.5" data-testid="grp-handle">
      <div className="flex min-h-[28px] items-center justify-between gap-2">
        <span className="min-w-0 text-xs font-semibold text-slate-700">Gagang pintu</span>
        <button type="button" className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-control px-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="grp-handle-rooms">
          {free.length ? `${n - free.length} ikut, ${free.length} sendiri` : `${n} ruangan`}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      <HandleEditor value={of(st.value)} none disabled={readOnly || free.length === n} onChange={(h) => onSite(setGroupValue(site, group.id, 'handle', handleKey(h)))} testId="grp-handle" />
      {st.value == null && <span className="text-xs text-amber-700">Gagang di ruangan-ruangan ini beragam.</span>}
      {open && (
        <ul className="flex flex-col gap-1 rounded-control bg-slate-50 p-2">
          {st.rooms.map(({ room, linked, value }) => (
            <li key={room.id} className="flex items-center gap-1.5 text-xs" data-testid="grp-handle-room">
              <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{room.name}</span>
              <span className="text-slate-600">{text(value)}</span>
              <LinkIcon testId="grp-handle-link" linked={linked} disabled={readOnly} group name={`gagang pintu ${room.name}`} onChange={(v) => onSite(linkRoom(site, group.id, 'handle', [room.id], v))} />
            </li>
          ))}
          {free.length > 0 && <li className="text-xs text-slate-500">Gagang ruangan yang diputus diatur per pintu di Finishing, Gagang/Handle Pintu.</li>}
        </ul>
      )}
    </div>
  );
}

const count = (site: RabSiteModel, g: RabRoomGroup) => {
  const fl = [...new Set(site.rooms.filter((r) => g.room_ids.includes(r.id)).map(floorKey))].sort((a, b) => a - b);
  return { fl, text: `${g.room_ids.length} ruangan · ${fl.map((f) => floorName(site, f)).join(', ')}` };
};

/** Setelan bersama untuk grup atau ruangan yang sedang dipilih. */
function SharedSettings({ site, group, readOnly, onSite }: { site: RabSiteModel; group: RabRoomGroup; readOnly: boolean; onSite: (s: RabSiteModel) => void }) {
  const rooms = site.rooms.filter((r) => group.room_ids.includes(r.id));
  const { fl } = count(site, group);
  const row = { site, group, readOnly, onSite };
  return (
    <section className={card} aria-label="Setelan bersama" data-testid="group-settings">
      <h4 className={h4}>Setelan bersama</h4>
      <SettingRow {...row} k="paint_in" label="Cat interior semua sisi" color />
      <SettingRow {...row} k="paint_out" label="Cat eksterior" color />
      {fl.map((f) => (
        <SettingRow key={f} {...row} k={`elev|${f}`} label={fl.length > 1 ? `Elevasi ${floorName(site, f)}` : 'Elevasi'} unit="cm" />
      ))}
      <SettingRow {...row} k="ceiling" label="Ceiling clearance" unit="cm" />
      {groupWattKeys(rooms).map((w) => (
        <SettingRow key={w} {...row} k={`watt|${w}`} label={`Watt ${w === 'LED' ? 'LED strip' : wattLabel(w)}`} unit={w === 'LED' ? 'W/m' : 'W'} />
      ))}
      <SettingRow {...row} k="kelvin" label="Temperatur lampu" unit="K" none="Belum ada lampu di ruangan-ruangan ini." />
      <SettingRow {...row} k="z|SAKLAR" label="Elevasi saklar lampu" unit="cm" none="Belum ada saklar di ruangan-ruangan ini." />
      <SettingRow {...row} k="z|STOPKONTAK" label="Elevasi stopkontak listrik" unit="cm" none="Belum ada stopkontak listrik di ruangan-ruangan ini." />
      <SettingRow {...row} k="z|AC" label="Elevasi stopkontak AC" unit="cm" none="Belum ada stopkontak AC di ruangan-ruangan ini." />
      <HandleRow {...row} />
      <SettingRow {...row} k="valve" label="Elevasi ball valve" unit="cm" none="Belum ada kran atau shower di ruangan-ruangan ini." />
    </section>
  );
}

export function AngleField({ site, group, readOnly, onSite, small }: { site: RabSiteModel; group: RabRoomGroup; readOnly: boolean; onSite: (s: RabSiteModel) => void; small?: boolean }) {
  const turn = (deg: number) => onSite(rotateGroup(site, group.id, deg));
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={iconBtn} disabled={readOnly} onClick={() => turn(-90)} title="Putar 90° ke kiri" aria-label="Putar grup 90 derajat ke kiri" data-testid="group-turn-left">
        <RotateCcw />
      </button>
      <MixNumber value={group.rot || 0} disabled={readOnly} onCommit={(v) => turn(normRot(v) - (group.rot || 0))} className={small ? 'w-16' : 'w-0 flex-1'} aria-label="Sudut grup (derajat)" data-testid={small ? 'group-bar-deg' : 'group-deg'} />
      <span className="text-sm text-slate-500">°</span>
      <button type="button" className={iconBtn} disabled={readOnly} onClick={() => turn(90)} title="Putar 90° ke kanan" aria-label="Putar grup 90 derajat ke kanan" data-testid="group-turn-right">
        <RotateCw />
      </button>
    </div>
  );
}

export function GroupPanel({ pick, site, floor, readOnly, selected, picked, picking, mobile, onSelect, onPick, onPicking, onMake, onRoom, onSite }: { /** Ruangan terpilih sebagai grup sementara (tidak disimpan). */ pick: { site: RabSiteModel; group: RabRoomGroup; onSite: (s: RabSiteModel) => void } | null; site: RabSiteModel; floor: number; readOnly: boolean; selected: string | null; /** Ruangan yang sedang dikumpulkan. */ picked: string[]; picking: boolean; mobile: boolean; onSelect: (id: string | null) => void; onPick: (ids: string[]) => void; onPicking: (on: boolean) => void; onMake: () => void; onRoom: (id: string) => void; onSite: (s: RabSiteModel) => void }) {
  const list = groupsOf(site);
  const g = list.find((x) => x.id === selected);
  const [adding, setAdding] = React.useState(false);
  React.useEffect(() => setAdding(false), [selected]);
  const name = (id: string) => site.rooms.find((r) => r.id === id)?.name ?? '';

  if (g) {
    const rooms = site.rooms.filter((r) => g.room_ids.includes(r.id));
    const { fl, text } = count(site, g);
    const outside = site.rooms.filter((r) => !g.room_ids.includes(r.id) && !r.merged_into_id);
    const row = { site, group: g, readOnly, onSite };
    return (
      <div className="flex flex-col gap-3" data-testid="group-panel">
        <button type="button" className={`${btnGhostSm} self-start`} onClick={() => onSelect(null)} data-testid="group-back">
          <ArrowLeft /> Semua grup
        </button>
        <section className={card} aria-label="Grup">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            Nama grup
            <DraftText value={g.name} disabled={readOnly} onCommit={(v) => v.trim() && onSite(patchGroup(site, g.id, { name: v.trim() }))} className={`${field} h-10 font-semibold`} data-testid="group-name" />
          </label>
          <div className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            Putar seluruh grup
            <AngleField site={site} group={g} readOnly={readOnly} onSite={onSite} />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Crosshair className="h-4 w-4 text-sky-700" /> Anchor {g.anchor ? 'diatur sendiri' : 'di tengah grup'}
            </span>
            {g.anchor && !readOnly && (
              <button type="button" className={btnGhostSm} onClick={() => onSite(patchGroup(site, g.id, { anchor: undefined }))} data-testid="group-anchor-reset">
                Ke tengah
              </button>
            )}
          </div>
          {!!g.rot && g.rot % 90 !== 0 && groupHasRoof(site, g) && <p className="rounded-control bg-amber-50 px-2 py-1.5 text-xs text-amber-900">Atap otomatis hanya tepat pada sudut kelipatan 90°. Periksa atapnya di 3D.</p>}
        </section>

        <SharedSettings {...row} />

        <section className={card} aria-label="Ruangan dalam grup">
          <h4 className={h4}>Ruangan ({rooms.length})</h4>
          <ul className="flex flex-col gap-1">
            {rooms.map((r) => (
              <li key={r.id} className="flex items-center gap-1" data-testid="group-room">
                <button type="button" className="min-h-[36px] min-w-0 flex-1 truncate rounded-control px-2 text-left text-sm font-medium text-slate-800 hover:bg-slate-50" onClick={() => onRoom(r.id)} title="Buka ruangan ini saja">
                  {r.name} {fl.length > 1 && <span className="text-xs text-slate-500">· {floorName(site, floorKey(r))}</span>}
                </button>
                {!readOnly && rooms.length > 2 && (
                  <button type="button" className="grid h-9 w-9 place-items-center rounded-control text-slate-500 hover:bg-slate-100" onClick={() => onSite(changeRooms(site, g.id, g.room_ids.filter((x) => x !== r.id)))} aria-label={`Keluarkan ${r.name} dari grup`}>
                    <X className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!readOnly && outside.length > 0 && (
            <>
              <button type="button" className={`${btnGhostSm} self-start`} onClick={() => setAdding(!adding)} aria-expanded={adding} data-testid="group-add">
                <Plus /> Tambah ruangan
              </button>
              {adding && (
                <div className="flex flex-wrap gap-1">
                  {outside.map((r) => (
                    <button key={r.id} type="button" className="min-h-[32px] rounded-full border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50" onClick={() => onSite(changeRooms(site, g.id, [...g.room_ids, r.id]))} data-testid="group-add-room">
                      {r.name} · {floorName(site, floorKey(r))}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
        {!readOnly && (
          <button
            type="button"
            className={btnSecondary}
            onClick={() => {
              onSite(ungroup(site, g.id));
              onSelect(null);
            }}
            data-testid="group-ungroup"
          >
            <Ungroup /> Lepas grup
          </button>
        )}
        <p className="text-xs text-slate-500">{text}. Setelan yang diubah langsung di ruangannya otomatis diputus dari grup.</p>
      </div>
    );
  }

  const add = (ids: string[]) => onPick([...new Set([...picked, ...ids])]);
  const free = site.rooms.filter((r) => !r.merged_into_id);
  const cards = list.map((x) => (
        <button key={x.id} type="button" className="flex items-center gap-3 rounded-card border border-slate-200 bg-white p-3 text-left shadow-sm hover:bg-slate-50" onClick={() => onSelect(x.id)} data-testid="group-card">
          <Group className="h-5 w-5 shrink-0 text-sky-700" />
          <span className="min-w-0">
            <b className="block truncate text-sm text-slate-900">{x.name}</b>
            <span className="block text-xs text-slate-500">{count(site, x).text}</span>
          </span>
        </button>
      ));
  return (
    <div className="flex flex-col gap-3" data-testid="group-panel">
      {!picked.length && cards}
      {!readOnly && (
        <section className={card} aria-label="Pilih ruangan">
          <h4 className={h4}>{picked.length ? `${picked.length} ruangan dipilih` : 'Pilih ruangan'}</h4>
          <p className="text-xs text-slate-600">{mobile ? 'Ketuk Pilih di denah, lalu ketuk ruangan-ruangannya. Ruangan terpilih langsung bisa digeser, diputar, dan diatur bersama.' : 'Shift + klik ruangan di denah, atau pakai tombol di bawah. Ruangan terpilih langsung bisa digeser, diputar, dan diatur bersama.'}</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${btnSecondary} !px-2 text-xs ${picking ? '!border-sky-600 !bg-sky-50 !text-sky-900' : ''}`} aria-pressed={picking} onClick={() => onPicking(!picking)} data-testid="group-pick">
              <MousePointerClick /> Pilih di denah
            </button>
            <button type="button" className={`${btnSecondary} !px-2 text-xs`} onClick={() => add(free.filter((r) => floorKey(r) === floor).map((r) => r.id))} data-testid="group-pick-floor">
              <Layers /> {floorName(site, floor)}
            </button>
            {floorsOf(site).length > 1 && (
              <button type="button" className={`${btnSecondary} col-span-2 !px-2 text-xs`} onClick={() => add(free.map((r) => r.id))} data-testid="group-pick-all">
                <Building2 /> Seluruh bangunan (semua lantai)
              </button>
            )}
          </div>
          {picked.length > 0 && (
            <div className="flex flex-wrap gap-1" data-testid="group-picked">
              {picked.map((id) => (
                <button key={id} type="button" className="inline-flex min-h-[32px] max-w-full items-center gap-1 rounded-full border border-sky-200 bg-sky-50 pl-2.5 pr-1.5 text-xs font-medium text-sky-900" onClick={() => onPick(picked.filter((x) => x !== id))} aria-label={`Batal pilih ${name(id)}`}>
                  <span className="truncate">{name(id)}</span>
                  <X className="h-3.5 w-3.5 shrink-0" />
                </button>
              ))}
            </div>
          )}
          {picked.some((id) => groupOfRoom(site, id)) && <p className="text-xs text-amber-800">Sebagian ruangan sudah punya grup dan akan dipindahkan ke grup baru.</p>}
          <button type="button" className={btnSecondary} disabled={picked.length < 2} onClick={onMake} data-testid="group-make">
            <Group /> {picked.length < 2 ? 'Jadikan grup (minimal 2 ruangan)' : 'Jadikan grup'}
          </button>
        </section>
      )}
      {pick && !readOnly && (
        <>
          <section className={card} aria-label="Putar ruangan terpilih" data-testid="pick-turn">
            <h4 className={h4}>Putar bersama</h4>
            <AngleField site={pick.site} group={pick.group} readOnly={readOnly} onSite={pick.onSite} />
            {!!pick.group.rot && pick.group.rot % 90 !== 0 && groupHasRoof(site, pick.group) && <p className="rounded-control bg-amber-50 px-2 py-1.5 text-xs text-amber-900">Atap otomatis hanya tepat pada sudut kelipatan 90°. Periksa atapnya di 3D.</p>}
          </section>
          <SharedSettings site={pick.site} group={pick.group} readOnly={readOnly} onSite={pick.onSite} />
          <p className="text-xs text-slate-500">Setelan langsung ditulis ke ruangan yang dipilih, tanpa membuat grup.</p>
        </>
      )}
      {picked.length > 0 && cards}
      {!list.length && readOnly && <p className="text-sm text-slate-600">Belum ada grup ruangan.</p>}
    </div>
  );
}

/** Bar mengambang di kanvas saat grup dipilih. */
export function GroupBar({ site, group, readOnly, mobile, inside, onInside, onSettings, onClose, onSite }: { site: RabSiteModel; group: RabRoomGroup; readOnly: boolean; mobile: boolean; /** Nama ruangan yang sedang diubah sendiri. */ inside: string | null; onInside: () => void; onSettings: () => void; onClose: () => void; onSite: (s: RabSiteModel) => void }) {
  return (
    <div className="absolute left-1/2 top-3 z-30 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-2 gap-y-1.5 rounded-card border border-sky-300 max-md:gap-x-1 bg-white px-2.5 py-1.5 text-xs text-slate-800 shadow-md" role="group" aria-label={`Grup ${group.name}`} data-testid="group-bar">
      <span className="flex min-w-0 max-w-[12rem] items-center gap-1.5">
        <Group className="h-4 w-4 shrink-0 text-sky-700 max-md:hidden" />
        <span className="min-w-0 leading-tight">
          <b className="block truncate text-slate-900">{group.name}</b>
          <span className="block truncate text-slate-500">{inside ? `Mengubah ${inside}` : `${group.room_ids.length} ruangan`}</span>
        </span>
      </span>
      {inside ? (
        <button type="button" className={btnGhostSm} onClick={onInside} data-testid="group-bar-back">
          <ArrowLeft /> Kembali ke grup
        </button>
      ) : (
        <>
          <AngleField site={site} group={group} readOnly={readOnly} onSite={onSite} small />
          <button type="button" className={`${btnGhostSm} max-md:!px-2`} onClick={onSettings} title="Setelan grup" aria-label="Setelan grup" data-testid="group-bar-settings">
            <Settings2 /> {!mobile && 'Setelan'}
          </button>
          {!readOnly && (
            <button
              type="button"
              className={`${btnGhostSm} max-md:!px-2`}
              onClick={() => {
                onSite(ungroup(site, group.id));
                onClose();
              }}
              title="Lepas grup (Ctrl + Shift + G)"
              aria-label="Lepas grup"
              data-testid="group-bar-ungroup"
            >
              <Ungroup /> {!mobile && 'Lepas grup'}
            </button>
          )}
        </>
      )}
      <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Tutup pilihan grup">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
