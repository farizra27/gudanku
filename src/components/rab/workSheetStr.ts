/** Lembar struktur: hitungan awal, daftar elemen, denah pondasi/kolom/balok/ring, detail beton & besi, rangka atap. */
import type { RabRebarKind, RabSiteModel, RabWorkSheet } from '@/types/rab';
import { calcView } from '@/lib/rab/rabAreaRoom';
import { floorBases, floorWallH } from '@/lib/rab/rabElevation';
import { floorName, isRooftopFloor } from '@/lib/rab/rabFloors';
import type { Pt } from '@/lib/rab/rabGeom';
import { floorKey, floorsOf, layoutSite } from '@/lib/rab/rabPlan';
import { hasPeil, peilSideName, retainRows, RETAIN_LABEL } from '@/lib/rab/rabPeil';
import { barLayout, barName, begelSize, coverAt, isColKind, kindLengths, kindText, REBAR_LABEL, rebarLengths, rebarSpec, rebarSummary, specText } from '@/lib/rab/rabRebar';
import { roofFrameOf, roofNeeds } from '@/lib/rab/rabRoofFrame';
import { rooftopRooms } from '@/lib/rab/rabRooftop';
import type { Rgb, SheetOp } from '@/lib/rab/rabSheetPdf';
import { beamPrims, columnDims, columnsOf, footCenter, slabRoomsOn, structurePrims, structureOf, type ColumnPoint } from '@/lib/rab/rabStructure';
import { STONE, structCheck, structTypes, type StructReport, type StructType } from '@/lib/rab/rabStructCheck';
import { labelAt, nestedIn, spotsOn } from './workSheetArs';
import {
  arrow, BAD_C, baseOps, basePlan, beside, BLUE, boxOf, circleOp, clipTo, cm, dimChain, f2, GREY, grow, INK, keyBox, keyLine, keyText, label, legendFig, line, num2, OK_C, polyOp, primBox, primOps, SOFT,
  tableFigs, text, worldFig, wrap, type Box, type Fig, type Key, type PlanT, type Row,
} from './workSheetKit';

const LIGHT: Rgb = [203, 213, 225];
const FILL: Record<string, Rgb> = { K1: [30, 41, 59], KP: [100, 116, 139], SLOOF: [186, 230, 253], INDUK: [254, 215, 170], ANAK: [254, 240, 138], RING: [217, 249, 157], GANTUNG: [226, 232, 240] };
const EDGE_C: Record<string, Rgb> = { SLOOF: [2, 132, 199], INDUK: [194, 65, 12], ANAK: [161, 98, 7], RING: [77, 124, 15], GANTUNG: GREY };
const STEEL: Rgb = [185, 28, 28];
const CONC: Rgb = [226, 232, 240];
const uniq = <T,>(a: T[]) => [...new Set(a)];

const reports = new WeakMap<RabSiteModel, { k: string; r: StructReport }>();
export function reportOf(site: RabSiteModel, ws: RabWorkSheet): StructReport {
  const k = `${ws.soil ?? ''}|${ws.sds ?? ''}`;
  const hit = reports.get(site);
  if (hit?.k === k) return hit.r;
  const r = structCheck(site, { soil: ws.soil, sds: ws.sds });
  reports.set(site, { k, r });
  return r;
}

// ---------------------------------------------------------------- perhitungan & daftar elemen

export function calcFigs(site: RabSiteModel, ws: RabWorkSheet, U: { w: number; h: number }, th: number): Fig[] {
  const r = reportOf(site, ws);
  if (!r.checks.length) return [];
  const rows: Row[] = [];
  let g = '';
  for (const c of r.checks) {
    if (c.group !== g) rows.push({ head: (g = c.group) });
    const bad = c.ratio > 1.0005;
    rows.push([{ s: c.code, bold: true }, c.item, c.need, c.have, `${num2(c.ratio * 100, 0)}%`, { s: bad ? 'KURANG' : 'AMAN', c: bad ? BAD_C : OK_C, bold: true }, c.rule]);
  }
  const [a] = tableFigs([{ s: 'DASAR HITUNGAN', w: 48 }, { s: 'NILAI', w: 52 }], r.assume.map(([k, v]) => [k, v]), { w: U.w * 0.4, maxH: 1e4, th, title: 'Dasar hitungan' });
  const todo = [...r.open, ...uniq(r.bad.map((c) => c.code)).map((code) => `${code} kurang pada: ${r.bad.filter((c) => c.code === code).map((c) => c.item.toLowerCase()).join(', ')}.`)];
  const side = legendFig([], { w: U.w * 0.6 - 10, notes: [...todo, ...r.notes] });
  // Judul catatan diganti: isinya daftar keputusan yang masih terbuka.
  const head: Fig = { ...side, draw: (x, y) => side.draw(x, y - 7).map((o) => (o.t === 'text' && o.s === 'Catatan' ? { ...o, s: 'Yang masih harus diputuskan', h: th * 1.25 } : o.t === 'text' ? { ...o, c: INK } : o)) };
  const first: Fig = { title: '', scale: null, w: U.w, h: Math.max(a.h, side.h), draw: (x, y) => [...a.draw(x, y), ...head.draw(x + a.w + 10, y)] };
  const tab = tableFigs([{ s: 'KODE', w: 9, a: 'C' }, { s: 'YANG DIPERIKSA', w: 16 }, { s: 'BEBAN / BATAS', w: 30 }, { s: 'KEMAMPUAN / YANG ADA', w: 17 }, { s: 'TERPAKAI', w: 8, a: 'C' }, { s: 'HASIL', w: 8, a: 'C' }, { s: 'PASAL', w: 12, a: 'C' }], rows, { w: U.w, maxH: U.h, th, title: 'Pemeriksaan elemen', foot: ['Angka terberat tiap kode. Lembar ini harus diperiksa dan disahkan ahli struktur sebelum dipakai membangun.'] });
  return [first, ...tab];
}

