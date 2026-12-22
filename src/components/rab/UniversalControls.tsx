'use client';
/** Update 22 Des malam #2: tab Finishing › Lighting & Ceiling — nilai universal, daftar yang ikut / diputus, dan tombol sambungnya. */
import React from 'react';
import { Link2, Link2Off } from 'lucide-react';
import type { RabLampGroup, RabLampType, RabRoom, RabSiteModel } from '@/types/rab';
import { floorName } from '@/lib/rab/rabFloors';
import { floorKey, patchOpeningPlacement } from '@/lib/rab/rabPlan';
import { roomHeights } from '@/lib/rab/rabFloorFinish';
import { kelvinHex, KELVIN_MAX, KELVIN_MIN, LAMP_META, lampCount, lampKelvin } from '@/lib/rab/rabLamp';
import { patchLampGroup } from '@/lib/rab/rabLampEdit';
import { ceilingCanFollow, ceilingCm, linkCeiling, mostCommon, parentCeiling, parentKelvin, setUniversal } from '@/lib/rab/rabUniversal';
import { ledKelvin, ledName, ledsOf, patchLed } from '@/lib/rab/rabLed';
import { KelvinControl } from './LampLightControls';
import { DraftNumber, Toggle } from './RabUi';

const small =
  'h-9 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-right text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
/** Tinggi bersih di bawah ini diberi peringatan (m). */
const LOW = 2.4;
/** Ceiling Clearance awal bila belum ada ruangan berplafon (cm). */
const FIRST_CEILING = 10;
const m2 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Baris status sambungan + tombol Putuskan / Sambungkan. */
export function LinkRow({ linked, readOnly, text, onChange, testId }: { linked: boolean; readOnly?: boolean; text: string; onChange: (linked: boolean) => void; testId: string }) {
  return (
    <div className={`flex items-center justify-between gap-2 rounded-control border px-2 py-1.5 text-xs ${linked ? 'border-sky-200 bg-sky-50 text-sky-900' : 'border-slate-200 bg-white text-slate-600'}`} data-testid={testId} data-linked={linked}>
      <span className="flex min-w-0 items-center gap-1.5 font-medium">
        {linked ? <Link2 className="h-4 w-4 shrink-0" /> : <Link2Off className="h-4 w-4 shrink-0" />}
        {text}
      </span>
      {!readOnly && (
        <button type="button" className="min-h-[32px] shrink-0 rounded-full border border-slate-300 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => onChange(!linked)} data-testid={`${testId}-btn`}>
          {linked ? 'Putuskan' : 'Sambungkan'}
        </button>
      )}
    </div>
  );
}

function LinkIcon({ linked, disabled, name, onChange }: { linked: boolean; disabled?: boolean; name: string; onChange: (v: boolean) => void }) {
  const label = `${linked ? 'Putuskan' : 'Sambungkan'} ${name}`;
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      title={linked ? 'Ikut universal. Klik untuk memutuskan.' : 'Diatur sendiri. Klik untuk menyambungkan lagi.'}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-control border disabled:opacity-60 ${linked ? 'border-sky-200 bg-sky-50 text-sky-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}
      onClick={() => onChange(!linked)}
      data-testid="uni-link"
      data-linked={linked}
    >
      {linked ? <Link2 className="h-4 w-4" /> : <Link2Off className="h-4 w-4" />}
    </button>
  );
}

function Master({ title, desc, on, readOnly, onToggle, children, testId }: { title: string; desc: string; on: boolean; readOnly: boolean; onToggle: (v: boolean) => void; children: React.ReactNode; testId: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid={testId}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 text-xs">
          <b className="block text-sm text-slate-900">{title}</b>
          <span className="text-slate-500">{desc}</span>
        </div>
        <Toggle checked={on} disabled={readOnly} label={title} onChange={onToggle} />
      </div>
      {on && children}
    </div>
  );
}

function ListHead({ title, free, total, on, readOnly, onAll }: { title: string; free: number; total: number; on: boolean; readOnly: boolean; onAll: () => void }) {
  return (
    <div className="flex min-h-[32px] items-center justify-between gap-2">
      <span className="text-xs font-bold text-slate-900">
        {title} <span className="font-semibold text-slate-500">· {on ? `${total - free} ikut, ${free} sendiri` : total}</span>
      </span>
      {on && free > 0 && !readOnly && (
        <button type="button" className="min-h-[32px] rounded-full border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={onAll} data-testid="uni-link-all">
          Sambungkan semua
        </button>
      )}
    </div>
  );
}

