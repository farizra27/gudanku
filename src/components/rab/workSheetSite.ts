/** Bagian Analisa Tapak: jam sinar matahari tiap jendela, bayangan di halaman, luas KDB/KLB/KDH, dan air hujan. */
import type { RabSiteModel, RabWorkSheet } from '@/types/rab';
import { floorName } from '@/lib/rab/rabFloors';
import { bboxOf, type Pt } from '@/lib/rab/rabGeom';
import { floorsOf } from '@/lib/rab/rabPlan';
import type { Rgb, SheetOp } from '@/lib/rab/rabSheetPdf';
import { avg, CATCH, landUse, MONTH, rainOf, shadeShare, shadowPolys, siteOpt, sunAt, windName, windowSun, type Cell } from '@/lib/rab/rabSiteSun';
import { peopleOf } from '@/lib/rab/rabWaterCalc';
import { spotsOn } from './workSheetArs';
import type { SheetSize } from './workSheetBuy';
import { arrow, BAD_C, baseOps, basePlan, beside, boxOf, circleOp, clipTo, f2, GREY, grow, INK, keyBox, legendFig, line, num2, OK_C, polyOp, tableFigs, text, worldFig, type Fig, type Key, type Row } from './workSheetKit';

const HOT: [number, Rgb, string][] = [[1, [147, 197, 253], 'Kurang dari 1 jam'], [3, [253, 230, 138], '1 sampai 3 jam'], [5, [251, 146, 60], '3 sampai 5 jam'], [99, [220, 38, 38], '5 jam atau lebih']];
const hot = (h: number) => HOT.find((q) => h < q[0])![1];
const time = (h: number) => `${String(h).padStart(2, '0')}.00`;
const latText = (v: number) => (Math.abs(v) < 0.05 ? 'khatulistiwa' : `${num2(Math.abs(v))}° ${v < 0 ? 'selatan' : 'utara'}`);
/** Panah utara; `n` = arah utara di denah (° searah jarum jam dari atas). */
const north = (x: number, y: number, n: number): SheetOp[] => { const [s, c] = [Math.sin((n * Math.PI) / 180), Math.cos((n * Math.PI) / 180)]; return [circleOp(x, y, 4.4, 0.2, INK), ...arrow(x - s * 3.6, y + c * 3.6, x + s * 3.6, y - c * 3.6, 0.35, INK, 2.4), text(x + s * 6.4, y - c * 6.4 + 0.9, 2.4, 'U', { align: 'C', bold: true })]; };

export function sunFigs(site: RabSiteModel, ws: RabWorkSheet, scale: number, U: SheetSize, th: number, small: boolean): Fig[] {
  const wins = windowSun(site, ws);
  if (!wins.length) return [];
  const n = site.north ?? 0;
  const keys: Key[] = HOT.map(([, c, s]) => ({ sym: keyBox(c), s }));
  const leg = legendFig(keys, { title: 'Rata-rata jam sinar sehari', w: 66, notes: ['Nomor di denah sama dengan nomor di tabel.'] });
  const plans = floorsOf(site).flatMap((f) => {
    const list = wins.filter((w) => w.floor === f);
    if (!list.length) return [];
    const base = basePlan(site, f);
    return [worldFig(`Jendela kena matahari, ${floorName(site, f)}`, grow(base.box, 0.9), scale, (T) => [
      ...baseOps(T, base.prims, [160, 170, 185]),
      ...list.flatMap((w): SheetOp[] => {
        const t = ((w.face + n) * Math.PI) / 180;
        const [dx, dy] = [Math.sin(t), -Math.cos(t)];
        const half = (w.o.b - w.o.a) / 2;
        const c = hot(avg(w.hours));
        const [x, y] = [T.X(w.at[0]), T.Y(w.at[1])];
        const [bx, by] = [x + dx * 5, y + dy * 5];
        return [line(x - dy * half * T.k, y + dx * half * T.k, x + dy * half * T.k, y - dx * half * T.k, 1.3, c), circleOp(bx, by, 2.2, 0.2, INK, c), text(bx, by + 0.75, 2, String(w.no), { align: 'C', bold: true })];
      }),
      ...north(T.X(base.box.x1) + 1, T.Y(base.box.y0) - 1, n),
    ], { r: 10, t: 12 })];
  });
  const pick = small ? [2, 5, 8, 11] : MONTH.map((_, i) => i);
  const cols = [{ s: 'NO', w: 5, a: 'C' as const }, { s: 'JENDELA', w: small ? 14 : 9 }, { s: 'RUANG', w: small ? 22 : 15 }, { s: 'MENGHADAP', w: small ? 15 : 10 }, ...pick.map((i) => ({ s: MONTH[i].toUpperCase(), w: small ? 7 : 4, a: 'C' as const })), { s: 'RATA-RATA', w: 9, a: 'C' as const }, { s: 'SORE', w: 7, a: 'C' as const }];
  const rows = wins.map((w): Row => [{ s: String(w.no), bold: true }, w.o.type.code, w.room.name, windName(w.face), ...pick.map((i) => num2(w.hours[i], 1)), { s: num2(avg(w.hours), 1), bold: true }, num2(avg(w.late), 1)]);
  const top = [...wins].sort((a, b) => avg(b.late) - avg(a.late))[0];
  const table = tableFigs(cols, rows, { w: U.w, maxH: U.h, th, title: 'Jam sinar matahari langsung tiap jendela (jam sehari, tanggal 21 tiap bulan)', foot: [
    `Dihitung tiap setengah jam di 9 titik kaca, dengan langit cerah, di lintang ${latText(siteOpt(ws).lat)}. Sore = sesudah pukul 12.00 waktu matahari.${avg(top.late) >= 1 ? ` Paling lama kena matahari sore: no. ${top.no} (${top.room.name}), rata-rata ${num2(avg(top.late), 1)} jam.` : ''}`,
    'Dinding, lantai atas, atap, topian, dan dinding tanah ikut menghalangi. Bangunan tetangga dan pohon tidak dihitung.'] });
  return [...plans.slice(0, -1), ...plans.slice(-1).map((p) => beside(p, leg)), ...table];
}

