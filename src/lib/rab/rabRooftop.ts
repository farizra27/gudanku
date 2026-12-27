/**
 * Revisi 14 Des: Rooftop — lantai paling atas (tidak bisa dipindah) dengan dak, void kuda-kuda (berdinding kuda-kuda
 * yang tingginya bisa diatur / dimatikan untuk rooftop outdoor), manhole, dan atap di atas void kuda-kuda dengan overstek
 * serta garis Ridge (nok), Hip (jurai luar), Valley (jurai dalam) dan Eaves (tepi tritisan/lisplank).
 */
import type { ManholeDoor, RabRoof, RabRoofLine, RabRoom, RabSiteModel, RabVoid, RoofKind, RoofLineKind, TopRoofMaterial } from '@/types/rab';
import { isRooftopRoom as isRoofRoom, kudaWallH, roofOf } from './rabRooftopIds';
import { floorKey, layoutSite, roomPolyOf, type Layer, type Prim } from './rabPlan';
import { rabUid } from './rabId';
import type { Pt } from './rabGeom';
import { wallTOf } from './rabWallDefaults';

export const ROOF_KIND_LABEL: Record<RoofKind, string> = {
  PERISAI: 'Perisai (limasan)',
  PELANA: 'Pelana',
  PELANA_1: 'Pelana satu sisi',
  PELANA_GABUNG: 'Pelana gabungan (tinggi tiap sisi beda)',
  DATAR: 'Datar / dak',
};
export const MANHOLE_DOOR_LABEL: Record<ManholeDoor, string> = { SWING_1: 'Pintu swing tunggal', SWING_2: 'Pintu swing double', GESER: 'Pintu geser', ANGKAT: 'Pintu angkat lepas' };
export const TOP_ROOF_LABEL: Record<TopRoofMaterial, string> = { SENG: 'Seng gelombang', SPANDEK: 'Spandek / galvalum', UPVC: 'Atap uPVC', POLIKARBONAT: 'Polikarbonat', DAK: 'Dak beton' };
export { roofOf };
export const ROOF_LINE_LABEL: Record<RoofLineKind, string> = {
  RIDGE: 'Ridge (nok / wuwungan)',
  HIP: 'Hip (jurai luar)',
  VALLEY: 'Valley (jurai dalam / talang jurai)',
  EAVES: 'Eaves (tepi tritisan / lisplank)',
};
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

export const rooftopFloor = (site: Pick<RabSiteModel, 'rooftop'>): number | null => (site.rooftop ? site.rooftop.floor : null);
export const isRooftopRoom = isRoofRoom;
export const rooftopRoom = (site: RabSiteModel): RabRoom | undefined => (site.rooftop ? site.rooftop.room_id && site.rooms.find((r) => r.id === site.rooftop!.room_id) : undefined) || undefined;
/** Revisi 15 Des: semua rooftop (utama + tambahan) di lantai rooftop. */
export const rooftopRooms = (site: RabSiteModel): RabRoom[] => (site.rooftop ? site.rooms.filter((r) => isRoofRoom(site, r)) : []);
export const kudaVoid = (r: RabRoom | undefined): RabVoid | undefined => r?.voids?.find((v) => v.kind === 'KUDA');
export { kudaWallH };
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
/** Batch 18: `direct` = atap langsung di atas lantai teratas, tanpa dak, dinding kuda-kuda, dan manhole. */
export function addRooftop(site: RabSiteModel, direct = false): RabSiteModel {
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
    name: direct ? 'Atap' : 'Rooftop',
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
    slab: !direct,
    voids: direct ? [{ id: rabUid(), kind: 'KUDA', wall: { on: true, h: 0 }, pts: rectVoidPts(0, 0, W, L) }] : [
      { id: rabUid(), kind: 'KUDA', wall: { on: true, h: 1.2 }, pts: rectVoidPts((W - vw) / 2, (L - vl) / 2, vw, vl) },
      { id: rabUid(), kind: 'MANHOLE', pts: rectVoidPts(0.2, 0.2, 0.6, 0.6) },
    ],
  };
  return {
    ...site,
    rooms: [...site.rooms, room],
    floor_names: { ...(site.floor_names || {}), [String(F)]: direct ? 'Atap' : 'Rooftop' },
    rooftop: { floor: F, room_id: id, roof: { kind: 'PERISAI', overhang: 0.6, pitch: 30 } },
  };
}

export function patchRooftop(site: RabSiteModel, p: Partial<RabRoof>): RabSiteModel {
  if (!site.rooftop) return site;
  return { ...site, rooftop: { ...site.rooftop, roof: { ...site.rooftop.roof, ...p } } };
}

