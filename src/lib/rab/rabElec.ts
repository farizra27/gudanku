/**
 * Update 22 Des: saklar, stopkontak, Rumah MCB & meteran (tab Kelistrikan) — letak di dinding, isi Rumah MCB, pembagian
 * beban per MCB, simbol denah, dan jumlah untuk RAB. Jalur kabel ada di rabCable.ts. Murni hitungan.
 */
import type { RabElecDevice, RabElecKind, RabMcb, RabMcbRole, RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, layoutSite, roomPolyOf, type Prim, type Rect } from './rabPlan';
import { roomElev, floorBases, floorWallH } from './rabElevation';
import { parentElecZ } from './rabUniversal';
import { pointInPoly, sideFromTo, type Pt } from './rabGeom';
import { allLamps, type PlacedLamp } from './rabLamp';
import { ledLamps } from './rabLed';
import { panelDepthAt } from './rabWallDecor';
import { floorName } from './rabFloors';
import { isRooftopRoom } from './rabRooftopIds';

export const ELEC_META: Record<RabElecKind, { label: string; z: number }> = {
  SAKLAR: { label: 'Saklar', z: 1.2 },
  STOPKONTAK: { label: 'Stopkontak', z: 0.4 },
  PANEL: { label: 'Rumah MCB', z: 1.6 },
  METER: { label: 'Meteran Listrik', z: 1.6 },
};
/** Stopkontak AC di dekat plafon. */
export const AC_Z = 2.2;

export const MCB_META: Record<RabMcbRole, { label: string; amp: 'C20' | 'C16' | 'C10'; hint: string }> = {
  SUMBER: { label: 'Sumber listrik', amp: 'C20', hint: 'Dari meteran / panel lantai bawah ke MCB lain' },
  LANTAI: { label: 'Lantai atas', amp: 'C20', hint: 'Ke Rumah MCB lantai atas' },
  AC: { label: 'Stopkontak AC', amp: 'C16', hint: 'Khusus AC' },
  STOPKONTAK: { label: 'Stopkontak listrik', amp: 'C16', hint: 'Stopkontak listrik biasa' },
  LAMPU: { label: 'Lampu', amp: 'C10', hint: 'Saklar & lampu' },
};
export const MCB_ROLES = Object.keys(MCB_META) as RabMcbRole[];

const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const MCB_W = 0.018;
export const gangOf = (d: RabElecDevice) => Math.max(1, Math.min(4, Math.round(Number(d.gang) || 1)));
export const deviceLabel = (d: RabElecDevice) =>
  d.kind === 'SAKLAR' ? `Saklar ${gangOf(d)} tombol` : d.kind === 'STOPKONTAK' ? (d.use === 'AC' ? 'Stopkontak AC' : 'Stopkontak listrik') : ELEC_META[d.kind].label;

/** Ukuran muka alat (m): lebar, tinggi, tebal menonjol. */
export function deviceSize(d: RabElecDevice, mcbN = 5): { w: number; h: number; t: number } {
  if (d.kind === 'SAKLAR') return { w: gangOf(d) === 4 ? 0.12 : 0.086, h: 0.086, t: 0.012 };
  if (d.kind === 'STOPKONTAK') return { w: 0.086, h: 0.086, t: 0.012 };
  if (d.kind === 'METER') return { w: 0.2, h: 0.3, t: 0.12 };
  return { w: Math.max(4, mcbN) * MCB_W + 0.09, h: 0.22, t: 0.07 };
}

/** Batas elevasi titik tengah alat (m). */
export const zRange = (site: RabSiteModel, r: RabRoom, d: RabElecDevice): [number, number] => {
  const h = deviceSize(d).h / 2;
  return [r3(h), r3(Math.max(h, (r.area ? Number(r.height) || 3 : floorWallH(site, floorKey(r))) - h))];
};

/** Alat dengan elevasi yang berlaku: elevasi universal (dibatasi tinggi dinding ruangannya) atau nilainya sendiri. */
export function withElecZ(site: RabSiteModel, r: RabRoom, d: RabElecDevice): RabElecDevice {
  const up = parentElecZ(site, d);
  if (up == null) return d;
  const [z0, z1] = zRange(site, r, d);
  const z = Math.max(z0, Math.min(z1, up));
  return z === d.z ? d : { ...d, z };
}