type Light = Pick<RabLampGroup, 'n' | 'kelvin' | 'kelvin_free'>;
interface LampRow {
  key: string;
  room: RabRoom;
  type: RabLampType;
  g: Light;
  topian: boolean;
  /** LED strip putih: nama & panjangnya (menggantikan jenis & jumlah titik). */
  led?: { name: string; len: number };
  put: (s: RabSiteModel, p: Partial<Pick<RabLampGroup, 'kelvin' | 'kelvin_free'>>) => RabSiteModel;
}

/** Semua kelompok lampu proyek: ruangan & topian. */
function lampRows(site: RabSiteModel): LampRow[] {
  return site.rooms.flatMap((room) => [
    ...(room.lamps || []).map((g): LampRow => ({ key: `${room.id}|${g.id}`, room, type: g.type, g, topian: false, put: (s, p) => patchLampGroup(s, room.id, g.id, p) })),
    ...(room.leds || []).filter((l) => !l.rgb).map((l): LampRow => ({ key: `${room.id}|${l.id}`, room, type: 'TL_LED', g: { n: 1, kelvin: ledKelvin(l, {}), kelvin_free: l.kelvin_free }, topian: false, led: { name: ledName(l), len: ledsOf(site).find((p) => p.led.id === l.id && p.room.id === room.id)?.len ?? 0 }, put: (s, p) => patchLed(s, room.id, l.id, p) })),
    ...(room.openings || []).flatMap((o, oi) =>
      (o.placements || []).slice(0, o.count).flatMap((pl, ui): LampRow[] => {
        const t = pl?.topian;
        const L = t?.lamp;
        if (!t || !L || !(Number(t.depth) > 0) || room.sides[o.side ?? 0] !== 'LUAR') return [];
        const put: LampRow['put'] = (s, p) => {
          const lamp = { ...L, ...p };
          (Object.keys(lamp) as (keyof typeof lamp)[]).forEach((k) => lamp[k] === undefined && delete lamp[k]);
          return patchOpeningPlacement(s, room.id, oi, ui, { topian: { ...t, lamp } });
        };
        return [{ key: `${room.id}|${oi}|${ui}`, room, type: 'DOWNLIGHT_TEMPEL', g: L, topian: true, put }];
      }),
    ),
  ]);
}

const byFloor = (site: RabSiteModel, r: RabRoom) => `${r.name} · ${floorName(site, floorKey(r))}`;

