/** Bagian Volume & Belanja: daftar belanja bernomor per tahap, pemeriksaan, dan denah letak bahan tiap pekerjaan (denah + isometri + tabel). */
import type { RabSiteModel } from '@/types/rab';
import { buyChecks, buyList, buyNos, noText, STAGES, unitText, type BuyItem, type BuyList } from '@/lib/rab/rabBuyList';
import { buildModel3, FRAME_COLOR, type Item3, type Kind3, type Model3, type Show3 } from '@/lib/rab/rab3d';
import { allElec } from '@/lib/rab/rabElec';
import { makeOutside } from '@/lib/rab/rabPaint';
import { floorBases, floorWallH, roomElev } from '@/lib/rab/rabElevation';
import { floorName, isRooftopFloor } from '@/lib/rab/rabFloors';
import { roomTile, tileLabel } from '@/lib/rab/rabFloorTile';
import { FIXTURE_POINT } from '@/lib/rab/rabFurniture';
import { linePoint, pointInPoly, type Pt } from '@/lib/rab/rabGeom';
import { allLamps, LAMP_META, lampMountZ } from '@/lib/rab/rabLamp';
import { drawWallT, floorsOf, layoutSite, placeOpenings } from '@/lib/rab/rabPlan';
import { netColor, pipeNetOf } from '@/lib/rab/rabPipeNet';
import { windowSill } from '@/lib/rab/rabOpeningSize';
import { INCH_LABEL, PIPE_LABEL, POINT_LABEL } from '@/lib/rab/rabPlumbing';
import { isWetRoom } from '@/lib/rab/rabPlint';
import { roofFrameOf } from '@/lib/rab/rabRoofFrame';
import { rooftopRooms } from '@/lib/rab/rabRooftop';
import type { Rgb, SheetOp } from '@/lib/rab/rabSheetPdf';
import { columnDims, slabRoomsOn, structureOf } from '@/lib/rab/rabStructure';
import { calcView } from '@/lib/rab/rabAreaRoom';
import { structTypes } from '@/lib/rab/rabStructCheck';
import { isoAt, isoBoxes, isoOps, isoReady, type IsoPart, type IsoReady, type IsoScene } from './workIso';
import { labelAt, nestedIn, spotsOn } from './workSheetArs';
import { BAD_C, baseOps, basePlan, beside, boxOf, circleOp, GAP, grow, hexRgb, legendFig, line, num2, OK_C, polyOp, tableFigs, text, worldFig, type Fig, type Key, type Row } from './workSheetKit';

export interface SheetSize { w: number; h: number }
type P3 = readonly [number, number, number];
/** Satu tanda bahan: letaknya di denah & isometri, warnanya, dan pekerjaan yang memakainya. */
interface Mark {
  label: string;
  color: Rgb;
  re: RegExp;
  /** Bidang (denah), garis, atau titik. `z` = elevasi bawah & `h` = tinggi, untuk isometri. */
  areas?: { f: number; pts: Pt[]; z: number; h?: number }[];
  lines?: { f: number; a: P3; b: P3; w?: number }[];
  dots?: { f: number; at: P3 }[];
  /** Nomor barang ditulis di tiap titik/bidang. */
  tag?: boolean;
}
interface Job { title: string; marks: Mark[]; extra?: RegExp; stage?: number }

const PAL: Rgb[] = [[37, 99, 235], [217, 119, 6], [22, 163, 74], [190, 24, 93], [124, 58, 237], [8, 145, 178], [202, 138, 4], [71, 85, 105], [220, 38, 38], [13, 148, 136], [146, 64, 14], [79, 70, 229]];
const col = (i: number) => PAL[i % PAL.length];
const lit = (c: Rgb, k = 0.6): Rgb => c.map((v) => Math.round(v + (255 - v) * k)) as Rgb;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const starts = (s: string) => new RegExp(`^${esc(s)}`, 'i');

