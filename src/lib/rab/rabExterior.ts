/**
 * DWG Notulen 01 Tahap 4b: Area (Parkir, Taman, Garasi, ...), Balkon, Rooftop, Atap, Topian/Kanopi beton,
 * Pagar (dinding / roster / besi), Vegetasi serta objek Mobil / Motor.
 *
 * Fungsi murni: gambar (primitif denah + DXF), luas, dan baris Saran RAB. Selama field baru kosong tidak ada
 * keluaran tambahan, sehingga denah lama tetap identik.
 */
import type { GarageRoof, RabArea, RabAreaKind, RabFreeWall, RabObject, RabObjectKind, RabSiteModel } from '@/types/rab';
import { layoutSite, type Prim } from './rabPlan';
import { rosterFenceArea } from './rabRoster';
import { balkonArea, balkonPrims, isAttachedBalkon } from './rabBalkon';
import { areaStructTotals } from './rabAreaStruct';
import { calcView } from './rabAreaRoom';
import { grassAreas } from './rabGrass';
import { coatsOf, withCoats } from './rabPaintCoats';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

export const AREA_KIND_LABEL: Record<RabAreaKind, string> = {
  PARKIR: 'Parkir',
  TAMAN: 'Taman',
  GARASI: 'Garasi',
  LAINNYA: 'Area lain',
  BALKON: 'Balkon',
  ROOFTOP: 'Rooftop',
  ATAP: 'Atap',
  TOPIAN: 'Topian / Kanopi Beton',
};

/** Area di tanah (masuk Luas Tanah). Balkon, Rooftop, Atap, Topian adalah bagian bangunan. */
export const EXTERIOR_LAYERS: Prim['layer'][] = ['AREA', 'VEGETASI', 'KENDARAAN', 'PAGAR', 'JALAN'];

export const GROUND_AREA_KINDS: RabAreaKind[] = ['PARKIR', 'TAMAN', 'GARASI', 'LAINNYA'];

export const GARAGE_ROOF_LABEL: Record<GarageRoof, string> = {
  TERBUKA: 'Terbuka tanpa atap',
  TERBUKA_ATAP: 'Terbuka dengan atap',
  ATAP_BETON: 'Atap beton',
  ATAP_KACA: 'Atap kaca',
  KACA_SUNLIGHT: 'Kaca sunlight',
};

export const OBJECT_LABEL: Record<RabObjectKind, string> = {
  POHON_KECIL: 'Pohon kecil',
  POHON_SEDANG: 'Pohon sedang',
  POHON_BESAR: 'Pohon besar',
  TUMBUHAN_KECIL: 'Tumbuhan kecil',
  MOBIL: 'Mobil',
  MOTOR: 'Motor',
};

export const VEGETATION_KINDS: RabObjectKind[] = ['POHON_KECIL', 'POHON_SEDANG', 'POHON_BESAR', 'TUMBUHAN_KECIL'];
export const VEHICLE_KINDS: RabObjectKind[] = ['MOBIL', 'MOTOR'];

export const WALL_KIND_LABEL: Record<NonNullable<RabFreeWall['kind']>, string> = {
  PAGAR_DINDING: 'Pagar dinding',
  PAGAR_ROSTER: 'Pagar roster',
  PAGAR_BESI: 'Pagar besi',
};

const TREE_RADIUS: Partial<Record<RabObjectKind, number>> = { POHON_KECIL: 0.4, POHON_SEDANG: 0.8, POHON_BESAR: 1.4, TUMBUHAN_KECIL: 0.2 };

/** Kotak sentuh objek (lebar × tinggi, m) untuk drag di kanvas. */
export function objectBox(o: RabObject): { w: number; h: number } {
  if (o.kind === 'MOBIL') return { w: 4.5, h: 1.8 };
  if (o.kind === 'MOTOR') return { w: 1.8, h: 0.7 };
  const r = TREE_RADIUS[o.kind] ?? 0.4;
  return { w: Math.max(0.6, r * 2), h: Math.max(0.6, r * 2) };
}

