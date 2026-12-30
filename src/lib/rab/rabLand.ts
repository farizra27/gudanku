/** Taman & kolam: rumput, paving, kolam ikan, pot tanaman (bata / hebel / beton), dan pohon — denah, 3D, peringatan, dan volume RAB. */
import type { LandKind, RabLand, RabRoom, RabSiteModel } from '@/types/rab';
import type { P3, Solid3 } from './rab3d';
import { coverZ, fitPlane } from './rab3dGeom';
import { buildingCenter, elev0, floorBases, groundAt } from './rabElevation';
import { pointInPoly, type Pt } from './rabGeom';
import { floorKey, floorsOf, layoutSite, roomPolyOf, type Prim } from './rabPlan';
import { clamp, hitsWall, landLocal, landPoly, landShape, landWorld, maxInset, minusPolys, offsetLoop, overlapArea, polyArea, polyLen, r2, r3, recenter, roomUnder, toWorld } from './rabLandGeom';
import { PLANTS, plantTris, TREES, treeTris, type Tris } from './rabLandPlants';
import { bakOf, bakTop, POOL_D, POOL_H, POOL_MATS, poolDims, poolLamps, poolLines, poolParts, poolPits, poolSteps, poolRows } from './rabPool';
import { areaGrass, GRASS, GRASS_MATS, grassAreas, landGrass } from './rabGrass';
import { barKg, rebarSpec } from './rabRebar';

const f = (v: number) => r2(v).toLocaleString('id-ID');

export const LAND_KINDS: LandKind[] = ['RUMPUT', 'PAVING', 'IKAN', 'RENANG', 'POT', 'POHON'];
export const LAND_LABEL: Record<LandKind, string> = { RUMPUT: 'Rumput', PAVING: 'Paving', IKAN: 'Kolam ikan', RENANG: 'Kolam renang', POT: 'Pot tanaman', POHON: 'Pohon' };
export const LAND_MATS: Record<LandKind, [string, string][]> = {
  RUMPUT: GRASS_MATS.map((k) => [k, GRASS[k].label]),
  PAVING: [['BLOCK', 'Paving block'], ['ANDESIT', 'Batu andesit'], ['KORAL', 'Koral sikat'], ['GRASS', 'Grass block'], ['PIJAK', 'Batu pijak']],
  IKAN: [['BETON', 'Beton'], ['BATA', 'Bata']],
  RENANG: POOL_MATS,
  POT: [['BATA', 'Bata merah'], ['HEBEL', 'Hebel'], ['BETON', 'Beton'], ['BATU_KALI', 'Batu kali'], ['JADI', 'Pot jadi']],
  POHON: Object.entries(TREES).map(([k, v]) => [k, v.label]),
};
export const landMat = (e: RabLand) => (LAND_MATS[e.kind].some(([k]) => k === e.mat) ? e.mat! : LAND_MATS[e.kind][0][0]);
export const landMatLabel = (e: RabLand) => LAND_MATS[e.kind].find(([k]) => k === landMat(e))![1];

/** Tebal bawaan dinding pot per bahan (m). */
const POT_T: Record<string, number> = { BATA: 0.12, HEBEL: 0.1, BETON: 0.08, BATU_KALI: 0.2, JADI: 0.03 };
/** Alas beton pot (di atas dak / lantai), rollag di tanah, lapisan kerikil, dan jarak tanah dari bibir (m). */
const POT_BASE = 0.08;
const GRAVEL = 0.1;
const SOIL_GAP = 0.05;
/** Pelat dasar & muka air kolam ikan dari bibirnya (m). */
const POND_BASE = 0.12;
const POND_FREE = 0.12;
const COPING = 0.04;
const LIFT = { RUMPUT: 0.03, PAVING: 0.05 };
/** Batu pijak 40 × 40 cm, jarak as 60 cm. */
const STEP = { s: 0.4, gap: 0.6 };

export const landOf = (site: RabSiteModel, floor?: number): RabLand[] => (site.land || []).filter((e) => floor == null || e.floor === floor);
export const landById = (site: RabSiteModel, id: string | null | undefined) => (id ? site.land?.find((e) => e.id === id) : undefined);
export const saveLand = (site: RabSiteModel, e: RabLand): RabSiteModel => ({ ...site, land: site.land?.some((x) => x.id === e.id) ? site.land.map((x) => (x.id === e.id ? e : x)) : [...(site.land || []), e] });
export const dropLand = (site: RabSiteModel, id: string): RabSiteModel => {
  const land = (site.land || []).filter((e) => e.id !== id);
  return { ...site, land: land.length ? land : undefined };
};

/** Batas tinggi (atau kedalaman) yang bisa diseret di 3D. */
export const HEIGHT_OF: Record<'POT' | 'POHON', [number, number]> = { POT: [0.2, 2], POHON: [0.5, 15] };
export const POND_D: [number, number] = [0.3, 3];
export const POND_H: [number, number] = [-0.2, 1.2];

/** Ukuran yang berlaku (isian kosong = bawaan). */
export function landDims(e: RabLand) {
  const mat = landMat(e);
  if (e.kind === 'RENANG') {
    const p = poolDims(e);
    return { mat, t: p.t, h: p.h, d: p.max, plant: 'KOSONG', gap: 0.4, finish: 'PLESTER' as const };
  }
  const t = e.kind === 'POT' ? (e.t ?? POT_T[mat]) : e.kind === 'IKAN' ? (e.t ?? (mat === 'BATA' ? 0.12 : 0.15)) : (e.t ?? 0.1);
  return {
    mat,
    t: e.kind === 'POT' || e.kind === 'IKAN' ? Math.min(t, Math.max(0.02, maxInset(e))) : t,
    h: e.h ?? (e.kind === 'POT' ? 0.5 : e.kind === 'POHON' ? (TREES[mat]?.h ?? 4) : e.kind === 'IKAN' ? 0.1 : e.kind === 'RUMPUT' ? landGrass(e).h : 0),
    d: e.d ?? 0.8,
    plant: e.plant ?? 'SEMAK',
    gap: e.gap ?? PLANTS[e.plant ?? 'SEMAK']?.gap ?? 0.4,
    finish: e.finish ?? 'PLESTER',
  };
}

