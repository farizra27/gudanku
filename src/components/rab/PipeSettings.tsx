'use client';
/** Tab Finishing › Pemipaan: pipa otomatis, ukuran pipa, dan elevasi universal kran, shower, kran WC & water heater. */
import React from 'react';
import { usePipeSite } from '@/lib/rab/rabPipeWork';
import type { RabFixtureZKind, RabFurniture, RabPipePart, RabSiteModel } from '@/types/rab';
import { FIXTURE_Z, fixtureZ, parentFixtureZ } from '@/lib/rab/rabFixture';
import { furnitureName } from '@/lib/rab/rabFurnitureName';
import { FURNITURE_LABEL } from '@/lib/rab/rabFurniture';
import { floorName } from '@/lib/rab/rabFloors';
import { PIPE_SLOPE } from '@/lib/rab/rabPipeSlope';
import { NET_INCH, netInch, pipeSlope, pipeAutoOn, pipeNetOf, VALVE_Z, type NetFit } from '@/lib/rab/rabPipeNet';
import { INCH_LABEL } from '@/lib/rab/rabPlumbing';
import { patchValve, resetPipe, valveEdit } from '@/lib/rab/rabPipeShift';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { mostCommon, setUniversal } from '@/lib/rab/rabUniversal';
import { LinkIcon, ListHead, Master, small } from './UniversalControls';
import { DraftNumber } from './RabUi';

