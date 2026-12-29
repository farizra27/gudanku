/**
 * Cek otomatis denah: hal yang biasanya baru ketahuan di lapangan (ruangan tanpa jendela / lampu / pintu, bentang balok
 * terlalu panjang, daun pintu bertabrakan, pipa menembus struktur, dst.). Hanya memperingatkan; denah tidak diubah.
 * `go` memakai alamat yang sama dengan Cari, jadi klik peringatan = dibawa ke tempatnya.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { allElec, elecIssues } from './rabElec';
import { allLamps } from './rabLamp';
import { ledLamps } from './rabLed';
import { isBathRoom } from './rabBath';
import { editBeams, type EditBeam } from './rabBeamEdit';
import { FURNITURE_LABEL, furnSize } from './rabFurniture';
import { lowWallGap } from './rabElevation';
import { floorName } from './rabFloors';
import { centroidOf, linePoint, pointInPoly, type Pt } from './rabGeom';
import { landText, landWarnings } from './rabLand';
import { mezzWarnings } from './rabMezz';
import { mergeParentOf } from './rabRoomExtras';
import { headHeight, openingZ } from './rabOpeningSize';
import { pipeHit, houseOf } from './rabPipeRoute';
import { ceilShorts, ceilShortText, ceilShortTitle } from './rabPipeCeil';
import { pipeNetOf } from './rabPipeNet';
import { drawWallT, floorKey, floorsOf, layoutSite, openingPrims, placeOpenings, roomPolyOf, wallClickableSegments, wallLines, type PlacedOpening } from './rabPlan';
import { POINT_LABEL, wallOd } from './rabPlumbing';
import type { SearchGo } from './rabSearch';
import { stairAdvice, stairCenter, stairGeometry } from './rabStairs';
import { beamFiltersFor, columnsOf, manualBeamH, structureOf } from './rabStructure';
import { tankWarnings } from './rabTank';

export type CheckKind = 'JENDELA' | 'LAMPU' | 'PINTU' | 'BALOK' | 'TABRAK' | 'PIPA' | 'TANGGA' | 'LISTRIK' | 'DINDING' | 'LAIN';
export const CHECK_LABEL: Record<CheckKind, string> = {
  JENDELA: 'Ruangan tanpa jendela',
  LAMPU: 'Ruangan tanpa lampu',
  PINTU: 'Ruangan tanpa pintu',
  BALOK: 'Balok & jarak kolom',
  TABRAK: 'Pintu & jendela bertabrakan',
  PIPA: 'Pemipaan',
  TANGGA: 'Tangga & mezzanine',
  LISTRIK: 'Kelistrikan',
  DINDING: 'Dinding tidak sampai balok',
  LAIN: 'Taman & kolam',
};
export const CHECK_KINDS = Object.keys(CHECK_LABEL) as CheckKind[];

export interface CheckIssue {
  /** Tetap sama selama masalahnya sama (dipakai untuk "Abaikan"). */
  id: string;
  kind: CheckKind;
  title: string;
  detail: string;
  go: SearchGo;
}

const m2 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const key2 = (p: Pt) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;

/** Dua bidang cembung bertumpuk lebih dari `eps`? (sumbu pemisah) */
function overlap(A: Pt[], B: Pt[], eps: number): boolean {
  for (const P of [A, B])
    for (let i = 0; i < P.length; i++) {
      const [p, q] = [P[i], P[(i + 1) % P.length]];
      const L = dist(p, q);
      if (L < 1e-6) continue;
      const n: Pt = [-(q[1] - p[1]) / L, (q[0] - p[0]) / L];
      const span = (X: Pt[]) => {
        const v = X.map((x) => x[0] * n[0] + x[1] * n[1]);
        return [Math.min(...v), Math.max(...v)];
      };
      const [a0, a1] = span(A);
      const [b0, b1] = span(B);
      if (Math.min(a1, b1) - Math.max(a0, b0) < eps) return false;
    }
  return true;
}

