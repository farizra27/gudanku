/** Lembar arsitektur tambahan: denah atap, rencana lantai & plafon, detail tangga, tipe dinding, jadwal bahan. */
import type { RabRoom, RabSiteModel, RabStair } from '@/types/rab';
import { bareCeilings } from '@/lib/rab/rabCeiling';
import { CEIL_KIND_LABEL, ceilZones } from '@/lib/rab/rabCeilLevels';
import { floorBases } from '@/lib/rab/rabElevation';
import { trueName } from '@/lib/rab/rabFacing';
import { roomFinishType, roomHeights } from '@/lib/rab/rabFloorFinish';
import { floorName, isRooftopFloor } from '@/lib/rab/rabFloors';
import { roomTile, TILE_PATTERN_LABEL, tileBuyText, tileFrame, tileLabel, tileProducts, tileSpare } from '@/lib/rab/rabFloorTile';
import { centroidOf, interArea, pointInPoly, polyArea, type Pt } from '@/lib/rab/rabGeom';
import { areaGrass } from '@/lib/rab/rabGrass';
import { allLamps, LAMP_META, lampSymbol, type PlacedLamp } from '@/lib/rab/rabLamp';
import { coatsOf } from '@/lib/rab/rabPaintCoats';
import { drawWallT, floorKey, floorsOf, layoutSite, roomPolyOf, type Prim } from '@/lib/rab/rabPlan';
import { hasWallTiles, roomWallTile, wallTileH } from '@/lib/rab/rabWallTile';
import { isWetRoom, plintRoom } from '@/lib/rab/rabPlint';
import { gutterEdges, downpipes } from '@/lib/rab/rabRoofFrame';
import { planeLabel, planeMat, roofPlanesOf, type RoofPlane } from '@/lib/rab/rabRoofMaterial';
import { manholeVoid, ROOF_KIND_LABEL, roofBox, roofLinesOf, roofOf, rooftopRooms } from '@/lib/rab/rabRooftop';
import { roomArea } from '@/lib/rab/rabGeom';
import { roomQty, unitCount } from '@/lib/rab/rabRooms';
import type { Rgb, SheetOp } from '@/lib/rab/rabSheetPdf';
import { RAIL_H, stairAdvice, stairGeometry, stairPrims, stairRailings, STAIR_PRESET_LABEL, stairShape } from '@/lib/rab/rabStairs';
import { floorToFloor } from '@/lib/rab/rabStairAuto';
import { SOFFIT_LABEL, soffitBeam, soffitOf, soffitT } from '@/lib/rab/rabStairSoffit';
import { hasSlab } from '@/lib/rab/rabStructure';
import { sideFaces } from '@/lib/rab/rabWallShare';
import { WALL_MAT, wallMatOfSite } from '@/lib/rab/rabWallMat';
import { WP_TYPE_LABEL, waterproofSummary } from '@/lib/rab/rabWaterproof';
import {
  arrow, baseOps, basePlan, beside, BLUE, boxOf, circleOp, clipLine, clipTo, cm, dimChain, f2, GREY, grow, INK, keyBox, keyLine, keyText, label, legendFig, lev, levelMark, line, num2, OK_C, polyOp,
  primBox, primOps, SOFT, tableFigs, tag, text, worldFig, type Box, type Fig, type Key, type PlanT, type Row,
} from './workSheetKit';

const RED: Rgb = [185, 28, 28];
const TEAL: Rgb = [13, 148, 136];
const AMBER: Rgb = [180, 83, 9];
const paper = (n: number): Rgb => [n, n, n];
const pale = (c: Rgb, k = 0.75): Rgb => c.map((v) => Math.round(v + (255 - v) * k)) as Rgb;
const uniq = <T,>(a: T[]) => [...new Set(a)];

interface Spot {
  r: RabRoom;
  poly: Pt[];
}
export const spotsOn = (site: RabSiteModel, f: number): Spot[] => {
  const pos = layoutSite(site);
  return site.rooms.filter((r) => floorKey(r) === f && pos.get(r.id)).map((r) => ({ r, poly: roomPolyOf(r, pos.get(r.id)!) }));
};
/** Titik label: pusat ruangan, digeser ke titik dalam yang paling lapang bila pusatnya tertutup ruangan lain. */
export function labelAt(poly: Pt[], nested: Pt[][]): Pt {
  const c = centroidOf(poly);
  const free = (p: Pt) => pointInPoly(poly, p[0], p[1]) && !nested.some((n) => pointInPoly(n, p[0], p[1]));
  if (free(c)) return c;
  const b = boxOf(poly);
  let best: { p: Pt; d: number } | null = null;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p: Pt = [b.x0 + ((b.x1 - b.x0) * i) / 12, b.y0 + ((b.y1 - b.y0) * j) / 12];
    if (!free(p)) continue;
    let d = Infinity;
    for (let a = 0; a < 16; a++) for (let q = 0.1; q < d; q += 0.1) if (!free([p[0] + Math.cos((a * Math.PI) / 8) * q, p[1] + Math.sin((a * Math.PI) / 8) * q])) d = q;
    if (!best || d > best.d) best = { p, d };
  }
  return best?.p ?? c;
}
/** Ruangan lain yang lebih kecil di dalam ruangan ini. */
export const nestedIn = (s: Spot, all: Spot[]) => all.filter((q) => q.r.id !== s.r.id && Math.abs(polyArea(q.poly)) < Math.abs(polyArea(s.poly)) && pointInPoly(s.poly, ...centroidOf(q.poly))).map((q) => q.poly);
const widthOf = (poly: Pt[]) => { const b = boxOf(poly); return b.x1 - b.x0; };
const outside = (site: RabSiteModel, spots: Spot[], prims: Box): Box => {
  const b = boxOf(spots.flatMap((s) => s.poly));
  return Number.isFinite(b.x0) ? b : prims;
};

// ---------------------------------------------------------------- denah atap

