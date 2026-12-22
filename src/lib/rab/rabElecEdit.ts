/** Update 22 Des: ubah saklar, stopkontak, Rumah MCB & meteran — tambah, geser (denah & elevasi), pindah dinding, tombol, MCB. */
import type { RabElecDevice, RabElecKind, RabMcb, RabMcbRole, RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, layoutSite, placeOpenings, roomPolyOf, type Rect } from './rabPlan';
import { floorWallH } from './rabElevation';
import { headHeight } from './rabOpeningSize';
import { openingZ } from './rab3d';
import { distToSeg, linePoint, pointInPoly, sideFromTo, type Pt } from './rabGeom';
import { AC_Z, deviceSize, ELEC_META, gangOf, mainPanel, panelMcbs, placeDevice, sideFrame, twoWayOf, unitOf } from './rabElec';
import { rabUid } from './rabStore';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

const setRoom = (site: RabSiteModel, id: string, fn: (r: RabRoom) => RabRoom): RabSiteModel => ({ ...site, rooms: site.rooms.map((r) => (r.id === id ? fn(r) : r)) });
const clean = (r: RabRoom, list: RabElecDevice[]): RabRoom => ({ ...r, elec: list.length ? list : undefined });

export function findDevice(site: RabSiteModel, id: string | null | undefined): { d: RabElecDevice; room: RabRoom } | null {
  if (!id) return null;
  for (const room of site.rooms) {
    const d = room.elec?.find((x) => x.id === id);
    if (d) return { d, room };
  }
  return null;
}

export function patchDevice(site: RabSiteModel, id: string, p: Partial<RabElecDevice> | null): RabSiteModel {
  const hit = findDevice(site, id);
  if (!hit) return site;
  const next = setRoom(site, hit.room.id, (r) =>
    clean(
      r,
      r.elec!.flatMap((d) => {
        if (d.id !== id) return [d];
        if (!p) return [];
        const q = { ...d, ...p };
        (Object.keys(q) as (keyof RabElecDevice)[]).forEach((k) => q[k] === undefined && delete q[k]);
        return [q];
      }),
    ),
  );
  if (p || hit.d.kind !== 'PANEL') return next;
  // Rumah MCB dihapus: pilihan MCB alat-alatnya kembali otomatis.
  const gone = new Set(panelMcbs(site, hit.d, floorKey(hit.room)).map((m) => m.id));
  return { ...next, rooms: next.rooms.map((r) => (r.elec?.some((d) => d.mcb && gone.has(d.mcb)) ? { ...r, elec: r.elec.map((d) => (d.mcb && gone.has(d.mcb) ? { ...d, mcb: undefined } : d)) } : r)) };
}

/** Batas elevasi titik tengah alat (m). */
export const zRange = (site: RabSiteModel, r: RabRoom, d: RabElecDevice): [number, number] => {
  const h = deviceSize(d).h / 2;
  return [r3(h), r3(Math.max(h, (r.area ? Number(r.height) || 3 : floorWallH(site, floorKey(r))) - h))];
};

interface Hole {
  a: number;
  b: number;
  z0: number;
  z1: number;
  door: boolean;
  label: string;
}

/** Bolongan pintu/jendela di satu sisi ruangan: rentang dari titik awal sisi (m) & elevasi. */
export function sideHoles(site: RabSiteModel, r: RabRoom, side: number, pos: Map<string, Rect> = layoutSite(site)): Hole[] {
  const rc = pos.get(r.id);
  const f = rc && sideFrame(roomPolyOf(r, rc), side);
  if (!f) return [];
  const h = floorWallH(site, floorKey(r));
  const head = headHeight(site);
  const out: Hole[] = [];
  for (const o of placeOpenings(site, pos)) {
    const z = openingZ(o, h, head);
    if (!z) continue;
    const [p, q] = [o.a, o.b].map((t) => linePoint(o.o, o.c, t, o.ang));
    if (distToSeg(p, f.A, f.B) > 0.06 || distToSeg(q, f.A, f.B) > 0.06) continue;
    const t = [p, q].map((v) => (v[0] - f.A[0]) * f.d[0] + (v[1] - f.A[1]) * f.d[1]).sort((a, b) => a - b);
    out.push({ a: r3(t[0]), b: r3(t[1]), z0: z[0], z1: z[1], door: o.type.kind === 'PINTU', label: o.type.code });
  }
  return out;
}