/** Bidang sapuan daun pintu ayun, persis seperti busur di denah. */
function sweeps(o: PlacedOpening, t2: number): Pt[][] {
  return openingPrims(o, t2).flatMap((p) => {
    if (p.k !== 'A' || p.r < 0.25) return [];
    const a1 = p.a1 < p.a0 ? p.a1 + 360 : p.a1;
    const arc = Array.from({ length: 9 }, (_, i): Pt => {
      const t = ((p.a0 + ((a1 - p.a0) * i) / 8) * Math.PI) / 180;
      return [p.cx + p.r * Math.cos(t), p.cy + p.r * Math.sin(t)];
    });
    return [[[p.cx, p.cy] as Pt, ...arc]];
  });
}

interface Ctx {
  site: RabSiteModel;
  pos: ReturnType<typeof layoutSite>;
  polys: Map<string, Pt[]>;
  ops: PlacedOpening[];
  floorOf: Map<string, number>;
  at: (f: number, p: Pt) => string;
}
type Put = (kind: CheckKind, id: string, title: string, detail: string, go: SearchGo) => void;

/** Ruangan yang menyatu lewat dinding terbuka dihitung satu ruang; `air` = ada yang langsung terbuka ke luar / ke Area. */
function openGroups(c: Ctx) {
  const up = new Map<string, string>(c.site.rooms.map((r) => [r.id, r.id]));
  const root = (id: string): string => (up.get(id) === id ? id : root(up.get(id)!));
  const air = new Set<string>();
  for (const r of c.site.rooms) if (r.merged_into_id && up.has(r.merged_into_id)) up.set(root(r.id), root(r.merged_into_id));
  for (const f of floorsOf(c.site))
    for (const s of wallClickableSegments(c.site, f, c.pos)) {
      if (!s.open || s.b - s.a < 0.5) continue;
      const near = [-0.12, 0.12].map((off) => {
        const p = linePoint(s.o, s.c, (s.a + s.b) / 2, s.ang, off);
        return c.site.rooms.find((r) => floorKey(r) === f && c.polys.has(r.id) && pointInPoly(c.polys.get(r.id)!, p[0], p[1]));
      });
      const [a, b] = near;
      if (a && b) up.set(root(a.id), root(b.id));
      else if (a || b) air.add((a || b)!.id);
    }
  const airRoots = new Set([...air].map(root));
  for (const r of c.site.rooms) if (r.area) airRoots.add(root(r.id));
  return { root, isAir: (id: string) => airRoots.has(root(id)) };
}