export interface PlacedElec {
  /** Data alat; `z` sudah memakai elevasi yang berlaku (universal / sendiri). */
  d: RabElecDevice;
  room: RabRoom;
  floor: number;
  /** Titik tengah alat di muka dinding (denah) & elevasinya (m dari tanah). */
  x: number;
  y: number;
  z: number;
  /** Arah kiri→kanan dilihat dari depan & arah keluar dari dinding. */
  u: Pt;
  n: Pt;
  w: number;
  h: number;
  t: number;
  /** Panjang sisi (m). */
  len: number;
  /** Saklar yang punya tombol two-way (simbol denah saklar tukar). */
  two?: boolean;
}

export interface SideFrame {
  A: Pt;
  B: Pt;
  len: number;
  /** Arah A→B & arah ke dalam ruangan. */
  d: Pt;
  n: Pt;
}

/** Garis as & arah satu sisi ruangan. */
export function sideFrame(poly: Pt[], side: number): SideFrame | null {
  const [i, j] = sideFromTo(poly.length, side);
  const [A, B] = [poly[i], poly[j]];
  if (!A || !B) return null;
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (len < 0.01) return null;
  const d: Pt = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
  let n: Pt = [-d[1], d[0]];
  const m: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  if (!pointInPoly(poly, m[0] + n[0] * 0.03, m[1] + n[1] * 0.03)) n = [-n[0], -n[1]];
  return { A, B, len, d, n };
}

export function placeDevice(site: RabSiteModel, r: RabRoom, rc: Rect, d0: RabElecDevice, bases = floorBases(site)): PlacedElec | null {
  const d = withElecZ(site, r, d0);
  const poly = roomPolyOf(r, rc);
  const f = sideFrame(poly, d.side);
  if (!f) return null;
  const s = deviceSize(d, d.kind === 'PANEL' ? panelMcbs(site, d, floorKey(r)).length : 0);
  const off = Math.max(Math.min(s.w / 2, f.len / 2), Math.min(f.len - Math.min(s.w / 2, f.len / 2), Number(d.off) || 0));
  const n: Pt = d.out ? [-f.n[0], -f.n[1]] : f.n;
  // Batch 21: di panel kisi, alat menempel di muka panelnya.
  const k = drawWallT(site) / 2 + (d.out || !r.wall_decor ? 0 : panelDepthAt(site, r, d.side, off, Number(d.z) || 0, poly));
  return {
    d,
    room: r,
    floor: floorKey(r),
    x: r3(f.A[0] + f.d[0] * off + n[0] * k),
    y: r3(f.A[1] + f.d[1] * off + n[1] * k),
    z: r3(roomElev(site, r, bases) + (Number(d.z) || 0)),
    // Mata melihat ke arah −n dengan z ke atas: kanan = (n.y, −n.x) di denah (y ke bawah).
    u: [n[1], -n[0]],
    n,
    ...s,
    len: f.len,
    ...(d.kind === 'SAKLAR' && d.pair && Array.from({ length: gangOf(d) }).some((_, i) => twoWayOf(site, d, i)) ? { two: true } : {}),
  };
}

/** Semua alat (satu lantai bila `floor` diisi). */
export function allElec(site: RabSiteModel, floor?: number, pos: Map<string, Rect> = layoutSite(site)): PlacedElec[] {
  if (!site.rooms.some((r) => r.elec?.length)) return [];
  const bases = floorBases(site);
  return site.rooms.flatMap((r) => {
    const rc = r.elec?.length && (floor == null || floorKey(r) === floor) ? pos.get(r.id) : undefined;
    return rc ? r.elec!.flatMap((d) => placeDevice(site, r, rc, d, bases) ?? []) : [];
  });
}

const devicesOf = (site: RabSiteModel) => site.rooms.flatMap((r) => (r.elec || []).map((d) => ({ d, room: r, floor: floorKey(r) })));

/** Unit yang diedit terpisah punya jaringan listrik sendiri. */
export const unitOf = (r: RabRoom) => r.unit_k ?? 0;