export function roofFig(site: RabSiteModel, scale: number): Fig[] {
  const pos = layoutSite(site);
  const rts = rooftopRooms(site);
  const floors = floorsOf(site).filter((f) => !isRooftopFloor(site, f));
  const top = floors[floors.length - 1] ?? 1;
  const under = basePlan(site, top);
  const roofs = rts.map((r) => ({ r, roof: roofOf(site, r), box: roofBox(site, pos, r), planes: [] as RoofPlane[] })).map((q) => ({ ...q, planes: q.roof && q.box ? roofPlanesOf(site, q.r, pos) : [] }));
  const spots = rts.map((r) => ({ r, poly: roomPolyOf(r, pos.get(r.id)!) }));
  // Dak lain yang langsung kena langit: ruangan lantai teratas bila tidak ada rooftop sama sekali.
  const dak = rts.length ? [] : spotsOn(site, top).filter((s) => !site.dak_lantai && hasSlab(s.r, site));
  const pts: Pt[] = [...spots, ...dak].flatMap((s) => s.poly);
  for (const q of roofs) if (q.box) pts.push([q.box.x0, q.box.y0], [q.box.x1, q.box.y1]);
  if (!pts.length) return [];
  const b = boxOf(pts);
  const keys: Key[] = [{ sym: keyLine(SOFT, 0.3), s: `Dinding ${floorName(site, top)} di bawahnya` }];
  const lineKinds = new Set<string>();
  const planes = roofs.flatMap((q) => q.planes.filter((p) => !p.approx).map((p) => ({ p, q })));
  const LINE_W = { RIDGE: 0.7, HIP: 0.45, VALLEY: 0.45, EAVES: 0.35 } as const;
  const LINE_C = { RIDGE: RED, HIP: INK, VALLEY: BLUE, EAVES: INK } as const;
  const fig = worldFig('Denah Atap', b, scale, (T) => {
    const ops: SheetOp[] = [];
    for (const s of [...spots, ...dak]) ops.push(polyOp(T, s.poly, 0.3, INK, paper(246)));
    ops.push(clipTo(T, grow(b, 0.12)), ...baseOps(T, under.prims, pale(SOFT, 0.35)), { t: 'clip', box: null });
    for (const q of roofs) {
      if (!q.roof || !q.box) continue;
      for (const l of roofLinesOf(site, q.r, pos)) ops.push(line(T.X(l.A[0]), T.Y(l.A[1]), T.X(l.B[0]), T.Y(l.B[1]), LINE_W[l.kind], LINE_C[l.kind], l.kind === 'VALLEY' ? [2, 1] : undefined));
      for (const g of gutterEdges(q.roof, q.planes)) ops.push(line(T.X(g.A[0] - g.n[0] * 0.08), T.Y(g.A[1] - g.n[1] * 0.08), T.X(g.B[0] - g.n[0] * 0.08), T.Y(g.B[1] - g.n[1] * 0.08), 0.6, BLUE));
      for (const p of q.planes.filter((x) => !x.approx && x.run > 0)) {
        const m: Pt = [(p.A[0] + p.B[0]) / 2, (p.A[1] + p.B[1]) / 2];
        const at = (t: number): Pt => [m[0] + p.n[0] * p.run * t, m[1] + p.n[1] * p.run * t];
        const [a, c] = [at(0.62), at(0.2)];
        ops.push(...arrow(T.X(a[0]), T.Y(a[1]), T.X(c[0]), T.Y(c[1]), 0.25, TEAL, 2.4));
        const mid = at(0.45);
        ops.push(...tag(T.X(mid[0]), T.Y(mid[1]), 2, `${num2(p.pitch, 1)}°`, { c: TEAL, bold: true }));
      }
      for (const d of downpipes(site, q.r, q.roof, q.planes, pos)) {
        const e = d.path[d.path.length - 1];
        ops.push(circleOp(T.X(e[0]), T.Y(e[1]), 1.1, 0.3, BLUE, [219, 234, 254]));
      }
    }
    for (const s of spots) {
      const mh = manholeVoid(s.r);
      const rc = pos.get(s.r.id)!;
      if (mh) {
        const pp = mh.pts.map((p): Pt => [rc.x + p.x, rc.y + p.y]);
        ops.push(polyOp(T, pp, 0.25, INK, [255, 255, 255]), line(T.X(pp[0][0]), T.Y(pp[0][1]), T.X(pp[2]?.[0] ?? pp[0][0]), T.Y(pp[2]?.[1] ?? pp[0][1]), 0.13));
        const c = centroidOf(pp);
        ops.push(...tag(T.X(c[0]), T.Y(c[1]), 1.5, 'Manhole'));
      }
      const roof = roofs.find((q) => q.r.id === s.r.id);
      if (!roof?.box) { const c = centroidOf(s.poly); ops.push(...label(T.X(c[0]), T.Y(c[1]), [{ s: s.r.name, h: 2.2, bold: true }, { s: 'Dak beton', h: 1.7, c: GREY }], widthOf(s.poly) * T.k * 0.9)); }
    }
    for (const s of dak) { const c = centroidOf(s.poly); ops.push(...label(T.X(c[0]), T.Y(c[1]), [{ s: s.r.name, h: 1.9, bold: true }, { s: 'Dak beton', h: 1.6, c: GREY }], widthOf(s.poly) * T.k * 0.85)); }
    const xs = uniq(roofs.flatMap((q) => (q.box ? [q.box.x0, q.box.x1] : [])).concat([b.x0, b.x1])).map(T.X);
    const ys = uniq(roofs.flatMap((q) => (q.box ? [q.box.y0, q.box.y1] : [])).concat([b.y0, b.y1])).map(T.Y);
    ops.push(...dimChain(xs, T.Y(b.y1) + 7, 'H', T.k, T.Y(b.y1)), ...dimChain(ys, T.X(b.x0) - 7, 'V', T.k, T.X(b.x0)));
    return ops;
  }, { l: 12, b: 11 });
  for (const q of roofs) if (q.roof && q.box) roofLinesOf(site, q.r, pos).forEach((l) => lineKinds.add(l.kind));
  if (lineKinds.has('RIDGE')) keys.push({ sym: keyLine(RED, 0.7), s: 'Nok / bubungan' });
  if (lineKinds.has('HIP')) keys.push({ sym: keyLine(INK, 0.45), s: 'Jurai luar' });
  if (lineKinds.has('VALLEY')) keys.push({ sym: keyLine(BLUE, 0.45, [2, 1]), s: 'Jurai dalam / talang jurai' });
  if (lineKinds.has('EAVES')) keys.push({ sym: keyLine(INK, 0.35), s: 'Tepi tritisan' });
  if (roofs.some((q) => q.roof && q.box && gutterEdges(q.roof, q.planes).length)) keys.push({ sym: keyLine(BLUE, 0.6), s: 'Talang datar' }, { sym: (x, y) => [circleOp(x + 5.5, y, 1.1, 0.3, BLUE, [219, 234, 254])], s: 'Pipa talang tegak' });
  if (planes.length) keys.push({ sym: (x, y) => arrow(x, y, x + 11, y, 0.25, TEAL, 2.4), s: 'Arah aliran air & kemiringan' });
  const notes = roofs.filter((q) => q.roof && q.box).map((q) => `${q.r.name}: ${ROOF_KIND_LABEL[q.roof!.kind]}, overstek ${num2(q.roof!.overhang)} m.`);
  if (roofs.some((q) => q.roof?.manual_only)) notes.push('Garis atap digambar sendiri; kemiringan tiap bidang tidak dihitung.');
  if (!roofs.some((q) => q.box)) notes.push('Tidak ada rangka atap di denah; penutup teratas berupa dak beton.');
  const leg = legendFig(keys, { notes });
  const rows: Row[] = planes.map(({ p, q }) => [planeLabel(p.id, site), `${num2(p.pitch, 1)}° (${num2((p.rise / (p.run || 1)) * 100, 0)}%)`, f2(p.slope), f2(p.area), planeMat(q.roof!, p.id)?.name ?? 'Belum dipilih']);
  if (rows.length) rows.push([{ s: 'Jumlah', bold: true }, '', '', { s: f2(planes.reduce((a, x) => a + x.p.area, 0)), bold: true }, '']);
  const tab = rows.length ? tableFigs([{ s: 'Bidang', w: 24 }, { s: 'Kemiringan', w: 20, a: 'C' }, { s: 'Miring (m)', w: 14, a: 'C' }, { s: 'Luas (m²)', w: 15, a: 'C' }, { s: 'Penutup', w: 27 }], rows, { w: 100, maxH: 1e4, th: 1.7, title: 'Bidang atap' })[0] : null;
  const side: Fig = tab ? { ...leg, w: 100, h: leg.h + 6 + tab.h, draw: (x, y) => [...leg.draw(x, y), ...tab.draw(x, y + leg.h + 6)] } : leg;
  return [beside(fig, side)];
}