/** Tempat kosong terdekat di sisi itu (tidak menimpa bolongan & alat lain). */
function freeOff(site: RabSiteModel, r: RabRoom, d: RabElecDevice, pos: Map<string, Rect>): number {
  const rc = pos.get(r.id);
  const f = rc && sideFrame(roomPolyOf(r, rc), d.side);
  if (!f) return d.off;
  const s = deviceSize(d);
  const m = s.w / 2 + 0.05;
  const busy = [
    ...sideHoles(site, r, d.side, pos).filter((h) => h.z0 < d.z + s.h / 2 && h.z1 > d.z - s.h / 2),
    ...(r.elec || []).filter((x) => x.id !== d.id && x.side === d.side && !!x.out === !!d.out && Math.abs(x.z - d.z) < 0.25).map((x) => ({ a: x.off - deviceSize(x).w / 2, b: x.off + deviceSize(x).w / 2 })),
  ];
  const ok = (o: number) => o >= m + 0.05 && o <= f.len - m - 0.05 && busy.every((h) => o + m <= h.a || o - m >= h.b);
  for (let k = 0; k < 200; k++) {
    for (const o of [d.off + k * 0.05, d.off - k * 0.05]) if (ok(o)) return r3(o);
  }
  return d.off;
}

const solid = (r: RabRoom, i: number) => r.sides[i] !== 'TERBUKA';

/** Alat baru: saklar di samping pintu, Rumah MCB & stopkontak di dinding terpanjang, meteran di muka luar dinding depan. */
export function addDevice(site: RabSiteModel, roomId: string, kind: RabElecKind, opt: Partial<RabElecDevice> = {}, pos: Map<string, Rect> = layoutSite(site)): { site: RabSiteModel; id: string } | null {
  const r = site.rooms.find((x) => x.id === roomId);
  const rc = r && pos.get(r.id);
  if (!r || !rc) return null;
  const poly = roomPolyOf(r, rc);
  const sides = r.sides.map((_, i) => ({ i, f: sideFrame(poly, i) })).filter((x) => x.f && solid(r, x.i));
  if (!sides.length) return null;
  const longest = [...sides].sort((a, b) => b.f!.len - a.f!.len)[0];
  const id = rabUid();
  const d: RabElecDevice = { id, kind, side: longest.i, off: longest.f!.len / 2, z: kind === 'STOPKONTAK' && opt.use === 'AC' ? AC_Z : ELEC_META[kind].z, ...(kind === 'SAKLAR' ? { gang: 1 } : {}), ...opt };
  if (kind === 'SAKLAR' && opt.side == null) {
    // Samping pintu, di sisi yang lebih lapang.
    for (const s of sides) {
      const door = sideHoles(site, r, s.i, pos).find((h) => h.door);
      if (!door) continue;
      const [L, R] = [door.a, s.f!.len - door.b];
      if (Math.max(L, R) < 0.2) continue;
      d.side = s.i;
      d.off = R >= L ? door.b + 0.2 : door.a - 0.2;
      break;
    }
    // Tombol pertama langsung ke lampu ruangan ini yang belum bersaklar.
    const used = new Set(site.rooms.flatMap((x) => (x.elec || []).flatMap((e) => (e.btn || []).flat())));
    const g = (r.lamps || []).find((x) => ![...used].some((k) => k.startsWith(`${r.id}|${x.id}`)));
    if (g && !opt.btn) d.btn = [[`${r.id}|${g.id}`]];
  }
  if (kind === 'METER' && opt.side == null) {
    const luar = sides.filter((s) => r.sides[s.i] === 'LUAR').sort((a, b) => b.f!.A[1] + b.f!.B[1] - (a.f!.A[1] + a.f!.B[1]))[0];
    if (luar) {
      d.side = luar.i;
      d.off = luar.f!.len / 2;
      d.out = true;
    }
  }
  d.off = r3(freeOff(site, r, d, pos));
  let next = setRoom(site, roomId, (x) => ({ ...x, elec: [...(x.elec || []), d] }));
  // Rumah MCB lantai atas: panel utama yang isinya sudah diatur sendiri mendapat MCB untuk lantai itu.
  if (kind === 'PANEL') {
    const main = mainPanel(next, unitOf(r));
    if (main && main.d.id !== id && main.d.mcbs && !main.d.mcbs.some((m) => m.role === 'LANTAI' && m.floor === floorKey(r))) {
      const at = Math.max(...main.d.mcbs.map((m, i) => (m.role === 'SUMBER' || m.role === 'LANTAI' ? i : -1))) + 1;
      next = patchDevice(next, main.d.id, { mcbs: [...main.d.mcbs.slice(0, at), { id: rabUid(), role: 'LANTAI', floor: floorKey(r) }, ...main.d.mcbs.slice(at)] });
    }
  }
  return { site: next, id };
}

