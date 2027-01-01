'use client';
/** Update 22 Des malam #2: tab Finishing › Lighting & Ceiling — nilai universal, daftar yang ikut / diputus, dan tombol sambungnya. */
import React from 'react';
import { Link2, Link2Off } from 'lucide-react';
import type { RabLampGroup, RabLampType, RabRoom, RabSiteModel } from '@/types/rab';
import { floorName } from '@/lib/rab/rabFloors';
import { floorKey } from '@/lib/rab/rabPlan';
import { roomHeights } from '@/lib/rab/rabFloorFinish';
import { kelvinHex, KELVIN_MAX, KELVIN_MIN, LAMP_META, LAMP_TYPES, lampCount, lampKelvin, lampWatt, WATT_MAX } from '@/lib/rab/rabLamp';
import { ceilingCanFollow, ceilingCm, elecZKind, linkCeiling, mostCommon, parentCeiling, parentElecZ, parentKelvin, parentWatt, setUniversal, type ElecZKind } from '@/lib/rab/rabUniversal';
import { LED_WATT, ledColor, ledsOf, roomLedName } from '@/lib/rab/rabLed';
import { roomLights } from '@/lib/rab/rabLights';
import { KelvinControl } from './LampLightControls';
import { AC_Z, deviceLabel, ELEC_META, withElecZ, zRange } from '@/lib/rab/rabElec';
import { patchDevice } from '@/lib/rab/rabElecEdit';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { DraftNumber, Toggle } from './RabUi';

export const small =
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

export function LinkIcon({ linked, disabled, name, onChange, group, testId = 'uni-link' }: { /** Tersambung ke grup ruangan, bukan ke nilai universal proyek. */ group?: boolean; testId?: string; linked: boolean; disabled?: boolean; name: string; onChange: (v: boolean) => void }) {
  const label = `${linked ? 'Putuskan' : 'Sambungkan'} ${name}`;
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      title={linked ? `Ikut ${group ? 'grup' : 'universal'}. Klik untuk memutuskan.` : 'Diatur sendiri. Klik untuk menyambungkan lagi.'}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-control border disabled:opacity-60 ${linked ? 'border-sky-200 bg-sky-50 text-sky-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}
      onClick={() => onChange(!linked)}
      data-testid={testId}
      data-linked={linked}
    >
      {linked ? <Link2 className="h-4 w-4" /> : <Link2Off className="h-4 w-4" />}
    </button>
  );
}