function jobs(site: RabSiteModel): Job[] {
  const cs = calcView(site);
  const st = structureOf(cs);
  const pos = layoutSite(site);
  const base = floorBases(site);
  const z0 = (f: number) => base.get(f) ?? 0;
  const floors = floorsOf(site);
  const live = floors.filter((f) => !isRooftopFloor(site, f));
  const rooms = live.flatMap((f) => spotsOn(site, f).filter((s) => !s.r.area).map((s) => ({ ...s, f, h: floorWallH(site, f) })));
  const t = drawWallT(site);
  const out: Job[] = [];

  // Struktur.
  const types = structTypes(site);
  const box = (a: Pt, b: Pt, w: number): Pt[] => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const n: Pt = [(-(b[1] - a[1]) / L) * (w / 2), ((b[0] - a[0]) / L) * (w / 2)]; return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]]; };
  const sq = (x: number, y: number, w: number, l = w): Pt[] => [[x - w / 2, y - l / 2], [x + w / 2, y - l / 2], [x + w / 2, y + l / 2], [x - w / 2, y + l / 2]];
  const beam = (ks: string[], top: boolean) => types.filter((q) => ks.includes(q.kind)).flatMap((q) => q.els.filter((e) => e.s.b).map((e) => ({ f: e.floor, pts: box(e.s.a as Pt, e.s.b as Pt, q.w), z: top ? z0(e.floor) + floorWallH(site, e.floor) : z0(e.floor) - q.h, h: q.h })));
  const cols = types.filter((q) => q.kind === 'K1' || q.kind === 'KP').flatMap((q) => q.els.map((e) => ({ f: e.floor, k: q.kind, pts: sq(e.s.a[0], e.s.a[1], columnDims(st, { kind: q.kind as 'K1' | 'KP' } as Parameters<typeof columnDims>[1]).w), x: e.s.a[0], y: e.s.a[1], z: z0(e.floor), h: floorWallH(site, e.floor) })));
  const low = floors[0];
  const slabs = live.flatMap((f) => { const up = floors[floors.indexOf(f) + 1]; if (up == null) return []; const ids = new Set(slabRoomsOn(cs, site, f).slabRooms.map((r) => r.id)); return spotsOn(site, up).filter((s) => ids.has(s.r.id)).map((s) => ({ f, pts: s.poly, z: z0(up) - st.slab_t, h: st.slab_t })); });
  out.push({ title: 'Struktur', stage: 0, extra: /bekisting|pembesian/i, marks: [
    { label: 'Pondasi telapak', color: col(1), re: /telapak|cakar ayam|footplat/i, areas: cols.filter((c) => c.k === 'K1' && c.f === low).map((c) => ({ f: c.f, pts: sq(c.x, c.y, st.foot_size), z: z0(low) - st.foot_depth, h: st.foot_t })) },
    { label: 'Pondasi batu kali', color: col(7), re: /batu kali/i, areas: beam(['SLOOF'], false).map((a) => ({ ...a, z: a.z - 0.7, h: 0.7 })) },
    { label: 'Sloof', color: col(5), re: /sloof/i, areas: beam(['SLOOF'], false) },
    { label: 'Plat dak', color: col(4), re: /plat lantai dak|dak lantai/i, areas: slabs },
    { label: 'Kolom', color: col(8), re: /kolom (k1|praktis|induk)/i, areas: cols.map((c) => ({ f: c.f, pts: c.pts, z: c.z, h: c.h })) },
    { label: 'Balok & ring balok', color: col(2), re: /(ring )?balok (\d|induk|anak|\()|ring balok/i, areas: beam(['INDUK', 'ANAK', 'RING'], true) },
  ] });

  // Dinding.
  const wall = (k: (s: string, wet: boolean) => boolean) => rooms.flatMap((r) => r.poly.flatMap((a, i) => (r.r.sides[i] !== 'TERBUKA' && k(String(r.r.sides[i]), isWetRoom(r.r.name)) ? [{ f: r.f, pts: box(a, r.poly[(i + 1) % r.poly.length], t), z: z0(r.f), h: r.h }] : [])));
  out.push({ title: 'Dinding', marks: [
    { label: 'Pasangan dinding, plester & aci', color: col(1), re: /^pasangan (dinding|bata (?!tangga))|plester|acian/i, areas: wall((_, wet) => !wet) },
    { label: 'Dinding ruang basah, ditambah keramik dinding', color: col(0), re: /^pasangan (dinding|bata (?!tangga))|plester|acian|keramik dinding/i, areas: wall((_, wet) => wet) },
  ] });

  // Atap.
  const frames = rooftopRooms(site).flatMap((r) => { const q = roofFrameOf(site, r, pos); return q ? [{ q, f: r.floor ?? floors[floors.length - 1] }] : []; });
  if (frames.length) {
    const mem = (roles: string[]) => frames.flatMap(({ q, f }) => q.members.filter((m) => roles.includes(m.role)).map((m) => ({ f, a: [m.a[0], m.a[1], z0(f) + m.a[2]] as P3, b: [m.b[0], m.b[1], z0(f) + m.b[2]] as P3 })));
    const only = (s: string) => new RegExp(`^${s}`, 'i');
    out.push({ title: 'Atap', extra: /^Pekerjaan Atap$|penutup atap|waterproofing coating/i, marks: [
      { label: 'Reng', color: col(7), re: only('reng '), lines: mem(['RENG']).map((l) => ({ ...l, w: 0.1 })) },
      { label: 'Kuda-kuda', color: col(0), re: only('kanal '), lines: mem(['KAKI', 'TARIK', 'BATANG', 'PENGAKU']) },
      { label: 'Jurai & nok', color: col(8), re: only('nok'), lines: mem(['JURAI']).map((l) => ({ ...l, w: 0.5 })) },
    ] });
  }

  // Lampu & saklar, stop kontak, panel.
  const lampZ = (id: string) => { const r = site.rooms.find((q) => q.id === id); return r ? lampMountZ(site, r, base) : 0; };
  const lamps = allLamps(site);
  const dev = allElec(site);
  const at = (p: (typeof dev)[number]) => ({ f: p.floor, at: [p.x, p.y, z0(p.floor) + p.d.z] as P3 });
  const lampKinds = [...new Set(lamps.map((l) => l.type))];
  out.push({ title: 'Lampu & Saklar', extra: /^Kabel NYM 2/, marks: [
    ...lampKinds.map((k, i): Mark => ({ label: LAMP_META[k].label, color: col(i + 1), re: starts(`Lampu ${LAMP_META[k].label}`), dots: lamps.filter((l) => l.type === k).map((l) => ({ f: l.floor, at: [l.x, l.y, l.z ?? lampZ(l.roomId)] })), tag: true })),
    { label: 'Saklar', color: col(0), re: /^saklar/i, dots: dev.filter((p) => p.d.kind === 'SAKLAR').map(at), tag: true },
  ] });
  out.push({ title: 'Stop Kontak, AC & Panel', extra: /^MCB |^Kabel NYM (3 × 2|4)/, marks: [
    { label: 'Stop kontak', color: col(1), re: /^stop kontak$/i, dots: dev.filter((p) => p.d.kind === 'STOPKONTAK' && p.d.use !== 'AC').map(at), tag: true },
    { label: 'Stop kontak AC', color: col(0), re: /^stop kontak ac/i, dots: dev.filter((p) => p.d.kind === 'STOPKONTAK' && p.d.use === 'AC').map(at), tag: true },
    { label: 'Rumah MCB', color: col(8), re: /^rumah mcb/i, dots: dev.filter((p) => p.d.kind === 'PANEL').map(at), tag: true },
    { label: 'Meteran listrik', color: col(4), re: /^meteran listrik/i, dots: dev.filter((p) => p.d.kind === 'METER').map(at), tag: true },
  ] });

  // Air.
  const net = pipeNetOf(site);
  const sizes = new Map<string, Mark>();
  for (const s of net.segs) {
    const k = `${s.kind}|${s.inch}`;
    const nm = `${PIPE_LABEL[s.kind]} ${INCH_LABEL[s.inch] ?? s.inch}`;
    const m = sizes.get(k) || { label: `Pipa ${nm.toLowerCase()}`, color: hexRgb(netColor(s.kind, s.inch)), re: new RegExp(`${esc(nm)}$`, 'i'), lines: [] };
    m.lines!.push({ f: s.floor, a: s.a, b: s.b, w: Number(s.inch) >= 3 ? 0.6 : 0.35 });
    sizes.set(k, m);
  }
  const pts = new Map<string, Mark>();
  const addPt = (name: string, f: number, p: P3) => { const m = pts.get(name) || { label: name, color: col(pts.size + 1), re: starts(name), dots: [], tag: true }; m.dots!.push({ f, at: p }); pts.set(name, m); };
  for (const q of site.plumbing?.points || []) addPt(POINT_LABEL[q.kind], q.floor, [q.x, q.y, z0(q.floor)]);
  for (const q of site.furniture || []) { const k = FIXTURE_POINT[q.kind]; const f = q.floor ?? 1; if (k) addPt(POINT_LABEL[k], f, [q.x, q.y, z0(f) + 0.4]); else if (q.kind === 'TOWER_AIR') addPt('Tower air', f, [q.x, q.y, z0(f) + 0.5]); }
  out.push({ title: 'Air & Sanitasi', extra: /^(knee|t \(tee\)|ball valve|tutup beton)/i, marks: [...sizes.values(), ...pts.values()] });

  // Plafon, lantai, cat.
  const inside = rooms.map((r) => ({ f: r.f, pts: r.poly }));
  out.push({ title: 'Plafon', marks: [{ label: 'Plafon & rangkanya', color: col(5), re: /plafon gypsum|list profil plafon/i, areas: rooms.filter((r) => !/terbuka|void/i.test(r.r.name)).map((r) => ({ f: r.f, pts: r.poly, z: z0(r.f) + r.h - 0.1 })) }] });
  const tiles = new Map<string, Mark>();
  for (const r of rooms) {
    const tile = roomTile(site, r.r);
    const nm = tile ? tileLabel(tile) : '';
    const m = tiles.get(nm) || { label: nm || 'Keramik lantai', color: col(tiles.size), re: nm ? starts(nm) : /^pasang keramik lantai/i, areas: [], tag: !!nm };
    m.areas!.push({ f: r.f, pts: r.poly, z: z0(r.f) });
    tiles.set(nm, m);
  }
  if (inside.length) out.push({ title: 'Penutup Lantai', extra: /plint|semen warna|keramik lantai/i, marks: [...tiles.values()] });
  const sideOf = (k: (s: string) => boolean) => rooms.flatMap((r) => r.poly.flatMap((a, i) => (k(String(r.r.sides[i])) ? [{ f: r.f, pts: box(a, r.poly[(i + 1) % r.poly.length], t), z: z0(r.f), h: r.h }] : [])));
  out.push({ title: 'Cat', extra: /cat (alkali|dinding|parapet|lisplang)|pengecatan|pengamplasan|cat waterproofing/i, marks: [
    { label: 'Cat dinding dalam', color: col(6), re: /pengecatan dinding|pengamplasan dinding|cat alkali dinding/i, areas: sideOf((s) => s !== 'TERBUKA' && s !== 'LUAR') },
    { label: 'Cat dinding luar', color: col(2), re: /pengecatan dinding|pengamplasan dinding|cat alkali dinding|cat waterproofing eksterior/i, areas: sideOf((s) => s === 'LUAR') },
    { label: 'Cat plafon', color: col(5), re: /pengecatan plafon/i, areas: rooms.map((r) => ({ f: r.f, pts: r.poly, z: z0(r.f) + r.h })) },
  ] });

  // Pintu & jendela.
  const ops = new Map<string, Mark>();
  for (const o of placeOpenings(site)) {
    const r = site.rooms.find((q) => q.id === o.room_id);
    if (!r) continue;
    const f = r.floor ?? 1;
    const [a, b] = [linePoint(o.o, o.c, o.a, o.ang), linePoint(o.o, o.c, o.b, o.ang)];
    const m = ops.get(o.type.code) || { label: `${o.type.code} ${o.type.name}`, color: col(ops.size), re: new RegExp(`tipe ${esc(o.type.code)} \\(`, 'i'), areas: [], tag: true };
    const sill = o.type.kind === 'JENDELA' ? o.sill ?? windowSill(site, o.type) : 0;
    m.areas!.push({ f, pts: box(a, b, t * 1.2), z: z0(f) + sill, h: Number(o.type.height) || 2 });
    ops.set(o.type.code, m);
  }
  out.push({ title: 'Pintu & Jendela', extra: /kunci & engsel|kunci, per/i, marks: [...ops.values()] });
  return out.map((j) => ({ ...j, marks: j.marks.filter((m) => m.areas?.length || m.lines?.length || m.dots?.length) })).filter((j) => j.marks.length);
}