const NEW: Record<LandKind, Partial<RabLand> & { w: number; l: number }> = {
  RUMPUT: { w: 3, l: 2 },
  PAVING: { w: 3, l: 1.2, edge: true },
  IKAN: { w: 2, l: 1.4 },
  RENANG: { w: 6, l: 3, d: 1.2, d2: 1.6 },
  POT: { w: 1.2, l: 0.4 },
  POHON: { w: 3, l: 3 },
};
export function newLand(kind: LandKind, floor: number, x: number, y: number, id: string, mat?: string): RabLand {
  const e: RabLand = { id, floor, kind, x: r2(x), y: r2(y), ...NEW[kind], ...(mat ? { mat } : {}) };
  if (kind === 'POHON') return setMat(e, landMat(e));
  if (kind === 'RENANG' && mat === 'INFINITY') return { ...e, mat: 'MOSAIK', h: 0.6, inf: [2], lights: 4 };
  return kind === 'POT' && mat === 'JADI' ? { ...e, w: 0.4, l: 0.4, shape: 'OVAL' } : e;
}
/** Ganti bahan; ukuran bawaan pohon & pot jadi ikut jenis barunya. */
export function setMat(e: RabLand, mat: string): RabLand {
  if (e.kind === 'POHON') {
    const [a, b] = [TREES[e.mat ?? ''], TREES[mat]];
    const own = a && e.h != null && (Math.abs(e.h - a.h) > 0.01 || Math.abs(e.w - a.w) > 0.01);
    return { ...e, mat, ...(own ? {} : { h: b.h, w: b.w, l: b.w }) };
  }
  if (e.kind === 'POT' && mat === 'JADI') return { ...e, mat, t: undefined, shape: 'OVAL', pts: undefined, w: Math.min(e.w, e.l, 1), l: Math.min(e.w, e.l, 1) };
  if (e.kind === 'RENANG') return { ...e, mat, tile: undefined };
  return { ...e, mat, ...(e.kind === 'POT' || e.kind === 'IKAN' ? { t: undefined } : {}) };
}

// ---------------------------------------------------------------- elevasi

/** Muka tanah di 3D digambar 11 cm di bawah lantai bila rumahnya rata dengan tanah. */
const groundDrop = (site: RabSiteModel) => (elev0(site) < 0.11 ? Math.min(0, elev0(site) - 0.11) : 0);
interface Under {
  /** Muka lantai / tanah di bawah titik tengah (z model 3D). */
  z: number;
  /** Di atas tanah asli (bukan lantai ruangan / dak). */
  soil: boolean;
  /** Berdiri di atas dak lantai atas. */
  dak: boolean;
  tilt?: [number, number, number];
}
export function landUnder(site: RabSiteModel, e: RabLand): Under {
  const base = floorBases(site);
  const low = Math.min(...(floorsOf(site).length ? floorsOf(site) : [e.floor]));
  const pos = layoutSite(site);
  const polyOf = (r: RabSiteModel['rooms'][number]) => (pos.get(r.id) ? roomPolyOf(r, pos.get(r.id)!) : null);
  const z = coverZ(site, polyOf, base, e.floor, e.x, e.y);
  const P = landPoly(e);
  if (z != null) {
    const pts = P.map((p) => [p[0], p[1], coverZ(site, polyOf, base, e.floor, p[0], p[1])] as const).filter((p) => p[2] != null && Math.abs(p[2] - z) < 0.6).map((p): [number, number, number] => [p[0], p[1], p[2]! - z]);
    const tl = pts.length >= 3 ? fitPlane(pts) : null;
    return { z, soil: false, dak: e.floor !== low, ...(tl ? { tilt: tl } : {}) };
  }
  if (e.floor !== low) return { z: base.get(e.floor) ?? 0, soil: false, dak: true };
  const c = buildingCenter(site, pos);
  const at = (x: number, y: number) => groundAt(site, x, y, c);
  const g = at(e.x, e.y);
  const slope = Number(site.ground?.slope_pct) > 0;
  const tl = slope ? fitPlane([[e.x + 1, e.y, at(e.x + 1, e.y) - g], [e.x - 1, e.y, at(e.x - 1, e.y) - g], [e.x, e.y + 1, at(e.x, e.y + 1) - g], [e.x, e.y - 1, at(e.x, e.y - 1) - g]]) : null;
  return { z: r3(g + groundDrop(site)), soil: true, dak: false, ...(tl ? { tilt: tl } : {}) };
}

/** Kolam yang memotong tanah & lantai di atasnya (garis luar badannya). */
export const pitsOf = (site: RabSiteModel, floor: number): Pt[][] => landOf(site, floor).filter((e) => e.kind === 'IKAN' && landDims(e).h - landDims(e).d < 0.02).map(landPoly).concat(landOf(site, floor).filter((e) => e.kind === 'RENANG').flatMap(poolPits));
/** Elemen yang duduk di atas rumput / paving, jadi luas di bawahnya tidak dihitung. */
function onTop(site: RabSiteModel, e: RabLand): Pt[][] {
  const over = landOf(site, e.floor).filter((o) => o.id !== e.id && (o.kind === 'IKAN' || o.kind === 'RENANG' || (o.kind === 'POT' && landMat(o) !== 'JADI') || (o.kind === 'PAVING' && e.kind === 'RUMPUT' && landMat(o) !== 'PIJAK')));
  const pos = layoutSite(site);
  const inside = !!roomUnder(site, e.floor, e.x, e.y);
  return [...over.map(landPoly), ...over.filter((o) => o.kind === 'RENANG' && o.inf).flatMap((o) => bakOf(o).map((b) => toWorld(o, b.out))), ...(inside ? [] : site.rooms.filter((r) => !r.area && floorKey(r) === e.floor && pos.get(r.id)).map((r) => roomPolyOf(r, pos.get(r.id)!)))];
}
export const netArea = (site: RabSiteModel, e: RabLand) => minusPolys(landPoly(e), onTop(site, e)).area;

/** Batu pijak: titik tengah lokal. */
function steps(e: RabLand): Pt[] {
  const shape = landShape(e);
  const n = (v: number) => Math.max(1, Math.round((v - STEP.s) / STEP.gap) + 1);
  const [a, b] = [n(e.w), n(e.l)];
  const out: Pt[] = [];
  for (let i = 0; i < a; i++)
    for (let j = 0; j < b; j++) {
      const p: Pt = [(i - (a - 1) / 2) * STEP.gap, (j - (b - 1) / 2) * STEP.gap];
      if (pointInPoly(shape, p[0], p[1])) out.push(p);
    }
  return out.length ? out : [[0, 0]];
}
/** Titik tanam (lokal), berselang-seling, di dalam dinding pot. */
export function plantSpots(e: RabLand): Pt[] {
  const D = landDims(e);
  if (D.plant === 'KOSONG' || !PLANTS[D.plant]) return [];
  const inner = offsetLoop(landShape(e), -D.t);
  const [us, vs] = [inner.map((p) => p[0]), inner.map((p) => p[1])];
  const [W, L] = [Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs)];
  const [a, b] = [Math.max(1, Math.floor(W / D.gap + 1e-6)), Math.max(1, Math.floor(L / D.gap + 1e-6))];
  const out: Pt[] = [];
  for (let i = 0; i < a; i++)
    for (let j = 0; j < b; j++) {
      const p: Pt = [Math.min(...us) + (W * (i + 0.5)) / a, Math.min(...vs) + (L * (j + 0.5)) / b];
      if (pointInPoly(inner, p[0], p[1])) out.push(p);
    }
  return out.length ? out : [[0, 0]];
}

