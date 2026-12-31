'use client';
/**
 * 31 Des: keramik lantai & dinding universal — dipakai di DWG Editor (Finishing › Keramik) dan di RAB (Ruangan & Ukuran › Finishing).
 * Induk = RabSiteModel.floor_tile / wall_tile; ruangan yang diputus menyimpan keramiknya sendiri di RabRoom.
 */
import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { RabFloorTile, RabRoom, RabSiteModel, RabWallTile } from '@/types/rab';
import { floorName } from '@/lib/rab/rabFloors';
import { FALLBACK_TILE, hasFloorTiles, tileBuyText, tileLabel, tileProducts, tileSpare, type TileProduct } from '@/lib/rab/rabFloorTile';
import { floorKey } from '@/lib/rab/rabPlan';
import { isRooftopRoom } from '@/lib/rab/rabRooftopIds';
import { fmt, roomQty, unitCount } from '@/lib/rab/rabRooms';
import { calcView } from '@/lib/rab/rabAreaRoom';
import { FALLBACK_WALL, hasWallTiles, linkWallTile, roomWallTile, setWallTile, wallTileFree, wallTileH, wallTileProducts, wallTileWet } from '@/lib/rab/rabWallTile';
import { DraftNumber } from './RabUi';
import { motifName, MotifSwatch, TileEditor } from './TileMotif';
import { LinkIcon, LinkRow, ListHead, Master } from './UniversalControls';

type Save = (s: RabSiteModel) => void;
interface Props {
  site: RabSiteModel;
  readOnly: boolean;
  onSave: Save;
}
const where = (site: RabSiteModel, r: RabRoom) => `${floorName(site, floorKey(r))} · ${r.name}`;

/** Luas & kebutuhan beli keramik lantai dan dinding, dengan rumus yang sama seperti baris RAB. */
export function useTileTotals(site: RabSiteModel) {
  return React.useMemo(() => {
    const cv = calcView(site);
    const floor = tileProducts(hasFloorTiles(cv) ? cv : { ...cv, floor_tile: FALLBACK_TILE }, (r) => roomQty(r, cv).LANTAI, (r) => unitCount(cv.unit_types, r.unit_type_id));
    const wall = wallTileProducts(cv, (r) => roomQty(r, cv).KELILING);
    const sum = (l: TileProduct[]) => l.reduce((a, p) => a + p.m2, 0);
    return { floor, wall, floorM2: sum(floor), wallM2: sum(wall) };
  }, [site]);
}

/** Ukuran & motif; nama gambar upload sudah ada di labelnya. */
const tileText = (t: RabFloorTile) => (t.design_id ? tileLabel(t) : `${tileLabel(t)} · ${motifName(t)}`);

/** Satu motif yang dipakai: gambar, luas, ruangan, dan jumlah beli. */
function Used({ list, empty }: { list: TileProduct[]; empty: string }) {
  if (!list.length) return <p className="px-3 py-2.5 text-xs text-slate-500">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {list.map((p) => (
        <li key={p.key} className="flex items-start gap-3 px-3 py-2.5 text-xs" data-testid="tile-used">
          <MotifSwatch t={p.tile} className="h-11 w-11" />
          <span className="min-w-0 flex-1 leading-snug">
            <b className="block text-sm text-slate-900">{tileLabel(p.tile)} cm</b>
            <span className="block text-slate-600">{p.tile.design_id ? '' : `${motifName(p.tile)} · `}beli {tileBuyText(p)}</span>
            <span className="block text-slate-500">{p.rooms.map((r) => r.name).join(', ')}</span>
          </span>
          <b className="shrink-0 whitespace-nowrap text-sm tabular-nums text-slate-900">{fmt(p.m2)} m²</b>
        </li>
      ))}
    </ul>
  );
}

