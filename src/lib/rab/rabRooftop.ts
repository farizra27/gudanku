/**
 * Revisi 14 Des: Rooftop — lantai paling atas (tidak bisa dipindah) dengan dak, void kuda-kuda (berdinding kuda-kuda
 * yang tingginya bisa diatur / dimatikan untuk rooftop outdoor), manhole, dan atap di atas void kuda-kuda dengan overstek
 * serta garis Ridge (nok), Hip (jurai luar), Valley (jurai dalam) dan Eaves (tepi tritisan/lisplank).
 */
import type { RabRoofLine, RabRoom, RabRooftop, RabSiteModel, RabVoid, RoofKind, RoofLineKind } from '@/types/rab';
import { floorKey, layoutSite, roomPolyOf, type Layer, type Prim } from './rabPlan';
import { rabUid } from './rabStore';
import type { Pt } from './rabGeom';

export const ROOF_KIND_LABEL: Record<RoofKind, string> = { PERISAI: 'Perisai (limasan)', PELANA: 'Pelana', DATAR: 'Datar / dak' };
export const ROOF_LINE_LABEL: Record<RoofLineKind, string> = {
  RIDGE: 'Ridge (nok / wuwungan)',
  HIP: 'Hip (jurai luar)',
  VALLEY: 'Valley (jurai dalam / talang jurai)',
  EAVES: 'Eaves (tepi tritisan / lisplank)',
};
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

export const rooftopFloor = (site: Pick<RabSiteModel, 'rooftop'>): number | null => (site.rooftop ? site.rooftop.floor : null);
export const isRooftopRoom = (site: Pick<RabSiteModel, 'rooftop'>, r: Pick<RabRoom, 'id'>) => !!site.rooftop && site.rooftop.room_id === r.id;
export const rooftopRoom = (site: RabSiteModel): RabRoom | undefined => (site.rooftop ? site.rooftop.room_id && site.rooms.find((r) => r.id === site.rooftop!.room_id) : undefined) || undefined;
export const kudaVoid = (r: RabRoom | undefined): RabVoid | undefined => r?.voids?.find((v) => v.kind === 'KUDA');
export const manholeVoid = (r: RabRoom | undefined): RabVoid | undefined => r?.voids?.find((v) => v.kind === 'MANHOLE');

/** Titik void persegi (relatif ruangan), titik A..D searah denah. */
export function rectVoidPts(x: number, y: number, w: number, l: number): RabVoid['pts'] {
  return [
    { k: 'A', x: r3(x), y: r3(y + l) },
    { k: 'B', x: r3(x + w), y: r3(y + l) },
    { k: 'C', x: r3(x + w), y: r3(y) },
    { k: 'D', x: r3(x), y: r3(y) },
  ];
}
export function voidBox(v: RabVoid): { x: number; y: number; w: number; l: number } {
  const xs = v.pts.map((q) => q.x);
  const ys = v.pts.map((q) => q.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, l: Math.max(...ys) - y };
}
/** Ubah ukuran void (P × L) dengan titik tengah tetap. */
export function resizeVoid(v: RabVoid, w: number, l: number): RabVoid {
  const b = voidBox(v);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.l / 2;
  return { ...v, pts: rectVoidPts(cx - w / 2, cy - l / 2, w, l) };
}

/** Tambah lantai Rooftop di atas lantai teratas: ruangan "Rooftop" seluas lantai teratas, void kuda-kuda & manhole. */
export function addRooftop(site: RabSiteModel): RabSiteModel {
  if (site.rooftop) return site;
  const floors = [...new Set(site.rooms.map(floorKey))].sort((a, b) => a - b);
  const names = Object.keys(site.floor_names || {}).map(Number).filter(Number.isFinite);
  const top = Math.max(1, ...floors, ...names);
  const F = top + 1;
  const pos = layoutSite(site);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of site.rooms) {
    if (floorKey(r) !== top || r.area) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    for (const [px, py] of roomPolyOf(r, rc)) {
      x0 = Math.min(x0, px);
      y0 = Math.min(y0, py);
      x1 = Math.max(x1, px);
      y1 = Math.max(y1, py);
    }
  }
  if (!Number.isFinite(x0)) {
    x0 = 0;
    y0 = 0;
    x1 = 6;
    y1 = 8;
  }
  const W = r3(x1 - x0);
  const L = r3(y1 - y0);
  // Void kuda-kuda di tengah dengan tepi 1,5 m (lebih kecil pada rooftop sempit); manhole di pojok, di luar dinding kuda-kuda.
  const mg = Math.min(1.5, W / 4, L / 4);
  const vw = r3(Math.max(1, W - 2 * mg));
  const vl = r3(Math.max(1, L - 2 * mg));
  const id = rabUid();
  const room: RabRoom = {
    id,
    name: 'Rooftop',
    floor: F,
    unit_type_id: null,
    length: L,
    width: W,
    height: 1,
    sides: ['TERBUKA', 'TERBUKA', 'TERBUKA', 'TERBUKA'],
    doors: 0,
    windows: 0,
    x: r3(x0),
    y: r3(y0),
    slab: true,
    voids: [
      { id: rabUid(), kind: 'KUDA', wall: { on: true, h: 1.2 }, pts: rectVoidPts((W - vw) / 2, (L - vl) / 2, vw, vl) },
      { id: rabUid(), kind: 'MANHOLE', pts: rectVoidPts(0.2, 0.2, 0.6, 0.6) },
    ],
  };
  return {
    ...site,
    rooms: [...site.rooms, room],
    floor_names: { ...(site.floor_names || {}), [String(F)]: 'Rooftop' },
    rooftop: { floor: F, room_id: id, roof: { kind: 'PERISAI', overhang: 0.6, pitch: 30 } },
  };
}

