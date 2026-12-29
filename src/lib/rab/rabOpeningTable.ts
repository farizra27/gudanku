/**
 * Tabel Pintu & Jendela (Daftar Kusen): satu baris per tipe + letak tiap unitnya, dibaca langsung dari denah.
 * Dipakai layar tabel, lembar Gambar Kerja, dan Excel untuk tukang kusen, jadi angkanya selalu sama. Jumlah = baris RAB
 * (ruangan ber-tipe unit dikali jumlah unitnya).
 */
import type { RabOpeningType, RabRoom, RabSiteModel, SwingDir, SwingHand } from '@/types/rab';
import { ALU_WHITE } from './rab3d';
import { cornerRows } from './rabCornerGlass';
import { floorName } from './rabFloors';
import { linePoint, pointInPoly } from './rabGeom';
import { floorKey, layoutSite, patchOpeningPlacement, placeOpenings, roomPolyOf, type PlacedOpening, type Rect } from './rabPlan';
import { holeH, holeW, windowSill } from './rabOpeningSize';
import { isPanel } from './rabPanel';
import { splitText } from './rabLeaves';
import { isCustom, jointLen, paneRects, paneSummary } from './rabWindowPanes';
import { GARAGE_MODEL, GARAGE_PANEL, isGarage, isOverhead, isTrack } from './rabGarage';
import { roomSideLabels } from './rabRoomShape';
import { openingTypes, unitCount } from './rabRooms';
import { buildXlsx, type XCell, type XRow } from './xlsxWriter';