/** Revisi 15 Des: ubah atap rooftop mana pun (utama → site.rooftop.roof, tambahan → room.roof). */
export function patchRoof(site: RabSiteModel, roomId: string, p: Partial<RabRoof>): RabSiteModel {
  if (!site.rooftop) return site;
  if (site.rooftop.room_id === roomId) return patchRooftop(site, p);
  return { ...site, rooms: site.rooms.map((r) => (r.id === roomId && r.roof ? { ...r, roof: { ...r.roof, ...p } } : r)) };
}

/** Revisi 15 Des: tambah rooftop lain (dengan void kuda-kuda & manhole sendiri) di lantai rooftop. */
export function addExtraRooftop(site: RabSiteModel, from?: RabRoom): RabSiteModel {
  if (!site.rooftop) return site;
  const pos = layoutSite(site);
  let x1 = 0;
  let y0 = 0;
  for (const r of site.rooms) {
    if (floorKey(r) !== site.rooftop.floor) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    x1 = Math.max(x1, rc.x + rc.w);
    y0 = Math.min(y0, rc.y);
  }
  const W = 4;
  const L = 4;
  const n = rooftopRooms(site).length + 1;
  const room: RabRoom = {
    id: rabUid(),
    name: `Rooftop ${n}`,
    floor: site.rooftop.floor,
    unit_type_id: null,
    length: L,
    width: W,
    height: 1,
    sides: ['TERBUKA', 'TERBUKA', 'TERBUKA', 'TERBUKA'],
    doors: 0,
    windows: 0,
    x: r3(x1 + 1),
    y: r3(y0),
    slab: true,
    area: from?.area ? { ...from.area } : { kind: 'ROOFTOP' },
    roof: { kind: 'PELANA', overhang: 0.6, pitch: 30 },
    voids: [{ id: rabUid(), kind: 'KUDA', wall: { on: true, h: 1.2 }, pts: rectVoidPts(1, 1, W - 2, L - 2) }],
  };
  return { ...site, rooms: [...site.rooms, room] };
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

/** Kotak tritisan (eaves) dunia = void kuda-kuda + overstek. null = tidak ada atap. Kosong `room` = rooftop utama. */
export function roofBox(site: RabSiteModel, pos = layoutSite(site), room?: RabRoom): { x0: number; y0: number; x1: number; y1: number } | null {
  const r = room || rooftopRoom(site);
  const roof = r ? roofOf(site, r) : null;
  const v = kudaVoid(r);
  const rc = r && pos.get(r.id);
  if (!roof || !rc) return null;
  const o = num(roof.overhang);
  // Rooftop tambahan tanpa void kuda-kuda: atap menutup seluruh ruangan.
  if ((!v || v.pts.length < 3) && r?.roof && r.id !== site.rooftop?.room_id) return { x0: rc.x - o, y0: rc.y - o, x1: rc.x + rc.w + o, y1: rc.y + rc.h + o };
  if (!v || v.pts.length < 3) return null;
  const b = voidBox(v);
  return { x0: rc.x + b.x - o, y0: rc.y + b.y - o, x1: rc.x + b.x + b.w + o, y1: rc.y + b.y + b.l + o };
}

/** Revisi 15 Des: tinggi naik (rise) & bentang (run) tiap bidang atap pelana satu sisi / gabungan. */
export function roofSlopes(roof: RabRoof, bx: { x0: number; y0: number; x1: number; y1: number }): { run: number; rise: number; len: number }[] {
  const W = bx.x1 - bx.x0;
  const L = bx.y1 - bx.y0;
  const tanP = Math.tan((Math.min(60, num(roof.pitch, 30)) * Math.PI) / 180);
  if (roof.kind === 'PELANA_1') {
    const hi = roof.high || 'U';
    const run = hi === 'U' || hi === 'S' ? L : W;
    const len = hi === 'U' || hi === 'S' ? W : L;
    return [{ run, rise: num(roof.rise1, run * tanP), len }];
  }
  if (roof.kind === 'PELANA_GABUNG') {
    const along = W >= L; // nok sejajar sisi panjang
    const span = along ? L : W;
    const len = along ? W : L;
    const at = Math.min(0.9, Math.max(0.1, Number(roof.ridge_at) || 0.5));
    const run1 = span * at;
    const run2 = span - run1;
    return [
      { run: run1, rise: num(roof.rise1, run1 * tanP), len },
      { run: run2, rise: num(roof.rise2, run2 * tanP), len },
    ];
  }
  return [];
}

/** Garis atap otomatis (dari kotak tritisan) + garis manual, semua rooftop. */
export function roofLines(site: RabSiteModel, pos = layoutSite(site)): RoofLine[] {
  const out: RoofLine[] = [];
  for (const r of rooftopRooms(site)) out.push(...roofLinesOf(site, r, pos));
  return out;
}

export function roofLinesOf(site: RabSiteModel, r: RabRoom, pos = layoutSite(site)): RoofLine[] {
  const out: RoofLine[] = [];
  const roof = roofOf(site, r);
  if (!roof) return out;
  const bx = roofBox(site, pos, r);
  if (bx && !roof.manual_only) {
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
    const kind = roof.kind;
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
    } else if (kind === 'PELANA_GABUNG') {
      const at = Math.min(0.9, Math.max(0.1, Number(roof.ridge_at) || 0.5));
      if (W >= L) out.push({ kind: 'RIDGE', A: [x0, y0 + L * at], B: [x1, y0 + L * at] });
      else out.push({ kind: 'RIDGE', A: [x0 + W * at, y0], B: [x0 + W * at, y1] });
    } else if (kind === 'PELANA_1') {
      // Tepi sisi tinggi ditandai sebagai Ridge (puncak atap miring satu arah).
      const hi = roof.high || 'U';
      if (hi === 'U') out.push({ kind: 'RIDGE', A: c[3], B: c[2] });
      else if (hi === 'S') out.push({ kind: 'RIDGE', A: c[0], B: c[1] });
      else if (hi === 'T') out.push({ kind: 'RIDGE', A: c[1], B: c[2] });
      else out.push({ kind: 'RIDGE', A: c[0], B: c[3] });
    }
  }
  for (const m of roof.lines || []) out.push({ kind: m.kind, A: [m.x1, m.y1], B: [m.x2, m.y2], manual_id: m.id });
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
  const T = (layer: Layer, x: number, y: number, h: number, text: string): Prim => ({ k: 'T', layer, x: r3(x), y: r3(y), h, text });
  const rect = (layer: Layer, x0: number, y0: number, x1: number, y1: number) => {
    out.push(L(layer, [x0, y0], [x1, y0]), L(layer, [x1, y0], [x1, y1]), L(layer, [x1, y1], [x0, y1]), L(layer, [x0, y1], [x0, y0]));
  };
  for (const r of rooftopRooms(site)) {
    const rc = pos.get(r.id);
    const roof = roofOf(site, r);
    if (!rc || !roof) continue;
    const hide = !!roof.hide_kuda;
    const kv = kudaVoid(r);
    if (kv && kudaWallH(kv) > 0 && !hide) {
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
      out.push(T('TEKS', (X0 + X1) / 2, Y1 - 0.25, 0.14, `Dinding kuda-kuda T ${kudaWallH(kv).toLocaleString('id-ID')} m`));
    }
    for (const mh of (r.voids || []).filter((v) => v.kind === 'MANHOLE')) {
      if (mh.pts.length < 3) continue;
      out.push(...manholePrims(mh, rc.x, rc.y, t2));
    }
    if (hide) continue;
    for (const ln of roofLinesOf(site, r, pos)) {
      out.push(L('ATAP', ln.A, ln.B, LINE_W[ln.kind]));
      if (ln.kind !== 'EAVES') {
        const mx = (ln.A[0] + ln.B[0]) / 2;
        const my = (ln.A[1] + ln.B[1]) / 2;
        out.push(T('ATAP', mx, my - 0.08, 0.1, SHORT[ln.kind]));
      }
    }
    const bx = roofBox(site, pos, r);
    if (bx) {
      const cx = (bx.x0 + bx.x1) / 2;
      const cy = (bx.y0 + bx.y1) / 2;
      out.push(T('ATAP', cx, bx.y1 - 0.12, 0.1, `EAVES · overstek ${num(roof.overhang).toLocaleString('id-ID')} m · ${ROOF_KIND_LABEL[roof.kind]}${roof.kind === 'DATAR' ? '' : ` · ${num(roof.pitch)}°`}`));
      const sl = roofSlopes(roof, bx);
      if (roof.kind === 'PELANA_1' && sl[0]) {
        // Panah arah miring: dari sisi tinggi ke sisi rendah.
        const hi = roof.high || 'U';
        const d: Pt = hi === 'U' ? [0, 1] : hi === 'S' ? [0, -1] : hi === 'T' ? [-1, 0] : [1, 0];
        const a: Pt = [cx - d[0] * 0.6, cy - d[1] * 0.6];
        const b: Pt = [cx + d[0] * 0.6, cy + d[1] * 0.6];
        out.push(L('ATAP', a, b), L('ATAP', b, [b[0] - d[0] * 0.18 - d[1] * 0.1, b[1] - d[1] * 0.18 + d[0] * 0.1]), L('ATAP', b, [b[0] - d[0] * 0.18 + d[1] * 0.1, b[1] - d[1] * 0.18 - d[0] * 0.1]));
        out.push(T('ATAP', cx, cy - 0.8, 0.11, `Miring satu sisi · naik ${r2s(sl[0].rise)} m (kuda-kuda ${r2s(sl[0].rise)} m)`));
      } else if (roof.kind === 'PELANA_GABUNG' && sl.length === 2) {
        out.push(T('ATAP', cx, bx.y0 + 0.22, 0.11, `Sisi 1 naik ${r2s(sl[0].rise)} m · Sisi 2 naik ${r2s(sl[1].rise)} m · kuda-kuda ${r2s(Math.max(sl[0].rise, sl[1].rise))} m`));
      }
    }
  }
  return out;
}

