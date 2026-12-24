/**
 * Pembungkus pipa yang terlihat (Revisi 24 Des B4).
 * - PAPAN: rangka hollow + papan fiber semen (kalsiboard) + cat, berongga.
 * - BETON: kawat ayam + cor beton + plesteran + acian + cat, menyatu seperti dinding non-struktur.
 * Bentuknya dihitung dari pipa di dalamnya tiap lantai, jadi ikut bergerak bersama pipanya. Sisi yang dekat dinding disambungkan ke dinding.
 */
import type { RabPipeBox, RabSiteModel } from '@/types/rab';
import { floorKey, roomPolyOf, type Prim } from './rabPlan';
import { pointInPoly } from './rabGeom';
import { ceilingClear } from './rabFloorFinish';
import { groundAt } from './rabElevation';
import { INCH_LABEL, PIPE_LABEL, wallOd, type PlumbRow } from './rabPlumbing';
import { pipeNetOf, type NetSeg } from './rabPipeNet';
import { houseOf, type House } from './rabPipeRoute';
import { runKey, type PipeRun, type V3 } from './rabPipeShift';

type Ax = 0 | 1 | 2;
export const BOX_LABEL: Record<RabPipeBox['mat'], string> = { PAPAN: 'Papan fiber semen (kalsiboard)', BETON: 'Beton / dinding non-struktur' };
/** Jarak muka luar dari pipa terluar: hollow 4 cm + papan, atau selimut beton + plester. */
export const BOX_PAD: Record<RabPipeBox['mat'], number> = { PAPAN: 0.05, BETON: 0.05 };
/** Sisi pembungkus yang berjarak kurang dari ini ke dinding disambungkan ke dinding (m). */
const TO_WALL = 0.25;
/** Jarak antar pipa terjauh yang masih bisa dibungkus bersama (m). */
export const BOX_REACH = 0.5;
export const BOX_COLOR = '#f3f1ec';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Dua sumbu melintang. */
export const crossOf = (ax: Ax): [Ax, Ax] => (ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1]);
const refOf = (r: PipeRun): RabPipeBox['pipes'][number] => ({ net: r.net, ax: r.ax, at: r.a.map(r3) as V3, from: r3(r.a[r.ax]), to: r3(r.b[r.ax]) });

/** Satu pembungkus di satu lantai. */
export interface BoxPart {
  id: string;
  mat: RabPipeBox['mat'];
  color: string;
  floor: number;
  ax: Ax;
  a: V3;
  b: V3;
  /** Sisi melintang yang menempel dinding / lantai / plafon (tidak perlu ditutup), urutan sama dengan `pad`. */
  shut: boolean[];
  /** Jarak tiap sisi dari pipa terluar yang sedang berlaku (m). */
  pad: number[];
  /** Ujung (bawah, atas) yang terbuka dan ikut ditutup. */
  ends: [boolean, boolean];
  /** Luas bidang yang terlihat (m²) & isi beton di luar pipa (m³). */
  area: number;
  vol: number;
}

/** Sisi pipa di dalam pembungkus ini pada jaringan sekarang. */
export function boxRuns(site: RabSiteModel, box: RabPipeBox): PipeRun[] {
  const runs = pipeNetOf(site).runs;
  const out = new Map<string, PipeRun>();
  for (const p of box.pipes) {
    const list = runs
      .filter((r) => r.net === p.net && r.ax === p.ax)
      .map((r) => ({ r, d: Math.hypot(...crossOf(p.ax).map((k) => r.a[k] - p.at[k])), o: Math.min(r.b[p.ax], p.to) - Math.max(r.a[p.ax], p.from) }))
      .filter((x) => x.o > Math.min(0.2, (p.to - p.from) * 0.5));
    const same = list.filter((x) => x.d < 0.03);
    // Jalurnya berubah (alat dipindah): ikut pipa sejenis yang terdekat.
    for (const x of same.length ? same : list.sort((a, b) => a.d - b.d).slice(0, list[0]?.d < 1.5 ? 1 : 0)) out.set(x.r.id, x.r);
  }
  return [...out.values()];
}

