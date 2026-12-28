/** 28 Des: pelat tegak berbentuk bebas dan berlubang (rangka ber-dots, cutting laser) sebagai segitiga 3D. Modul murni. */
import earcut from 'three/src/extras/lib/earcut.js';
import type { GrooveMesh, V3, XZ } from './rabGroove';
import { signedArea } from './rabPanelShape';

const cache = new Map<string, GrooveMesh>();
/** Pelat setebal th (y −th/2..th/2); muka luarnya berlawanan arah jarum jam di sumbu x, y, z kanan. */
export function plateMesh(poly: XZ[], holes: XZ[][], th: number): GrooveMesh {
  const key = JSON.stringify([poly, holes, th]);
  const hit = cache.get(key);
  if (hit) return hit;
  const S = th / 2;
  const turn = (p: XZ[], ccw: boolean) => (signedArea(p) > 0 === ccw ? p : [...p].reverse());
  const rings = [turn(poly, true), ...holes.map((h) => turn(h, false))];
  const P = rings.flat();
  const at: number[] = [];
  rings.reduce((n, r, i) => (i && at.push(n), n + r.length), 0);
  const idx = earcut(P.flat(), at);
  const out: GrooveMesh = { face: [], inner: [], lines: [] };
  for (let i = 0; i + 2 < idx.length; i += 3) {
    let [a, b, c] = [P[idx[i]], P[idx[i + 1]], P[idx[i + 2]]];
    if (signedArea([a, b, c]) < 0) [b, c] = [c, b];
    // Muka y = −S menghadap −y: urutan (x, z) berlawanan jarum jam sudah benar; muka +S dibalik.
    out.face.push([a[0], -S, a[1]], [b[0], -S, b[1]], [c[0], -S, c[1]], [a[0], S, a[1]], [c[0], S, c[1]], [b[0], S, b[1]]);
  }
  for (const r of rings)
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      const [p, q, s, t]: V3[] = [[a[0], -S, a[1]], [b[0], -S, b[1]], [b[0], S, b[1]], [a[0], S, a[1]]];
      out.face.push(p, s, q, p, t, s);
      out.lines.push([p, q], [t, s]);
      // Rusuk melintang hanya di sudut yang nyata, bukan di lengkungan.
      const z = r[(i + r.length - 1) % r.length];
      const [u, v] = [[a[0] - z[0], a[1] - z[1]], [b[0] - a[0], b[1] - a[1]]];
      if ((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1) < 0.85) out.lines.push([p, t]);
    });
  if (cache.size > 300) cache.clear();
  cache.set(key, out);
  return out;
}