const r2s = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');

/** Revisi 15 Des: gambar manhole tampak atas — pintu tampak tidur, parapet keliling, tangga monyet. */
export function manholePrims(mh: RabVoid, ox: number, oy: number, t2: number): Prim[] {
  const out: Prim[] = [];
  const b = voidBox(mh);
  const x0 = ox + b.x;
  const y0 = oy + b.y;
  const x1 = x0 + b.w;
  const y1 = y0 + b.l;
  const L = (layer: Layer, a: Pt, c: Pt, w?: number): Prim => ({ k: 'L', layer, x1: r3(a[0]), y1: r3(a[1]), x2: r3(c[0]), y2: r3(c[1]), ...(w ? { w } : {}) });
  const box = (layer: Layer, a0: number, b0: number, a1: number, b1: number) => [L(layer, [a0, b0], [a1, b0]), L(layer, [a1, b0], [a1, b1]), L(layer, [a1, b1], [a0, b1]), L(layer, [a0, b1], [a0, b0])];
  out.push(...box('AREA', x0, y0, x1, y1));
  const door = mh.door || 'SWING_1';
  const inset = Math.min(0.04, b.w / 10, b.l / 10);
  const [a0, b0, a1, b1] = [x0 + inset, y0 + inset, x1 - inset, y1 - inset];
  if (door === 'SWING_1') {
    // Daun tunggal tampak tidur: engsel di sisi atas (garis tebal), tanda V menunjuk ke engsel.
    const mx = (a0 + a1) / 2;
    out.push(...box('PINTU', a0, b0, a1, b1), L('PINTU', [a0, b0], [a1, b0], 2.2), L('PINTU', [a0, b1], [mx, b0]), L('PINTU', [a1, b1], [mx, b0]));
  } else if (door === 'SWING_2') {
    const mx = (a0 + a1) / 2;
    const my = (b0 + b1) / 2;
    out.push(...box('PINTU', a0, b0, mx, b1), ...box('PINTU', mx, b0, a1, b1), L('PINTU', [a0, b0], [a0, b1], 2.2), L('PINTU', [a1, b0], [a1, b1], 2.2), L('PINTU', [mx, b0], [a0, my]), L('PINTU', [mx, b1], [a0, my]), L('PINTU', [mx, b0], [a1, my]), L('PINTU', [mx, b1], [a1, my]));
  } else if (door === 'GESER') {
    const sh = (a1 - a0) * 0.35;
    out.push(...box('PINTU', a0 + sh, b0, a1 + sh, b1), L('PINTU', [a0 + 0.05, (b0 + b1) / 2], [a0 + sh - 0.02, (b0 + b1) / 2]), L('PINTU', [a0 + sh - 0.02, (b0 + b1) / 2], [a0 + sh - 0.1, (b0 + b1) / 2 - 0.06]), L('PINTU', [a0 + sh - 0.02, (b0 + b1) / 2], [a0 + sh - 0.1, (b0 + b1) / 2 + 0.06]));
  } else {
    // Angkat lepas: tutup penuh + 2 pegangan.
    out.push(...box('PINTU', a0, b0, a1, b1));
    const cy = (b0 + b1) / 2;
    const hw = Math.min(0.08, (a1 - a0) / 8);
    for (const fx of [0.3, 0.7]) {
      const cx = a0 + (a1 - a0) * fx;
      out.push(L('PINTU', [cx - hw, cy], [cx + hw, cy], 2));
    }
  }
  if (mh.ladder) {
    // Tangga monyet: 2 tiang + anak tangga di sisi kiri lubang.
    const lx0 = x0 + 0.06;
    const lx1 = Math.min(x1 - 0.06, lx0 + 0.4);
    out.push(L('TANGGA', [lx0, y0], [lx0, y1]), L('TANGGA', [lx1, y0], [lx1, y1]));
    for (let yy = y0 + 0.1; yy < y1 - 0.02; yy += 0.15) out.push(L('TANGGA', [lx0, yy], [lx1, yy]));
  }
  if (mh.parapet?.on) {
    const t = t2 > 0 ? t2 : 0.05;
    out.push(...box('DINDING', x0 - 2 * t, y0 - 2 * t, x1 + 2 * t, y1 + 2 * t), ...box('DINDING', x0, y0, x1, y1));
  }
  out.push({ k: 'T', layer: 'TEKS', x: r3((x0 + x1) / 2), y: r3(y1 + 0.22), h: 0.11, text: `MANHOLE ${b.w.toLocaleString('id-ID')}×${b.l.toLocaleString('id-ID')} · ${MANHOLE_DOOR_LABEL[door]}${mh.parapet?.on ? ` · parapet T ${num(mh.parapet.h).toLocaleString('id-ID')} m` : ''}${mh.ladder ? ' · tangga monyet' : ''}` });
  return out;
}