// ---------------------------------------------------------------- rencana lantai

const TILE_TINT: Rgb[] = [[254, 243, 199], [219, 234, 254], [220, 252, 231], [252, 231, 243], [237, 233, 254], [255, 237, 213], [207, 250, 254], [241, 245, 249]];
export function floorPlanFigs(site: RabSiteModel, scale: number): Fig[] {
  const bases = floorBases(site);
  const prods = tileProducts(site, (r) => roomQty(r, site).LANTAI, (r) => unitCount(site.unit_types, r.unit_type_id) || 1);
  const codeOf = new Map<string, number>();
  prods.forEach((p, i) => p.rooms.forEach((r) => codeOf.set(r.id, i)));
  return floorsOf(site).filter((f) => !isRooftopFloor(site, f)).map((f) => {
    const spots = spotsOn(site, f);
    const base = basePlan(site, f);
    const box = outside(site, spots, base.box);
    const used = uniq(spots.map((s) => codeOf.get(s.r.id)).filter((v): v is number => v != null));
    const grass = spots.some((s) => areaGrass(s.r));
    const unset = spots.some((s) => !s.r.area && !roomTile(site, s.r));
    const fig = worldFig(`Penutup Lantai (${floorName(site, f)})`, grow(box, 0.15), scale, (T) => {
      const ops: SheetOp[] = [];
      const order = [...spots].sort((a, b) => Math.abs(polyArea(b.poly)) - Math.abs(polyArea(a.poly)));
      for (const s of order) {
        const g = areaGrass(s.r);
        const i = codeOf.get(s.r.id);
        const t = roomTile(site, s.r);
        ops.push(polyOp(T, s.poly, 0, INK, g ? [220, 252, 231] : i != null && t ? TILE_TINT[i % TILE_TINT.length] : [255, 255, 255]));
        if (!t || t.p_cm < 5 || t.l_cm < 5) continue;
        // Kisi keramik memakai titik awal & arah yang sama dengan hitungan kepingnya.
        const fr = tileFrame(site, s.r, t, s.poly);
        const [p, l] = [t.p_cm / 100, t.l_cm / 100];
        const u: Pt = [Math.cos(fr.ang), Math.sin(fr.ang)];
        const v: Pt = [-u[1], u[0]];
        const rel = s.poly.map((q) => [(q[0] - fr.o[0]) * u[0] + (q[1] - fr.o[1]) * u[1], (q[0] - fr.o[0]) * v[0] + (q[1] - fr.o[1]) * v[1]]);
        const [a0, a1, b0, b1] = [Math.min(...rel.map((q) => q[0])), Math.max(...rel.map((q) => q[0])), Math.min(...rel.map((q) => q[1])), Math.max(...rel.map((q) => q[1]))];
        const at = (a: number, b: number): Pt => [fr.o[0] + u[0] * a + v[0] * b, fr.o[1] + u[1] * a + v[1] * b];
        const put = (A: Pt, B: Pt) => clipLine(s.poly, A, B).forEach(([m, n]) => ops.push(line(T.X(m[0]), T.Y(m[1]), T.X(n[0]), T.Y(n[1]), 0.05, SOFT)));
        // Keping di bawah 1 mm kertas tidak digambar satu per satu.
        if (Math.min(p, l) * T.k < 1) continue;
        for (let j = Math.ceil(b0 / l); j <= b1 / l; j++) put(at(a0 - 0.01, j * l), at(a1 + 0.01, j * l));
        if (t.pattern === 'BATA') {
          for (let j = Math.floor(b0 / l); j < b1 / l; j++) { const sh = (((j % 2) + 2) % 2) * p * 0.5; for (let i2 = Math.floor(a0 / p); i2 <= a1 / p + 1; i2++) put(at(i2 * p + sh, Math.max(b0, j * l)), at(i2 * p + sh, Math.min(b1, (j + 1) * l))); }
        } else for (let i2 = Math.ceil(a0 / p); i2 <= a1 / p; i2++) put(at(i2 * p, b0 - 0.01), at(i2 * p, b1 + 0.01));
      }
      ops.push(...baseOps(T, base.prims, [71, 85, 105]));
      for (const s of spots) {
        const h = roomHeights(site, s.r, bases);
        const i = codeOf.get(s.r.id);
        const t = roomTile(site, s.r);
        const g = areaGrass(s.r);
        const c = labelAt(s.poly, nestedIn(s, spots));
        const m2 = roomQty(s.r, site).LANTAI;
        ops.push(...label(T.X(c[0]), T.Y(c[1]), [
          { s: s.r.name, h: 2, bold: true },
          { s: g ? 'Rumput' : t && i != null ? `L${i + 1} · ${t.p_cm / 1}x${t.l_cm / 1}` : s.r.area ? '' : roomFinishType(site, s.r).name, h: 1.6, c: AMBER },
          { s: `${f2(m2 || roomArea(s.r))} m² · EL ${lev(h.elevFinish)}`, h: 1.5, c: GREY },
        ], widthOf(s.poly) * T.k * 0.86));
      }
      return ops;
    });
    const keys: Key[] = used.sort((a, b) => a - b).map((i) => {
      const p = prods[i];
      const here = p.rooms.filter((r) => r.floor === f);
      return { sym: (x, y) => [...keyBox(TILE_TINT[i % TILE_TINT.length])(x, y), ...keyText(`L${i + 1}`)(x, y)], s: `${tileLabel(p.tile)}`, sub: `${TILE_PATTERN_LABEL[p.tile.pattern ?? 'LURUS']}. Lantai ini ${f2(here.reduce((a, r) => a + r.c.m2 * r.n, 0))} m²; seluruh rumah ${f2(p.m2)} m², beli ${tileBuyText(p)}.` };
    });
    if (grass) keys.push({ sym: keyBox([220, 252, 231]), s: 'Rumput' });
    const notes = ['EL = elevasi muka lantai jadi dari tanah (m).', `Jumlah beli sudah termasuk cadangan ${num2(tileSpare(site))}%.`];
    if (unset) notes.push('Ruangan tanpa kode belum dipilih keramiknya. Atur di Ruangan, Penutup lantai.');
    return beside(fig, legendFig(keys, { notes: used.length ? notes : [notes[0], ...notes.slice(2)] }));
  });
}