/** Rumah MCB utama sebuah unit = yang di lantai terbawah. */
export function mainPanel(site: RabSiteModel, unit = 0) {
  return devicesOf(site)
    .filter((x) => x.d.kind === 'PANEL' && unitOf(x.room) === unit)
    .sort((a, b) => a.floor - b.floor)[0];
}

const upperFloors = (site: RabSiteModel, unit: number, from: number) =>
  [...new Set(site.rooms.filter((r) => unitOf(r) === unit && !isRooftopRoom(site, r) && floorKey(r) > from).map(floorKey))].sort((a, b) => a - b);

/** Isi Rumah MCB. Bawaan (urutan umum): sumber, lantai atas, stopkontak AC, stopkontak listrik, lampu. */
export function panelMcbs(site: RabSiteModel, d: RabElecDevice, floor: number): RabMcb[] {
  if (d.mcbs) return d.mcbs;
  const own = devicesOf(site).find((x) => x.d.id === d.id);
  const unit = own ? unitOf(own.room) : 0;
  const isMain = !own || mainPanel(site, unit)?.d.id === d.id;
  const ups = isMain ? upperFloors(site, unit, floor) : [];
  return [
    { id: `${d.id}:S`, role: 'SUMBER' },
    ...ups.map((f): RabMcb => ({ id: `${d.id}:L${f}`, role: 'LANTAI', floor: f })),
    { id: `${d.id}:A`, role: 'AC' },
    { id: `${d.id}:K`, role: 'STOPKONTAK' },
    { id: `${d.id}:P`, role: 'LAMPU' },
  ];
}

export const mcbTitle = (site: RabSiteModel, m: RabMcb) => m.label || (m.role === 'LANTAI' ? floorName(site, m.floor ?? 2) : MCB_META[m.role].label);

const roleOf = (d: RabElecDevice): RabMcbRole | null => (d.kind === 'SAKLAR' ? 'LAMPU' : d.kind === 'STOPKONTAK' ? (d.use === 'AC' ? 'AC' : 'STOPKONTAK') : null);

/** Beban per MCB: kunci = id MCB, isi = alat yang tersambung (saklar/stopkontak). Pilihan pengguna didahulukan, sisanya dibagi rata. */
export function mcbLoads(site: RabSiteModel, panel: { d: RabElecDevice; room: RabRoom; floor: number }): Map<string, { d: RabElecDevice; room: RabRoom }[]> {
  const mcbs = panelMcbs(site, panel.d, panel.floor);
  const out = new Map<string, { d: RabElecDevice; room: RabRoom }[]>(mcbs.map((m) => [m.id, []]));
  const devs = devicesOf(site).filter((x) => x.floor === panel.floor && unitOf(x.room) === unitOf(panel.room));
  for (const role of ['AC', 'STOPKONTAK', 'LAMPU'] as const) {
    const slots = mcbs.filter((m) => m.role === role);
    if (!slots.length) continue;
    const mine = devs.filter((x) => roleOf(x.d) === role);
    const auto = mine.filter((x) => !slots.some((m) => m.id === x.d.mcb));
    for (const x of mine) if (!auto.includes(x)) out.get(x.d.mcb!)!.push(x);
    auto.forEach((x, i) => out.get(slots[Math.floor((i * slots.length) / auto.length)].id)!.push(x));
  }
  return out;
}

export interface BtnRef {
  d: RabElecDevice;
  room: RabRoom;
  floor: number;
  /** Nomor tombol (dari 0). */
  i: number;
}
const pairs = new WeakMap<RabSiteModel, Map<string, BtnRef[]>>();

/** Tombol pasangan two-way (saklar tukar); null = tombol biasa. Pasangan yang saklarnya sudah dihapus dianggap lepas. */
export function twoWayOf(site: RabSiteModel, d: RabElecDevice, i: number): BtnRef | null {
  const id = i < gangOf(d) ? d.pair?.[i] : null;
  if (!id) return null;
  let m = pairs.get(site);
  if (!m) {
    m = new Map();
    for (const x of devicesOf(site))
      if (x.d.kind === 'SAKLAR') x.d.pair?.slice(0, gangOf(x.d)).forEach((k, j) => k && m!.set(k, [...(m!.get(k) || []), { ...x, i: j }]));
    pairs.set(site, m);
  }
  const list = m.get(id) || [];
  return list.length === 2 ? (list.find((x) => x.d.id !== d.id || x.i !== i) ?? null) : null;
}