/** Muka dinding tegak lurus sumbu `k` di lantai f yang menutupi rentang [lo, hi] di sumbu satunya. */
function planes(h: House, f: number, k: 0 | 1, lo: number, hi: number): number[] {
  const o = k ? 0 : 1;
  const mid = (lo + hi) / 2;
  return (h.st.get(f)?.faces || []).flatMap((w) => {
    if (Math.abs(w.u[k]) > 0.02) return [];
    const t = (mid - w.A[o]) * w.u[o];
    if (t < -0.02 || t > w.len + 0.02 || w.gaps.some(([a, b]) => t > a && t < b)) return [];
    return [r3(w.A[k] - h.k), r3(w.A[k] + h.k)];
  });
}

const cache = new WeakMap<RabSiteModel, BoxPart[]>();
/** Semua pembungkus pipa, per lantai. */
export function pipeBoxes(site: RabSiteModel): BoxPart[] {
  const hit = cache.get(site);
  if (hit) return hit;
  const out = site.pipe_boxes?.length ? site.pipe_boxes.flatMap((b) => partsOf(site, b)) : [];
  cache.set(site, out);
  return out;
}

function partsOf(site: RabSiteModel, box: RabPipeBox): BoxPart[] {
  const runs = boxRuns(site, box);
  if (!runs.length) return [];
  const h = houseOf(site);
  const ids = new Set(runs.map((r) => r.id));
  const ax = runs[0].ax;
  const [k1, k2] = crossOf(ax);
  const by = new Map<number, NetSeg[]>();
  for (const s of pipeNetOf(site).segs) if (s.run && ids.has(s.run) && !s.hid && !s.under) by.set(s.floor, [...(by.get(s.floor) || []), s]);
  const out: BoxPart[] = [];
  for (const [f, segs] of by) {
    const lim = (k: Ax, r: boolean): [number, number] => [Math.min(...segs.map((s) => Math.min(s.a[k], s.b[k]) - (r ? wallOd(s.inch) / 2 : 0))), Math.max(...segs.map((s) => Math.max(s.a[k], s.b[k]) + (r ? wallOd(s.inch) / 2 : 0)))];
    const [p1, p2] = [lim(k1, true), lim(k2, true)];
    let [e0, e1] = lim(ax, false);
    if (e1 - e0 < 0.05) continue;
    const base = h.base.get(f) ?? 0;
    const c: V3 = [0, 0, 0];
    c[k1] = (p1[0] + p1[1]) / 2;
    c[k2] = (p2[0] + p2[1]) / 2;
    c[ax] = (e0 + e1) / 2;
    const room = site.rooms.find((r) => !r.area && floorKey(r) === f && h.pos.get(r.id) && pointInPoly(roomPolyOf(r, h.pos.get(r.id)!), c[0], c[1]));
    const fin = h.finish(f, c[0], c[1]);
    const floorZ = Number.isFinite(fin) && fin > -50 ? fin : f === h.lowest ? Math.min(base, groundAt(site, c[0], c[1])) : -Infinity;
    // Dalam ruangan: sampai plafon, atau sisi bawah pelat bila tanpa plafon.
    const roofZ = room ? (ceilingClear(site, room) > 0.001 ? h.ceil.get(f)! : Math.min(h.under.get(f) ?? Infinity, f === h.floors[h.floors.length - 1] ? h.top.get(f)! : Infinity)) : Infinity;
    const base0 = BOX_PAD[box.mat];
    const sides = ([[k1, p1], [k2, p2]] as const).flatMap(([k, p], i) => {
      const o = i ? p1 : p2;
      const cand = k === 2 ? [floorZ, roofZ] : planes(h, f, k, ...(ax === 2 ? o : ([e0, e1] as [number, number])));
      return ([0, 1] as const).map((s) => {
        const own = box.pad?.[i * 2 + s];
        const dir = s ? 1 : -1;
        const free = p[s] + dir * (own ?? base0);
        // Bidang terdekat di luar pipa pada arah ini.
        const w = cand.filter((v) => Number.isFinite(v) && (v - p[s]) * dir > -0.03).sort((a, b) => (a - b) * dir)[0];
        const gap = w == null ? Infinity : (w - free) * dir;
        const join = own == null ? gap <= TO_WALL : gap < 0.015;
        return { v: r3(join ? w! : free), shut: join, pad: r3(Math.abs((join ? w! : free) - p[s])) };
      });
    });
    const ends: [boolean, boolean] = [true, true];
    if (ax === 2) {
      if (e0 < floorZ + 0.2) [e0, ends[0]] = [floorZ, false];
      else e0 -= base0;
      if (e1 > roofZ - 0.25) [e1, ends[1]] = [roofZ, false];
      else e1 += base0;
      // Pipa menerus dari lantai di bawah / ke lantai di atas.
      const near = (z: number) => [...by].some(([g, l]) => g !== f && l.some((s) => Math.abs(Math.max(s.a[2], s.b[2]) - z) < 0.12 || Math.abs(Math.min(s.a[2], s.b[2]) - z) < 0.12));
      if (ends[0] && near(e0 + base0)) [e0, ends[0]] = [e0 + base0, false];
      if (ends[1] && near(e1 - base0)) [e1, ends[1]] = [e1 - base0, false];
    } else {
      const w = planes(h, f, ax, ...(k1 === 2 ? p2 : p1));
      const lo = w.filter((v) => v < e0 + 0.12 && v > e0 - TO_WALL).sort((a, b) => b - a)[0];
      const hi = w.filter((v) => v > e1 - 0.12 && v < e1 + TO_WALL).sort((a, b) => a - b)[0];
      [e0, ends[0]] = lo != null ? [lo, false] : [e0 - base0, true];
      [e1, ends[1]] = hi != null ? [hi, false] : [e1 + base0, true];
    }
    if (e1 - e0 < 0.05) continue;
    const a: V3 = [0, 0, 0];
    const b: V3 = [0, 0, 0];
    [a[k1], b[k1], a[k2], b[k2]] = sides.map((s) => s.v);
    [a[ax], b[ax]] = [r3(e0), r3(e1)];
    const [w1, w2, L] = [b[k1] - a[k1], b[k2] - a[k2], b[ax] - a[ax]];
    const area = L * (w2 * (Number(!sides[0].shut) + Number(!sides[1].shut)) + w1 * (Number(!sides[2].shut) + Number(!sides[3].shut))) + w1 * w2 * (Number(ends[0]) + Number(ends[1]));
    const pipes = segs.reduce((v, s) => v + (Math.PI * wallOd(s.inch) ** 2 * Math.abs(s.b[ax] - s.a[ax])) / 4, 0);
    out.push({ id: box.id, mat: box.mat, color: box.color || BOX_COLOR, floor: f, ax, a, b, shut: sides.map((s) => s.shut), pad: sides.map((s) => s.pad), ends, area, vol: Math.max(0, w1 * w2 * L - pipes) });
  }
  return out.sort((p, q) => p.floor - q.floor);
}

