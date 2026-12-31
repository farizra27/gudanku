/**
 * Daftar elemen struktur per lantai untuk filter Balok Induk & Anak dan Denah Struktur 2D (tab Struktur).
 * Sumbernya `rebarPieces`: kolom, sloof, dan balok yang sama dengan hitungan besi, jadi ukuran & panjangnya tidak berbeda.
 */
import type { RabSiteModel } from '@/types/rab';
import { calcView } from './rabAreaRoom';
import { floorsOf, layoutSite } from './rabPlan';
import { rebarPieces } from './rabRebar';
import { beamFiltersFor, belowRooftop, columnsOf, footCenter, structureOf } from './rabStructure';

export type MemberKind = 'CAKAR' | 'SLOOF' | 'K1' | 'KP' | 'INDUK' | 'ANAK' | 'RING';
export const MEMBER: Record<MemberKind, { label: string; code: string; color: string }> = {
  CAKAR: { label: 'Cakar Ayam', code: 'F', color: '#b45309' },
  SLOOF: { label: 'Sloof', code: 'S', color: '#0d9488' },
  K1: { label: 'Kolom Induk', code: 'K', color: '#be185d' },
  KP: { label: 'Kolom Praktis', code: 'KP', color: '#64748b' },
  INDUK: { label: 'Balok Induk', code: 'BI', color: '#7c3aed' },
  ANAK: { label: 'Balok Anak', code: 'BA', color: '#0284c7' },
  RING: { label: 'Ring Balok', code: 'RB', color: '#ea580c' },
};
export const MEMBER_KINDS = Object.keys(MEMBER) as MemberKind[];

export interface Member {
  id: string;
  kind: MemberKind;
  /** Kode tipe menurut ukurannya, sama di semua lantai: BI1, BI2, … */
  tag: string;
  /** Lebar & tinggi penampang (m); kolom & cakar ayam: P & L. */
  w: number;
  h: number;
  /** Panjang balok, tinggi cor kolom, atau tebal pelat cakar ayam (m). */
  len: number;
  a: [number, number];
  b?: [number, number];
}

/** Tab Ground: cakar ayam & sloof. */
export const STRUCT_GROUND = -99;

/** Lantai pemilik balok yang tampil di lantai ini: balok penopang lantainya; lantai terbawah memakai balok di atasnya. */
export const beamSource = (site: RabSiteModel, floor: number) => (beamFiltersFor(site, floor).includes('BALOK') ? floor - 1 : floor);

const cm = (v: number) => Math.round(v * 100);
const memo = new WeakMap<RabSiteModel, (Member & { floor: number; slab: boolean })[]>();

function allMembers(full: RabSiteModel) {
  const hit = memo.get(full);
  if (hit) return hit;
  const site = calcView(full);
  const st = structureOf(site);
  const pos = layoutSite(site);
  const low = floorsOf(site)[0];
  const raw: (Omit<Member, 'tag'> & { floor: number; slab: boolean })[] = low == null ? [] : columnsOf(site, low, pos)
    .filter((c) => c.kind === 'K1')
    .map((c, i) => {
      const f = footCenter(site, st, c, pos);
      return { id: `F${i}`, kind: 'CAKAR' as const, floor: low, slab: false, w: st.foot_size, h: st.foot_size, len: st.foot_t, a: [f.x, f.y] as [number, number] };
    });
  rebarPieces(full).forEach((p, i) => {
    if (!p.a || !(p.kind in MEMBER)) return;
    raw.push({ id: `P${i}`, kind: p.kind as MemberKind, floor: p.floor, slab: !!p.slab, w: p.w, h: p.h, len: p.len, a: p.a, ...(p.b ? { b: p.b } : {}) });
  });
  // Nomor tipe: ukuran terbesar lebih dulu.
  const size = (m: { w: number; h: number }) => `${cm(m.w)}×${cm(m.h)}`;
  const tags = new Map<string, string>();
  for (const k of MEMBER_KINDS) {
    const seen = new Map(raw.filter((m) => m.kind === k).map((m) => [size(m), m.w * m.h]));
    [...seen].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).forEach(([s], i) => tags.set(`${k}|${s}`, `${MEMBER[k].code}${i + 1}`));
  }
  const out = raw.map((m) => ({ ...m, tag: tags.get(`${m.kind}|${size(m)}`)! }));
  memo.set(full, out);
  return out;
}