const matLine = (k: RabRebarKind, site: RabSiteModel) => kindText(k, rebarSpec(site, k));
export function elementFigs(site: RabSiteModel, U: { w: number; h: number }, th: number): Fig[] {
  const types = structTypes(site);
  const st = structureOf(site);
  const sum = rebarSummary(site);
  if (!types.length) return [];
  const low = floorsOf(site)[0];
  const feet = columnsOf(calcView(site), low).filter((c) => c.kind === 'K1').length;
  const rows: Row[] = [];
  if (feet) rows.push([{ s: 'F1', bold: true }, 'Pondasi telapak (cakar ayam)', `${cm(st.foot_size)} x ${cm(st.foot_size)} x ${cm(st.foot_t)}`, matLine('CAKAR', site), '-', String(feet), '-', f2(feet * st.foot_size ** 2 * st.foot_t), floorName(site, low)]);
  for (const t of types) {
    const col = isColKind(t.kind);
    rows.push([{ s: t.code, bold: true }, REBAR_LABEL[t.kind], `${num2(t.w * 100, 1)} x ${num2(t.h * 100, 1)}`, `${t.spec.n} ${barName(t.spec.d, t.spec.ulir)}`, `Ø${t.begel_d} - ${num2(t.begel_s * 100, 1)} cm`, String(t.n), f2(t.len), f2(t.len * t.w * t.h), uniq(t.els.map((e) => e.floor)).sort((a, b) => a - b).map((f) => (col || t.kind === 'SLOOF' || t.kind === 'GANTUNG' ? floorName(site, f) : `Atas ${floorName(site, f)}`)).join(', ')]);
  }
  if (sum.rows.some((r) => r.kind === 'DAK')) { const r = sum.rows.find((q) => q.kind === 'DAK')!; rows.push([{ s: 'P1', bold: true }, 'Pelat dak lantai', `Tebal ${cm(st.slab_t)}`, matLine('DAK', site), '-', '-', `${f2(r.m2 ?? 0)} m²`, f2((r.m2 ?? 0) * st.slab_t), '']); }
  const a = tableFigs([{ s: 'KODE', w: 7, a: 'C' }, { s: 'ELEMEN', w: 16 }, { s: 'UKURAN (cm)', w: 12, a: 'C' }, { s: 'TULANGAN UTAMA', w: 19 }, { s: 'BEGEL', w: 12, a: 'C' }, { s: 'JUMLAH', w: 7, a: 'C' }, { s: "PANJANG (m')", w: 9, a: 'C' }, { s: 'BETON (m³)', w: 8, a: 'C' }, { s: 'LETAK', w: 14 }], rows, { w: U.w, maxH: U.h, th, title: 'Daftar elemen struktur', foot: [`Mutu beton ${st.con_grade || 'K-225'}${st.con_grade_dak && st.con_grade_dak !== (st.con_grade || 'K-225') ? `, dak ${st.con_grade_dak}` : ''}. Kode ini sama di semua lembar struktur. Panjang & beton dihitung as ke as per elemen, jadi bisa sedikit berbeda dari baris RAB yang memotong pertemuannya.`] });
  const buy = tableFigs([{ s: 'BESI', w: 25, a: 'C' }, { s: 'PANJANG (m)', w: 25, a: 'C' }, { s: 'BERAT (kg)', w: 25, a: 'C' }, { s: 'BATANG 12 m', w: 25, a: 'C', bold: true }], [...sum.buy.map((b): Row => [barName(b.d, b.ulir), num2(b.m), num2(b.kg, 1), String(b.batang)]), [{ s: 'Jumlah', bold: true }, '', { s: num2(sum.kg, 1), bold: true }, { s: String(sum.buy.reduce((q, b) => q + b.batang, 0)), bold: true }]], { w: U.w * 0.5, maxH: U.h, th, title: 'Kebutuhan besi' });
  return [...a, ...buy];
}

// ---------------------------------------------------------------- denah struktur

const quad = (a: readonly number[], b: readonly number[], w: number): Pt[] => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n: Pt = [(-(b[1] - a[1]) / L) * (w / 2), ((b[0] - a[0]) / L) * (w / 2)];
  return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]];
};
const colPoly = (c: ColumnPoint, w: number, l: number): Pt[] => {
  const a = ((c.rot || 0) * Math.PI) / 180;
  return ([[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]] as Pt[]).map(([u, v]) => [c.x + u * Math.cos(a) - v * Math.sin(a), c.y + u * Math.sin(a) + v * Math.cos(a)]);
};
const codeOfCol = (types: StructType[], c: ColumnPoint) => types.find((t) => t.kind === c.kind && t.els.some((e) => e.floor === c.floor && Math.hypot(e.s.a[0] - c.x, e.s.a[1] - c.y) < 0.03))?.code ?? (c.kind === 'K1' ? 'K1' : 'KP1');