/** Titik ini berada di dalam pembungkus pipa (jadi pipanya tidak terlihat)? */
export function boxedAt(site: RabSiteModel): (p: readonly number[]) => boolean {
  const list = pipeBoxes(site);
  return (p) => list.some((b) => [0, 1, 2].every((k) => p[k] > b.a[k] - 0.01 && p[k] < b.b[k] + 0.01));
}
/** Ruas pipa yang tersembunyi: tertanam atau di dalam pembungkus. */
export const segHid = (site: RabSiteModel): ((s: Pick<NetSeg, 'a' | 'b' | 'hid'>) => boolean) => {
  const at = boxedAt(site);
  return (s) => !!s.hid || at([0, 1, 2].map((k) => (s.a[k] + s.b[k]) / 2));
};

export const boxOfRun = (site: RabSiteModel, run: PipeRun): RabPipeBox | undefined => site.pipe_boxes?.find((b) => boxRuns(site, b).some((r) => r.id === run.id));

const save = (site: RabSiteModel, list: RabPipeBox[]): RabSiteModel => ({ ...site, pipe_boxes: list.length ? list : undefined });
export const patchBox = (site: RabSiteModel, id: string, p: Partial<RabPipeBox> | null): RabSiteModel => save(site, (site.pipe_boxes || []).flatMap((b) => (b.id !== id ? [b] : p ? [{ ...b, ...p }] : [])));
/** Ubah jarak satu sisi (0–3) pembungkus dari pipa; null = otomatis. */
export function padBox(site: RabSiteModel, id: string, side: number, v: number | null): RabSiteModel {
  const box = site.pipe_boxes?.find((b) => b.id === id);
  if (!box) return site;
  const pad = [0, 1, 2, 3].map((i) => (i === side ? (v == null ? null : r3(Math.max(0.02, Math.min(1, v)))) : (box.pad?.[i] ?? null)));
  return patchBox(site, id, { pad: pad.some((x) => x != null) ? pad : undefined });
}

