/** Lembar MEP: panel & grup, rencana lampu/saklar & stopkontak/AC, rencana & isometri pipa, hitungan listrik dan air. */
import type { RabElecDevice, RabSiteModel, RabWorkSheet } from '@/types/rab';
import { cablePrims, type CableKind } from '@/lib/rab/rabCable';
import { allElec, elecSymbol, gangOf, type PlacedElec } from '@/lib/rab/rabElec';
import { AC_SIZES, acRows, CABLE_AMP, LAMP_USE, luxRows, panelLoads, powerSum, rodOhm, SOCKET_USE, SOCKET_VA, SPARE } from '@/lib/rab/rabElecCalc';
import { floorBases, roomElev } from '@/lib/rab/rabElevation';
import { floorName, isRooftopFloor } from '@/lib/rab/rabFloors';
import { furniturePrims, FURNITURE_LABEL } from '@/lib/rab/rabFurniture';
import type { Pt } from '@/lib/rab/rabGeom';
import { allLamps, LAMP_META, lampSymbol } from '@/lib/rab/rabLamp';
import { floorsOf, type Prim } from '@/lib/rab/rabPlan';
import { netColor, netPrims, pipeNetOf, type NetKind, type NetSeg } from '@/lib/rab/rabPipeNet';
import { INCH_LABEL, PIPE_LABEL, PIPE_COLOR, plumbingPrims, POINT_LABEL, zAt as pipeZ } from '@/lib/rab/rabPlumbing';
import type { Rgb, SheetOp } from '@/lib/rab/rabSheetPdf';
import { waterChecks } from '@/lib/rab/rabWaterCalc';
import { labelAt, nestedIn, spotsOn } from './workSheetArs';
import { BAD_C, baseOps, basePlan, beside, BLUE, boxOf, circleOp, GREY, grow, hexRgb, INK, keyLine, label, legendFig, line, num2, OK_C, primBox, primOps, tableFigs, text, worldFig, type Box, type Fig, type Key, type PlanT, type Row } from './workSheetKit';

const BASE: Rgb = [176, 186, 200];
const AMBER: Rgb = [180, 83, 9];
const RED: Rgb = [185, 28, 28];
const okCell = (ok: boolean | null, bad = 'KURANG') => (ok == null ? '-' : { s: ok ? 'CUKUP' : bad, c: ok ? OK_C : BAD_C, bold: true });
const pct = (v: number) => `${num2(v * 100, 1)}%`;
/** Simbol denah (meter) sebagai isi kunci keterangan, digambar 1 : 50. */
const symKey = (prims: Prim[]): Key['sym'] => (x, y) => { const b = primBox(prims); return primOps(prims.filter((p) => p.k !== 'T'), (q) => x + 6 + (q - (b.x0 + b.x1) / 2) * 20, (q) => y + (q - (b.y0 + b.y1) / 2) * 20, 20, () => AMBER); };
const atZero = (p: PlacedElec): PlacedElec => ({ ...p, x: 0, y: 0, u: [1, 0], n: [0, -1] });

/** Nama ruangan sedikit di bawah tengahnya, supaya tidak tertutup lampu & jalurnya. Ruangan di luar batas gambar dilewati. */
const roomNames = (site: RabSiteModel, f: number, T: PlanT, box: Box): SheetOp[] => {
  const spots = spotsOn(site, f);
  return spots.flatMap((s) => { const b = boxOf(s.poly); const [x, y] = labelAt(s.poly, nestedIn(s, spots)); const w = (b.x1 - b.x0) * T.k; return w < 9 || x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1 ? [] : label(T.X(x), T.Y(y) + Math.min(5, (b.y1 - b.y0) * T.k * 0.25), [{ s: s.r.name, h: 1.6, c: GREY }], w * 0.85); });
};

// ---------------------------------------------------------------- denah listrik terpisah

/** Kode tombol: nomor saklar per lantai + huruf tombol. Lampu memakai kode tombol yang menyalakannya. */
function switchCodes(site: RabSiteModel, f: number): { sw: Map<string, string>; lamp: Map<string, string> } {
  const sw = new Map<string, string>();
  const lamp = new Map<string, string>();
  allElec(site, f).filter((p) => p.d.kind === 'SAKLAR').forEach((p, i) => {
    const n = gangOf(p.d);
    sw.set(p.d.id, String(i + 1));
    (p.d.btn || []).slice(0, n).forEach((keys, b) => keys.forEach((k) => { const c = `${i + 1}${n > 1 ? 'abcd'[b] : ''}`; lamp.set(k, lamp.has(k) && lamp.get(k) !== c ? `${lamp.get(k)}/${c}` : c); }));
  });
  return { sw, lamp };
}

