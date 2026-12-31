'use client';
/**
 * Batch 22: kartu "Keramik lantai" di Edit Ruangan › Lantai & Plafon — ukuran, warna, pola & arah, isi per dus.
 * Dipakai tekstur 3D (Hidden Line, Realistis, Super Realistis) dan hitungan dus & sisa potongan di RAB.
 */
import React from 'react';
import { Home, ImagePlus } from 'lucide-react';
import type { MasterMaterialSpec, RabFloorTile, RabRoom, RabSiteModel } from '@/types/rab';
import { hasFloorTiles, countTiles, roomTile, tileColor, TILE_KIND_LABEL, TILE_PATTERN_LABEL, TILE_PRESETS, tileBuyText, tileKindIn, tileLabel, tileProducts, tileSizeText, tileSpare } from '@/lib/rab/rabFloorTile';
import { activeVersion, effectiveCm, useMaterialSpecs } from '@/lib/rab/materialSpecs';
import { designTile, TILE_DESIGN_TARGET, useFinishAssets } from '@/lib/rab/rabAssets';
import { isRooftopRoom } from '@/lib/rab/rabRooftopIds';
import { layoutSite } from '@/lib/rab/rabPlan';
import { roomQty, unitCount } from '@/lib/rab/rabRooms';
import { areaGrass, GRASS, GRASS_H, GRASS_MATS, type GrassMat } from '@/lib/rab/rabGrass';
import { ColorField } from './RoomPaintSection';
import { DraftNumber, Toggle } from './RabUi';
import { SurfaceField, TILE_KINDS, TileDesignForm, TileSizeFields } from './TileDesignForm';
import { MotifPicker } from './TileMotif';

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
  return { kind: tileKindIn(s.name) ?? 'KERAMIK', p_cm: e.p, l_cm: e.l, spec_id: s.spec_id, name: s.name, ...(Number(v.pcs_per_pack) > 0 ? { pack: Number(v.pcs_per_pack) } : {}) };
}