// ---------------------------------------------------------------- rencana plafon

/** Ada dak di atas ruangan? Mode Dak Lantai: dak milik ruangan di lantai atasnya. */
const dakAbove = (site: RabSiteModel, s: Spot, upper: Pt[][]) => (site.dak_lantai ? upper.some((u) => interArea(u, s.poly) > Math.abs(polyArea(s.poly)) * 0.05) : hasSlab(s.r, site));
/** Bagian ruangan yang benar-benar berplafon: Area tanpa dak & teras tanpa lantai di atasnya tidak. */
export function ceilingState(site: RabSiteModel, s: Spot, spots: Spot[], upper: Pt[][]): { on: boolean; bare: Pt[][] } {
  if (s.r.area && !dakAbove(site, s, upper)) return { on: false, bare: [] };
  const bare = bareCeilings(site, s.r, s.poly, spots.filter((q) => q !== s).map((q) => q.poly), upper);
  const all = bare.reduce((a, p) => a + Math.abs(polyArea(p)), 0) > Math.abs(polyArea(s.poly)) * 0.95;
  return { on: !all, bare: all ? [] : bare };
}
const upperOf = (site: RabSiteModel, f: number) => spotsOn(site, floorsOf(site).find((q) => q > f) ?? f + 1).map((s) => s.poly);