function roomChecks(c: Ctx, put: Put) {
  const { site } = c;
  const g = openGroups(c);
  const has = { JENDELA: new Set<string>(), PINTU: new Set<string>(), LAMPU: new Set<string>() };
  const mark = (s: Set<string>, id: string | null | undefined) => id && s.add(g.root(id));
  for (const o of c.ops) {
    const s = o.type.kind === 'PINTU' || o.type.kind === 'PAGAR' ? has.PINTU : has.JENDELA;
    mark(s, o.room_id);
    // Bukaan milik dua ruangan yang dindingnya berbagi.
    for (const off of [-0.2, 0.2]) {
      const p = linePoint(o.o, o.c, (o.a + o.b) / 2, o.ang, off);
      const n = site.rooms.find((r) => floorKey(r) === c.floorOf.get(o.room_id) && c.polys.has(r.id) && pointInPoly(c.polys.get(r.id)!, p[0], p[1]));
      mark(s, n?.id);
    }
  }
  for (const r of site.rooms) if (r.rosters?.length || r.corner_glass?.length) mark(has.JENDELA, r.id);
  for (const l of [...allLamps(site, undefined, c.pos), ...ledLamps(site)]) if (!l.op) mark(has.LAMPU, l.roomId);
  // Tangga menyambung dua lantai: ruangannya bisa dicapai tanpa pintu.
  const stairIn = (r: RabRoom) => (site.stairs || []).some((s) => { const p = stairCenter(stairGeometry(s)); return pointInPoly(c.polys.get(r.id)!, p[0], p[1]); });
  for (const r of site.rooms) {
    const P = c.polys.get(r.id);
    if (!P || r.area || r.roof || mergeParentOf(site, r) || (r.top_roof?.space && r.top_roof.space !== 'INDOOR')) continue;
    if (/\bvoid\b|shaft/i.test(r.name)) continue;
    const f = floorKey(r);
    const at = centroidOf(P);
    const go: SearchGo = { floor: f, tab: 'rooms', area: 'ruangan', pick: { k: 'room', id: r.id }, at };
    const gap = lowWallGap(site, r);
    if (gap) put('DINDING', r.id, r.name, `Tinggi dindingnya ${m2(Number(r.height))} m, sedangkan lantai ini ${m2(Number(r.height) + gap)} m, jadi ada celah ${m2(gap * 100)} cm di bawah balok. Samakan di Edit Ruangan, bagian Ukuran.`, go);
    const where = floorName(site, f);
    const k = g.root(r.id);
    if (!has.JENDELA.has(k) && !g.isAir(r.id) && !/tangga|koridor|selasar|lorong|gudang/i.test(r.name))
      put('JENDELA', r.id, r.name, `${where}. Belum ada jendela atau roster${isBathRoom(r) ? ', jadi udara lembap tidak keluar' : ', jadi tidak ada cahaya dan udara dari luar'}.`, go);
    if (!has.PINTU.has(k) && !g.isAir(r.id) && !stairIn(r)) put('PINTU', r.id, r.name, `${where}. Tidak ada pintu dan tidak ada dinding yang dibuka.`, go);
    if (!has.LAMPU.has(k)) put('LAMPU', r.id, r.name, `${where}. Belum ada titik lampu.`, go);
  }
}

/** Ruas balok segaris yang bersambung digabung menjadi satu balok. */
function joinBeams(list: EditBeam[], hOf: (b: EditBeam) => number) {
  const out: { a: Pt; b: Pt; h: number; anak: boolean }[] = [];
  for (const b of list) {
    let n = { a: [b.x1, b.y1] as Pt, b: [b.x2, b.y2] as Pt, h: hOf(b), anak: b.kind === 'ANAK' };
    if (dist(n.a, n.b) < 0.05) continue;
    for (let i = 0; i < out.length; ) {
      const o = out[i];
      const L = dist(o.a, o.b);
      const u: Pt = [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L];
      const off = (p: Pt) => Math.abs((p[0] - o.a[0]) * u[1] - (p[1] - o.a[1]) * u[0]);
      const t = (p: Pt) => (p[0] - o.a[0]) * u[0] + (p[1] - o.a[1]) * u[1];
      const [t0, t1] = [Math.min(t(n.a), t(n.b)), Math.max(t(n.a), t(n.b))];
      if (o.anak !== n.anak || Math.abs(o.h - n.h) > 0.005 || off(n.a) > 0.04 || off(n.b) > 0.04 || t0 > L + 0.08 || t1 < -0.08) {
        i++;
        continue;
      }
      const s0 = Math.min(0, t0);
      const s1 = Math.max(L, t1);
      n = { ...n, a: [o.a[0] + u[0] * s0, o.a[1] + u[1] * s0], b: [o.a[0] + u[0] * s1, o.a[1] + u[1] * s1] };
      out.splice(i, 1);
      i = 0;
    }
    out.push(n);
  }
  return out;
}

/**
 * Bentang balok di atas lantai f. Di ruang terbuka: tinggi balok minimal L/16 (kantilever L/8), angka awal SNI 2847 untuk
 * balok tanpa hitungan lendutan. Di atas dinding: jarak kolom praktis mengikuti "Jarak maks. kolom" di Struktur.
 */