export function areaSize(a: RabArea): number {
  if (a.pts && a.pts.length >= 3 && !a.attach) {
    let s2 = 0;
    for (let i = 0; i < a.pts.length; i++) {
      const p = a.pts[i];
      const q = a.pts[(i + 1) % a.pts.length];
      s2 += p.x * q.y - q.x * p.y;
    }
    return r2(Math.abs(s2) / 2);
  }
  return r2(n(a.w) * n(a.h));
}

/** Total luas Area di tanah (m²). */
export function groundAreaTotal(site: Pick<RabSiteModel, 'areas'> & Partial<RabSiteModel>): number {
  if (site.rooms) site = calcView(site as RabSiteModel);
  return r2((site.areas || []).filter((a) => GROUND_AREA_KINDS.includes(a.kind)).reduce((s, a) => s + areaSize(a), 0));
}

const rectLines = (layer: Prim['layer'], x: number, y: number, w: number, h: number): Prim[] => [
  { k: 'L', layer, x1: r3(x), y1: r3(y), x2: r3(x + w), y2: r3(y) },
  { k: 'L', layer, x1: r3(x + w), y1: r3(y), x2: r3(x + w), y2: r3(y + h) },
  { k: 'L', layer, x1: r3(x + w), y1: r3(y + h), x2: r3(x), y2: r3(y + h) },
  { k: 'L', layer, x1: r3(x), y1: r3(y + h), x2: r3(x), y2: r3(y) },
];

const circle = (layer: Prim['layer'], cx: number, cy: number, r: number): Prim => ({ k: 'A', layer, cx: r3(cx), cy: r3(cy), r: r3(r), a0: 0, a1: 359.9 });

function areaPrims(a: RabArea): Prim[] {
  const w = n(a.w);
  const h = n(a.h);
  if (!w || !h) return [];
  const free = !a.attach && a.pts && a.pts.length >= 3 ? a.pts : null;
  const out: Prim[] = free
    ? free.map((q, i) => {
        const e = free[(i + 1) % free.length];
        return { k: 'L', layer: 'AREA', x1: r3(a.x + q.x), y1: r3(a.y + q.y), x2: r3(a.x + e.x), y2: r3(a.y + e.y) } as Prim;
      })
    : rectLines('AREA', a.x, a.y, w, h);
  let sub = `${r2(w)} × ${r2(h)} m`;
  if (a.kind === 'GARASI') {
    const roof = a.roof ?? 'TERBUKA';
    sub += ` · ${GARAGE_ROOF_LABEL[roof]}`;
    if (roof === 'ATAP_BETON' || roof === 'ATAP_KACA') out.push({ k: 'L', layer: 'AREA', x1: r3(a.x), y1: r3(a.y), x2: r3(a.x + w), y2: r3(a.y + h) }, { k: 'L', layer: 'AREA', x1: r3(a.x + w), y1: r3(a.y), x2: r3(a.x), y2: r3(a.y + h) });
    if (roof === 'KACA_SUNLIGHT') {
      const gw = Math.min(n(a.glass_w) || w * 0.6, w);
      const gh = Math.min(n(a.glass_h) || h * 0.6, h);
      out.push(...rectLines('AREA', a.x + (w - gw) / 2, a.y + (h - gh) / 2, gw, gh));
      sub += ` (kaca ${r2(gw)} × ${r2(gh)} m)`;
    }
  }
  if (a.kind === 'TOPIAN') sub += ' · cantilever';
  out.push({ k: 'T', layer: 'TEKS', nm: 1, x: r3(a.x + w / 2), y: r3(a.y + h / 2 - 0.1), h: 0.2, text: a.name || AREA_KIND_LABEL[a.kind] });
  out.push({ k: 'T', layer: 'TEKS', nm: 1, x: r3(a.x + w / 2), y: r3(a.y + h / 2 + 0.2), h: 0.14, text: sub });
  return out;
}

