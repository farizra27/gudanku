/** Aturan menempel (snap) titik & sisi denah, dipakai Editor DWG dan halaman Edit Ruangan. */
import { extraWallPts } from '@/lib/rab/rabExtraWall';
import type { Pt } from '@/lib/rab/rabGeom';
import { floorKey, roomPolyOf, type Rect } from '@/lib/rab/rabPlan';
import type { RabSiteModel } from '@/types/rab';

const SNAP = 0.05;
export const STICK = 0.25;
export const snap = (v: number) => Math.round(v / SNAP) * SNAP;

/** Urutan titik sudut poligon (P0..P3) = keliling: sisi ke-i (traversal) dari P[i] ke P[i+1]. */
const SNAP_PT = 0.2;
const SNAP_DEG = 3;

/**
 * Tahap 3: snap titik sudut saat di-drag.
 * Prioritas: titik sudut ruangan lain → sejajar sumbu X/Y dengan titik tetangga → sudut istimewa (kelipatan 15°)
 * atau sejajar sisi berlawanan → grid 5 cm.
 */
/**
 * Notulen 02 (A.1): tempelkan titik p ke garis bersudut kelipatan 45° dari titik tetangga (toleransi 6°).
 * Bila dua tetangga sama-sama cocok, titik diletakkan di perpotongan kedua garis.
 */
export function snapAngle45(p: Pt, nbs: Pt[], tol = 6): Pt {
  const rays: { o: Pt; d: Pt }[] = [];
  for (const nb of nbs) {
    const dx = p[0] - nb[0];
    const dy = p[1] - nb[1];
    const L = Math.hypot(dx, dy);
    if (L < 0.15) continue;
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    const a45 = Math.round(ang / 45) * 45;
    if (Math.abs(ang - a45) > tol) continue;
    const r = (a45 * Math.PI) / 180;
    rays.push({ o: nb, d: [Math.cos(r), Math.sin(r)] });
  }
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  if (rays.length >= 2) {
    const [a, b] = rays;
    const den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    if (Math.abs(den) > 1e-6) {
      const t = ((b.o[0] - a.o[0]) * b.d[1] - (b.o[1] - a.o[1]) * b.d[0]) / den;
      return [r3(a.o[0] + a.d[0] * t), r3(a.o[1] + a.d[1] * t)];
    }
  }
  if (rays.length) {
    const { o, d } = rays[0];
    const t = (p[0] - o[0]) * d[0] + (p[1] - o[1]) * d[1];
    return [r3(o[0] + d[0] * t), r3(o[1] + d[1] * t)];
  }
  return p;
}