export function patchRooftop(site: RabSiteModel, p: Partial<RabRooftop['roof']>): RabSiteModel {
  if (!site.rooftop) return site;
  return { ...site, rooftop: { ...site.rooftop, roof: { ...site.rooftop.roof, ...p } } };
}

export function patchVoid(site: RabSiteModel, roomId: string, vid: string, f: (v: RabVoid) => RabVoid): RabSiteModel {
  return { ...site, rooms: site.rooms.map((r) => (r.id === roomId ? { ...r, voids: (r.voids || []).map((v) => (v.id === vid ? f(v) : v)) } : r)) };
}

export interface RoofLine {
  kind: RoofLineKind;
  A: Pt;
  B: Pt;
  manual_id?: string;
}

/** Kotak tritisan (eaves) dunia = void kuda-kuda + overstek. null = tidak ada atap. */
export function roofBox(site: RabSiteModel, pos = layoutSite(site)): { x0: number; y0: number; x1: number; y1: number } | null {
  const r = rooftopRoom(site);
  const v = kudaVoid(r);
  const rc = r && pos.get(r.id);
  if (!site.rooftop || !v || !rc || v.pts.length < 3) return null;
  const o = num(site.rooftop.roof.overhang);
  const b = voidBox(v);
  return { x0: rc.x + b.x - o, y0: rc.y + b.y - o, x1: rc.x + b.x + b.w + o, y1: rc.y + b.y + b.l + o };
}

/** Garis atap otomatis (dari kotak tritisan) + garis manual. */
export function roofLines(site: RabSiteModel, pos = layoutSite(site)): RoofLine[] {
  const out: RoofLine[] = [];
  const bx = roofBox(site, pos);
  if (bx && site.rooftop) {
    const { x0, y0, x1, y1 } = bx;
    const c: Pt[] = [
      [x0, y1],
      [x1, y1],
      [x1, y0],
      [x0, y0],
    ];
    for (let i = 0; i < 4; i++) out.push({ kind: 'EAVES', A: c[i], B: c[(i + 1) % 4] });
    const W = x1 - x0;
    const L = y1 - y0;
    const kind = site.rooftop.roof.kind;
    if (kind === 'PERISAI') {
      if (W >= L) {
        const cy = (y0 + y1) / 2;
        const R1: Pt = [x0 + L / 2, cy];
        const R2: Pt = [x1 - L / 2, cy];
        out.push({ kind: 'RIDGE', A: R1, B: R2 });
        out.push({ kind: 'HIP', A: c[0], B: R1 }, { kind: 'HIP', A: c[3], B: R1 }, { kind: 'HIP', A: c[1], B: R2 }, { kind: 'HIP', A: c[2], B: R2 });
      } else {
        const cx = (x0 + x1) / 2;
        const R1: Pt = [cx, y0 + W / 2];
        const R2: Pt = [cx, y1 - W / 2];
        out.push({ kind: 'RIDGE', A: R1, B: R2 });
        out.push({ kind: 'HIP', A: c[3], B: R1 }, { kind: 'HIP', A: c[2], B: R1 }, { kind: 'HIP', A: c[0], B: R2 }, { kind: 'HIP', A: c[1], B: R2 });
      }
    } else if (kind === 'PELANA') {
      if (W >= L) out.push({ kind: 'RIDGE', A: [x0, (y0 + y1) / 2], B: [x1, (y0 + y1) / 2] });
      else out.push({ kind: 'RIDGE', A: [(x0 + x1) / 2, y0], B: [(x0 + x1) / 2, y1] });
    }
  }
  for (const m of site.rooftop?.roof.lines || []) out.push({ kind: m.kind, A: [m.x1, m.y1], B: [m.x2, m.y2], manual_id: m.id });
  return out;
}

export const newRoofLine = (kind: RoofLineKind, A: Pt, B: Pt): RabRoofLine => ({ id: rabUid(), kind, x1: r3(A[0]), y1: r3(A[1]), x2: r3(B[0]), y2: r3(B[1]) });

const LINE_W: Record<RoofLineKind, number> = { RIDGE: 2.2, HIP: 1.4, VALLEY: 1.4, EAVES: 1 };
const SHORT: Record<RoofLineKind, string> = { RIDGE: 'RIDGE', HIP: 'HIP', VALLEY: 'VALLEY', EAVES: 'EAVES' };

