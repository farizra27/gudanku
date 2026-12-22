/** Pemipaan otomatis: bentuk 3D pipa, knee, T & ball valve. */
import type { RabSiteModel } from '@/types/rab';
import { GROUND, type Item3, type P3 } from './rab3d';
import { PIPE_COLOR, wallOd } from './rabPlumbing';
import { pipeNetOf } from './rabPipeNet';

/** `inside` = filter Pemipaan aktif (pipa di dalam rumah ikut digambar); pipa tertanam selalu ada di tab Ground. */
export function pipeItems(site: RabSiteModel, inside: boolean): Item3[] {
  const net = pipeNetOf(site);
  const out: Item3[] = [];
  const add = (under: boolean, floor: number, a: P3, b: P3, r: number, color: string) => {
    if (under || inside) out.push({ kind: 'PIPE', floor: under ? GROUND : floor, color, net: true, solid: { type: 'tube', a, b, r } });
  };
  for (const s of net.segs) add(s.under, s.floor, s.a, s.b, wallOd(s.inch) / 2, PIPE_COLOR[s.kind]);
  const shift = (p: P3, d: P3, k: number): P3 => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
  for (const f of net.fits) {
    const r = wallOd(f.inch) / 2;
    if (f.type !== 'VALVE') {
      // Sambungan: selongsong sedikit lebih besar di tiap cabang.
      for (const d of f.arms || []) add(f.under, f.floor, shift(f.at, d, -r), shift(f.at, d, r * 2.6), r * 1.28, PIPE_COLOR[f.kind]);
      continue;
    }
    const d = f.dir || [1, 0, 0];
    const up: P3 = Math.abs(d[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1];
    add(f.under, f.floor, shift(f.at, d, -0.045), shift(f.at, d, 0.045), Math.max(0.024, r * 1.7), '#c0a060');
    add(f.under, f.floor, f.at, shift(f.at, up, 0.05), 0.007, '#c0a060');
    // Tuas merah searah pipa (terbuka).
    add(f.under, f.floor, shift(shift(f.at, up, 0.05), d, -0.015), shift(shift(f.at, up, 0.05), d, 0.1), 0.01, '#dc2626');
  }
  return out;
}