const badge = (x: number, y: number, s: string, c: Rgb): SheetOp[] => { const w = Math.max(3.4, s.length * 1.05 + 1.4); return [{ t: 'poly', pts: [[x - w / 2, y - 1.5], [x + w / 2, y - 1.5], [x + w / 2, y + 1.5], [x - w / 2, y + 1.5]], w: 0.2, c, closed: true, fill: [255, 255, 255] }, text(x, y + 0.6, 1.6, s, { align: 'C', bold: true, c })]; };
/** Titik berdekatan: tulisannya digeser supaya tidak bertumpuk. */
const spread = () => { const used: [number, number, number][] = []; return (x: number, y: number, w: number): [number, number] | null => { for (const [dx, dy] of [[0, 0], [0, -3.6], [0, 3.6], [w + 1, 0], [-w - 1, 0], [w + 1, -3.6], [-w - 1, 3.6]]) { const [a, b] = [x + dx, y + dy]; if (!used.some((u) => Math.abs(u[0] - a) < (u[2] + w) / 2 + 0.2 && Math.abs(u[1] - b) < 3.2)) { used.push([a, b, w]); return [a, b]; } } return null; }; };
const mid = (p: readonly Pt[]): Pt => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

function planOf(site: RabSiteModel, l: BuyList, j: Job, f: number, scale: number): Fig | null {
  const has = j.marks.some((m) => m.areas?.some((a) => a.f === f) || m.lines?.some((a) => a.f === f) || m.dots?.some((a) => a.f === f));
  if (!has) return null;
  const base = basePlan(site, f);
  // Rooftop: garis lantai di bawahnya supaya letaknya terbaca terhadap rumah.
  const under = isRooftopFloor(site, f) ? floorsOf(site).filter((q) => q < f).slice(-1).flatMap((q) => spotsOn(site, q).filter((r) => !r.r.area).map((r) => r.poly)) : [];
  const pts: Pt[] = [...under.flat(), ...j.marks.flatMap((m) => [...(m.areas || []).filter((a) => a.f === f).flatMap((a) => a.pts), ...(m.lines || []).filter((a) => a.f === f).flatMap((a): Pt[] => [[a.a[0], a.a[1]], [a.b[0], a.b[1]]]), ...(m.dots || []).filter((a) => a.f === f).map((a): Pt => [a.at[0], a.at[1]])])];
  const b1 = boxOf(pts);
  const box = grow({ x0: Math.min(b1.x0, base.box.x0), y0: Math.min(b1.y0, base.box.y0), x1: Math.max(b1.x1, base.box.x1), y1: Math.max(b1.y1, base.box.y1) }, 0.15);
  const spots = spotsOn(site, f);
  return worldFig(`Letak ${j.title}, ${floorName(site, f)}`, box, scale, (T) => {
    const ops: SheetOp[] = under.map((p) => polyOp(T, p, 0.12, [203, 213, 225]));
    const place = spread();
    const tags: SheetOp[] = [];
    for (const m of j.marks) for (const a of m.areas || []) if (a.f === f && !(a.h && a.h > 0)) ops.push(polyOp(T, a.pts, 0.1, m.color, lit(m.color, 0.78)));
    ops.push(...baseOps(T, base.prims, [176, 186, 200]));
    for (const m of j.marks) {
      const nos = noText(buyNos(l, m.re).filter((n) => j.stage == null || l.items[n - 1].stage[j.stage] > 0));
      const w = Math.max(3.4, nos.length * 1.05 + 1.4);
      const tag = (x: number, y: number) => { if (!m.tag || !nos) return; const p = place(x, y, w); if (p) tags.push(...badge(p[0], p[1], nos, m.color)); };
      for (const a of m.areas || []) if (a.f === f) {
        if (a.h) ops.push(polyOp(T, a.pts, 0.12, m.color, lit(m.color, m.label.startsWith('Plat') ? 0.85 : 0.45)));
        const s = a.h ? null : spots.find((q) => q.poly === a.pts || mid(q.poly).every((v, i) => Math.abs(v - mid(a.pts)[i]) < 0.01));
        const [x, y] = s ? labelAt(s.poly, nestedIn(s, spots)) : mid(a.pts);
        tag(T.X(x), T.Y(y));
      }
      for (const a of m.lines || []) if (a.f === f) ops.push(line(T.X(a.a[0]), T.Y(a.a[1]), T.X(a.b[0]), T.Y(a.b[1]), a.w ?? 0.3, m.color));
      for (const a of m.dots || []) if (a.f === f) { const [x, y] = [T.X(a.at[0]), T.Y(a.at[1])]; ops.push(circleOp(x, y, 0.7, 0.2, m.color, lit(m.color, 0.3))); tag(x, y - 2.8); }
    }
    return [...ops, ...tags];
  });
}