function objectPrims(o: RabObject): Prim[] {
  const layer: Prim['layer'] = VEHICLE_KINDS.includes(o.kind) ? 'KENDARAAN' : 'VEGETASI';
  if (o.kind === 'MOBIL' || o.kind === 'MOTOR') {
    const w = o.kind === 'MOBIL' ? 4.5 : 1.8;
    const h = o.kind === 'MOBIL' ? 1.8 : 0.7;
    const x = o.x - w / 2;
    const y = o.y - h / 2;
    const out = rectLines(layer, x, y, w, h);
    // Kaca depan (garis) + label
    out.push({ k: 'L', layer, x1: r3(x + w * 0.7), y1: r3(y + 0.1), x2: r3(x + w * 0.7), y2: r3(y + h - 0.1) });
    out.push({ k: 'T', layer: 'TEKS', x: r3(o.x), y: r3(o.y), h: 0.14, text: OBJECT_LABEL[o.kind] });
    return out;
  }
  const r = TREE_RADIUS[o.kind] ?? 0.4;
  return [
    circle(layer, o.x, o.y, r),
    { k: 'L', layer, x1: r3(o.x - r * 0.5), y1: r3(o.y), x2: r3(o.x + r * 0.5), y2: r3(o.y) },
    { k: 'L', layer, x1: r3(o.x), y1: r3(o.y - r * 0.5), x2: r3(o.x), y2: r3(o.y + r * 0.5) },
  ];
}

function wallPrims(w: RabFreeWall): Prim[] {
  if (!w.kind || !Number.isFinite(Number(w.x)) || !Number.isFinite(Number(w.y))) return [];
  const len = n(w.length);
  if (!len) return [];
  const x = Number(w.x);
  const y = Number(w.y);
  const t = w.kind === 'PAGAR_BESI' ? 0.04 : 0.12;
  const horizontal = (w.dir ?? 'H') === 'H';
  const out: Prim[] = horizontal
    ? [
        { k: 'L', layer: 'PAGAR', x1: r3(x), y1: r3(y - t / 2), x2: r3(x + len), y2: r3(y - t / 2) },
        { k: 'L', layer: 'PAGAR', x1: r3(x), y1: r3(y + t / 2), x2: r3(x + len), y2: r3(y + t / 2) },
      ]
    : [
        { k: 'L', layer: 'PAGAR', x1: r3(x - t / 2), y1: r3(y), x2: r3(x - t / 2), y2: r3(y + len) },
        { k: 'L', layer: 'PAGAR', x1: r3(x + t / 2), y1: r3(y), x2: r3(x + t / 2), y2: r3(y + len) },
      ];
  // Roster: garis silang pendek berulang; besi: titik tiang tiap 2 m.
  const step = w.kind === 'PAGAR_ROSTER' ? 0.3 : w.kind === 'PAGAR_BESI' ? 2 : 0;
  if (step) {
    for (let d = 0; d <= len + 1e-6; d += step) {
      out.push(horizontal ? { k: 'L', layer: 'PAGAR', x1: r3(x + d), y1: r3(y - t / 2), x2: r3(x + d), y2: r3(y + t / 2) } : { k: 'L', layer: 'PAGAR', x1: r3(x - t / 2), y1: r3(y + d), x2: r3(x + t / 2), y2: r3(y + d) });
    }
  }
  out.push({ k: 'T', layer: 'TEKS', x: r3(horizontal ? x + len / 2 : x + 0.5), y: r3(horizontal ? y - 0.25 : y + len / 2), h: 0.12, text: w.name || WALL_KIND_LABEL[w.kind] });
  return out;
}