/** Bungkus sisi-sisi pipa ini jadi satu; ditolak bila tidak searah, tidak terlihat, atau terlalu berjauhan. */
export function wrapPipes(site: RabSiteModel, keys: string[], mat: RabPipeBox['mat'], id: string): { site: RabSiteModel; key: string } | { error: string } {
  const net = pipeNetOf(site);
  const runs = net.runs.filter((r) => keys.includes(runKey(r)));
  if (!runs.length) return { error: 'Pilih pipanya dulu.' };
  if (runs.some((r) => r.ax !== runs[0].ax)) return { error: 'Pipa yang dibungkus bersama harus searah (sama-sama tegak atau sama-sama mendatar).' };
  const bare = runs.filter((r) => !net.segs.some((s) => s.run === r.id && !s.hid && !s.under && Math.abs(s.b[r.ax] - s.a[r.ax]) > 0.05));
  if (bare.length) return { error: `${bare.length > 1 ? `${bare.length} pipa` : 'Pipa ini'} tertanam di dinding, lantai, plafon, atau tanah, jadi tidak perlu dibungkus.` };
  const [k1, k2] = crossOf(runs[0].ax);
  const ax = runs[0].ax;
  // Semua pipa harus terhubung oleh jarak yang dekat.
  const got = new Set([0]);
  for (let grew = true; grew; ) {
    grew = false;
    runs.forEach((r, i) => {
      if (got.has(i) || ![...got].some((j) => Math.hypot(r.a[k1] - runs[j].a[k1], r.a[k2] - runs[j].a[k2]) <= BOX_REACH && Math.min(r.b[ax], runs[j].b[ax]) - Math.max(r.a[ax], runs[j].a[ax]) > 0.1)) return;
      got.add(i);
      grew = true;
    });
  }
  if (got.size < runs.length) return { error: `Pipa yang dipilih terlalu berjauhan. Jarak antar pipa paling jauh ${Math.round(BOX_REACH * 100)} cm; geser pipanya atau bungkus satu-satu.` };
  // Pipa yang sudah dibungkus pindah ke pembungkus baru ini.
  const ids = new Set(runs.map((r) => r.id));
  const rest = (site.pipe_boxes || []).flatMap((b) => {
    const mine = boxRuns(site, b);
    if (!mine.some((r) => ids.has(r.id))) return [b];
    const left = mine.filter((r) => !ids.has(r.id));
    return left.length ? [{ ...b, pipes: left.map(refOf) }] : [];
  });
  return { site: save(site, [...rest, { id, mat, pipes: runs.map(refOf) }]), key: `B|${id}` };
}

/** Sesudah satu sisi pipa digeser: pembungkusnya tetap memegang pipa yang sama. `key` = kunci sisi itu sekarang. */
export function followBoxes(old: RabSiteModel, run: PipeRun, next: RabSiteModel, key: string): RabSiteModel {
  if (!old.pipe_boxes?.length) return next;
  const now = pipeNetOf(next).runs.find((r) => runKey(r) === key && r.ax === run.ax);
  if (!now) return next;
  let hit = false;
  const list = old.pipe_boxes.map((b) => {
    const mine = boxRuns(old, b);
    if (!mine.some((r) => r.id === run.id)) return b;
    hit = true;
    return { ...b, pipes: mine.map((r) => refOf(r.id === run.id ? now : r)) };
  });
  return hit ? { ...next, pipe_boxes: list } : next;
}