/** Balok induk & anak di satu lantai (juga ring balok bila balok lantainya memang ring, mis. di bawah Rooftop). */
export function mainBeams(site: RabSiteModel, floor: number): Member[] {
  const src = beamSource(site, floor);
  return allMembers(site).filter((m) => !!m.b && (m.kind === 'RING' ? m.slab && m.floor === src : (m.kind === 'INDUK' || m.kind === 'ANAK') && m.floor === (m.slab ? src : floor)));
}

export interface StructLayers {
  /** Milik lantai ini: kolomnya dan balok di puncak kolom itu. */
  own: Member[];
  /** Balok di bawah dak lantai ini (milik lantai bawahnya): abu-abu transparan. */
  dak: Member[];
  /** Balok yang memikul Rooftop: berwarna di tab Rooftop, di tab lantai bawahnya hanya bila diminta. */
  roof: Member[];
}
/** Elemen satu tab Denah Struktur 2D. Tiap balok berwarna di satu tab saja. */
export function structLayers(site: RabSiteModel, floor: number): StructLayers {
  const all = allMembers(site);
  if (floor === STRUCT_GROUND) return { own: all.filter((m) => m.kind === 'CAKAR' || m.kind === 'SLOOF'), dak: [], roof: [] };
  const cols = all.filter((m) => (m.kind === 'K1' || m.kind === 'KP') && m.floor === floor);
  const beams = all.filter((m) => !!m.b && m.kind !== 'SLOOF');
  const own = beams.filter((m) => m.floor === floor);
  const under = beams.filter((m) => m.slab && m.floor === floor - 1);
  if (site.rooftop?.floor === floor) return { own: [...cols, ...own, ...under], dak: [], roof: [] };
  const roofed = belowRooftop(calcView(site), floor) != null;
  return { own: [...cols, ...own.filter((m) => !(roofed && m.slab))], dak: under, roof: roofed ? own.filter((m) => m.slab) : [] };
}

export interface MemberType {
  tag: string;
  kind: MemberKind;
  w: number;
  h: number;
  list: Member[];
  /** Jumlah panjang (balok) atau tinggi (kolom). */
  total: number;
}
export function memberTypes(list: Member[]): MemberType[] {
  const by = new Map<string, MemberType>();
  for (const m of list) {
    const t = by.get(m.tag) ?? { tag: m.tag, kind: m.kind, w: m.w, h: m.h, list: [], total: 0 };
    t.list.push(m);
    t.total += m.len;
    by.set(m.tag, t);
  }
  return [...by.values()].sort((x, y) => MEMBER_KINDS.indexOf(x.kind) - MEMBER_KINDS.indexOf(y.kind) || x.tag.localeCompare(y.tag, undefined, { numeric: true }));
}

export const sizeText = (m: { w: number; h: number }) => `${cm(m.w)} × ${cm(m.h)}`;

/** Garis balok selebar aslinya. */
export function memberPoly(m: Member): string {
  if (!m.b) {
    const [x, y] = m.a;
    return `${x - m.w / 2},${y - m.h / 2} ${x + m.w / 2},${y - m.h / 2} ${x + m.w / 2},${y + m.h / 2} ${x - m.w / 2},${y + m.h / 2}`;
  }
  const L = Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) || 1;
  const [ux, uy] = [((m.b[0] - m.a[0]) / L) * (m.w / 2), ((m.b[1] - m.a[1]) / L) * (m.w / 2)];
  return [
    [m.a[0] - ux - uy, m.a[1] - uy + ux],
    [m.b[0] + ux - uy, m.b[1] + uy + ux],
    [m.b[0] + ux + uy, m.b[1] + uy - ux],
    [m.a[0] - ux + uy, m.a[1] - uy - ux],
  ].map((p) => p.map((v) => v.toFixed(3)).join(',')).join(' ');
}

/** Titik tengah & kemiringan tulisan yang selalu terbaca dari bawah atau kanan. */
export function memberLabelAt(m: Member): { x: number; y: number; a: number } {
  if (!m.b) return { x: m.a[0], y: m.a[1], a: 0 };
  let a = (Math.atan2(m.b[1] - m.a[1], m.b[0] - m.a[0]) * 180) / Math.PI;
  if (a > 90.1) a -= 180;
  if (a <= -89.9) a += 180;
  return { x: (m.a[0] + m.b[0]) / 2, y: (m.a[1] + m.b[1]) / 2, a };
}