// ---------------------------------------------------------------- peringatan

export function landWarnings(site: RabSiteModel, e: RabLand): string[] {
  const D = landDims(e);
  const out: string[] = [];
  const P = landPoly(e);
  const U = landUnder(site, e);
  if (e.kind !== 'POHON' && hitsWall(site, e, P)) out.push(e.kind === 'RUMPUT' || e.kind === 'PAVING' ? 'Masuk ke bawah dinding rumah (bagian di dalam rumah tidak dihitung)' : 'Menabrak dinding rumah');
  if (e.kind === 'POHON' && roomUnder(site, e.floor, e.x, e.y)) out.push('Batangnya di dalam ruangan');
  if (e.kind === 'POHON' && U.dak) out.push('Pohon di atas dak, pakai pot besar dan minta dicek perencana struktur');
  for (const o of landOf(site, e.floor)) {
    if (o.id === e.id) continue;
    const hard = (k: RabLand) => k.kind === 'IKAN' || k.kind === 'RENANG' || k.kind === 'POT';
    if (hard(e) && hard(o) && overlapArea(P, landPoly(o)) > 0.01) out.push(`Menimpa ${LAND_LABEL[o.kind].toLowerCase()} lain`);
    if (e.kind === o.kind && (e.kind === 'RUMPUT' || e.kind === 'PAVING') && overlapArea(P, landPoly(o)) > 0.05) out.push(`Bertumpuk dengan ${LAND_LABEL[o.kind].toLowerCase()} lain, luasnya terhitung dua kali`);
    if (e.kind === 'POHON' && (o.kind === 'IKAN' || o.kind === 'RENANG') && pointInPoly(landPoly(o), e.x, e.y)) out.push('Batangnya di dalam kolam');
  }
  if (e.kind === 'RUMPUT' || e.kind === 'PAVING') {
    const kind = e.kind === 'RUMPUT' ? 'TAMAN' : 'PARKIR';
    const pos = layoutSite(site);
    const dup = site.rooms.some((r) => r.area?.kind === kind && floorKey(r) === e.floor && pos.get(r.id) && overlapArea(P, roomPolyOf(r, pos.get(r.id)!)) > 0.05) || (site.areas || []).some((a) => a.kind === kind && (a.floor ?? 1) === e.floor && !a.attach && overlapArea(P, [[a.x, a.y], [a.x + a.w, a.y], [a.x + a.w, a.y + a.h], [a.x, a.y + a.h]]) > 0.05);
    if (e.kind === 'RUMPUT' && site.rooms.some((r) => areaGrass(r) && floorKey(r) === e.floor && pos.get(r.id) && overlapArea(P, roomPolyOf(r, pos.get(r.id)!)) > 0.05)) out.push('Area di bawahnya sudah berlantai rumput dan dihitung di RAB, hapus salah satunya');
    else if (dup) out.push(kind === 'TAMAN' ? 'Area Taman di bawahnya sudah menghitung rumput di RAB, hapus salah satunya' : 'Area Parkir di bawahnya sudah menghitung paving di RAB, hapus salah satunya');
  }
  if ((e.kind === 'POT' || e.kind === 'IKAN' || e.kind === 'RENANG') && U.dak) {
    const kg = Math.round(landLoad(e) / 10) * 10;
    if (kg > 250) out.push(`Beban di atas dak ± ${kg.toLocaleString('id-ID')} kg/m², minta dicek perencana struktur`);
  }
  if (e.kind === 'RENANG') {
    const p = poolDims(e);
    if (U.dak) out.push('Kolam renang di atas dak wajib dihitung perencana struktur');
    if (U.dak && p.h < p.max + p.base - 0.01) out.push('Kolamnya menembus dak, tinggikan bibirnya atau dangkalkan');
    if (!U.dak && p.max + p.base - p.h > 0.6 && hitsWall(site, e, offsetLoop(P, 1))) out.push('Galiannya kurang dari 1 m dari dinding rumah, minta dicek supaya pondasi tidak longsor');
    if (p.inf.length && bakTop(e) < 0.02 && !U.tilt) out.push('Bak limpahannya di bawah tanah, tinggikan bibir kolam supaya air infinity terlihat jatuh');
    if (Math.min(e.w, e.l) - 2 * p.t < 1.2) out.push('Ruang airnya sangat sempit untuk berenang');
    if (Math.abs(p.d2 - p.d) / Math.max(0.1, e.w) > 1 / 7) out.push('Dasarnya terlalu miring (lebih dari 1:7), panjangkan kolam atau samakan dalamnya');
  }
  if (e.kind === 'IKAN') {
    if (U.dak && D.h < D.d + POND_BASE - 0.01) out.push('Kolamnya menembus dak, tinggikan bibirnya atau dangkalkan');
    if (Math.min(e.w, e.l) - 2 * D.t < 0.5) out.push('Ruang airnya sangat sempit');
  }
  return [...new Set(out)];
}
/** Berat penuh per m² tapak (kg/m²): tanah basah 1.700, air 1.000, beton 2.400 kg/m³. */
export function landLoad(e: RabLand): number {
  const D = landDims(e);
  if (e.kind === 'RENANG') return poolDims(e).avg * 1000 + poolDims(e).base * 2400;
  return e.kind === 'IKAN' ? D.d * 1000 + POND_BASE * 2400 : (D.h - SOIL_GAP - POT_BASE) * 1700 + POT_BASE * 2400;
}

// ---------------------------------------------------------------- 3D

