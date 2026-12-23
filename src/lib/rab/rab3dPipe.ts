/** Pemipaan otomatis: bentuk 3D pipa, knee, T & ball valve. */
import type { RabSiteModel } from '@/types/rab';
import { GROUND, type Item3, type P3 } from './rab3d';
import { pipeShade, wallOd } from './rabPlumbing';
import { drawWallT } from './rabPlan';
import { pipeNetOf } from './rabPipeNet';

/** `inside` = filter Pemipaan aktif (pipa di dalam rumah ikut digambar); pipa tertanam selalu ada di tab Ground. */
export function pipeItems(site: RabSiteModel, inside: boolean): Item3[] {
  const net = pipeNetOf(site);
  const out: Item3[] = [];
  const wall = drawWallT(site) / 2;
  const add = (under: boolean, floor: number, a: P3, b: P3, r: number, color: string, ghost = false) => {
    if (under || inside) out.push({ kind: 'PIPE', floor: under ? GROUND : floor, color, net: true, ...(ghost && !under ? { xray: true as const } : {}), solid: { type: 'tube', a, b, r } });
  };
  for (const s of net.segs) add(s.under, s.floor, s.a, s.b, wallOd(s.inch) / 2, pipeShade(s.kind, s.inch), s.hid);
  const shift = (p: P3, d: P3, k: number): P3 => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
  for (const f of net.fits) {
    const r = wallOd(f.inch) / 2;
    if (f.type !== 'VALVE') {
      // Sambungan: selongsong sedikit lebih besar di tiap cabang.
      for (const d of f.arms || []) add(f.under, f.floor, shift(f.at, d, -r), shift(f.at, d, r * 2.6), r * 1.28, pipeShade(f.kind, f.inch), f.hid);
      continue;
    }
    const d = f.dir || [1, 0, 0];
    const up: P3 = f.face ?? (Math.abs(d[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1]);
    // Di dalam dinding: badan katup di pipa, tuas & pelat penutupnya di muka dinding ruangan.
    const reach = f.face ? wall + 0.03 : 0.05;
    if (f.face) add(f.under, f.floor, shift(f.at, up, wall), shift(f.at, up, wall + 0.008), 0.035, '#d1d5db');
    add(f.under, f.floor, shift(f.at, d, -0.045), shift(f.at, d, 0.045), Math.max(0.024, r * 1.7), '#c0a060', !!f.face);
    add(f.under, f.floor, f.at, shift(f.at, up, reach), 0.007, '#c0a060');
    // Tuas merah searah pipa (terbuka).
    add(f.under, f.floor, shift(shift(f.at, up, reach), d, -0.015), shift(shift(f.at, up, reach), d, 0.1), 0.01, '#dc2626');
  }
  return out;
}