function beamChecks(c: Ctx, put: Put) {
  const { site } = c;
  const st = structureOf(site);
  const gap = Math.max(1, Number(st.max_span) || 3);
  for (const f of floorsOf(site)) {
    const ring = beamFiltersFor(site, f).includes('RING');
    const { list } = ring ? editBeams(site, f, ['RING'], c.pos) : beamFiltersFor(site, f + 1).includes('BALOK') ? editBeams(site, f + 1, ['BALOK'], c.pos) : { list: [] };
    const beams = joinBeams(list, (b) => b.h ?? manualBeamH(site, b.kind === 'SLOOF' ? 'INDUK' : b.kind));
    const cols = columnsOf(site, f, c.pos).filter((q) => !q.free && q.par == null);
    if (!cols.length) continue; // belum memakai struktur beton
    const walls = wallLines(site, f, c.pos);
    const onWall = (p: Pt) =>
      walls.some((w) => {
        const A = linePoint(w.o, w.c, w.a, w.ang);
        const B = linePoint(w.o, w.c, w.b, w.ang);
        const L = dist(A, B) || 1;
        const t = ((p[0] - A[0]) * (B[0] - A[0]) + (p[1] - A[1]) * (B[1] - A[1])) / L;
        return t > -0.1 && t < L + 0.1 && Math.abs((p[0] - A[0]) * (B[1] - A[1]) - (p[1] - A[1]) * (B[0] - A[0])) / L < 0.12;
      });
    const bare: { len: number; at: Pt }[] = [];
    beams.forEach((b, i) => {
      const L = dist(b.a, b.b);
      const u: Pt = [(b.b[0] - b.a[0]) / L, (b.b[1] - b.a[1]) / L];
      const P = (t: number): Pt => [b.a[0] + u[0] * t, b.a[1] + u[1] * t];
      const ts = cols.flatMap((q) => {
        const t = (q.x - b.a[0]) * u[0] + (q.y - b.a[1]) * u[1];
        return Math.abs((q.x - b.a[0]) * u[1] - (q.y - b.a[1]) * u[0]) < 0.2 && t > -0.25 && t < L + 0.25 ? [Math.max(0, Math.min(L, t))] : [];
      });
      // Ujung yang menumpu di badan balok lain; balok anak juga ditumpu tiap balok induk yang dilewatinya.
      beams.forEach((o, j) => {
        if (i === j || (o.anak && !b.anak)) return;
        const Lo = dist(o.a, o.b);
        const v: Pt = [(o.b[0] - o.a[0]) / Lo, (o.b[1] - o.a[1]) / Lo];
        const cr = u[0] * v[1] - u[1] * v[0];
        if (Math.abs(cr) < 0.2) return;
        const d: Pt = [o.a[0] - b.a[0], o.a[1] - b.a[1]];
        const t = (d[0] * v[1] - d[1] * v[0]) / cr;
        const s = (d[0] * u[1] - d[1] * u[0]) / cr;
        const inside = s > 0.2 && s < Lo - 0.2;
        if (t > -0.2 && t < L + 0.2 && inside && (b.anak || t < 0.2 || t > L - 0.2)) ts.push(Math.max(0, Math.min(L, t)));
      });
      ts.sort((x, y) => x - y);
      const spans: [number, number, boolean][] = [];
      if (!ts.length) spans.push([0, L, false]);
      else {
        spans.push([0, ts[0], false]);
        ts.forEach((t, k) => k && spans.push([ts[k - 1], t, true]));
        spans.push([ts[ts.length - 1], L, false]);
      }
      for (const [t0, t1, both] of spans) {
        const len = t1 - t0;
        if (len < 0.6) continue;
        const N = Math.max(4, Math.ceil(len / 0.25));
        const wall = Array.from({ length: N }, (_, k) => onWall(P(t0 + (len * (k + 0.5)) / N))).filter(Boolean).length / N;
        const at = P((t0 + t1) / 2);
        const go: SearchGo = { floor: f, tab: 'struct', at };
        const h = Math.round(b.h * 100);
        const where = c.at(f, at);
        const id = `${f}|${key2(P(t0))}|${key2(P(t1))}`;
        if (wall > 0.9) {
          if (both && len > gap * 1.1) bare.push({ len, at });
          continue;
        }
        const need = Math.ceil((len / (both ? 16 : 8)) * 20) * 5;
        if (!ts.length) put('BALOK', id, `Balok ${m2(len)} m tanpa kolom`, `${where}. Tidak ada kolom atau balok lain yang menumpunya.`, go);
        else if (need > h + 0.5) put('BALOK', id, both ? `Bentang balok ${m2(len)} m` : `Ujung balok menggantung ${m2(len)} m`, `${where}. Tinggi balok ${h} cm, patokan awal minimal ${need} cm. Tambah kolom atau tinggikan baloknya.`, go);
      }
    });
    // Kolom praktis memang bawaannya mati: cukup satu baris per lantai, menunjuk ruas terpanjang.
    if (bare.length) {
      const top = bare.reduce((a, b) => (b.len > a.len ? b : a));
      put('BALOK', `KP|${f}`, `${bare.length} ruas dinding tanpa kolom praktis`, `${floorName(site, f)}. Jarak kolomnya lebih dari ${m2(gap)} m (batas di Struktur), terpanjang ${m2(top.len)} m di ${c.at(f, top.at)}.`, { floor: f, tab: 'struct', at: top.at });
    }
  }
}