type Models = { full: Model3; frame: Model3; mep: Model3 };
/** Model 3D dipakai bersama oleh semua isometri; baru dibuat saat diperlukan. */
const modelsOf = (site: RabSiteModel): Models => {
  const memo: Partial<Models> = {};
  const get = <K extends keyof Models>(k: K, show?: Show3): Models[K] => (memo[k] ??= buildModel3(site, show ? { show } : {})) as Models[K];
  return { get full() { return get('full'); }, get frame() { return get('frame', { frame: true }); }, get mep() { return get('mep', { mep: true, listrik: true, pipa: true }); } };
};
const PALE: Rgb = [203, 213, 225];
const WALLS = new Set<Kind3>(['WALL', 'KUDA', 'ROSTER']);
const isWall = (i: Item3) => WALLS.has(i.kind) || i.sub === 'PARAPET';

/** Isometri satu pekerjaan: seluruh rumah, atau per lantai bila lantai atas menutupi lantai di bawahnya. */
function isoViews(site: RabSiteModel, j: Job, M: Models): { name: string; scene: IsoScene }[] {
  const base = floorBases(site);
  const floors = floorsOf(site);
  const live = floors.filter((f) => !isRooftopFloor(site, f));
  const outline = (fl: number[]): Pt[][] => fl.flatMap((f) => spotsOn(site, f).filter((q) => !q.r.area).map((q) => q.poly.map((p) => isoAt(p[0], p[1], roomElev(site, q.r, base)))));
  const mark = (s: string) => j.marks.find((m) => m.label.startsWith(s))?.color;
  const low = (f: number): IsoPart[] => M.full.items.filter((i) => i.floor === f && isWall(i) && i.low !== false).map((it) => ({ it, c: PALE }));
  const slab = (f: number): IsoPart[] => M.full.items.filter((i) => i.floor === f && i.kind === 'FLOOR').map((it) => ({ it, c: [226, 232, 240] as Rgb }));
  const per = (make: (f: number) => IsoScene | null, list = live) => list.flatMap((f) => { const scene = make(f); return scene && (scene.parts.length || scene.dots?.length) ? [{ name: floorName(site, f), scene }] : []; });
  const rooms = new Map(floors.map((f) => [f, spotsOn(site, f)]));
  /** Ruangan yang disentuh muka dinding di titik ini. */
  const roomAt = (f: number, x: number, y: number, nx: number, ny: number) => { const [a, b] = [x + nx * 0.12, y + ny * 0.12]; return rooms.get(f)?.find((q) => pointInPoly(q.poly as Pt[], a, b)); };

  if (j.title === 'Struktur') {
    const c = (i: Item3): Rgb | undefined => (i.kind === 'FOOT' ? (i.gsub === 'CAKAR' ? mark('Pondasi telapak') : mark('Pondasi batu')) : i.kind === 'SLOOF' ? mark('Sloof') : i.kind === 'COLUMN' ? mark('Kolom') : i.kind === 'BEAM' ? mark('Balok') : i.kind === 'FLOOR' && i.color !== FRAME_COLOR.BASE ? mark('Plat') : i.kind === 'STAIR' ? PALE : undefined);
    return [{ name: '', scene: { parts: M.frame.items.flatMap((it) => { const q = c(it); return q ? [{ it, c: q, ...(it.kind === 'FLOOR' ? { a: 1 } : {}) }] : []; }) } }];
  }
  if (j.title === 'Atap') {
    const top = live[live.length - 1];
    const c = (i: Item3) => (i.color === FRAME_COLOR.HIP ? mark('Jurai') : i.color === FRAME_COLOR.RENG ? mark('Reng') : mark('Kuda-kuda')) ?? PALE;
    return [{ name: '', scene: { parts: [...M.frame.items.filter((i) => i.kind === 'TRUSS').map((it) => ({ it, c: c(it) })), ...M.full.items.filter((i) => i.floor >= top && i.low !== true && (isWall(i) || i.kind === 'FLOOR')).map((it) => ({ it, c: PALE, ...(it.kind === 'KUDA' ? { a: 1 } : {}) }))] } }];
  }
  if (j.title === 'Dinding' || j.title === 'Cat') {
    const paint = j.title === 'Cat';
    const outside = paint ? makeOutside(site) : null;
    const [dry, wet] = paint ? [mark('Cat dinding dalam') ?? PALE, mark('Cat dinding luar') ?? PALE] : [mark('Pasangan') ?? PALE, mark('Dinding ruang basah') ?? PALE];
    return per((f) => ({
      parts: [...M.full.items.filter((i) => i.floor === f && isWall(i) && i.low !== true).map((it): IsoPart => ({ it, c: (x, y, z, nx, ny) => {
        if (Math.abs(nx) + Math.abs(ny) < 0.1) return dry;
        if (paint) return outside!(x + nx * 0.12, y + ny * 0.12, z) ? wet : dry;
        const q = roomAt(f, x, y, nx, ny);
        return q && isWetRoom(q.r.name) ? wet : dry;
      } })), ...slab(f)],
    }), floors);
  }
  if (j.title === 'Penutup Lantai') {
    const of = new Map(j.marks.flatMap((m) => (m.areas || []).flatMap((a) => (rooms.get(a.f) || []).filter((q) => q.poly === a.pts || q.poly.every((p, i) => Math.abs(p[0] - (a.pts[i]?.[0] ?? 1e9)) < 1e-6 && Math.abs(p[1] - a.pts[i][1]) < 1e-6)).map((q) => [q.r.id, m.color] as const))));
    return per((f) => ({ parts: [...M.full.items.filter((i) => i.floor === f && i.kind === 'FLOOR').map((it) => ({ it, c: of.get(it.roomId ?? '') ?? ([226, 232, 240] as Rgb) })), ...low(f)] }));
  }
  if (j.title === 'Plafon') {
    const c = mark('Plafon') ?? PALE;
    return per((f) => {
      const own = M.full.items.filter((i) => i.floor === f && i.kind === 'CEIL');
      const ceil = own.map((it): IsoPart => ({ it, c, a: 1 }));
      // Ruangan tanpa Ceiling Clearance tidak punya plafon di model 3D: bidangnya digambar tepat di bawah dak.
      const has = new Set(own.map((i) => i.roomId));
      const done = (rooms.get(f) || []).filter((q) => has.has(q.r.id)).map((q) => mid(q.poly));
      const plain: IsoPart[] = j.marks.flatMap((m) => (m.areas || []).filter((a) => a.f === f && !done.some((q) => Math.hypot(q[0] - mid(a.pts)[0], q[1] - mid(a.pts)[1]) < 0.01)).map((a): IsoPart => ({ it: { kind: 'CEIL', solid: { type: 'prism', poly: a.pts, z0: a.z, z1: a.z + 0.02 } }, c, a: 1 })));
      return { parts: [...ceil, ...plain, ...low(f), ...slab(f)] };
    });
  }
  if (j.title === 'Pintu & Jendela') {
    const code = new Map(placeOpenings(site).map((o) => [`${o.room_id}:${o.opening_idx}:${o.unit_idx}`, o.type.code]));
    return per((f) => {
      const ops = M.full.items.flatMap((it): IsoPart[] => { const m = it.op && it.floor === f ? j.marks.find((q) => q.label.startsWith(`${code.get(it.op!)} `)) : undefined; return m ? [{ it, c: m.color }] : []; });
      return ops.length ? { parts: [...ops, ...low(f), ...slab(f)] } : null;
    }, floors);
  }
  if (j.title === 'Air & Sanitasi') {
    const lines = j.marks.flatMap((m) => (m.lines || []).map((l) => ({ a: l.a, b: l.b, c: m.color, w: l.w ?? 0.35 })));
    const san = M.mep.items.filter((i) => i.mep === 'SAN');
    const boxes = isoBoxes(san);
    /** Titik diletakkan di puncak alatnya di model 3D, jadi tidak melayang atau tenggelam. */
    const seat = (d: { at: P3 }): P3 => { const [x, y, z] = d.at; const hit = boxes.filter((b) => x > b.x0 - 0.02 && x < b.x1 + 0.02 && y > b.y0 - 0.02 && y < b.y1 + 0.02 && Math.abs((b.z0 + b.z1) / 2 - z) < 2); return [x, y, hit.length ? Math.max(...hit.map((b) => b.z1)) : z]; };
    return [{ name: '', scene: { parts: san.map((it) => ({ it, c: PALE })), base: outline(live), lines, dots: j.marks.flatMap((m) => (m.dots || []).map((d) => ({ at: seat(d), c: m.color }))) } }];
  }
  // Lampu, saklar, stop kontak: titiknya selalu terlihat, garis putus menunjukkan letaknya di lantai.
  const cable = M.mep.items.filter((i) => i.kind === 'CABLE' && i.mep === (j.title.startsWith('Lampu') ? 'KABEL_LAMPU' : 'KABEL_STOP') && i.solid.type === 'tube');
  return per((f) => {
    const dots = j.marks.flatMap((m) => (m.dots || []).filter((d) => d.f === f).map((d) => { const q = rooms.get(f)?.find((r) => pointInPoly(r.poly as Pt[], d.at[0], d.at[1])); return { at: d.at, c: m.color, foot: q ? roomElev(site, q.r, base) : base.get(f) ?? 0 }; }));
    if (!dots.length) return null;
    return { parts: [...low(f), ...slab(f)], dots, lines: cable.filter((i) => i.floor === f).flatMap((i) => (i.solid.type === 'tube' ? [{ a: i.solid.a, b: i.solid.b, c: [148, 163, 184] as Rgb, w: 0.12 }] : [])) };
  }, floors);
}