/** Revisi 3D 17 Des: tinggi ring balok di atas dinding kuda-kuda (m). */
export const KUDA_RING_H = 0.15;

/**
 * Revisi 3D 17 Des: ring balok & kolom praktis dinding kuda-kuda (void KUDA rooftop).
 * Ring = bagian atas dinding setinggi KUDA_RING_H sepanjang keliling void, lebar = max(tebal dinding, ukuran KP).
 * KP di tiap sudut + tiap bentang > bentang maks struktur (bawaan 3 m). Koordinat dunia; null bila tanpa dinding kuda.
 */
export function kudaFrame(site: RabSiteModel, r: RabRoom, pos = layoutSite(site)): {
  ring: [Pt, Pt][];
  kp: Pt[];
  ringW: number;
  ringH: number;
  kpW: number;
  h: number;
  per: number;
} | null {
  const kv = kudaVoid(r);
  const rc = pos.get(r.id);
  const h = kv ? kudaWallH(kv) : 0;
  if (!kv || !rc || !(h > 0)) return null;
  const b = voidBox(kv);
  const x0 = rc.x + b.x;
  const y0 = rc.y + b.y;
  const x1 = x0 + b.w;
  const y1 = y0 + b.l;
  const corners: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const ring: [Pt, Pt][] = corners.map((q, i) => [q, corners[(i + 1) % 4]] as [Pt, Pt]);
  const st = site.structure || ({} as NonNullable<RabSiteModel['structure']>);
  const span = Math.max(1, num(st.max_span, 3));
  const kpW = num(st.prac_size, 0.13);
  const wallT = wallTOf(site);
  const kp: Pt[] = [];
  for (const [A, B] of ring) {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const n = Math.max(1, Math.ceil(L / span - 1e-6));
    for (let i = 0; i < n; i++) kp.push([A[0] + ((B[0] - A[0]) * i) / n, A[1] + ((B[1] - A[1]) * i) / n]);
  }
  return { ring, kp, ringW: Math.max(wallT, kpW), ringH: Math.min(KUDA_RING_H, h), kpW, h, per: 2 * (b.w + b.l) };
}