export function ceilingFigs(site: RabSiteModel, scale: number): Fig[] {
  const bases = floorBases(site);
  const floors = floorsOf(site).filter((f) => !isRooftopFloor(site, f));
  return floors.map((f) => {
    const spots = spotsOn(site, f);
    const upper = upperOf(site, f);
    const base = basePlan(site, f);
    const lamps = allLamps(site, f);
    const info = spots.map((s) => {
      const c = ceilingState(site, s, spots, upper);
      return { ...s, ...c, zones: c.on ? ceilZones(site, s.r, s.poly) : [] };
    });
    const levels = info.flatMap((s) => s.zones.filter((z) => z.level));
    const fig = worldFig(`Rencana Plafon ${floorName(site, f)}`, grow(outside(site, spots, base.box), 0.15), scale, (T) => {
      const ops: SheetOp[] = [];
      for (const s of info) {
        ops.push(polyOp(T, s.poly, 0, INK, s.on ? [248, 250, 252] : [255, 255, 255]));
        for (const z of s.zones) {
          if (z.drop == null) for (const p of z.pieces) ops.push(polyOp(T, p, 0, INK, [226, 232, 240]));
          else if (z.level) for (const p of z.pieces) ops.push(polyOp(T, p, 0, INK, z.drop > 0 ? [254, 243, 199] : [219, 234, 254]));
        }
        for (const p of s.bare) ops.push(polyOp(T, p, 0, INK, [255, 255, 255]));
      }
      for (const s of info) for (const z of s.zones) if (z.level) {
        // Garis tepi level: tepi potongan yang tidak dipakai dua potongan.
        const e = new Map<string, [Pt, Pt] | null>();
        const key = (p: Pt) => `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)}`;
        for (const p of z.pieces) p.forEach((A, i) => { const B = p[(i + 1) % p.length]; const k = [key(A), key(B)].sort().join('|'); e.set(k, e.has(k) ? null : [A, B]); });
        for (const v of e.values()) if (v) ops.push(line(T.X(v[0][0]), T.Y(v[0][1]), T.X(v[1][0]), T.Y(v[1][1]), 0.18, AMBER, [1.6, 0.8]));
      }
      ops.push(...baseOps(T, base.prims.filter((p) => p.layer !== 'TANGGA'), [71, 85, 105]));
      for (const l of lamps) ops.push(...primOps(lampSymbol(l), T.X, T.Y, T.k, () => AMBER));
      for (const s of info) {
        const h = roomHeights(site, s.r, bases);
        const c = labelAt(s.poly, nestedIn(s, spots));
        const open = s.zones.length > 0 && s.zones.every((z) => z.drop == null);
        const lv = s.zones.filter((z) => z.level && z.drop != null).map((z) => `${CEIL_KIND_LABEL[z.level!.kind]} ${z.drop! >= 0 ? 'turun' : 'naik'} ${num2(Math.abs(z.drop!) * 100, 0)}`);
        ops.push(...label(T.X(c[0]), T.Y(c[1]), [
          { s: s.r.name, h: 1.9, bold: true },
          { s: !s.on ? (s.r.area ? 'Terbuka' : 'Tanpa plafon') : open ? 'Dak terbuka' : `T ${num2(h.clear)} m`, h: 1.8, c: s.on && !open ? BLUE : GREY },
          { s: uniq(lv).slice(0, 2).join(', '), h: 1.4, c: AMBER },
        ], widthOf(s.poly) * T.k * 0.86));
      }
      return ops;
    });
    const keys: Key[] = [{ sym: keyBox([248, 250, 252]), s: 'Plafon rata' }];
    if (levels.some((z) => (z.drop ?? 0) > 0)) keys.push({ sym: keyBox([254, 243, 199]), s: 'Level plafon turun (cm)' });
    if (levels.some((z) => (z.drop ?? 0) < 0)) keys.push({ sym: keyBox([219, 234, 254]), s: 'Level plafon naik (cm)' });
    if (info.some((s) => s.zones.some((z) => z.drop == null))) keys.push({ sym: keyBox([226, 232, 240]), s: 'Dak terbuka tanpa plafon' });
    const by = new Map<string, PlacedLamp[]>();
    for (const l of lamps) by.set(l.type, [...(by.get(l.type) || []), l]);
    for (const [t, l] of by) keys.push({ sym: (x, y) => primOps(lampSymbol({ ...l[0], x: 0, y: 0, ang: 0, d: Math.min(0.3, l[0].d) }), (q) => x + 5.5 + q * 14, (q) => y + q * 14, 14, () => AMBER), s: `${LAMP_META[t as keyof typeof LAMP_META].label}: ${l.length} bh` });
    const m2 = info.filter((s) => s.on).reduce((a, s) => a + roomQty(s.r, site).PLAFON * (unitCount(site.unit_types, s.r.unit_type_id) || 1), 0);
    return beside(fig, legendFig(keys, { notes: ['T = tinggi bersih dari lantai jadi ke plafon (m).', `Luas plafon ruangan ${floorName(site, f)}: ${f2(m2)} m².`, 'Rangka dan bahan plafon mengikuti RAB.', ...(lamps.length ? [] : ['Titik lampu belum dipasang di lantai ini.'])] }));
  });
}

// ---------------------------------------------------------------- detail tangga

/** Potongan tangga dibentangkan sepanjang garis jalan: anak tangga, bordes, tebal pelat, dan pegangan. */
export function stairProfile(st: RabStair, rise: number): { top: Pt[]; bot: Pt[]; runs: { x0: number; x1: number; lv: number; kind: string }[]; R: number; L: number } {
  const g = stairGeometry(st);
  const R = g.risers > 0 ? rise / g.risers : g.riser;
  const W = Math.max(0.3, st.width || 1);
  let x = 0;
  const runs = g.pieces.map((p) => {
    const run = g.spiral ? (g.goings[0] || 0.25) : Math.abs(polyArea(p.poly)) / W;
    const q = { x0: x, x1: x + run, lv: p.lv, kind: p.kind };
    x += run;
    return q;
  });
  const top: Pt[] = [];
  const bot: Pt[] = [];
  const t = soffitT(st) || 0.12;
  runs.forEach((r, i) => {
    const z = r.lv * R;
    if (!i) top.push([r.x0, 0]);
    top.push([r.x0, z], [r.x1, z]);
    const flat = r.kind === 'BORDES';
    const prev = runs[i - 1];
    const going = r.x1 - r.x0 || 0.28;
    const drop = flat ? t : t * Math.hypot(1, R / going) + R;
    if (!prev || (prev.kind === 'BORDES') !== flat) bot.push([r.x0, Math.max(0, z - drop)]);
    bot.push([r.x1, Math.max(0, z - drop + (flat ? 0 : R))]);
  });
  top.push([x, rise]);
  return { top, bot, runs, R, L: x };
}

