'use client';
/**
 * Batch 22: kartu "Keramik lantai" di Edit Ruangan › Lantai & Plafon — ukuran, warna, pola & arah, isi per dus.
 * Dipakai tekstur 3D (Hidden Line, Realistis, Super Realistis) dan hitungan dus & sisa potongan di RAB.
 */
import React from 'react';
import { Home } from 'lucide-react';
import type { MasterMaterialSpec, RabFloorTile, RabRoom, RabSiteModel } from '@/types/rab';
import { hasFloorTiles, countTiles, roomTile, TILE_COLOR, TILE_KIND_LABEL, TILE_PATTERN_LABEL, TILE_PRESETS, tileBuyText, tileLabel, tileProducts, tileRoom, tileSizeText, tileSpare } from '@/lib/rab/rabFloorTile';
import { activeVersion, effectiveCm, useMaterialSpecs } from '@/lib/rab/materialSpecs';
import { layoutSite } from '@/lib/rab/rabPlan';
import { roomQty, unitCount } from '@/lib/rab/rabRooms';
import { ColorField } from './RoomPaintSection';
import { DraftNumber, Toggle } from './RabUi';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

const presetKey = (t: RabFloorTile) => `${t.kind}|${tileSizeText(t)}`;

/** Produk Master Spesifikasi Material (BIJI) → keramik ruangan. */
function fromSpec(s: MasterMaterialSpec): RabFloorTile | null {
  const v = activeVersion(s);
  const e = v ? effectiveCm(v) : null;
  if (!v || !e || !e.p || !e.l) return null;
  return { kind: /granit|homogen|porcelain/i.test(s.name) ? 'GRANIT' : 'KERAMIK', p_cm: e.p, l_cm: e.l, spec_id: s.spec_id, name: s.name, ...(Number(v.pcs_per_pack) > 0 ? { pack: Number(v.pcs_per_pack) } : {}) };
}