/** Kuantitas rooftop untuk RAB (semua rooftop di lantai rooftop). */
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
  manholeParapet: number;
  /** Revisi 16 Des: parapet manhole Beton (m3) & plester/aci parapet manhole (2 muka + atas, m2). */
  manholeParapetBeton: number;
  manholeParapetFace: number;
  ladders: number;
  /** Atap ringan ruangan lain di lantai rooftop (m² denah) per material. */
  topRoofs: { material: TopRoofMaterial; area: number }[];
  /** Revisi 3D 17 Des: ring balok & kolom praktis dinding kuda-kuda — beton (m3), bekisting (m2), keterangan. */
  kudaRingBeton: number;
  kudaRingForm: number;
  kudaKpBeton: number;
  kudaKpForm: number;
  kudaKpN: number;
  kudaFrameParts: string;
} | null {
  if (!site.rooftop) return null;
  const pos = layoutSite(site);
  let roofPlan = 0;
  let roofArea = 0;
  let kudaWall = 0;
  const parts: string[] = [];
  let manholes = 0;
  let manholeParapet = 0;
  let manholeParapetBeton = 0;
  let manholeParapetFace = 0;
  let ladders = 0;
  let kudaRingBeton = 0;
  let kudaRingForm = 0;
  let kudaKpBeton = 0;
  let kudaKpForm = 0;
  let kudaKpN = 0;
  const frameParts: string[] = [];
  for (const r of rooftopRooms(site)) {
    const fr = kudaFrame(site, r, pos);
    if (fr) {
      const kh = Math.max(0, fr.h - fr.ringH);
      kudaRingBeton += fr.per * fr.ringW * fr.ringH;
      kudaRingForm += fr.per * fr.ringH * 2;
      kudaKpBeton += fr.kp.length * fr.kpW * fr.kpW * kh;
      kudaKpForm += fr.kp.length * fr.kpW * kh * 2;
      kudaKpN += fr.kp.length;
      const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
      frameParts.push(`${r.name}: ring ${f2(fr.per)} m × ${f2(fr.ringW)} × ${f2(fr.ringH)} m; ${fr.kp.length} KP × ${f2(fr.kpW)}² × ${f2(kh)} m`);
    }
    const roof = roofOf(site, r)!;
    const bx = roofBox(site, pos, r);
    if (bx) {
      const plan = (bx.x1 - bx.x0) * (bx.y1 - bx.y0);
      roofPlan += plan;
      const sl = roofSlopes(roof, bx);
      if (sl.length) roofArea += sl.reduce((a, q) => a + q.len * Math.hypot(q.run, q.rise), 0);
      else {
        const pitch = roof.kind === 'DATAR' ? 0 : Math.min(60, num(roof.pitch, 30));
        roofArea += plan / Math.cos((pitch * Math.PI) / 180);
      }
    }
    const kv = kudaVoid(r);
    if (kv && kudaWallH(kv) > 0) {
      const b = voidBox(kv);
      const per = 2 * (b.w + b.l);
      kudaWall += per * kudaWallH(kv);
      parts.push(`${r.name}: keliling void ${(Math.round(per * 100) / 100).toLocaleString('id-ID')} m × ${kudaWallH(kv).toLocaleString('id-ID')} m`);
    }
    for (const mh of (r.voids || []).filter((v) => v.kind === 'MANHOLE')) {
      manholes++;
      if (mh.ladder) ladders++;
      if (mh.parapet?.on) {
        const b = voidBox(mh);
        const per = 2 * (b.w + b.l);
        const ph = num(mh.parapet.h);
        const pw = num(mh.parapet.w, 0.15);
        if (mh.parapet.mat === 'BETON') manholeParapetBeton += per * pw * ph;
        else manholeParapet += per * ph;
        manholeParapetFace += per * (2 * ph + pw);
      }
    }
  }
  const lines = roofLines(site, pos);
  const len = (k: RoofLineKind) => lines.filter((l) => l.kind === k).reduce((a, l) => a + Math.hypot(l.B[0] - l.A[0], l.B[1] - l.A[1]), 0);
  const tops = new Map<TopRoofMaterial, number>();
  for (const r of site.rooms) {
    if (!r.top_roof || floorKey(r) !== site.rooftop.floor || isRoofRoom(site, r)) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    tops.set(r.top_roof.material, (tops.get(r.top_roof.material) || 0) + rc.w * rc.h);
  }
  return {
    roofPlan,
    roofArea,
    eaves: len('EAVES'),
    ridge: len('RIDGE'),
    hip: len('HIP'),
    valley: len('VALLEY'),
    kudaWall,
    kudaParts: parts.join(' + '),
    manholes,
    manholeParapet,
    manholeParapetBeton,
    manholeParapetFace,
    ladders,
    topRoofs: [...tops.entries()].map(([material, area]) => ({ material, area })),
    kudaRingBeton,
    kudaRingForm,
    kudaKpBeton,
    kudaKpForm,
    kudaKpN,
    kudaFrameParts: frameParts.join(' · '),
  };
}

