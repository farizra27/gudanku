'use client';
/** Revisi 17 Des: kartu Informasi Ruangan (luas, bukaan, sisi, plester/aci/cat, plafon, furnitur, titik listrik). */
import { useMemo } from 'react';
import { X } from 'lucide-react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { roomInfo } from '@/lib/rab/rabRoomInfo';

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

export function RoomInfoCard({ site, room, onClose }: { site: RabSiteModel; room: RabRoom; onClose: () => void }) {
  const info = useMemo(() => roomInfo(site, room), [site, room]);
  const n = info.sides.length;
  const lu = info.rooftop ? 'dak' : 'lantai';
  return (
    <div className="rounded-card border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-lg" role="dialog" aria-label={`Informasi ${room.name}`} data-testid="room-info-card">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <b className="truncate text-sm text-slate-900">Informasi {room.name}</b>
        <button type="button" className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Tutup informasi ruangan">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="divide-y divide-slate-100">
        <div className="pb-1">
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
        </div>
        <div className="py-1">
          <Row label="Pintu" value={`${info.pintu} bh`} testId="info-pintu" />
          <Row label="Jendela" value={`${info.jendela} bh`} testId="info-jendela" />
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
          <Row label="Titik lampu" value={`${info.lampu} titik`} />
          <Row label="Saklar" value={`${info.saklar} titik`} />
          <Row label="Stop kontak" value={`${info.stopkontak} titik`} />
          <p className="mt-1 text-[0.625rem] leading-snug text-slate-400">Titik listrik = perkiraan (1 lampu tiap ± 9 m², 1 saklar, 2 stop kontak kecuali kamar mandi & ruang terbuka).</p>
        </div>
      </div>
    </div>
  );
}