export function lampFigs(site: RabSiteModel, scale: number): Fig[] {
  return floorsOf(site).flatMap((f) => {
    const lamps = allLamps(site, f);
    const sws = allElec(site, f).filter((p) => p.d.kind === 'SAKLAR');
    if (!lamps.length && !sws.length) return [];
    const base = basePlan(site, f);
    const kinds: CableKind[] = ['TOMBOL', 'TUKAR'];
    const wire = cablePrims(site, f, (c) => kinds.includes(c.kind));
    const code = switchCodes(site, f);
    const box = grow(primBox([...base.prims, ...lamps.flatMap(lampSymbol)]), 0.2);
    const codeOf = (k: string) => code.lamp.get(k) ?? code.lamp.get(k.split('#')[0]);
    const fig = worldFig(`Rencana Lampu & Saklar ${floorName(site, f)}`, box, scale, (T) => [
      ...baseOps(T, base.prims, BASE), ...roomNames(site, f, T, box),
      ...primOps(wire, T.X, T.Y, T.k, (p) => (p.k === 'L' && p.c ? hexRgb(p.c) : GREY)),
      ...primOps(lamps.flatMap(lampSymbol), T.X, T.Y, T.k, () => INK), ...primOps(sws.flatMap(elecSymbol), T.X, T.Y, T.k, () => AMBER),
      ...lamps.map((l) => text(T.X(l.x) + (Math.min(l.d, 0.4) / 2) * T.k + 0.9, T.Y(l.y) - 1.3, 1.6, codeOf(l.key) ?? '?', { bold: true, c: codeOf(l.key) ? BLUE : RED })),
      ...sws.map((p) => text(T.X(p.x + p.n[0] * 0.28), T.Y(p.y + p.n[1] * 0.28) + 0.6, 1.6, `S${code.sw.get(p.d.id)}`, { align: 'C', bold: true, c: AMBER })),
    ]);
    const types = new Map<string, { l: (typeof lamps)[number]; n: number; w: number }>();
    for (const l of lamps) { const k = `${l.type}|${l.watt}`; const e = types.get(k) || { l, n: 0, w: l.watt }; e.n++; types.set(k, e); }
    const keys: Key[] = [...types.values()].map((e) => ({ sym: symKey(lampSymbol({ type: e.l.type, x: 0, y: 0, d: Math.min(0.36, e.l.d), ang: 0 })), s: `${LAMP_META[e.l.type].label} ${num2(e.w, 1)} W`, sub: `${e.n} titik` }));
    const gangs = new Map<number, PlacedElec[]>();
    for (const p of sws) gangs.set(gangOf(p.d), [...(gangs.get(gangOf(p.d)) || []), p]);
    for (const [n, l] of [...gangs].sort((a, b) => a[0] - b[0])) keys.push({ sym: symKey(elecSymbol(atZero(l[0]))), s: `Saklar ${n} tombol`, sub: `${l.length} titik, tinggi ${[...new Set(l.map((p) => num2(p.d.z)))].join(' / ')} m` });
    if (sws.some((p) => p.two)) keys.push({ sym: symKey(elecSymbol(atZero(sws.find((p) => p.two)!))), s: 'Saklar tukar (dua arah)' });
    if (wire.length) keys.push({ sym: keyLine([224, 122, 31], 0.4), s: 'Kabel saklar ke lampu' });
    const loose = lamps.filter((l) => !codeOf(l.key)).length;
    return [beside(fig, legendFig(keys, { w: 72, notes: ['Angka di lampu = saklar dan tombol yang menyalakannya, misalnya 2b = saklar S2 tombol b.', ...(loose ? [`${loose} lampu bertanda ? belum punya saklar di lantai ini.`] : [])] }))];
  });
}

