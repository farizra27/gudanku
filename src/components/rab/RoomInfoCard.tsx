'use client';
/** Revisi 17 Des: kartu Informasi Ruangan (luas, bukaan, sisi, plester/aci/cat, plafon, furnitur). Update 22 Des: P × L × T, ukuran pintu & jendela, saklar, stopkontak, lampu & sambungannya. */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { roomInfo } from '@/lib/rab/rabRoomInfo';
import { roomWallNeed } from '@/lib/rab/rabMaterialNeeds';
import { WALL_MAT } from '@/lib/rab/rabWallMat';

const f2 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const SIDE_CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function Row({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5">
      <span className="text-slate-500">{label}</span>
      <b className="text-right tabular-nums text-slate-900" data-testid={testId}>
        {value}
      </b>
    </div>
  );
}

/** Baris rincian di bawah satu Row. */
function Sub({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5 pl-2 text-[0.6875rem]" data-testid={testId}>
      <span className="min-w-0 text-slate-500">{label}</span>
      <span className="shrink-0 text-right tabular-nums text-slate-700">{value}</span>
    </div>
  );
}

export function RoomInfoCard({ site, room, onClose }: { site: RabSiteModel; room: RabRoom; onClose: () => void }) {
  const info = useMemo(() => roomInfo(site, room), [site, room]);
  const bata = useMemo(() => roomWallNeed(site, room), [site, room]);
  const n = info.sides.length;
  const lu = info.rooftop ? 'dak' : 'lantai';
  const e = info.listrik;
  const anyEst = info.est.lampu || info.est.saklar || info.est.stopkontak;
  const sizes = (kind: 'PINTU' | 'JENDELA') =>
    info.bukaan
      .filter((b) => b.kind === kind)
      .map((b, i) => <Sub key={`${b.code}-${i}`} label={b.name && b.name !== b.code ? `${b.code} ${b.name}` : b.code} value={`${f2(b.w)} × ${f2(b.h)} m · ${b.n} bh`} testId={`info-size-${kind}`} />);
  return (
    <div className="max-h-[inherit] overflow-y-auto overscroll-contain rounded-card border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-lg" role="dialog" aria-label={`Informasi ${room.name}`} data-testid="room-info-card">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <b className="truncate text-sm text-slate-900">Informasi {room.name}</b>
        <button type="button" className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Tutup informasi ruangan">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="divide-y divide-slate-100">
        <div className="pb-1">
          <Row label={info.size.free ? 'P × L × T (terluar)' : 'P × L × T'} value={`${f2(info.size.p)} × ${f2(info.size.l)} × ${f2(info.size.t)} m`} testId="info-pxlxt" />
          {info.inner && <Row label="P × L bagian dalam" value={`${f2(info.inner.p)} × ${f2(info.inner.l)} m`} testId="info-inner" />}
          {info.hasVoid ? (
            <>
              <Row label={`Luas ${lu} (sebelum void)`} value={`${f2(info.luasKotor)} m²`} testId="info-luas-kotor" />
              <Row label={`Luas ${lu} (sesudah void)`} value={`${f2(info.luasBersih)} m²`} testId="info-luas" />
            </>
          ) : (
            <Row label={`Luas ${lu}`} value={`${f2(info.luasBersih)} m²`} testId="info-luas" />
          )}
          {info.rooftop ? null : (
            <>
              <Row label="Luas plafon" value={`${f2(info.plafon)} m²`} />
              <Row label="Tinggi bersih" value={`${f2(info.tinggiBersih)} m`} testId="info-tinggi-bersih" />
            </>
          )}
          <Row label="Plester / aci / cat" value={`${f2(info.plester)} m²`} testId="info-plester" />
          {bata.m2 > 0 && !room.area && (
            <>
              <Row label="Pasangan dinding" value={`${f2(bata.m2)} m²`} testId="info-bata-m2" />
              <Row label={WALL_MAT[bata.mat].label} value={`± ${bata.pcs.toLocaleString('id-ID')} buah`} testId="info-bata-pcs" />
            </>
          )}
        </div>
        <div className="py-1">
          <Row label="Pintu" value={`${info.pintu} bh`} testId="info-pintu" />
          {sizes('PINTU')}
          <Row label="Jendela" value={`${info.jendela} bh`} testId="info-jendela" />
          {sizes('JENDELA')}
          <Row label="Furnitur" value={`${info.furnitur} bh`} testId="info-furnitur" />
        </div>
        {n !== 4 && (
          <div className="py-1" data-testid="info-sides">
            <div className="mb-0.5 text-slate-500">Panjang sisi ({n} sisi)</div>
            <div className="grid grid-cols-2 gap-x-3">
              {info.sides.map((L, i) => (
                <Row key={i} label={`${SIDE_CH[i] ?? i + 1}–${SIDE_CH[(i + 1) % n] ?? ((i + 1) % n) + 1}`} value={`${f2(L)} m`} />
              ))}
            </div>
          </div>
        )}
        <div className="pt-1">
          <Row label="Lampu" value={`${info.lampu} titik${info.est.lampu ? ' *' : ''}`} testId="info-lampu" />
          {e.lamps.map((l, i) => (
            <div key={i} className="py-0.5 pl-2 text-[0.6875rem]" data-testid="info-lamp-row">
              <div className="text-slate-700">
                {l.label} × {l.n}
              </div>
              <div className={l.via.length ? 'text-slate-500' : 'text-amber-700'}>{l.via.length ? l.via.join(', ') : 'Belum tersambung ke saklar'}</div>
            </div>
          ))}
          <Row label="Saklar" value={`${info.saklar} bh${info.est.saklar ? ' *' : ''}`} testId="info-saklar" />
          {e.switches.map((s, i) => (
            <div key={s.id} className="py-0.5 pl-2 text-[0.6875rem]" data-testid="info-switch-row">
              <div className="text-slate-700">
                {e.switches.length > 1 ? `Saklar ${i + 1}: ` : ''}
                {s.gang} tombol
              </div>
              {s.buttons.map((b, k) => (
                <div key={k} className={b ? 'text-slate-500' : 'text-amber-700'}>
                  {k + 1}. {b || 'belum disambung'}
                </div>
              ))}
            </div>
          ))}
          <Row label="Stopkontak listrik" value={`${info.stopkontak} bh${info.est.stopkontak ? ' *' : ''}`} testId="info-stopkontak" />
          <Row label="Stopkontak AC" value={`${e.ac} bh`} testId="info-ac" />
          {anyEst && <p className="mt-1 text-[0.6875rem] leading-snug text-slate-500">* Perkiraan, karena belum digambar di tab Kelistrikan.</p>}
        </div>
      </div>
    </div>
  );
}

/** Tempat kartu di kanvas 2D: di bawah tombol mengambang, digeser naik bila tidak muat supaya seluruh isinya terjangkau. */
export function RoomInfoFloat({ left, top, children }: { left: number; top: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ top: number; max: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.offsetParent as HTMLElement | null;
    if (!el || !box) return;
    const place = () => {
      const max = Math.max(160, box.clientHeight - 16);
      const t = Math.max(8, Math.min(top, box.clientHeight - Math.min(el.scrollHeight, max) - 8));
      setFit((f) => (f && Math.abs(f.top - t) < 1 && f.max === max ? f : { top: t, max }));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    ro.observe(box);
    return () => ro.disconnect();
  }, [top]);
  return (
    <div ref={ref} className="absolute z-20 w-[min(17rem,70%)]" style={{ left, top: fit?.top ?? top, maxHeight: fit?.max }} onWheel={(e) => e.stopPropagation()} data-testid="room-info-wrap">
      {children}
    </div>
  );
}