export function snapVertex(p: Pt, idx: number, poly: Pt[], others: Pt[]): { p: Pt; hint: string; gx?: number; gy?: number } {
  let best: Pt | null = null;
  let bd = SNAP_PT;
  for (const q of others) {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  if (best) return { p: [best[0], best[1]], hint: 'Titik sudut ruangan lain' };
  const N = poly.length;
  const prev = poly[(idx + N - 1) % N];
  const next = poly[(idx + 1) % N];
  let x = p[0];
  let y = p[1];
  const hints: string[] = [];
  // Revisi 10 Des malam: sejajar mendatar/tegak dengan titik dinding mana pun (ruangan ini, ruangan lain, seberang),
  // seperti kolom. Titik tetangga diutamakan, lalu titik terdekat sumbunya.
  const cands = [prev, next, ...poly.filter((_, k) => k !== idx), ...others];
  let bx = SNAP_PT * 0.6;
  let by = SNAP_PT * 0.6;
  let gx: number | undefined;
  let gy: number | undefined;
  for (const nb of cands) {
    if (Math.abs(p[0] - nb[0]) < bx) {
      bx = Math.abs(p[0] - nb[0]) - 1e-9;
      x = nb[0];
      gx = nb[0];
    }
    if (Math.abs(p[1] - nb[1]) < by) {
      by = Math.abs(p[1] - nb[1]) - 1e-9;
      y = nb[1];
      gy = nb[1];
    }
  }
  if (gx != null) hints.push('X');
  if (gy != null) hints.push('Y');
  if (hints.length) return { p: [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000], hint: `Sejajar sumbu ${hints.join(' & ')}`, gx, gy };
  // Sudut istimewa / sejajar sisi berlawanan, diukur dari titik tetangga sebelumnya.
  const dx = p[0] - prev[0];
  const dy = p[1] - prev[1];
  const len = Math.hypot(dx, dy);
  if (len > 0.3) {
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    const cands: { a: number; hint: string }[] = [{ a: Math.round(ang / 15) * 15, hint: `Sudut ${(((Math.round(ang / 15) * 15) % 360) + 360) % 360}°` }];
    if (N === 4) {
      const opp = poly[(idx + 2) % 4];
      const oppNext = poly[(idx + 3) % 4];
      const oppAng = (Math.atan2(oppNext[1] - opp[1], oppNext[0] - opp[0]) * 180) / Math.PI;
      cands.push({ a: oppAng + 180, hint: 'Sejajar sisi berlawanan' }, { a: oppAng, hint: 'Sejajar sisi berlawanan' });
    }
    for (const c of cands) {
      const diff = Math.abs(((((ang - c.a) % 360) + 540) % 360) - 180);
      if (diff < SNAP_DEG) {
        const t = (c.a * Math.PI) / 180;
        const L = Math.round(len / SNAP) * SNAP;
        return { p: [Math.round((prev[0] + Math.cos(t) * L) * 1000) / 1000, Math.round((prev[1] + Math.sin(t) * L) * 1000) / 1000], hint: c.hint };
      }
    }
  }
  return { p: [snap(p[0]), snap(p[1])], hint: 'Grid 5 cm' };
}

/** Geser ruangan bebas: tempelkan titik sudutnya ke titik sudut ruangan lain bila dekat. */
export function stickFree(moving: Pt[], others: Pt[]): Pt {
  let best: Pt = [0, 0];
  let bd = STICK;
  for (const m of moving) {
    for (const q of others) {
      const d = Math.hypot(q[0] - m[0], q[1] - m[1]);
      if (d < bd) {
        bd = d;
        best = [q[0] - m[0], q[1] - m[1]];
      }
    }
  }
  return best;
}

/**
 * Update 22 Des: snap dots Dinding Tambahan — sudut ruangan/dinding lain/kolom → menempel dinding → sejajar X/Y → kelipatan
 * 15° → grid 5 cm. Shift = kunci sudut 45°.
 */
export function extraWallSnap(site: RabSiteModel, floor: number, pos: Map<string, Rect>, columns: Pt[]) {
  const here = site.rooms.flatMap((r) => {
    const rc = floorKey(r) === floor ? pos.get(r.id) : undefined;
    return rc ? [{ r, poly: roomPolyOf(r, rc) }] : [];
  });
  const corners = here.flatMap((o) => o.poly);
  const loose = [...here.flatMap((o) => (o.r.extra_walls || []).flatMap((w) => extraWallPts(w, o.poly))), ...columns];
  const targets = (own: Pt[]) => [...corners, ...loose.filter((q) => !own.some((v) => Math.hypot(v[0] - q[0], v[1] - q[1]) < 0.05))];
  return {
    dot(p: Pt, nb: Pt[], own: Pt[], shift: boolean): { p: Pt; hint: string } {
      if (shift && nb.length) return { p: snapAngle45(p, nb, 23), hint: 'Kunci sudut 45°' };
      const prev = nb[0] ?? p;
      const sn = snapVertex(p, 1, [prev, p, nb[1] ?? prev], targets(own));
      if (sn.hint.startsWith('Titik')) return { p: sn.p, hint: 'Menempel sudut / kolom' };
      let best: Pt | null = null;
      let bd = 0.12;
      for (const { poly: w } of here)
        for (let i = 0; i < w.length; i++) {
          const [a, b] = [w[i], w[(i + 1) % w.length]];
          const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
          const t = Math.max(0, Math.min(1, ((sn.p[0] - a[0]) * (b[0] - a[0]) + (sn.p[1] - a[1]) * (b[1] - a[1])) / L2));
          const q: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          const dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (dd < bd) {
            bd = dd;
            best = q;
          }
        }
      return best ? { p: best, hint: 'Menempel dinding' } : { p: sn.p, hint: sn.hint };
    },
    move(pts: Pt[], own: Pt[]): { d: Pt; hint: string } {
      const s = stickFree(pts, targets(own));
      if (s[0] || s[1]) return { d: s, hint: 'Menempel sudut / kolom' };
      return { d: [snap(pts[0][0]) - pts[0][0], snap(pts[0][1]) - pts[0][1]], hint: '' };
    },
  };
}