/** Primitif eksterior untuk satu lantai + titik pembatas untuk memperluas bounds denah. */
export function exteriorPrims(site: RabSiteModel, floor: number): { prims: Prim[]; pts: [number, number][]; /** Titik batas Area saja (untuk zoom 100%). */ areaPts: [number, number][] } {
  const prims: Prim[] = [];
  const pts: [number, number][] = [];
  const areaPts: [number, number][] = [];
  for (const a of site.areas || []) {
    if ((a.floor ?? 1) !== floor) continue;
    if (isAttachedBalkon(a)) {
      const b = balkonPrims(site, a);
      if (b) {
        prims.push(...b.prims);
        pts.push(...b.pts);
        areaPts.push(...b.pts);
      }
      continue;
    }
    const p = areaPrims(a);
    if (!p.length) continue;
    prims.push(...p);
    pts.push([a.x, a.y], [a.x + n(a.w), a.y + n(a.h)]);
    areaPts.push([a.x, a.y], [a.x + n(a.w), a.y + n(a.h)]);
  }
  for (const w of site.walls || []) {
    if ((w.floor ?? 1) !== floor) continue;
    const p = wallPrims(w);
    if (!p.length) continue;
    prims.push(...p);
    const len = n(w.length);
    pts.push([Number(w.x), Number(w.y)], (w.dir ?? 'H') === 'H' ? [Number(w.x) + len, Number(w.y)] : [Number(w.x), Number(w.y) + len]);
  }
  for (const o of site.objects || []) {
    if ((o.floor ?? 1) !== floor) continue;
    prims.push(...objectPrims(o));
    pts.push([o.x - 2.5, o.y - 1], [o.x + 2.5, o.y + 1]);
  }
  return { prims, pts, areaPts };
}

/** Posisi bawaan area/objek/pagar baru: di bawah kotak bangunan lantai 1 supaya tidak menimpa ruangan. */
export function defaultSpot(bounds: { x0: number; y0: number; x1: number; y1: number } | null, k: number): { x: number; y: number } {
  const b = bounds ?? { x0: 0, y0: 0, x1: 6, y1: 6 };
  return { x: r2(b.x0 + (k % 3) * 5), y: r2(b.y1 + 1.5 + Math.floor(k / 3) * 4) };
}

// ---------- Baris Saran RAB ----------

export interface ExteriorRow {
  name: string;
  unit: string;
  volume: number;
  explain: string;
}