export function socketFigs(site: RabSiteModel, ws: RabWorkSheet, scale: number): Fig[] {
  const ac = new Map(acRows(site, ws).map((r) => [r.room.id, r]));
  return floorsOf(site).flatMap((f) => {
    const dev = allElec(site, f).filter((p) => p.d.kind !== 'SAKLAR');
    if (!dev.length) return [];
    const base = basePlan(site, f);
    const kinds: CableKind[] = ['STOPKONTAK', 'AC', 'SUMBER', 'LANTAI'];
    const wire = cablePrims(site, f, (c) => kinds.includes(c.kind));
    const box = grow(primBox([...base.prims, ...dev.flatMap(elecSymbol)]), 0.2);
    const no = new Map<string, string>();
    let [a, b] = [0, 0];
    for (const p of dev) if (p.d.kind === 'STOPKONTAK') no.set(p.d.id, p.d.use === 'AC' ? `AC${++b}` : `K${++a}`);
    const fig = worldFig(`Rencana Stop Kontak & AC ${floorName(site, f)}`, box, scale, (T) => [
      ...baseOps(T, base.prims, BASE), ...roomNames(site, f, T, box),
      ...primOps(wire, T.X, T.Y, T.k, (p) => (p.k === 'L' && p.c ? hexRgb(p.c) : GREY)),
      ...primOps(dev.flatMap(elecSymbol).filter((p) => p.k !== 'T' || p.text !== 'AC'), T.X, T.Y, T.k, () => INK),
      ...dev.filter((p) => no.has(p.d.id)).map((p) => text(T.X(p.x + p.n[0] * 0.27), T.Y(p.y + p.n[1] * 0.27) + 0.6, 1.6, no.get(p.d.id)!, { align: 'C', bold: true, c: p.d.use === 'AC' ? BLUE : AMBER })),
    ]);
    const keys: Key[] = [];
    const put = (pick: (d: RabElecDevice) => boolean, s: string) => { const l = dev.filter((p) => pick(p.d)); if (l.length) keys.push({ sym: symKey(elecSymbol(atZero(l[0]))), s, sub: `${l.length} titik, tinggi ${[...new Set(l.map((p) => num2(p.d.z)))].join(' / ')} m` }); };
    put((d) => d.kind === 'STOPKONTAK' && d.use !== 'AC', 'Stopkontak listrik (K)');
    put((d) => d.kind === 'STOPKONTAK' && d.use === 'AC', 'Stopkontak AC (AC)');
    put((d) => d.kind === 'PANEL', 'Rumah MCB');
    put((d) => d.kind === 'METER', 'Meteran listrik');
    if (wire.length) keys.push({ sym: keyLine([51, 65, 85], 0.4), s: 'Jalur kabel, warna mengikuti MCB asalnya' });
    const notes = dev.filter((p) => p.d.use === 'AC' && p.d.kind === 'STOPKONTAK').map((p) => { const r = ac.get(p.room.id); return `${no.get(p.d.id)}: ${p.room.name}${r ? `, ${r.pick.n > 1 ? `${r.pick.n} unit ` : ''}${r.pick.size.pk} PK${r.own ? '' : ' (saran)'}` : ''}.`; });
    return [beside(fig, legendFig(keys, { w: 72, notes: ['Tinggi diukur dari lantai ruangan ke tengah alat.', ...notes] }))];
  });
}

// ---------------------------------------------------------------- panel

/** Diagram satu garis: sumber di kiri, satu cabang tiap MCB. */
function lineDiagram(p: ReturnType<typeof panelLoads>[number], w: number): Fig {
  const src = p.rows.find((r) => r.m.role === 'SUMBER');
  const out = p.rows.filter((r) => r.m.role !== 'SUMBER');
  const step = 9;
  const H = Math.max(24, out.length * step + 10);
  return {
    title: '', scale: null, w, h: H + 7,
    draw: (x, y0) => {
      const y = y0 + 7;
      const mid = y + H / 2;
      const bus = x + 62;
      const mcb = (cx: number, cy: number, s: string): SheetOp[] => [{ t: 'poly', pts: [[cx - 4, cy - 2.4], [cx + 4, cy - 2.4], [cx + 4, cy + 2.4], [cx - 4, cy + 2.4]], w: 0.3, c: INK, closed: true, fill: [255, 255, 255] }, text(cx, cy + 0.65, 1.8, s, { align: 'C', bold: true })];
      const ops: SheetOp[] = [text(x, y0 + 3.2, 2.3, 'Diagram satu garis', { bold: true }), circleOp(x + 6, mid, 4, 0.3, INK, [255, 255, 255]), text(x + 6, mid + 0.7, 1.8, 'kWh', { align: 'C', bold: true }), line(x + 10, mid, bus, mid, 0.4)];
      if (src) ops.push(text(x + 12, mid - 1.4, 1.6, src.cable, { c: GREY }), ...mcb(bus - 10, mid, `C${src.amp}`));
      ops.push(line(bus, y + 3, bus, y + H - 3, 0.9), text(bus - 1.5, y + H, 1.5, 'Rumah MCB', { align: 'R', c: GREY }));
      out.forEach((r, i) => {
        const cy = y + 8 + (out.length > 1 ? ((H - 16) * i) / (out.length - 1) : (H - 16) / 2);
        ops.push(line(bus, cy, bus + 60, cy, 0.3), ...mcb(bus + 9, cy, `C${r.amp}`), text(bus + 15, cy - 1.2, 1.5, r.cable, { c: GREY }), text(bus + 62, cy + 0.7, 1.9, `${r.title}${r.m.role === 'LANTAI' ? '' : `: ${r.what}`}`, { max: Math.max(30, w - 128) }));
      });
      return ops;
    },
  };
}

