/**
 * Revisi 14 Des: Rooftop — lantai paling atas (tidak bisa dipindah) dengan dak, void kuda-kuda (berdinding kuda-kuda
 * yang tingginya bisa diatur / dimatikan untuk rooftop outdoor), manhole, dan atap di atas void kuda-kuda dengan overstek
 * serta garis Ridge (nok), Hip (jurai luar), Valley (jurai dalam) dan Eaves (tepi tritisan/lisplank).
 */
import type { ManholeDoor, RabRoof, RabRoofLine, RabRoom, RabSiteModel, RabVoid, RoofKind, RoofLineKind, TopRoofMaterial } from '@/types/rab';
import { isRooftopRoom as isRoofRoom, roofOf } from './rabRooftopIds';
import { floorKey, layoutSite, roomPolyOf, type Layer, type Prim } from './rabPlan';
import { rabUid } from './rabStore';
import type { Pt } from './rabGeom';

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
  if (bx) {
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
    if (kv?.wall?.on && !hide) {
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
      out.push(T('TEKS', (X0 + X1) / 2, Y1 - 0.25, 0.14, `Dinding kuda-kuda T ${num(kv.wall.h).toLocaleString('id-ID')} m`));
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
  ladders: number;
  /** Atap ringan ruangan lain di lantai rooftop (m² denah) per material. */
  topRoofs: { material: TopRoofMaterial; area: number }[];
} | null {
  if (!site.rooftop) return null;
  const pos = layoutSite(site);
  let roofPlan = 0;
  let roofArea = 0;
  let kudaWall = 0;
  const parts: string[] = [];
  let manholes = 0;
  let manholeParapet = 0;
  let ladders = 0;
  for (const r of rooftopRooms(site)) {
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
    if (kv?.wall?.on) {
      const b = voidBox(kv);
      const per = 2 * (b.w + b.l);
      kudaWall += per * num(kv.wall.h);
      parts.push(`${r.name}: keliling void ${(Math.round(per * 100) / 100).toLocaleString('id-ID')} m × ${num(kv.wall.h).toLocaleString('id-ID')} m`);
    }
    for (const mh of (r.voids || []).filter((v) => v.kind === 'MANHOLE')) {
      manholes++;
      if (mh.ladder) ladders++;
      if (mh.parapet?.on) {
        const b = voidBox(mh);
        manholeParapet += 2 * (b.w + b.l) * num(mh.parapet.h);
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
    ladders,
    topRoofs: [...tops.entries()].map(([material, area]) => ({ material, area })),
  };
}
