/** Pemipaan otomatis: bentuk 3D pipa, knee, T & ball valve. */
import type { RabSiteModel } from '@/types/rab';
import { GROUND, type DoorAnim, type Item3, type P3 } from './rab3d';
import { pipeShade, wallOd } from './rabPlumbing';
import { drawWallT } from './rabPlan';
import { pipeNetOf } from './rabPipeNet';
import { knotAxes, knotKey } from './rabPipeDrag';
import { runKey } from './rabPipeShift';
import { boxedAt, pipeBoxes, segHid } from './rabPipeBox';

/** `inside` = filter Pemipaan aktif (semua pipa digambar); `seen` = tanpa filter pun pipa yang tidak tertanam & ball valve tetap digambar. Pipa di tanah selalu ada di tab Ground. */
export function pipeItems(site: RabSiteModel, inside: boolean, seen = false): Item3[] {
  const net = pipeNetOf(site);
  const out: Item3[] = [];
  const wall = drawWallT(site) / 2;
  const keys = new Map(net.runs.map((r) => [r.id, `net:${runKey(r)}`]));
  const add = (s: { under: boolean; floor: number; hid?: boolean }, a: P3, b: P3, r: number, color: string, more: Partial<Item3> = {}) => {
    if (s.under || inside || (seen && !s.hid)) out.push({ kind: 'PIPE', floor: s.under ? GROUND : s.floor, color, net: true, ...(s.hid && !s.under && inside ? { xray: true as const } : {}), ...more, solid: { type: 'tube', a, b, r } });
  };
  const hid = segHid(site);
  const boxed = boxedAt(site);
  // Pembungkus pipa: badan padat bercat, tampil seperti dinding di semua mode.
  for (const b of pipeBoxes(site)) {
    const [x0, y0, z0, x1, y1, z1] = [...b.a, ...b.b];
    out.push({ kind: 'ARCH', floor: b.floor, color: b.color, pk: `net:B|${b.id}`, solid: { type: 'prism', poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1 } });
  }
  for (const s of net.segs) add({ ...s, hid: hid(s) }, s.a, s.b, wallOd(s.inch) / 2, pipeShade(s.kind, s.inch), { pipe: s.kind, ...(s.run ? { pk: keys.get(s.run) } : {}) });
  // Belokan & pertigaan yang bisa diseret: diklik seperti sisi pipa.
  const mm = (net: string, p: P3) => `${net}|${p.map((v) => Math.round(v * 100)).join()}`;
  const knots = new Map(net.knots.filter((k) => knotAxes(net, k).length).map((k) => [mm(k.kind, k.see ?? k.at), `net:${knotKey(k)}`]));
  const shift = (p: P3, d: P3, k: number): P3 => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
  for (const f of net.fits) {
    const r = wallOd(f.inch) / 2;
    const cover = !!f.hid || boxed(f.at);
    if (f.type !== 'VALVE') {
      // Sambungan: selongsong sedikit lebih besar di tiap cabang.
      for (const d of f.arms || []) add({ ...f, hid: cover }, shift(f.at, d, -r), shift(f.at, d, r * 2.6), r * 1.28, pipeShade(f.kind, f.inch), { pipe: f.kind, ...(knots.has(mm(f.kind, f.at)) ? { pk: knots.get(mm(f.kind, f.at)) } : {}) });
      continue;
    }
    const d = f.dir || [1, 0, 0];
    const up: P3 = f.face ?? (Math.abs(d[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1]);
    // Di dalam dinding: badan katup di pipa, tuas & pelat penutupnya di muka dinding ruangan.
    const reach = f.face ? wall + 0.03 : 0.05;
    const e = { under: f.under, floor: f.floor };
    const me = { pipe: f.kind, pk: `net:V|${f.key}`, tap: `V|${f.key}` };
    if (f.face) add(e, shift(f.at, up, wall), shift(f.at, up, wall + 0.008), 0.035, '#d1d5db', me);
    add({ ...e, hid: !!f.face }, shift(f.at, d, -0.045), shift(f.at, d, 0.045), Math.max(0.024, r * 1.7), '#c0a060', me);
    add(e, f.face ? shift(f.at, up, wall) : f.at, shift(f.at, up, reach), 0.007, '#c0a060', me);
    // Tuas merah searah pipa = terbuka; melintang = tertutup.
    const c = shift(f.at, up, reach);
    const anim: DoorAnim = up[2] ? { mode: 'ROT', px: c[0], py: c[1], ang: Math.PI / 2 } : { mode: 'AXIS', px: c[0], py: c[1], pz: c[2], ax: up[0], ay: up[1], ang: Math.PI / 2 };
    add(e, shift(c, d, -0.015), shift(c, d, 0.1), 0.01, '#dc2626', { ...me, anim });
  }
  return out;
}