export function stairFigs(site: RabSiteModel, scale: number): Fig[] {
  const out: Fig[] = [];
  const stairs = (site.stairs || []).filter((s) => !s.view_only);
  stairs.forEach((st, si) => {
    const g = stairGeometry(st);
    const rise = st.kind === 'TRAP' ? st.height : floorToFloor(site, st.floor ?? 1, st.height);
    const name = st.name || `Tangga ${si + 1}`;
    const prims = stairPrims(st, undefined, false);
    const b = primBox(prims);
    const plan = worldFig(`Denah ${name}`, grow(b, 0.1), scale, (T) => {
      const ops: SheetOp[] = [...primOps(prims, T.X, T.Y, T.k, () => INK)];
      for (const p of g.pieces) {
        const c = centroidOf(p.poly);
        ops.push(text(T.X(c[0]), T.Y(c[1]) - 0.4, Math.min(1.8, T.k * 0.09), p.kind === 'BORDES' ? 'BORDES' : String(p.lv), { align: 'C', c: BLUE }));
      }
      const w = g.walk;
      if (w.length) ops.push(text(T.X(w[0][0]), T.Y(w[0][1]) + 3.6, 1.7, 'NAIK', { align: 'C', bold: true }));
      ops.push(...dimChain([T.X(b.x0), T.X(b.x1)], T.Y(b.y1) + 7, 'H', T.k, T.Y(b.y1)), ...dimChain([T.Y(b.y0), T.Y(b.y1)], T.X(b.x0) - 7, 'V', T.k, T.X(b.x0)));
      return ops;
    }, { l: 12, b: 11, t: 4 });
    out.push(plan);
    const pr = stairProfile(st, rise);
    const rail = stairRailings(st);
    const rh = rail.length ? Math.max(...rail.map((r) => (Number(r.h) > 0 ? Number(r.h) : RAIL_H))) : 0;
    const k = 1000 / scale;
    const [H, L] = [(rise + Math.max(rh, 0.15)) * k, pr.L * k];
    const adv = stairAdvice({ ...st, height: rise });
    const bases = floorBases(site);
    const z0 = bases.get(st.floor ?? 1) ?? 0;
    out.push({
      title: `Potongan ${name}`, scale, w: L + 62, h: H + 14,
      draw: (x0, y0) => {
        const X = (v: number) => x0 + 14 + v * k;
        const Y = (z: number) => y0 + H - z * k;
        const ops: SheetOp[] = [];
        if (st.kind === 'PUTAR') pr.runs.forEach((r) => ops.push({ t: 'poly', pts: [[X(r.x0), Y(r.lv * pr.R)], [X(r.x1), Y(r.lv * pr.R)], [X(r.x1), Y(r.lv * pr.R - 0.05)], [X(r.x0), Y(r.lv * pr.R - 0.05)]], w: 0.25, c: INK, closed: true, fill: paper(226) }));
        else ops.push({ t: 'hatch', loops: [[...pr.top.slice(0, -1), ...[...(st.kind === 'TRAP' ? [[0, 0], [pr.L, 0]] as Pt[] : pr.bot)].reverse()].map((p): [number, number] => [X(p[0]), Y(p[1])])], fill: paper(226), gap: 1.6, c: INK, w: 0.3 });
        if (st.kind === 'LURUS') ops.push({ t: 'poly', pts: pr.bot.map((p): [number, number] => [X(p[0]), Y(p[1])]), w: 0.25, c: INK });
        ops.push({ t: 'poly', pts: pr.top.map((p): [number, number] => [X(p[0]), Y(p[1])]), w: 0.4, c: INK });
        if (st.kind !== 'TRAP') ops.push(line(X(pr.L), Y(rise), X(pr.L) + 8, Y(rise), 0.4));
        ops.push(line(X(0) - 8, Y(0), X(pr.L) + (st.kind === 'TRAP' ? 0 : 8), Y(0), 0.4));
        if (rh) {
          const rp = pr.runs.map((r): [number, number] => [X((r.x0 + r.x1) / 2), Y(r.lv * pr.R + rh)]);
          ops.push({ t: 'poly', pts: rp, w: 0.45, c: AMBER });
          pr.runs.forEach((r, i) => { if (i % 3 === 0 || i === pr.runs.length - 1) ops.push(line(X((r.x0 + r.x1) / 2), Y(r.lv * pr.R), X((r.x0 + r.x1) / 2), Y(r.lv * pr.R + rh), 0.2, AMBER)); });
        }
        // Rantai ukuran per rangkaian (anak tangga berturut-turut / bordes).
        const cuts = [0];
        pr.runs.forEach((r, i) => { const n = pr.runs[i + 1]; if (!n || (n.kind === 'BORDES') !== (r.kind === 'BORDES')) cuts.push(r.x1); });
        ops.push(...dimChain(cuts.map(X), y0 + H + 8, 'H', k, Y(0)), ...dimChain([Y(0), Y(rise)], x0 + 5, 'V', k, X(0) - 6));
        const seen = new Set<number>();
        ops.push(...levelMark(X(pr.L) + 9, X(pr.L) + 12, Y(rise), z0 + rise, st.kind === 'TRAP' ? 'Atas trap' : 'Lantai atas'), ...levelMark(X(pr.L) + 9, X(pr.L) + 12, Y(0), z0, 'Lantai bawah'));
        pr.runs.filter((r) => r.kind === 'BORDES').forEach((r) => { if (!seen.has(r.lv)) { seen.add(r.lv); ops.push(...tag((X(r.x0) + X(r.x1)) / 2, Y(r.lv * pr.R) - 2.4, 1.7, `Bordes ${lev(z0 + r.lv * pr.R)}`, { c: BLUE })); } });
        return ops;
      },
    });
    const sof = soffitOf(st);
    const sb = soffitBeam(st);
    const shape = st.kind === 'LURUS' && st.segments ? stairShape(st.segments) : null;
    const rows: Row[] = [
      ['Bentuk', st.kind === 'PUTAR' ? 'Tangga putar' : st.kind === 'TRAP' ? 'Trap' : shape ? STAIR_PRESET_LABEL[shape] : 'Tangga beton'],
      ['Tinggi naik', `${cm(rise)} cm`], ['Lebar tangga', `${cm(st.kind === 'PUTAR' && st.diameter ? st.diameter : st.width)} cm${st.kind === 'PUTAR' ? ' (garis tengah)' : ''}`],
      ['Jumlah tanjakan', String(g.risers)], ['Tinggi tanjakan (optrede)', `${num2(pr.R * 100, 1)} cm`], ['Lebar injakan (antrede)', uniq(g.goings.map((v) => `${num2(v * 100, 1)} cm`)).join(' / ') || '-'],
      ['2 x tanjakan + injakan', uniq(g.goings.map((v) => `${num2((2 * pr.R + v) * 100, 1)} cm`)).join(' / ') || '-'],
      ...(st.kind === 'LURUS' ? [['Bentuk bawah tangga', SOFFIT_LABEL[sof]], ['Tebal pelat', `${num2(soffitT(st) * 100, 1)} cm`], ...(/BALOK/.test(sof) ? [['Balok tangga', `${cm(sb.bw)} x ${cm(sb.bh)} cm`]] : [])] as Row[] : []),
      ['Railing', rail.length ? `${rail.map((r) => r.side.toLowerCase()).join(' & ')}, tinggi ${cm(rh)} cm` : 'Belum dipasang'],
      ['Periksa', { s: adv.text, c: adv.ok ? OK_C : RED }],
    ];
    const [tb] = tableFigs([{ s: 'Data', w: 40 }, { s: name, w: 60 }], rows, { w: 92, maxH: 1e4, th: 1.9 });
    out.push(tb);
  });
  return out;
}