/** Gambar rooftop di lantai rooftop: atap (layer ATAP), dinding kuda-kuda (DINDING), manhole (AREA). */
export function rooftopPrims(site: RabSiteModel, floor: number, t2: number, pos = layoutSite(site)): Prim[] {
  if (!site.rooftop || site.rooftop.floor !== floor) return [];
  const out: Prim[] = [];
  const L = (layer: Layer, a: Pt, b: Pt, w?: number): Prim => ({ k: 'L', layer, x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]), ...(w ? { w } : {}) });
  const r = rooftopRoom(site);
  const rc = r && pos.get(r.id);
  if (r && rc) {
    const kv = kudaVoid(r);
    if (kv?.wall?.on) {
      // Dinding kuda-kuda di dalam tepi void (as dinding = tepi void + t/2 ke luar void).
      const b = voidBox(kv);
      const X0 = rc.x + b.x;
      const Y0 = rc.y + b.y;
      const X1 = X0 + b.w;
      const Y1 = Y0 + b.l;
      for (const off of [-t2, t2]) {
        const q: Pt[] = [
          [X0 - t2 + off, Y1 + t2 - off],
          [X1 + t2 - off, Y1 + t2 - off],
          [X1 + t2 - off, Y0 - t2 + off],
          [X0 - t2 + off, Y0 - t2 + off],
        ];
        for (let i = 0; i < 4; i++) out.push(L('DINDING', q[i], q[(i + 1) % 4]));
      }
      out.push({ k: 'T', layer: 'TEKS', x: r3((X0 + X1) / 2), y: r3(Y1 - 0.25), h: 0.14, text: `Dinding kuda-kuda T ${num(kv.wall.h).toLocaleString('id-ID')} m` });
    }
    const mh = manholeVoid(r);
    if (mh && mh.pts.length >= 3) {
      const b = voidBox(mh);
      const a: Pt = [rc.x + b.x, rc.y + b.y];
      const c: Pt = [a[0] + b.w, a[1] + b.l];
      out.push(L('AREA', a, c), L('AREA', [a[0], c[1]], [c[0], a[1]]));
      out.push({ k: 'T', layer: 'TEKS', x: r3((a[0] + c[0]) / 2), y: r3(c[1] + 0.2), h: 0.12, text: `MANHOLE ${b.w.toLocaleString('id-ID')}×${b.l.toLocaleString('id-ID')}` });
    }
  }
  for (const ln of roofLines(site, pos)) {
    out.push(L('ATAP', ln.A, ln.B, LINE_W[ln.kind]));
    if (ln.kind !== 'EAVES') {
      const mx = (ln.A[0] + ln.B[0]) / 2;
      const my = (ln.A[1] + ln.B[1]) / 2;
      out.push({ k: 'T', layer: 'ATAP', x: r3(mx), y: r3(my - 0.08), h: 0.1, text: SHORT[ln.kind] });
    }
  }
  const bx = roofBox(site, pos);
  if (bx) out.push({ k: 'T', layer: 'ATAP', x: r3((bx.x0 + bx.x1) / 2), y: r3(bx.y1 - 0.12), h: 0.1, text: `EAVES · overstek ${num(site.rooftop.roof.overhang).toLocaleString('id-ID')} m · ${num(site.rooftop.roof.pitch)}°` });
  return out;
}

/** Kuantitas rooftop untuk RAB. */
export function rooftopQty(site: RabSiteModel): {
  roofPlan: number;
  roofArea: number;
  eaves: number;
  ridge: number;
  hip: number;
  valley: number;
  kudaWall: number;
  kudaParts: string;
  manholes: number;
} | null {
  if (!site.rooftop) return null;
  const pos = layoutSite(site);
  const bx = roofBox(site, pos);
  const lines = roofLines(site, pos);
  const len = (k: RoofLineKind) => lines.filter((l) => l.kind === k).reduce((a, l) => a + Math.hypot(l.B[0] - l.A[0], l.B[1] - l.A[1]), 0);
  const roofPlan = bx ? (bx.x1 - bx.x0) * (bx.y1 - bx.y0) : 0;
  const pitch = site.rooftop.roof.kind === 'DATAR' ? 0 : Math.min(60, num(site.rooftop.roof.pitch, 30));
  const r = rooftopRoom(site);
  const kv = kudaVoid(r);
  let kudaWall = 0;
  let kudaParts = '';
  if (kv?.wall?.on) {
    const b = voidBox(kv);
    const per = 2 * (b.w + b.l);
    kudaWall = per * num(kv.wall.h);
    kudaParts = `keliling void ${(Math.round(per * 100) / 100).toLocaleString('id-ID')} m × ${num(kv.wall.h).toLocaleString('id-ID')} m`;
  }
  return {
    roofPlan,
    roofArea: roofPlan / Math.cos((pitch * Math.PI) / 180),
    eaves: len('EAVES'),
    ridge: len('RIDGE'),
    hip: len('HIP'),
    valley: len('VALLEY'),
    kudaWall,
    kudaParts,
    manholes: (r?.voids || []).filter((v) => v.kind === 'MANHOLE').length,
  };
}