export type LandTex = 'GRASS' | 'TURF' | 'PAVE' | 'STONE' | 'PEBBLE' | 'CONCRETE' | 'PLASTER' | 'BRICK' | 'ROCK' | 'WATER' | 'SOIL' | 'LEAF' | 'MOSAIC' | 'METAL' | 'GLOW' | 'PLAIN';
export interface LandPart {
  solid: Solid3;
  color: string;
  tx: LandTex;
  /** Rumput: helai 3D setinggi `h` m di muka atasnya. */
  blade?: { h: number; mat: string };
  /** Pohon: diganti model sungguhan di mode Super Realistis. */
  tree?: { x: number; y: number; z: number; h: number; w: number; palm: boolean };
}
const PAVE_LOOK: Record<string, [string, LandTex]> = { BLOCK: ['#b9b2a8', 'PAVE'], ANDESIT: ['#6b6f73', 'STONE'], KORAL: ['#b8a58c', 'PEBBLE'], GRASS: ['#9fb08a', 'PAVE'], PIJAK: ['#8d8f8e', 'STONE'] };
const POT_LOOK: Record<string, [string, LandTex]> = { BATA: ['#b5694c', 'BRICK'], HEBEL: ['#e3e3de', 'CONCRETE'], BETON: ['#c4c2bb', 'CONCRETE'], BATU_KALI: ['#8f8a80', 'ROCK'], JADI: ['#b9603c', 'PLAIN'] };
const WATER = '#4aa3b5';
const SOIL = '#6b4f3a';

const meshOf = (t: Tris, tx: (c: string) => LandTex): LandPart[] => [...t].map(([color, tris]) => ({ solid: { type: 'mesh', tris }, color, tx: tx(color) }));
/** Hamparan (rumput / paving) setebal `t`, muka atasnya `up` di atas permukaan; dipotong kolam. */
function sheet(P: Pt[], pits: Pt[][], U: Under, up: number, t: number, color: string, tx: LandTex, z = U.z): LandPart[] {
  const mk = (poly: Pt[], holes?: Pt[][]): LandPart => ({ solid: { type: 'prism', poly, ...(holes?.length ? { holes } : {}), z0: r3(z + up - t), z1: r3(z + up), ...(U.tilt ? { tilt: U.tilt } : {}) }, color, tx });
  const near = pits.filter((h) => overlapArea(P, h) > 1e-4);
  if (near.every((h) => h.every((p) => pointInPoly(P, p[0], p[1])))) return [mk(P, near)];
  return minusPolys(P, near).quads.map((q) => mk(q));
}
export function landParts(site: RabSiteModel, e: RabLand): LandPart[] {
  const D = landDims(e);
  const U = landUnder(site, e);
  const S = landShape(e);
  const P = toWorld(e, S);
  const W = (l: Pt[]) => toWorld(e, l);
  const pits = pitsOf(site, e.floor);
  const out: LandPart[] = [];
  const prism = (poly: Pt[], a: number, b: number, color: string, tx: LandTex, holes?: Pt[][]) => {
    if (b - a > 0.002) out.push({ solid: { type: 'prism', poly, ...(holes ? { holes } : {}), z0: r3(U.z + a), z1: r3(U.z + b) }, color, tx });
  };
  if (e.kind === 'RENANG') return poolParts(e, U.z, U.tilt ? -Math.abs(U.tilt[1] * e.w) / 2 - Math.abs(U.tilt[2] * e.l) / 2 : 0);
  if (e.kind === 'RUMPUT') return sheet(P, pits, U, LIFT.RUMPUT, U.soil ? 0.15 : 0.03, landGrass(e).color, landGrass(e).tx).map((p) => ({ ...p, blade: { h: D.h, mat: D.mat } }));
  if (e.kind === 'PAVING') {
    const [c, tx] = PAVE_LOOK[D.mat];
    if (D.mat === 'PIJAK') return steps(e).flatMap((p) => sheet(W([[p[0] - STEP.s / 2, p[1] - STEP.s / 2], [p[0] + STEP.s / 2, p[1] - STEP.s / 2], [p[0] + STEP.s / 2, p[1] + STEP.s / 2], [p[0] - STEP.s / 2, p[1] + STEP.s / 2]]), pits, U, LIFT.PAVING, 0.05, e.color ?? c, tx));
    const rim = e.edge && maxInset(e) > 0.12 ? W(offsetLoop(S, -0.1)) : null;
    out.push(...sheet(rim ?? P, pits, U, LIFT.PAVING, 0.12, e.color ?? c, tx));
    if (rim) {
      if (!pits.some((h) => overlapArea(P, h) > 1e-4)) out.push({ solid: { type: 'prism', poly: P, holes: [rim], z0: r3(U.z - 0.1), z1: r3(U.z + 0.09), ...(U.tilt ? { tilt: U.tilt } : {}) }, color: '#cfccc4', tx: 'CONCRETE' });
      else out.push(...minusPolys(P, [rim, ...pits]).quads.map((q): LandPart => ({ solid: { type: 'prism', poly: q, z0: r3(U.z - 0.1), z1: r3(U.z + 0.09), ...(U.tilt ? { tilt: U.tilt } : {}) }, color: '#cfccc4', tx: 'CONCRETE' })));
    }
    return out;
  }
  if (e.kind === 'IKAN') {
    const inner = W(offsetLoop(S, -D.t));
    const bed = D.h - D.d;
    prism(P, bed - POND_BASE, bed, '#8a8880', 'CONCRETE');
    prism(P, bed, D.h, '#77756d', D.h > 0.15 ? 'ROCK' : 'CONCRETE', [inner]);
    prism(W(offsetLoop(S, 0.05)), D.h, D.h + COPING, '#5f6366', 'STONE', [W(offsetLoop(S, -D.t - 0.03))]);
    const top = D.h - POND_FREE;
    if (top - bed > 0.05) {
      prism(inner, bed, bed + 0.012, '#2f5d5c', 'PLAIN');
      prism(inner, top - 0.012, top, WATER, 'WATER');
      // Ikan koi berenang tepat di bawah muka air.
      const t: Tris = new Map();
      const n = clamp(Math.round(polyArea(S) * 1.5), 2, 12);
      const R = offsetLoop(S, -D.t - 0.18);
      for (let i = 0; i < n; i++) {
        const [a, k] = [i * 2.4, Math.sqrt((i + 0.6) / n) * 0.8];
        const p: Pt = [(Math.cos(a) * k * (e.w - 2 * D.t)) / 2, (Math.sin(a) * k * (e.l - 2 * D.t)) / 2];
        if (!pointInPoly(R, p[0], p[1])) continue;
        const c = ['#f97316', '#f8fafc', '#dc2626', '#fbbf24'][i % 4];
        const [ca, sa] = [Math.cos(a * 1.7), Math.sin(a * 1.7)];
        const q = (u: number, v: number, z: number): P3 => [...landWorld(e, p[0] + u * ca - v * sa, p[1] + u * sa + v * ca), U.z + top - 0.05 + z];
        const [H, T1, L1, R1, X, Y] = [q(0.14, 0, 0), q(-0.12, 0, 0), q(0.04, 0.035, 0), q(0.04, -0.035, 0), q(-0.19, 0.045, 0), q(-0.19, -0.045, 0)];
        const l = t.get(c) ?? [];
        l.push(H, L1, R1, L1, T1, R1, T1, X, Y);
        t.set(c, l);
      }
      out.push(...meshOf(t, () => 'PLAIN'));
    }
    if (e.jet) {
      const [x, y] = landWorld(e, 0, 0);
      out.push({ solid: { type: 'cyl', x, y, r: 0.12, z0: U.z + bed, z1: U.z + top + 0.12 }, color: '#7b7f80', tx: 'STONE' });
      out.push({ solid: { type: 'cone', x, y, r0: 0.03, r1: 0.1, z0: U.z + top + 0.12, z1: U.z + top + 0.55 }, color: '#d7eef4', tx: 'WATER' });
    }
    return out;
  }
  if (e.kind === 'POT') {
    const [mc, mt] = POT_LOOK[D.mat];
    const [c, tx]: [string, LandTex] = e.finish === 'BATU_ALAM' ? [e.color ?? '#7b7468', 'ROCK'] : D.mat === 'JADI' || e.finish === 'EKSPOS' || D.mat === 'BATU_KALI' ? [e.color ?? mc, mt] : [e.color ?? '#e9e3d8', 'PLASTER'];
    const soil = D.h - SOIL_GAP;
    if (D.mat === 'JADI') {
      const [r, [x, y]] = [e.w / 2, [e.x, e.y]];
      out.push({ solid: { type: 'cone', x, y, r0: r * 0.68, r1: r, z0: U.z, z1: r3(U.z + D.h) }, color: c, tx });
      out.push({ solid: { type: 'cyl', x, y, r: r - 0.03, z0: r3(U.z + D.h - 0.02), z1: r3(U.z + D.h + 0.004) }, color: SOIL, tx: 'SOIL' });
    } else {
      const inner = W(offsetLoop(S, -D.t));
      prism(P, U.soil ? -0.1 : 0, D.h, c, tx, [inner]);
      prism(inner, 0, soil, SOIL, 'SOIL');
    }
    const t: Tris = new Map();
    const h = PLANTS[D.plant]?.h ?? 0.4;
    plantSpots(e).forEach((p, i) => plantTris(t, D.plant, ...landWorld(e, p[0], p[1]), U.z + (D.mat === 'JADI' ? D.h : soil), h, Math.min(D.gap, 1.2), i + 1));
    out.push(...meshOf(t, () => 'LEAF'));
    return out;
  }
  const palm = TREES[D.mat]?.form === 'PALEM';
  const tree = { x: e.x, y: e.y, z: U.z, h: D.h, w: e.w, palm };
  return meshOf(treeTris(D.mat, e.x, e.y, U.z, e.w, D.h), (c) => (c === '#7a5b41' ? 'PLAIN' : 'LEAF')).map((p) => ({ ...p, tree }));
}
/** Puncak & dasar elemen (z model 3D), untuk pegangan. */
export function landTop(site: RabSiteModel, e: RabLand): { z: number; top: number; bot: number } {
  const D = landDims(e);
  const z = landUnder(site, e).z;
  if (e.kind === 'IKAN' || e.kind === 'RENANG') return { z, top: r3(z + D.h), bot: r3(z + D.h - D.d) };
  return { z, top: r3(z + (e.kind === 'RUMPUT' ? LIFT.RUMPUT : e.kind === 'PAVING' ? LIFT.PAVING : D.h)), bot: z };
}