function swingChecks(c: Ctx, put: Put) {
  const { site } = c;
  const t2 = drawWallT(site) / 2;
  const keyOf = (o: PlacedOpening) => `${o.room_id}:${o.opening_idx}:${o.unit_idx}`;
  const list = c.ops
    .filter((o) => o.opening_idx >= 0)
    .map((o) => ({ o, f: c.floorOf.get(o.room_id) ?? 1, key: keyOf(o), at: linePoint(o.o, o.c, (o.a + o.b) / 2, o.ang), sw: o.type.kind === 'PINTU' ? sweeps(o, t2) : [] }));
  const go = (q: (typeof list)[number]): SearchGo => ({ floor: q.f, pick: { k: 'op', id: q.key }, at: q.at });
  const head = headHeight(site);
  const where = (q: (typeof list)[number]) => `${site.rooms.find((r) => r.id === q.o.room_id)?.name ?? ''}, ${floorName(site, q.f)}`;
  const H = new Map(site.rooms.map((r) => [r.id, Number(r.height) || 3]));
  list.forEach((p, i) =>
    list.slice(i + 1).forEach((q) => {
      if (p.f !== q.f) return;
      const id = [p.key, q.key].sort().join('|');
      if (dist(p.at, q.at) < 6 && p.sw.some((A) => q.sw.some((B) => overlap(A, B, 0.04))))
        put('TABRAK', id, `${p.o.type.code} dan ${q.o.type.code} saling bertabrakan`, `${where(p)}. Sapuan kedua daun pintunya bertumpuk. Balik arah bukanya atau geser salah satunya.`, { ...go(p), at: mid(p.at, q.at) });
      if (p.o.o !== q.o.o || Math.abs(p.o.c - q.o.c) > 0.08 || Math.abs((p.o.ang ?? 0) - (q.o.ang ?? 0)) > 1 || Math.min(p.o.b, q.o.b) - Math.max(p.o.a, q.o.a) < 0.03) return;
      const [zp, zq] = [p, q].map((x) => openingZ(x.o, H.get(x.o.room_id) ?? 3, head));
      if (zp && zq && Math.min(zp[1], zq[1]) - Math.max(zp[0], zq[0]) < 0.03) return;
      put('TABRAK', `W|${id}`, `${p.o.type.code} dan ${q.o.type.code} bertumpuk`, `${where(p)}. Keduanya menempati dinding yang sama. Geser salah satunya.`, go(p));
    })
  );
  const HIGH = new Set(['WATER_HEATER', 'KRAN', 'KRAN_WC', 'SHOWER', 'TOWER_AIR']);
  for (const u of site.furniture || []) {
    if (HIGH.has(u.kind)) continue;
    const { w, l } = furnSize(u);
    if ((u.kind === 'ASET' && l < 0.06) || w < 0.06) continue;
    const a = ((u.rot || 0) * Math.PI) / 180;
    const box = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]): Pt => [u.x + (x * w * Math.cos(a)) / 2 - (y * l * Math.sin(a)) / 2, u.y + (x * w * Math.sin(a)) / 2 + (y * l * Math.cos(a)) / 2]);
    for (const q of list)
      if (q.f === (u.floor ?? 1) && dist(q.at, [u.x, u.y]) < 6 && q.sw.some((A) => overlap(A, box, 0.05)))
        put('TABRAK', `F|${q.key}|${u.id}`, `${q.o.type.code} terhalang ${FURNITURE_LABEL[u.kind].toLowerCase()}`, `${where(q)}. Daun pintunya mengenai perabot saat dibuka.`, { ...go(q), at: mid(q.at, [u.x, u.y]) });
  }
}

