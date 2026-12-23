'use client';
/** Batch 23: tab Finishing › Pengecatan — cat universal muka luar & dalam, dan muka yang diputus (dinding, balok tampak, dak). */
import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorName } from '@/lib/rab/rabFloors';
import { floorKey } from '@/lib/rab/rabPlan';
import { faceColor, faceOwn, faceParent, inFaces, linkFaces, outFaces, setFacePaint, setPaintIn, type PaintFace } from '@/lib/rab/rabPaintFaces';
import { normHex, PAINT_IN_DEFAULT, PAINT_OUT_DEFAULT, sidePaint } from '@/lib/rab/rabPaint';
import { mostCommon } from '@/lib/rab/rabUniversal';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { BaseFinishControls } from './BaseFinishControls';
import { ColorField } from './RoomPaintSection';
import { LinkIcon, ListHead, Master } from './UniversalControls';

type Save = (s: RabSiteModel) => void;

/** Nama muka, mis. "Dinding sisi Utara", "Balok sisi A-B", "Tepi dak sisi Timur". */
export function faceName(site: RabSiteModel, f: PaintFace): string {
  const r = site.rooms.find((x) => x.id === f.roomId);
  if (f.part === 'UNDER') return 'Bawah dak';
  const side = `sisi ${r ? roomSideLabels(r)[f.side] : f.side + 1}`;
  if (f.part === 'SLAB') return `Tepi dak ${side}`;
  // Area punya dua muka yang sama-sama tampak dari luar.
  const face = f.inner && f.group === 'OUT' ? ' (muka dalam)' : '';
  return `${f.part === 'BEAM' ? 'Balok' : 'Dinding'} ${side}${face}`;
}