export function panelFigs(site: RabSiteModel, ws: RabWorkSheet, U: { w: number; h: number }, th: number): Fig[] {
  return panelLoads(site, ws).flatMap((p) => {
    if (!p.rows.length) return [];
    const rows: Row[] = p.rows.map((r, i) => [String(i + 1), { s: r.title, bold: true }, `C${r.amp}`, r.cable, r.what, num2(r.va, 0), num2(r.a, 1), num2(r.len, 1), pct(r.drop), r.bad.length ? { s: 'PERIKSA', c: BAD_C, bold: true } : { s: 'CUKUP', c: OK_C, bold: true }]);
    const foot = [...p.rows.flatMap((r) => r.bad.map((b) => `${r.title}: ${b}.`)), ...(p.spare.length ? [`Cadangan tanpa beban: ${p.spare.join(', ')}.`] : [])];
    return [...tableFigs([{ s: 'NO', w: 4, a: 'C' }, { s: 'GRUP', w: 14 }, { s: 'MCB', w: 6, a: 'C' }, { s: 'KABEL', w: 13, a: 'C' }, { s: 'MELAYANI', w: 24 }, { s: 'BEBAN (VA)', w: 8, a: 'C' }, { s: 'ARUS (A)', w: 7, a: 'C' }, { s: 'KABEL TERJAUH (m)', w: 9, a: 'C' }, { s: 'TEGANGAN TURUN', w: 8, a: 'C' }, { s: 'HASIL', w: 7, a: 'C' }], rows, { w: U.w, maxH: U.h, th, title: p.name, foot }), lineDiagram(p, Math.min(U.w, 230))];
  });
}