const ISO_NOTE: Partial<Record<string, string[]>> = {
  Struktur: ['Dak digambar tembus pandang supaya balok di bawahnya terlihat.', 'Balok pendek yang lepas = balok gantung di atas pintu dan jendela.'],
  Dinding: ['Lubang pintu dan jendela digambar sesuai ukuran bukaannya.'],
  Atap: ['Abu-abu = dinding di bawah atap.'],
  Cat: ['Plafon tidak digambar di isometri supaya cat dinding dalam terlihat.'],
  Plafon: ['Plafon digambar tembus pandang dan dinding digambar pendek supaya ruangannya terlihat.'],
  'Penutup Lantai': ['Dinding digambar pendek supaya lantainya terlihat.'],
  'Pintu & Jendela': ['Dinding digambar pendek supaya semua bukaan terlihat.'],
  'Lampu & Saklar': ['Garis putus = letak titik itu di lantai. Garis tipis abu-abu = kabel.'],
  'Stop Kontak, AC & Panel': ['Garis putus = letak titik itu di lantai. Garis tipis abu-abu = kabel.'],
};

/** Isometri + keterangannya. Beberapa lantai = berdampingan dengan skala yang sama, keterangan di bawahnya. */
function isoFig(site: RabSiteModel, j: Job, M: Models, keys: Key[], U: SheetSize): Fig[] {
  const v = isoViews(site, j, M).map((q) => ({ name: q.name, r: isoReady(q.scene) }));
  if (!v.length) return [];
  const notes = ISO_NOTE[j.title];
  const size = (r: IsoReady) => ({ w: r.box.x1 - r.box.x0, h: r.box.y1 - r.box.y0 });
  const title = `Isometri ${j.title}`;
  if (v.length === 1) {
    const leg = legendFig(keys, { w: Math.max(60, U.w * 0.42 - 10), notes });
    const left = Math.min(U.w * 0.52, 200);
    const s = size(v[0].r);
    const k = Math.min(left / s.w, Math.min(U.h * 0.62, 150) / s.h);
    return [{ title: v[0].name ? `${title}, ${v[0].name}` : title, scale: null, w: left + 10 + leg.w, h: Math.max(s.h * k, leg.h), draw: (x, y) => [...isoOps(v[0].r, k, x + (left - s.w * k) / 2, y), ...leg.draw(x + left + 10, y)] }];
  }
  // Dua per baris; keterangan mengisi tempat kosong di baris terakhir, atau satu baris sendiri.
  const cell = (U.w - GAP) / 2;
  const k = Math.min(...v.map(({ r }) => Math.min(cell / size(r).w, (U.h * (v.length > 2 ? 0.42 : 0.55)) / size(r).h)));
  const hs = v.map(({ r }) => size(r).h * k);
  const out = v.map(({ name, r }, i): Fig => { const h = Math.max(...hs.slice(i - (i % 2), i - (i % 2) + 2)); const w = size(r).w * k; return { title: `${title}, ${name}`, scale: null, w: cell, h, draw: (x, y) => isoOps(r, k, x + (cell - w) / 2, y + h - hs[i]) }; });
  const odd = v.length % 2 === 1;
  const n = Math.min(odd ? 2 : 4, Math.ceil(keys.length / 4));
  const per = Math.ceil(keys.length / n);
  const lw = Math.min(90, ((odd ? cell : U.w) - 8 * (n - 1)) / n);
  const legs = Array.from({ length: n }, (_, i) => legendFig(keys.slice(i * per, (i + 1) * per), { w: lw, title: i ? ' ' : undefined, notes: i === n - 1 ? notes : undefined }));
  return [...out, legs.slice(1).reduce((a, b) => beside(a, b), legs[0])];
}