/** Garis pembungkus di denah satu lantai. */
export function boxPrims(site: RabSiteModel, floor: number): Prim[] {
  const out: Prim[] = [];
  for (const p of pipeBoxes(site)) {
    if (p.floor !== floor) continue;
    const [x0, y0, x1, y1] = [p.a[0], p.a[1], p.b[0], p.b[1]];
    const line = (a: number, b: number, c: number, d: number, w: number) => out.push({ k: 'L', layer: 'DINDING', x1: r3(a), y1: r3(b), x2: r3(c), y2: r3(d), c: '#334155', w });
    for (const [a, b, c, d] of [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]]) line(a, b, c, d, 1.2);
    if (p.mat === 'PAPAN') {
      // Garis dalam = tebal papan & rangka.
      const t = Math.min(0.02, (x1 - x0) / 4, (y1 - y0) / 4);
      for (const [a, b, c, d] of [[x0 + t, y0 + t, x1 - t, y0 + t], [x1 - t, y0 + t, x1 - t, y1 - t], [x1 - t, y1 - t, x0 + t, y1 - t], [x0 + t, y1 - t, x0 + t, y0 + t]]) line(a, b, c, d, 0.6);
    } else {
      // Arsir beton 45°.
      const s = 0.06;
      for (let c = x0 - (y1 - y0) + s; c < x1; c += s) {
        const [ax, ay] = c >= x0 ? [c, y0] : [x0, y0 + x0 - c];
        const t = Math.min(x1 - ax, y1 - ay);
        if (t > 0.01) line(ax, ay, ax + t, ay + t, 0.5);
      }
    }
  }
  return out;
}

const nf = (v: number) => r2(v).toLocaleString('id-ID');
/** Nama pipa di dalam pembungkus, mis. "Air kotor 4", Air hujan 3"". */
export function boxPipes(site: RabSiteModel, box: RabPipeBox): string[] {
  const net = pipeNetOf(site);
  return boxRuns(site, box).map((r) => {
    const s = net.segs.filter((x) => x.run === r.id).reduce<NetSeg | null>((a, x) => (!a || Number(x.inch) > Number(a.inch) ? x : a), null);
    return s ? `${PIPE_LABEL[s.kind]} ${INCH_LABEL[s.inch] ?? s.inch}` : 'Pipa';
  });
}
/** Baris RAB pembungkus pipa. */
export function boxRows(site: RabSiteModel): PlumbRow[] {
  const rows: PlumbRow[] = [];
  const parts = pipeBoxes(site);
  const sum = (m: RabPipeBox['mat']) => {
    const l = parts.filter((p) => p.mat === m);
    return { n: new Set(l.map((p) => p.id)).size, area: r2(l.reduce((a, p) => a + p.area, 0)), vol: Math.round(l.reduce((a, p) => a + p.vol, 0) * 1000) / 1000 };
  };
  const papan = sum('PAPAN');
  if (papan.area > 0) {
    rows.push(['Pembungkus pipa papan fiber semen 6 mm + rangka hollow', 'm2', papan.area, `${papan.n} pembungkus, luas bidang yang terlihat ${nf(papan.area)} m² (≈ ${Math.ceil((papan.area * 1.1) / 2.9768)} lembar 1,22 × 2,44 m)`]);
    rows.push(['Cat pembungkus pipa papan fiber semen', 'm2', papan.area, `sama dengan luas papannya, ${nf(papan.area)} m²`]);
  }
  const beton = sum('BETON');
  if (beton.area > 0) {
    const why = `${beton.n} pembungkus, luas bidang yang terlihat ${nf(beton.area)} m²`;
    rows.push(['Kawat ayam pembungkus pipa', 'm2', beton.area, why]);
    rows.push(['Cor beton pembungkus pipa (non-struktur)', 'm3', beton.vol, 'isi pembungkus dikurangi isi pipanya']);
    for (const t of ['Plesteran', 'Acian', 'Cat']) rows.push([`${t} pembungkus pipa`, 'm2', beton.area, why]);
  }
  return rows;
}