export function powerFigs(site: RabSiteModel, ws: RabWorkSheet, U: { w: number; h: number }, th: number): Fig[] {
  const s = powerSum(site, ws);
  const ac = acRows(site, ws);
  const lux = luxRows(site);
  const hasElec = s.use > 0;
  if (!hasElec) return [];
  const loads = panelLoads(site, ws);
  const half = (U.w - 10) / 2;
  const out: Fig[] = [];
  const [a] = tableFigs([{ s: 'BEBAN', w: 40 }, { s: 'TERPASANG (VA)', w: 22, a: 'C' }, { s: 'DIPAKAI', w: 16, a: 'C' }, { s: 'DIHITUNG (VA)', w: 22, a: 'C' }], [
    ['Lampu', num2(s.lampVa, 0), pct(LAMP_USE), num2(s.lampVa * LAMP_USE, 0)], [`Stopkontak (${SOCKET_VA} VA per titik)`, num2(s.socketVa, 0), pct(SOCKET_USE), num2(s.socketVa * SOCKET_USE, 0)], ['AC', num2(s.acVa, 0), '100%', num2(s.acVa, 0)],
    [{ s: 'Jumlah', bold: true }, '', '', { s: num2(s.use, 0), bold: true }], [`Ditambah cadangan ${pct(SPARE - 1)}`, '', '', { s: num2(s.need, 0), bold: true }], [{ s: 'Daya PLN yang disarankan', bold: true }, '', '', { s: s.pln ? `${num2(s.pln, 0)} VA` : 'di atas 23.000 VA', bold: true, c: BLUE }],
  ], { w: half, maxH: 1e4, th, title: 'Daya listrik rumah' });
  const amps = loads.flatMap((p) => p.rows).filter((r) => r.bad.length);
  const open = [
    ...(loads.length ? [] : ['Rumah MCB belum digambar, jadi arus tiap grup belum bisa diperiksa.']), ...(s.loose.lamps ? [`${s.loose.lamps} lampu belum tersambung ke saklar.`] : []), ...(s.loose.sockets ? [`${s.loose.sockets} stopkontak ada di lantai yang belum punya Rumah MCB.`] : []),
    ...amps.map((r) => `${r.title}: ${r.bad.join(', ')}.`), ...(ac.some((r) => !r.sockets) ? [`Belum ada stopkontak AC di ${ac.filter((r) => !r.sockets).map((r) => r.room.name).join(', ')}. Daya AC-nya belum masuk hitungan.`] : []),
    'Pasang pengaman arus bocor (RCCB) 30 mA, terutama untuk kamar mandi, dapur, dan stopkontak luar.', `Arde: satu batang 3 m di tanah 100 ohm-meter kira-kira ${num2(rodOhm(), 0)} ohm. Sasaran 5 ohm, jadi ukur di lapangan lalu tambah batang bila perlu.`,
    ...((s.pln ?? 1e9) > 5500 ? ['Pertimbangkan sambungan tiga fasa untuk daya ini.'] : []),
  ];
  const side = legendFig([], { w: half, notes: [...open, `Kuat kabel terpasang: 1,5 mm² ${num2(CABLE_AMP[1.5], 1)} A, 2,5 mm² ${num2(CABLE_AMP[2.5], 1)} A, 6 mm² ${num2(CABLE_AMP[6], 1)} A.`, 'Tegangan turun dihitung seolah seluruh beban grup ada di ujung kabel terjauh. Batasnya 1,5% sampai panel, 3% lampu, 4% stopkontak.', 'Hitungan ini harus diperiksa dan disahkan ahli listrik.'] });
  const notes: Fig = { ...side, draw: (x, y) => side.draw(x, y - 7).map((o) => (o.t === 'text' && o.s === 'Catatan' ? { ...o, s: 'Yang masih harus diputuskan', h: th * 1.25 } : o.t === 'text' ? { ...o, c: INK } : o)) };
  out.push({ title: '', scale: null, w: U.w, h: Math.max(a.h, side.h), draw: (x, y) => [...a.draw(x, y), ...notes.draw(x + half + 10, y)] });
  if (ac.length) out.push(...tableFigs([{ s: 'RUANG', w: 20 }, { s: 'LANTAI', w: 9, a: 'C' }, { s: 'LUAS (m²)', w: 8, a: 'C' }, { s: 'ORANG', w: 7, a: 'C' }, { s: 'TAMBAHAN KARENA', w: 24 }, { s: 'BEBAN (BTU/jam)', w: 10, a: 'C' }, { s: 'AC', w: 9, a: 'C' }, { s: 'WATT', w: 6, a: 'C' }, { s: 'STOPKONTAK', w: 7, a: 'C' }],
    ac.map((r): Row => [r.room.name, floorName(site, r.floor), num2(r.area, 1), String(r.people), r.why.join(', ') || '-', num2(r.btu, 0), { s: `${r.pick.n > 1 ? `${r.pick.n} x ` : ''}${r.pick.size.pk} PK${r.own ? ' *' : ''}`, bold: true, c: r.own && r.pick.size.btu < r.btu ? BAD_C : INK }, num2(r.pick.size.watt * r.pick.n, 0), r.sockets ? 'Ada' : { s: 'Belum', c: BAD_C }]),
    { w: U.w, maxH: U.h, th, title: 'Saran AC tiap ruang', foot: [`Luas x 500, ditambah 10% masing-masing untuk dinding barat, lantai teratas, dan plafon di atas 3 m, 600 tiap orang di atas dua, dan 4.000 bila ada dapur. Ukuran: ${AC_SIZES.map((q) => `${q.pk} PK ${num2(q.btu, 0)}`).join(', ')}.${ac.some((r) => r.own) ? ' * dipilih sendiri; merah = lebih kecil dari bebannya.' : ''}`] }));
  if (lux.length) out.push(...tableFigs([{ s: 'RUANG', w: 24 }, { s: 'LANTAI', w: 12, a: 'C' }, { s: 'LUAS (m²)', w: 9, a: 'C' }, { s: 'LAMPU', w: 7, a: 'C' }, { s: 'LUMEN', w: 9, a: 'C' }, { s: 'W/m²', w: 8, a: 'C' }, { s: 'TERANG (lux)', w: 11, a: 'C' }, { s: 'ANJURAN (lux)', w: 11, a: 'C' }, { s: 'HASIL', w: 9, a: 'C' }],
    lux.map((r): Row => [r.room.name, floorName(site, r.floor), num2(r.area, 1), String(r.n), num2(r.lumen, 0), num2(r.wm2, 1), num2(r.lux, 0), String(r.need), okCell(r.lux >= r.need * 0.95)]),
    { w: U.w, maxH: U.h, th, title: 'Terang lampu', foot: ['Lux = jumlah lumen x bagian cahaya yang sampai ke bidang kerja, dibagi luas. Makin luas ruangnya, makin besar bagiannya. Anjuran: batas bawah SNI 6197:2011 untuk rumah tinggal. Cahaya lampu topian tidak dihitung.'] }));
  return out;
}

