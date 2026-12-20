/**
 * Revisi 20 Des: warna cat dinding per ruangan & per sisi (mode tampilan "Dicat" di 3D).
 *
 * - RabRoom.paint = { all?: hex, sides?: { [indeks sisi]: hex } } — muka dinding yang menghadap ke dalam ruangan.
 * - RabSiteModel.paint_ext = warna cat muka luar bangunan (muka dinding yang tidak menghadap ruangan mana pun).
 * - Mode Dicat menutupi semua struktur (kolom, balok, ring, dll.) dengan cat dinding di sebelahnya.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { floorBases } from './rabElevation';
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

/**
 * Pembuat fungsi warna cat: (x, y denah, z tegak dari ±0,00) titik di depan muka dinding → hex.
 * Titik di dalam ruangan (lantai yang tingginya mencakup z) → cat sisi terdekat ruangan itu; di luar → cat luar.
 */
export function makePainter(site: RabSiteModel): (x: number, y: number, z: number) => string {
  const pos = layoutSite(site);
  const bases = floorBases(site);
  const rooms = site.rooms
    .filter((r) => !r.view_hidden && pos.get(r.id))
    .map((r) => {
      const pl = roomPolyOf(r, pos.get(r.id) as Rect);
      const z0 = (bases.get(floorKey(r)) ?? 0) + (Number(r.peil) || 0) - 0.05;
      const H = (Number(r.height) || 3) + 0.6;
      return { r, pl, z0, z1: z0 + H, a: polyArea(pl) };
    })
    .sort((a, b) => a.a - b.a);
  const ext = normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT;
  return (x, y, z) => {
    const hit = rooms.find((o) => z >= o.z0 && z <= o.z1 && pointInPoly(o.pl, x, y));
    if (!hit) return ext;
    // Area terbuka (teras, balkon, rooftop) = luar bangunan, kecuali diberi warna sendiri.
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < hit.pl.length; i++) {
      const d = segDist([x, y], hit.pl[i], hit.pl[(i + 1) % hit.pl.length]);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return sidePaint(hit.r, best) ?? (hit.r.area ? ext : PAINT_IN_DEFAULT);
  };
}
