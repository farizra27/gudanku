/**
 * Revisi 20 Des: warna cat dinding per ruangan & per sisi (mode tampilan "Dicat" di 3D).
 *
 * - RabRoom.paint = { all?: hex, sides?: { [indeks sisi]: hex } } — muka dinding yang menghadap ke dalam ruangan.
 * - RabSiteModel.paint_ext = warna cat muka luar bangunan (muka dinding yang tidak menghadap ruangan mana pun).
 * - RabRoom.paint.parapet = cat dinding parapet (Update 22 Des).
 * - Mode Dicat menutupi semua struktur (kolom, balok, ring, dll.) dengan cat dinding di sebelahnya.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { beamDimsAt, floorBases, floorWallH } from './rabElevation';
import { finishEdges, finishSpan, type FinishEdge, type FinishRef } from './rabFinishing';
import { extraWallSegs } from './rabExtraWall';
import { isRooftopRoom } from './rabRooftopIds';
import { pointInPoly, type Pt } from './rabGeom';

/** Cat bawaan dinding dalam (putih tulang) & luar. */
export const PAINT_IN_DEFAULT = '#f4f1ea';
export const PAINT_OUT_DEFAULT = '#ece7dc';
/** Muka atas/bawah (plafon, puncak dinding). */
export const PAINT_CEIL = '#f8f8f6';

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Normalisasi teks hex ("fff", "#A1b2C3", " #abc ") → "#rrggbb"; null bila tidak sah. */
export function normHex(v: string | null | undefined): string | null {
  const s = String(v ?? '').trim();
  const m = HEX.exec(s);
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return `#${h}`;
}

/** Warna cat satu sisi ruangan (sisi sendiri → semua sisi ruangan → null). */
export function sidePaint(r: RabRoom, side: number): string | null {
  const p = r.paint;
  if (!p) return null;
  return normHex(p.sides?.[String(side)]) ?? normHex(p.all);
}

/** Ruangan yang punya warna cat (untuk menu "Copy Warna dari Ruangan"). */
export function paintedRooms(site: RabSiteModel, exceptId?: string): RabRoom[] {
  return site.rooms.filter((r) => r.id !== exceptId && r.paint && (normHex(r.paint.all) || Object.values(r.paint.sides || {}).some((v) => normHex(v))));
}

/** Daftar warna unik sebuah ruangan (untuk pratinjau swatch). */
export function roomPaintColors(r: RabRoom): string[] {
  const out = new Set<string>();
  const a = normHex(r.paint?.all);
  if (a) out.add(a);
  for (const v of Object.values(r.paint?.sides || {})) {
    const h = normHex(v);
    if (h) out.add(h);
  }
  return [...out];
}

const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
};

const polyArea = (pl: Pt[]) => Math.abs(pl.reduce((a, p, i) => a + p[0] * pl[(i + 1) % pl.length][1] - pl[(i + 1) % pl.length][0] * p[1], 0)) / 2;

/** Update 22 Des: kunci cat satu tepi parapet di RabRoomPaint.parapet. */
export const parapetPaintKey = (ref: Pick<FinishRef, 'src' | 'vid' | 'idx'>) => `${ref.src}|${ref.vid || ''}|${ref.idx}`;

/** Update 22 Des: parapet yang terpasang di ruangan r (untuk pengaturan cat). */
export function roomParapets(site: RabSiteModel, r: RabRoom): FinishEdge[] {
  return finishEdges(site, floorKey(r), undefined, true).filter((e) => e.room.id === r.id && e.fin?.kind === 'PARAPET');
}

/** (x, y denah, z tegak) titik di depan muka → hex. */
export type Painter = (x: number, y: number, z: number) => string;

/** Ruangan & rentang tegak yang dicakup cat dalamnya, lantai teratas & ruangan terkecil lebih dulu. */
function paintZones(site: RabSiteModel, pos: Map<string, Rect>, bases: Map<number, number>) {
  return site.rooms
    .filter((r) => !r.view_hidden && pos.get(r.id))
    .map((r) => {
      const f = floorKey(r);
      const pl = roomPolyOf(r, pos.get(r.id) as Rect);
      const b = bases.get(f) ?? 0;
      const z0 = b + (Number(r.peil) || 0) - 0.05;
      // Balok di puncak dinding (setinggi balok + dak) ikut cat ruangan di bawahnya; rooftop: sampai parapet/kolom di atasnya.
      const top = isRooftopRoom(site, r) ? z0 + 3 : Math.max(z0 + (Number(r.height) || 3) + 0.05, b + floorWallH(site, f)) + beamDimsAt(site, f).h + 0.05;
      return { r, f, pl, z0, z1: top, a: polyArea(pl) };
    })
    .sort((a, b) => b.f - a.f || a.a - b.a);
}

/**
 * Revisi 22 Des #2: titik (x, y denah, z tegak) berada di luar bangunan / sisi tetangga (termasuk teras, balkon & rooftop)?
 * Dipakai balok induk/anak/ring: hanya muka yang menghadap ke sana yang dicat, sisi dalam ruangan tertutup plafon.
 */