const HOURS = [9, 12, 15];
const DATES: [string, number][] = [['21 Maret', 80], ['21 Juni', 172], ['21 Desember', 355]];
export function shadeFigs(site: RabSiteModel, ws: RabWorkSheet, U: SheetSize): Fig[] {
  const low = floorsOf(site)[0];
  if (low == null) return [];
  const plots = (site.plots || []).filter((p) => p.pts.length >= 3);
  const ground = spotsOn(site, low);
  const pts: Pt[] = [...plots.flatMap((p) => p.pts), ...ground.flatMap((s) => s.poly)];
  if (!pts.length) return [];
  const u = landUse(site);
  const n = site.north ?? 0;
  const box = grow(boxOf(pts), u ? 0.4 : 2);
  const [gx, gy, cap] = [5, 4, 9.5];
  const cw = (U.w - gx * 2) / 3;
  const ch = (U.h - 34) / 3 - cap - gy;
  const k = Math.min(cw / (box.x1 - box.x0), ch / (box.y1 - box.y0));
  const [pw, ph] = [(box.x1 - box.x0) * k, (box.y1 - box.y0) * k];
  const cells = DATES.flatMap(([d, day]) => HOURS.map((h) => { const s = sunAt(h, day, siteOpt(ws).lat, n); return { d, h, s, polys: s.elev > 1 ? shadowPolys(site, s.dir) : [], share: u ? shadeShare(site, s.dir) : null }; }));
  const homes = site.rooms.length ? floorsOf(site).flatMap((f) => spotsOn(site, f).filter((s) => !s.r.area && f === low).map((s) => s.poly)) : [];
  const fig: Fig = {
    title: 'Bayangan rumah di halaman', scale: null, w: pw * 3 + gx * 2, h: (ph + cap + gy) * 3,
    draw: (x0, y0) => cells.flatMap((c, i): SheetOp[] => {
      const x = x0 + (i % 3) * (pw + gx);
      const y = y0 + Math.floor(i / 3) * (ph + cap + gy) + cap;
      const T = { X: (v: number) => x + (v - box.x0) * k, Y: (v: number) => y + (v - box.y0) * k, k };
      const sh: Rgb = [148, 163, 184];
      return [
        text(x, y - 5, 2.3, `${c.d.replace('ember', '').replace('Maret', 'Mar').replace('Juni', 'Jun')}, ${time(c.h)}`, { bold: true }),
        text(x, y - 1.8, 1.9, c.share == null ? `Matahari ${Math.round(c.s.elev)}°` : `${Math.round(c.share * 100)}% halaman teduh`, { c: GREY }),
        clipTo(T, box),
        ...plots.map((p) => polyOp(T, p.pts, 0.1, [134, 239, 172], [236, 253, 243])),
        ...c.polys.map((p) => polyOp(T, p, 0.05, sh, sh)),
        ...plots.map((p) => polyOp(T, p.pts, 0.3, [21, 128, 61])),
        ...homes.map((p) => polyOp(T, p, 0.12, [100, 116, 139], [255, 255, 255])),
        { t: 'clip', box: null },
        { t: 'poly', pts: [[x, y], [x + pw, y], [x + pw, y + ph], [x, y + ph]], w: 0.15, c: [203, 213, 225], closed: true },
      ];
    }),
  };
  const keys: Key[] = [{ sym: keyBox([148, 163, 184]), s: 'Bayangan di tanah' }, { sym: keyBox([255, 255, 255]), s: 'Rumah lantai terbawah' }, ...(plots.length ? [{ sym: keyBox([236, 253, 243], [21, 128, 61]), s: 'Halaman kena matahari' }] : [])];
  const leg = legendFig(keys, { w: 62, notes: ['Panjang bayangan = tinggi benda ÷ tan(tinggi matahari).', `Lokasi di lintang ${latText(siteOpt(ws).lat)}, jam menurut waktu matahari.`, ...(u ? ['Halaman = tanah di luar rumah lantai terbawah.'] : []), 'Bangunan tetangga dan pohon tidak dihitung.'] });
  const side: Fig = { ...leg, h: leg.h + 16, draw: (x, y) => [...north(x + 8, y + 7, n), ...leg.draw(x, y + 16)] };
  const full = fig.w + 8 + side.w <= U.w ? beside(fig, side) : fig;
  return [full];
}

