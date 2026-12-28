'use client';
/** Tab Finishing, Gagang/Handle Pintu: gagang universal, daftar pintu yang ikut / diputus, dan isian gagang di Edit Pintu. */
import React from 'react';
import { Ban, Check, ChevronDown } from 'lucide-react';
import type { DoorHandleKind, RabDoorHandle, RabSiteModel } from '@/types/rab';
import { floorName } from '@/lib/rab/rabFloors';
import { floorKey, type PlacedOpening } from '@/lib/rab/rabPlan';
import { HANDLE_COLORS, HANDLE_DESC, HANDLE_KINDS, HANDLE_LABEL, handleColor, handleH, handleText, oddOnSlide, parentHandle, PULL_MAX, PULL_MIN, PULL_SIZES, pullFit, pullLen } from '@/lib/rab/rabHandle';
import { commonHandle, doorHandle, doorUnits, linkDoorHandle, setDoorHandle, type DoorUnit } from '@/lib/rab/rabHandleSet';
import { boltGap } from '@/lib/rab/rab3dHandle';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { setUniversal } from '@/lib/rab/rabUniversal';
import { ColorField } from './RoomPaintSection';
import { DraftNumber } from './RabUi';
import { LinkIcon, LinkRow, ListHead, Master, small } from './UniversalControls';

const shade = (hex: string, k: number) => {
  const f = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0');
  };
  return `#${f(1)}${f(3)}${f(5)}`;
};

/** Gambar gagang dari depan (cm), tepi bebas daun di kiri. */
export function HandleIcon({ h, className, ratio = 1.33 }: { h: RabDoorHandle; className: string; /** Lebar : tinggi bidang gambarnya. */ ratio?: number }) {
  const id = React.useId();
  const c = handleColor(h);
  const line = shade(c, -0.45);
  const round = `url(#${id}r)`;
  const bar = `url(#${id}b)`;
  const tall = h.kind === 'PULL' || h.kind === 'SMART';
  const L = pullLen(h) * 100;
  const H = h.kind === 'PULL' ? Math.max(96, L + 14) : h.kind === 'SMART' ? 46 : 22;
  const W = H * ratio;
  const x = tall ? W / 2 - (h.kind === 'SMART' ? 3 : 0) : W / 2 - 4.5;
  const m = H / 2;
  const g = (boltGap(L / 100) * 100) / 2;
  const s = { stroke: line, strokeWidth: 0.6, vectorEffect: 'non-scaling-stroke' as const };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} style={{ background: '#d8c3a5' }} aria-hidden>
      <defs>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(c, 0.45)} />
          <stop offset="1" stopColor={shade(c, -0.25)} />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2={h.kind === 'PULL' ? '1' : '0'} y2={h.kind === 'PULL' ? '0' : '1'}>
          <stop offset="0" stopColor={shade(c, 0.5)} />
          <stop offset="0.5" stopColor={c} />
          <stop offset="1" stopColor={shade(c, -0.3)} />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill="#d8c3a5" />
      {[0.22, 0.5, 0.8].map((k) => (
        <path key={k} d={`M${W * k} 0V${H}`} stroke="#c7ae8b" strokeWidth={0.7} vectorEffect="non-scaling-stroke" />
      ))}
      {h.kind === 'LEVER' && (
        <>
          <circle cx={x} cy={7.5} r={2.7} fill={round} {...s} />
          <rect x={x - 1} y={6.5} width={13} height={2} rx={1} fill={bar} {...s} />
          <circle cx={x} cy={16} r={2.5} fill={round} {...s} />
          <path d={`M${x} 15.2v2`} stroke="#0c0f13" strokeWidth={0.7} strokeLinecap="round" />
        </>
      )}
      {h.kind === 'KNOB' && (
        <>
          <circle cx={W / 2} cy={m} r={5.6} fill={round} {...s} />
          <circle cx={W / 2} cy={m} r={4.4} fill={round} {...s} />
          <path d={`M${W / 2} ${m - 1.1}v2.2`} stroke="#0c0f13" strokeWidth={0.7} strokeLinecap="round" />
        </>
      )}
      {h.kind === 'PULL' && (
        <>
          {[-g, g].map((k) => (
            <rect key={k} x={x - 0.4} y={m + k - 0.9} width={4} height={1.8} fill={line} />
          ))}
          <rect x={x - 1.7} y={m - L / 2} width={3.4} height={L} rx={h.flat ? 0 : 1.7} fill={h.flat ? c : bar} {...s} />
        </>
      )}
      {h.kind === 'SMART' && (
        <>
          <rect x={x - 3.8} y={m - 19.3} width={7.6} height={38.6} rx={1.2} fill={round} {...s} />
          <rect x={x - 3.1} y={m - 18} width={6.2} height={20.5} rx={0.8} fill="#0c0f13" />
          {Array.from({ length: 12 }, (_, i) => (
            <circle key={i} cx={x + ((i % 3) - 1) * 1.8} cy={m - 13 + Math.floor(i / 3) * 3} r={0.42} fill="#cfe6ff" />
          ))}
          <circle cx={x} cy={m + 5.6} r={1.2} fill="#0c0f13" />
          <rect x={x - 1} y={m + 10} width={13} height={2.2} rx={1.1} fill={bar} {...s} />
        </>
      )}
    </svg>
  );
}