export function LightingSection({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: (s: RabSiteModel) => void }) {
  const rows = lampRows(site);
  const uni = site.universal?.kelvin;
  const on = uni != null;
  const free = rows.filter((r) => r.g.kelvin_free);
  return (
    <div className="flex flex-col gap-3" data-testid="lighting-section">
      <Master
        title="Lighting universal"
        desc={on ? 'Semua lampu memakai temperatur warna ini, kecuali yang diputus.' : 'Nyalakan untuk mengatur temperatur warna semua lampu sekaligus.'}
        on={on}
        readOnly={readOnly}
        onToggle={(v) => onSave(setUniversal(site, { kelvin: v ? mostCommon(rows.flatMap((r) => Array<number>(lampCount(r.g)).fill(lampKelvin(r.g, r.type, site))), 3000) : undefined }))}
        testId="uni-light"
      >
        <KelvinControl label="Temperatur warna semua lampu (K)" value={uni ?? 3000} disabled={readOnly} onChange={(k) => onSave(setUniversal(site, { kelvin: k }))} />
      </Master>
      <div className="flex flex-col gap-1.5" data-testid="uni-light-list">
        <ListHead title="Lampu" free={free.length} total={rows.length} on={on} readOnly={readOnly} onAll={() => onSave(free.reduce((s, r) => r.put(s, { kelvin_free: undefined }), site))} />
        {!rows.length && <p className="text-xs text-slate-500">Belum ada lampu. Tambahkan di Edit Ruangan, tab Kelistrikan.</p>}
        {rows.map((r) => {
          const k = lampKelvin(r.g, r.type, site);
          const linked = parentKelvin(site, r.g) != null;
          return (
            <div key={r.key} className="flex items-center gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs" data-testid="uni-light-row">
              <span className="h-4 w-4 shrink-0 rounded-full border border-slate-300" style={{ background: kelvinHex(k) }} aria-hidden />
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block truncate text-slate-900">{byFloor(site, r.room)}</b>
                <span className="text-slate-500">
                  {r.led ? `${r.led.name} · ${m2(r.led.len)} m` : `${LAMP_META[r.type].label}${r.topian ? ' topian' : ''} · ${lampCount(r.g)} titik`}
                </span>
              </span>
              <DraftNumber value={k} decimals={0} disabled={readOnly || linked} onCommit={(v) => onSave(r.put(site, { kelvin: Math.max(KELVIN_MIN, Math.min(KELVIN_MAX, Math.round(v))) }))} className={`${small} w-16`} aria-label={`Kelvin ${r.led?.name ?? LAMP_META[r.type].label} ${r.room.name}`} data-testid="uni-light-k" />
              <span className="text-slate-500">K</span>
              {on && <LinkIcon linked={linked} disabled={readOnly} name={`${r.led?.name ?? LAMP_META[r.type].label} ${r.room.name}`} onChange={(v) => onSave(r.put(site, v ? { kelvin_free: undefined } : { kelvin_free: true, kelvin: k }))} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CeilingSection({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: (s: RabSiteModel) => void }) {
  const rooms = site.rooms.filter((r) => ceilingCanFollow(site, r));
  const uni = site.universal?.ceiling_cm;
  const on = uni != null;
  const free = rooms.filter((r) => r.ceiling_free);
  const setRoom = (id: string, cm: number) => onSave({ ...site, rooms: site.rooms.map((r) => (r.id === id ? { ...r, ceiling_cm: cm > 0 ? cm : undefined } : r)) });
  return (
    <div className="flex flex-col gap-3" data-testid="ceiling-section">
      <Master
        title="Ceiling Clearance universal"
        desc={on ? 'Semua ruangan memakai jarak plafon ini, kecuali yang diputus. Area dan Rooftop tidak ikut.' : 'Nyalakan untuk mengatur jarak plafon semua ruangan sekaligus.'}
        on={on}
        readOnly={readOnly}
        onToggle={(v) => onSave(setUniversal(site, { ceiling_cm: v ? mostCommon(rooms.map((r) => ceilingCm(site, r)).filter((c) => c > 0), FIRST_CEILING) : undefined }))}
        testId="uni-ceiling"
      >
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
          Jarak dari bawah balok induk ke plafon (cm)
          <DraftNumber value={uni ?? 0} decimals={1} disabled={readOnly} onCommit={(v) => onSave(setUniversal(site, { ceiling_cm: Math.max(0, v) }))} className={`${small} w-full`} aria-label="Ceiling Clearance universal (cm)" data-testid="uni-ceiling-cm" />
        </label>
      </Master>
      <div className="flex flex-col gap-1.5" data-testid="uni-ceiling-list">
        <ListHead title="Ruangan" free={free.length} total={rooms.length} on={on} readOnly={readOnly} onAll={() => onSave(free.reduce((s, r) => linkCeiling(s, r.id, true), site))} />
        {rooms.map((r) => {
          const linked = parentCeiling(site, r) != null;
          const H = roomHeights(site, r);
          const low = H.clearLow < LOW;
          return (
            <div key={r.id} className="flex items-center gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs" data-testid="uni-ceiling-row">
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block truncate text-slate-900">{byFloor(site, r)}</b>
                <span className={low ? 'font-semibold text-amber-800' : 'text-slate-500'}>
                  Tinggi bersih {m2(H.clear)} m{H.clearLow < H.clear ? `, terendah ${m2(H.clearLow)} m` : ''}{low ? ' (rendah)' : ''}
                </span>
              </span>
              <DraftNumber value={ceilingCm(site, r)} decimals={1} disabled={readOnly || linked} onCommit={(v) => setRoom(r.id, v)} className={`${small} w-16`} aria-label={`Ceiling Clearance ${r.name} (cm)`} data-testid="uni-ceiling-row-cm" />
              <span className="text-slate-500">cm</span>
              {on && <LinkIcon linked={linked} disabled={readOnly} name={r.name} onChange={(v) => onSave(linkCeiling(site, r.id, v))} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
