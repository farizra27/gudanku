'use client';
/** Update 22 Des: kartu pengaturan saklar, stopkontak, Rumah MCB & meteran (Edit Ruangan, kanvas DWG, halaman Edit Rumah MCB). */
import React, { useMemo } from 'react';
import { ArrowDown, ArrowUp, CircuitBoard, Plus, Trash2, X } from 'lucide-react';
import type { RabElecDevice, RabSiteModel } from '@/types/rab';
import { floorKey, placeOpenings, type Rect } from '@/lib/rab/rabPlan';
import { floorName } from '@/lib/rab/rabFloors';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { LAMP_META, lampCount } from '@/lib/rab/rabLamp';
import { deviceLabel, gangOf, MCB_META, mcbLoads, mcbTitle, panelMcbs, twoWayOf, btnName, unitOf, zRange, type PlacedElec } from '@/lib/rab/rabElec';
import { elecZKind, parentElecZ } from '@/lib/rab/rabUniversal';
import { cablesOf, NYM_SIZES, nymOf } from '@/lib/rab/rabCable';
import { pairButtons, pairNewSwitch, patchDevice, setButton, unpairButton, setGang, swapButtons } from '@/lib/rab/rabElecEdit';
import { roomLedName, roomLeds } from '@/lib/rab/rabLed';
import { DraftNumber, Toggle } from './RabUi';
import { lampChip, lampField } from './LampCards';
import { LinkRow } from './UniversalControls';

const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const iconBtn = 'grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-30';
const cm = (m: number) => Math.round(m * 1000) / 10;

export interface LampChoice {
  key: string;
  label: string;
  room: string;
  floor: number;
}

/** Semua lampu yang bisa disambung ke tombol saklar, di semua lantai. */
export function lampChoices(site: RabSiteModel, unit: number, pos: Map<string, Rect>): LampChoice[] {
  const out: LampChoice[] = [];
  const ops = site.rooms.some((r) => r.openings?.some((o) => o.placements?.some((p) => p?.topian?.lamp))) ? placeOpenings(site, pos) : [];
  for (const r of site.rooms) {
    if (unitOf(r) !== unit) continue;
    const add = (key: string, label: string) => out.push({ key, label, room: r.name, floor: floorKey(r) });
    (r.lamps || []).forEach((g, i) => {
      const n = lampCount(g);
      const nm = `${r.name} · Lampu ${i + 1} ${LAMP_META[g.type].label}`;
      add(`${r.id}|${g.id}`, n > 1 ? `${nm} (semua ${n} titik)` : nm);
      if (n > 1) for (let k = 0; k < n; k++) add(`${r.id}|${g.id}#${k}`, `${nm} titik ${k + 1}`);
    });
    roomLeds(r).forEach((l, i, all) => add(`${r.id}|${l.id}`, `${r.name} · ${roomLedName(r, l)}${all.length > 1 ? ` ${i + 1}` : ''}`));
    for (const o of ops) {
      if (o.room_id !== r.id || !o.topian?.lamp) continue;
      const g = o.topian.lamp;
      const n = lampCount(g);
      add(`${r.id}|${g.id}`, `${r.name} · Topian ${o.type.code}${n > 1 ? ` (semua ${n} titik)` : ''}`);
      if (n > 1) for (let k = 0; k < n; k++) add(`${r.id}|${g.id}#${k}`, `${r.name} · Topian ${o.type.code} titik ${k + 1}`);
    }
  }
  return out;
}

