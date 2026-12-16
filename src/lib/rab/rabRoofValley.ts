/**
 * Revisi 16 Des (B4): deteksi sudut dalam 90° (reflex) pada garis lisplang (EAVES) atap,
 * lalu perkirakan talang jurai dalam (valley) yang belum digambar.
 *
 * Atap otomatis (kotak) tidak punya sudut dalam; sudut dalam muncul pada garis atap
 * mode edit bebas (bentuk L/U) atau garis lisplang manual.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { layoutSite } from './rabPlan';
import { newRoofLine, patchRoof, rooftopRooms, roofLinesOf, type RoofLine } from './rabRooftop';
import { roofOf } from './rabRooftopIds';
import type { Pt } from './rabGeom';

const EPS = 0.05;
const key = (p: Pt) => `${Math.round(p[0] / EPS)},${Math.round(p[1] / EPS)}`;
const same = (a: Pt, b: Pt, d = EPS * 3) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= d;

export interface InnerCorner {
  room_id: string;
  at: Pt;
  /** Ujung talang (perkiraan) di denah. */
  end: Pt;
  /** Panjang talang di denah & panjang miring (m). */
  plan: number;
  len: number;
  /** Sudah ada garis Valley dari sudut ini. */
  drawn: boolean;
}

/** Rantai garis EAVES jadi poligon tertutup (urutan titik). */
function loops(eaves: RoofLine[]): Pt[][] {
  const left = eaves.slice();
  const out: Pt[][] = [];
  while (left.length) {
    const first = left.shift()!;
    const pts: Pt[] = [first.A, first.B];
    let guard = 0;
    while (guard++ < 500) {
      const tail = pts[pts.length - 1];
      if (pts.length > 2 && same(tail, pts[0])) {
        pts.pop();
        break;
      }
      const i = left.findIndex((l) => same(l.A, tail) || same(l.B, tail));
      if (i < 0) break;
      const l = left.splice(i, 1)[0];
      pts.push(same(l.A, tail) ? l.B : l.A);
    }
    if (pts.length >= 4) out.push(pts);
  }
  return out;
}

function hitDist(o: Pt, d: Pt, a: Pt, b: Pt): number | null {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const den = d[0] * ey - d[1] * ex;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a[0] - o[0]) * ey - (a[1] - o[1]) * ex) / den;
  const u = ((a[0] - o[0]) * d[1] - (a[1] - o[1]) * d[0]) / den;
  return t > 0.05 && u >= -1e-6 && u <= 1 + 1e-6 ? t : null;
}

/** Sudut dalam satu rooftop. */
export function innerCornersOf(site: RabSiteModel, r: RabRoom, pos = layoutSite(site)): InnerCorner[] {
  const roof = roofOf(site, r);
  if (!roof) return [];
  const lines = roofLinesOf(site, r, pos);
  const eaves = lines.filter((l) => l.kind === 'EAVES');
  const valleys = lines.filter((l) => l.kind === 'VALLEY');
  const inner = lines.filter((l) => l.kind === 'RIDGE' || l.kind === 'HIP' || l.kind === 'VALLEY');
  const pitch = roof.kind === 'DATAR' ? 0 : Math.min(60, Number(roof.pitch) || 30);
  const tan = Math.tan((pitch * Math.PI) / 180);
  const out: InnerCorner[] = [];
  const seen = new Set<string>();
  for (const poly of loops(eaves)) {
    let area = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    const sgn = Math.sign(area);
    for (let i = 0; i < poly.length; i++) {
      const P = poly[(i + poly.length - 1) % poly.length];
      const V = poly[i];
      const N = poly[(i + 1) % poly.length];
      const u: Pt = [V[0] - P[0], V[1] - P[1]];
      const w: Pt = [N[0] - V[0], N[1] - V[1]];
      const lu = Math.hypot(u[0], u[1]);
      const lw = Math.hypot(w[0], w[1]);
      if (lu < 1e-6 || lw < 1e-6) continue;
      const cross = (u[0] * w[1] - u[1] * w[0]) / (lu * lw);
      const dot = (u[0] * w[0] + u[1] * w[1]) / (lu * lw);
      // Sudut dalam (reflex) ≈ 90°: belok berlawanan dengan arah poligon, hampir tegak lurus.
      if (Math.sign(cross) !== -sgn || Math.abs(dot) > 0.26) continue;
      if (seen.has(key(V))) continue;
      seen.add(key(V));
      // Garis bagi ke dalam atap: −u/|u| + w/|w| mengarah ke luar sudut reflex, jadi dibalik.
      let d: Pt = [u[0] / lu - w[0] / lw, u[1] / lu - w[1] / lw];
      const ld = Math.hypot(d[0], d[1]) || 1;
      d = [d[0] / ld, d[1] / ld];
      let t = Infinity;
      for (const l of inner) {
        if (same(l.A, V) || same(l.B, V)) continue;
        const h = hitDist(V, d, l.A, l.B);
        if (h != null) t = Math.min(t, h);
      }
      if (!Number.isFinite(t)) t = (Math.min(lu, lw) / 2) * Math.SQRT2;
      const end: Pt = [V[0] + d[0] * t, V[1] + d[1] * t];
      // Talang 45° di denah: naik per meter = tan θ / √2.
      const len = t * Math.sqrt(1 + (tan * tan) / 2);
      const drawn = valleys.some((l) => same(l.A, V, 0.2) || same(l.B, V, 0.2));
      out.push({ room_id: r.id, at: V, end, plan: t, len, drawn });
    }
  }
  return out;
}

export function innerCorners(site: RabSiteModel, pos = layoutSite(site)): InnerCorner[] {
  return rooftopRooms(site).flatMap((r) => innerCornersOf(site, r, pos));
}

/** Panjang talang sudut dalam yang belum digambar (masuk RAB otomatis). */
export function missingValleyLen(site: RabSiteModel, pos = layoutSite(site)): { len: number; n: number } {
  const m = innerCorners(site, pos).filter((c) => !c.drawn);
  return { len: m.reduce((a, c) => a + c.len, 0), n: m.length };
}

/** Gambar garis Valley di setiap sudut dalam yang belum punya. */
export function addMissingValleys(site: RabSiteModel, roomId: string): RabSiteModel {
  const r = site.rooms.find((x) => x.id === roomId);
  const roof = r ? roofOf(site, r) : null;
  if (!r || !roof) return site;
  const miss = innerCornersOf(site, r).filter((c) => !c.drawn);
  if (!miss.length) return site;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return patchRoof(site, roomId, { lines: [...(roof.lines || []), ...miss.map((c) => newRoofLine('VALLEY', [r2(c.at[0]), r2(c.at[1])], [r2(c.end[0]), r2(c.end[1])]))] });
}