export interface OpeningUnit {
  /** room_id:opening_idx:unit_idx (sama dengan kunci pintu/jendela di Editor DWG). */
  key: string;
  room: RabRoom;
  opening_idx: number;
  unit_idx: number;
  floor: number;
  side: string;
  through: string | null;
  /** Kiri/kanan dilihat dari dalam ruangan (di denah kiri/kanan = ujung awal/akhir dinding, jadi bisa kebalikannya). */
  hand: SwingHand;
  /** true: kiri di denah = kanan dari dalam ruangan. */
  swap: boolean;
  dir: SwingDir;
  /** Jarak tepi luar kusen dari awal dinding (m). */
  off: number;
  /** Ambang bawah (m); null untuk pintu. */
  sill: number | null;
  /** Unit kembar (rumah deret) yang diwakili. */
  n: number;
}
export interface OpeningRow {
  key: string;
  /** 29 Des: kaki pintu garasi turun sejauh ini (m) mengikuti lantai landai; tinggi `type` sudah termasuk. */
  sink: number;
  type: RabOpeningType;
  n: number;
  units: OpeningUnit[];
  /** Ukuran luar kusen (m) = bolongan dinding. */
  fw: number;
  fh: number;
  sill: number | null;
  /** Panjang batang kusen per unit (m'): pintu 2 tiang + ambang atas, jendela keliling. */
  frame: number;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** cm, tanpa nol berlebih: 82,5. */
export const cmOf = (m: number) => (Math.round(m * 1000) / 10).toLocaleString('id-ID');

const other = (h: SwingHand): SwingHand => (h === 'LEFT' ? 'RIGHT' : 'LEFT');

/** Apakah "Kiri" di denah menjadi kanan bagi orang yang berdiri di dalam ruangan menghadap bukaannya. */
function handSwapped(o: PlacedOpening, r: RabRoom, rc: Rect): boolean {
  const at = (t: number, off = 0) => linePoint(o.o, o.c, t, o.ang, off);
  const mid = (o.a + o.b) / 2;
  const m = at(mid);
  const p = at(mid, 0.05);
  const inside = pointInPoly(roomPolyOf(r, rc), p[0], p[1]) ? 1 : -1;
  const f = [(m[0] - p[0]) * inside, (m[1] - p[1]) * inside];
  // Sumbu y denah ke bawah: kiri dari arah pandang (fx, fy) = (fy, -fx).
  const start = at(o.rev ? o.b : o.a);
  return (start[0] - m[0]) * f[1] - (start[1] - m[1]) * f[0] < 0;
}

/** Deret unit cermin: unit genap berpintu kebalikannya. */
export const mirrorNote = (site: RabSiteModel) => (site.unit_layout?.mode === 'MIRROR' && (site.unit_layout.count || 1) > 1 ? 'Untuk unit yang dicerminkan, kiri dan kanan dibalik.' : '');
export const HAND_NOTE = 'Kiri/kanan dilihat dari dalam ruangan.';

export function openingRows(site: RabSiteModel): OpeningRow[] {
  const pos = layoutSite(site);
  const rooms = new Map(site.rooms.map((r) => [r.id, r]));
  const by = new Map<string, OpeningUnit[]>();
  const sunk = new Map<string, PlacedOpening>();
  for (const o of placeOpenings(site, pos)) {
    const r = rooms.get(o.room_id);
    if (!r || o.opening_idx < 0) continue;
    const swap = handSwapped(o, r, pos.get(r.id)!);
    // 29 Des: pintu garasi yang turun mengikuti lantai landai punya tinggi sendiri → baris sendiri.
    const kt = `${o.type.id}|${o.sink ?? 0}`;
    if (o.sink) sunk.set(kt, o);
    by.set(kt, [
      ...(by.get(kt) || []),
      {
        key: `${o.room_id}:${o.opening_idx}:${o.unit_idx}`,
        room: r,
        opening_idx: o.opening_idx,
        unit_idx: o.unit_idx,
        floor: floorKey(r),
        side: roomSideLabels(r, site)[o.side] ?? '',
        through: o.through,
        hand: swap ? other(o.hand) : o.hand,
        swap,
        dir: o.dir,
        off: r3(o.rev ? o.wall_b - o.b : o.a - o.wall_a),
        sill: o.type.kind === 'JENDELA' ? (o.sill ?? windowSill(site, o.type)) : null,
        n: unitCount(site.unit_types, r.unit_type_id),
      },
    ]);
  }
  return openingTypes(site)
    .filter((t) => t.kind === 'PINTU' || t.kind === 'JENDELA')
    .flatMap((t): { key: string; type: RabOpeningType }[] => {
      const low = [...sunk].filter(([, o]) => o.type.id === t.id);
      const own = low.map(([key, o]) => ({ key, type: { ...o.type, name: `${t.name} (turun ${Math.round(o.sink! * 1000) / 10} cm)` } }));
      return low.length && !by.has(`${t.id}|0`) ? own : [{ key: `${t.id}|0`, type: t }, ...own];
    })
    .map(({ key, type }) => {
      const units = (by.get(key) || []).sort((a, b) => a.floor - b.floor || a.room.name.localeCompare(b.room.name, 'id'));
      const [fw, fh] = [r3(holeW(type)), r3(holeH(type))];
      return { key, sink: sunk.get(key)?.sink ?? 0, type, units, n: units.reduce((a, u) => a + u.n, 0), fw, fh, sill: type.kind === 'JENDELA' ? windowSill(site, type) : null, frame: r3((type.kind === 'PINTU' ? 2 * fh + fw : 2 * (fh + fw)) + jointLen(type)) };
    })
    .sort((a, b) => (a.type.kind === b.type.kind ? a.type.code.localeCompare(b.type.code, 'id', { numeric: true }) : a.type.kind === 'PINTU' ? -1 : 1));
}

export const DOOR_MODEL = { SWING: 'Swing', SLIDING: 'Geser', BARN: 'Geser gantung (barn)', DOUBLE_SWING: 'Double swing', PIVOT: 'Pivot', BIFOLD: 'Double bifold (lipat)' } as const;
export const WINDOW_MODEL = { STANDARD: 'Standar', SWING_H: 'Swing samping', SWING_V: 'Top-hung', DOUBLE_SWING: 'Double swing', CUSTOM: 'Kustom' } as const;
export const modelLabel = (t: RabOpeningType) =>
  t.kind === 'PINTU' && isPanel(t) ? `${(isGarage(t) ? GARAGE_MODEL[t.door_variant || 'SECTIONAL'] : undefined) ?? DOOR_MODEL[(t.door_variant || 'SWING') as keyof typeof DOOR_MODEL]}${splitText(t)}, desain panel` : isGarage(t) ? `${GARAGE_MODEL[t.door_variant || 'SECTIONAL'] ?? DOOR_MODEL[t.door_variant as 'SWING']}${splitText(t)}${t.door_variant === 'ROLLING' ? '' : `, ${GARAGE_PANEL[t.garage!].toLowerCase()}`}` : t.kind === 'PINTU' ? `${DOOR_MODEL[(t.door_variant || 'SWING') as keyof typeof DOOR_MODEL]}${splitText(t)}` : isCustom(t) ? `Kustom ${paneRects(t).length} kaca` : `${WINDOW_MODEL[t.window_variant || 'STANDARD']}${t.window_variant === 'SWING_H' && (t.leaf_count || 1) > 1 ? ` ${t.leaf_count} daun` : ''}`;
const aluName = (c?: string) => (c === ALU_WHITE ? 'putih' : 'hitam');
export const matLabel = (t: RabOpeningType) => {
  // 28 Des: warna daun hanya disebut bila berbeda dari kusennya.
  const leaf = t.leaf_color && t.leaf_color !== t.color && !isPanel(t) && !t.design_id ? t.leaf_color : undefined;
  if (t.mat === 'ALUMINIUM') return `Aluminium ${aluName(t.color)}${leaf && aluName(leaf) !== aluName(t.color) ? `, daun ${aluName(leaf)}` : ''}`;
  return `Kayu${leaf ? `, daun ${leaf.toUpperCase()}` : ''}`;
};

/** Pilihan arah yang berlaku untuk model ini. */
export function swingParts(t: RabOpeningType): { hand: boolean; dir: boolean; slide: boolean } {
  if (t.kind === 'PINTU') {
    const v = t.door_variant || 'SWING';
    return { hand: v !== 'DOUBLE_SWING' && v !== 'BIFOLD' && !isOverhead(v), dir: v !== 'SLIDING', slide: v === 'SLIDING' || v === 'BARN' || isTrack(v) };
  }
  const v = t.window_variant || 'STANDARD';
  if (v === 'CUSTOM') return { hand: false, dir: false, slide: false };
  return { hand: v === 'SWING_H', dir: v !== 'STANDARD', slide: false };
}
export function swingLabel(t: RabOpeningType, hand: SwingHand, dir: SwingDir): string {
  const p = swingParts(t);
  const a = p.hand ? `${p.slide ? 'Geser' : 'Engsel'} ${hand === 'LEFT' ? 'kiri' : 'kanan'}` : '';
  const b = p.dir ? (p.slide ? `daun di ${dir === 'IN' ? 'dalam' : 'luar'}` : `ke ${dir === 'IN' ? 'dalam' : 'luar'}`) : '';
  const s = [a, b].filter(Boolean).join(', ');
  return s ? s[0].toUpperCase() + s.slice(1) : '-';
}
/** Arah semua unit satu tipe: "Kiri, ke dalam" atau "Kiri, ke dalam (2) · Kanan, ke dalam (1)". */
export function swingSummary(q: OpeningRow): string {
  const m = new Map<string, number>();
  for (const u of q.units) m.set(swingLabel(q.type, u.hand, u.dir), (m.get(swingLabel(q.type, u.hand, u.dir)) || 0) + u.n);
  if (!m.size) return swingLabel(q.type, q.type.swing_hand ?? 'LEFT', q.type.swing_dir ?? 'IN');
  return m.size === 1 ? [...m.keys()][0] : [...m].map(([s, n]) => `${s} (${n})`).join(' · ');
}
/** Ambang bawah semua unit: "115" atau "115 / 90" (cm). */
export const sillSummary = (q: OpeningRow) => (q.sill == null ? '-' : [...new Set(q.units.length ? q.units.map((u) => cmOf(u.sill ?? 0)) : [cmOf(q.sill)])].join(' / '));
/** "Kamar 1 (2), Dapur"; lantai disebut bila bangunannya bertingkat. */
export function placeSummary(site: RabSiteModel, q: OpeningRow): string {
  const many = new Set(site.rooms.map(floorKey)).size > 1;
  const m = new Map<string, number>();
  for (const u of q.units) {
    const k = `${u.room.name.trim()}${many ? `, ${floorName(site, u.floor)}` : ''}`;
    m.set(k, (m.get(k) || 0) + u.n);
  }
  return [...m].map(([s, n]) => (n > 1 ? `${s} (${n})` : s)).join('; ') || 'Belum dipasang';
}

const withTypes = (s: RabSiteModel): RabSiteModel => (s.opening_types?.length ? s : { ...s, opening_types: openingTypes(s) });

export function patchType(site: RabSiteModel, id: string, p: Partial<RabOpeningType>): RabSiteModel {
  const s = withTypes(site);
  return { ...s, opening_types: s.opening_types!.map((t) => (t.id === id ? { ...t, ...p } : t)) };
}
/** Arah satu unit, kiri/kanan dari dalam ruangan. */
export const setUnitSwing = (site: RabSiteModel, u: OpeningUnit, hand: SwingHand, dir: SwingDir) =>
  patchOpeningPlacement(site, u.room.id, u.opening_idx, u.unit_idx, { hand: u.swap ? other(hand) : hand, dir });
/** Samakan arah semua unit tipe ini. */
export function setTypeSwing(site: RabSiteModel, id: string, hand: SwingHand, dir: SwingDir): RabSiteModel {
  const units = openingRows(site).filter((q) => q.type.id === id).flatMap((q) => q.units);
  return units.reduce((s, u) => setUnitSwing(s, u, hand, dir), patchType(site, id, { swing_hand: hand, swing_dir: dir }));
}
/** Ganti tipe satu unit saja; letak semua bukaan di dinding itu tetap (yang tadinya dibagi rata otomatis dikunci di tempatnya). */
export function setUnitType(site: RabSiteModel, u: Pick<OpeningUnit, 'room' | 'opening_idx' | 'unit_idx'>, typeId: string): RabSiteModel {
  const s = withTypes(site);
  const room = s.rooms.find((r) => r.id === u.room.id);
  const next = openingTypes(s).find((t) => t.id === typeId);
  const src = room?.openings?.[u.opening_idx];
  if (!room || !next || !src || src.type_id === typeId) return site;
  const n = Math.max(1, Math.round(Number(src.count) || 1));
  const list = room.openings!.map((o) => ({ ...o }));
  if (n === 1 && src.placements?.[0]?.offset == null) list[u.opening_idx] = { ...src, type_id: typeId };
  else {
    const placed = placeOpenings(s).filter((o) => o.room_id === room.id && o.opening_idx >= 0);
    const me = placed.find((o) => o.opening_idx === u.opening_idx && o.unit_idx === u.unit_idx);
    if (!me) return site;
    for (const o of placed.filter((q) => q.side === me.side)) {
      const it = list[o.opening_idx];
      const pl = Array.from({ length: Math.max(it.placements?.length || 0, o.unit_idx + 1) }, (_, i) => ({ ...(it.placements?.[i] || {}) }));
      // Tipe baru lebih lebar/sempit: tengahnya tetap.
      const shift = o === me ? (holeW(me.type) - holeW(next)) / 2 : 0;
      pl[o.unit_idx].offset = Math.max(0, r3((o.rev ? o.wall_b - o.b : o.a - o.wall_a) + shift));
      list[o.opening_idx] = { ...it, placements: pl };
    }
    const o = list[u.opening_idx];
    if (n === 1) list[u.opening_idx] = { ...o, type_id: typeId };
    else {
      const all = [...(o.placements || [])];
      const [own] = all.splice(u.unit_idx, 1);
      list[u.opening_idx] = { ...o, count: n - 1, placements: all };
      list.push({ type_id: typeId, count: 1, side: me.side, placements: [own] });
    }
  }
  return { ...s, rooms: s.rooms.map((r) => (r.id === room.id ? { ...r, openings: list } : r)) };
}

/** Kode yang sudah dipakai tipe lain. */
export const codeTaken = (site: RabSiteModel, id: string, code: string) => openingTypes(site).some((t) => t.id !== id && t.code.trim().toLowerCase() === code.trim().toLowerCase());

/** Excel untuk tukang kusen: lembar ringkas per tipe + lembar letak per unit. Ukuran dalam cm. */
export function openingXlsx(site: RabSiteModel, project: string): Blob {
  const rows = openingRows(site).filter((q) => q.n > 0);
  const c = (v: string | number, s?: XCell['s']): XCell => ({ v, ...(s ? { s } : {}) });
  const num = (v: number): XCell => c(Math.round(v * 100) / 100, Number.isInteger(Math.round(v * 100) / 100) ? 'plainMoney' : 'num');
  const cm = (m: number) => num(Math.round(m * 1000) / 10);
  const head = (l: string[]): XRow => l.map((v) => c(v, 'headDark'));
  const date = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const top = (t: string): XRow[] => [[c(t, 'title')], [c(`${project} · ${date} · ukuran dalam cm. ${HAND_NOTE} ${mirrorNote(site)} Periksa ulang bolongan di lapangan sebelum memotong.`.replace('  ', ' '))], []];
  const corner = cornerRows(site);
  const total = rows.reduce((a, q) => a + q.n * q.frame, 0);
  return buildXlsx([
    {
      name: 'Daftar Kusen',
      colWidths: [8, 24, 22, 11, 11, 13, 13, 13, 18, 26, 9, 15, 15, 48],
      rows: [
        ...top('Tabel Pintu & Jendela'),
        head(['Kode', 'Nama', 'Model', 'Lebar daun', 'Tinggi daun', 'Lebar kusen', 'Tinggi kusen', 'Ambang bawah', 'Bahan', 'Arah bukaan', 'Jumlah', "Kusen/unit (m')", "Total kusen (m')", 'Letak']),
        ...rows.map((q): XRow => [c(q.type.code, 'bold'), c(q.type.name), c(isCustom(q.type) ? `${modelLabel(q.type)}: ${paneSummary(q.type)}` : modelLabel(q.type)), cm(q.type.width), cm(q.type.height), cm(q.fw), cm(q.fh), q.sill == null ? c('-') : sillSummary(q).includes('/') ? c(sillSummary(q)) : cm(q.units[0]?.sill ?? q.sill), c(matLabel(q.type)), c(swingSummary(q)), num(q.n), num(q.frame), num(q.frame * q.n), c(placeSummary(site, q))]),
        [c('Jumlah', 'bold'), ...Array.from({ length: 9 }, () => c('')), num(rows.reduce((a, q) => a + q.n, 0)), c(''), num(total)],
        ...(corner.length ? [[], [c('Kaca sudut', 'bold')], head(['Kode', 'Uraian', '', '', '', '', '', '', 'Bahan', '', 'Jumlah', "Aluminium/unit (m')", "Total (m')", 'Letak']), ...corner.map((q): XRow => [c(q.code, 'bold'), c(q.name), ...Array.from({ length: 6 }, () => c('')), c(`Aluminium ${q.white ? 'putih' : 'hitam'}`), c(''), num(q.n), num(q.alu), num(q.alu * q.n), c(q.parts.join('; '))])] : []),
      ],
    },
    {
      name: 'Letak per unit',
      colWidths: [6, 8, 24, 16, 14, 24, 26, 18, 14, 9],
      rows: [
        ...top('Letak tiap pintu & jendela'),
        head(['No', 'Kode', 'Ruangan', 'Lantai', 'Sisi dinding', 'Tembus ke', 'Arah bukaan', 'Dari ujung dinding', 'Ambang bawah', 'Jumlah']),
        ...rows.flatMap((q) => q.units.map((u) => ({ q, u }))).map(({ q, u }, i): XRow => [num(i + 1), c(q.type.code, 'bold'), c(u.room.name), c(floorName(site, u.floor)), c(u.side), c(u.through ?? '-'), c(swingLabel(q.type, u.hand, u.dir)), cm(u.off), u.sill == null ? c('-') : cm(u.sill), num(u.n)]),
      ],
    },
  ]);
}