/** Baris Pekerjaan Eksterior & Taman untuk Saran RAB Lengkap (hanya yang ada volumenya). */
export function exteriorRows(site: RabSiteModel): ExteriorRow[] {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const rows: ExteriorRow[] = [];
  const add = (name: string, unit: string, vol: number, explain: string) => {
    if (vol > 0) rows.push({ name, unit, volume: r2(vol), explain });
  };
  // 29 Des: Area berlantai rumput punya baris sendiri di Pekerjaan Taman & Kolam; bagian lain (atap, dinding) tetap di sini.
  const grass = new Set(grassAreas(site).map((r) => r.id));
  const areas = site.areas || [];
  const bpos = areas.some(isAttachedBalkon) ? layoutSite(site) : undefined;
  const sum = (pred: (a: RabArea) => boolean) => areas.filter(pred).reduce((s, a) => s + (isAttachedBalkon(a) ? balkonArea(site, a, bpos) : areaSize(a)), 0);
  const cnt = (pred: (a: RabArea) => boolean) => areas.filter(pred).length;
  const f = (v: number) => r2(v).toLocaleString('id-ID', { maximumFractionDigits: 2 });
  const floorOf = (k: RabAreaKind) => (a: RabArea) => a.kind === k && !grass.has(a.id);
  add('Pengerasan area parkir (paving block)', 'm2', sum(floorOf('PARKIR')), `${cnt(floorOf('PARKIR'))} area parkir = ${f(sum(floorOf('PARKIR')))} m²`);
  add('Tanah subur dan rumput taman', 'm2', sum(floorOf('TAMAN')), `${cnt(floorOf('TAMAN'))} area taman = ${f(sum(floorOf('TAMAN')))} m²`);
  add('Lantai area lain (paving)', 'm2', sum(floorOf('LAINNYA')), `luas area lain = ${f(sum(floorOf('LAINNYA')))} m²`);
  add('Lantai garasi (cor beton)', 'm2', sum(floorOf('GARASI')), `luas garasi = ${f(sum(floorOf('GARASI')))} m²`);
  add('Atap beton garasi', 'm2', sum((a) => a.kind === 'GARASI' && a.roof === 'ATAP_BETON'), 'luas garasi ber-atap beton');
  add('Atap kaca garasi', 'm2', sum((a) => a.kind === 'GARASI' && a.roof === 'ATAP_KACA'), 'luas garasi ber-atap kaca');
  const sunlight = areas.filter((a) => a.kind === 'GARASI' && a.roof === 'KACA_SUNLIGHT');
  add('Atap kaca sunlight garasi', 'm2', sunlight.reduce((s, a) => s + (n(a.glass_w) || n(a.w) * 0.6) * (n(a.glass_h) || n(a.h) * 0.6), 0), sunlight.map((a) => `${f(n(a.glass_w) || n(a.w) * 0.6)} × ${f(n(a.glass_h) || n(a.h) * 0.6)} m`).join(' + '));
  add('Atap penutup garasi terbuka', 'm2', sum((a) => a.kind === 'GARASI' && a.roof === 'TERBUKA_ATAP'), 'luas garasi terbuka ber-atap');
  const ao = areaStructTotals(site);
  if (ao.dindingM2 > 0) {
    add('Pasangan dinding bata area (1/2 bata)', 'm2', ao.dindingM2, `keliling dinding area ${f(ao.dindingM)} m' × tinggi`);
    add('Plester dan aci dinding area (2 sisi)', 'm2', ao.dindingM2 * 2, `${f(ao.dindingM2)} m² × 2 sisi`);
    // Update 22 Des: urutan amplas → alkali → cat, sama dengan dinding ruangan.
    add('Pengamplasan dinding area (2 sisi)', 'm2', ao.dindingM2 * 2, `${f(ao.dindingM2)} m² × 2 sisi`);
    add(withCoats('Cat alkali dinding area', coatsOf(site, 'ALKALI')), 'm2', ao.dindingM2 * 2, `${f(ao.dindingM2)} m² × 2 sisi`);
    add(withCoats('Cat dinding area', coatsOf(site, 'DINDING')), 'm2', ao.dindingM2 * 2, `${f(ao.dindingM2)} m² × 2 sisi`);
  }
  add('Lantai balkon', 'm2', sum(floorOf('BALKON')), `luas balkon = ${f(sum(floorOf('BALKON')))} m²`);
  add('Lantai rooftop', 'm2', sum(floorOf('ROOFTOP')), `luas rooftop = ${f(sum(floorOf('ROOFTOP')))} m²`);
  add('Penutup atap area tambahan', 'm2', sum((a) => a.kind === 'ATAP'), `luas atap area = ${f(sum((a) => a.kind === 'ATAP'))} m²`);
  add('Topian kanopi beton (cantilever)', 'm2', sum((a) => a.kind === 'TOPIAN'), `luas topian = ${f(sum((a) => a.kind === 'TOPIAN'))} m²`);
  for (const kind of ['PAGAR_DINDING', 'PAGAR_ROSTER', 'PAGAR_BESI'] as const) {
    const ws = (site.walls || []).filter((w) => w.kind === kind);
    if (!ws.length) continue;
    if (kind === 'PAGAR_BESI') add(`${WALL_KIND_LABEL[kind]}`, "m'", ws.reduce((s, w) => s + n(w.length), 0), ws.map((w) => `${f(n(w.length))} m'`).join(' + '));
    else add(`${WALL_KIND_LABEL[kind]}`, 'm2', ws.reduce((s, w) => s + n(w.length) * n(w.height) - (site.deduct_openings ? rosterFenceArea(w) : 0), 0), ws.map((w) => `${f(n(w.length))} m × ${f(n(w.height))} m${site.deduct_openings && w.rosters?.length ? ` − roster ${f(rosterFenceArea(w))} m²` : ''}`).join(' + '));
  }
  for (const k of VEGETATION_KINDS) {
    const c = (site.objects || []).filter((o) => o.kind === k).length;
    add(`Tanam ${OBJECT_LABEL[k].toLowerCase()}`, 'bh', c, `${c} objek ${OBJECT_LABEL[k].toLowerCase()} di denah`);
  }
  return rows;
}