const lbl = 'flex flex-col gap-1 text-xs font-semibold text-slate-600';
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Panjang pull handle: bar geser + kotak angka + ukuran umum. Denah baru diubah saat gesernya dilepas. */
function LengthInput({ value, disabled, onChange, testId }: { value: number; disabled?: boolean; onChange: (m: number) => void; testId: string }) {
  const [drag, setDrag] = React.useState<number | null>(null);
  const ref = React.useRef<number | null>(null);
  const cur = drag ?? Math.round(value * 1000) / 10;
  const done = () => {
    if (ref.current != null && ref.current !== Math.round(value * 1000) / 10) onChange(ref.current / 100);
    ref.current = null;
    setDrag(null);
  };
  return (
    <div className={lbl}>
      <span>Panjang pull handle (cm)</span>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={PULL_MIN * 100}
          max={PULL_MAX * 100}
          step={5}
          value={cur}
          disabled={disabled}
          onChange={(e) => setDrag((ref.current = Number(e.target.value)))}
          onPointerUp={done}
          onTouchEnd={done}
          onKeyUp={done}
          onBlur={done}
          className="h-9 min-w-0 flex-1 accent-[#f5c400]"
          aria-label="Panjang pull handle (cm)"
          data-testid={`${testId}-len-bar`}
        />
        <DraftNumber value={cur} decimals={1} disabled={disabled} onCommit={(v) => v > 0 && onChange(Math.max(PULL_MIN, Math.min(PULL_MAX, v / 100)))} className={`${small} w-16`} aria-label="Panjang pull handle, angka (cm)" data-testid={`${testId}-len`} />
      </div>
      <div className="flex flex-wrap gap-1">
        {PULL_SIZES.map((v) => (
          <button key={v} type="button" disabled={disabled} onClick={() => onChange(v / 100)} className={`min-h-[32px] min-w-[2.5rem] rounded-full border px-2 text-xs font-semibold tabular-nums disabled:opacity-60 ${Math.abs(cur - v) < 0.05 ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Kartu jenis bergambar, warna, tinggi, dan panjang. `none` = boleh tanpa gagang. value kosong = belum diatur / beragam. */
export function HandleEditor({ value, none, disabled, onChange, testId }: { value?: RabDoorHandle; none?: boolean; disabled?: boolean; onChange: (h: RabDoorHandle) => void; testId: string }) {
  const on = value && value.kind !== 'NONE' ? value : null;
  const pick = (kind: DoorHandleKind | 'NONE') => onChange(kind === 'NONE' ? { kind } : { ...(on ?? {}), kind });
  const color = on ? handleColor(on) : HANDLE_COLORS[0].hex;
  return (
    <div className="flex flex-col gap-2.5" data-testid={`${testId}-editor`}>
      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Jenis gagang pintu">
        {HANDLE_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={on?.kind === k}
            disabled={disabled}
            onClick={() => pick(k)}
            className={`relative flex min-w-0 flex-col gap-1 rounded-control border-[1.5px] p-1 text-left disabled:opacity-60 ${on?.kind === k ? 'border-primary bg-primary/10' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
            data-testid={`${testId}-${k}`}
          >
            <HandleIcon h={{ kind: k, color, ...(k === 'PULL' ? { len: on?.len, flat: on?.flat } : {}) }} ratio={2.1} className="h-[4.5rem] w-full rounded-[6px]" />
            <span className="px-0.5 pb-0.5 leading-tight">
              <b className="block text-xs text-slate-900">{HANDLE_LABEL[k]}</b>
              <span className="text-[0.6875rem] text-slate-500">{HANDLE_DESC[k]}</span>
            </span>
            {on?.kind === k && (
              <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-primary text-slate-900">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>
        ))}
      </div>
      {none && (
        <button type="button" disabled={disabled} aria-pressed={value?.kind === 'NONE'} onClick={() => pick('NONE')} className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-control border-[1.5px] text-xs font-semibold disabled:opacity-60 ${value?.kind === 'NONE' ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} data-testid={`${testId}-NONE`}>
          <Ban className="h-3.5 w-3.5" /> {HANDLE_LABEL.NONE}
        </button>
      )}
      {on && (
        <>
          {on.kind === 'PULL' && (
            <>
              <LengthInput value={pullLen(on)} disabled={disabled} onChange={(len) => onChange({ ...on, len: r3(len) })} testId={testId} />
              <div className={lbl}>
                Bentuk batang
                <div className="grid grid-cols-2 gap-1.5">
                  {[false, true].map((f) => (
                    <button key={String(f)} type="button" disabled={disabled} aria-pressed={!!on.flat === f} onClick={() => onChange({ ...on, flat: f ? true : undefined })} className={`min-h-[36px] rounded-control border-[1.5px] text-xs font-semibold disabled:opacity-60 ${!!on.flat === f ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-200 bg-white text-slate-600'}`} data-testid={`${testId}-${f ? 'flat' : 'round'}`}>
                      {f ? 'Pipih' : 'Bulat'}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
          <label className={lbl}>
            Tinggi tengah gagang dari bawah daun (cm)
            <DraftNumber value={Math.round(handleH(on) * 1000) / 10} decimals={1} disabled={disabled} onCommit={(v) => v > 0 && onChange({ ...on, h: Math.max(0.4, Math.min(1.8, v / 100)) })} className={`${small} w-full`} data-testid={`${testId}-h`} />
          </label>
          <div className={lbl}>
            Warna
            <div className="flex flex-wrap gap-1.5">
              {HANDLE_COLORS.map((c) => (
                <button key={c.hex} type="button" title={c.label} aria-label={c.label} aria-pressed={color === c.hex} disabled={disabled} onClick={() => onChange({ ...on, color: c.hex })} className={`h-8 w-8 rounded-full border-2 disabled:opacity-60 ${color === c.hex ? 'border-primary ring-2 ring-primary/40' : 'border-slate-200'}`} style={{ background: c.hex }} data-testid={`${testId}-color-${c.hex.slice(1)}`} />
              ))}
            </div>
            <ColorField label="Warna gagang pintu" value={on.color} placeholder={HANDLE_COLORS[0].hex.toUpperCase()} disabled={disabled} onChange={(hex) => onChange({ ...on, color: hex })} testId={`${testId}-color`} />
          </div>
        </>
      )}
    </div>
  );
}

const short = (h: RabDoorHandle, H: number) => (h.kind === 'PULL' && pullFit(h, H) < pullLen(h) - 0.001 ? `Dipotong jadi ${Math.round(pullFit(h, H) * 100)} cm supaya muat di daun` : '');
/** Catatan kuning satu pintu; kosong = tidak ada. */
const warn = (d: Pick<DoorUnit, 'type'>, h?: RabDoorHandle) => (h ? (oddOnSlide(d.type, h) ? 'Pintu geser biasanya memakai pull handle' : short(h, d.type.height)) : '');

export function HandleSection({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: (s: RabSiteModel) => void }) {
  const [open, setOpen] = React.useState<string | null>(null);
  const uni = site.universal?.handle;
  const on = !!uni;
  const rows = doorUnits(site);
  const free = rows.filter((d) => d.place?.handle_free);
  const names = new Map(site.rooms.map((r) => [r.id, roomSideLabels(r, site)]));
  return (
    <div className="flex flex-col gap-3" data-testid="handle-section">
      <Master
        title="Gagang pintu universal"
        desc={on ? 'Semua pintu memakai gagang ini, kecuali yang diputus. Pintu garasi tidak ikut.' : 'Nyalakan untuk memasang gagang yang sama di semua pintu sekaligus.'}
        on={on}
        readOnly={readOnly}
        onToggle={(v) => onSave(setUniversal(site, { handle: v ? commonHandle(site) : undefined }))}
        testId="uni-handle"
      >
        {uni && <HandleEditor value={uni} disabled={readOnly} onChange={(h) => onSave(setUniversal(site, { handle: h }))} testId="uni-handle" />}
      </Master>
      <div className="flex flex-col gap-1.5" data-testid="uni-handle-list">
        <ListHead title="Pintu" free={free.length} total={rows.length} on={on} readOnly={readOnly} onAll={() => onSave(free.reduce((s, d) => linkDoorHandle(s, d.room.id, d, true), site))} />
        {!rows.length && <p className="text-xs text-slate-500">Belum ada pintu. Pasang di tab Bukaan & Pagar.</p>}
        {rows.map((d) => {
          const h = doorHandle(site, d);
          const linked = !!parentHandle(site, d.place);
          const note = warn(d, h);
          const side = d.room.openings?.[d.opening_idx]?.side;
          const name = `${d.type.code} ${d.room.name}`;
          const show = open === d.key;
          return (
            <div key={d.key} className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs" data-testid="uni-handle-row">
              <div className="flex items-center gap-2">
                {h ? <HandleIcon h={h} className="h-9 w-12 shrink-0 rounded-[5px]" /> : <span className="grid h-9 w-12 shrink-0 place-items-center rounded-[5px] bg-slate-100 text-slate-400"><Ban className="h-4 w-4" /></span>}
                <button type="button" className="flex min-h-[36px] min-w-0 flex-1 items-center gap-1 text-left leading-tight" onClick={() => setOpen(show ? null : d.key)} aria-expanded={show} data-testid="uni-handle-open">
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-slate-900">{d.type.code} · {d.room.name} · {floorName(site, floorKey(d.room))}</b>
                    <span className={note ? 'font-semibold text-amber-800' : 'text-slate-500'}>{note || `${handleText(h)}${side != null && names.get(d.room.id)?.[side] ? ` · ${names.get(d.room.id)![side]}` : ''}`}</span>
                  </span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${show ? 'rotate-180' : ''}`} />
                </button>
                {on && <LinkIcon testId="uni-handle-link" linked={linked} disabled={readOnly} name={`gagang ${name}`} onChange={(v) => onSave(linkDoorHandle(site, d.room.id, d, v, d.place))} />}
              </div>
              {show && (
                <>
                  {linked && <p className="text-slate-500">Mengubah gagang di sini memutus pintu ini dari universal. Pintu lain tidak berubah.</p>}
                  <HandleEditor value={h ?? (d.place?.handle_free || d.place?.handle ? { kind: 'NONE' } : undefined)} none disabled={readOnly} onChange={(v) => onSave(setDoorHandle(site, d.room.id, d, v))} testId="own-handle" />
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Isian gagang di kartu Edit Pintu (denah 2D & 3D). */
export function DoorHandleCard({ site, op, readOnly, onSave }: { site: RabSiteModel; op: PlacedOpening; readOnly: boolean; onSave: (s: RabSiteModel) => void }) {
  const [open, setOpen] = React.useState(false);
  const place = site.rooms.find((r) => r.id === op.room_id)?.openings?.[op.opening_idx]?.placements?.[op.unit_idx];
  const linked = !!parentHandle(site, place);
  const h = op.handle;
  const note = warn(op, h);
  return (
    <div className="flex flex-col gap-2 border-t border-slate-100 pt-2" data-testid="door-handle">
      <button type="button" className="flex min-h-[36px] items-center gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="door-handle-open">
        {h ? <HandleIcon h={h} className="h-9 w-12 shrink-0 rounded-[5px]" /> : <span className="grid h-9 w-12 shrink-0 place-items-center rounded-[5px] bg-slate-100 text-slate-400"><Ban className="h-4 w-4" /></span>}
        <span className="min-w-0 flex-1 leading-tight">
          <b className="block text-slate-900">Gagang pintu</b>
          <span className={note ? 'font-semibold text-amber-800' : 'text-slate-500'}>{note || handleText(h)}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          {site.universal?.handle && <LinkRow linked={linked} readOnly={readOnly} text={linked ? 'Ikut gagang universal' : 'Diatur sendiri'} onChange={(v) => onSave(linkDoorHandle(site, op.room_id, op, v, place))} testId="door-handle-link" />}
          <HandleEditor value={h ?? (place?.handle_free || place?.handle ? { kind: 'NONE' } : undefined)} none disabled={readOnly} onChange={(v) => onSave(setDoorHandle(site, op.room_id, op, v))} testId="door-handle" />
        </>
      )}
    </div>
  );
}