function pipeChecks(c: Ctx, put: Put) {
  const { site } = c;
  const pts = site.plumbing?.points || [];
  const net = pipeNetOf(site);
  const NAME = { KOLOM: 'kolom', BALOK: 'balok', SLOOF: 'sloof', TANGGA: 'tangga', CAKAR: 'cakar ayam', BUKAAN: 'pintu/jendela' } as const;
  const h = houseOf(site);
  type Q3 = [number, number, number];
  const seen = new Set<string>();
  const test = (f: number, a: Q3, b: Q3, r: number) => {
    const o = pipeHit(h.solids, a, b, r);
    if (!o) return;
    const at: Pt = [(o.box[0] + o.box[2]) / 2, (o.box[1] + o.box[3]) / 2];
    // Balok & sloof panjang: tunjuk ruas pipanya, bukan tengah baloknya.
    const p: Pt = o.kind === 'KOLOM' || o.kind === 'CAKAR' ? at : mid([a[0], a[1]], [b[0], b[1]]);
    const id = `${f}|${o.kind}|${key2(at)}`;
    if (seen.has(id)) return;
    seen.add(id);
    put('PIPA', id, `Pipa menembus ${NAME[o.kind]}`, `${c.at(f, p)}. Geser sisi pipanya di denah supaya lewat di sampingnya.`, { floor: f, tab: 'pipe', at: p });
  };
  for (const s of net.segs) test(s.floor, s.a, s.b, wallOd(s.inch) / 2 - 0.004);
  for (const q of site.plumbing?.pipes || []) {
    if (q.vert) continue;
    const z = (i: number) => (h.base.get(q.floor) ?? 0) + (q.z?.[i] ?? 0) / 100;
    q.pts.forEach((p, i) => i && test(q.floor, [q.pts[i - 1][0], q.pts[i - 1][1], z(i - 1)], [p[0], p[1], z(i)], (q.inch ? wallOd(q.inch) : (q.dia || 25) / 1000) / 2));
  }
  for (const x of ceilShorts(site)) put('PIPA', `CC|${x.room}`, `Ceiling Clearance kurang: ${ceilShortTitle(site, x)}`, ceilShortText(x), { floor: x.floor, tab: 'rooms', area: 'ruangan', pick: { k: 'room', id: x.room }, at: x.at });
  net.issues.forEach((t, i) => put('PIPA', `N|${t.slice(0, 40)}|${i}`, t.split(/, (?:jadi|airnya)/)[0].replace(/\.$/, ''), t, { tab: 'pipe' }));
  if (pts.length)
    for (const r of site.rooms) {
      const P = c.polys.get(r.id);
      if (!P || !isBathRoom(r)) continue;
      const f = floorKey(r);
      if (!pts.some((q) => q.kind === 'FLOOR_DRAIN' && q.floor === f && pointInPoly(P, q.x, q.y))) put('PIPA', `FD|${r.id}`, `${r.name} tanpa floor drain`, `${floorName(site, f)}. Air di lantainya tidak punya jalan keluar.`, { floor: f, tab: 'pipe', at: centroidOf(P) });
    }
  for (const q of pts) if (q.kind === 'GROUND_TANK') tankWarnings(site, q).forEach((t, i) => put('PIPA', `T|${q.id}|${i}`, POINT_LABEL.GROUND_TANK, t, { floor: q.floor, tab: 'pipe', pick: { k: 'pipe', id: `P|${q.id}` }, at: [q.x, q.y] }));
}