// ---------------------------------------------------------------- pipa

const NET_TITLE = { BERSIH: 'Rencana Air Bersih', BUANG: 'Rencana Air Kotor & Hujan' };
const pipeKeys = (site: RabSiteModel, kinds: NetKind[], f?: number, more: NetSeg[] = []): Key[] => {
  const seen = new Map<string, { k: NetKind; inch: string; m: number }>();
  for (const s of [...pipeNetOf(site).segs, ...more]) if (kinds.includes(s.kind) && (f == null || s.floor === f)) { const q = `${s.kind}|${s.inch}`; const e = seen.get(q) || { k: s.kind, inch: s.inch, m: 0 }; e.m += Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1], s.a[2] - s.b[2]); seen.set(q, e); }
  return [...seen.values()].sort((a, b) => a.k.localeCompare(b.k) || Number(a.inch) - Number(b.inch)).map((e) => ({ sym: keyLine(hexRgb(netColor(e.k, e.inch)), Number(e.inch) >= 3 ? 0.7 : 0.45), s: `${PIPE_LABEL[e.k]} ${INCH_LABEL[e.inch] ?? e.inch}`, sub: `${num2(e.m, 1)} m` }));
};
const manual = (site: RabSiteModel, kinds: NetKind[], f?: number) => (site.plumbing?.pipes || []).filter((p) => kinds.includes(p.kind) && (f == null || p.floor === f));

export function pipeFigs(site: RabSiteModel, scale: number, what: 'BERSIH' | 'BUANG'): Fig[] {
  const kinds: NetKind[] = what === 'BERSIH' ? ['BERSIH'] : ['KOTOR', 'HUJAN'];
  const net = pipeNetOf(site);
  const pumps = new Set(['SUMUR_BOR', 'POMPA_TARIK', 'POMPA_DORONG', 'GROUND_TANK', 'METERAN_AIR']);
  return floorsOf(site).flatMap((f) => {
    const own = manual(site, kinds, f);
    if (!net.segs.some((s) => s.floor === f && kinds.includes(s.kind)) && !own.length) return [];
    const base = basePlan(site, f);
    // Titik yang tidak ada hubungannya dengan air di lembar ini tidak digambar.
    const pts = (site.plumbing?.points || []).filter((q) => q.floor === f && pumps.has(q.kind) === (what === 'BERSIH'));
    const slim: RabSiteModel = { ...site, plumbing: { pipes: own, points: pts } };
    const over = [...plumbingPrims(slim, f), ...kinds.flatMap((k) => netPrims(site, f, k))];
    const furn = furniturePrims(site, f).filter((p) => (p as { fx?: 1 }).fx);
    const box = grow(primBox([...base.prims, ...over]), 0.2);
    const colour = (p: Prim): Rgb => (p.k === 'L' && p.c ? hexRgb(p.c) : p.layer === 'PIPA' ? hexRgb(PIPE_COLOR[kinds[0]]) : INK);
    const fig = worldFig(`${NET_TITLE[what]} ${floorName(site, f)}`, box, scale, (T) => [...baseOps(T, base.prims, BASE), ...roomNames(site, f, T, box), ...primOps(furn, T.X, T.Y, T.k, () => GREY), ...primOps(over, T.X, T.Y, T.k, colour)]);
    const cnt = new Map<string, number>();
    for (const q of pts) cnt.set(POINT_LABEL[q.kind], (cnt.get(POINT_LABEL[q.kind]) || 0) + 1);
    for (const q of site.furniture || []) if ((q.floor ?? 1) === f && furniturePrims({ ...site, furniture: [q] }, f).some((p) => (p as { fx?: 1 }).fx)) { const n = FURNITURE_LABEL[q.kind]; cnt.set(n, (cnt.get(n) || 0) + 1); }
    const notes = [...[...cnt].map(([k, n]) => `${k}: ${n}.`), ...(what === 'BUANG' ? ['Panah = arah aliran, angka % = kemiringan pipa.'] : ['Tanda merah = ball valve.']), 'Lingkaran = pipa tegak ke lantai lain.'];
    return [beside(fig, legendFig(pipeKeys(site, kinds, f), { w: 72, notes }))];
  });
}