export function RoomTileCard({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const specs = useMaterialSpecs();
  const products = React.useMemo(() => specs.filter((s) => s.calc === 'BIJI' && s.group === 'FINISHING' && !s.is_archived).flatMap((s) => { const t = fromSpec(s); return t ? [t] : []; }), [specs]);
  const { rows } = useFinishAssets();
  const designs = React.useMemo(() => rows.filter((a) => a.target === TILE_DESIGN_TARGET && a.tile), [rows]);
  const [input, setInput] = React.useState(false);
  // Custom dipilih: isian ukuran tetap terbuka walaupun ukurannya kebetulan sama dengan ukuran umum.
  const [custom, setCustom] = React.useState<string | null>(null);
  const own = r.floor_tile;
  const t = roomTile(site, r);
  const count = React.useMemo(() => (t ? countTiles(site, r, t, layoutSite(site).get(r.id), roomQty(r, site).LANTAI) : null), [site, r, t]);
  const total = React.useMemo(() => tileProducts(site, (x) => roomQty(x, site).LANTAI, (x) => unitCount(site.unit_types, x.unit_type_id)).find((p) => p.rooms.some((x) => x.id === r.id)), [site, r.id]);
  if (isRooftopRoom(site, r)) return null;

  const setOwn = (next?: RabFloorTile) =>
    onSite({ ...site, rooms: site.rooms.map((x) => { if (x.id !== r.id) return x; const { floor_tile: _, floor_grass: _g, ...rest } = x; return next ? { ...rest, floor_tile: next } : rest; }) });
  const grass = areaGrass(r);
  /** Rumput menggantikan keramik & pasangannya; `null` pada satu isian = kembali ke bawaan jenisnya. */
  const setGrass = (g: NonNullable<RabRoom['floor_grass']>) =>
    onSite({ ...site, rooms: site.rooms.map((x) => { if (x.id !== r.id) return x; const { floor_tile: _, floor_finish: _f, ...rest } = x; return { ...rest, floor_grass: Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined)) as typeof g }; }) });
  /** Mengubah keramik yang sedang tampil: milik ruangan, atau salinannya bila ruangan masih ikut keramik rumah. */
  const patch = (p: Partial<RabFloorTile>) => {
    if (!t) return;
    const next: RabFloorTile = { ...t, ...p };
    (Object.keys(next) as (keyof RabFloorTile)[]).forEach((k) => next[k] === undefined && delete next[k]);
    setOwn(next);
  };
  const cur = grass ? `grass:${grass.mat}` : !own ? '' : own.design_id ? `design:${own.design_id}` : own.spec_id ? `spec:${own.spec_id}` : custom !== r.id && TILE_PRESETS.some((p) => presetKey(p) === presetKey(own)) ? presetKey(own) : 'custom';
  const pick = (v: string) => {
    setCustom(v === 'custom' ? r.id : null);
    if (!v) return setOwn();
    // Ganti jenis rumput: tinggi & warna kembali ke bawaan jenis itu, tebal tanah tetap.
    if (v.startsWith('grass:')) return setGrass({ mat: v.slice(6) as GrassMat, ...(r.floor_grass?.t != null ? { t: r.floor_grass.t } : {}) });
    // Warna, pola & arah yang sudah dipilih tetap dipakai saat ukuran diganti.
    const look: Partial<RabFloorTile> = t ? { ...(t.color && !t.design_id ? { color: t.color } : {}), ...(t.motif ? { motif: t.motif, look: t.look } : {}), ...(t.surface && !t.design_id ? { surface: t.surface } : {}), ...(t.pattern ? { pattern: t.pattern } : {}), ...(t.turn ? { turn: true } : {}) } : {};
    if (v === 'custom') return setOwn({ kind: t?.kind ?? 'KERAMIK', p_cm: t?.p_cm ?? 60, l_cm: t?.l_cm ?? 60, ...(t?.pack ? { pack: t.pack } : {}), ...look });
    const d = v.startsWith('design:') ? designs.find((a) => a.asset_id === v.slice(7)) : undefined;
    if (d) return setOwn({ ...look, ...designTile(d)! });
    const base = v.startsWith('spec:') ? products.find((p) => p.spec_id === v.slice(5)) : TILE_PRESETS.find((p) => presetKey(p) === v);
    if (base) setOwn({ ...base, ...look });
  };
  const isHome = !!site.floor_tile && !own;
  const pic = own?.design_id ? designs.find((a) => a.asset_id === own.design_id)?.image : undefined;
  const square = t ? Math.abs(t.p_cm - t.l_cm) < 0.01 : true;
  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="room-tile">
      <div className="flex items-center justify-between gap-2">
        <b className="min-w-0 truncate text-xs text-slate-900">{r.area ? 'Lantai' : 'Keramik lantai'} {r.name}</b>
        {!readOnly && !input && (
          <button type="button" className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setInput(true)} data-testid="tile-design-open">
            <ImagePlus className="h-3.5 w-3.5" /> Input Design
          </button>
        )}
      </div>
      {input && (
        <TileDesignForm
          onCancel={() => setInput(false)}
          onSaved={(a) => {
            setInput(false);
            const look: Partial<RabFloorTile> = { ...(t?.pattern ? { pattern: t.pattern } : {}), ...(t?.turn ? { turn: true } : {}) };
            setOwn({ ...look, ...designTile(a)! });
          }}
        />
      )}
      <label className={lbl}>
        Jenis & ukuran
        <select className={field} disabled={readOnly} value={cur} onChange={(e) => pick(e.target.value)} data-testid="tile-pick">
          <option value="">{r.area ? 'Tanpa keramik' : site.floor_tile ? `Ikut keramik rumah (${tileLabel(site.floor_tile)})` : 'Belum diatur (dihitung 60×60)'}</option>
          {r.area && (
            <optgroup label="Rumput">
              {GRASS_MATS.map((k) => (
                <option key={k} value={`grass:${k}`}>
                  Rumput {GRASS[k].label.toLowerCase()}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Ukuran umum">
            {TILE_PRESETS.map((p) => (
              <option key={presetKey(p)} value={presetKey(p)}>
                {tileLabel(p)} cm
              </option>
            ))}
          </optgroup>
          {designs.length > 0 && (
            <optgroup label="Desain dari gambar">
              {designs.map((a) => (
                <option key={a.asset_id} value={`design:${a.asset_id}`}>
                  {tileLabel(designTile(a)!)} · {TILE_KIND_LABEL[a.tile!.kind]}
                </option>
              ))}
            </optgroup>
          )}
          {own?.design_id && !designs.some((a) => a.asset_id === own.design_id) && <option value={`design:${own.design_id}`}>{tileLabel(own)} (gambar dihapus)</option>}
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
          <option value="custom">Custom (ukuran / bahan lain)…</option>
        </select>
      </label>
      {grass && r.floor_grass && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              Tinggi rumput (cm)
              <DraftNumber value={Math.round(grass.h * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setGrass({ ...r.floor_grass!, h: Math.min(GRASS_H[1], Math.max(GRASS_H[0], v / 100)) })} className={`${field} text-right`} aria-label="Tinggi rumput (cm)" data-testid="grass-h" />
            </label>
            {grass.mat !== 'SINTETIS' && (
              <label className={lbl}>
                Tanah subur (cm)
                <DraftNumber value={Math.round(grass.t * 1000) / 10} decimals={0} disabled={readOnly} onCommit={(v) => v >= 0 && setGrass({ ...r.floor_grass!, t: Math.min(0.6, v / 100) })} className={`${field} text-right`} aria-label="Tanah subur (cm)" data-testid="grass-t" />
              </label>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Warna</span>
            <ColorField label="rumput" value={r.floor_grass.color} placeholder={GRASS[grass.mat].color} disabled={readOnly} onChange={(color) => setGrass({ ...r.floor_grass!, color })} testId="grass-color" />
          </div>
        </>
      )}
      {t && (
        <>
          {pic && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <img src={pic} alt="" className="h-14 w-14 shrink-0 rounded border border-slate-200 object-cover" data-testid="tile-design-img" />
              Warna mengikuti gambar. Ukuran dan tipe di bawah hanya untuk ruangan ini.
            </div>
          )}
          {(cur === 'custom' || own?.design_id) && (
            <div className="grid grid-cols-2 gap-2">
              <label className={lbl}>
                Tipe
                <select className={field} disabled={readOnly} value={t.kind} onChange={(e) => patch({ kind: e.target.value as RabFloorTile['kind'] })} data-testid="tile-kind">
                  {TILE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {TILE_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              <TileSizeFields key={own?.design_id ?? 'own'} p={t.p_cm} l={t.l_cm} disabled={readOnly} onChange={(p_cm, l_cm) => patch({ p_cm, l_cm })} testId="tile" />
            </div>
          )}
          {!t.design_id && <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Warna</span>
            <ColorField label="keramik lantai" value={t.color} placeholder={tileColor({ ...t, color: undefined })} disabled={readOnly} onChange={(h) => patch({ color: h, motif: undefined })} testId="tile-color" />
          </div>}
          <MotifPicker value={t} disabled={readOnly} onPick={setOwn} testId="room-tile" upload={false} />
          <div className="grid grid-cols-2 gap-2">
            <SurfaceField value={t.surface} disabled={readOnly} onChange={(surface) => patch({ surface })} testId="tile" />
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
            {own && !r.area && !readOnly && (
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
        {grass ? 'Helai rumput tampil di 3D. RAB menghitung perataan tanah, tanah subur atau pasir alas, dan rumputnya di Pekerjaan Taman & Kolam, menggantikan paving atau lantai Area ini.' : <>{hasFloorTiles(site) ? 'RAB memakai satu baris per jenis dan ukuran keramik. Ruangan yang belum diatur dihitung keramik 60×60. ' : ''}Pemasangan dimulai dari pojok pertama ruangan. Isi per dus bisa berbeda antar merek, cocokkan dengan label dusnya.</>}
      </p>
    </div>
  );
}