export function makeOutside(site: RabSiteModel): (x: number, y: number, z: number) => boolean {
  const zones = paintZones(site, layoutSite(site), floorBases(site)).filter((o) => !o.r.area && !isRooftopRoom(site, o.r));
  return (x, y, z) => !zones.some((o) => z >= o.z0 && z <= o.z1 && pointInPoly(o.pl, x, y));
}

/**
 * Pembuat fungsi warna cat: (x, y denah, z tegak dari ±0,00) titik di depan muka dinding → hex.
 * Titik di dalam ruangan (lantai yang tingginya mencakup z) → cat sisi terdekat ruangan itu; di luar → cat luar.
 * Update 22 Des: titik yang menempel dinding parapet memakai cat parapetnya (muka dalam/puncak & muka luar).
 */
export function makePainter(site: RabSiteModel): Painter {
  const pos = layoutSite(site);
  const bases = floorBases(site);
  const rooms = paintZones(site, pos, bases);
  const ext = normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT;
  const wall: Painter = (x, y, z) => {
    const hit = rooms.find((o) => z >= o.z0 && z <= o.z1 && pointInPoly(o.pl, x, y));
    if (!hit) return ext;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < hit.pl.length; i++) {
      const d = segDist([x, y], hit.pl[i], hit.pl[(i + 1) % hit.pl.length]);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    // Area terbuka (teras, balkon, rooftop) = luar bangunan, kecuali diberi warna sendiri.
    return sidePaint(hit.r, best) ?? (hit.r.area ? ext : PAINT_IN_DEFAULT);
  };
  // Dinding parapet: ruas as, tebal, rentang tegak & sisi dalamnya.
  const paras = [...new Set(rooms.map((o) => o.f))].flatMap((f) =>
    finishEdges(site, f, pos, true).flatMap((e) => {
      const fin = e.fin;
      if (!fin || fin.kind !== 'PARAPET' || e.room.view_hidden) return [];
      const { P, Q, len } = finishSpan(e, fin);
      if (len < 0.05) return [];
      const rc = pos.get(e.room.id) as Rect;
      const zone =
        e.ref.src === 'SIDE'
          ? roomPolyOf(e.room, rc)
          : e.ref.src === 'DAK'
            ? (e.room.inner_slab_polygon || []).map((q) => [rc.x + q.x, rc.y + q.y] as Pt)
            : (e.room.voids?.find((v) => v.id === e.ref.vid)?.pts || []).map((q) => [rc.x + q.x, rc.y + q.y] as Pt);
      const u: Pt = [(Q[0] - P[0]) / len, (Q[1] - P[1]) / len];
      const m: Pt = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
      // Normal ke dalam: menuju ruangan (tepi void: menjauhi void).
      const left = pointInPoly(zone, m[0] - u[1] * 0.05, m[1] + u[0] * 0.05) !== (e.ref.src === 'VOID');
      const nrm: Pt = left ? [-u[1], u[0]] : [u[1], -u[0]];
      const z0 = (bases.get(f) ?? 0) + (Number(e.room.peil) || 0);
      const k = parapetPaintKey(e.ref);
      const pp = e.room.paint?.parapet;
      return [
        {
          P,
          Q,
          nrm,
          half: Math.max(0.13, Number(fin.w) || 0.15) / 2 + 0.05,
          z0: z0 - 0.02,
          z1: z0 + (Number(fin.h_custom ?? fin.h) || 1) + 0.05,
          inC: normHex(pp?.in?.[k]) ?? normHex(pp?.in?.['*']),
          outC: normHex(pp?.out?.[k]) ?? normHex(pp?.out?.['*']),
        },
      ];
    }),
  );
  // Update 22 Des: Dinding Tambahan yang diberi warna sendiri (dua muka).
  for (const o of rooms)
    for (const g of extraWallSegs(o.r, o.pl)) {
      const c = normHex(g.w.color);
      const L = Math.hypot(g.B[0] - g.A[0], g.B[1] - g.A[1]);
      if (!c || L < 0.05) continue;
      const zb = bases.get(o.f) ?? 0;
      paras.push({ P: g.A, Q: g.B, nrm: [-(g.B[1] - g.A[1]) / L, (g.B[0] - g.A[0]) / L], half: Math.max(0.13, Number(g.w.w) || drawWallT(site)) / 2 + 0.05, z0: zb - 0.02, z1: zb + g.h + 0.05, inC: c, outC: c });
    }
  if (!paras.length) return wall;
  return (x, y, z) => {
    let hit: (typeof paras)[number] | null = null;
    let bd = Infinity;
    for (const p of paras) {
      if (z < p.z0 || z > p.z1) continue;
      const d = segDist([x, y], p.P, p.Q);
      if (d <= p.half && d < bd) {
        bd = d;
        hit = p;
      }
    }
    if (!hit) return wall(x, y, z);
    const s = (x - hit.P[0]) * hit.nrm[0] + (y - hit.P[1]) * hit.nrm[1];
    // Puncak parapet = warna muka dalam; selain itu menurut sisi as parapet.
    if (s < (z > hit.z1 - 0.07 && z < hit.z1 - 0.03 ? -0.045 : 0)) return hit.outC ?? wall(x, y, z);
    return hit.inC ?? wall(x + hit.nrm[0] * 0.12, y + hit.nrm[1] * 0.12, z);
  };
}