/* ------------------------------------------------------------------ */
/* Revisi 15 Des B4b: edit garis atap & rooftop seperti ruangan.        */
/* ------------------------------------------------------------------ */

/** Ubah semua garis atap otomatis jadi garis manual agar bisa digeser / ditambah titik / dihapus. */
export function autoLinesToManual(site: RabSiteModel, roomId: string, pos = layoutSite(site)): RabSiteModel {
  const r = site.rooms.find((x) => x.id === roomId);
  const roof = r ? roofOf(site, r) : null;
  if (!r || !roof || roof.manual_only) return site;
  const auto = roofLinesOf(site, r, pos).filter((l) => !l.manual_id);
  return patchRoof(site, roomId, { manual_only: true, lines: [...auto.map((l) => newRoofLine(l.kind, l.A, l.B)), ...(roof.lines || [])] });
}

/** Kembalikan garis atap otomatis (garis manual hasil konversi dihapus). */
export function resetRoofLines(site: RabSiteModel, roomId: string): RabSiteModel {
  return patchRoof(site, roomId, { manual_only: false, lines: [] });
}

export function patchRoofLine(site: RabSiteModel, roomId: string, lineId: string, f: (l: RabRoofLine) => RabRoofLine | RabRoofLine[] | null): RabSiteModel {
  const r = site.rooms.find((x) => x.id === roomId);
  const roof = r ? roofOf(site, r) : null;
  if (!roof) return site;
  const lines: RabRoofLine[] = [];
  for (const l of roof.lines || []) {
    if (l.id !== lineId) {
      lines.push(l);
      continue;
    }
    const n = f(l);
    if (Array.isArray(n)) lines.push(...n);
    else if (n) lines.push(n);
  }
  return patchRoof(site, roomId, { lines });
}

/** Tambah titik di tengah garis = garis dibelah dua (titik tengah bisa digeser). */
export function splitRoofLine(l: RabRoofLine): RabRoofLine[] {
  const mx = (l.x1 + l.x2) / 2;
  const my = (l.y1 + l.y2) / 2;
  return [
    { ...l, x2: r3(mx), y2: r3(my) },
    { ...l, id: rabUid(), x1: r3(mx), y1: r3(my) },
  ];
}