// ---------------------------------------------------------------- tipe dinding

interface WallLayer { s: string; t: number; fill: Rgb; hatch?: number }
interface WallType { code: string; name: string; use: string; c: Rgb; layers: WallLayer[]; note?: string }
type WallCode = 'D1' | 'D2' | 'D3' | 'D4';

function wallTypes(site: RabSiteModel): { types: WallType[]; sides: { f: number; A: Pt; B: Pt; code: WallCode }[] } {
  const pos = layoutSite(site);
  const sides: { f: number; A: Pt; B: Pt; code: WallCode }[] = [];
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    r.sides.forEach((sd, i) => {
      if (sd === 'TERBUKA') return;
      const [A, B] = [poly[i], poly[(i + 1) % poly.length]];
      if (!A || !B) return;
      const sf = sideFaces(site, r, i);
      const code: WallCode = sd === 'DEMPET_TETANGGA' ? 'D4' : !r.area && isWetRoom(r.name) ? 'D3' : (sf ? sf.alone > 0.4 : sd === 'LUAR') ? 'D2' : 'D1';
      if (code === 'D3' && sf && sf.alone > 0.4) sides.push({ f: floorKey(r), A, B, code: 'D2' });
      sides.push({ f: floorKey(r), A, B, code });
    });
  }
  // Sisi basah digambar terakhir, di atas warna dinding pokoknya.
  sides.sort((a, b) => a.code.localeCompare(b.code) * (a.code === 'D3' || b.code === 'D3' ? 0 : 1) || Number(a.code === 'D3') - Number(b.code === 'D3'));
  const m = WALL_MAT[wallMatOfSite(site)];
  const T = drawWallT(site);
  const pl = Math.max(0.005, (T - m.t) / 2);
  const block: WallLayer = { s: `${m.label} ${num2(m.t * 100)} cm`, t: m.t, fill: [253, 230, 200], hatch: 2.4 };
  const plas: WallLayer = { s: `Plester + acian ${num2(pl * 100, 1)} cm`, t: pl, fill: paper(222) };
  const wp = waterproofSummary(site);
  const paint = `cat ${coatsOf(site, 'ALKALI')} lapis dasar alkali + ${coatsOf(site, 'DINDING')} lapis warna`;
  const tile: WallLayer = { s: `Keramik dinding + perekat ± 1 cm`, t: 0.01, fill: [186, 230, 253] };
  const types: WallType[] = [
    { code: 'D1', name: 'Dinding dalam', use: 'Pembatas antar ruangan', c: [100, 116, 139], layers: [plas, block, plas], note: `Kedua muka ${paint}` },
    { code: 'D2', name: 'Dinding luar', use: 'Muka luar kena cuaca', c: [37, 99, 235], layers: [plas, block, plas], note: wp.by.WALL_OUT > 0 ? `Muka dalam ${paint}; muka luar ${WP_TYPE_LABEL.CAT}` : `Kedua muka ${paint}` },
    { code: 'D3', name: 'Dinding kamar mandi', use: 'Sisi dalam kamar mandi', c: TEAL, layers: [plas, block, plas, tile], note: `Muka basah: ${WP_TYPE_LABEL.SIKA} sebelum keramik; di atas keramik ${paint}` },
    { code: 'D4', name: 'Dinding dempet tetangga', use: 'Menempel bangunan sebelah', c: AMBER, layers: [plas, block], note: `Hanya muka dalam yang diplester. Muka dalam ${paint}` },
  ];
  return { types: types.filter((t) => sides.some((s) => s.code === t.code)), sides };
}

export function wallFigs(site: RabSiteModel, scale: number): Fig[] {
  const { types, sides } = wallTypes(site);
  const T2 = drawWallT(site) / 2;
  const plans = floorsOf(site).filter((f) => sides.some((s) => s.f === f) && !isRooftopFloor(site, f)).map((f) => {
    const spots = spotsOn(site, f);
    const base = basePlan(site, f, new Set<Prim['layer']>(['DINDING', 'PINTU', 'JENDELA']));
    return worldFig(`Letak Tipe Dinding ${floorName(site, f)}`, grow(outside(site, spots, base.box), 0.15), scale, (T: PlanT) => {
      const ops: SheetOp[] = [];
      for (const s of sides.filter((q) => q.f === f)) {
        const L = Math.hypot(s.B[0] - s.A[0], s.B[1] - s.A[1]) || 1;
        const n: Pt = [-(s.B[1] - s.A[1]) / L, (s.B[0] - s.A[0]) / L];
        const room = spots.find((q) => q.poly.includes(s.A));
        const c = room ? centroidOf(room.poly) : s.A;
        const k = (c[0] - s.A[0]) * n[0] + (c[1] - s.A[1]) * n[1] > 0 ? 1 : -1;
        const d = s.code === 'D3' ? (T2 / 2) * k : 0;
        const w = types.find((t) => t.code === s.code)!;
        ops.push(line(T.X(s.A[0] + n[0] * d), T.Y(s.A[1] + n[1] * d), T.X(s.B[0] + n[0] * d), T.Y(s.B[1] + n[1] * d), Math.max(0.5, (d ? T2 : T2 * 2) * T.k), w.c));
      }
      ops.push(...baseOps(T, base.prims, INK));
      for (const s of spots) { const c = labelAt(s.poly, nestedIn(s, spots)); ops.push(...label(T.X(c[0]), T.Y(c[1]), [{ s: s.r.name, h: 1.7 }], widthOf(s.poly) * T.k * 0.8)); }
      return ops;
    });
  });
  if (!types.length) return [];
  const leg = legendFig(types.map((t) => ({ sym: (x: number, y: number) => [line(x, y, x + 11, y, 1.6, t.c)], s: `${t.code} · ${t.name}`, sub: t.use })), {});
  const last = plans.pop();
  const k = 200; // 1 : 5
  const det = types.map((t): Fig => {
    const W = t.layers.reduce((a, l) => a + l.t, 0) * k;
    const H = 34;
    const rows = t.layers.map((l) => l.s);
    const note = t.note ? t.note.split('; ') : [];
    return {
      title: `${t.code} · ${t.name}`, scale: 5, w: Math.max(74, W + 52), h: H + 8 + note.length * 3.4,
      draw: (x, y) => {
        const ops: SheetOp[] = [];
        let cx = x + 2;
        t.layers.forEach((l, i) => {
          const w = l.t * k;
          ops.push({ t: 'hatch', loops: [[[cx, y], [cx + w, y], [cx + w, y + H], [cx, y + H]]], fill: l.fill, gap: l.hatch ?? 0, c: INK, w: 0.2 });
          const ly = y + 5 + (i * (H - 8)) / Math.max(1, t.layers.length - 1);
          ops.push(circleOp(cx + w / 2, ly, 0.4, 0, INK, INK), line(cx + w / 2, ly, x + 2 + W + 5, ly, 0.1), text(x + 2 + W + 6, ly + 0.7, 1.7, rows[i], { max: 46 }));
          cx += w;
        });
        ops.push(...dimChain([x + 2, x + 2 + W], y + H + 4.5, 'H', k, y + H));
        note.forEach((s, i) => ops.push(text(x + 2, y + H + 9.6 + i * 3.4, 1.6, s, { c: GREY, max: 72 })));
        return ops;
      },
    };
  });
  return [...plans, ...(last ? [beside(last, leg)] : [leg]), ...det];
}

