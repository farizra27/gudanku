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
import { voidBox } from './rabRooftop';
import { pointInPoly, sideFromTo, type Pt } from './rabGeom';
import { landPainter } from './rabPlotFrame';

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

/** Batch 23: ruangan yang ikut cat dalam universal (Area & Rooftop = luar bangunan). */
export const paintInFollows = (site: RabSiteModel, r: RabRoom): boolean => !r.area && !isRooftopRoom(site, r);

/** Batch 23: warna induk cat dalam untuk ruangan ini: universal → "Semua sisi" ruangan → bawaan. */
export const paintInParent = (site: RabSiteModel, r: RabRoom): string => (paintInFollows(site, r) ? normHex(site.universal?.paint_in) : null) ?? normHex(r.paint?.all) ?? PAINT_IN_DEFAULT;

/** Batch 23: cat muka dalam satu sisi yang berlaku; null = tidak diatur sama sekali. */
export function innerPaint(site: RabSiteModel, r: RabRoom, side: number): string | null {
  const uni = paintInFollows(site, r) && !r.paint?.in_free?.includes(side) ? normHex(site.universal?.paint_in) : null;
  return uni ?? sidePaint(r, side);
}

/** Batch 23: bagian yang dicat: balok, atau dak (tepi / bawah) milik ruangan di atasnya, atau dinding kuda-kuda & ampig (Batch 24). Kosong = dinding & struktur lain. */
export type PaintPart = 'BEAM' | 'GABLE' | 'LAND' | { slab: string; under?: boolean };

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

/** Update 22 Des malam: parapet manhole rooftop — satu kunci cat per manhole. */
export const manholePaintKey = (vid: string) => `MANHOLE|${vid}|0`;

/** Update 22 Des malam: arah muka "dalam" satu ruas Dinding Tambahan = menghadap titik tengah ruangannya. */
export function extraWallInner(A: Pt, B: Pt, poly: Pt[]): Pt {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  const c: Pt = [poly.reduce((s, q) => s + q[0], 0) / poly.length, poly.reduce((s, q) => s + q[1], 0) / poly.length];
  const k = -(B[1] - A[1]) * (c[0] - A[0]) + (B[0] - A[0]) * (c[1] - A[1]) >= 0 ? 1 : -1;
  return [(-k * (B[1] - A[1])) / L, (k * (B[0] - A[0])) / L];
}

/** Update 22 Des malam: sisi ruangan yang diputus dari cat luar bangunan. */
export function ownExtSides(r: RabRoom, pl: Pt[]): { A: Pt; B: Pt; c: string }[] {
  return Object.entries(r.paint?.ext || {}).flatMap(([k, v]) => {
    const c = normHex(v);
    const [ia, ib] = sideFromTo(pl.length, Number(k));
    const [A, B] = [pl[ia], pl[ib]];
    return c && A && B ? [{ A, B, c }] : [];
  });
}

/** Batas pergantian cat luar di denah: benda yang melintasinya (balok, tepi dak) dipotong di titik ini. */
export function paintBreaks(site: RabSiteModel): Pt[] {
  const pos = layoutSite(site);
  return site.rooms.flatMap((r) => {
    const p = r.paint;
    const rc = pos.get(r.id);
    if (!p || !rc) return [];
    const pl = roomPolyOf(r, rc);
    // Batch 23: balok & dak yang diputus juga berganti warna tepat di ujung sisinya.
    const own = site.paint_parts ? [p.beam, p.beam_in, p.slab].flatMap((rec) => Object.keys(rec || {}).flatMap((k) => [pl[Number(k)], pl[(Number(k) + 1) % pl.length]])).filter(Boolean) : [];
    return [...(p.ext ? ownExtSides(r, pl).flatMap((s) => [s.A, s.B]) : []), ...own];
  });
}