export interface DeviceSpot {
  room: string;
  side: number;
  off: number;
  out: boolean;
  /** Titik di muka dinding & arah keluar. */
  p: Pt;
  n: Pt;
  hint: string;
}

/** Dinding terdekat dari titik denah p (di lantai alat itu): ruangan, sisi, jarak dari sudut, muka dalam/luar. Snap ke tengah sisi & kelipatan 5 cm. */
export function snapDevice(site: RabSiteModel, d: RabElecDevice, home: RabRoom, p: Pt, pos: Map<string, Rect>): DeviceSpot | null {
  const s = deviceSize(d);
  const k = drawWallT(site) / 2;
  let best: { score: number; spot: DeviceSpot } | null = null;
  for (const r of site.rooms) {
    if (floorKey(r) !== floorKey(home) || r.unit_k !== home.unit_k) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    const inR = pointInPoly(poly, p[0], p[1]);
    for (let i = 0; i < r.sides.length; i++) {
      if (!solid(r, i)) continue;
      const [ia, ib] = sideFromTo(poly.length, i);
      const f = sideFrame(poly, i);
      if (!f || !poly[ia] || !poly[ib]) continue;
      const dist = distToSeg(p, f.A, f.B);
      // Muka dalam ruangan tempat kursor berada didahulukan; di luar rumah = muka luar dinding ruangan asal.
      const score = dist + (inR ? 0 : r.sides[i] === 'LUAR' ? 0.15 : 5) + (r.id === home.id ? 0 : 0.02);
      if (best && score >= best.score) continue;
      const w = Math.min(s.w / 2, f.len / 2);
      let off = (p[0] - f.A[0]) * f.d[0] + (p[1] - f.A[1]) * f.d[1];
      const mid = Math.abs(off - f.len / 2) < 0.08;
      off = mid ? f.len / 2 : Math.round(off / 0.05) * 0.05;
      off = r3(Math.max(w, Math.min(f.len - w, off)));
      const n: Pt = inR ? f.n : [-f.n[0], -f.n[1]];
      best = { score, spot: { room: r.id, side: i, off, out: !inR, p: [r3(f.A[0] + f.d[0] * off + n[0] * k), r3(f.A[1] + f.d[1] * off + n[1] * k)], n, hint: mid ? 'Tengah dinding' : `${Math.round((off - k) * 100)} · ${Math.round((f.len - off - k) * 100)} cm dari sudut` } };
    }
  }
  return best?.spot ?? null;
}

/** Pindahkan alat ke dinding hasil snap (boleh beda ruangan di lantai yang sama). */
export function moveDevice(site: RabSiteModel, id: string, spot: DeviceSpot): RabSiteModel {
  const hit = findDevice(site, id);
  if (!hit) return site;
  const d: RabElecDevice = { ...hit.d, side: spot.side, off: spot.off, out: spot.out || undefined };
  if (!d.out) delete d.out;
  if (spot.room === hit.room.id) return setRoom(site, hit.room.id, (r) => ({ ...r, elec: r.elec!.map((x) => (x.id === id ? d : x)) }));
  return { ...site, rooms: site.rooms.map((r) => (r.id === hit.room.id ? clean(r, r.elec!.filter((x) => x.id !== id)) : r.id === spot.room ? { ...r, elec: [...(r.elec || []), d] } : r)) };
}

/** Jumlah tombol saklar; tombol yang dihapus ikut melepas lampunya. */
export function setGang(site: RabSiteModel, id: string, gang: number): RabSiteModel {
  const hit = findDevice(site, id);
  if (!hit) return site;
  return patchDevice(site, id, { gang, btn: hit.d.btn?.slice(0, gang), pair: hit.d.pair?.slice(0, gang) });
}