const JOB_TITLES = ['Struktur', 'Dinding', 'Atap', 'Lampu & Saklar', 'Stop Kontak, AC & Panel', 'Air & Sanitasi', 'Plafon', 'Penutup Lantai', 'Cat', 'Pintu & Jendela'] as const;
export type JobTitle = (typeof JOB_TITLES)[number];
const used = (l: BuyList, j: Job): BuyItem[] => { const nos = new Set([...j.marks.flatMap((m) => buyNos(l, m.re)), ...(j.extra ? buyNos(l, j.extra) : [])]); return l.items.filter((i) => nos.has(i.no) && (j.stage == null || i.stage[j.stage] > 0)); };
/** Semua denah letak: tiap pekerjaan = isometri + keterangan + tabel, lalu denah tiap lantainya. */
export function keyplanSets(site: RabSiteModel, U: SheetSize, th: number): { title: string; figs: (scale: number) => Fig[] }[] {
  const l = buyList(site);
  const M = modelsOf(site);
  return jobs(site).flatMap((j) => {
    const items = used(l, j);
    if (!items.length) return [];
    // Isometri & tabel tidak bergantung skala denah: cukup sekali walau beberapa skala dicoba.
    let still: { leg: Fig; head: Fig[]; tabs: Fig[] } | null = null;
    const make = () => {
    const keys: Key[] = j.marks.map((m) => { const nos = noText(buyNos(l, m.re).filter((n) => j.stage == null || l.items[n - 1].stage[j.stage] > 0)); return { sym: (x, y) => (m.dots ? [circleOp(x + 6, y, 1.1, 0.2, m.color, lit(m.color, 0.3))] : m.lines ? [line(x, y, x + 12, y, 0.6, m.color)] : [{ t: 'poly', pts: [[x, y - 2], [x + 12, y - 2], [x + 12, y + 2], [x, y + 2]], w: 0.2, c: m.color, closed: true, fill: lit(m.color, 0.45) }]), s: m.label, sub: nos ? `Barang no. ${nos}` : 'Belum ada di daftar belanja' }; });
    const leg = legendFig(keys, { w: Math.max(60, U.w * 0.42 - 10) });
    const head = isoFig(site, j, M, keys, U);
    const rows = items.map((i): Row => [{ s: String(i.no), bold: true }, i.name, num2(i.qty), unitText(i.unit)]);
    // Dua kolom tabel supaya daftar panjang tidak memakan banyak lembar.
    const colW = (U.w - 8) / 2;
    const half = rows.length > 8 ? Math.ceil(rows.length / 2) : rows.length;
    const tab = (r: Row[], title: string, last: boolean) => tableFigs([{ s: 'NO', w: 9, a: 'C' }, { s: 'BARANG', w: 59 }, { s: 'JUMLAH', w: 17, a: 'C' }, { s: 'SATUAN', w: 15, a: 'C' }], r, { w: colW, maxH: U.h, th, title, foot: last ? ['Jumlah = kebutuhan seluruh rumah untuk semua pekerjaan, sama dengan daftar belanja.'] : undefined });
    const [t1, t2] = [tab(rows.slice(0, half), 'Barang', half >= rows.length), half < rows.length ? tab(rows.slice(half), ' ', true) : []];
    const tabs = t1.length === 1 && t2.length === 1 ? [beside(t1[0], t2[0])] : [...t1, ...t2];
    return { leg, head, tabs };
    };
    const figs = (scale: number): Fig[] => {
    const { leg, head, tabs } = (still ??= make());
    const raw = floorsOf(site).flatMap((f) => planOf(site, l, j, f, scale) ?? []);
    // Keterangan ikut di tiap denah yang mendapat lembarnya sendiri; bila semua denah satu lembar, cukup satu.
    const one = raw.reduce((s, q) => s + q.w + 14, 0) <= U.w;
    const plans = raw.map((q, i) => (one && i < raw.length - 1 ? q : q.w + 8 + leg.w <= U.w && q.h <= U.h ? beside(q, leg) : q));
    return [...plans, ...head, ...tabs];
    };
    return [{ title: `Letak ${j.title}`, figs }];
  });
}