/** Nama tombol: "Saklar Kamar Tidur tombol 2"; diberi nomor bila ruangan itu punya beberapa saklar. */
export function btnName(b: Pick<BtnRef, 'd' | 'room' | 'i'>): string {
  const sw = (b.room.elec || []).filter((x) => x.kind === 'SAKLAR');
  return `Saklar ${sw.length > 1 ? `${sw.findIndex((x) => x.id === b.d.id) + 1} ` : ''}${b.room.name} tombol ${b.i + 1}`;
}

/** Lampu-lampu milik satu kunci tombol (`ruangan|kelompok` = semua, `…#i` = satu titik). */
export const lampsOfKey = (lamps: PlacedLamp[], key: string) => lamps.filter((l) => l.key === key || l.key.startsWith(`${key}#`));

export interface ElecIssue {
  text: string;
}

/** Hal yang belum lengkap di jaringan listrik. */
export function elecIssues(site: RabSiteModel, pos: Map<string, Rect> = layoutSite(site)): ElecIssue[] {
  const devs = devicesOf(site);
  if (!devs.length) return [];
  const out: ElecIssue[] = [];
  const lamps = [...allLamps(site, undefined, pos), ...ledLamps(site)];
  const on = new Set(devs.flatMap((x) => (x.d.kind === 'SAKLAR' ? (x.d.btn || []).slice(0, gangOf(x.d)).flat() : [])).flatMap((k) => lampsOfKey(lamps, k).map((l) => l.key)));
  const off = lamps.filter((l) => !on.has(l.key));
  if (off.length && devs.some((x) => x.d.kind === 'SAKLAR')) {
    const names = [...new Set(off.map((l) => site.rooms.find((r) => r.id === l.roomId)?.name || ''))];
    out.push({ text: `${off.length} lampu belum punya saklar (${names.slice(0, 4).join(', ')}${names.length > 4 ? ', …' : ''}).` });
  }
  const panels = devs.filter((x) => x.d.kind === 'PANEL');
  const need = [...new Set(devs.filter((x) => x.d.kind === 'SAKLAR' || x.d.kind === 'STOPKONTAK').map((x) => x.floor))].sort((a, b) => a - b);
  for (const f of need) if (!panels.some((p) => p.floor === f)) out.push({ text: `${floorName(site, f)} belum punya Rumah MCB, jadi kabelnya belum tersambung.` });
  if (panels.length && !devs.some((x) => x.d.kind === 'METER')) out.push({ text: 'Meteran listrik belum dipasang.' });
  for (const p of panels) {
    const mcbs = panelMcbs(site, p.d, p.floor);
    for (const role of ['AC', 'STOPKONTAK', 'LAMPU'] as const)
      if (!mcbs.some((m) => m.role === role) && devs.some((x) => x.floor === p.floor && unitOf(x.room) === unitOf(p.room) && roleOf(x.d) === role)) out.push({ text: `Rumah MCB ${floorName(site, p.floor)} belum punya MCB ${MCB_META[role].label.toLowerCase()}.` });
  }
  return out;
}