export function setButton(site: RabSiteModel, id: string, i: number, keys: string[]): RabSiteModel {
  const hit = findDevice(site, id);
  if (!hit) return site;
  const mate = twoWayOf(site, hit.d, i);
  const next = putButton(site, hit.d, i, keys);
  // Two-way: tombol pasangannya selalu menyalakan lampu yang sama.
  const m = mate && findDevice(next, mate.d.id);
  return m ? putButton(next, m.d, mate.i, keys) : next;
}

const putButton = (site: RabSiteModel, d: RabElecDevice, i: number, keys: string[]) => patchDevice(site, d.id, { btn: Array.from({ length: gangOf(d) }, (_, k) => (k === i ? [...new Set(keys)] : d.btn?.[k] || [])) });

const putPair = (site: RabSiteModel, id: string, i: number, pair: string | null): RabSiteModel => {
  const hit = findDevice(site, id);
  if (!hit) return site;
  const list = Array.from({ length: gangOf(hit.d) }, (_, k) => (k === i ? pair : (hit.d.pair?.[k] ?? null)));
  return patchDevice(site, id, { pair: list.some(Boolean) ? list : undefined });
};

/** Lepas two-way: lampunya kembali hanya milik tombol ini, tombol pasangannya kosong. */
export function unpairButton(site: RabSiteModel, id: string, i: number): RabSiteModel {
  const hit = findDevice(site, id);
  const mate = hit && twoWayOf(site, hit.d, i);
  let next = putPair(site, id, i, null);
  if (!mate) return next;
  next = putPair(next, mate.d.id, mate.i, null);
  const m = findDevice(next, mate.d.id);
  return m ? putButton(next, m.d, mate.i, []) : next;
}

/** Jadikan dua tombol di saklar berbeda sepasang two-way; lampu keduanya digabung. */
export function pairButtons(site: RabSiteModel, id: string, i: number, mateId: string, j: number): RabSiteModel {
  if (id === mateId) return site;
  let next = site;
  for (const [x, k] of [[id, i], [mateId, j]] as const) {
    const h = findDevice(next, x);
    if (!h) return site;
    if (twoWayOf(next, h.d, k)) next = unpairButton(next, x, k);
  }
  const [a, b] = [findDevice(next, id)!.d, findDevice(next, mateId)!.d];
  const keys = [...(a.btn?.[i] || []), ...(b.btn?.[j] || [])];
  const pair = rabUid();
  next = putPair(putPair(next, id, i, pair), mateId, j, pair);
  return setButton(next, id, i, keys);
}

/** Pasangan two-way baru: saklar 1 tombol dipasang di ruangan `roomId`. */
export function pairNewSwitch(site: RabSiteModel, id: string, i: number, roomId: string): RabSiteModel {
  const a = addDevice(site, roomId, 'SAKLAR', { btn: [[]] });
  return a ? pairButtons(a.site, id, i, a.id, 0) : site;
}

export function swapButtons(site: RabSiteModel, id: string, i: number, j: number): RabSiteModel {
  const hit = findDevice(site, id);
  if (!hit) return site;
  const b = Array.from({ length: gangOf(hit.d) }, (_, k) => hit.d.btn?.[k] || []);
  if (!b[i] || !b[j]) return site;
  [b[i], b[j]] = [b[j], b[i]];
  const p = hit.d.pair && Array.from({ length: gangOf(hit.d) }, (_, k) => hit.d.pair![k] ?? null);
  if (p) [p[i], p[j]] = [p[j], p[i]];
  return patchDevice(site, id, { btn: b, pair: p });
}

/** Ubah isi Rumah MCB. Susunan bawaan disimpan apa adanya dulu supaya bisa diatur. */
export function setMcbs(site: RabSiteModel, id: string, fn: (list: RabMcb[]) => RabMcb[]): RabSiteModel {
  const hit = findDevice(site, id);
  if (!hit) return site;
  const cur = panelMcbs(site, hit.d, floorKey(hit.room));
  const next = fn(cur);
  const role = new Map(next.map((m) => [m.id, m.role]));
  const out = patchDevice(site, id, { mcbs: next });
  // MCB dihapus / berganti fungsi → alat yang memilihnya kembali dibagi otomatis.
  const lost = new Set(cur.filter((m) => role.get(m.id) !== m.role).map((m) => m.id));
  if (!lost.size) return out;
  return { ...out, rooms: out.rooms.map((r) => (r.elec?.some((d) => d.mcb && lost.has(d.mcb)) ? { ...r, elec: r.elec.map((d) => (d.mcb && lost.has(d.mcb) ? { ...d, mcb: undefined } : d)) } : r)) };
}