const cache = new WeakMap<RabSiteModel, CheckIssue[]>();

/** Semua peringatan denah ini, termasuk yang sudah diabaikan (lihat `openIssues`). */
export function checkSite(site: RabSiteModel): CheckIssue[] {
  const hit = cache.get(site);
  if (hit) return hit;
  const out: CheckIssue[] = [];
  if (site.rooms.length) {
    const pos = layoutSite(site);
    const polys = new Map(site.rooms.flatMap((r): [string, Pt[]][] => (pos.get(r.id) ? [[r.id, roomPolyOf(r, pos.get(r.id)!)]] : [])));
    const c: Ctx = {
      site,
      pos,
      polys,
      ops: placeOpenings(site, pos),
      floorOf: new Map(site.rooms.map((r) => [r.id, floorKey(r)])),
      at: (f, p) => {
        const near = (d: number) => [[0, 0], [d, d], [-d, d], [d, -d], [-d, -d]].map(([x, y]) => site.rooms.find((r) => floorKey(r) === f && polys.has(r.id) && pointInPoly(polys.get(r.id)!, p[0] + x, p[1] + y))).find(Boolean);
        const r = near(0.15);
        return r ? `${r.name}, ${floorName(site, f)}` : floorName(site, f);
      },
    };
    const put: Put = (kind, id, title, detail, go) => void out.push({ id: `${kind}:${id}`, kind, title, detail, go });
    roomChecks(c, put);
    beamChecks(c, put);
    swingChecks(c, put);
    pipeChecks(c, put);
    for (const s of site.stairs || []) {
      const a = stairAdvice(s);
      const at = stairCenter(stairGeometry(s));
      if (!a.ok) put('TANGGA', s.id, s.name || 'Tangga', a.text, { floor: s.floor ?? 1, tab: 'stairs', pick: { k: 'stair', id: s.id }, at });
    }
    for (const m of site.mezz || []) mezzWarnings(site, m).forEach((t, i) => put('TANGGA', `${m.id}|${i}`, m.kind === 'MEZZ' ? 'Mezzanine' : 'Split Level', t, { floor: m.floor, tab: 'stairs', find: 'Mezzanine', at: [m.x, m.y] }));
    // Lampu yang belum ada sudah disebut per ruangan; di sini hanya jaringan listriknya.
    if (allElec(site, undefined, pos).length) for (const e of elecIssues(site, pos)) put('LISTRIK', e.text.slice(0, 48), e.text.replace(/\.$/, '').split(', jadi')[0], e.text, { tab: 'finish', fin: 'elec' });
    for (const e of site.land || []) landWarnings(site, e).forEach((t, i) => put('LAIN', `${e.id}|${i}`, landText(e), t, { floor: e.floor, tab: 'land', pick: { k: 'land', id: e.id }, at: [e.x, e.y] }));
  }
  cache.set(site, out);
  return out;
}

/** Sudah pernah diperiksa, jadi `checkSite` langsung menjawab. */
export const checkReady = (site: RabSiteModel) => cache.has(site);
/** Simpan hasil periksa dari Web Worker (rabPipeWork.ts). */
export const seedChecks = (site: RabSiteModel, list: CheckIssue[]) => void cache.set(site, list);

/** Peringatan yang belum diabaikan. */
export const openIssues = (site: RabSiteModel): CheckIssue[] => {
  const skip = new Set(site.check_skip || []);
  return checkSite(site).filter((q) => !skip.has(q.id));
};
/** Abaikan / tampilkan lagi. Catatan untuk masalah yang sudah tidak ada ikut dibersihkan. */
export function skipIssue(site: RabSiteModel, id: string, on: boolean): RabSiteModel {
  const live = new Set(checkSite(site).map((q) => q.id));
  const list = (site.check_skip || []).filter((x) => x !== id && live.has(x));
  const next = on ? [...list, id] : list;
  return { ...site, check_skip: next.length ? next : undefined };
}