const USE: Record<Cell['k'], { c: Rgb; s: string }> = { RUMAH: { c: [203, 213, 225], s: 'Rumah' }, TEDUH: { c: [253, 230, 138], s: 'Beratap tanpa dinding' }, KERAS: { c: [214, 211, 209], s: 'Perkerasan terbuka' }, TAMAN: { c: [134, 239, 172], s: 'Taman' }, TERBUKA: { c: [220, 252, 231], s: 'Tanah terbuka' } };
export function landFigs(site: RabSiteModel, ws: RabWorkSheet, scale: number, U: SheetSize, th: number): Fig[] {
  const u = landUse(site);
  if (!u) return [];
  const low = floorsOf(site)[0];
  const base = basePlan(site, low);
  const plots = (site.plots || []).filter((p) => p.pts.length >= 3).map((p) => p.pts);
  const pb = bboxOf(plots.flat());
  const box = grow({ x0: Math.min(pb.x0, base.box.x0), y0: Math.min(pb.y0, base.box.y0), x1: Math.max(pb.x1, base.box.x1), y1: Math.max(pb.y1, base.box.y1) }, 0.2);
  // Kotak hitung satu baris digabung supaya file tetap kecil.
  const runs: { x: number; y: number; w: number; k: Cell['k'] }[] = [];
  for (const c of u.cells) { const p = runs[runs.length - 1]; if (p && p.k === c.k && Math.abs(p.y - c.y) < 1e-6 && Math.abs(p.x + p.w - (c.x - u.step / 2)) < 1e-6) p.w += u.step; else runs.push({ x: c.x - u.step / 2, y: c.y, w: u.step, k: c.k }); }
  const area = { RUMAH: u.house, TEDUH: u.shade, KERAS: u.hard, TAMAN: u.garden, TERBUKA: u.open };
  const keys: Key[] = (Object.keys(USE) as Cell['k'][]).filter((k) => area[k] > 0.05).map((k) => ({ sym: keyBox(USE[k].c), s: USE[k].s, sub: `${f2(area[k])} m²` }));
  const plan = worldFig('Pemakaian tanah', box, scale, (T) => [
    ...runs.map((r): SheetOp => { const [x, y, w, h] = [T.X(r.x), T.Y(r.y - u.step / 2), r.w * T.k, u.step * T.k]; return { t: 'poly', pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], w: 0.08, c: USE[r.k].c, closed: true, fill: USE[r.k].c }; }),
    ...baseOps(T, base.prims, [120, 132, 150]), ...plots.map((p) => polyOp(T, p, 0.4, [21, 128, 61])),
    ...north(T.X(box.x1) + 7, T.Y(box.y0) + 7, site.north ?? 0),
  ], { r: 14 });
  const rule = (lim: number | undefined, v: number, max: boolean, unit: string): [string, { s: string; c?: Rgb; bold?: boolean }] => (lim ? [`${max ? 'paling banyak' : 'paling sedikit'} ${num2(lim)}${unit}`, (max ? v <= lim + 1e-6 : v >= lim - 1e-6) ? { s: 'MEMENUHI', c: OK_C, bold: true } : { s: max ? 'MELEBIHI' : 'KURANG', c: BAD_C, bold: true }] : ['belum diisi', { s: '-' }]);
  const fl = tableFigs([{ s: 'LANTAI', w: 34 }, { s: 'BERDINDING (m²)', w: 22, a: 'C' }, { s: 'BERATAP TANPA DINDING (m²)', w: 22, a: 'C' }, { s: 'DIHITUNG (m²)', w: 22, a: 'C' }], [
    ...u.floors.map((q): Row => [q.name, f2(q.full), f2(q.half), f2(q.full + q.half / 2)]),
    [{ s: 'Jumlah', bold: true }, { s: f2(u.floors.reduce((s, q) => s + q.full, 0)), bold: true }, { s: f2(u.floors.reduce((s, q) => s + q.half, 0)), bold: true }, { s: f2(u.floors.reduce((s, q) => s + q.full + q.half / 2, 0)), bold: true }]], { w: Math.min(U.w, 170), maxH: U.h, th, title: 'Luas lantai', foot: ['Beratap tanpa dinding dihitung setengah. Balkon terbuka tidak dihitung.'] });
  const t = tableFigs([{ s: 'UKURAN', w: 30 }, { s: 'HITUNGAN', w: 30 }, { s: 'HASIL', w: 11, a: 'C' }, { s: 'BATAS', w: 17, a: 'C' }, { s: 'KETERANGAN', w: 12, a: 'C' }], [
    ['KDB, tapak bangunan', `(${f2(u.house)} + ½ × ${f2(u.shade)}) ÷ ${f2(u.land)} m²`, { s: `${num2(u.kdb, 1)}%`, bold: true }, ...rule(ws.kdb, u.kdb, true, '%')],
    ['KLB, luas semua lantai', `${f2(u.klb * u.land)} ÷ ${f2(u.land)} m²`, { s: f2(u.klb), bold: true }, ...rule(ws.klb, u.klb, true, '')],
    ['KDH, tanah yang menyerap air', `(${f2(u.garden)} taman + ${f2(u.open)} tanah terbuka) ÷ ${f2(u.land)} m²`, { s: `${num2(u.kdh, 1)}%`, bold: true }, ...rule(ws.kdh, u.kdh, false, '%')],
  ], { w: Math.min(U.w, 230), maxH: U.h, th, title: `Koefisien bangunan · luas tanah ${f2(u.land)} m²`, foot: ['Tanah terbuka = halaman yang belum diberi Area. Bila nanti diperkeras, KDH turun. Batas diisi dari aturan pemerintah daerah atau keterangan rencana kota.'] });
  return [beside(plan, legendFig(keys, { w: 60 })), ...fl, ...t];
}