/** Nomor barang → judul lembar denah letaknya di Gambar Kerja. */
export function buyPlaces(site: RabSiteModel): Map<number, string> {
  const l = buyList(site);
  const out = new Map<number, string>();
  for (const j of jobs(site)) for (const i of used(l, j)) if (!out.has(i.no)) out.set(i.no, `Letak ${j.title}`);
  return out;
}

export function buyFigs(site: RabSiteModel, U: SheetSize, th: number): Fig[] {
  const l = buyList(site);
  if (!l.items.length) return [];
  const rows: Row[] = [];
  STAGES.forEach((s, k) => {
    const list = l.items.filter((i) => i.stage[k] > 0);
    if (!list.length) return;
    rows.push({ head: `Tahap ${k + 1}: ${s}` });
    for (const i of list) rows.push([{ s: String(i.no), bold: true }, i.name, num2(i.stage[k]), unitText(i.unit), i.stage.filter((v) => v > 0).length > 1 ? num2(i.qty) : '', i.at[k].slice(0, 3).join('; ') + (i.at[k].length > 3 ? ` +${i.at[k].length - 3} lagi` : '')]);
  });
  const out = tableFigs([{ s: 'NO', w: 5, a: 'C' }, { s: 'BARANG', w: 31 }, { s: 'JUMLAH', w: 9, a: 'C' }, { s: 'SATUAN', w: 7, a: 'C' }, { s: 'SEMUA TAHAP', w: 9, a: 'C' }, { s: 'DIPAKAI UNTUK', w: 39 }], rows, { w: U.w, maxH: U.h, th: th * 0.92, title: 'Daftar belanja per tahap', foot: [`Nomor barang sama di semua denah letak dan di Excel. Jumlah dihitung dari denah dengan koefisien RaB.Ku.${l.left.length ? ` Tanpa barang di daftar ini: ${l.left.join(', ')}.` : ''}`] });
  const checks = buyChecks(site);
  out.push(...tableFigs([{ s: 'YANG DIPERIKSA', w: 44 }, { s: 'SEHARUSNYA', w: 20, a: 'C' }, { s: 'YANG ADA', w: 22, a: 'C' }, { s: 'HASIL', w: 14, a: 'C' }], checks.map((c): Row => [c.item, c.need, c.have, { s: c.ok ? 'COCOK' : 'PERIKSA', c: c.ok ? OK_C : BAD_C, bold: true }]), { w: U.w * 0.7, maxH: U.h, th, title: 'Pemeriksaan daftar', foot: ['Pemeriksaan harga ada di lembar CEK pada Excel belanja.'] }));
  return out;
}