/** Simbol denah satu alat, menempel di muka dinding. */
export function elecSymbol(p: PlacedElec): Prim[] {
  const P = (a: number, b: number): Pt => [r3(p.x + p.u[0] * a + p.n[0] * b), r3(p.y + p.u[1] * a + p.n[1] * b)];
  const L = (a: number, b: number, c: number, e: number, w = 0.8): Prim => {
    const [q, s] = [P(a, b), P(c, e)];
    return { k: 'L', layer: 'LISTRIK', x1: q[0], y1: q[1], x2: s[0], y2: s[1], w };
  };
  const C = (a: number, b: number, r: number): Prim => {
    const q = P(a, b);
    return { k: 'A', layer: 'LISTRIK', cx: q[0], cy: q[1], r, a0: 0, a1: 359.9 };
  };
  const T = (a: number, b: number, h: number, text: string): Prim => {
    const q = P(a, b);
    return { k: 'T', layer: 'LISTRIK', x: q[0], y: q[1], h, text };
  };
  switch (p.d.kind) {
    case 'SAKLAR': {
      // Lingkaran + tangkai; jumlah garis kecil di ujung = jumlah tombol.
      const n = gangOf(p.d);
      // Saklar tukar (two-way): tangkai kedua di arah berlawanan.
      return [C(0, 0.05, 0.05), ...(p.two ? [L(-0.035, 0.085, -0.13, 0.18), L(-0.13, 0.18, -0.165, 0.145)] : []), L(0.035, 0.085, 0.13, 0.18), ...Array.from({ length: n }, (_, i) => L(0.13 - i * 0.024, 0.18 - i * 0.024, 0.165 - i * 0.024, 0.145 - i * 0.024))];
    }
    case 'STOPKONTAK': {
      const N = 8;
      const arc = Array.from({ length: N }, (_, i) => {
        const [s, e] = [(Math.PI * i) / N, (Math.PI * (i + 1)) / N];
        return L(Math.cos(s) * 0.07, 0.04 + Math.sin(s) * 0.07, Math.cos(e) * 0.07, 0.04 + Math.sin(e) * 0.07);
      });
      return [L(0, 0, 0, 0.04), L(-0.07, 0.04, 0.07, 0.04), ...arc, L(-0.05, 0.11, 0.05, 0.11, 1.4), ...(p.d.use === 'AC' ? [T(0, 0.2, 0.1, 'AC')] : [])];
    }
    case 'PANEL': {
      const w = Math.max(0.12, p.w / 2);
      return [L(-w, 0, w, 0, 1.4), L(-w, 0.1, w, 0.1, 1.4), L(-w, 0, -w, 0.1, 1.4), L(w, 0, w, 0.1, 1.4), L(-w, 0, w, 0.1), L(-w, 0.05, 0, 0.1), L(0, 0, w, 0.05), T(0, 0.2, 0.1, 'MCB')];
    }
    default:
      return [L(-0.1, 0, 0.1, 0, 1.4), L(-0.1, 0.14, 0.1, 0.14, 1.4), L(-0.1, 0, -0.1, 0.14, 1.4), L(0.1, 0, 0.1, 0.14, 1.4), C(0, 0.07, 0.045), T(0, 0.24, 0.1, 'kWh')];
  }
}

export function elecPrims(site: RabSiteModel, floor: number, pos: Map<string, Rect>): Prim[] {
  return allElec(site, floor, pos).flatMap(elecSymbol);
}

/** Jumlah alat untuk RAB. */
export function elecTotals(site: RabSiteModel, rooms: RabRoom[]) {
  const t = { switches: 0, buttons: 0, two: 0, sockets: 0, ac: 0, panels: 0, meters: 0, mcb: { C20: 0, C16: 0, C10: 0 }, switchRooms: new Set<string>(), socketRooms: new Set<string>() };
  for (const r of rooms)
    for (const d of r.elec || []) {
      if (d.kind === 'SAKLAR') {
        t.switches++;
        t.buttons += gangOf(d);
        for (let i = 0; i < gangOf(d); i++) if (twoWayOf(site, d, i)) t.two++;
        t.switchRooms.add(r.id);
        // Ruangan yang lampunya dinyalakan dari ruangan lain tidak butuh saklar perkiraan.
        (d.btn || []).slice(0, gangOf(d)).flat().forEach((k) => t.switchRooms.add(k.split('|')[0]));
      } else if (d.kind === 'STOPKONTAK') {
        if (d.use === 'AC') t.ac++;
        else {
          t.sockets++;
          t.socketRooms.add(r.id);
        }
      } else if (d.kind === 'METER') t.meters++;
      else {
        t.panels++;
        for (const m of panelMcbs(site, d, floorKey(r))) t.mcb[MCB_META[m.role].amp]++;
      }
    }
  return t;
}