export function rainFigs(site: RabSiteModel, ws: RabWorkSheet, U: SheetSize, th: number): Fig[] {
  const r = rainOf(site, ws);
  if (!r) return [];
  const o = siteOpt(ws);
  const w = Math.min(U.w, 230);
  const need = (peopleOf(site, ws) * 120 * 30) / 1000;
  const own = ws.rain != null && ws.rain_month != null;
  return [
    ...tableFigs([{ s: 'PERMUKAAN', w: 36 }, { s: 'LUAS (m²)', w: 16, a: 'C' }, { s: 'BAGIAN YANG MENGALIR', w: 24, a: 'C' }, { s: `AIR HUJAN ${num2(o.rain)} mm (m³)`, w: 24, a: 'C' }], [...r.rows.map((q): Row => [q.name, f2(q.m2), `${num2(q.c * 100)}%`, f2(q.m3)]), [{ s: 'Jumlah limpasan', bold: true }, '', '', { s: f2(r.run), bold: true }]], { w, maxH: U.h, th, title: 'Limpasan air hujan sekali hujan lebat', foot: ['Limpasan = luas × tinggi hujan × bagian yang mengalir.'] }),
    ...tableFigs([{ s: 'YANG DIHITUNG', w: 34 }, { s: 'HITUNGAN', w: 44 }, { s: 'HASIL', w: 22, a: 'C' }], [
      ['Air atap yang bisa ditampung sebulan', `luas atap & dak × ${num2(o.rain_month)} mm × ${num2(CATCH * 100)}%`, { s: `${f2(r.store)} m³`, bold: true }],
      ['Pemakaian air rumah sebulan', `${peopleOf(site, ws)} orang × 120 liter × 30 hari`, `${f2(need)} m³`],
      ['Bagian pemakaian yang bisa ditutup air hujan', 'air tertampung ÷ pemakaian', `${Math.min(100, Math.round((r.store / Math.max(0.01, need)) * 100))}%`],
      ['Daya tampung resapan atau kolam', 'sama dengan jumlah limpasan', { s: `${f2(r.run)} m³`, bold: true }],
      ['Setara sumur resapan', `limpasan ÷ ${f2(r.well)} m³ (diameter 1 m, air sedalam 2 m)`, `${r.wells} buah`],
    ], { w, maxH: U.h, th, title: 'Tampungan & sumur resapan', foot: [`${own ? 'Curah hujan memakai angka yang Anda isi.' : 'Curah hujan masih perkiraan. Ganti dengan data stasiun hujan terdekat di jendela Gambar Kerja.'} Sumur resapan dihitung tanpa daya serap tanah, jadi jumlah pastinya menunggu uji resap.`] }),
  ];
}