export function Master({ title, desc, on, readOnly, onToggle, children, testId }: { title: string; desc: string; on: boolean; readOnly: boolean; onToggle: (v: boolean) => void; children: React.ReactNode; testId: string }) {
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

export function ListHead({ title, free, total, on, readOnly, onAll }: { title: string; free: number; total: number; on: boolean; readOnly: boolean; onAll: () => void }) {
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

type Light = Pick<RabLampGroup, 'n' | 'kelvin' | 'kelvin_free' | 'watt' | 'watt_free'>;
type WattKey = RabLampType | 'LED';
const WATT_KEYS: WattKey[] = [...LAMP_TYPES, 'LED'];
export const wattLabel = (k: WattKey) => (k === 'LED' ? 'LED strip (per meter)' : LAMP_META[k].label);
interface LampRow {
  key: string;
  room: RabRoom;
  type: RabLampType;
  g: Light;
  topian: boolean;
  /** LED strip putih: nama & panjangnya (menggantikan jenis & jumlah titik). */
  led?: { name: string; len: number; rgb: boolean; color: string };
  put: (s: RabSiteModel, p: Partial<Pick<RabLampGroup, 'kelvin' | 'kelvin_free' | 'watt' | 'watt_free'>>) => RabSiteModel;
}

/** Semua kelompok lampu proyek: ruangan & topian. */
function lampRows(site: RabSiteModel): LampRow[] {
  return site.rooms.flatMap((room) =>
    roomLights(room).map(({ led: l, ...x }): LampRow => ({
      ...x,
      room,
      ...(l ? { led: { name: roomLedName(room, l), rgb: !!l.rgb, color: ledColor(l, site), len: ledsOf(site).find((p) => p.led.id === l.id && p.room.id === room.id)?.len ?? 0 } } : {}),
    }))
  );
}

const byFloor = (site: RabSiteModel, r: RabRoom) => `${r.name} · ${floorName(site, floorKey(r))}`;

const keyOf = (r: LampRow): WattKey => (r.led ? 'LED' : r.type);
const rowWatt = (site: Pick<RabSiteModel, 'universal'>, r: LampRow) => parentWatt(site, r.g, keyOf(r)) ?? (r.led ? r.g.watt! : lampWatt(r.g, r.type, {}));

export function LightingSection({ site, readOnly, onSave, palette }: { site: RabSiteModel; readOnly: boolean; onSave: (s: RabSiteModel) => void; palette?: React.ReactNode }) {
  const all = lampRows(site);
  // Warna LED RGB tidak memakai Kelvin, tetapi dayanya tetap bisa ikut universal.
  const white = all.filter((r) => !r.led?.rgb);
  const uni = site.universal?.kelvin;
  const watt = site.universal?.watt;
  const [on, wOn] = [uni != null, !!watt];
  const rows = wOn ? all : white;
  const free = rows.filter((r) => (on && !r.led?.rgb && r.g.kelvin_free) || (wOn && r.g.watt_free));
  const wattStart = () => Object.fromEntries(WATT_KEYS.map((k) => [k, mostCommon(all.filter((r) => keyOf(r) === k).flatMap((r) => Array<number>(lampCount(r.g)).fill(rowWatt({}, r))), k === 'LED' ? LED_WATT : lampWatt({}, k, {}))])) as Record<WattKey, number>;
  // Jenis yang dipakai di denah lebih dulu; sisanya tetap berlaku untuk lampu yang ditambahkan nanti.
  const used = new Set(all.map(keyOf));
  const [more, setMore] = React.useState(false);
  const kinds = WATT_KEYS.filter((k) => used.has(k) || more || !used.size);
  return (
    <div className="flex flex-col gap-3" data-testid="lighting-section">
      {palette}
      <Master
        title="Lighting universal"
        desc={on ? 'Semua lampu memakai temperatur warna ini, kecuali yang diputus.' : 'Nyalakan untuk mengatur temperatur warna semua lampu sekaligus.'}
        on={on}
        readOnly={readOnly}
        onToggle={(v) => onSave(setUniversal(site, { kelvin: v ? mostCommon(white.flatMap((r) => Array<number>(lampCount(r.g)).fill(lampKelvin(r.g, r.type, site))), 3000) : undefined }))}
        testId="uni-light"
      >
        <KelvinControl label="Temperatur warna semua lampu (K)" value={uni ?? 3000} disabled={readOnly} onChange={(k) => onSave(setUniversal(site, { kelvin: k }))} />
      </Master>
      <Master
        title="Watt universal"
        desc={wOn ? 'Semua lampu memakai daya jenisnya di bawah ini, kecuali yang diputus.' : 'Nyalakan untuk mengatur daya semua lampu sekaligus, per jenis lampu.'}
        on={wOn}
        readOnly={readOnly}
        onToggle={(v) => onSave(setUniversal(site, { watt: v ? wattStart() : undefined }))}
        testId="uni-watt"
      >
        <div className="flex flex-col gap-1.5">
          {kinds.map((k) => (
            <label key={k} className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <span className="min-w-0 flex-1">{wattLabel(k)}</span>
              <DraftNumber value={watt?.[k] ?? 0} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && onSave(setUniversal(site, { watt: { ...watt, [k]: Math.min(k === 'LED' ? 60 : WATT_MAX, v) } }))} className={`${small} w-20`} aria-label={`Watt universal ${wattLabel(k)}`} data-testid={`uni-watt-${k}`} />
              <span className="w-8 font-medium text-slate-500">{k === 'LED' ? 'W/m' : 'W'}</span>
            </label>
          ))}
          {used.size > 0 && used.size < WATT_KEYS.length && (
            <button type="button" className="min-h-[32px] self-start text-xs font-semibold text-sky-800 underline" onClick={() => setMore(!more)} data-testid="uni-watt-more">
              {more ? 'Sembunyikan jenis yang belum dipakai' : 'Tampilkan jenis lain'}
            </button>
          )}
        </div>
      </Master>
      <div className="flex flex-col gap-1.5" data-testid="uni-light-list">
        <ListHead title="Lampu" free={free.length} total={rows.length} on={on || wOn} readOnly={readOnly} onAll={() => onSave(free.reduce((s, r) => r.put(s, { ...(on ? { kelvin_free: undefined } : {}), ...(wOn ? { watt_free: undefined } : {}) }), site))} />
        {!rows.length && <p className="text-xs text-slate-500">Belum ada lampu. {palette ? 'Seret dari kartu di atas, atau tambahkan' : 'Tambahkan'} di Edit Ruangan, tab Kelistrikan.</p>}
        {rows.map((r) => {
          const k = lampKelvin(r.g, r.type, site);
          const w = rowWatt(site, r);
          const linked = parentKelvin(site, r.g) != null;
          const wLinked = parentWatt(site, r.g, keyOf(r)) != null;
          const name = `${r.led?.name ?? LAMP_META[r.type].label} ${r.room.name}`;
          const rgb = !!r.led?.rgb;
          return (
            <div key={r.key} className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs" data-testid="uni-light-row">
              <div className="flex items-center gap-2">
                <span className="h-4 w-4 shrink-0 rounded-full border border-slate-300" style={{ background: rgb ? r.led!.color : kelvinHex(k) }} aria-hidden />
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block truncate text-slate-900">{byFloor(site, r.room)}</b>
                  <span className="text-slate-500">{r.led ? `${r.led.name} · ${m2(r.led.len)} m` : `${LAMP_META[r.type].label}${r.topian ? ' topian' : ''} · ${lampCount(r.g)} titik`}</span>
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {!rgb && (
                  <>
                    <DraftNumber value={k} decimals={0} disabled={readOnly || linked} onCommit={(v) => onSave(r.put(site, { kelvin: Math.max(KELVIN_MIN, Math.min(KELVIN_MAX, Math.round(v))) }))} className={`${small} w-16`} aria-label={`Kelvin ${name}`} data-testid="uni-light-k" />
                    <span className="text-slate-500">K</span>
                    {on && <LinkIcon linked={linked} disabled={readOnly} name={`Kelvin ${name}`} onChange={(v) => onSave(r.put(site, v ? { kelvin_free: undefined } : { kelvin_free: true, kelvin: k }))} />}
                  </>
                )}
                <span className="flex-1" />
                <DraftNumber value={w} decimals={1} disabled={readOnly || wLinked} onCommit={(v) => v > 0 && onSave(r.put(site, { watt: Math.min(r.led ? 60 : WATT_MAX, v) }))} className={`${small} w-14`} aria-label={`Watt ${name}`} data-testid="uni-light-w" />
                <span className="text-slate-500">{r.led ? 'W/m' : 'W'}</span>
                {wOn && <LinkIcon testId="uni-watt-link" linked={wLinked} disabled={readOnly} name={`watt ${name}`} onChange={(v) => onSave(r.put(site, v ? { watt_free: undefined } : { watt_free: true, watt: w }))} />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const ELEC_KINDS: { k: ElecZKind; label: string; z: number }[] = [
  { k: 'SAKLAR', label: 'Saklar', z: ELEC_META.SAKLAR.z },
  { k: 'STOPKONTAK', label: 'Stopkontak listrik', z: ELEC_META.STOPKONTAK.z },
  { k: 'AC', label: 'Stopkontak AC', z: AC_Z },
];
/** Elevasi universal tertinggi (cm); dinding yang lebih rendah membatasi alatnya sendiri. */
const ELEC_MAX = 600;
const toCm = (m: number) => Math.round(m * 1000) / 10;

/** Tab Kelistrikan: elevasi universal saklar, stopkontak listrik & stopkontak AC (dari lantai ruangan ke titik tengah alat). */
export function ElecSection({ site, readOnly, onSave, palette }: { site: RabSiteModel; readOnly: boolean; onSave: (s: RabSiteModel) => void; palette?: React.ReactNode }) {
  const all = site.rooms.flatMap((room) => (room.elec || []).map((d) => ({ room, d: withElecZ(site, room, d) })));
  const boxes = all.filter((x) => x.d.kind === 'PANEL' || x.d.kind === 'METER');
  const put = (k: ElecZKind, z: number | undefined) => {
    const next = { ...site.universal?.elec_z, [k]: z };
    if (z == null) delete next[k];
    onSave(setUniversal(site, { elec_z: Object.keys(next).length ? next : undefined }));
  };
  return (
    <div className="flex flex-col gap-4" data-testid="elec-section">
      {palette}
      <div className="flex flex-col gap-1.5" data-testid="elec-boxes">
        <ListHead title="Rumah MCB & meteran" free={0} total={boxes.length} on={false} readOnly={readOnly} onAll={() => {}} />
        {!boxes.length && <p className="text-xs text-slate-500">Belum ada Rumah MCB atau meteran, jadi kabelnya belum tersambung.</p>}
        {boxes.map(({ room, d }) => {
          const [z0, z1] = zRange(site, room, d);
          return (
            <div key={d.id} className="flex items-center gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs" data-testid="elec-box-row">
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block truncate text-slate-900">{byFloor(site, room)}</b>
                <span className="text-slate-500">{`${deviceLabel(d)} · ${roomSideLabels(room, site)[d.side] ?? 'dinding'}${d.out ? ', luar' : ''}`}</span>
              </span>
              <DraftNumber value={toCm(d.z)} decimals={1} disabled={readOnly} onCommit={(v) => onSave(patchDevice(site, d.id, { z: Math.max(z0, Math.min(z1, v / 100)) }))} className={`${small} w-16`} aria-label={`Elevasi ${deviceLabel(d)} ${room.name} (cm)`} />
              <span className="text-slate-500">cm</span>
            </div>
          );
        })}
      </div>
      {ELEC_KINDS.map(({ k, label, z }) => {
        const rows = all.filter((x) => elecZKind(x.d) === k);
        const uni = site.universal?.elec_z?.[k];
        const on = uni != null;
        const free = rows.filter((x) => x.d.z_free);
        const low = label.toLowerCase().replace('ac', 'AC');
        return (
          <div key={k} className="flex flex-col gap-1.5" data-testid={`uni-elec-${k}`}>
            <Master
              title={`Elevasi ${low} universal`}
              desc={on ? `Semua ${low} memakai elevasi ini, kecuali yang diputus.` : `Nyalakan untuk mengatur elevasi semua ${low} sekaligus.`}
              on={on}
              readOnly={readOnly}
              onToggle={(v) => put(k, v ? mostCommon(rows.map((x) => x.d.z), z) : undefined)}
              testId={`uni-elec-master-${k}`}
            >
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Dari lantai ruangan ke tengah {low} (cm)
                <DraftNumber value={toCm(uni ?? z)} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && put(k, Math.min(ELEC_MAX, v) / 100)} className={`${small} w-full`} aria-label={`Elevasi ${low} universal (cm)`} data-testid={`uni-elec-cm-${k}`} />
              </label>
            </Master>
            <ListHead title={label} free={free.length} total={rows.length} on={on} readOnly={readOnly} onAll={() => onSave(free.reduce((s, x) => patchDevice(s, x.d.id, { z_free: undefined }), site))} />
            {!rows.length && <p className="text-xs text-slate-500">Belum ada {low}. {palette ? 'Seret dari kartu di atas, atau tambahkan' : 'Tambahkan'} di Edit Ruangan, tab Kelistrikan.</p>}
            {rows.map(({ room, d }) => {
              const linked = parentElecZ(site, d) != null;
              const name = `${deviceLabel(d)} ${room.name}`;
              const [z0, z1] = zRange(site, room, d);
              // Dinding ruangan ini lebih rendah dari elevasi universal.
              const cut = linked && Math.abs(d.z - uni!) > 0.0005;
              return (
                <div key={d.id} className="flex items-center gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs" data-testid="uni-elec-row">
                  <span className="min-w-0 flex-1 leading-tight">
                    <b className="block truncate text-slate-900">{byFloor(site, room)}</b>
                    <span className={cut ? 'font-semibold text-amber-800' : 'text-slate-500'}>{cut ? 'Dibatasi tinggi dinding' : `${deviceLabel(d)} · ${roomSideLabels(room, site)[d.side] ?? 'dinding'}${d.out ? ', luar' : ''}`}</span>
                  </span>
                  <DraftNumber value={toCm(d.z)} decimals={1} disabled={readOnly || linked} onCommit={(v) => onSave(patchDevice(site, d.id, { z: Math.max(z0, Math.min(z1, v / 100)) }))} className={`${small} w-16`} aria-label={`Elevasi ${name} (cm)`} data-testid="uni-elec-row-cm" />
                  <span className="text-slate-500">cm</span>
                  {on && <LinkIcon testId="uni-elec-link" linked={linked} disabled={readOnly} name={`elevasi ${name}`} onChange={(v) => onSave(patchDevice(site, d.id, v ? { z_free: undefined } : { z_free: true, z: d.z }))} />}
                </div>
              );
            })}
          </div>
        );
      })}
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
