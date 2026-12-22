/**
 * RaB.Ku Tahap 5: overlay denah lantai lain (mis. Lt. 2 di atas Lt. 1).
 *
 * - Titik tangkap (pojok ruangan & titik kolom) untuk menempelkan overlay ke dinding/sudut lantai acuan.
 * - Geser seluruh isi satu lantai (ruangan, tangga, catatan, kolom manual & ubahan kolom) sejauh (dx, dy).
 */
import { moveWallBeams } from './rabWallBeam';
import type { RabSiteModel } from '@/types/rab';
import { floorKey, floorsOf, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import type { Pt } from './rabGeom';
import { parseBeamKey } from './rabStructure';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Titik tangkap di satu lantai: pojok ruangan (tanpa duplikat). */
export function floorSnapPoints(site: RabSiteModel, floor: number, pos: Map<string, Rect> = layoutSite(site)): Pt[] {
  const out: Pt[] = [];
  for (const r of site.rooms) {
    if (floorKey(r) !== floor) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    for (const [x, y] of roomPolyOf(r, rc)) {
      if (!out.some((p) => Math.abs(p[0] - x) < 0.01 && Math.abs(p[1] - y) < 0.01)) out.push([r3(x), r3(y)]);
    }
  }
  return out;
}

/** Titik terdekat dari daftar dalam radius maxDist, atau null. */
export function nearestPoint(pts: Pt[], x: number, y: number, maxDist = 0.6): Pt | null {
  let best: Pt | null = null;
  let bd = maxDist;
  for (const p of pts) {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d <= bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** Geser seluruh isi lantai `floor` sejauh (dx, dy) m; posisi otomatis dijadikan tetap lebih dulu. */
export function shiftFloor(site: RabSiteModel, floor: number, dx: number, dy: number): RabSiteModel {
  if (!dx && !dy) return site;
  const pos = layoutSite(site);
  const mv = <T extends { x: number; y: number }>(o: T): T => ({ ...o, x: r3(o.x + dx), y: r3(o.y + dy) });
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (floorKey(r) !== floor) return r;
      const rc = pos.get(r.id);
      const x = rc ? rc.x : Number(r.x) || 0;
      const y = rc ? rc.y : Number(r.y) || 0;
      return { ...r, x: r3(x + dx), y: r3(y + dy) };
    }),
    ...(site.stairs ? { stairs: site.stairs.map((s) => ((s.floor ?? 1) === floor ? mv(s) : s)) } : {}),
    ...(site.notes ? { notes: site.notes.map((n) => ((n.floor ?? 1) === floor ? mv(n) : n)) } : {}),
    ...(site.manual_columns ? { manual_columns: site.manual_columns.map((m) => (m.floor === floor ? mv(m) : m)) } : {}),
    ...(site.column_overrides ? { column_overrides: site.column_overrides.map((o) => (o.floor === floor ? mv(o) : o)) } : {}),
    // Sloof ada di lantai terbawah: ikut digeser (kunci segmen yang dihapus dihitung ulang).
    ...(floor === floorsOf(site)[0] && site.sloof_added
      ? { sloof_added: site.sloof_added.map((g) => ({ ...g, x1: r3(g.x1 + dx), y1: r3(g.y1 + dy), x2: r3(g.x2 + dx), y2: r3(g.y2 + dy), ...(g.auto_key ? { auto_key: shiftKey(g.auto_key, dx, dy) } : {}) })) }
      : {}),
    ...(floor === floorsOf(site)[0] && site.sloof_removed ? { sloof_removed: site.sloof_removed.map((k) => shiftKey(k, dx, dy)) } : {}),
    // Update 22 Des: balok asli yang diubah user ikut dinding di bawahnya.
    ...(site.wall_beams ? { wall_beams: moveWallBeams(site.wall_beams, floor, dx, dy) } : {}),
    ...(site.beams_removed ? { beams_removed: site.beams_removed.map((k) => (parseBeamKey(k)?.floor === floor ? shiftKey(k, dx, dy) : k)) } : {}),
    ...(site.beams_added?.some((b) => b.auto_key)
      ? {
          beams_added: site.beams_added.map((b) =>
            b.auto_key && parseBeamKey(b.auto_key)?.floor === floor
              ? { ...b, auto_key: shiftKey(b.auto_key, dx, dy), x1: r3(b.x1 + dx), y1: r3(b.y1 + dy), x2: r3(b.x2 + dx), y2: r3(b.y2 + dy) }
              : b
          ),
        }
      : {}),
  };
}

/** Geser kunci segmen sloof "x1,y1-x2,y2" (cm). */
function shiftKey(key: string, dx: number, dy: number): string {
  const m = /^(A?-?[\d.]+:|)(-?\d+),(-?\d+)-(-?\d+),(-?\d+)$/.exec(key);
  if (!m) return key;
  const [a, b, c, d] = m.slice(2).map(Number);
  const ex = Math.round(dx * 100);
  const ey = Math.round(dy * 100);
  return `${m[1]}${a + ex},${b + ey}-${c + ex},${d + ey}`;
}