// ---------------------------------------------------------------- jadwal bahan

export function finishTable(site: RabSiteModel, U: { w: number; h: number }, th: number): Fig[] {
  const bases = floorBases(site);
  const kmTile = site.mat_pick?.dinding_km;
  const rows: Row[] = [];
  for (const f of floorsOf(site)) {
    if (isRooftopFloor(site, f)) continue;
    rows.push({ head: floorName(site, f) });
    const spots = spotsOn(site, f);
    const upper = upperOf(site, f);
    for (const sp of spots) {
      const { r } = sp;
      const on = ceilingState(site, sp, spots, upper).on;
      const h = roomHeights(site, r, bases);
      const t = roomTile(site, r);
      const g = areaGrass(r);
      const wt = !r.area && hasWallTiles(site) ? roomWallTile(site, r) : null;
      const wet = !r.area && isWetRoom(r.name) && !hasWallTiles(site);
      const q = roomQty(r, site);
      const ceil = !on ? (r.area ? 'Terbuka' : 'Tanpa plafon') : h.ceiling > 0.001 ? `Gypsum, tinggi ${num2(h.clear)} m${h.clearLow < h.clear ? ` (terendah ${num2(h.clearLow)} m)` : ''}` : 'Dak terbuka';
      rows.push([
        { s: r.name, bold: true }, f2(q.LANTAI || roomArea(r)), lev(h.elevFinish),
        g ? 'Rumput' : t ? tileLabel(t) : r.area ? 'Belum dipilih' : `${roomFinishType(site, r).name} (jenis belum dipilih)`,
        !r.area && plintRoom(r) ? 'Ya' : '-',
        r.sides.every((s) => s === 'TERBUKA') ? '-' : wt ? `${tileLabel(wt)} sampai ${num2(wallTileH(wt))} m, atasnya cat` : wet ? `${kmTile ? kmTile.name : 'Keramik dinding'} sampai 1,8 m, atasnya cat` : `Cat ${coatsOf(site, 'DINDING')} lapis`,
        ceil,
      ]);
    }
  }
  return tableFigs([{ s: 'RUANGAN', w: 17 }, { s: 'LUAS (m²)', w: 8, a: 'C' }, { s: 'EL. LANTAI JADI (m)', w: 9, a: 'C' }, { s: 'LANTAI', w: 23 }, { s: 'PLINT', w: 6, a: 'C' }, { s: 'DINDING', w: 20 }, { s: 'PLAFON', w: 17 }], rows, {
    w: U.w, maxH: U.h, th, fill: true, foot: [`Dinding: ${WALL_MAT[wallMatOfSite(site)].label}, tebal jadi ${num2(drawWallT(site) * 100)} cm. Luas = luas lantai bersih di RAB. Bahan yang belum dipilih diisi di Editor DWG, lalu lembar ini dibuat ulang.`],
  });
}

// ---------------------------------------------------------------- data bangunan

export function buildingData(site: RabSiteModel): Row[] {
  const fl = floorsOf(site).filter((f) => !isRooftopFloor(site, f));
  const rows: Row[] = [];
  let all = 0;
  for (const f of fl) {
    const a = spotsOn(site, f).filter((s) => !s.r.area).reduce((q, s) => q + roomArea(s.r) * (unitCount(site.unit_types, s.r.unit_type_id) || 1), 0);
    all += a;
    rows.push([`Luas ${floorName(site, f)}`, `${f2(a)} m²`]);
  }
  rows.push([{ s: 'Luas bangunan', bold: true }, { s: `${f2(all)} m²`, bold: true }]);
  const plots = (site.plots || []).reduce((a, p) => a + Math.abs(polyArea(p.pts)), 0);
  if (plots > 0) rows.push(['Luas tanah', `${f2(plots)} m²`]);
  rows.push(['Jumlah lantai', String(fl.length)], ['Dinding', `${WALL_MAT[wallMatOfSite(site)].label}, tebal jadi ${num2(drawWallT(site) * 100)} cm`]);
  const roof = rooftopRooms(site).map((r) => roofOf(site, r)).find(Boolean);
  rows.push(['Penutup atas', (roof && ROOF_KIND_LABEL[roof.kind]) || 'Dak beton']);
  rows.push(['Atas gambar', `Arah ${trueName(site, 'U')}`]);
  return rows;
}
