'use client';
/**
 * Kamar mandi: palet & kartu ruangan (shower screen, niche, kemiringan ke floor drain, waterproofing dinding),
 * kanvas denah, pegangan di 3D & tampak/potongan, dan panel ukurannya. Aturannya di rabBath.ts & rabDrain.ts.
 */
import React from 'react';
import { Copy, Droplets, Plus, Trash2, X } from 'lucide-react';
import type { RabRoom, RabShowerScreen, RabSiteModel, RabWallNiche, ScreenEdge } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { floorKey } from '@/lib/rab/rabPlan';
import { rabUid } from '@/lib/rab/rabStore';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import {
  addDrain,
  addNiche,
  addScreen,
  bathHosts,
  DRAIN_PCT,
  EDGE_LABEL,
  FRAME_COLOR,
  hostLocal,
  hostPt,
  isBathRoom,
  moveNiche,
  moveScreenDoor,
  nearestHost,
  newNiche,
  newScreen,
  NICHE_COLOR,
  nicheError,
  nicheMaxDeep,
  nichesOf,
  placeNiche,
  placeScreen,
  roomDrain,
  saveNiche,
  saveScreen,
  screenError,
  screensOf,
  SCREEN_LABEL,
  SCREEN_MM,
  SCREEN_PRESETS,
  setDrain,
  setWp,
  sizeNiche,
  sizeScreen,
  WP_CEIL,
  WP_STEPS,
  wpHeight,
  type BathHost,
  type NicheGrip,
  type PlacedNiche,
  type PlacedScreen,
  type ScreenPreset,
} from '@/lib/rab/rabBath';
import { hasPlumbing } from '@/lib/rab/rabPlumbing';
import { upstandM } from '@/lib/rab/rabWaterproof';
import { btnGhostSm, DraftNumber, Toggle } from './RabUi';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { useWindowDrag } from './RosterTools';
import type { WallCam, WallShapeHandle } from './WallShape3D';

const INK = '#0369a1';
const BAD = '#b91c1c';
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
const cm = (m: number) => Math.round(m * 1000) / 10;
const cmT = (m: number) => cm(m).toLocaleString('id-ID');

export type BathPick = ScreenPreset | 'NICHE';

/** Benda terpilih masih ada di lantai ini? */
export function bathAlive(site: RabSiteModel, floor: number, id: string): boolean {
  const [k, x] = [id.slice(0, 3), id.slice(4)];
  if (id.startsWith('wp:')) return site.rooms.some((r) => r.id === id.slice(3) && floorKey(r) === floor);
  return k === 'scr' ? screensOf(site).some((p) => p.s.id === x && p.floor === floor) : nichesOf(site).some((p) => p.n.id === x && p.floor === floor);
}

/** Pasang benda baru di dinding terdekat titik denah. */
export function dropBath(site: RabSiteModel, floor: number, p: { x: number; y: number }, pick: BathPick): { site: RabSiteModel; id: string } | null {
  const n = nearestHost(site, floor, p.x, p.y);
  if (!n) return null;
  const id = rabUid();
  const room = n.host.room.id;
  return pick === 'NICHE' ? { site: saveNiche(site, id, room, newNiche(site, n.host, n.o, id)), id: `nic:${id}` } : { site: saveScreen(site, id, room, newScreen(n.host, n.o, pick, id)), id: `scr:${id}` };
}

/** Gambar kecil bentuk dari atas: dinding tebal, kaca biru. */
function Glyph({ k, className }: { k: BathPick; className?: string }) {
  const wall = { stroke: '#64748b', strokeWidth: 5, fill: 'none' };
  const glass = { stroke: '#0ea5e9', strokeWidth: 2.5, fill: 'none' };
  return (
    <svg viewBox="0 0 64 48" className={className} aria-hidden>
      {k === 'NICHE' ? (
        <>
          <rect x={4} y={4} width={56} height={40} fill="#e7e5e4" stroke="#64748b" strokeWidth={2} />
          <rect x={20} y={12} width={24} height={22} fill="#a8a29e" stroke="#44403c" strokeWidth={2} />
          <path d="M20 23H44" stroke="#44403c" strokeWidth={2} />
        </>
      ) : (
        <>
          <path d={k === 'LURUS' ? 'M6 46V6H58V46' : 'M6 46V6H60'} {...wall} />
          {k === 'SUDUT' && <path d="M8 34H40V8" {...glass} />}
          {k === 'LURUS' && <path d="M8 32H56" {...glass} />}
          {k === 'WALKIN' && <path d="M42 8V34" {...glass} />}
        </>
      )}
    </svg>
  );
}
const pickName = (k: BathPick) => (k === 'NICHE' ? 'Niche dinding' : SCREEN_LABEL[k]);
const chip = (on: boolean) => `min-h-[32px] rounded-full border px-2.5 text-xs font-semibold disabled:opacity-50 ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;

/** Sub-tab Kamar Mandi di Bukaan & Pagar: seret bentuk ke dinding, lalu atur tiap kamar mandi di lantai ini. */
export function BathPalette({ site, floor, readOnly, pick, toPlan, disabled, selected, onPick, onAim, onDrop, onSite, onSelect }: { site: RabSiteModel; floor: number; readOnly?: boolean; pick: BathPick | null; toPlan?: ToPlan; disabled?: boolean; selected: string | null; onPick: (m: BathPick | null) => void; onAim: (p: { x: number; y: number } | null) => void; onDrop: (m: BathPick, p: { x: number; y: number }) => void; onSite: (s: RabSiteModel) => void; onSelect: (id: string) => void }) {
  const rooms = site.rooms.filter((r) => floorKey(r) === floor && isBathRoom(r));
  return (
    <div className="flex flex-col gap-2" data-testid="bath-palette">
      <div className="grid grid-cols-4 gap-1.5">
        {([...SCREEN_PRESETS, 'NICHE'] as BathPick[]).map((m) => (
          <PaletteItem key={m} toPlan={toPlan} disabled={disabled} testId={`bath-preset-${m}`} title={m === 'NICHE' ? 'Niche dinding: seret ke dinding' : `Shower screen ${SCREEN_LABEL[m].toLowerCase()}: seret ke dinding atau sudut`} className={`flex flex-col items-center gap-1 rounded-control border px-1 py-1.5 text-center text-xs font-semibold disabled:opacity-60 ${pick === m ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} size={m === 'NICHE' ? { w: 0.3, l: 0.1 } : { w: 0.9, l: 0.9 }} onTap={() => onPick(pick === m ? null : m)} onAim={onAim} onDrop={(p) => onDrop(m, p)}>
            <Glyph k={m} className="h-10 w-14" />
            {pickName(m)}
          </PaletteItem>
        ))}
      </div>
      <span className="text-xs text-slate-500">{pick ? 'Klik di dekat dinding atau sudut kamar mandi untuk memasangnya.' : disabled && !readOnly ? 'Di 3D, pakai tombol tambah di kartu kamar mandi di bawah.' : 'Seret bentuk ke dinding atau sudut kamar mandi. Tiga yang pertama shower screen kaca.'}</span>
      {rooms.map((r) => (
        <div key={r.id} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="bath-room">
          <b className="text-sm text-slate-900">{r.name}</b>
          <BathRoomCard site={site} room={r} readOnly={readOnly} selected={selected} onSite={onSite} onSelect={onSelect} />
        </div>
      ))}
      {!rooms.length && <span className="text-xs text-slate-500">Belum ada kamar mandi di lantai ini. Ruangan bernama KM, WC, atau Toilet muncul di sini.</span>}
    </div>
  );
}