// ---------------------------------------------------------------- denah

export function landText(e: RabLand): string {
  const D = landDims(e);
  if (e.kind === 'POHON') return `${landMatLabel(e)} t. ${f(D.h)} m`;
  if (e.kind === 'POT') return `Pot ${landMatLabel(e).toLowerCase().replace('pot jadi', 'jadi')} t. ${f(D.h * 100)} cm`;
  if (e.kind === 'RENANG') {
    const p = poolDims(e);
    return `${p.inf.length ? 'Infinity pool' : 'Kolam renang'} dalam ${f(p.d)}${p.d === p.d2 ? '' : `–${f(p.d2)}`} m`;
  }
  if (e.kind === 'IKAN') return `Kolam ikan dalam ${f(D.d * 100)} cm`;
  return `${e.kind === 'RUMPUT' ? `Rumput ${landMatLabel(e).toLowerCase()}` : landMatLabel(e)} ${f(polyArea(landShape(e)))} m²`;
}
/** Nama elemen untuk daftar: "Kolam renang", atau bernomor bila jenisnya lebih dari satu. */
export function landNames(site: RabSiteModel): Map<string, string> {
  const label = (e: RabLand) => (e.kind === 'RENANG' && poolDims(e).inf.length ? 'Infinity pool' : e.kind === 'PAVING' && landMat(e) === 'PIJAK' ? 'Batu pijak' : LAND_LABEL[e.kind]);
  const all = landOf(site);
  const n = new Map<string, number>();
  return new Map(all.map((e) => {
    const t = label(e);
    n.set(t, (n.get(t) ?? 0) + 1);
    return [e.id, all.filter((o) => label(o) === t).length > 1 ? `${t} ${n.get(t)}` : t];
  }));
}
export const LAND_INK: Record<LandKind, string> = { RUMPUT: '#4d7c0f', PAVING: '#78716c', IKAN: '#0284c7', RENANG: '#0e7490', POT: '#9a5b3a', POHON: '#15803d' };
export function landPrims(site: RabSiteModel, floor: number): { prims: Prim[]; pts: Pt[] } {
  const prims: Prim[] = [];
  const pts: Pt[] = [];
  const at = site.rooms.some((r) => areaGrass(r)) ? layoutSite(site) : null;
  if (at)
    for (const r of site.rooms) {
      if (!areaGrass(r) || floorKey(r) !== floor || r.view_hidden || !at.get(r.id)) continue;
      const P = roomPolyOf(r, at.get(r.id)!);
      const over = landOf(site, floor).filter((e) => e.kind !== 'POHON').map(landPoly);
      const g = Math.max(0.45, Math.sqrt(polyArea(P) / 90));
      const [xs, ys] = [P.map((p) => p[0]), P.map((p) => p[1])];
      let row = 0;
      for (let y = Math.min(...ys) + g / 2; y < Math.max(...ys); y += g, row++)
        for (let x = Math.min(...xs) + g * (row % 2 ? 0.9 : 0.4); x < Math.max(...xs); x += g) {
          if (![-0.12, 0.12].every((d) => pointInPoly(P, x + d, y) && pointInPoly(P, x, y + d)) || over.some((q) => pointInPoly(q, x, y))) continue;
          for (const s of [-1, 1]) prims.push({ k: 'L', layer: 'VEGETASI', x1: r3(x), y1: r3(y), x2: r3(x + s * 0.045), y2: r3(y - 0.08), c: LAND_INK.RUMPUT });
        }
    }
  for (const e of landOf(site, floor)) {
    const D = landDims(e);
    const S = landShape(e);
    const c = LAND_INK[e.kind];
    const line = (a: Pt, b: Pt, w?: number) => {
      const [p, q] = [landWorld(e, a[0], a[1]), landWorld(e, b[0], b[1])];
      prims.push({ k: 'L', layer: 'VEGETASI', x1: p[0], y1: p[1], x2: q[0], y2: q[1], c, ...(w ? { w } : {}) });
    };
    const loop = (l: Pt[], w?: number) => l.forEach((p, i) => line(p, l[(i + 1) % l.length], w));
    /** Garis pendek berjajar di dalam bentuknya. */
    const dash = (inner: Pt[], step: number, len: number, rise = 0) => {
      const g = Math.max(step, Math.sqrt(polyArea(inner) / 90));
      const [us, vs] = [inner.map((p) => p[0]), inner.map((p) => p[1])];
      let row = 0;
      for (let v = Math.min(...vs) + g / 2; v < Math.max(...vs); v += g, row++)
        for (let u = Math.min(...us) + g * (row % 2 ? 0.9 : 0.4); u < Math.max(...us); u += g) if (pointInPoly(inner, u - len / 2, v) && pointInPoly(inner, u + len / 2, v)) for (const s of rise ? [-1, 1] : [0]) line([u + (rise ? 0 : -len / 2), v], [u + (rise ? (s * len) / 2 : len / 2), v - rise], 0.6);
    };
    if (e.kind === 'POHON') {
      loop(S);
      const r = e.w / 2;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 2 * Math.PI;
        line([Math.cos(a) * r * 0.12, Math.sin(a) * r * 0.12], [Math.cos(a) * r * (i % 2 ? 0.55 : 0.8), Math.sin(a) * r * (i % 2 ? 0.55 : 0.8)], 0.7);
      }
    } else if (e.kind === 'PAVING' && D.mat === 'PIJAK') for (const p of steps(e)) loop([[p[0] - 0.2, p[1] - 0.2], [p[0] + 0.2, p[1] - 0.2], [p[0] + 0.2, p[1] + 0.2], [p[0] - 0.2, p[1] + 0.2]]);
    else {
      loop(S, 1.3);
      if (e.kind === 'RUMPUT') dash(S, 0.45, 0.09, 0.08);
      if (e.kind === 'PAVING') {
        dash(S, 0.4, 0.24);
        if (e.edge && maxInset(e) > 0.12) loop(offsetLoop(S, -0.1));
      }
      if (e.kind === 'IKAN') {
        const I = offsetLoop(S, -D.t);
        loop(I);
        dash(offsetLoop(S, -D.t - 0.04), 0.4, 0.2);
        if (e.jet) loop(Array.from({ length: 12 }, (_, i) => [0.12 * Math.cos((i * Math.PI) / 6), 0.12 * Math.sin((i * Math.PI) / 6)] as Pt));
      }
      if (e.kind === 'RENANG') {
        const I = offsetLoop(S, -D.t);
        const s = e.rev ? -1 : 1;
        loop(I);
        dash(offsetLoop(S, -D.t - 0.08), 0.6, 0.3);
        for (const b of bakOf(e)) {
          loop(b.out);
          loop(b.inn, 0.7);
        }
        for (const q of poolLines(e)) loop(q, 0.8);
        const lo = Math.min(...I.map((p) => p[0] * s));
        const hi = Math.max(...I.map((p) => p[0] * s));
        const p = poolDims(e);
        for (const [u, v] of [[lo + Math.min(0.6 + poolSteps(e) * 0.3, (hi - lo) * 0.35), p.d], [hi - 0.45, p.d2]] as [number, number][]) {
          const [x, y] = landWorld(e, u * s, 0);
          prims.push({ k: 'T', layer: 'VEGETASI', x, y, h: 0.12, text: `-${f(v)}` });
        }
      }
      if (e.kind === 'POT') {
        if (D.mat !== 'JADI') loop(offsetLoop(S, -D.t));
        const r = Math.min(0.12, D.gap * 0.3);
        for (const p of plantSpots(e).slice(0, 120)) {
          line([p[0] - r, p[1]], [p[0] + r, p[1]], 0.7);
          line([p[0], p[1] - r], [p[0], p[1] + r], 0.7);
        }
      }
    }
    const P = landPoly(e);
    pts.push(...P);
    const low = Math.max(...P.map((p) => p[1]));
    const small = e.kind === 'POT' || e.kind === 'POHON' || Math.min(e.w, e.l) < 0.8;
    prims.push({ k: 'T', layer: 'VEGETASI', x: r3(e.x), y: r3(small ? low + 0.16 : e.kind === 'RENANG' ? e.y + 0.32 : e.kind === 'RUMPUT' || e.kind === 'PAVING' ? low - 0.16 : e.y), h: small ? 0.11 : 0.14, text: landText(e) });
  }
  return { prims, pts };
}