export function RoomTileCard({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const specs = useMaterialSpecs();
  const products = React.useMemo(() => specs.filter((s) => s.calc === 'BIJI' && s.group === 'FINISHING' && !s.is_archived).flatMap((s) => { const t = fromSpec(s); return t ? [t] : []; }), [specs]);
  const own = r.floor_tile;
  const t = roomTile(site, r);
  const count = React.useMemo(() => (t ? countTiles(site, r, t, layoutSite(site).get(r.id), roomQty(r, site).LANTAI) : null), [site, r, t]);
  const total = React.useMemo(() => tileProducts(site, (x) => roomQty(x, site).LANTAI, (x) => unitCount(site.unit_types, x.unit_type_id)).find((p) => p.rooms.some((x) => x.id === r.id)), [site, r.id]);
  if (!tileRoom(site, r)) return null;

  const setOwn = (next?: RabFloorTile) =>
    onSite({ ...site, rooms: site.rooms.map((x) => { if (x.id !== r.id) return x; const { floor_tile: _, ...rest } = x; return next ? { ...rest, floor_tile: next } : rest; }) });
  /** Mengubah keramik yang sedang tampil: milik ruangan, atau salinannya bila ruangan masih ikut keramik rumah. */
  const patch = (p: Partial<RabFloorTile>) => {
    if (!t) return;
    const next: RabFloorTile = { ...t, ...p };
    (Object.keys(next) as (keyof RabFloorTile)[]).forEach((k) => next[k] === undefined && delete next[k]);
    setOwn(next);
  };
  const cur = !own ? '' : own.spec_id ? `spec:${own.spec_id}` : TILE_PRESETS.some((p) => presetKey(p) === presetKey(own)) ? presetKey(own) : 'custom';
  const pick = (v: string) => {
    if (!v) return setOwn();
    // Warna, pola & arah yang sudah dipilih tetap dipakai saat ukuran diganti.
    const look: Partial<RabFloorTile> = t ? { ...(t.color ? { color: t.color } : {}), ...(t.pattern ? { pattern: t.pattern } : {}), ...(t.turn ? { turn: true } : {}) } : {};
    if (v === 'custom') return setOwn({ kind: t?.kind ?? 'KERAMIK', p_cm: t?.p_cm ?? 60, l_cm: t?.l_cm ?? 60, ...(t?.pack ? { pack: t.pack } : {}), ...look });
    const base = v.startsWith('spec:') ? products.find((p) => p.spec_id === v.slice(5)) : TILE_PRESETS.find((p) => presetKey(p) === v);
    if (base) setOwn({ ...base, ...look });
  };
  const isHome = !!site.floor_tile && !own;
  const square = t ? Math.abs(t.p_cm - t.l_cm) < 0.01 : true;
  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="room-tile">
      <b className="text-xs text-slate-900">Keramik lantai {r.name}</b>
      <label className={lbl}>
        Jenis & ukuran
        <select className={field} disabled={readOnly} value={cur} onChange={(e) => pick(e.target.value)} data-testid="tile-pick">
          <option value="">{site.floor_tile ? `Ikut keramik rumah (${tileLabel(site.floor_tile)})` : 'Belum diatur (dihitung 60×60)'}</option>
          <optgroup label="Ukuran umum">
            {TILE_PRESETS.map((p) => (
              <option key={presetKey(p)} value={presetKey(p)}>
                {tileLabel(p)} cm
              </option>
            ))}
          </optgroup>
          {products.length > 0 && (
            <optgroup label="Master Spesifikasi Material">
              {products.map((p) => (
                <option key={p.spec_id} value={`spec:${p.spec_id}`}>
                  {tileLabel(p)}
                </option>
              ))}
            </optgroup>
          )}
          {own?.spec_id && !products.some((p) => p.spec_id === own.spec_id) && <option value={`spec:${own.spec_id}`}>{tileLabel(own)}</option>}
          <option value="custom">Ukuran lain…</option>
        </select>
      </label>
      {t && (
        <>
          {cur === 'custom' && (
            <div className="grid grid-cols-3 gap-2">
              <label className={lbl}>
                Bahan
                <select className={field} disabled={readOnly} value={t.kind} onChange={(e) => patch({ kind: e.target.value as RabFloorTile['kind'] })} data-testid="tile-kind">
                  {(Object.keys(TILE_KIND_LABEL) as RabFloorTile['kind'][]).map((k) => (
                    <option key={k} value={k}>
                      {TILE_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              {(['p_cm', 'l_cm'] as const).map((k) => (
                <label key={k} className={lbl}>
                  {k === 'p_cm' ? 'Sisi 1 (cm)' : 'Sisi 2 (cm)'}
                  <DraftNumber value={t[k]} decimals={1} disabled={readOnly} onCommit={(v) => v >= 5 && v <= 300 && patch({ [k]: v })} className={`${field} text-right`} aria-label={`Ukuran keramik ${k === 'p_cm' ? 'sisi 1' : 'sisi 2'} (cm)`} data-testid={`tile-${k}`} />
                </label>
              ))}
            </div>
          )}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Warna</span>
            <ColorField label="keramik lantai" value={t.color} placeholder={TILE_COLOR} disabled={readOnly} onChange={(h) => patch({ color: h })} testId="tile-color" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              Pola pasang
              <select className={field} disabled={readOnly} value={t.pattern ?? 'LURUS'} onChange={(e) => patch({ pattern: e.target.value === 'LURUS' ? undefined : (e.target.value as RabFloorTile['pattern']) })} data-testid="tile-pattern">
                {(Object.keys(TILE_PATTERN_LABEL) as NonNullable<RabFloorTile['pattern']>[]).map((k) => (
                  <option key={k} value={k}>
                    {TILE_PATTERN_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Isi per dus (keping)
              <DraftNumber value={t.pack ?? 0} decimals={0} disabled={readOnly} onCommit={(v) => patch({ pack: v > 0 ? Math.round(v) : undefined })} className={`${field} text-right`} aria-label="Isi per dus (keping)" data-testid="tile-pack" />
            </label>
          </div>
          {(!square || t.pattern === 'BATA') && (
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-semibold text-slate-600">Putar arah pasang 90°</span>
              <Toggle checked={!!t.turn} disabled={readOnly} label="Putar arah pasang 90°" onChange={(v) => patch({ turn: v || undefined })} />
            </div>
          )}
          {count && count.pcs > 0 && (
            <div className="rounded-control bg-slate-50 p-2 text-xs text-slate-600" data-testid="tile-count">
              <b className="text-slate-900">
                {f2(count.pcs)} keping
              </b>{' '}
              untuk {f2(count.m2)} m²: {f2(count.full)} utuh, {f2(count.cut)} dipotong, sisa potongan {f2(count.scrap)} m².
              {total && (
                <span className="mt-0.5 block" data-testid="tile-total">
                  Beli {tileBuyText(total)} untuk {total.rooms.length > 1 ? `${total.rooms.length} ruangan dengan keramik yang sama` : 'ruangan ini'}, termasuk cadangan pecah {f2(tileSpare(site))}%.
                </span>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {own && !readOnly && (
              <button
                type="button"
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => {
                  const { floor_tile: _, ...rest } = r;
                  onSite({ ...site, floor_tile: own, rooms: site.rooms.map((x) => (x.id === r.id ? rest : x)) });
                }}
                data-testid="tile-home"
              >
                <Home className="h-3.5 w-3.5" /> Pakai untuk semua ruangan yang belum diatur
              </button>
            )}
            {isHome && !readOnly && (
              <button type="button" className="text-xs font-semibold text-slate-600 underline" onClick={() => onSite({ ...site, floor_tile: undefined })} data-testid="tile-home-clear">
                Hapus keramik rumah
              </button>
            )}
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              Cadangan pecah (%)
              <DraftNumber value={tileSpare(site)} decimals={1} disabled={readOnly} onCommit={(v) => v >= 0 && v <= 50 && onSite({ ...site, floor_tile_spare: v })} className={`${field} h-8 !w-16 text-right`} aria-label="Cadangan pecah (%)" data-testid="tile-spare" />
            </label>
          </div>
        </>
      )}
      <p className="text-[0.6875rem] leading-snug text-slate-500">
        {hasFloorTiles(site) ? 'RAB memakai satu baris per jenis dan ukuran keramik. Ruangan yang belum diatur dihitung keramik 60×60. ' : ''}Pemasangan dimulai dari pojok pertama ruangan. Isi per dus bisa berbeda antar merek, cocokkan dengan label dusnya.
      </p>
    </div>
  );
}