/** Tab "Kamar Mandi" di Edit Ruangan. */
export function BathSection({ site, room, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const [open, setOpen] = React.useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3 text-xs" data-testid="bath-section">
      <BathRoomCard site={site} room={room} readOnly={readOnly} selected={open} onSite={onSite} onSelect={(id) => setOpen(id === open ? null : id)} inline />
    </div>
  );
}

function BathRoomCard({ site, room: r, readOnly, selected, onSite, onSelect, inline }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; selected: string | null; onSite: (s: RabSiteModel) => void; onSelect: (id: string) => void; inline?: boolean }) {
  const drain = React.useMemo(() => roomDrain(site, r), [site, r]);
  const pct = r.floor_finish?.drain_pct;
  const drop = Math.max(0, ...(drain.floor?.drains.map((q) => q.drop) || []));
  const screens = screensOf(site).filter((p) => p.host.room.id === r.id);
  const niches = nichesOf(site).filter((p) => p.host.room.id === r.id);
  const add = (x: { site: RabSiteModel; id: string } | null, k: string) => {
    if (!x) return;
    onSite(x.site);
    onSelect(`${k}:${x.id}`);
  };
  const warn = 'rounded-control bg-amber-100 px-2 py-1.5 text-xs font-medium text-amber-900';
  const row = (id: string, label: string, err: string, fields: React.ReactNode) => (
    <div key={id} className={selected === id && inline ? 'flex flex-col gap-2 rounded-control bg-slate-50 p-2' : ''}>
      <button type="button" aria-pressed={selected === id} className={`flex min-h-[34px] w-full items-center justify-between gap-2 rounded-control border px-2.5 text-left text-xs font-semibold ${selected === id ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`} onClick={() => onSelect(id)} data-testid="bath-row">
        <span className="min-w-0 truncate">{label}</span>
        {err && <span className="shrink-0 text-red-700">Perlu diperbaiki</span>}
      </button>
      {inline && selected === id && fields}
    </div>
  );
  return (
    <div className="flex flex-col gap-2.5 text-xs" data-testid="bath-card">
      <div className="flex flex-col gap-1.5">
        {screens.map((p) => row(`scr:${p.s.id}`, `Shower screen ${cmT(p.w)} × ${cmT(p.d)} cm`, screenError(site, p), <ScreenFields site={site} p={p} readOnly={readOnly} onSite={onSite} onGone={() => onSelect(`scr:${p.s.id}`)} />))}
        {niches.map((p) => row(`nic:${p.n.id}`, `Niche ${cmT(p.w)} × ${cmT(p.h)} cm`, nicheError(site, p), <NicheFields site={site} p={p} readOnly={readOnly} onSite={onSite} onSelect={onSelect} onGone={() => onSelect(`nic:${p.n.id}`)} />))}
        {!readOnly && (
          <div className="flex flex-wrap gap-1.5">
            {SCREEN_PRESETS.map((m) => (
              <button key={m} type="button" className={btnGhostSm} onClick={() => add(addScreen(site, r, m), 'scr')} data-testid={`bath-add-${m}`}>
                <Plus /> {m === 'SUDUT' ? 'Shower sudut' : m === 'LURUS' ? 'Shower lurus' : 'Shower walk-in'}
              </button>
            ))}
            <button type="button" className={btnGhostSm} onClick={() => add(addNiche(site, r), 'nic')} data-testid="bath-add-NICHE">
              <Plus /> Niche
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5 border-t border-slate-200 pt-2">
        <div className="flex items-center justify-between gap-2">
          <b className="text-slate-900">Lantai miring ke floor drain</b>
          <Toggle checked={!!pct} disabled={readOnly || (!pct && !drain.fd)} label={`Lantai ${r.name} miring ke floor drain`} onChange={(v) => onSite(setDrain(site, r.id, v ? DRAIN_PCT : null))} />
        </div>
        {!drain.fd && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Belum ada floor drain di ruangan ini.</span>
            {!readOnly && <button type="button" className={btnGhostSm} onClick={() => onSite(addDrain(site, r))} data-testid="bath-add-fd"><Droplets /> Taruh floor drain</button>}
          </div>
        )}
        {!drain.fd && !readOnly && !hasPlumbing(site) && <span className="text-slate-500">Ini akan jadi titik pemipaan pertama di denah. Sesudahnya baris sanitasi di Saran RAB dihitung dari gambar pemipaan, bukan perkiraan lagi.</span>}
        {!!pct && (
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Kemiringan lantai">
            {[1, 1.5, 2].map((v) => (
              <button key={v} type="button" role="radio" aria-checked={pct === v} disabled={readOnly} className={chip(pct === v)} onClick={() => onSite(setDrain(site, r.id, v))} data-testid={`bath-pct-${v}`}>{v.toLocaleString('id-ID')}%</button>
            ))}
            {drop > 0 && !drain.floor?.blocked && <span className="text-slate-600" data-testid="bath-drop">{drain.fd > 1 ? `Turun paling banyak ${cmT(drop)} cm, ke ${drain.fd} floor drain` : `Turun ${cmT(drop)} cm di floor drain`}</span>}
          </div>
        )}
        {!!pct && !!drain.floor?.need && <span className={warn}>Pasangan lantainya kurang tebal untuk {pct.toLocaleString('id-ID')}%. Perlu minimal {cmT(Math.ceil(drain.floor.need * 200) / 200)} cm (Lantai & Plafon, Tebal ruangan ini). Sekarang turunnya dibatasi {cmT(drop)} cm.</span>}
        {!!pct && drain.floor?.blocked && <span className={warn}>Ada bagian lantai yang tidak bisa mengalir lurus ke floor drain. Geser floor drain ke tengah tikungan ruangan atau tambah satu lagi. Sementara lantainya digambar datar.</span>}
      </div>

      <WpFields site={site} room={r} readOnly={readOnly} onSite={onSite} />
      {!inline && !readOnly && (
        <button type="button" className={`${btnGhostSm} self-start`} aria-pressed={selected === `wp:${r.id}`} onClick={() => onSelect(`wp:${r.id}`)} data-testid="bath-wp-3d">
          Tarik tingginya di 3D atau Potongan
        </button>
      )}
    </div>
  );
}

function WpFields({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const up = upstandM(site);
  const names = roomSideLabels(r, site);
  const cur = r.wp?.cm;
  const own = Object.keys(r.wp?.sides || {}).length;
  return (
    <div className="flex flex-col gap-1.5 border-t border-slate-200 pt-2" data-testid="bath-wp">
      <b className="text-slate-900">Tinggi waterproofing dinding</b>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tinggi waterproofing dinding">
        {([[null, `Ikut proyek (${cmT(up)} cm)`], ...WP_STEPS.map((v) => [v, `${v} cm`] as const), [WP_CEIL, 'Sampai atas dinding']] as [number | null, string][]).map(([v, l]) => {
          const on = !own && (v == null ? cur == null : cur === v);
          return <button key={l} type="button" role="radio" aria-checked={on} disabled={readOnly} className={chip(on)} onClick={() => onSite(setWp(site, r.id, v))} data-testid={`bath-wp-${v ?? 'auto'}`}>{l}</button>;
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {r.sides.map((s, i) => s !== 'TERBUKA' && (
          <label key={i} className="flex min-w-0 items-center justify-between gap-2 font-semibold text-slate-600">
            <span className="min-w-0 truncate">{names[i]}</span>
            <DraftNumber value={cm(wpHeight(site, r, i, up))} decimals={1} disabled={readOnly} onCommit={(v) => onSite(setWp(site, r.id, Math.max(0, v), i))} className="h-8 w-20 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900 disabled:bg-slate-50" aria-label={`Tinggi waterproofing ${names[i]} (cm)`} data-testid={`bath-wp-side-${i}`} />
          </label>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- denah

type SMode = 'body' | 'L' | 'R' | 'F' | 'DOOR';
type Live2 = { id: string; moved: boolean; grab: Pt; w0: { x: number; y: number } } & ({ k: 'scr'; mode: SMode; p: PlacedScreen; cur: PlacedScreen } | { k: 'nic'; mode: 'body' | 'L' | 'R'; p: PlacedNiche; cur: PlacedNiche });

/** Seret badan kotak shower: geser di dindingnya, atau pindah ke dinding lain yang jelas lebih dekat. */
function dragScreen(site: RabSiteModel, p: PlacedScreen, dx: number, dy: number, free: boolean): PlacedScreen {
  const h = p.host;
  const c = hostPt(h, p.off + p.w / 2, h.t2 + p.d / 2);
  const q = { x: c[0] + dx, y: c[1] + dy };
  const n = nearestHost(site, h.floor, q.x, q.y);
  const [o, k] = hostLocal(h, q.x, q.y);
  // Hanya ke kamar mandi lain, supaya tidak menyeberang ke kamar tidur di balik dinding.
  if (n && n.host !== h && (n.host.room.id === h.room.id || isBathRoom(n.host.room))) {
    const near = Math.abs(hostLocal(n.host, q.x, q.y)[1]);
    if (n.host.room.id !== h.room.id || near < k - 0.25) return placeScreen(n.host, sizeScreen(placeScreen(n.host, { ...p.s, side: n.host.side }), { off: n.o - p.w / 2 }, free));
  }
  return placeScreen(h, sizeScreen(p, { off: o - p.w / 2 }, free));
}

export function BathCanvas({ site, floor, pick, aim, selected, toWorld, k, disabled, readOnly, onSelect, onPlace, onSite }: {
  site: RabSiteModel;
  floor: number;
  pick: BathPick | null;
  aim: { x: number; y: number } | null;
  selected: string | null;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  disabled?: boolean;
  readOnly?: boolean;
  onSelect: (id: string) => void;
  onPlace: (p: { x: number; y: number }) => void;
  onSite: (s: RabSiteModel) => void;
}) {
  const screens = React.useMemo(() => screensOf(site).filter((p) => p.floor === floor && !p.host.room.view_hidden), [site, floor]);
  const niches = React.useMemo(() => nichesOf(site).filter((p) => p.floor === floor && !p.host.room.view_hidden), [site, floor]);
  const [live, setLive] = React.useState<Live2 | null>(null);
  const [over, setOver] = React.useState<{ x: number; y: number } | null>(null);
  const ref = React.useRef<Live2 | null>(null);
  const put = (l: Live2 | null) => {
    ref.current = l;
    setLive(l);
  };
  const start = (e: React.PointerEvent, l: { k: 'scr'; mode: SMode; p: PlacedScreen } | { k: 'nic'; mode: 'body' | 'L' | 'R'; p: PlacedNiche }) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    const id = l.k === 'scr' ? l.p.s.id : l.p.n.id;
    onSelect(`${l.k}:${id}`);
    if (readOnly) return;
    const w0 = toWorld(e.clientX, e.clientY);
    put({ ...l, id, cur: l.p, moved: false, w0, grab: hostLocal(l.p.host, w0.x, w0.y) } as Live2);
  };
  const move = (e: PointerEvent) => {
    const l = ref.current;
    if (!l) return;
    const w = toWorld(e.clientX, e.clientY);
    if (!l.moved && Math.hypot(w.x - l.w0.x, w.y - l.w0.y) < 0.03 * k) return;
    const free = e.shiftKey;
    const q = hostLocal(l.p.host, w.x, w.y);
    const [ds, dn] = [q[0] - l.grab[0], q[1] - l.grab[1]];
    if (l.k === 'scr') {
      const { p } = l;
      const cur =
        l.mode === 'body' ? dragScreen(site, p, w.x - l.w0.x, w.y - l.w0.y, free)
        : l.mode === 'DOOR' ? placeScreen(p.host, moveScreenDoor(p, w.x, w.y, doorGrab(p, l.w0)))
        : placeScreen(p.host, sizeScreen(p, l.mode === 'F' ? { d: p.d + dn } : l.mode === 'L' ? { off: p.off, w: p.w - ds } : { w: p.w + ds }, free));
      return put({ ...l, moved: true, cur });
    }
    const { p } = l;
    if (l.mode !== 'body') return put({ ...l, moved: true, cur: placeNiche(p.host, sizeNiche(p, l.mode, ds, free)) });
    const n = Math.abs(q[1]) < 0.5 && q[0] > -0.2 && q[0] < p.host.f.len + 0.2 ? null : nearestHost(site, floor, w.x, w.y, 0.6);
    const h = n?.host ?? p.host;
    const base = placeNiche(h, { ...p.n, side: h.side });
    put({ ...l, moved: true, cur: placeNiche(h, moveNiche(base, n ? n.o - p.w / 2 : p.off + ds, p.z, free)) });
  };
  const end = () => {
    const l = ref.current;
    put(null);
    if (!l?.moved) return;
    const room = l.cur.host.room.id;
    if (l.k === 'scr') {
      if (!screenError(site, l.cur) || screenError(site, l.p)) onSite(saveScreen(site, l.id, room, l.cur.s));
    } else if (!nicheError(site, l.cur) || nicheError(site, l.p)) onSite(saveNiche(site, l.id, room, l.cur.n));
  };
  useWindowDrag(!!live, move, end, () => put(null));

  const at = aim ?? (pick ? over : null);
  const aimed = at && nearestHost(site, floor, at.x, at.y);
  const R = 0.085 * k;
  const pts = (l: Pt[]) => l.map((q) => q.join(',')).join(' ');
  const label = (q: Pt, text: string, bad: boolean) => (
    <text x={q[0]} y={q[1]} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill={bad ? BAD : INK} stroke="#fff" strokeWidth={0.035 * k} paintOrder="stroke" pointerEvents="none" data-testid="bath-label">{text}</text>
  );
  const wpRoom = selected?.startsWith('wp:') ? selected.slice(3) : null;
  return (
    <g data-testid="bath-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {(pick || aim) && bathHosts(site).filter((h) => h.floor === floor && isBathRoom(h.room)).map((h) => <polygon key={`${h.room.id}${h.side}`} points={pts([hostPt(h, h.s0, h.t2), hostPt(h, h.s1, h.t2), hostPt(h, h.s1, h.t2 + 0.06), hostPt(h, h.s0, h.t2 + 0.06)])} fill={INK} fillOpacity={0.25} pointerEvents="none" />)}
      {aimed && <polygon points={pts([hostPt(aimed.host, aimed.host.s0, aimed.host.t2), hostPt(aimed.host, aimed.host.s1, aimed.host.t2), hostPt(aimed.host, aimed.host.s1, aimed.host.t2 + 0.09), hostPt(aimed.host, aimed.host.s0, aimed.host.t2 + 0.09)])} fill="#16a34a" fillOpacity={0.8} pointerEvents="none" data-testid="bath-aim" />}
      {wpRoom && bathHosts(site).filter((h) => h.room.id === wpRoom).map((h) => {
        const v = Math.min(h.H, wpHeight(site, h.room, h.side, upstandM(site)));
        const c = hostPt(h, h.f.len / 2, h.t2 + 0.16 * k);
        return v > 0 && (
          <g key={h.side} pointerEvents="none" data-testid="bath-wp-plan">
            <polygon points={pts([hostPt(h, h.s0, h.t2), hostPt(h, h.s1, h.t2), hostPt(h, h.s1, h.t2 + 0.05), hostPt(h, h.s0, h.t2 + 0.05)])} fill="#0d9488" />
            {label(c, `${cmT(v)} cm`, false)}
          </g>
        );
      })}
      {screens.map((p0) => {
        const p = live?.id === p0.s.id && live.k === 'scr' ? live.cur : p0;
        const on = selected === `scr:${p.s.id}`;
        const bad = on || live ? screenError(site, p) : '';
        const h = p.host;
        const mid = h.t2 + p.d / 2;
        const D = p.door;
        const de = D && p.panes.find((e) => e.on === D.on);
        const dAt = de && ((s: number): Pt => [de.a[0] + ((de.b[0] - de.a[0]) * s) / de.len, de.a[1] + ((de.b[1] - de.a[1]) * s) / de.len]);
        const mode = live?.id === p.s.id ? live.mode : null;
        const text = bad || (mode === 'body' ? `${f2(p.off - h.s0)} m · ${f2(h.s1 - p.off - p.w)} m` : mode === 'DOOR' && D ? `pintu ${cmT(D.w)} cm · ${EDGE_LABEL[D.on].toLowerCase()}` : `${cmT(p.w)} × ${cmT(p.d)} cm`);
        return (
          <g key={p.s.id} data-testid="bath-screen" data-bad={bad ? 1 : 0}>
            <polygon points={pts(p.corners)} fill={bad ? '#ef4444' : '#7dd3fc'} fillOpacity={on ? 0.35 : 0.12} stroke={on ? (bad ? BAD : INK) : 'none'} strokeWidth={0.02 * k} className={readOnly ? 'cursor-pointer' : 'cursor-move'} data-testid="bath-hit" data-id={p.s.id} aria-label={`Shower screen di ${h.room.name}`} onPointerDown={(e) => start(e, { k: 'scr', mode: 'body', p: p0 })} />
            {live?.id === p.s.id && p.panes.map((e) => <line key={e.on} x1={e.a[0]} y1={e.a[1]} x2={e.b[0]} y2={e.b[1]} stroke={INK} strokeWidth={0.04} pointerEvents="none" />)}
            {dAt && D && <line x1={dAt(D.s)[0]} y1={dAt(D.s)[1]} x2={dAt(D.s + D.w)[0]} y2={dAt(D.s + D.w)[1]} stroke={on ? '#f59e0b' : 'transparent'} strokeOpacity={0.9} strokeWidth={Math.max(0.05, 0.07 * k)} className={readOnly ? 'cursor-pointer' : 'cursor-grab'} data-testid="bath-door" aria-label="Pintu shower: seret di sepanjang kaca" onPointerDown={(e) => start(e, { k: 'scr', mode: on ? 'DOOR' : 'body', p: p0 })} />}
            {on && label(hostPt(h, p.off + p.w / 2, h.t2 + p.d + 0.42 * k), text, !!bad)}
            {on && !readOnly && ([['L', hostPt(h, p.off, mid), 'Tepi awal shower'], ['R', hostPt(h, p.off + p.w, mid), 'Tepi akhir shower'], ['F', hostPt(h, p.off + p.w / 2, h.t2 + p.d + 0.16 * k), 'Kedalaman shower']] as [SMode, Pt, string][]).map(([m, q, t]) => <circle key={m} cx={q[0]} cy={q[1]} r={R} fill={mode === m ? '#facc15' : '#fff'} stroke={INK} strokeWidth={0.03 * k} className="cursor-pointer" data-testid={`bath-grip-${m}`} aria-label={t} onPointerDown={(e) => start(e, { k: 'scr', mode: m, p: p0 })} />)}
          </g>
        );
      })}
      {niches.map((p0) => {
        const p = live?.id === p0.n.id && live.k === 'nic' ? live.cur : p0;
        const on = selected === `nic:${p.n.id}`;
        const bad = on || live ? nicheError(site, p) : '';
        const h = p.host;
        const [a, b] = [h.t2 - p.deep, h.t2 + 0.02];
        const box = [hostPt(h, p.off, a), hostPt(h, p.off + p.w, a), hostPt(h, p.off + p.w, b), hostPt(h, p.off, b)];
        const pad = Math.max(b, 0.12 * k);
        const mode = live?.id === p.n.id ? live.mode : null;
        return (
          <g key={p.n.id} data-testid="bath-niche" data-bad={bad ? 1 : 0}>
            <polygon points={pts(box)} fill={bad ? '#ef4444' : on ? '#fbbf24' : '#e7e5e4'} stroke={bad ? BAD : INK} strokeWidth={0.012} pointerEvents="none" />
            <polygon points={pts([hostPt(h, p.off, a), hostPt(h, p.off + p.w, a), hostPt(h, p.off + p.w, pad), hostPt(h, p.off, pad)])} fill="transparent" className={readOnly ? 'cursor-pointer' : 'cursor-move'} data-testid="bath-hit" data-id={p.n.id} aria-label={`Niche di ${h.room.name}`} onPointerDown={(e) => start(e, { k: 'nic', mode: 'body', p: p0 })} />
            {on && label(hostPt(h, p.off + p.w / 2, h.t2 + 0.26 * k), bad || (mode === 'body' ? `${f2(p.off - h.s0)} m · ${f2(h.s1 - p.off - p.w)} m` : `niche ${cmT(p.w)} × ${cmT(p.h)} cm`), !!bad)}
            {on && !readOnly && (['L', 'R'] as const).map((m) => {
              const q = hostPt(h, m === 'L' ? p.off : p.off + p.w, h.t2);
              return <circle key={m} cx={q[0]} cy={q[1]} r={R * 0.85} fill={mode === m ? '#facc15' : '#fff'} stroke={INK} strokeWidth={0.03 * k} className="cursor-pointer" data-testid={`bath-ngrip-${m}`} aria-label={m === 'L' ? 'Tepi awal niche' : 'Tepi akhir niche'} onPointerDown={(e) => start(e, { k: 'nic', mode: m, p: p0 })} />;
            })}
          </g>
        );
      })}
      {pick && bathHosts(site).filter((h, i, l) => h.floor === floor && l.findIndex((x) => x.room.id === h.room.id) === i).map((h) => (
        <polygon key={h.room.id} points={pts(h.poly)} fill="transparent" className="cursor-copy" data-testid="bath-host" data-room={h.room.id} onPointerMove={(e) => setOver(toWorld(e.clientX, e.clientY))} onPointerLeave={() => setOver(null)} onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          setOver(null);
          onPlace(toWorld(e.clientX, e.clientY));
        }} />
      ))}
    </g>
  );
}
/** Jarak titik pegang dari ujung awal pintu, supaya pintunya tidak meloncat. */
function doorGrab(p: PlacedScreen, w: { x: number; y: number }): number {
  const e = p.panes.find((q) => q.on === p.door?.on);
  return e && p.door ? ((w.x - e.a[0]) * (e.b[0] - e.a[0]) + (w.y - e.a[1]) * (e.b[1] - e.a[1])) / e.len - p.door.s : 0;
}

// ---------------------------------------------------------------- 3D & potongan

type V3 = [number, number, number];
/** Titik di garis P + t·v yang paling dekat dengan sinar kursor. */
function onAxis(r: { o: V3; d: V3 }, P: V3, v: V3): number | null {
  const l = Math.hypot(...r.d) || 1;
  const d = r.d.map((x) => x / l);
  const w = [P[0] - r.o[0], P[1] - r.o[1], P[2] - r.o[2]];
  const b = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  if (1 - b * b < 0.01) return null;
  return (b * (d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) - (v[0] * w[0] + v[1] * w[1] + v[2] * w[2])) / (1 - b * b);
}
const onFloor = (r: { o: V3; d: V3 }, z: number): Pt | null => {
  if (Math.abs(r.d[2]) < 1e-6) return null;
  const t = (z - r.o[2]) / r.d[2];
  return t > 0 && t < 300 ? [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t] : null;
};
type Mode3 = 'body' | 'DOOR' | 'H' | NicheGrip | 'F' | `w${number}`;
type Live3 = { mode: Mode3; g: number[]; scr?: PlacedScreen; nic?: PlacedNiche; wp?: { side: number; cm: number } };

/** Pegangan shower screen, niche, atau pita waterproofing di 3D dan di gambar potongan. */
export const Bath3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; id: string; floor: number; mobile?: boolean; onSite: (s: RabSiteModel) => void; requestDraw: () => void }>(function Bath3D({ site, id, floor, mobile, onSite, requestDraw }, ref) {
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<Live3 | null>(null);
  const liveRef = React.useRef(live);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, id]);
  const put = (l: Live3 | null) => {
    liveRef.current = l;
    setLive(l);
  };
  const svgRef = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);
  const key = id.slice(4);
  const scr0 = id.startsWith('scr:') ? (screensOf(site).find((p) => p.s.id === key && p.floor === floor) ?? null) : null;
  const nic0 = id.startsWith('nic:') ? (nichesOf(site).find((p) => p.n.id === key && p.floor === floor) ?? null) : null;
  const walls = id.startsWith('wp:') ? bathHosts(site).filter((h) => h.room.id === id.slice(3)) : [];
  const up = upstandM(site);
  const v3 = (q: Pt): V3 => [q[0], q[1], 0];
  /** Kursor → [m sepanjang dinding, m dari lantai jadi] di muka dinding. */
  const onWall = (r: { o: V3; d: V3 }, h: BathHost): Pt | null => {
    const den = r.d[0] * h.f.n[0] + r.d[1] * h.f.n[1];
    if (Math.abs(den) < 0.02) return null;
    const o = hostLocal(h, r.o[0], r.o[1]);
    const t = (h.t2 - o[1]) / den;
    if (!(t > 0) || (t > 300 && !cam?.flat)) return null;
    return [o[0] + (r.d[0] * h.f.d[0] + r.d[1] * h.f.d[1]) * t, r.o[2] + r.d[2] * t - h.z0];
  };
  /** Nilai yang diseret untuk satu mode (dibandingkan dengan nilai saat mulai). */
  const read = (e: { clientX: number; clientY: number }, m: Mode3): number[] | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const one = (P: V3, v: V3) => {
      const t = onAxis(r, P, v);
      return t == null ? null : [t];
    };
    if (scr0) {
      const h = scr0.host;
      const c = hostPt(h, scr0.off + scr0.w / 2, h.t2 + scr0.d / 2);
      const z = h.z0 + scr0.curb;
      if (m === 'H') return one([...hostPt(h, scr0.off + scr0.w / 2, h.t2 + scr0.d), h.z0], [0, 0, 1]);
      if (m === 'L' || m === 'R') return one([...hostPt(h, 0, h.t2 + scr0.d / 2), z], v3(h.f.d));
      if (m === 'F') return one([...hostPt(h, scr0.off + scr0.w / 2, 0), z], v3(h.f.n));
      if (cam.flat) return one([c[0], c[1], z], v3(h.f.d));
      return onFloor(r, m === 'DOOR' ? h.z0 + scr0.h / 2 : z);
    }
    if (nic0) return m === 'DEEP' ? one([...hostPt(nic0.host, nic0.off + nic0.w / 2, 0), nic0.host.z0 + nic0.z + nic0.h / 2], v3(nic0.host.f.n)) : onWall(r, nic0.host);
    const h = walls.find((x) => m === `w${x.side}`);
    return h ? onWall(r, h) : null;
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = liveRef.current;
      const v = l && read(e, l.mode);
      if (!l || !v) return;
      const d = v.map((x, i) => x - l.g[i]);
      const free = e.shiftKey;
      if (scr0) {
        const h = scr0.host;
        const m = l.mode;
        const next =
          m === 'body' ? (cam?.flat ? placeScreen(h, sizeScreen(scr0, { off: scr0.off + d[0] }, free)) : dragScreen(site, scr0, d[0], d[1], free))
          : m === 'DOOR' ? placeScreen(h, cam?.flat ? scr0.s : moveScreenDoor(scr0, v[0], v[1], doorGrab(scr0, { x: l.g[0], y: l.g[1] })))
          : placeScreen(h, sizeScreen(scr0, m === 'H' ? { h: scr0.h + d[0] } : m === 'F' ? { d: scr0.d + d[0] } : m === 'L' ? { off: scr0.off, w: scr0.w - d[0] } : { w: scr0.w + d[0] }, free));
        return put({ ...l, scr: next });
      }
      if (nic0) {
        const m = l.mode;
        const n = m === 'body' ? moveNiche(nic0, nic0.off + d[0], nic0.z + d[1], free) : sizeNiche(nic0, m as NicheGrip, m === 'DEEP' ? -d[0] : m === 'L' || m === 'R' ? d[0] : d[1], free);
        return put({ ...l, nic: placeNiche(nic0.host, n) });
      }
      const side = Number(l.mode.slice(1));
      const h = walls.find((x) => x.side === side);
      if (!h) return;
      const top = cm(h.H);
      const raw = Math.max(0, Math.min(top, v[1] * 100));
      const near = [0, ...WP_STEPS, top].find((q) => Math.abs(q - raw) < 6);
      put({ ...l, wp: { side, cm: free ? Math.round(raw) : (near ?? Math.round(raw / 5) * 5) } });
    },
    () => {
      const l = liveRef.current;
      put(null);
      if (!l) return;
      if (l.scr && JSON.stringify(l.scr.s) !== JSON.stringify(scr0?.s) && (!screenError(site, l.scr) || (scr0 && screenError(site, scr0)))) onSite(saveScreen(site, l.scr.s.id, l.scr.host.room.id, l.scr.s));
      if (l.nic && JSON.stringify(l.nic.n) !== JSON.stringify(nic0?.n) && (!nicheError(site, l.nic) || (nic0 && nicheError(site, nic0)))) onSite(saveNiche(site, l.nic.n.id, l.nic.host.room.id, l.nic.n));
      if (l.wp) onSite(setWp(site, id.slice(3), l.wp.cm, l.wp.side));
    },
    () => put(null),
  );
  const start = (e: React.PointerEvent, mode: Mode3) => {
    if (e.button !== 0) return;
    const g = read(e, mode);
    if (!g) return;
    e.stopPropagation();
    e.preventDefault();
    put({ mode, g });
  };
  const px = (q: Pt, z: number) => cam?.project(q[0], q[1], z) ?? null;
  const R = mobile ? 13 : 9;
  const none = { touchAction: 'none' as const };
  const cls = 'pointer-events-auto cursor-move';
  const grip = (m: Mode3, q: [number, number] | null, label: string, soft = false) => q && <rect key={m} x={q[0] - R * 0.8} y={q[1] - R * 0.8} width={R * 1.6} height={R * 1.6} rx={soft ? R : 3} fill={live?.mode === m ? '#facc15' : soft ? '#ffedd5' : '#fff'} stroke={INK} strokeWidth={2.5} className={cls} style={none} data-testid={`bath3d-${m}`} aria-label={label} onPointerDown={(e) => start(e, m)} />;
  const hint = (q: [number, number] | null, text: string) => q && <text x={q[0]} y={q[1] - 26} fontSize={13} fontWeight={700} textAnchor="middle" fill="#fff" stroke="#0f172a" strokeWidth={3} paintOrder="stroke" data-testid="bath3d-hint">{text}</text>;
  const poly = (l: ([number, number] | null)[]) => (l.every(Boolean) ? l.map((q) => q!.join(',')).join(' ') : null);
  /** Arah v tegak lurus gambar potongan: pegangannya tidak berguna. */
  const seen = (v: Pt) => {
    if (!cam?.flat) return true;
    const a = cam.project(0, 0, 0);
    const b = cam.project(v[0], v[1], 0);
    return !!a && !!b && Math.abs(b[0] - a[0]) > 0.35 * Math.abs((cam.project(0, 0, 1)?.[1] ?? 0) - a[1]);
  };
  let body: React.ReactNode = null;
  if (cam && scr0) {
    const p = live?.scr ?? scr0;
    const h = p.host;
    const bad = screenError(site, p);
    const [zb, zt] = [h.z0 + p.curb, h.z0 + p.h];
    const foot = poly(p.corners.map((q) => px(q, zb)));
    const mid = h.t2 + p.d / 2;
    const D = p.door;
    const e = D && p.panes.find((q) => q.on === D.on);
    const dAt = (s: number): Pt => [e!.a[0] + ((e!.b[0] - e!.a[0]) * s) / e!.len, e!.a[1] + ((e!.b[1] - e!.a[1]) * s) / e!.len];
    const leaf = D && e ? poly([px(dAt(D.s), zb), px(dAt(D.s + D.w), zb), px(dAt(D.s + D.w), zt), px(dAt(D.s), zt)]) : null;
    const m = live?.mode;
    body = (
      <>
        {p.panes.map((q) => {
          const g = poly([px(q.a, zb), px(q.b, zb), px(q.b, zt), px(q.a, zt)]);
          return g && <polygon key={q.on} points={g} fill={bad ? '#ef4444' : '#38bdf8'} fillOpacity={live ? 0.3 : 0.1} stroke={bad ? BAD : INK} strokeWidth={1.5} pointerEvents="none" />;
        })}
        {foot && <polygon points={foot} fill={bad ? '#ef4444' : '#38bdf8'} fillOpacity={0.3} stroke={bad ? BAD : INK} strokeWidth={cam.flat ? 10 : 2} strokeOpacity={cam.flat ? 0.45 : 1} className={cls} style={none} data-testid="bath3d-body" aria-label="Seret shower screen di lantai" onPointerDown={(ev) => start(ev, 'body')} />}
        {leaf && !cam.flat && <polygon points={leaf} fill="#f59e0b" fillOpacity={0.18} stroke="#b45309" strokeWidth={1.5} className="pointer-events-auto cursor-grab" style={none} data-testid="bath3d-DOOR" aria-label="Seret pintu shower di sepanjang kaca" onPointerDown={(ev) => start(ev, 'DOOR')} />}
        {seen(h.f.d) && grip('L', px(hostPt(h, p.off, mid), zb), 'Tepi awal shower')}
        {seen(h.f.d) && grip('R', px(hostPt(h, p.off + p.w, mid), zb), 'Tepi akhir shower')}
        {seen(h.f.n) && grip('F', px(hostPt(h, p.off + p.w / 2, h.t2 + p.d), zb), 'Kedalaman shower')}
        {grip('H', px(hostPt(h, p.off + p.w / 2, h.t2 + p.d), zt), 'Tinggi kaca shower', true)}
        {(live || bad) && hint(px(hostPt(h, p.off + p.w / 2, h.t2 + p.d), zt), bad || (m === 'H' ? `tinggi ${cmT(p.h)} cm` : m === 'body' ? `${f2(p.off - h.s0)} m · ${f2(h.s1 - p.off - p.w)} m` : m === 'DOOR' && D ? `pintu di ${EDGE_LABEL[D.on].toLowerCase()}` : `${cmT(p.w)} × ${cmT(p.d)} cm`))}
      </>
    );
  } else if (cam && nic0) {
    const p = live?.nic ?? nic0;
    const h = p.host;
    // Dinding membelakangi kamera: pegangannya disembunyikan.
    if (hostLocal(h, cam.eye[0], cam.eye[1])[1] > h.t2) {
      const bad = nicheError(site, p);
      const P = (o: number, z: number, k = h.t2) => px(hostPt(h, o, k), h.z0 + z);
      const [a, b, c, d] = [p.off, p.off + p.w, p.z, p.z + p.h];
      const g = poly([P(a, c), P(b, c), P(b, d), P(a, d)]);
      body = g && (
        <>
          <polygon points={g} fill={bad ? '#ef4444' : '#fbbf24'} fillOpacity={live ? 0.35 : 0.12} stroke={bad ? BAD : INK} strokeWidth={2} className={cls} style={none} data-testid="bath3d-body" aria-label="Seret niche di muka dinding" onPointerDown={(e) => start(e, 'body')} />
          {grip('L', P(a, (c + d) / 2), 'Tepi awal niche')}
          {grip('R', P(b, (c + d) / 2), 'Tepi akhir niche')}
          {grip('T', P((a + b) / 2, d), 'Tepi atas niche')}
          {grip('B', P((a + b) / 2, c), 'Tepi bawah niche')}
          {!cam.flat && grip('DEEP', P(a, c, h.t2 - p.deep), 'Kedalaman niche', true)}
          {(live || bad) && hint(P((a + b) / 2, d), bad || (live?.mode === 'body' ? `${f2(p.off - h.s0)} m dari ujung · ${cmT(p.z)} cm dari lantai` : live?.mode === 'DEEP' ? `dalam ${cmT(p.deep)} cm` : `${cmT(p.w)} × ${cmT(p.h)} cm`))}
        </>
      );
    }
  } else if (cam)
    body = walls.map((h) => {
      if (hostLocal(h, cam.eye[0], cam.eye[1])[1] <= h.t2 || !seen(h.f.d)) return null;
      const v = live?.wp?.side === h.side ? live.wp.cm / 100 : Math.min(h.H, wpHeight(site, h.room, h.side, up));
      const P = (o: number, z: number) => px(hostPt(h, o, h.t2 + 0.01), h.z0 + z);
      const g = poly([P(h.s0, 0), P(h.s1, 0), P(h.s1, v), P(h.s0, v)]);
      const top = P((h.s0 + h.s1) / 2, v);
      return g && (
        <g key={h.side} data-testid="bath3d-wp">
          <polygon points={g} fill="#0d9488" fillOpacity={0.35} stroke="#0f766e" strokeWidth={1.5} pointerEvents="none" />
          {hint(top, `${cmT(v)} cm`)}
          {grip(`w${h.side}`, top, `Tinggi waterproofing sisi ${h.side + 1}`)}
        </g>
      );
    });
  return <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-20 h-full w-full" data-testid="bath3d-svg">{body}</svg>;
});

// ---------------------------------------------------------------- isian

const inp = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900 disabled:bg-slate-50';
const lbl = 'flex min-w-0 flex-col gap-0.5 font-semibold text-slate-600';
function Num({ label, value, id, readOnly, onPut }: { label: string; value: number; id: string; readOnly?: boolean; onPut: (m: number) => void }) {
  return (
    <label className={lbl}>
      {label}
      <DraftNumber value={cm(value)} decimals={1} disabled={readOnly} onCommit={(v) => onPut(Math.max(0, v) / 100)} className={inp} aria-label={`${label} (cm)`} data-testid={`bath-${id}`} />
    </label>
  );
}
function SidePick({ site, host, readOnly, onHost }: { site: RabSiteModel; host: BathHost; readOnly?: boolean; onHost: (h: BathHost) => void }) {
  const mine = bathHosts(site).filter((h) => h.room.id === host.room.id);
  return (
    <label className={lbl}>
      Dinding
      <select className="h-8 w-full rounded-control border border-slate-200 bg-white px-1.5 text-xs font-semibold text-slate-900" disabled={readOnly} value={host.side} onChange={(e) => {
        const h = mine.find((x) => x.side === Number(e.target.value));
        if (h) onHost(h);
      }} data-testid="bath-side">
        {roomSideLabels(host.room, site).map((nm, i) => <option key={i} value={i} disabled={!mine.some((x) => x.side === i)}>{nm}</option>)}
      </select>
    </label>
  );
}

function ScreenFields({ site, p, readOnly, onSite, onGone }: { site: RabSiteModel; p: PlacedScreen; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onGone?: () => void }) {
  const [err, setErr] = React.useState('');
  const { s, host: h } = p;
  const bad = screenError(site, p);
  const put = (n: RabShowerScreen, host = h) => {
    const why = screenError(site, placeScreen(host, n));
    setErr(why);
    if (!why || bad) onSite(saveScreen(site, s.id, host.room.id, n));
  };
  const set = (q: Partial<RabShowerScreen>) => put({ ...s, ...q });
  const D = p.door;
  /** Keadaan satu sisi: kaca, kaca berpintu, atau terbuka. */
  const edge = (on: ScreenEdge, v: 'GLASS' | 'DOOR' | 'OPEN') => {
    const open = (s.open || []).filter((x) => x !== on);
    const e = p.free.find((q) => q.on === on)!;
    const w = Math.min(D?.w ?? 0.6, e.len);
    set({ open: v === 'OPEN' ? [...open, on] : open, door: v === 'DOOR' ? { on, w, s: Math.max(0, (e.len - w) / 2), ...(s.door?.slide ? { slide: true } : {}) } : s.door?.on === on ? undefined : s.door });
  };
  return (
    <>
      <div className="grid grid-cols-4 gap-2">
        <div className="col-span-2"><SidePick site={site} host={h} readOnly={readOnly} onHost={(n) => put(sizeScreen(placeScreen(n, { ...s, side: n.side, off: n.s0 }), { off: n.s0 }), n)} /></div>
        <Num label="Dari ujung" value={p.off - h.s0} id="off" readOnly={readOnly} onPut={(v) => put(sizeScreen(p, { off: h.s0 + v }, true))} />
        <Num label="Tanggul" value={p.curb} id="curb" readOnly={readOnly} onPut={(v) => set({ curb: v > 0 ? Math.round(v * 1000) / 10 : undefined })} />
        <Num label="Lebar" value={p.w} id="w" readOnly={readOnly} onPut={(v) => put(sizeScreen(p, { w: v }, true))} />
        <Num label="Dalam" value={p.d} id="d" readOnly={readOnly} onPut={(v) => put(sizeScreen(p, { d: v }, true))} />
        <Num label="Tinggi" value={p.h} id="h" readOnly={readOnly} onPut={(v) => put(sizeScreen(p, { h: v }, true))} />
        {D ? <Num label="Lebar pintu" value={D.w} id="door-w" readOnly={readOnly} onPut={(v) => set({ door: { ...s.door!, w: v } })} /> : <span className="self-end pb-2 text-slate-500">dalam cm</span>}
      </div>
      <div className="flex flex-col gap-1">
        {p.free.map((e) => (
          <div key={e.on} className="flex items-center justify-between gap-2" role="radiogroup" aria-label={`Kaca ${EDGE_LABEL[e.on]}`}>
            <span className="font-semibold text-slate-600">{EDGE_LABEL[e.on]} <span className="font-normal text-slate-500">{cmT(e.len)} cm</span></span>
            <span className="flex gap-1">
              {([['GLASS', 'Kaca'], ['DOOR', 'Kaca + pintu'], ['OPEN', 'Terbuka']] as const).map(([v, l]) => {
                const on = (s.open?.includes(e.on) ? 'OPEN' : D?.on === e.on ? 'DOOR' : 'GLASS') === v;
                return <button key={v} type="button" role="radio" aria-checked={on} disabled={readOnly} className={chip(on)} onClick={() => edge(e.on, v)} data-testid={`bath-edge-${e.on}-${v}`}>{l}</button>;
              })}
            </span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {D && ([[undefined, 'Pintu ayun'], [true, 'Pintu geser']] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={D.slide === !!v} disabled={readOnly} className={chip(D.slide === !!v)} onClick={() => set({ door: { on: D.on, s: D.s, w: D.w, ...(v ? { slide: true } : {}) } })} data-testid={`bath-slide-${v ? 1 : 0}`}>{l}</button>)}
        {[8, 10].map((v) => <button key={v} type="button" aria-pressed={(s.mm ?? SCREEN_MM) === v} disabled={readOnly} className={chip((s.mm ?? SCREEN_MM) === v)} onClick={() => set({ mm: v })} data-testid={`bath-mm-${v}`}>{v} mm</button>)}
        {([['BENING', 'Bening'], ['BURAM', 'Buram']] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={(s.glass ?? 'BENING') === v} disabled={readOnly} className={chip((s.glass ?? 'BENING') === v)} onClick={() => set({ glass: v })} data-testid={`bath-glass-${v}`}>{l}</button>)}
        <label className="flex items-center gap-1.5 font-semibold text-slate-600">
          Profil
          <input type="color" value={s.frame ?? FRAME_COLOR} disabled={readOnly} onChange={(e) => set({ frame: e.target.value })} className="h-8 w-10 cursor-pointer rounded-control border border-slate-200 bg-white p-0.5" aria-label="Warna profil shower" data-testid="bath-frame" />
        </label>
      </div>
      {(err || bad) && <span className="font-semibold text-red-700" role="alert" data-testid="bath-error">{bad || err}</span>}
      {!readOnly && <button type="button" className={`${btnGhostSm} self-start text-red-700`} onClick={() => { onSite(saveScreen(site, s.id, null, null)); onGone?.(); }} data-testid="bath-del"><Trash2 /> Hapus</button>}
    </>
  );
}

function NicheFields({ site, p, readOnly, onSite, onSelect, onGone }: { site: RabSiteModel; p: PlacedNiche; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onSelect?: (id: string) => void; onGone?: () => void }) {
  const [err, setErr] = React.useState('');
  const { n, host: h } = p;
  const bad = nicheError(site, p);
  const put = (q: RabWallNiche, host = h) => {
    const why = nicheError(site, placeNiche(host, q));
    setErr(why);
    if (!why || bad) onSite(saveNiche(site, n.id, host.room.id, q));
  };
  const copy = () => {
    const id = rabUid();
    for (const o of [p.off + p.w + 0.15, p.off - 0.15 - p.w]) {
      const q = { ...moveNiche(p, o, p.z, true), id };
      if (nicheError(site, placeNiche(h, q)) || Math.abs(q.off - o) > 0.02) continue;
      onSite(saveNiche(site, id, h.room.id, q));
      onSelect?.(`nic:${id}`);
      return;
    }
    setErr('Tidak ada tempat untuk salinannya di dinding ini.');
  };
  return (
    <>
      <div className="grid grid-cols-4 gap-2">
        <div className="col-span-2"><SidePick site={site} host={h} readOnly={readOnly} onHost={(t) => put(newSide(site, p, t), t)} /></div>
        <Num label="Dari ujung" value={p.off - h.s0} id="off" readOnly={readOnly} onPut={(v) => put(moveNiche(p, h.s0 + v, p.z, true))} />
        <Num label="Dari lantai" value={p.z} id="z" readOnly={readOnly} onPut={(v) => put(moveNiche(p, p.off, v, true))} />
        <Num label="Lebar" value={p.w} id="w" readOnly={readOnly} onPut={(v) => put({ ...n, w: v })} />
        <Num label="Tinggi" value={p.h} id="h" readOnly={readOnly} onPut={(v) => put({ ...n, h: v })} />
        <Num label="Dalam" value={p.deep} id="deep" readOnly={readOnly} onPut={(v) => put({ ...n, deep: Math.min(v, nicheMaxDeep(h)) })} />
        <label className={lbl}>
          Ambalan
          <DraftNumber value={p.shelves} decimals={0} disabled={readOnly} onCommit={(v) => put({ ...n, n: Math.max(0, Math.min(6, Math.round(v))) })} className={inp} aria-label="Jumlah ambalan niche" data-testid="bath-n" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-slate-500">
        <label className="flex items-center gap-1.5 font-semibold text-slate-600">
          Warna keramik
          <input type="color" value={n.color ?? NICHE_COLOR} disabled={readOnly} onChange={(e) => put({ ...n, color: e.target.value })} className="h-8 w-10 cursor-pointer rounded-control border border-slate-200 bg-white p-0.5" aria-label="Warna keramik niche" data-testid="bath-color" />
        </label>
        Ukuran dalam cm. Paling dalam {cmT(nicheMaxDeep(h))} cm supaya dindingnya tidak tembus.
      </div>
      {(err || bad) && <span className="font-semibold text-red-700" role="alert" data-testid="bath-error">{bad || err}</span>}
      {!readOnly && (
        <div className="flex gap-1.5">
          <button type="button" className={btnGhostSm} onClick={copy} data-testid="bath-copy"><Copy /> Gandakan</button>
          <button type="button" className={`${btnGhostSm} text-red-700`} onClick={() => { onSite(saveNiche(site, n.id, null, null)); onGone?.(); }} data-testid="bath-del"><Trash2 /> Hapus</button>
        </div>
      )}
    </>
  );
}
/** Niche dipindah ke dinding lain: tempat kosong terdekat dari tengahnya, ukuran tetap. */
function newSide(site: RabSiteModel, p: PlacedNiche, h: BathHost): RabWallNiche {
  const base = placeNiche(h, { ...p.n, side: h.side });
  const mid = (h.f.len - p.w) / 2;
  for (let i = 0; i < 60; i++) for (const s of [1, -1]) {
    const q = moveNiche(base, mid + s * i * 0.05, p.z);
    if (!nicheError(site, placeNiche(h, q))) return q;
  }
  return moveNiche(base, mid, p.z);
}

export function BathPanel({ site, id, floor, readOnly, onSite, onSelect, onClose }: { site: RabSiteModel; id: string; floor: number; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onSelect: (id: string) => void; onClose: () => void }) {
  const scr = id.startsWith('scr:') ? screensOf(site).find((p) => p.s.id === id.slice(4) && p.floor === floor) : null;
  const nic = id.startsWith('nic:') ? nichesOf(site).find((p) => p.n.id === id.slice(4) && p.floor === floor) : null;
  const room = scr?.host.room ?? nic?.host.room ?? site.rooms.find((r) => r.id === id.slice(3));
  if (!room) return null;
  return (
    <div className="pointer-events-auto flex max-h-[52dvh] w-[min(25rem,calc(100vw-1.5rem))] flex-col gap-2 overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="bath-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <b className="text-sm text-slate-900">{scr ? 'Shower screen' : nic ? 'Niche dinding' : 'Waterproofing dinding'}</b>
          <div className="truncate text-slate-500">{room.name}{scr ? ` · kaca ${f2(scr.panes.reduce((a, e) => a + e.len, 0) * (scr.h - scr.curb))} m²` : !nic ? ' · tarik garis atasnya di 3D atau Potongan' : ''}</div>
        </div>
        <button type="button" aria-label="Tutup panel kamar mandi" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} data-testid="bath-close">
          <X className="h-4 w-4" />
        </button>
      </div>
      {scr && <ScreenFields site={site} p={scr} readOnly={readOnly} onSite={onSite} onGone={onClose} />}
      {nic && <NicheFields site={site} p={nic} readOnly={readOnly} onSite={onSite} onSelect={onSelect} onGone={onClose} />}
      {!scr && !nic && <WpFields site={site} room={room} readOnly={readOnly} onSite={onSite} />}
    </div>
  );
}