/** Titik acuan snap garis atap: ujung semua garis atap (sistem & manual), sudut tritisan, sudut ruangan rooftop & void. */
export function roofSnapPts(site: RabSiteModel, pos = layoutSite(site), skipLine?: string): Pt[] {
  const out: Pt[] = [];
  for (const r of rooftopRooms(site)) {
    for (const l of roofLinesOf(site, r, pos)) {
      if (skipLine && l.manual_id === skipLine) continue;
      out.push(l.A, l.B);
    }
    const rc = pos.get(r.id);
    if (!rc) continue;
    out.push(...roomPolyOf(r, rc));
    for (const v of r.voids || []) for (const q of v.pts) out.push([rc.x + q.x, rc.y + q.y]);
  }
  return out;
}

/** Segmen garis atap (untuk snap titik ke badan garis). */
export function roofSnapSegs(site: RabSiteModel, pos = layoutSite(site), skipLine?: string): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  for (const r of rooftopRooms(site)) for (const l of roofLinesOf(site, r, pos)) if (!(skipLine && l.manual_id === skipLine)) out.push([l.A, l.B]);
  return out;
}

/**
 * Snap satu titik garis atap: 1) ke titik acuan (≤ 0,25 m), 2) ke badan garis atap lain (≤ 0,15 m),
 * 3) sejajar tegak / mendatar dengan titik acuan (≤ 0,12 m), lainnya grid 5 cm.
 */
export function snapRoofPt(p: Pt, pts: Pt[], segs: [Pt, Pt][]): { p: Pt; hint: string; gx?: number; gy?: number } {
  let best: Pt | null = null;
  let bd = 0.25;
  for (const q of pts) {
    const dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (dd < bd) {
      bd = dd;
      best = q;
    }
  }
  if (best) return { p: [r3(best[0]), r3(best[1])], hint: 'Titik garis atap / sudut' };
  let bs: Pt | null = null;
  let bsd = 0.15;
  for (const [a, b] of segs) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    if (L2 < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    const q: Pt = [a[0] + dx * t, a[1] + dy * t];
    const dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (dd < bsd) {
      bsd = dd;
      bs = q;
    }
  }
  if (bs) return { p: [r3(bs[0]), r3(bs[1])], hint: 'Pada garis atap' };
  let x = Math.round(p[0] * 20) / 20;
  let y = Math.round(p[1] * 20) / 20;
  let gx: number | undefined;
  let gy: number | undefined;
  let bx = 0.12;
  let by = 0.12;
  for (const q of pts) {
    if (Math.abs(q[0] - p[0]) < bx) {
      bx = Math.abs(q[0] - p[0]);
      x = q[0];
      gx = q[0];
    }
    if (Math.abs(q[1] - p[1]) < by) {
      by = Math.abs(q[1] - p[1]);
      y = q[1];
      gy = q[1];
    }
  }
  return { p: [r3(x), r3(y)], hint: gx != null || gy != null ? 'Sejajar titik atap' : '', gx, gy };
}

export interface KudaGap {
  dir: 'KIRI' | 'KANAN' | 'ATAS' | 'BAWAH';
  /** Dari tepi void ke sisi dak. */
  a: Pt;
  b: Pt;
  len: number;
}

/**
 * 27 Des: jarak tiap tepi kotak void ke sisi dak TERDEKAT di arah itu, mengikuti bentuk dak yang sebenarnya
 * (bukan sisi terluarnya). Sisi miring diukur di titik paling dekat. Koordinat dunia.
 */
export function kudaGaps(poly: Pt[], x0: number, y0: number, x1: number, y1: number): KudaGap[] {
  const mid: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
  const xs = poly.map((q) => q[0]);
  const ys = poly.map((q) => q[1]);
  const E = 1e-6;
  return (['KIRI', 'KANAN', 'ATAS', 'BAWAH'] as const).map((dir) => {
    const hz = dir === 'KIRI' || dir === 'KANAN';
    const s = dir === 'KANAN' || dir === 'BAWAH' ? 1 : -1;
    const [u, v] = hz ? [0, 1] : [1, 0];
    const from = dir === 'KIRI' ? x0 : dir === 'KANAN' ? x1 : dir === 'ATAS' ? y0 : y1;
    const [lo, hi] = hz ? [y0, y1] : [x0, x1];
    let best: { d: number; t: number } | null = null;
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const [t0, t1] = [Math.max(lo, Math.min(p[v], q[v])), Math.min(hi, Math.max(p[v], q[v]))];
      if (t1 - t0 < 1e-3) return;
      const at = (t: number) => p[u] + ((q[u] - p[u]) * (t - p[v])) / (q[v] - p[v]);
      // Sisi tegak lurus arah ukur: di tengah void bila bisa. Sisi miring: ujung yang paling dekat.
      for (const t of [Math.max(t0, Math.min(t1, mid[v])), t0, t1]) {
        const d = (at(t) - from) * s;
        if (d > -E && (!best || d < best.d - E)) best = { d: Math.max(0, d), t };
      }
    });
    // Void yang keluar dari dak: jarak minus ke sisi terluar, seperti semula.
    const hit: { d: number; t: number } = best ?? { d: ((hz ? (s > 0 ? Math.max(...xs) : Math.min(...xs)) : s > 0 ? Math.max(...ys) : Math.min(...ys)) - from) * s, t: mid[v] };
    const pt = (k: number): Pt => (hz ? [r3(k), r3(hit.t)] : [r3(hit.t), r3(k)]);
    return { dir, a: pt(from), b: pt(from + hit.d * s), len: r3(hit.d) };
  });
}