export function TileSummary({ site, readOnly, onSave }: Props) {
  const t = useTileTotals(site);
  return (
    <div className="flex flex-col gap-3" data-testid="tile-summary">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] items-start gap-3">
      {([['Luas lantai', t.floorM2, t.floor, 'Belum ada lantai berkeramik.', 'floor'], ['Luas keramik dinding', t.wallM2, t.wall, 'Belum ada keramik dinding.', 'wall']] as const).map(([title, m2, list, empty, id]) => (
        <div key={id} className="overflow-hidden rounded-card border border-slate-200 bg-white" data-testid={`tile-sum-${id}`}>
          <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2">
            <b className="text-sm text-slate-900">{title}</b>
            <b className="whitespace-nowrap text-sm tabular-nums text-slate-900">{fmt(m2)} m²</b>
          </div>
          <Used list={list} empty={empty} />
        </div>
      ))}
      </div>
      <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
        Cadangan pecah (%)
        <DraftNumber value={tileSpare(site)} decimals={1} disabled={readOnly} onCommit={(v) => v >= 0 && v <= 50 && onSave({ ...site, floor_tile_spare: v })} className="h-9 w-16 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-right text-sm tabular-nums text-slate-900" aria-label="Cadangan pecah (%)" data-testid="tile-uni-spare" />
        <span className="font-medium text-slate-500">Luas dinding = keliling × tinggi pasang, pintu dan jendela tidak dikurangi.</span>
      </label>
    </div>
  );
}

/** Satu ruangan: motif yang berlaku, status sambungan, dan isian sendiri bila dibuka. */
function RoomRow({ site, room, tile, linked, canLink, readOnly, onLink, children, note, testId }: { site: RabSiteModel; room: RabRoom; tile: RabFloorTile | null; linked: boolean; canLink: boolean; readOnly: boolean; onLink: (v: boolean) => void; children: React.ReactNode; note: string; testId: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="rounded-control border border-slate-200 bg-white text-xs" data-testid={testId} data-room={room.id} data-linked={linked}>
      <div className="flex items-center gap-2 px-2 py-1.5">
        {tile ? <MotifSwatch t={tile} className="h-9 w-9" /> : <span className="h-9 w-9 shrink-0 rounded-[6px] border border-dashed border-slate-300" aria-hidden />}
        <button type="button" className="flex min-h-[40px] min-w-0 flex-1 items-center gap-1 text-left leading-tight" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={`${testId}-open`}>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-slate-900">{where(site, room)}</b>
            <span className="text-slate-500">{note}</span>
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {canLink && <LinkIcon linked={linked} disabled={readOnly} name={`keramik ${room.name}`} onChange={onLink} testId={`${testId}-link`} />}
      </div>
      {open && <div className="border-t border-slate-100 p-2.5">{children}</div>}
    </div>
  );
}

const linkFloor = (site: RabSiteModel, id: string, linked: boolean): RabSiteModel => ({
  ...site,
  rooms: site.rooms.map((r) => {
    if (r.id !== id) return r;
    const { floor_tile: own, ...rest } = r;
    return linked ? rest : { ...rest, floor_tile: own || site.floor_tile || FALLBACK_TILE };
  }),
});
const setFloor = (site: RabSiteModel, id: string, t: RabFloorTile): RabSiteModel => ({ ...site, rooms: site.rooms.map((r) => (r.id === id ? { ...r, floor_tile: t } : r)) });