/** Pipa yang digambar sendiri di denah, sebagai ruas 3D seperti pipa otomatis. */
const manualSegs = (site: RabSiteModel, kinds: NetKind[], base: Map<number, number>): NetSeg[] => manual(site, kinds).flatMap((p) => {
  const f = p.floor ?? 1;
  const pts = (p.pts || []).map((q, i): [number, number, number] => [q[0], q[1], (base.get(f) ?? 0) + pipeZ(p, i) / 100]);
  if (p.vert && pts[0]) pts.splice(1, pts.length, [pts[0][0], pts[0][1], pts[0][2] + (Number(p.vert.h) || 1) * (p.vert.dir === 'TURUN' ? -1 : 1)]);
  return pts.slice(1).map((b, i): NetSeg => ({ kind: p.kind as NetKind, inch: String(p.inch ?? ''), floor: f, a: pts[i], b } as NetSeg));
});

/** Isometri: sumbu X & Y denah miring 30°, sumbu Z tegak. */
export function isoFigs(site: RabSiteModel, scale: number, set: { title: string; kinds: NetKind[] }[]): Fig[] {
  const net = pipeNetOf(site);
  const [c, s] = [Math.cos(Math.PI / 6), 0.5];
  const P = (x: number, y: number, z: number): Pt => [(x - y) * c, (x + y) * s - z];
  const base = floorBases(site);
  return set.flatMap(({ title, kinds }) => {
    const segs = [...net.segs.filter((q) => kinds.includes(q.kind)), ...manualSegs(site, kinds, base)];
    if (!segs.length) return [];
    const fl = [...new Set(segs.map((q) => q.floor))].filter((f) => !isRooftopFloor(site, f) || segs.some((q) => q.floor === f)).sort((a, b) => a - b);
    const rooms = fl.flatMap((f) => spotsOn(site, f).map((r) => r.poly.map(([x, y]) => P(x, y, roomElev(site, r.r, base)))));
    const pts = segs.flatMap((q): Pt[] => [P(...q.a), P(...q.b)]);
    const box = grow(boxOf([...pts, ...rooms.flat()]), 0.3);
    // Ujung jalur diberi nama alat atau titiknya.
    const ends = new Map<string, { at: Pt; s: string }>();
    const near = (a: Pt) => [...ends.values()].some((e) => Math.hypot(e.at[0] - a[0], e.at[1] - a[1]) < 0.02);
    for (const p of net.paths) if (kinds.includes(p.kind)) for (const [at, name] of [[p.pts[0], p.from], [p.pts[p.pts.length - 1], p.to]] as const) if (at) { const q = P(...at); const nm = name.replace(/ Ruangan .*$/, ''); if (!near(q)) ends.set(`${nm}|${q[0].toFixed(2)}|${q[1].toFixed(2)}`, { at: q, s: nm }); }
    const fig = worldFig(title, box, scale, (T) => {
      const ops: SheetOp[] = rooms.map((r): SheetOp => ({ t: 'poly', pts: r.map(([x, y]): [number, number] => [T.X(x), T.Y(y)]), w: 0.1, c: [203, 213, 225], closed: true }));
      // Nama lantai menempel di sudut paling kiri lantainya.
      for (const f of fl) { const q = spotsOn(site, f).flatMap((r) => r.poly.map(([x, y]) => P(x, y, roomElev(site, r.r, base)))).sort((a, b) => a[0] - b[0])[0]; if (q) ops.push(text(T.X(q[0]) - 1, T.Y(q[1]) + 0.6, 1.7, floorName(site, f), { align: 'R', c: GREY })); }
      for (const q of segs) { const [a, b] = [P(...q.a), P(...q.b)]; ops.push(line(T.X(a[0]), T.Y(a[1]), T.X(b[0]), T.Y(b[1]), Number(q.inch) >= 3 ? 0.65 : Number(q.inch) >= 1 ? 0.45 : 0.3, hexRgb(netColor(q.kind, q.inch)))); }
      const used: { x: number; y: number; w: number }[] = [];
      const free = (x: number, y: number, w: number) => { if (used.some((u) => Math.abs(u.y - y) < 2 && x < u.x + u.w && u.x < x + w)) return false; used.push({ x, y, w }); return true; };
      for (const e of ends.values()) { const [x, y] = [T.X(e.at[0]), T.Y(e.at[1])]; ops.push(circleOp(x, y, 0.6, 0.2, INK, [255, 255, 255])); const w = e.s.length * 0.95; for (const [dx, dy] of [[1, -0.7], [1, 1.8], [-w - 1, -0.7], [-w - 1, 1.8], [1, -2.9], [-w - 1, -2.9], [1, 4], [-w - 1, 4]]) if (free(x + dx, y + dy, w)) { ops.push(text(x + dx, y + dy, 1.5, e.s)); break; } }
      for (const q of [...segs].sort((m, n) => Math.hypot(n.a[0] - n.b[0], n.a[1] - n.b[1], n.a[2] - n.b[2]) - Math.hypot(m.a[0] - m.b[0], m.a[1] - m.b[1], m.a[2] - m.b[2]))) {
        const [a, b] = [P(...q.a), P(...q.b)];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) * T.k < 8) continue;
        const [x, y] = [T.X((a[0] + b[0]) / 2) + 0.7, T.Y((a[1] + b[1]) / 2) - 0.7];
        if (free(x, y, 3)) ops.push(text(x, y, 1.5, INCH_LABEL[q.inch] ?? q.inch, { bold: true, c: hexRgb(netColor(q.kind, q.inch)) }));
      }
      return ops;
    }, { l: 14 });
    return [beside(fig, legendFig(pipeKeys(site, kinds, undefined, manualSegs(site, kinds, base)), { w: 62, notes: ['Garis abu-abu = tepi lantai tiap ruangan, sesuai peilnya.', 'Skala berlaku di ketiga arah sumbunya.'] }))];
  });
}