/** Jarak void kuda-kuda ke sisi dak terdekat (ruangan rooftop), m. Tritisan = jarak − overstek. */
export function kudaMargins(site: RabSiteModel, r: RabRoom, pos = layoutSite(site)): { kiri: number; kanan: number; atas: number; bawah: number; overhang: number } | null {
  const kv = kudaVoid(r);
  const rc = pos.get(r.id);
  const roof = roofOf(site, r);
  if (!kv || !rc) return null;
  const b = voidBox(kv);
  const [kiri, kanan, atas, bawah] = kudaGaps(roomPolyOf(r, rc), rc.x + b.x, rc.y + b.y, rc.x + b.x + b.w, rc.y + b.y + b.l).map((g) => g.len);
  return { kiri, kanan, atas, bawah, overhang: num(roof?.overhang) };
}

export type KudaAlign = 'KIRI' | 'TENGAH_H' | 'KANAN' | 'ATAS' | 'TENGAH_V' | 'BAWAH';

/** Rata kiri / tengah / kanan (atau atas / tengah / bawah) void kuda-kuda (dan atapnya) terhadap dak, dengan jarak `margin` m. */
export function alignKuda(site: RabSiteModel, roomId: string, a: KudaAlign, margin = 0, pos = layoutSite(site)): RabSiteModel {
  const r = site.rooms.find((x) => x.id === roomId);
  const kv = kudaVoid(r);
  const rc = pos.get(roomId);
  if (!r || !kv || !rc) return site;
  const m = kudaMargins(site, r, pos);
  if (!m) return site;
  // Diukur dari sisi dak terdekat, sama dengan angka yang tampil di denah.
  const dx = a === 'KIRI' ? margin - m.kiri : a === 'KANAN' ? m.kanan - margin : a === 'TENGAH_H' ? (m.kanan - m.kiri) / 2 : 0;
  const dy = a === 'ATAS' ? margin - m.atas : a === 'BAWAH' ? m.bawah - margin : a === 'TENGAH_V' ? (m.bawah - m.atas) / 2 : 0;
  return moveKuda(site, roomId, dx, dy);
}

/** Geser void kuda-kuda; garis atap manual ruangan itu ikut bergeser. */
export function moveKuda(site: RabSiteModel, roomId: string, dx: number, dy: number): RabSiteModel {
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return site;
  const r = site.rooms.find((x) => x.id === roomId);
  const kv = kudaVoid(r);
  if (!r || !kv) return site;
  const s1 = patchVoid(site, roomId, kv.id, (v) => ({ ...v, pts: v.pts.map((q) => ({ ...q, x: r3(q.x + dx), y: r3(q.y + dy) })) }));
  const roof = roofOf(s1, r);
  if (!roof?.lines?.length) return s1;
  return patchRoof(s1, roomId, { lines: roof.lines.map((l) => ({ ...l, x1: r3(l.x1 + dx), y1: r3(l.y1 + dy), x2: r3(l.x2 + dx), y2: r3(l.y2 + dy) })) });
}

/**
 * Hapus satu titik garis atap: bila titik itu dipakai garis manual lain (hasil "Tambah titik"), dua garis digabung jadi satu;
 * bila tidak, garisnya dihapus.
 */
export function removeRoofPoint(site: RabSiteModel, roomId: string, lineId: string, end: 1 | 2): RabSiteModel {
  const r = site.rooms.find((x) => x.id === roomId);
  const lines = (r ? roofOf(site, r)?.lines : undefined) || [];
  const ln = lines.find((l) => l.id === lineId);
  if (!ln) return site;
  const P: Pt = end === 1 ? [ln.x1, ln.y1] : [ln.x2, ln.y2];
  const Q: Pt = end === 1 ? [ln.x2, ln.y2] : [ln.x1, ln.y1];
  const near = (a: number, b: number, c: number, e: number) => Math.hypot(a - c, b - e) < 0.01;
  const other = lines.find((l) => l.id !== lineId && (near(l.x1, l.y1, P[0], P[1]) || near(l.x2, l.y2, P[0], P[1])));
  const rest = lines.filter((l) => l.id !== lineId);
  if (!other) return patchRoof(site, roomId, { lines: rest });
  return patchRoof(site, roomId, {
    lines: rest.map((l) => (l.id !== other.id ? l : near(l.x1, l.y1, P[0], P[1]) ? { ...l, x1: Q[0], y1: Q[1] } : { ...l, x2: Q[0], y2: Q[1] })),
  });
}
