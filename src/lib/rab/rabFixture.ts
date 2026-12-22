/**
 * Pemipaan: alat sanitasi yang dipasang di dinding (kran, shower, kran WC, water heater, kloset, wastafel).
 * Punggung alat (sisi −l/2 lokal) menempel ke muka dinding terdekat dan menghadap ke dalam ruangan.
 */
import type { FurnitureKind, RabFixtureZKind, RabFurniture, RabSiteModel } from '@/types/rab';
import type { Pt } from './rabGeom';
import { drawWallT, floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { sideFrame } from './rabElec';
import { furnSize } from './rabFurniture';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Alat yang otomatis menempel ke dinding. */
export const WALL_FIXTURES: FurnitureKind[] = ['WC', 'WASTAFEL', 'SHOWER', 'KRAN', 'KRAN_WC', 'WATER_HEATER'];
/** Alat yang selalu terpasang di dinding: menempel ke dinding terdekat walaupun ditaruh agak jauh. */
const ON_WALL: FurnitureKind[] = ['SHOWER', 'KRAN', 'KRAN_WC', 'WATER_HEATER'];
/** Jarak tempel (m) saat alat diseret di denah. */
export const fixtureTol = (k: FurnitureKind) => (ON_WALL.includes(k) ? 3 : 0.5);
/** Elevasi pasang bawaan dari lantai (m): titik sambung air di dinding. */
export const FIXTURE_Z: Partial<Record<FurnitureKind, number>> & Record<RabFixtureZKind, number> = { KRAN: 0.6, SHOWER: 1.0, KRAN_WC: 0.5, WATER_HEATER: 1.7 };
type Uni = Pick<RabSiteModel, 'universal'>;
/** Elevasi universal yang berlaku untuk alat ini; null = memakai nilainya sendiri. */
export const parentFixtureZ = (site: Uni, f: Pick<RabFurniture, 'kind' | 'z_free'>): number | null => {
  const z = f.z_free ? undefined : site.universal?.fix_z?.[f.kind as RabFixtureZKind];
  return z != null && z > 0 ? z : null;
};
/** Elevasi pasang yang berlaku (m dari lantai). */
export const fixtureZ = (f: Pick<RabFurniture, 'kind' | 'z' | 'z_free'>, site: Uni) => parentFixtureZ(site, f) ?? (Number(f.z) > 0 ? Number(f.z) : FIXTURE_Z[f.kind] ?? 0);

/** Posisi & putaran furnitur sesudah menempel ke dinding; jauh dari dinding (> `tol`) = tidak berubah. */
export function snapFixture(site: RabSiteModel, f: RabFurniture, pos: Map<string, Rect> = layoutSite(site), tol = 0.5): RabFurniture {
  if (!WALL_FIXTURES.includes(f.kind)) return f;
  const { w, l } = furnSize(f);
  const k = drawWallT(site) / 2;
  const rot0 = Number(f.rot) || 0;
  let best: { s: number; x: number; y: number; rot: number } | null = null;
  for (const r of site.rooms) {
    const rc = floorKey(r) === (f.floor ?? 1) ? pos.get(r.id) : undefined;
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    for (let i = 0; i < poly.length; i++) {
      const fr = sideFrame(poly, i);
      if (!fr) continue;
      // Kedua muka dinding: dalam ruangan & sisi luarnya (mis. kran taman).
      for (const sg of [1, -1]) {
        const n: Pt = [fr.n[0] * sg, fr.n[1] * sg];
        const [dx, dy] = [f.x - fr.A[0], f.y - fr.A[1]];
        const out = dx * n[0] + dy * n[1];
        if (out < 0) continue;
        const gap = Math.abs(out - k - l / 2);
        const t = dx * fr.d[0] + dy * fr.d[1];
        const m = Math.min(k + w / 2, fr.len / 2);
        if (gap > tol || t < -0.05 || t > fr.len + 0.05) continue;
        // Sumbu +v lokal (depan) = arah n: rot = sudut n − 90°.
        const rot = (((Math.atan2(n[1], n[0]) * 180) / Math.PI - 90) % 360 + 360) % 360;
        const turn = Math.abs(((rot - rot0 + 540) % 360) - 180);
        const s = gap + (turn > 1 ? 0.12 : 0);
        if (best && s >= best.s - 1e-6) continue;
        const tt = Math.max(m, Math.min(fr.len - m, t));
        best = { s, x: r3(fr.A[0] + fr.d[0] * tt + n[0] * (k + l / 2)), y: r3(fr.A[1] + fr.d[1] * tt + n[1] * (k + l / 2)), rot: Math.round(rot * 10) / 10 };
      }
    }
  }
  return best ? { ...f, x: best.x, y: best.y, rot: best.rot || undefined } : f;
}