function FloorPart({ site, readOnly, onSave }: Props) {
  const uni = site.floor_tile;
  const rooms = site.rooms.filter((r) => !r.area && !isRooftopRoom(site, r));
  const areas = site.rooms.filter((r) => r.area && r.floor_tile);
  const free = rooms.filter((r) => r.floor_tile);
  return (
    <section className="flex flex-col gap-2" data-testid="tile-floor">
      <Master
        title="Keramik lantai universal"
        desc={uni ? 'Semua ruangan memakai keramik ini, kecuali yang diputus.' : 'Nyalakan untuk memberi keramik yang sama ke semua ruangan. Sebelum diatur, RAB menghitung keramik 60×60.'}
        on={!!uni}
        readOnly={readOnly}
        onToggle={(v) => onSave({ ...site, floor_tile: v ? FALLBACK_TILE : undefined })}
        testId="uni-floor-tile"
      >
        {uni && <TileEditor value={uni} disabled={readOnly} onChange={(t) => onSave({ ...site, floor_tile: t })} testId="uni-floor" />}
      </Master>
      <ListHead title="Ruangan" free={free.length} total={rooms.length} on={!!uni} readOnly={readOnly} onAll={() => onSave(free.reduce((s, r) => linkFloor(s, r.id, true), site))} />
      {rooms.map((r) => {
        const own = r.floor_tile;
        const t = own || uni || null;
        return (
          <RoomRow key={r.id} site={site} room={r} tile={t} linked={!own} canLink={!!uni || !!own} readOnly={readOnly} onLink={(v) => onSave(linkFloor(site, r.id, v))} note={`${t ? tileText(t) : 'Belum diatur (dihitung 60×60)'}${uni ? (own ? ' · sendiri' : ' · ikut universal') : ''}`} testId="tile-floor-row">
            {!own && <p className="mb-2 text-slate-500">{uni ? 'Mengubah keramik di sini memutus ruangan ini dari universal. Ruangan lain tidak berubah.' : 'Mengubah keramik di sini hanya berlaku untuk ruangan ini.'}</p>}
            <TileEditor value={t || FALLBACK_TILE} disabled={readOnly} onChange={(n) => onSave(setFloor(site, r.id, n))} testId="own-floor" />
          </RoomRow>
        );
      })}
      <p className="text-[0.6875rem] leading-snug text-slate-500">
        Area (teras, carport) tidak ikut universal; keramik atau rumputnya dipilih di Edit Ruangan, Lantai &amp; Plafon.{areas.length ? ` Berkeramik sendiri: ${areas.map((r) => r.name).join(', ')}.` : ''}
      </p>
    </section>
  );
}

function WallPart({ site, readOnly, onSave }: Props) {
  const uni = site.wall_tile;
  const all = site.rooms.filter((r) => !r.area && !isRooftopRoom(site, r));
  const wet = all.filter(wallTileWet);
  const extra = all.filter((r) => !wallTileWet(r) && r.wall_tile);
  const rest = all.filter((r) => !wallTileWet(r) && !r.wall_tile);
  const free = wet.filter(wallTileFree);
  return (
    <section className="flex flex-col gap-2" data-testid="tile-wall">
      <Master
        title="Keramik dinding universal"
        desc={uni ? 'Semua kamar mandi memakai keramik ini, kecuali yang diputus. Tampil di 3D.' : 'Nyalakan untuk mengatur motif, ukuran, dan tinggi keramik dinding kamar mandi. Sebelum diatur, RAB menghitung keramik 25×40 setinggi 1,8 m.'}
        on={!!uni}
        readOnly={readOnly}
        onToggle={(v) => onSave({ ...site, wall_tile: v ? FALLBACK_WALL : undefined })}
        testId="uni-wall-tile"
      >
        {uni && <TileEditor value={uni} wall disabled={readOnly} onChange={(t) => onSave({ ...site, wall_tile: t })} testId="uni-wall" />}
      </Master>
      <ListHead title="Kamar mandi" free={free.length} total={wet.length} on={!!uni} readOnly={readOnly} onAll={() => onSave(free.reduce((s, r) => linkWallTile(s, r.id, true), site))} />
      {!wet.length && <p className="text-xs text-slate-500">Belum ada kamar mandi atau WC.</p>}
      {[...wet, ...extra].map((r) => (
        <WallRow key={r.id} site={site} room={r} readOnly={readOnly} onSave={onSave} />
      ))}
      {!readOnly && rest.length > 0 && (
        <select
          className="h-9 w-full rounded-control border-[1.5px] border-dashed border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700"
          value=""
          aria-label="Tambah keramik dinding di ruangan lain"
          onChange={(e) => e.target.value && onSave(linkWallTile(site, e.target.value, false))}
          data-testid="tile-wall-add"
        >
          <option value="">+ Keramik dinding di ruangan lain, misalnya dapur…</option>
          {rest.map((r) => (
            <option key={r.id} value={r.id}>
              {where(site, r)}
            </option>
          ))}
        </select>
      )}
    </section>
  );
}