const PARTS: { k: RabPipePart; label: string; sizes: string[] }[] = [
  { k: 'SUPPLY', label: 'Sumur, pompa & tower air', sizes: ['0.75', '1', '1.5', '2'] },
  { k: 'MAIN', label: 'Induk air bersih (lebih dari satu alat)', sizes: ['0.5', '0.75', '1', '1.5'] },
  { k: 'BRANCH', label: 'Cabang air bersih (satu alat)', sizes: ['0.5', '0.75', '1'] },
  { k: 'WC', label: 'WC ke septictank & resapan', sizes: ['3', '4'] },
  { k: 'FLOOR_DRAIN', label: 'Floor drain ke got (dan gabungannya)', sizes: ['2', '3', '4'] },
  { k: 'WASTAFEL', label: 'Buangan wastafel & sink', sizes: ['1.5', '2', '3'] },
];
const KINDS: RabFixtureZKind[] = ['KRAN', 'SHOWER', 'KRAN_WC', 'WATER_HEATER'];
/** Elevasi tertinggi (cm). */
const MAX_CM = 300;
const toCm = (m: number) => Math.round(m * 1000) / 10;
const chip = (on: boolean) => `min-h-[32px] rounded-full border px-2.5 text-xs font-semibold disabled:opacity-60 ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;

/** Nyala/mati pipa otomatis (tab Finishing › Pemipaan dan panel Pemipaan). */
export function PipeAutoCard({ site, readOnly, onSave, children }: { site: RabSiteModel; readOnly: boolean; onSave: (s: RabSiteModel) => void; children?: React.ReactNode }) {
  const on = pipeAutoOn(site);
  const manual = site.plumbing?.pipes.length || 0;
  const desc = on
    ? manual
      ? `${manual} jalur pipa manual ikut dihitung di RAB. Hapus jalur yang sudah digantikan pipa otomatis supaya tidak dobel.`
      : 'Pipa tersambung sendiri ke alat dan ikut masuk RAB.'
    : manual
      ? `Mati karena proyek ini memakai ${manual} jalur pipa manual. Nyalakan untuk menyambungkan pipa otomatis.`
      : 'Nyalakan supaya pipa tersambung sendiri ke kran, shower, WC, dan titik buangan.';
  return (
    <Master title="Pipa otomatis" desc={desc} on={on} readOnly={readOnly} onToggle={(v) => onSave(setUniversal(site, { pipe_auto: v === !manual ? undefined : v }))} testId="pipe-auto">
      {children}
    </Master>
  );
}

export function PipeSettingsSection({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: (s: RabSiteModel) => void }) {
  const inch = netInch(site);
  const furn = site.furniture || [];
  const patch = (s: RabSiteModel, id: string, p: Partial<RabFurniture>): RabSiteModel => ({
    ...s,
    furniture: (s.furniture || []).map((f) => {
      if (f.id !== id) return f;
      const next = { ...f, ...p };
      if (next.z_free === undefined) delete next.z_free;
      return next;
    }),
  });
  const setInch = (k: RabPipePart, v: string) => {
    const next = { ...site.universal?.pipe_inch, [k]: v };
    if (v === NET_INCH[k]) delete next[k];
    onSave(setUniversal(site, { pipe_inch: Object.keys(next).length ? next : undefined }));
  };
  const putZ = (k: RabFixtureZKind, z: number | undefined) => {
    const next = { ...site.universal?.fix_z, [k]: z };
    if (z == null) delete next[k];
    onSave(setUniversal(site, { fix_z: Object.keys(next).length ? next : undefined }));
  };
  return (
    <div className="flex flex-col gap-4" data-testid="pipe-settings">
      <PipeAutoCard site={site} readOnly={readOnly} onSave={onSave}>
        <div className="flex flex-col gap-2.5">
          {PARTS.map(({ k, label, sizes }) => (
            <div key={k} className="flex flex-col gap-1" role="radiogroup" aria-label={`Ukuran pipa ${label}`} data-testid={`pipe-size-${k}`}>
              <span className="text-xs font-semibold text-slate-600">{label}</span>
              <div className="flex flex-wrap gap-1.5">
                {sizes.map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={inch[k] === v} disabled={readOnly} className={chip(inch[k] === v)} onClick={() => setInch(k, v)}>
                    {INCH_LABEL[v]}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            Kemiringan pipa kotor, buangan &amp; air hujan (%)
            <DraftNumber value={pipeSlope(site)} decimals={1} disabled={readOnly} onCommit={(v) => v >= 0 && onSave(setUniversal(site, { pipe_slope: Math.min(10, v) === PIPE_SLOPE ? undefined : Math.min(10, v) }))} className={`${small} w-full`} aria-label="Kemiringan pipa buangan (%)" data-testid="pipe-slope" />
            <span className="font-normal text-slate-500">2% = turun 2 cm tiap meter, dari alat ke septictank atau pembuangan.</span>
          </label>
          <p className="text-xs text-slate-500">Ukuran roof drain dan pembuangan air hujan diatur di titiknya masing-masing, panel Pemipaan.</p>
        </div>
      </PipeAutoCard>
      {pipeAutoOn(site) && <ValveSection site={site} readOnly={readOnly} onSave={onSave} />}
      {KINDS.map((k) => {
        const rows = furn.filter((f) => f.kind === k);
        const uni = site.universal?.fix_z?.[k];
        const on = uni != null;
        const free = rows.filter((f) => f.z_free);
        const label = FURNITURE_LABEL[k];
        return (
          <div key={k} className="flex flex-col gap-1.5" data-testid={`uni-fix-${k}`}>
            <Master
              title={`Elevasi ${label} universal`}
              desc={on ? 'Semua memakai elevasi ini, kecuali yang diputus.' : 'Nyalakan untuk mengatur elevasi semuanya sekaligus.'}
              on={on}
              readOnly={readOnly}
              onToggle={(v) => putZ(k, v ? mostCommon(rows.map((f) => fixtureZ(f, site)), FIXTURE_Z[k]) : undefined)}
              testId={`uni-fix-master-${k}`}
            >
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Dari lantai ruangan ke titik sambung air (cm)
                <DraftNumber value={toCm(uni ?? FIXTURE_Z[k])} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && putZ(k, Math.min(MAX_CM, v) / 100)} className={`${small} w-full`} aria-label={`Elevasi ${label} universal (cm)`} data-testid={`uni-fix-cm-${k}`} />
              </label>
            </Master>
            <ListHead title={label} free={free.length} total={rows.length} on={on} readOnly={readOnly} onAll={() => onSave(free.reduce((s, f) => patch(s, f.id, { z_free: undefined }), site))} />
            {!rows.length && <p className="text-xs text-slate-500">Belum ada {label}. Tambahkan di Finishing, tab Furniture.</p>}
            {rows.map((f) => {
              const linked = parentFixtureZ(site, f) != null;
              const name = furnitureName(site, f);
              return (
                <div key={f.id} className="flex items-center gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs" data-testid="uni-fix-row">
                  <span className="min-w-0 flex-1 leading-tight">
                    <b className="block truncate text-slate-900">{name}</b>
                    <span className="text-slate-500">{floorName(site, f.floor ?? 1)}</span>
                  </span>
                  <DraftNumber value={toCm(fixtureZ(f, site))} decimals={1} disabled={readOnly || linked} onCommit={(v) => v > 0 && onSave(patch(site, f.id, { z: Math.min(MAX_CM, v) / 100 }))} className={`${small} w-16`} aria-label={`Elevasi ${name} (cm)`} data-testid="uni-fix-row-cm" />
                  <span className="text-slate-500">cm</span>
                  {on && <LinkIcon testId="uni-fix-link" linked={linked} disabled={readOnly} name={`elevasi ${name}`} onChange={(v) => onSave(patch(site, f.id, v ? { z_free: undefined } : { z_free: true, z: fixtureZ(f, site) }))} />}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/** Elevasi universal ball valve ruangan & water heater, daftarnya, dan jumlah sisi pipa yang sudah digeser. */
function ValveSection({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: (s: RabSiteModel) => void }) {
  const net = pipeNetOf(usePipeSite(site));
  const rows = net.fits.filter((f): f is NetFit & { key: string; spot: NonNullable<NetFit['spot']> } => f.type === 'VALVE' && !!f.key && !!f.spot);
  const uni = site.universal?.valve_z;
  const on = uni != null;
  const free = rows.filter((f) => valveEdit(site, f.key)?.z_free);
  const moved = site.pipe_edits?.moves?.length || 0;
  const zMax = (v: number) => Math.min(MAX_CM, Math.max(10, v)) / 100;
  return (
    <div className="flex flex-col gap-1.5" data-testid="uni-valve">
      <Master
        title="Elevasi ball valve universal"
        desc={on ? 'Semua memakai elevasi ini, kecuali yang diputus.' : 'Nyalakan untuk mengatur elevasi semuanya sekaligus.'}
        on={on}
        readOnly={readOnly}
        onToggle={(v) => onSave(setUniversal(site, { valve_z: v ? mostCommon(rows.map((f) => f.spot.z), VALVE_Z) : undefined }))}
        testId="uni-valve-master"
      >
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
          Dari lantai ruangan ke ball valve (cm)
          <DraftNumber value={toCm(uni ?? VALVE_Z)} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && onSave(setUniversal(site, { valve_z: zMax(v) }))} className={`${small} w-full`} aria-label="Elevasi ball valve universal (cm)" data-testid="uni-valve-cm" />
        </label>
      </Master>
      <ListHead title="Ball valve" free={free.length} total={rows.length} on={on} readOnly={readOnly} onAll={() => onSave(free.reduce((s, f) => patchValve(s, f.key, { z_free: undefined }), site))} />
      {!rows.length && <p className="text-xs text-slate-500">Belum ada ball valve. Muncul sendiri di ruangan yang punya kran atau shower.</p>}
      {rows.map((f) => {
        const linked = on && !valveEdit(site, f.key)?.z_free;
        const room = site.rooms.find((r) => r.id === f.spot.room);
        return (
          <div key={f.key} className="flex items-center gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs" data-testid="uni-valve-row">
            <span className="min-w-0 flex-1 leading-tight">
              <b className="block truncate text-slate-900">{f.why}</b>
              <span className="text-slate-500">
                {floorName(site, f.floor)}
                {room ? ` · ${roomSideLabels(room, site)[f.spot.side] ?? 'dinding'}` : ''}
              </span>
            </span>
            <DraftNumber value={toCm(f.spot.z)} decimals={1} disabled={readOnly || linked} onCommit={(v) => v > 0 && onSave(patchValve(site, f.key, { z: zMax(v) }))} className={`${small} w-16`} aria-label={`Elevasi ball valve ${f.why} (cm)`} data-testid="uni-valve-row-cm" />
            <span className="text-slate-500">cm</span>
            {on && <LinkIcon testId="uni-valve-link" linked={linked} disabled={readOnly} name={`elevasi ball valve ${f.why}`} onChange={(v) => onSave(patchValve(site, f.key, v ? { z_free: undefined } : { z_free: true, z: f.spot.z }))} />}
          </div>
        );
      })}
      <p className="text-xs text-slate-500">Letak ball valve dan sisi pipa diatur dengan menyeretnya di denah saat filter Pemipaan aktif.</p>
      {moved > 0 && !readOnly && (
        <button type="button" className="min-h-[36px] rounded-control border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={() => onSave(resetPipe(site, null))} data-testid="pipe-moves-reset">
          Kembalikan {moved} sisi pipa yang digeser
        </button>
      )}
    </div>
  );
}