// ---------------------------------------------------------------- RAB

export interface LandRow {
  name: string;
  unit: string;
  volume: number;
  explain: string;
}
/** Besi per m² satu lapis (dua arah) menurut tipe Dak Lantai proyek, +10% sambungan. */
export const dakLayerKg = (site: RabSiteModel) => {
  const s = rebarSpec(site, 'DAK');
  return (1.1 * (barKg(s.d) + barKg(s.begel_d))) / s.begel_s;
};
/** Bongkahan volume satu elemen; kunci sama dengan baris RAB-nya. */
export function landRows1(site: RabSiteModel, e: RabLand): LandRow[] {
  const D = landDims(e);
  const U = landUnder(site, e);
  const S = landShape(e);
  const rows: LandRow[] = [];
  const add = (name: string, unit: string, volume: number, explain: string) => {
    if (volume > 0.0005) rows.push({ name, unit, volume, explain });
  };
  const area = polyArea(S);
  const size = e.shape === 'BEBAS' ? `${f(area)} m²` : `${f(e.w)} × ${f(e.l)} m${e.shape === 'OVAL' ? ' oval' : ''}`;
  if (e.kind === 'RUMPUT' || e.kind === 'PAVING') {
    const net = netArea(site, e);
    const why = `${size}${net < area - 0.01 ? ` dikurangi elemen di atasnya = ${f(net)} m²` : ''}`;
    if (e.kind === 'RUMPUT') {
      rows.push(...grassRows(net, why, D.mat, landMatLabel(e), D.t));
      return rows;
    }
    if (D.mat === 'PIJAK') {
      const n = steps(e).length;
      add('Pasang batu pijak taman 40 × 40 cm', 'bh', n, `${size}, jarak as 60 cm`);
      return rows;
    }
    const wet = D.mat === 'ANDESIT' || D.mat === 'KORAL';
    if (wet) add('Rabat beton alas batu taman t=7cm', 'm3', net * 0.07, `${why} × 7 cm`);
    else add('Urugan pasir alas paving t=5cm', 'm3', net * 0.05, `${why} × 5 cm`);
    add({ BLOCK: 'Pasang paving block t=6cm', ANDESIT: 'Pasang batu andesit taman', KORAL: 'Pasang koral sikat', GRASS: 'Pasang grass block t=8cm' }[D.mat]!, 'm2', net, why);
    if (e.edge) add('Pasang kanstin beton taman', "m'", polyLen(S), `keliling ${size}`);
    return rows;
  }
  const per = polyLen(S);
  const inner = offsetLoop(S, -D.t);
  const [ia, ip] = [polyArea(inner), polyLen(inner)];
  const mid = polyLen(offsetLoop(S, -D.t / 2));
  if (e.kind === 'RENANG') return poolRows(e, dakLayerKg(site), U.dak);
  const steel = rebarSpec(site, 'DAK').n * dakLayerKg(site);
  if (e.kind === 'IKAN') {
    const deep = Math.max(0, D.d + POND_BASE - D.h);
    const pit = polyArea(offsetLoop(S, 0.2));
    const under = deep > 0.01;
    add('Galian tanah kolam ikan', 'm3', under ? pit * (deep + 0.05) : 0, `${size} + ruang kerja 20 cm tiap sisi × dalam ${f(deep + 0.05)} m`);
    add('Lantai kerja kolam ikan t=5cm', 'm3', under ? pit * 0.05 : 0, 'dasar galian × 5 cm');
    add('Beton kolam ikan', 'm3', area * POND_BASE + (D.mat === 'BETON' ? mid * D.t * D.d : 0), `dasar ${f(POND_BASE * 100)} cm${D.mat === 'BETON' ? ` + dinding ${f(D.t * 100)} cm × ${f(D.d)} m` : ''}; pakai campuran kedap air`);
    add('Pembesian kolam ikan', 'kg', steel * (area + (D.mat === 'BETON' ? mid * D.d : 0)), 'tipe besi Dak Lantai proyek, dasar & dinding beton, +10% sambungan (perkiraan)');
    add('Bekisting kolam ikan', 'm2', per * POND_BASE + (D.mat === 'BETON' ? (per + ip) * D.d : 0), D.mat === 'BETON' ? 'muka dalam & luar dinding, tepi pelat dasar' : 'tepi pelat dasar');
    add('Pasangan bata merah dinding kolam ikan', 'm2', D.mat === 'BATA' ? mid * D.d : 0, `keliling ${f(mid)} m × ${f(D.d)} m`);
    add('Plester & acian dalam kolam ikan', 'm2', ia + ip * D.d, 'dasar + dinding, muka dalam');
    add('Waterproofing kolam ikan', 'm2', ia + ip * D.d, 'dasar + dinding, muka dalam');
    add('Pasang batu alam luar kolam ikan', 'm2', D.h > 0.15 ? per * D.h : 0, `keliling × ${f(D.h)} m di atas tanah`);
    add('Bibir kolam batu andesit', "m'", per, `keliling ${size}`);
    if (e.pump !== false) add('Pompa, filter & pipa kolam ikan', 'set', 1, `air ± ${(Math.round(Math.max(0, D.d - POND_FREE) * ia * 100) * 10).toLocaleString('id-ID')} liter`);
    if (e.jet) add('Air mancur kolam', 'set', 1, '1 set');
    add('Urugan tanah kembali kolam ikan', 'm3', under ? (pit - area) * deep : 0, 'galian dikurangi badan kolam');
    return rows;
  }
  if (e.kind === 'POT') {
    const spots = plantSpots(e).length;
    const P = PLANTS[D.plant];
    if (D.mat === 'JADI') {
      add(`Pot tanaman jadi Ø${f(e.w * 100)} × ${f(D.h * 100)} cm`, 'bh', 1, size);
      add('Tanah subur isi pot', 'm3', Math.PI * (e.w * 0.84 * 0.5) ** 2 * D.h, `${size} × ${f(D.h)} m`);
    } else {
      const closed = !U.soil;
      const soil = Math.max(0, D.h - SOIL_GAP - GRAVEL - (closed ? POT_BASE : 0));
      const wall = mid * D.h;
      const what = `keliling ${f(mid)} m × tinggi ${f(D.h)} m`;
      if (!closed) {
        add('Galian pondasi pot tanaman', 'm3', mid * (D.t + 0.1) * 0.2, `keliling ${f(mid)} m × dalam 20 cm`);
        if (D.mat !== 'BATU_KALI') add('Rollag bata pondasi pot tanaman', "m'", mid, `keliling ${f(mid)} m`);
      } else {
        add('Beton alas pot tanaman t=8cm', 'm3', ia * POT_BASE, `${size}, di atas lantai`);
      }
      if (D.mat === 'BATA') add('Pasangan bata merah pot tanaman', 'm2', wall, what);
      if (D.mat === 'HEBEL') add('Pasangan hebel pot tanaman', 'm2', wall, what);
      if (D.mat === 'BATU_KALI') add('Pasangan batu kali pot tanaman', 'm3', mid * D.t * (D.h + (closed ? 0 : 0.2)), `${what} × ${f(D.t * 100)} cm${closed ? '' : ', termasuk 20 cm di bawah tanah'}`);
      if (D.mat === 'BETON') {
        add('Beton pot tanaman', 'm3', wall * D.t, `${what} × ${f(D.t * 100)} cm`);
        add('Bekisting pot tanaman', 'm2', (per + ip) * D.h, 'muka dalam & luar');
      }
      add('Pembesian pot tanaman', 'kg', steel * ((D.mat === 'BETON' ? wall : 0) + (closed ? ia : 0)), 'tipe besi Dak Lantai proyek +10% sambungan (perkiraan)');
      if (D.finish === 'PLESTER' && D.mat !== 'BATU_KALI') {
        add('Plester & acian luar pot tanaman', 'm2', per * D.h + (area - ia), 'muka luar + bibir');
        add('Cat eksterior pot tanaman', 'm2', per * D.h + (area - ia), 'muka luar + bibir');
      }
      if (D.finish === 'BATU_ALAM') add('Pasang batu alam luar pot tanaman', 'm2', per * D.h + (area - ia), 'muka luar + bibir');
      add('Waterproofing dalam pot tanaman', 'm2', ip * D.h + (closed ? ia : 0), closed ? 'dinding + alas, muka dalam' : 'dinding, muka dalam');
      add('Kerikil drainase pot tanaman t=10cm', 'm3', ia * Math.min(GRAVEL, D.h), `${f(ia)} m² × 10 cm`);
      add('Tanah subur isi pot', 'm3', ia * soil, `${f(ia)} m² × ${f(soil)} m`);
      if (closed) add('Pipa buang pot tanaman PVC 1"', 'titik', Math.max(1, Math.ceil(Math.max(e.w, e.l) / 2)), 'satu titik tiap 2 m');
    }
    if (P && spots) add(`Tanam ${P.label.toLowerCase()} di pot`, 'bh', spots, `jarak ${f(D.gap * 100)} cm`);
    return rows;
  }
  const label = landMatLabel(e).toLowerCase();
  const cls = D.h < 2 ? '< 2 m' : D.h < 4 ? '2–4 m' : D.h < 6 ? '4–6 m' : '> 6 m';
  add(`Tanam pohon ${label} tinggi ${cls}`, 'bh', 1, `tinggi ${f(D.h)} m, tajuk ${f(e.w)} m`);
  const q = clamp(D.h * 0.16, 0.4, 1.2);
  add('Lubang tanam pohon (tanah subur + pupuk kandang)', 'm3', q ** 3, `${f(q)} × ${f(q)} × ${f(q)} m`);
  if (D.h >= 2) add('Penyangga (steger) bambu pohon', 'set', 1, '1 set');
  return rows;
}
function grassRows(net: number, why: string, mat: string, label: string, t: number): LandRow[] {
  const row = (name: string, unit: string, volume: number, explain = why): LandRow => ({ name, unit, volume, explain });
  return [
    row('Pembersihan & perataan tanah taman', 'm2', net),
    ...(mat === 'SINTETIS'
      ? [row('Urugan pasir alas rumput sintetis t=3cm', 'm3', net * 0.03), row('Pasang rumput sintetis', 'm2', net)]
      : [row('Urugan tanah subur taman', 'm3', net * t, `${why} × ${f(t * 100)} cm`), row(`Tanam rumput ${label.toLowerCase()}`, 'm2', net)]),
  ].filter((r) => r.volume > 0.0005);
}
/** Area berlantai rumput: baris yang sama dengan rumput di tab Taman, dikurangi kolam, pot, & paving di atasnya. */
export function areaGrassRows(site: RabSiteModel, r: RabRoom): LandRow[] {
  const g = areaGrass(r);
  if (!g) return [];
  const P = roomPolyOf(r, { x: Number(r.x) || 0, y: Number(r.y) || 0, w: Number(r.width) || 1, h: Number(r.length) || 1 });
  const all = polyArea(P);
  const over = landOf(site, floorKey(r)).filter((o) => o.kind === 'IKAN' || o.kind === 'RENANG' || (o.kind === 'POT' && landMat(o) !== 'JADI') || (o.kind === 'PAVING' && landMat(o) !== 'PIJAK')).map(landPoly);
  const net = over.length ? minusPolys(P, over).area : all;
  return grassRows(net, `${r.name} ${f(all)} m²${net < all - 0.01 ? ` dikurangi elemen di atasnya = ${f(net)} m²` : ''}`, g.mat, GRASS[g.mat].label, g.t);
}
/** Baris Saran RAB "Pekerjaan Taman & Kolam". */
export function landRows(site: RabSiteModel): LandRow[] {
  const by = new Map<string, LandRow & { why: Map<string, number> }>();
  for (const rows of [...landOf(site).map((e) => landRows1(site, e)), ...grassAreas(site).map((r) => areaGrassRows(site, r))])
    for (const r of rows) {
      const k = `${r.name}|${r.unit}`;
      const o = by.get(k) ?? { ...r, volume: 0, why: new Map<string, number>() };
      o.volume += r.volume;
      o.why.set(r.explain, (o.why.get(r.explain) ?? 0) + 1);
      by.set(k, o);
    }
  return [...by.values()].map(({ why, ...r }) => ({ ...r, volume: r3(r.volume), explain: [...why].map(([t, n]) => (n > 1 ? `${n} × (${t})` : t)).join(' + ') }));
}