function WallRow({ site, room: r, readOnly, onSave }: Props & { room: RabRoom }) {
  const wet = wallTileWet(r);
  const t = roomWallTile(site, r);
  const linked = wet && !wallTileFree(r);
  const uni = site.wall_tile;
  const note = r.wall_tile_off ? 'Tanpa keramik dinding' : `${t ? `${tileText(t)} · T ${fmt(wallTileH(t))} m` : 'Belum diatur (dihitung 25×40, 1,8 m)'}${uni ? (linked ? ' · ikut universal' : ' · sendiri') : ''}`;
  return (
    <RoomRow site={site} room={r} tile={t} linked={linked} canLink={wet && (!!uni || wallTileFree(r))} readOnly={readOnly} onLink={(v) => onSave(linkWallTile(site, r.id, v))} note={note} testId="tile-wall-row">
      <WallOwn site={site} room={r} readOnly={readOnly} onSave={onSave} />
    </RoomRow>
  );
}

function WallOwn({ site, room: r, readOnly, onSave }: Props & { room: RabRoom }) {
  const t = roomWallTile(site, r);
  const linked = wallTileWet(r) && !wallTileFree(r);
  return (
    <div className="flex flex-col gap-2 text-xs">
      {linked && site.wall_tile && <p className="text-slate-500">Mengubah keramik di sini memutus ruangan ini dari universal. Ruangan lain tidak berubah.</p>}
      {!r.wall_tile_off && <TileEditor<RabWallTile> value={t || FALLBACK_WALL} wall disabled={readOnly} onChange={(n) => onSave(setWallTile(site, r.id, n))} testId="own-wall" />}
      {!readOnly && (
        <button type="button" className="min-h-[36px] self-start rounded-full border border-slate-300 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => onSave(r.wall_tile_off ? linkWallTile(site, r.id, false) : setWallTile(site, r.id, null))} data-testid="own-wall-off">
          {r.wall_tile_off ? 'Pasang keramik dinding' : 'Tanpa keramik dinding di ruangan ini'}
        </button>
      )}
    </div>
  );
}

/** Edit Ruangan › Lantai & Plafon: keramik dinding satu ruangan. */
export function RoomWallTileCard({ site, room: r, readOnly, onSave }: Props & { room: RabRoom }) {
  const [open, setOpen] = React.useState(false);
  if (r.area || isRooftopRoom(site, r)) return null;
  const wet = wallTileWet(r);
  const t = roomWallTile(site, r);
  if (!wet && !r.wall_tile)
    return readOnly ? null : (
      <button type="button" className="min-h-[36px] self-start rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={() => onSave(linkWallTile(site, r.id, false))} data-testid="room-wall-add">
        + Keramik dinding {r.name}
      </button>
    );
  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="room-wall-tile">
      <button type="button" className="flex min-h-[40px] items-center gap-2 text-left text-xs" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="room-wall-open">
        {t && <MotifSwatch t={t} className="h-9 w-9" />}
        <span className="min-w-0 flex-1 leading-tight">
          <b className="block truncate text-slate-900">Keramik dinding {r.name}</b>
          <span className="text-slate-500">{r.wall_tile_off ? 'Tanpa keramik dinding' : t ? `${tileText(t)} · T ${fmt(wallTileH(t))} m` : 'Belum diatur (dihitung 25×40, 1,8 m)'}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {wet && site.wall_tile && <LinkRow linked={!wallTileFree(r)} readOnly={readOnly} text={wallTileFree(r) ? 'Diatur sendiri' : 'Ikut keramik dinding universal'} onChange={(v) => onSave(linkWallTile(site, r.id, v))} testId="room-wall-link" />}
      {open && <WallOwn site={site} room={r} readOnly={readOnly} onSave={onSave} />}
    </div>
  );
}

/** Pengaturan keramik lengkap. `wide` = lantai & dinding berdampingan. */
export function TileSection(props: Props & { wide?: boolean }) {
  const { site, wide } = props;
  return (
    <div className="flex flex-col gap-3" data-testid="tile-section">
      <TileSummary {...props} />
      <div className={wide ? 'grid grid-cols-1 items-start gap-3 lg:grid-cols-2' : 'flex flex-col gap-3'}>
        <FloorPart {...props} />
        <WallPart {...props} />
      </div>
      <p className="text-[0.6875rem] leading-snug text-slate-500">
        Motif dan permukaannya terlihat di 3D Realistis dan Super Realistis. {hasWallTiles(site) ? '' : 'Keramik dinding baru digambar di 3D sesudah diatur. '}Isi per dus bisa berbeda antar merek, cocokkan dengan label dusnya.
      </p>
    </div>
  );
}