export function waterFigs(site: RabSiteModel, ws: RabWorkSheet, U: { w: number; h: number }, th: number): Fig[] {
  const r = waterChecks(site, ws);
  if (!r.rows.length) return [];
  const rows: Row[] = r.rows.flatMap((g): Row[] => [{ head: g.group }, ...g.list.map((l): Row => [l.item, l.need, l.have, okCell(l.ok, 'PERIKSA')])]);
  const out = tableFigs([{ s: 'YANG DIPERIKSA', w: 32 }, { s: 'KEBUTUHAN / BATAS', w: 28 }, { s: 'YANG ADA', w: 28 }, { s: 'HASIL', w: 12, a: 'C' }], rows, { w: U.w, maxH: U.h, th, title: 'Hitungan air & pipa', foot: ['Aliran satu alat 0,2 liter/detik; alat yang menyala bersamaan diperkirakan akar jumlah alatnya. Gesekan pipa belum dihitung. Hitungan ini harus diperiksa ahli plambing.'] });
  const half = (U.w - 10) / 2;
  if (r.pipes.length) {
    const [t] = tableFigs([{ s: 'PIPA', w: 50 }, { s: 'UKURAN', w: 22, a: 'C' }, { s: 'PANJANG (m)', w: 28, a: 'C' }], r.pipes.map((p): Row => [p.name, p.size, num2(p.m, 1)]), { w: half, maxH: 1e4, th, title: 'Panjang pipa' });
    const side = legendFig([], { w: half, notes: r.open.length ? r.open : ['Tidak ada.'] });
    const notes: Fig = { ...side, draw: (x, y) => side.draw(x, y - 7).map((o) => (o.t === 'text' && o.s === 'Catatan' ? { ...o, s: 'Yang masih harus diputuskan', h: th * 1.25 } : o.t === 'text' ? { ...o, c: INK } : o)) };
    out.push({ title: '', scale: null, w: U.w, h: Math.max(t.h, side.h), draw: (x, y) => [...t.draw(x, y), ...notes.draw(x + half + 10, y)] });
  }
  return out;
}