export function DeviceCard({
  site,
  p,
  pos,
  readOnly,
  onSite,
  onClose,
  onOpenPanel,
  bare,
}: {
  site: RabSiteModel;
  p: PlacedElec;
  pos: Map<string, Rect>;
  readOnly?: boolean;
  onSite: (s: RabSiteModel) => void;
  onClose?: () => void;
  onOpenPanel?: (id: string) => void;
  /** Tanpa judul & tombol hapus (di halaman Edit Rumah MCB). */
  bare?: boolean;
}) {
  const { d, room: r } = p;
  const put = (q: Partial<RabElecDevice> | null) => onSite(patchDevice(site, d.id, q));
  const names = roomSideLabels(r, site);
  const [z0, z1] = zRange(site, r, d);
  const zKind = elecZKind(d);
  const zLinked = parentElecZ(site, d) != null;
  const panel = useMemo(() => site.rooms.flatMap((x) => (x.elec || []).filter((e) => e.kind === 'PANEL' && floorKey(x) === p.floor && unitOf(x) === unitOf(r)).map((e) => ({ d: e, room: x, floor: p.floor })))[0], [site, p.floor, r]);
  const role = d.kind === 'SAKLAR' ? 'LAMPU' : d.kind === 'STOPKONTAK' ? (d.use === 'AC' ? 'AC' : 'STOPKONTAK') : null;
  const slots = panel && role ? panelMcbs(site, panel.d, panel.floor).filter((m) => m.role === role) : [];
  const auto = panel && role ? [...mcbLoads(site, panel)].find(([, v]) => v.some((x) => x.d.id === d.id))?.[0] : undefined;
  const cable = cablesOf(site).filter((c) => (d.kind === 'SAKLAR' ? c.sw === d.id || (c.kind === 'TUKAR' && c.ends.includes(d.id)) : d.kind === 'PANEL' ? c.panel === d.id : c.ends.includes(d.id)));
  // Panjang jalur per jenis NYM.
  const byNym = NYM_SIZES.flatMap((x) => {
    const len = cable.filter((c) => nymOf(c.kind) === x.size).reduce((t, c) => t + c.len, 0);
    return len > 0 ? [{ ...x, len }] : [];
  });
  return (
    <div className={`flex flex-col gap-2 ${bare ? '' : 'rounded-control bg-slate-50 p-2'}`} data-testid="elec-card" data-kind={d.kind}>
      {!bare && (
        <div className="flex items-center gap-1">
          <p className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">
            {deviceLabel(d)} <span className="font-medium text-slate-500">· {r.name}</span>
          </p>
          {!readOnly && (
            <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-red-600 hover:bg-red-50" aria-label={`Hapus ${deviceLabel(d)}`} title="Hapus" onClick={() => put(null)} data-testid="elec-del">
              <Trash2 size={16} />
            </button>
          )}
          {onClose && (
            <button type="button" className={iconBtn} aria-label="Tutup" onClick={onClose}>
              <X size={16} />
            </button>
          )}
        </div>
      )}
      {d.kind === 'PANEL' && onOpenPanel && (
        <button type="button" className="inline-flex h-10 items-center justify-center gap-2 rounded-control bg-action px-3 text-sm font-bold text-slate-900 active:brightness-95" onClick={() => onOpenPanel(d.id)} data-testid="panel-open">
          <CircuitBoard size={18} /> Edit Rumah MCB ({panelMcbs(site, d, p.floor).length} MCB)
        </button>
      )}
      {d.kind === 'SAKLAR' && <SwitchButtons site={site} d={d} unit={unitOf(r)} pos={pos} readOnly={readOnly} onSite={onSite} />}
      {d.kind === 'STOPKONTAK' && (
        <label className={lbl}>
          Untuk
          <select className={lampField} disabled={readOnly} value={d.use === 'AC' ? 'AC' : 'LISTRIK'} onChange={(e) => put({ use: e.target.value === 'AC' ? 'AC' : undefined, mcb: undefined, z: e.target.value === 'AC' && d.z < 1.8 ? Math.min(z1, 2.2) : e.target.value !== 'AC' && d.z > 1.8 ? 0.4 : d.z })} data-testid="socket-use">
            <option value="LISTRIK">Listrik biasa</option>
            <option value="AC">AC</option>
          </select>
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className={lbl}>
          Dinding
          <select className={lampField} disabled={readOnly} value={d.side} onChange={(e) => put({ side: Number(e.target.value) })} data-testid="elec-side">
            {names.map((nm, i) => (
              <option key={i} value={i} disabled={r.sides[i] === 'TERBUKA'}>
                {nm}
              </option>
            ))}
          </select>
        </label>
        <label className={lbl}>
          Muka dinding
          <select className={lampField} disabled={readOnly} value={d.out ? 'OUT' : 'IN'} onChange={(e) => put({ out: e.target.value === 'OUT' ? true : undefined })} data-testid="elec-face">
            <option value="IN">Dalam ruangan</option>
            <option value="OUT">Luar ruangan</option>
          </select>
        </label>
        <label className={lbl}>
          Jarak dari sudut (cm)
          <DraftNumber value={cm(d.off)} decimals={1} disabled={readOnly} onCommit={(v) => put({ off: Math.max(0, Math.min(p.len, v / 100)) })} className={lampField} aria-label="Jarak dari sudut (cm)" data-testid="elec-off" />
        </label>
        <label className={lbl}>
          Elevasi (cm)
          <DraftNumber value={cm(d.z)} decimals={1} disabled={readOnly || zLinked} onCommit={(v) => put({ z: Math.max(z0, Math.min(z1, v / 100)) })} className={lampField} aria-label="Elevasi dari lantai (cm)" data-testid="elec-z" />
        </label>
      </div>
      {zKind && site.universal?.elec_z?.[zKind] != null && (
        <LinkRow
          linked={zLinked}
          readOnly={readOnly}
          text={zLinked ? `Ikut elevasi universal (${cm(d.z).toLocaleString('id-ID')} cm)` : 'Elevasi diatur sendiri'}
          onChange={(v) => put(v ? { z_free: undefined } : { z_free: true, z: d.z })}
          testId="elec-z-link"
        />
      )}
      {role && slots.length > 1 && (
        <label className={lbl}>
          Disambung ke MCB
          <select className={lampField} disabled={readOnly} value={slots.some((m) => m.id === d.mcb) ? d.mcb : ''} onChange={(e) => put({ mcb: e.target.value || undefined })} data-testid="elec-mcb">
            <option value="">Otomatis ({mcbTitle(site, slots.find((m) => m.id === auto) ?? slots[0])})</option>
            {slots.map((m) => (
              <option key={m.id} value={m.id}>
                MCB {panelMcbs(site, panel!.d, p.floor).findIndex((x) => x.id === m.id) + 1} · {mcbTitle(site, m)} {MCB_META[m.role].amp}
              </option>
            ))}
          </select>
        </label>
      )}
      {byNym.length > 0 && (
        <div className="text-xs text-slate-500" data-testid="elec-cable-len">
          Jalur kabel{d.kind === 'STOPKONTAK' ? ' (bersama alat lain di MCB yang sama)' : ''}:
          {byNym.map((x) => (
            <div key={x.size}>
              {x.label} ± {x.len.toLocaleString('id-ID', { maximumFractionDigits: 1 })} m
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const BTN_DOT = ['#a87c00', '#dfa800', '#ffd23f', '#fff09a'];

function SwitchButtons({ site, d, unit, pos, readOnly, onSite }: { site: RabSiteModel; d: RabElecDevice; unit: number; pos: Map<string, Rect>; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const all = useMemo(() => lampChoices(site, unit, pos), [site, unit, pos]);
  const byKey = new Map(all.map((c) => [c.key, c]));
  const n = gangOf(d);
  const floors = [...new Set(all.map((c) => c.floor))].sort((a, b) => a - b);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-600">Isi saklar</span>
        <div className="flex rounded-full bg-slate-200/70 p-0.5" role="radiogroup" aria-label="Jumlah tombol saklar">
          {[1, 2, 3, 4].map((g) => (
            <button key={g} type="button" role="radio" aria-checked={n === g} disabled={readOnly} className={`min-h-[32px] flex-1 rounded-full text-xs font-bold ${n === g ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`} onClick={() => g !== n && onSite(setGang(site, d.id, g))} data-testid={`switch-gang-${g}`}>
              {g}
            </button>
          ))}
        </div>
      </div>
      {all.length === 0 && <p className="text-xs font-medium text-amber-800">Belum ada lampu. Tambahkan lampu dulu di bagian Lampu.</p>}
      {Array.from({ length: n }, (_, i) => {
        const keys = (d.btn?.[i] || []).filter((k) => byKey.has(k));
        return (
          <div key={i} className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-white p-2" data-testid="switch-button">
            <div className="flex items-center gap-1.5">
              <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-amber-900/40" style={{ background: BTN_DOT[i] }} aria-hidden />
              <span className="flex-1 text-xs font-bold text-slate-800">Tombol {i + 1}</span>
              {!readOnly && n > 1 && (
                <>
                  <button type="button" className={iconBtn} disabled={i === 0} aria-label={`Tukar tombol ${i + 1} ke kiri`} title="Tukar dengan tombol sebelumnya" onClick={() => onSite(swapButtons(site, d.id, i, i - 1))} data-testid="switch-up">
                    <ArrowUp size={15} />
                  </button>
                  <button type="button" className={iconBtn} disabled={i === n - 1} aria-label={`Tukar tombol ${i + 1} ke kanan`} title="Tukar dengan tombol berikutnya" onClick={() => onSite(swapButtons(site, d.id, i, i + 1))} data-testid="switch-down">
                    <ArrowDown size={15} />
                  </button>
                </>
              )}
            </div>
            {keys.map((k) => (
              <span key={k} className="flex items-center gap-1 rounded-control bg-amber-50 py-0.5 pl-2 text-xs font-medium text-slate-800" data-testid="switch-lamp">
                <span className="min-w-0 flex-1 truncate" title={byKey.get(k)!.label}>
                  {byKey.get(k)!.label}
                </span>
                {!readOnly && (
                  <button type="button" className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-amber-100" aria-label={`Lepas ${byKey.get(k)!.label}`} onClick={() => onSite(setButton(site, d.id, i, keys.filter((x) => x !== k)))} data-testid="switch-lamp-del">
                    <X size={14} />
                  </button>
                )}
              </span>
            ))}
            {!readOnly && all.length > 0 && (
              <select className={lampField} value="" onChange={(e) => e.target.value && onSite(setButton(site, d.id, i, [...keys, e.target.value]))} aria-label={`Lampu untuk tombol ${i + 1}`} data-testid="switch-pick">
                <option value="">{keys.length ? '+ lampu lain' : 'Pilih lampu…'}</option>
                {floors.map((f) => (
                  <optgroup key={f} label={floorName(site, f)}>
                    {all
                      .filter((c) => c.floor === f && !keys.includes(c.key))
                      .map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            )}
            <TwoWay site={site} d={d} i={i} unit={unit} readOnly={readOnly} onSite={onSite} />
          </div>
        );
      })}
    </div>
  );
}

/** Two-way (saklar tukar): lampu tombol ini juga bisa dinyalakan & dimatikan dari satu tombol di saklar lain. */
function TwoWay({ site, d, i, unit, readOnly, onSite }: { site: RabSiteModel; d: RabElecDevice; i: number; unit: number; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const mate = twoWayOf(site, d, i);
  const [open, setOpen] = React.useState(false);
  const on = !!mate || open;
  if (readOnly && !mate) return null;
  const rooms = site.rooms.filter((r) => unitOf(r) === unit && r.sides.some((s) => s !== 'TERBUKA'));
  const others = rooms.flatMap((room) => (room.elec || []).filter((x) => x.kind === 'SAKLAR' && x.id !== d.id).flatMap((x) => Array.from({ length: gangOf(x) }, (_, k) => ({ d: x, room, i: k })))).filter((b) => !twoWayOf(site, b.d, b.i));
  const floors = [...new Set(rooms.map((r) => floorKey(r)))].sort((a, b) => a - b);
  const pick = (v: string) => {
    const [kind, id, k] = v.split('|');
    if (!id) return;
    setOpen(false);
    onSite(kind === 'N' ? pairNewSwitch(site, d.id, i, id) : pairButtons(site, d.id, i, id, Number(k)));
  };
  return (
    <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-1.5" data-testid="switch-two">
      <label className="flex min-h-[32px] items-center justify-between gap-2 text-xs font-semibold text-slate-700">
        <span>
          Two-way <span className="font-medium text-slate-500">· ON/OFF dari 2 saklar</span>
        </span>
        <Toggle checked={on} disabled={readOnly} label={`Two-way tombol ${i + 1}`} onChange={(v) => (v ? setOpen(true) : mate ? onSite(unpairButton(site, d.id, i)) : setOpen(false))} />
      </label>
      {mate && (
        <p className="rounded-control bg-sky-50 px-2 py-1.5 text-xs font-medium text-sky-900" data-testid="switch-mate">
          Berpasangan dengan {btnName(mate)} ({floorName(site, mate.floor)})
        </p>
      )}
      {!mate && open && (
        <select className={lampField} value="" onChange={(e) => pick(e.target.value)} aria-label={`Saklar pasangan tombol ${i + 1}`} data-testid="switch-mate-pick">
          <option value="">Pilih saklar kedua…</option>
          {others.length > 0 && (
            <optgroup label="Saklar yang sudah ada">
              {others.map((b) => (
                <option key={`${b.d.id}${b.i}`} value={`E|${b.d.id}|${b.i}`}>
                  {btnName(b)}
                  {b.d.btn?.[b.i]?.length ? '' : ' (kosong)'}
                </option>
              ))}
            </optgroup>
          )}
          {floors.map((f) => (
            <optgroup key={f} label={`Saklar baru di ${floorName(site, f)}`}>
              {rooms
                .filter((r) => floorKey(r) === f)
                .map((r) => (
                  <option key={r.id} value={`N|${r.id}`}>
                    + {r.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      )}
    </div>
  );
}

export function AddElecButtons({ onAdd, hasPanel, hasMeter }: { onAdd: (kind: RabElecDevice['kind'], use?: 'AC') => void; hasPanel: boolean; hasMeter: boolean }) {
  const list: { k: RabElecDevice['kind']; use?: 'AC'; label: string; off?: string }[] = [
    { k: 'SAKLAR', label: 'Saklar' },
    { k: 'STOPKONTAK', label: 'Stopkontak listrik' },
    { k: 'STOPKONTAK', use: 'AC', label: 'Stopkontak AC' },
    { k: 'PANEL', label: 'Rumah MCB', off: hasPanel ? 'Lantai ini sudah punya Rumah MCB' : undefined },
    { k: 'METER', label: 'Meteran listrik', off: hasMeter ? 'Meteran sudah dipasang' : undefined },
  ];
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((x) => (
        <button key={x.label} type="button" className={lampChip} disabled={!!x.off} title={x.off} onClick={() => onAdd(x.k, x.use)} data-testid={`elec-add-${x.k}${x.use ? '-AC' : ''}`}>
          <Plus /> {x.label}
        </button>
      ))}
    </div>
  );
}