interface Axes { x: { v: number; s: string }[]; y: { v: number; s: string }[] }
/** Garis as dari kolom induk: kolom yang nyaris segaris (≤ 25 cm) memakai satu as. Namanya dihitung dari semua lantai supaya sama di semua lembar; yang tampil hanya as lantai itu. */
function axes(site: RabSiteModel, cols: ColumnPoint[]): Axes {
  const all = floorsOf(site).filter((f) => !isRooftopFloor(site, f)).flatMap((f) => columnsOf(site, f)).filter((c) => c.kind === 'K1');
  const own = cols.filter((c) => c.kind === 'K1');
  const make = (k: 'x' | 'y', name: (i: number) => string) => {
    const out: number[][] = [];
    for (const q of all.map((c) => c[k]).sort((a, b) => a - b)) { const l = out[out.length - 1]; if (l && q - l[0] < 0.25) l.push(q); else out.push([q]); }
    return out.flatMap((l, i) => {
      const here = own.map((c) => c[k]).filter((v) => v >= l[0] - 1e-6 && v <= l[l.length - 1] + 1e-6);
      return here.length ? [{ v: here.reduce((a, b) => a + b, 0) / here.length, s: name(i) }] : [];
    });
  };
  return { x: make('x', (i) => String(i + 1)), y: make('y', (i) => (i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`)) };
}
function axisOps(T: PlanT, box: Box, ax: Axes): SheetOp[] {
  const ops: SheetOp[] = [];
  const [top, left, bot, right] = [T.Y(box.y0) - 12, T.X(box.x0) - 12, T.Y(box.y1), T.X(box.x1)];
  // Gelembung yang berdekatan digeser berselang-seling supaya tidak bertumpuk.
  let last = -Infinity;
  let step = 0;
  ax.x.forEach(({ v, s }) => {
    const X = T.X(v);
    step = X - last < 5 ? (step + 1) % 3 : 0;
    last = X;
    const y = top - step * 5;
    ops.push(line(X, y + 2.4, X, bot, 0.07, GREY, [3, 0.8, 0.6, 0.8]), circleOp(X, y, 2.4, 0.18, INK, [255, 255, 255]), text(X, y + 0.75, 2, s, { align: 'C', bold: true }));
  });
  last = -Infinity;
  step = 0;
  ax.y.forEach(({ v, s }) => {
    const Y = T.Y(v);
    step = Y - last < 5 ? (step + 1) % 3 : 0;
    last = Y;
    const x = left - step * 5;
    ops.push(line(x + 2.4, Y, right, Y, 0.07, GREY, [3, 0.8, 0.6, 0.8]), circleOp(x, Y, 2.4, 0.18, INK, [255, 255, 255]), text(x, Y + 0.75, 2, s, { align: 'C', bold: true }));
  });
  ops.push(...dimChain(ax.x.map((q) => T.X(q.v)), top + 6, 'H', T.k), ...dimChain(ax.y.map((q) => T.Y(q.v)), left + 6, 'V', T.k));
  return ops;
}
const M = { l: 25, t: 25, r: 3, b: 3 };

/** Balok/sloof berkode: warna per jenis, kode di samping as. */
function beamOps(T: PlanT, types: StructType[], pick: (t: StructType) => boolean, els: (f: number) => boolean): SheetOp[] {
  const ops: SheetOp[] = [];
  const names: SheetOp[] = [];
  for (const t of types.filter(pick)) for (const e of t.els) {
    if (!els(e.floor) || !e.s.b) continue;
    ops.push(polyOp(T, quad(e.s.a, e.s.b, t.w), 0.15, EDGE_C[t.kind], FILL[t.kind]));
    if (e.s.len * T.k < 9) continue;
    const [mx, my] = [(e.s.a[0] + e.s.b[0]) / 2, (e.s.a[1] + e.s.b[1]) / 2];
    let r = (Math.atan2(e.s.b[1] - e.s.a[1], e.s.b[0] - e.s.a[0]) * 180) / Math.PI;
    if (r > 90) r -= 180;
    if (r <= -90) r += 180;
    if (Math.abs(r - 90) < 0.01) r = -90;
    const a = (r * Math.PI) / 180;
    const o = (t.w / 2) * T.k + 0.7;
    names.push(text(T.X(mx) + Math.sin(a) * o, T.Y(my) - Math.cos(a) * o, 1.6, t.code, { align: 'C', rot: r, bold: true, c: EDGE_C[t.kind] }));
  }
  return [...ops, ...names];
}
function columnOps(T: PlanT, site: RabSiteModel, types: StructType[], cols: ColumnPoint[], codes: boolean): SheetOp[] {
  const st = structureOf(site);
  return cols.flatMap((c) => {
    const { w, l } = columnDims(st, c);
    const r: SheetOp[] = [polyOp(T, colPoly(c, w, l), 0.15, INK, FILL[c.kind])];
    if (codes) r.push(text(T.X(c.x) + (w / 2) * T.k + 0.5, T.Y(c.y) - (l / 2) * T.k - 0.5, 1.6, codeOfCol(types, c), { bold: true }));
    return r;
  });
}
const keysOf = (types: StructType[]): Key[] => types.map((t) => ({ sym: (x, y) => [...(isColKind(t.kind) ? [] : keyBox(FILL[t.kind], EDGE_C[t.kind])(x, y)), ...keyText(t.code, isColKind(t.kind) ? INK : EDGE_C[t.kind])(x, y)], s: `${REBAR_LABEL[t.kind]} ${num2(t.w * 100, 1)} x ${num2(t.h * 100, 1)} cm`, sub: specText({ ...t.spec, begel_d: t.begel_d, begel_s: t.begel_s }) }));

export function foundationFigs(site: RabSiteModel, scale: number): Fig[] {
  const cs = calcView(site);
  const low = floorsOf(site)[0];
  if (low == null) return [];
  const st = structureOf(cs);
  const types = structTypes(site);
  const cols = columnsOf(cs, low);
  const k1 = cols.filter((c) => c.kind === 'K1');
  const under = [...structurePrims(site, low), ...beamPrims(site, low, 'SLOOF')];
  const sloof = types.filter((t) => t.kind === 'SLOOF');
  if (!k1.length && !sloof.length) return [];
  const pos = layoutSite(cs);
  const box = grow(primBox(under), 0.1);
  const ax = axes(cs, cols);
  const fig = worldFig('Denah Pondasi & Sloof', box, scale, (T) => {
    const ops: SheetOp[] = [...axisOps(T, box, ax)];
    for (const t of sloof) for (const e of t.els) if (e.s.b) ops.push(polyOp(T, quad(e.s.a, e.s.b, STONE.bot), 0.1, GREY, [241, 245, 249]));
    for (const c of k1) {
      const f = footCenter(cs, st, c, pos);
      ops.push(polyOp(T, colPoly({ ...c, x: f.x, y: f.y }, st.foot_size, st.foot_size), 0.25, INK, [254, 243, 199]));
    }
    ops.push(...primOps(under, T.X, T.Y, T.k, () => LIGHT), ...beamOps(T, types, (t) => t.kind === 'SLOOF', () => true), ...columnOps(T, cs, types, cols, false));
    for (const c of k1) { const f = footCenter(cs, st, c, pos); ops.push(text(T.X(f.x + st.foot_size / 2) - 0.3, T.Y(f.y + st.foot_size / 2) - 0.4, 1.4, 'F1', { bold: true, align: 'R' })); }
    return ops;
  }, M);
  const keys: Key[] = [];
  if (k1.length) keys.push({ sym: (x, y) => [...keyBox([254, 243, 199])(x, y), ...keyText('F1')(x, y)], s: `Pondasi telapak ${cm(st.foot_size)} x ${cm(st.foot_size)} cm, tebal ${cm(st.foot_t)} cm`, sub: `${k1.length} titik, dasar galian ${cm(st.foot_depth)} cm. ${matLine('CAKAR', site)}` });
  keys.push(...keysOf(sloof));
  if (sloof.length) keys.push({ sym: keyBox([241, 245, 249], GREY), s: `Pondasi batu kali ${cm(STONE.top)}/${cm(STONE.bot)} x ${cm(STONE.h)} cm`, sub: 'Di bawah semua sloof dinding.' });
  keys.push(...keysOf(types.filter((t) => isColKind(t.kind) && t.els.some((e) => e.floor === low))));
  return [beside(fig, legendFig(keys, { w: 80, notes: ['Ukuran antar as kolom induk dalam cm.', 'Garis abu-abu tanpa kode adalah struktur Area dan pagar tanah.', 'Ukuran pondasi ditetapkan ahli struktur setelah uji tanah.'] }))];
}

export function columnFigs(site: RabSiteModel, scale: number): Fig[] {
  const cs = calcView(site);
  const types = structTypes(site);
  return floorsOf(site).filter((f) => !isRooftopFloor(site, f)).flatMap((f) => {
    const cols = columnsOf(cs, f);
    if (!cols.length) return [];
    const base = basePlan(site, f);
    const under = structurePrims(site, f).filter((p) => p.layer === 'KOLOM');
    const spots = spotsOn(site, f);
    const box = grow(boxOf([...cols.map((c): Pt => [c.x, c.y]), ...spots.flatMap((s) => s.poly)]), 0.15);
    const used = types.filter((t) => isColKind(t.kind) && t.els.some((e) => e.floor === f));
    const fig = worldFig(`Denah Kolom ${floorName(site, f)}`, box, scale, (T) => [
      ...axisOps(T, box, axes(cs, cols)), clipTo(T, box), ...baseOps(T, base.prims, LIGHT), ...primOps(under, T.X, T.Y, T.k, () => SOFT), { t: 'clip', box: null }, ...columnOps(T, cs, types, cols, true),
    ], M);
    const notes = [`Tinggi dinding ${floorName(site, f)}: ${num2(floorWallH(site, f))} m.`, ...used.map((t) => `${t.code}: ${t.els.filter((e) => e.floor === f).length} titik.`)];
    return [beside(fig, legendFig(keysOf(used), { w: 80, notes }))];
  });
}

/** Balok & pelat di puncak lantai `f`: ditulis sebagai lantai yang dipikulnya. */
export function beamFigs(site: RabSiteModel, scale: number, ring: boolean): Fig[] {
  const cs = calcView(site);
  const st = structureOf(cs);
  const types = structTypes(site);
  const all = floorsOf(site);
  const pos = layoutSite(site);
  const top = all.filter((f) => !isRooftopFloor(site, f)).pop();
  return all.filter((f) => !isRooftopFloor(site, f)).flatMap((f) => {
    if (ring !== (f === top)) return [];
    const { slabRooms } = slabRoomsOn(cs, site, f);
    const beams = types.filter((t) => (t.kind === 'INDUK' || t.kind === 'ANAK' || t.kind === 'RING') && t.els.some((e) => e.floor === f));
    if (!beams.length && !slabRooms.length) return [];
    const up = all[all.indexOf(f) + 1];
    const cols = columnsOf(cs, f);
    const under = beamPrims(site, up != null && !ring ? up : f, up != null && !ring ? 'BALOK' : 'RING');
    const spots = up != null ? spotsOn(site, up).filter((s) => slabRooms.some((r) => r.id === s.r.id)) : [];
    const pts: Pt[] = [...spots.flatMap((s) => s.poly), ...cols.map((c): Pt => [c.x, c.y]), ...beams.flatMap((t) => t.els.filter((e) => e.floor === f && e.s.b).flatMap((e): Pt[] => [e.s.a as Pt, e.s.b as Pt]))];
    const box = grow(boxOf(pts), 0.2);
    const name = up != null ? floorName(site, up) : `Atas ${floorName(site, f)}`;
    const fig = worldFig(ring ? `Denah Ring Balok ${floorName(site, f)}` : `Denah Balok & Pelat ${name}`, box, scale, (T) => {
      const ops: SheetOp[] = [];
      for (const s of spots) {
        ops.push(polyOp(T, s.poly, 0, INK, [248, 250, 252]));
        const rc = pos.get(s.r.id)!;
        for (const v of s.r.voids || []) if (v.pts.length > 2) {
          const p = v.pts.map((q): Pt => [rc.x + q.x, rc.y + q.y]);
          ops.push(polyOp(T, p, 0.18, GREY, [255, 255, 255]), line(T.X(p[0][0]), T.Y(p[0][1]), T.X(p[2][0]), T.Y(p[2][1]), 0.08, GREY));
          if (p[3]) ops.push(line(T.X(p[1][0]), T.Y(p[1][1]), T.X(p[3][0]), T.Y(p[3][1]), 0.08, GREY));
        }
      }
      ops.push(...axisOps(T, box, axes(cs, cols)), clipTo(T, box), ...primOps(under, T.X, T.Y, T.k, () => SOFT), { t: 'clip', box: null });
      ops.push(...beamOps(T, types, (t) => t.kind === 'INDUK' || t.kind === 'ANAK' || t.kind === 'RING', (q) => q === f), ...columnOps(T, cs, types, cols, false));
      for (const s of spots) {
        const c = labelAt(s.poly, [...nestedIn(s, spots), ...(s.r.voids || []).filter((v) => v.pts.length > 2).map((v) => v.pts.map((q): Pt => [pos.get(s.r.id)!.x + q.x, pos.get(s.r.id)!.y + q.y]))]);
        const b = boxOf(s.poly);
        if (Math.min(b.x1 - b.x0, b.y1 - b.y0) * T.k < 9) continue;
        // Panah = arah tulangan utama (bentang pendek).
        const h = b.x1 - b.x0 <= b.y1 - b.y0;
        const r = Math.min(9, (Math.min(b.x1 - b.x0, b.y1 - b.y0) * T.k) / 2 - 2);
        ops.push(...arrow(T.X(c[0]), T.Y(c[1]) + 3.4, T.X(c[0]) + (h ? r : 0), T.Y(c[1]) + 3.4 + (h ? 0 : r * 0.8), 0.18, STEEL, 1.5), ...arrow(T.X(c[0]), T.Y(c[1]) + 3.4, T.X(c[0]) - (h ? r : 0), T.Y(c[1]) + 3.4 - (h ? 0 : 1), 0.18, STEEL, 1.5));
        ops.push(...label(T.X(c[0]), T.Y(c[1]) - 0.6, [{ s: `P1 t=${cm(st.slab_t)}`, h: 1.8, bold: true }, { s: s.r.name, h: 1.3, c: GREY }], (b.x1 - b.x0) * T.k * 0.8));
      }
      return ops;
    }, M);
    const keys = keysOf(beams);
    if (spots.length) keys.push({ sym: (x, y) => [...keyBox([248, 250, 252])(x, y), ...keyText('P1')(x, y)], s: `Pelat tebal ${cm(st.slab_t)} cm`, sub: matLine('DAK', site) }, { sym: (x, y) => arrow(x, y, x + 11, y, 0.18, STEEL, 1.5), s: 'Arah tulangan utama pelat' });
    return [beside(fig, legendFig(keys, { w: 80, notes: ['Ukuran antar as kolom induk dalam cm.', `Balok digambar di puncak dinding ${floorName(site, f)}.`, ...(spots.some((s) => s.r.voids?.length) ? ['Kotak bersilang = void atau kuda-kuda, tanpa pelat.'] : [])] }))];
  });
}

// ---------------------------------------------------------------- detail

/** Penampang beton dengan begel & tulangan pada letak yang dipakai hitungan besi. */
function section(site: RabSiteModel, t: StructType, k: number, x: number, y: number): SheetOp[] {
  const [W, H] = [t.w * k, t.h * k];
  const cov = coverAt(site, t.kind, t.w, t.h);
  const [bw, bh] = begelSize(t.w, t.h, cov);
  const [cx, cy] = [x + W / 2, y + H / 2];
  const d = Math.max(0.25, (t.begel_d / 1000) * k);
  const L = kindLengths(site, t.kind);
  const [l, tp] = [cx - (bw / 2) * k, cy - (bh / 2) * k];
  const hk = Math.min(L.begel_hook * k, bw * k * 0.6);
  return [
    { t: 'poly', pts: [[x, y], [x + W, y], [x + W, y + H], [x, y + H]], w: 0.4, c: INK, closed: true, fill: CONC },
    { t: 'poly', pts: [[l + d / 2, tp + d / 2], [l + bw * k - d / 2, tp + d / 2], [l + bw * k - d / 2, tp + bh * k - d / 2], [l + d / 2, tp + bh * k - d / 2]], w: d, c: BLUE, closed: true },
    line(l + d, tp + d * 1.6, l + d + hk * 0.7, tp + d * 1.6 + hk * 0.7, d, BLUE), line(l + d * 1.6, tp + d, l + d * 1.6 + hk * 0.7, tp + d + hk * 0.7, d, BLUE),
    ...barLayout(t.kind, t.spec, t.w, t.h, cov).map(([u, v]) => circleOp(cx + u * k, cy - v * k, Math.max(0.35, (t.spec.d / 2000) * k), 0, STEEL, STEEL)),
  ];
}

/** Uraian bernomor di bawah gambar detail. */
const textBlock = (x: number, y: number, w: number, head: string, l: string[]): { ops: SheetOp[]; h: number } => {
  const ops: SheetOp[] = [text(x, y + 2, 1.8, head, { bold: true })];
  let cy = y + 3.4;
  l.forEach((s, i) => wrap(s, w - 4, 1.6).forEach((q, j) => { cy += 2.7; ops.push(text(x + (j ? 3 : 0), cy, 1.6, j ? q : `${i + 1}. ${q}`)); }));
  return { ops, h: cy - y + 2 };
};
const blockH = (w: number, l: string[]) => 5.4 + l.reduce((a, s) => a + wrap(s, w - 4, 1.6).length * 2.7, 0);

const COL_STEPS = ['Tandai as dan sisi kolom di lantai, lalu periksa jarak antar kolom.', 'Rakit tulangan dan begel, sambung ke stek, ikat semua pertemuan.', 'Pasang ganjal beton setebal selimut di keempat sisi.', 'Tegakkan bekisting, periksa tegaknya dari dua arah, kunci penyangga.', 'Cor bertahap paling tinggi 50 cm sekali tuang, padatkan dengan vibrator.', 'Buka bekisting setelah beton cukup keras, basahi 7 hari.'];
const COL_RISK = ['Begel renggang di dekat balok, padahal di situ gaya gempa terbesar.', 'Semua sambungan besi jatuh di satu tinggi.', 'Kolom keropos di kaki karena adukan dijatuhkan terlalu tinggi.'];

export function detailFigs(site: RabSiteModel, scale: number, small = false): { pondasi: Fig[]; kolom: Fig[]; balok: Fig[] } {
  const types = structTypes(site);
  const st = structureOf(site);
  const L = rebarLengths(site);
  const k = 1000 / scale;
  const out = { pondasi: [] as Fig[], kolom: [] as Fig[], balok: [] as Fig[] };
  const low = floorsOf(site)[0];
  const k1 = types.find((t) => t.kind === 'K1');
  const slf = types.filter((t) => t.kind === 'SLOOF');
  const cak = rebarSpec(site, 'CAKAR');

  // Telapak: denah & potongan.
  if (k1 && st.foot_size > 0) {
    const F = st.foot_size;
    const n = Math.floor((F - 2 * L.cover) / Math.max(0.03, cak.begel_s) + 1e-6) + 1;
    const at = (i: number) => L.cover + ((F - 2 * L.cover) * i) / Math.max(1, n - 1);
    out.pondasi.push({
      title: 'Denah Telapak F1', scale, w: F * k + 16, h: F * k + 10,
      draw: (x0, y) => {
        const x = x0 + 12;
        const S = F * k;
        const ops: SheetOp[] = [{ t: 'poly', pts: [[x, y], [x + S, y], [x + S, y + S], [x, y + S]], w: 0.4, c: INK, closed: true, fill: CONC }];
        for (let i = 0; i < n; i++) ops.push(line(x + at(i) * k, y + L.cover * k, x + at(i) * k, y + S - L.cover * k, 0.3, STEEL), line(x + L.cover * k, y + at(i) * k, x + S - L.cover * k, y + at(i) * k, 0.3, BLUE));
        const [cw, cl] = [k1.w * k, k1.h * k];
        ops.push({ t: 'poly', pts: [[x + S / 2 - cw / 2, y + S / 2 - cl / 2], [x + S / 2 + cw / 2, y + S / 2 - cl / 2], [x + S / 2 + cw / 2, y + S / 2 + cl / 2], [x + S / 2 - cw / 2, y + S / 2 + cl / 2]], w: 0.4, c: INK, closed: true, fill: [148, 163, 184] });
        ops.push(...dimChain([x, x + S], y + S + 6, 'H', k, y + S), ...dimChain([y, y + S], x - 6, 'V', k, x));
        return ops;
      },
    });
    const depth = Math.max(st.foot_depth, st.foot_t);
    const up = 0.35;
    const H = (depth + up + 0.1) * k;
    out.pondasi.push({
      title: 'Potongan Telapak F1', scale, w: F * k + 62, h: H + 8,
      draw: (x0, y) => {
        const x = x0 + 12;
        const gy = y + up * k;
        const by = gy + depth * k;
        const S = F * k;
        const ty = by - st.foot_t * k;
        const c = x + S / 2;
        const cw = (k1.w * k) / 2;
        const ops: SheetOp[] = [line(x - 8, gy, x + S + 8, gy, 0.35, [120, 88, 48])];
        for (let i = 0; i < 12; i++) ops.push(line(x - 8 + ((S + 16) * i) / 12, gy, x - 10 + ((S + 16) * i) / 12, gy + 2, 0.1, [120, 88, 48]));
        ops.push({ t: 'poly', pts: [[x - 2, by], [x + S + 2, by], [x + S + 2, by + 0.05 * k], [x - 2, by + 0.05 * k]], w: 0.13, c: GREY, closed: true, fill: [254, 249, 195] });
        ops.push({ t: 'hatch', loops: [[[x, ty], [x + S, ty], [x + S, by], [x, by]]], fill: CONC, gap: 2, c: SOFT, w: 0.35 }, { t: 'poly', pts: [[x, ty], [x + S, ty], [x + S, by], [x, by]], w: 0.4, c: INK, closed: true });
        ops.push({ t: 'poly', pts: [[c - cw, y], [c - cw, ty], [c + cw, ty], [c + cw, y]], w: 0.4, c: INK, fill: CONC });
        const m = L.cover * k;
        ops.push({ t: 'poly', pts: [[x + m, ty + m], [x + m, by - m], [x + S - m, by - m], [x + S - m, ty + m]], w: 0.4, c: STEEL });
        if (cak.n > 1) ops.push({ t: 'poly', pts: [[x + m, by - m], [x + m, ty + m], [x + S - m, ty + m], [x + S - m, by - m]], w: 0.3, c: STEEL });
        for (let i = 0; i < n; i++) ops.push(circleOp(x + at(i) * k, by - m - 0.7, 0.45, 0, BLUE, BLUE));
        const an = Math.min(L.anchor * k, S / 2 - m - 1);
        for (const s of [-1, 1]) ops.push({ t: 'poly', pts: [[c + s * (cw - m), y], [c + s * (cw - m), by - m - 1.4], [c + s * (cw - m + an * 0.6), by - m - 1.4]], w: 0.4, c: STEEL });
        for (let q = ty - 2; q > y + 1; q -= Math.max(1.2, k1.begel_s * k)) ops.push(line(c - cw + m, q, c + cw - m, q, 0.25, BLUE));
        ops.push(...dimChain([gy, ty, by], x - 7, 'V', k, x), ...dimChain([x, x + S], by + 0.05 * k + 5, 'H', k));
        const nt = ([[ty - 6, `Kolom ${k1.code}, ${k1.spec.n} ${barName(k1.spec.d, k1.spec.ulir)}`], [ty + (st.foot_t * k) / 2, `Besi telapak ${matLine('CAKAR', site)}`], [by + 1, 'Lantai kerja / urugan pasir'], [gy - 0.01, 'Muka tanah']] as [number, string][]).sort((a, b) => a[0] - b[0]);
        nt.forEach(([q, s]) => ops.push(line(q < gy ? x + S + 1 : x + S * (q < ty ? 0.62 : 1), q, x + S + 5, q, 0.1), ...wrap(s, 42, 1.6).map((v, i) => text(x + S + 6, q + 0.6 + i * 2.5, 1.6, v))));
        return ops;
      },
    });
  }
  // Batu kali & sloof, satu gambar tiap ukuran sloof.
  const bases = floorBases(site);
  for (const s of slf) {
    const e0 = Math.max(0, bases.get(low) ?? 0);
    const H = (s.h + STONE.h + 0.15) * k;
    const W = STONE.bot * k;
    out.pondasi.push({
      title: `Potongan Pondasi Batu Kali & Sloof ${s.code}`, scale, w: W + 66, h: H + 22,
      draw: (x0, y0) => {
        const x = x0 + 14;
        const y = y0 + 12;
        const c = x + W / 2;
        const [sw, sh, tw, h] = [s.w * k, s.h * k, STONE.top * k, STONE.h * k];
        const ty = y + sh;
        const wt = Math.min(sw, 0.12 * k);
        const ops: SheetOp[] = [{ t: 'hatch', loops: [[[c - wt / 2, y - 11], [c + wt / 2, y - 11], [c + wt / 2, y], [c - wt / 2, y]]], fill: [253, 230, 200], gap: 1.8, c: INK, w: 0.2 }];
        ops.push({ t: 'poly', pts: [[c - tw / 2, ty], [c + tw / 2, ty], [c + W / 2, ty + h], [c - W / 2, ty + h]], w: 0.4, c: INK, closed: true, fill: [214, 211, 209] });
        // Batu: bulatan tak beraturan, pola tetap supaya PDF selalu sama.
        for (let r = 0; r < 6; r++) for (let i = 0; i < 5; i++) { const f = (r + 0.5) / 6; const ww = tw + (W - tw) * f; const px = c - ww / 2 + (ww * (i + 0.5 + (r % 2 ? 0.18 : -0.12))) / 5; ops.push(circleOp(px, ty + h * f, Math.min(ww / 12, h / 14), 0.13, GREY, [231, 229, 228])); }
        ops.push({ t: 'poly', pts: [[x - 2, ty + h], [x + W + 2, ty + h], [x + W + 2, ty + h + 0.1 * k], [x - 2, ty + h + 0.1 * k]], w: 0.13, c: GREY, closed: true, fill: [254, 249, 195] });
        ops.push(...section(site, s, k, c - sw / 2, y));
        ops.push(...dimChain([y, ty, ty + h], x - 7, 'V', k), ...dimChain([c - W / 2, c + W / 2], ty + h + 0.1 * k + 5, 'H', k), ...dimChain([c - tw / 2, c + tw / 2], ty + h + 0.1 * k + 9.5, 'H', k));
        ([[y - 6, 'Dinding bata'], [y + sh / 2, `Sloof ${s.code} ${num2(s.w * 100, 1)} x ${num2(s.h * 100, 1)} cm, ${specText({ ...s.spec, begel_d: s.begel_d, begel_s: s.begel_s })}`], [ty + h * 0.5, 'Batu kali, adukan 1 : 5'], [ty + h + 0.05 * k, 'Urugan pasir ± 10 cm']] as [number, string][]).forEach(([q, t]) => ops.push(line(c + (q < ty ? sw / 2 : W * 0.42), q, x + W + 5, q, 0.1), ...wrap(t, 44, 1.6).map((v, i) => text(x + W + 6, q + 0.6 + i * 2.5, 1.6, v))));
        if (e0 > 0.01) ops.push(text(x + W + 6, y - 1.5, 1.5, `${floorName(site, low)} +${f2(e0)}`, { c: BLUE }));
        return ops;
      },
    });
  }
  // Penahan tanah di ruangan yang lantainya turun.
  const cs = calcView(site);
  const rows: Row[] = [...cs.rooms, ...(cs.calc_area_rooms || [])].filter((r) => floorKey(r) === low && hasPeil(r)).flatMap((r) => retainRows(r, st).map((x): Row => [r.name, peilSideName(site, r, x.side), RETAIN_LABEL[x.kind], cm(x.w), cm(x.h), f2(x.len)]));
  if (rows.length) out.pondasi.push(...tableFigs([{ s: 'RUANGAN', w: 24 }, { s: 'SISI', w: 14 }, { s: 'PENAHAN', w: 28 }, { s: 'LEBAR (cm)', w: 11, a: 'C' }, { s: 'TINGGI (cm)', w: 12, a: 'C' }, { s: 'PANJANG (m)', w: 11, a: 'C' }], rows, { w: 130, maxH: 170, th: 1.8, title: 'Penahan tanah di lantai yang turun' }));

  // Kolom: penampang, tampak berbegel, dan cara kerjanya.
  const bk = k;
  for (const t of types.filter((q) => isColKind(q.kind))) {
    const Hm = t.els[0].s.len;
    // Tampak kolom punya skala sendiri supaya muat (A3 1:25, A4 1:40); penampangnya memakai skala gambar.
    const vk = small ? 25 : 40;
    const [W, H] = [t.w * bk, t.h * bk];
    const vh = Math.min(Hm, 4.5) * vk;
    const hoops = Math.floor(Hm / t.begel_s + 1e-6) + 1;
    const lap = 40 * t.spec.d;
    const lines = [`Ukuran ${num2(t.w * 100, 1)} x ${num2(t.h * 100, 1)} cm`, `Utama ${t.spec.n} ${barName(t.spec.d, t.spec.ulir)}`, `Begel Ø${t.begel_d} - ${num2(t.begel_s * 100, 1)} cm`, `Selimut ${num2(coverAt(site, t.kind, t.w, t.h)[0] * 100, 1)} cm`, `Sambungan lewatan ${num2(lap / 10, 0)} cm`, `Tinggi ${num2(Hm)} m, ± ${hoops} begel`, `${t.n} titik`];
    const main = t.kind === 'K1';
    const tw = Math.max(74, W + 40);
    const bh = main ? Math.max(blockH(82, COL_STEPS) + blockH(82, COL_RISK) + 10, 0) : 0;
    const left = Math.max(H + 12 + lines.length * 3.2, main ? bh : 0);
    out.kolom.push({
      title: `Detail Kolom ${t.code}`, scale, w: 24 + t.w * vk + 14 + tw + (main ? 86 : 0), h: Math.max(vh + 6, left),
      draw: (x, y) => {
        const ops: SheetOp[] = [];
        const cx = x + 12;
        const cw = t.w * vk;
        ops.push({ t: 'poly', pts: [[cx, y], [cx + cw, y], [cx + cw, y + vh], [cx, y + vh]], w: 0.35, c: INK, closed: true, fill: CONC });
        const cv = coverAt(site, t.kind, t.w, t.h)[0] * vk;
        for (const q of [cx + cv + 0.4, cx + cw / 2, cx + cw - cv - 0.4]) ops.push(line(q, y - 3, q, y + vh, 0.3, STEEL));
        for (let q = y + vh - 1; q > y; q -= Math.max(0.8, t.begel_s * vk)) ops.push(line(cx + cv, q, cx + cw - cv, q, 0.22, BLUE));
        ops.push(...dimChain([y, y + vh], x + 5, 'V', vk, cx), text(cx + cw / 2, y + vh + 4.5, 1.5, `Tampak 1 : ${1000 / vk}`, { align: 'C', c: GREY }));
        const sx = cx + cw + 22;
        ops.push(...section(site, t, bk, sx, y), ...dimChain([sx, sx + W], y + H + 5, 'H', bk, y + H), ...dimChain([y, y + H], sx - 5, 'V', bk, sx));
        lines.forEach((s, i) => ops.push(text(sx - 4, y + H + 12 + i * 3.2, i ? 1.7 : 1.9, s, { bold: !i })));
        if (main) {
          const bx = sx + tw - 8;
          const a = textBlock(bx, y, 82, 'Urutan kerja', COL_STEPS);
          const b = textBlock(bx, y + a.h + 3, 82, 'Titik rawan', COL_RISK);
          ops.push(...a.ops, ...b.ops, text(bx, y + a.h + b.h + 6, 1.5, 'Acuan: SNI 2847:2019 pasal 18.7 dan 25.7.', { c: GREY }));
        }
        return ops;
      },
    });
  }
  // Balok, ring, sloof: satu penampang tiap kode.
  for (const t of types.filter((q) => !isColKind(q.kind))) {
    const [W, H] = [t.w * k, t.h * k];
    const bars = barLayout(t.kind, t.spec, t.w, t.h, coverAt(site, t.kind, t.w, t.h));
    const [a, b] = [bars.filter((q) => q[1] > t.h * 0.15).length, bars.filter((q) => q[1] < -t.h * 0.15).length];
    const L2 = [`${REBAR_LABEL[t.kind]} ${num2(t.w * 100, 1)} x ${num2(t.h * 100, 1)}`, a && b ? `Atas ${a} ${barName(t.spec.d, t.spec.ulir)}, bawah ${b} ${barName(t.spec.d, t.spec.ulir)}${bars.length > a + b ? `, tengah ${bars.length - a - b}` : ''}` : `Utama ${bars.length} ${barName(t.spec.d, t.spec.ulir)}`, `Begel Ø${t.begel_d} - ${num2(t.begel_s * 100, 1)} cm`, `${t.n} ruas, ${f2(t.len)} m`];
    out.balok.push({
      title: t.code, scale, w: Math.max(52, W + 16), h: H + 9 + L2.length * 3.1,
      draw: (x, y) => [...section(site, t, k, x + 12, y), ...dimChain([x + 12, x + 12 + W], y + H + 5, 'H', k, y + H), ...dimChain([y, y + H], x + 6, 'V', k, x + 12), ...L2.map((s, i) => text(x, y + H + 11 + i * 3.1, 1.6, s, { bold: !i, max: 52 }))],
    });
  }
  return out;
}

/** Gambar standar pembesian: kait begel, lewatan, dan selimut beton. */
export function rebarFigs(site: RabSiteModel): Fig[] {
  const types = structTypes(site);
  if (!types.length) return [];
  const L = { ...rebarLengths(site), begel_hook: kindLengths(site, types[0].kind).begel_hook };
  const ds = uniq(types.map((t) => t.spec.d)).sort((a, b) => a - b);
  const hook: Fig = {
    title: 'Kait Begel 135°', scale: null, w: 88, h: 58,
    draw: (x, y) => {
      const [a, b] = [x + 8, y + 6];
      return [
        { t: 'poly', pts: [[a + 7, b], [a + 40, b], [a + 40, b + 44], [a, b + 44], [a, b + 7]], w: 1, c: BLUE },
        { t: 'poly', pts: [[a, b + 7], [a + 0.8, b + 3], [a + 4, b + 1.6], [a + 16, b + 13.6]], w: 1, c: BLUE },
        { t: 'poly', pts: [[a + 7, b], [a + 3, b + 0.8], [a + 1.6, b + 4], [a + 13.6, b + 16]], w: 1, c: BLUE },
        ...([[4.4, 4.4], [36.4, 4.4], [36.4, 40.4], [3.6, 40.4]] as [number, number][]).map(([p, q]) => circleOp(a + p, b + q, 2.4, 0, STEEL, STEEL)),
        ...arrow(a + 30, b + 22, a + 15.6, b + 14.6, 0.15, INK, 1.8), text(a + 44, b + 21, 1.7, 'Ekor kait mengait ke dalam inti,'), text(a + 44, b + 24, 1.7, 'paling pendek 6 x diameter', { bold: true }), text(a + 44, b + 27, 1.7, 'dan tidak kurang dari 7,5 cm.', { bold: true }),
        text(a + 44, b + 33, 1.6, `Panjang kait di RAB: ${num2(L.begel_hook * 100, 1)} cm tiap ujung.`, { c: L.begel_hook < 0.075 ? BAD_C : GREY }),
        text(a + 44, b + 38, 1.6, 'Letak kait berselang-seling', { c: GREY }), text(a + 44, b + 40.7, 1.6, 'pada begel yang berurutan.', { c: GREY }),
      ];
    },
  };
  const lap: Fig = {
    title: 'Sambungan Lewatan', scale: null, w: 100, h: 58,
    draw: (x, y) => [
      line(x + 2, y + 8, x + 66, y + 8, 1.2, STEEL), line(x + 30, y + 10.4, x + 96, y + 10.4, 1.2, STEEL),
      ...[34, 40, 46, 52, 58, 62].map((q) => line(x + q, y + 6, x + q, y + 12.4, 0.35, BLUE)),
      line(x + 30, y + 18, x + 66, y + 18, 0.15, BLUE), line(x + 30, y + 16, x + 30, y + 20, 0.15, BLUE), line(x + 66, y + 16, x + 66, y + 20, 0.15, BLUE),
      text(x + 48, y + 17, 1.9, '40 x diameter', { align: 'C', bold: true, c: BLUE }),
      ...ds.map((d, i) => text(x + 2 + (i % 3) * 32, y + 28 + Math.floor(i / 3) * 4, 1.9, `Ø${d}: ${num2(d * 4, 0)} cm`)),
      ...['Sambungan kolom di tengah tinggi, tidak di kaki atau kepala.', 'Balok: besi atas disambung di tengah bentang, besi bawah dekat tumpuan.', 'Paling banyak separuh batang disambung di satu penampang.'].map((s, i) => text(x + 2, y + 41 + i * 3.4, 1.6, `- ${s}`, { c: GREY })),
    ],
  };
  const rows: Row[] = [['Telapak & pondasi (kena tanah)', '7,5 cm', `${num2(L.cover * 100, 1)} cm`], ...(['K1', 'KP', 'SLOOF', 'INDUK', 'RING'] as RabRebarKind[]).filter((q) => types.some((t) => t.kind === q)).map((q): Row => { const t = types.find((v) => v.kind === q)!; return [REBAR_LABEL[q], q === 'KP' ? '2 cm' : '4 cm', `${num2(coverAt(site, q, t.w, t.h)[0] * 100, 1)} cm`]; }), ['Pelat dak', '2 cm', `${num2((rebarSpec(site, 'DAK').cover ?? L.cover) * 100, 1)} cm`]];
  const [cov] = tableFigs([{ s: 'BAGIAN', w: 46 }, { s: 'ACUAN SNI 20.6.1', w: 27, a: 'C' }, { s: 'DI RAB INI', w: 27, a: 'C' }], rows, { w: 100, maxH: 1e4, th: 1.8, title: 'Selimut beton', foot: ['Selimut diukur dari muka beton ke sisi luar begel. Ubah di Edit Struktur, Besi Tulangan.'] });
  const st = structureOf(site);
  const zone: Fig = {
    title: 'Jarak Begel Balok & Kolom', scale: null, w: 150, h: 52,
    draw: (x, y) => {
      const ops: SheetOp[] = [{ t: 'poly', pts: [[x + 8, y + 8], [x + 142, y + 8], [x + 142, y + 22], [x + 8, y + 22]], w: 0.4, c: INK, closed: true, fill: CONC }, { t: 'poly', pts: [[x, y], [x + 8, y], [x + 8, y + 32], [x, y + 32]], w: 0.4, c: INK, closed: true, fill: [203, 213, 225] }, { t: 'poly', pts: [[x + 142, y], [x + 150, y], [x + 150, y + 32], [x + 142, y + 32]], w: 0.4, c: INK, closed: true, fill: [203, 213, 225] }];
      for (const q of [10, 20]) ops.push(line(x + 2, y + q, x + 148, y + q, 0.5, STEEL));
      for (let q = 10; q <= 140; q += q < 42 || q >= 108 ? 3 : 6) ops.push(line(x + q, y + 9.4, x + q, y + 20.6, 0.3, BLUE));
      ops.push(line(x + 8, y + 27, x + 42, y + 27, 0.15, BLUE), line(x + 108, y + 27, x + 142, y + 27, 0.15, BLUE));
      ops.push(text(x + 25, y + 31, 1.7, 'Tumpuan: rapat', { align: 'C', c: BLUE }), text(x + 125, y + 31, 1.7, 'Tumpuan: rapat', { align: 'C', c: BLUE }), text(x + 75, y + 31, 1.7, 'Lapangan', { align: 'C', c: BLUE }));
      ops.push(text(x, y + 39, 1.6, `- Daerah rapat balok: 2 x tinggi balok dari muka kolom (balok ${cm(st.beam_h)} cm = ${cm(st.beam_h * 2)} cm), jarak begel paling jauh seperempat tinggi efektif.`, { c: GREY }), text(x, y + 42.6, 1.6, '- Daerah rapat kolom: seperenam tinggi bersih atau 45 cm, diambil yang terbesar, di kaki dan kepala.', { c: GREY }), text(x, y + 46.2, 1.6, '- RAB menghitung begel berjarak sama sepanjang elemen. Tambahan begel di tumpuan ditetapkan ahli struktur.', { c: GREY }));
      return ops;
    },
  };
  return [hook, lap, cov, zone];
}

// ---------------------------------------------------------------- rangka atap

export function trussFigs(site: RabSiteModel, scale: number): Fig[] {
  const pos = layoutSite(site);
  const frames = rooftopRooms(site).flatMap((r) => { const f = roofFrameOf(site, r, pos); return f ? [f] : []; });
  if (!frames.length) return [];
  const W: Record<string, [number, Rgb]> = { RENG: [0.08, [148, 163, 184]], KAKI: [0.4, INK], TARIK: [0.4, INK], JURAI: [0.5, STEEL], PENGAKU: [0.25, BLUE], BATANG: [0.12, GREY] };
  const figs = frames.map((f, i) => {
    const box = grow(boxOf(f.members.flatMap((m): Pt[] => [[m.a[0], m.a[1]], [m.b[0], m.b[1]]])), 0.15);
    return worldFig(`Rencana Rangka Atap${frames.length > 1 ? ` ${i + 1}` : ''}`, box, scale, (T) => {
      const ops: SheetOp[] = [];
      for (const role of ['RENG', 'BATANG', 'PENGAKU', 'TARIK', 'KAKI', 'JURAI']) for (const m of f.members) if (m.role === role) ops.push(line(T.X(m.a[0]), T.Y(m.a[1]), T.X(m.b[0]), T.Y(m.b[1]), W[role][0], W[role][1]));
      ops.push(...dimChain([T.X(box.x0 + 0.15), T.X(box.x1 - 0.15)], T.Y(box.y1) + 6, 'H', T.k), ...dimChain([T.Y(box.y0 + 0.15), T.Y(box.y1 - 0.15)], T.X(box.x0) - 6, 'V', T.k));
      return ops;
    }, { l: 11, b: 9 });
  });
  const has = (r: string) => frames.some((f) => f.members.some((m) => m.role === r));
  const keys: Key[] = [];
  if (has('KAKI')) keys.push({ sym: keyLine(INK, 0.4), s: 'Kuda-kuda (kaki & batang tarik)', sub: 'Kanal C75 baja ringan' });
  if (has('JURAI')) keys.push({ sym: keyLine(STEEL, 0.5), s: 'Balok jurai' });
  if (has('PENGAKU')) keys.push({ sym: keyLine(BLUE, 0.25), s: 'Pengaku' });
  if (has('RENG')) keys.push({ sym: keyLine([148, 163, 184], 0.15), s: 'Reng' });
  const needs = roofNeeds(site);
  const [tb] = tableFigs([{ s: 'BAHAN', w: 66 }, { s: 'JUMLAH', w: 18, a: 'C' }, { s: 'SATUAN', w: 16, a: 'C' }], needs.map((n) => [n.name, num2(n.qty), n.unit]), { w: 92, maxH: 1e4, th: 1.7, title: 'Bahan rangka atap' });
  const leg = legendFig(keys, { w: 92, notes: [...frames.map((f) => `${f.room.name}: ${f.trusses} kuda-kuda, jarak ${num2(f.gap)} m.`), ...(frames.some((f) => f.approx) ? ['Garis atap manual: rangka diperkirakan dari pelana seukuran.'] : []), 'Rangka dipesan ke pabrikan atau aplikator, yang menghitung profil dan sambungannya.'] });
  const side: Fig = needs.length ? { ...leg, h: leg.h + 6 + tb.h, draw: (x, y) => [...leg.draw(x, y), ...tb.draw(x, y + leg.h + 6)] } : leg;
  const last = figs.pop()!;
  return [...figs, beside(last, side)];
}