export function moveMcb(list: RabMcb[], from: number, to: number): RabMcb[] {
  if (from === to || !list[from] || to < 0 || to >= list.length) return list;
  const out = [...list];
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
}

export const newMcb = (role: RabMcbRole, floor?: number): RabMcb => ({ id: rabUid(), role, ...(role === 'LANTAI' ? { floor } : {}) });

/** Salinan alat untuk ruangan salinan: id baru; tombol yang mengarah ke lampu ruangan yang ikut disalin mengikuti salinannya. */
export function cloneElec(list: RabElecDevice[] | undefined, rooms: Map<string, string>, ids: Map<string, string>, whole: boolean): RabElecDevice[] | undefined {
  // Salin satu ruangan: Rumah MCB & meteran tidak ikut (satu per lantai / rumah).
  const src = (list || []).filter((d) => whole || (d.kind !== 'PANEL' && d.kind !== 'METER'));
  if (!src.length) return undefined;
  const nid = (id: string) => {
    if (!ids.has(id)) ids.set(id, rabUid());
    return ids.get(id)!;
  };
  const key = (k: string) => {
    const [r, rest] = k.split('|');
    return rooms.has(r) ? `${rooms.get(r)}|${rest}` : null;
  };
  // Kunci MCB bawaan = "<id panel>:X".
  const mcb = (id: string) => (id.includes(':') ? `${nid(id.split(':')[0])}:${id.split(':')[1]}` : nid(id));
  return src.map((d) => ({
    ...d,
    id: nid(d.id),
    ...(d.btn ? { btn: d.btn.map((b) => b.flatMap((k) => key(k) ?? [])) } : {}),
    ...(d.pair ? { pair: d.pair.map((k) => (k ? nid(k) : null)) } : {}),
    ...(d.mcb && whole ? { mcb: mcb(d.mcb) } : { mcb: undefined }),
    ...(d.mcbs ? { mcbs: d.mcbs.map((m) => ({ ...m, id: mcb(m.id) })) } : {}),
  }));
}

/** Jumlah sudut ruangan berubah (dots ditambah/dihapus) → alat tetap di dinding & titik yang sama. */
export function carryElec(prev: RabSiteModel, next: RabSiteModel): RabSiteModel {
  if (prev.rooms === next.rooms || !next.rooms.some((r) => r.elec?.length)) return next;
  const old = new Map(prev.rooms.map((r) => [r.id, r]));
  const hit = next.rooms.filter((r) => {
    const o = old.get(r.id);
    return o && r.elec?.length && o.elec === r.elec && o.sides.length !== r.sides.length;
  });
  if (!hit.length) return next;
  const [p0, p1] = [layoutSite(prev), layoutSite(next)];
  const upd = new Map<string, RabRoom>();
  for (const r of hit) {
    const o = old.get(r.id)!;
    const [a, b] = [p0.get(r.id), p1.get(r.id)];
    if (!a || !b) continue;
    const poly = roomPolyOf(r, b);
    upd.set(r.id, {
      ...r,
      elec: r.elec!.map((d) => {
        const q = placeDevice(prev, o, a, d);
        if (!q) return d;
        const best = r.sides.map((_, i) => ({ i, f: sideFrame(poly, i) })).filter((x) => x.f && solid(r, x.i)).map((x) => ({ ...x, s: distToSeg([q.x, q.y], x.f!.A, x.f!.B) })).sort((m, n) => m.s - n.s)[0];
        return best ? { ...d, side: best.i, off: r3((q.x - best.f!.A[0]) * best.f!.d[0] + (q.y - best.f!.A[1]) * best.f!.d[1]) } : d;
      }),
    });
  }
  return { ...next, rooms: next.rooms.map((r) => upd.get(r.id) ?? r) };
}