/** Satu baris per muka: status, warna, dan tombol sambung/putus. */
export function PaintFaceRows({ site, faces, readOnly, onSite }: { site: RabSiteModel; faces: PaintFace[]; readOnly: boolean; onSite: Save }) {
  return (
    <div className="flex flex-col gap-2.5">
      {faces.map((f) => {
        const own = faceOwn(site, f);
        const name = faceName(site, f);
        return (
          <div key={f.key} className="flex min-w-0 flex-col gap-1" data-testid="paint-face" data-face={f.key} data-linked={!own}>
            <span className="text-xs font-semibold text-slate-600">
              {name} <span className="font-medium text-slate-500">{own ? '· sendiri' : '· ikut universal'}</span>
            </span>
            <div className="flex min-w-0 items-start gap-1.5">
              <div className="min-w-0 flex-1">
                <ColorField label={name} value={own} placeholder={faceParent(site, f)} disabled={readOnly || !own} onChange={(h) => onSite(setFacePaint(site, [f], h ?? null))} testId="paint-face-color" />
              </div>
              <LinkIcon linked={!own} disabled={readOnly} name={name} onChange={(v) => onSite(linkFaces(site, [f], v))} testId="paint-face-link" />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Daftar muka per ruangan (dibuka satu per satu). */
function FaceList({ site, faces, readOnly, onSite, testId }: { site: RabSiteModel; faces: PaintFace[]; readOnly: boolean; onSite: Save; testId: string }) {
  const [open, setOpen] = React.useState<string | null>(null);
  const free = faces.filter((f) => faceOwn(site, f));
  const groups = site.rooms.flatMap((r): { r: RabRoom; list: PaintFace[] }[] => {
    const list = faces.filter((f) => f.roomId === r.id);
    return list.length ? [{ r, list }] : [];
  });
  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <ListHead title="Muka yang dicat" free={free.length} total={faces.length} on readOnly={readOnly} onAll={() => onSite(linkFaces(site, faces, true))} />
      {groups.map(({ r, list }) => {
        const own = list.filter((f) => faceOwn(site, f));
        const on = open === r.id;
        return (
          <div key={r.id} className="rounded-control border border-slate-200 bg-white" data-testid="paint-room" data-room={r.id}>
            <div className="flex items-center gap-2 px-2 py-1.5 text-xs">
              <button type="button" className="flex min-h-[36px] min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={on} onClick={() => setOpen(on ? null : r.id)} data-testid="paint-room-open">
                <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${on ? '' : '-rotate-90'}`} />
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block truncate text-slate-900">
                    {floorName(site, floorKey(r))} · {r.name}
                  </b>
                  <span className="text-slate-500">{own.length ? `${list.length - own.length} ikut, ${own.length} sendiri` : `${list.length} muka, semua ikut`}</span>
                </span>
                <span className="flex shrink-0 gap-0.5" aria-hidden>
                  {[...new Set(list.map((f) => faceColor(site, f)))].slice(0, 4).map((c) => (
                    <span key={c} className="h-5 w-5 rounded-full border border-slate-300" style={{ background: c }} />
                  ))}
                </span>
              </button>
              <LinkIcon linked={!own.length} disabled={readOnly} name={`semua muka ${r.name}`} onChange={(v) => onSite(linkFaces(site, list, v))} testId="paint-room-link" />
            </div>
            {on && (
              <div className="border-t border-slate-100 p-2">
                <PaintFaceRows site={site} faces={list} readOnly={readOnly} onSite={onSite} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function PaintingSection({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: Save }) {
  const uni = normHex(site.universal?.paint_in);
  const outs = outFaces(site);
  const ins = inFaces(site);
  // Warna awal saat dinyalakan = warna dinding dalam yang paling banyak dipakai.
  const first = () => {
    const list = ins.filter((f) => f.part === 'WALL').map((f) => sidePaint(site.rooms.find((r) => r.id === f.roomId)!, f.side) ?? PAINT_IN_DEFAULT);
    const uniq = [...new Set(list)];
    return uniq[mostCommon(list.map((c) => uniq.indexOf(c)), -1)] ?? PAINT_IN_DEFAULT;
  };
  return (
    <div className="flex flex-col gap-3" data-testid="painting-section">
      <p className="text-xs text-slate-500">
        Warna tampil di mode 3D <b>Dicat</b>. Muka yang diputus memakai warnanya sendiri dan tidak berubah saat warna universal diganti.
      </p>
      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="uni-paint-out">
        <div className="text-xs">
          <b className="block text-sm text-slate-900">Cat muka luar bangunan</b>
          <span className="text-slate-500">Berlaku untuk dinding luar, balok, dan dak yang tampak dari luar, termasuk Area.</span>
        </div>
        <ColorField label="luar bangunan" value={site.paint_ext} placeholder={PAINT_OUT_DEFAULT} disabled={readOnly} onChange={(h) => onSave({ ...site, paint_ext: h })} testId="paint-ext" />
      </div>
      <FaceList site={site} faces={outs} readOnly={readOnly} onSite={onSave} testId="paint-out-list" />
      <Master
        title="Cat muka dalam bangunan"
        desc={uni ? 'Semua dinding dalam memakai warna ini, kecuali yang diputus. Area dan Rooftop ikut cat luar.' : 'Nyalakan untuk memberi satu warna ke dinding dalam semua ruangan.'}
        on={!!uni}
        readOnly={readOnly}
        onToggle={(v) => onSave(setPaintIn(site, v ? first() : undefined))}
        testId="uni-paint-in"
      >
        <ColorField label="dalam bangunan" value={uni} placeholder={PAINT_IN_DEFAULT} disabled={readOnly} onChange={(h) => onSave(setPaintIn(site, h ?? PAINT_IN_DEFAULT))} testId="paint-in" />
      </Master>
      {uni && <FaceList site={site} faces={ins} readOnly={readOnly} onSite={onSave} testId="paint-in-list" />}
      <div className="rounded-card border border-slate-200 bg-white p-3">
        <BaseFinishControls site={site} readOnly={readOnly} onSite={onSave} />
      </div>
    </div>
  );
}