/** Potongan 0…1 sepanjang ruas P→Q di titik-titik batas yang menempel ruas itu. */
export function splitAt(P: Pt, Q: Pt, breaks: Pt[]): number[] {
  const L2 = (Q[0] - P[0]) ** 2 + (Q[1] - P[1]) ** 2;
  if (L2 < 1e-6) return [0, 1];
  const L = Math.sqrt(L2);
  const ts = breaks.flatMap((b) => {
    const t = ((b[0] - P[0]) * (Q[0] - P[0]) + (b[1] - P[1]) * (Q[1] - P[1])) / L2;
    const d = Math.abs((Q[0] - P[0]) * (b[1] - P[1]) - (Q[1] - P[1]) * (b[0] - P[0])) / L;
    return d < 0.25 && t * L > 0.02 && (1 - t) * L > 0.02 ? [t] : [];
  });
  return [...new Set([0, ...ts.map((t) => Math.round(t * 1e4) / 1e4), 1])].sort((a, b) => a - b);
}

/** (x, y denah, z tegak) titik di depan muka → hex. */
export type Painter = (x: number, y: number, z: number, part?: PaintPart) => string;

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
  const all = paintZones(site, layoutSite(site), floorBases(site));
  // Teras/balkon yang digambar sebagai ruangan biasa: sisi Terbuka-nya menghadap udara luar → baloknya tampak, ikut dicat.
  const openAir = (o: (typeof all)[number]) =>
    o.pl.some((A, i) => {
      const B = o.pl[(i + 1) % o.pl.length];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (o.r.sides[i] !== 'TERBUKA' || L < 0.5) return false;
      const m: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      const n: Pt = [(-(B[1] - A[1]) / L) * 0.3, ((B[0] - A[0]) / L) * 0.3];
      return ![1, -1].every((k) => all.some((x) => x.f === o.f && pointInPoly(x.pl, m[0] + n[0] * k, m[1] + n[1] * k)));
    });
  const zones = all.filter((o) => !o.r.area && !isRooftopRoom(site, o.r) && !openAir(o));
  return (x, y, z) => !zones.some((o) => z >= o.z0 && z <= o.z1 && pointInPoly(o.pl, x, y));
}