/** Seret bibir / tinggi di 3D. */
export function liftLand(e: RabLand, h: number, free = false): RabLand {
  const q = (v: number) => (free ? r2(v) : Math.round(v * 20) / 20);
  if (e.kind === 'IKAN' || e.kind === 'RENANG') return { ...e, h: r3(clamp(q(h), ...(e.kind === 'IKAN' ? POND_H : POOL_H))) };
  if (e.kind === 'POT' || e.kind === 'POHON') return { ...e, h: r3(clamp(q(h), ...HEIGHT_OF[e.kind])) };
  return e;
}
/** Seret kedalaman kolam renang di sisi dalam / dangkal. */
export const deepPool = (e: RabLand, deep: boolean, d: number, free = false): RabLand => ({ ...e, [deep ? 'd2' : 'd']: r3(clamp(free ? r2(d) : Math.round(d * 20) / 20, ...POOL_D)) });
/** Lampu di dalam air, ikut menyala di mode malam. */
export const landLamps = (site: RabSiteModel, floor: number) => landOf(site, floor).filter((e) => e.kind === 'RENANG' && e.lights).flatMap((e) => { const z = landUnder(site, e).z; return poolLamps(e, z).map((at, i) => ({ key: `pool:${e.id}:${i}`, at })); });
export const deepLand = (e: RabLand, d: number, free = false): RabLand => (e.kind === 'IKAN' ? { ...e, d: r3(clamp(free ? r2(d) : Math.round(d * 20) / 20, ...POND_D)) } : e);
export { landLocal, recenter };