/** Indeks sisi poligon yang paling dekat dengan titik. */
export function nearestSide(pl: Pt[], x: number, y: number): number {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < pl.length; i++) {
    const d = segDist([x, y], pl[i], pl[(i + 1) % pl.length]);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

export interface PaintSpot {
  room: RabRoom;
  side: number;
  /** Titiknya di dalam ruangan (muka dalam) atau di depan sisi luarnya. */
  inner: boolean;
}

/**
 * Batch 23: pemilik satu titik di depan muka dinding/balok: ruangan yang memuatnya, atau sisi ruangan yang muka luarnya
 * tepat di belakang titik itu (ruangan di bawah balok dulu, lalu ruangan yang berdiri di atasnya).
 */
export function paintLocator(site: RabSiteModel): (x: number, y: number, z: number) => PaintSpot | null {
  const bases = floorBases(site);
  const rooms = paintZones(site, layoutSite(site), bases);
  const floors = [...bases.keys()].sort((a, b) => a - b);
  const halfT = drawWallT(site) / 2;
  const sides = rooms.flatMap((o) => {
    const b = bases.get(o.f) ?? 0;
    const up = floors.find((f) => f > o.f);
    return o.pl.map((A, side) => {
      const B = o.pl[(side + 1) % o.pl.length];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const n: Pt = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
      const k = pointInPoly(o.pl, (A[0] + B[0]) / 2 + n[0] * 0.05, (A[1] + B[1]) / 2 + n[1] * 0.05) ? -1 : 1;
      return { room: o.r, side, A, L, u: [(B[0] - A[0]) / L, (B[1] - A[1]) / L] as Pt, n: [n[0] * k, n[1] * k] as Pt, b, z0: o.f === floors[0] ? -Infinity : b - 0.02, z1: up != null ? (bases.get(up) ?? 0) - 0.02 : Infinity };
    });
  });
  return (x, y, z) => {
    const hit = rooms.find((o) => z >= o.z0 && z <= o.z1 && pointInPoly(o.pl, x, y));
    if (hit) return { room: hit.r, side: nearestSide(hit.pl, x, y), inner: true };
    let best: PaintSpot | null = null;
    let score = Infinity;
    for (const s of sides) {
      const stand = z < s.z0;
      if (z > s.z1 || (stand && z < s.b - 1)) continue;
      const perp = (x - s.A[0]) * s.n[0] + (y - s.A[1]) * s.n[1];
      if (perp < 0.005) continue;
      const t = (x - s.A[0]) * s.u[0] + (y - s.A[1]) * s.u[1];
      const over = Math.max(0, -t, t - s.L);
      const d = Math.hypot(perp, over);
      if (d >= 0.4 || over > perp + 0.005 || over > halfT + 0.005) continue;
      const sc = d + (stand ? 1 : 0);
      if (sc < score) {
        score = sc;
        best = { room: s.room, side: s.side, inner: false };
      }
    }
    return best;
  };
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
  const ext0 = normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT;
  // Update 22 Des malam: sisi yang diputus dari cat luar bangunan punya cat luar sendiri (dari lantainya sampai lantai di atasnya).
  const floors = [...bases.keys()].sort((a, b) => a - b);
  const own = rooms.flatMap((o) =>
    ownExtSides(o.r, o.pl).map(({ A, B, c }) => {
      const up = floors.find((f) => f > o.f);
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      // Normal ke luar ruangan.
      const n: Pt = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
      const k = pointInPoly(o.pl, (A[0] + B[0]) / 2 + n[0] * 0.05, (A[1] + B[1]) / 2 + n[1] * 0.05) ? -1 : 1;
      return { A, B, c, n: [n[0] * k, n[1] * k] as Pt, z0: o.f === floors[0] ? -Infinity : (bases.get(o.f) ?? 0) - 0.02, z1: up != null ? (bases.get(up) ?? 0) - 0.02 : Infinity };
    }),
  );
  const halfT = drawWallT(site) / 2;
  const extAt: Painter = (x, y, z) => {
    let best = ext0;
    let bd = 0.4;
    for (const s of own) {
      if (z < s.z0 || z > s.z1) continue;
      // Hanya titik di depan sisi itu (bukan lanjutan garisnya), supaya tidak merembet ke sisi sebelah.
      const L2 = (s.B[0] - s.A[0]) ** 2 + (s.B[1] - s.A[1]) ** 2 || 1;
      const t = (((x - s.A[0]) * (s.B[0] - s.A[0]) + (y - s.A[1]) * (s.B[1] - s.A[1])) / L2) * Math.sqrt(L2);
      const over = Math.max(0, -t, t - Math.sqrt(L2));
      const perp = (x - s.A[0]) * s.n[0] + (y - s.A[1]) * s.n[1];
      if (perp < 0.005) continue; // muka sisi sebelah, bukan di depan sisi ini
      const d = Math.hypot(perp, over);
      if (d < bd && over <= perp + 0.005 && over <= halfT + 0.005) {
        bd = d;
        best = s.c;
      }
    }
    return best;
  };
  // Dinding tanah: tiap mukanya memakai cat interior, eksterior, atau warnanya sendiri.
  const landAt = landPainter(site, (p) => normHex(p.color) ?? (p.use === 'IN' ? (normHex(site.universal?.paint_in) ?? PAINT_IN_DEFAULT) : ext0));
  const wall: Painter = (x, y, z) => {
    const hit = rooms.find((o) => z >= o.z0 && z <= o.z1 && pointInPoly(o.pl, x, y));
    if (!hit) return extAt(x, y, z);
    // Area terbuka (teras, balkon, rooftop) = luar bangunan, kecuali diberi warna sendiri.
    return innerPaint(site, hit.r, nearestSide(hit.pl, x, y)) ?? (hit.r.area ? extAt(x, y, z) : PAINT_IN_DEFAULT);
  };
  // Batch 23: balok & dak punya warna sendiri per sisi, terlepas dari dinding di sisinya.
  const locate = site.paint_parts ? paintLocator(site) : null;
  const byId = new Map(rooms.map((o) => [o.r.id, o]));
  // Batch 24: dinding kuda-kuda & ampig = muka luar; ampig meneruskan warna sisi dinding di bawahnya.
  const gable = normHex(site.paint_gable?.color);
  const gableAt: Painter = (x, y, z) => {
    if (gable) return gable;
    const hit = rooms.find((o) => z >= o.z0 && z <= o.z1 && pointInPoly(o.pl, x, y));
    return (hit && sidePaint(hit.r, nearestSide(hit.pl, x, y))) ?? extAt(x, y, z);
  };
  const partAt = (x: number, y: number, z: number, part: Exclude<PaintPart, 'GABLE' | 'LAND'>): string => {
    if (part !== 'BEAM') {
      const o = byId.get(part.slab);
      return (part.under ? normHex(o?.r.paint?.slab_under) : o ? normHex(o.r.paint?.slab?.[String(nearestSide(o.pl, x, y))]) : null) ?? ext0;
    }
    const s = locate!(x, y, z);
    if (!s) return ext0;
    const p = s.room.paint;
    if (!s.inner) return normHex(p?.beam?.[String(s.side)]) ?? ext0;
    return normHex(p?.beam_in?.[String(s.side)]) ?? (s.room.area ? (normHex(p?.all) ?? ext0) : paintInParent(site, s.room));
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
      const sg = g.w.segs?.[g.i];
      const c = normHex(sg?.color) ?? normHex(g.w.color);
      const c2 = normHex(sg?.color2) ?? normHex(g.w.color2) ?? c;
      const L = Math.hypot(g.B[0] - g.A[0], g.B[1] - g.A[1]);
      if ((!c && !c2) || L < 0.05) continue;
      const zb = bases.get(o.f) ?? 0;
      paras.push({ P: g.A, Q: g.B, nrm: extraWallInner(g.A, g.B, o.pl), half: Math.max(0.13, Number(g.w.w) || drawWallT(site)) / 2 + 0.05, z0: zb - 0.02, z1: zb + g.h + 0.05, inC: c, outC: c2 });
    }
  // Update 22 Des malam: parapet keliling manhole (muka dalam = ke lubang).
  for (const o of rooms)
    for (const v of o.r.voids || []) {
      if (v.kind !== 'MANHOLE' || !v.parapet?.on || v.pts.length < 3) continue;
      const k = manholePaintKey(v.id);
      const pp = o.r.paint?.parapet;
      const inC = normHex(pp?.in?.[k]) ?? normHex(pp?.in?.['*']);
      const outC = normHex(pp?.out?.[k]) ?? normHex(pp?.out?.['*']);
      if (!inC && !outC) continue;
      const rc = pos.get(o.r.id) as Rect;
      const w = Number(v.parapet.w) || drawWallT(site);
      const b = voidBox(v);
      const [x0, y0, x1, y1] = [rc.x + b.x - w / 2, rc.y + b.y - w / 2, rc.x + b.x + b.w + w / 2, rc.y + b.y + b.l + w / 2];
      const z0 = bases.get(o.f) ?? 0;
      const ring: [Pt, Pt, Pt][] = [
        [[x0, y0], [x1, y0], [0, 1]],
        [[x1, y0], [x1, y1], [-1, 0]],
        [[x1, y1], [x0, y1], [0, -1]],
        [[x0, y1], [x0, y0], [1, 0]],
      ];
      for (const [P, Q, nrm] of ring) paras.push({ P, Q, nrm, half: w / 2 + 0.05, z0: z0 - 0.02, z1: z0 + (Number(v.parapet.h) || 0) + 0.05, inC, outC });
    }
  return (x, y, z, part) => {
    if (part === 'GABLE') return gableAt(x, y, z);
    if (part === 'LAND') return landAt(x, y, z) ?? wall(x, y, z);
    if (part && locate) return partAt(x, y, z, part);
    if (!paras.length) return wall(x, y, z);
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

/** Batch 24: jumlah muka dinding kuda-kuda & ampig yang dicat (1 = muka luar saja). */
export const gablePaintFaces = (site: Pick<RabSiteModel, 'paint_gable'>): 0 | 1 | 2 => site.paint_gable?.faces ?? 1;
