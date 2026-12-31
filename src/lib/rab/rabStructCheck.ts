/**
 * Pemeriksaan awal struktur beton untuk lembar gambar kerja. Beban diambil dari denah (dak, dinding, atap), lalu tiap jenis
 * balok, pelat, kolom, dan pondasi dibandingkan dengan kemampuannya memakai rumus SNI 2847:2019. Hasilnya bahan diskusi
 * dengan ahli struktur, bukan pengganti hitungannya: puntir, simpangan gempa, angin, dan lendutan tidak dihitung.
 */
import type { RabRebarKind, RabRebarSpec, RabSiteModel } from '@/types/rab';
import { calcView, rawView } from './rabAreaRoom';
import { floorWallH } from './rabElevation';
import { isRooftopFloor } from './rabFloors';
import { distToSeg, linePoint, pointInPoly, polyArea, type Pt } from './rabGeom';
import { drawWallT, floorsOf, layoutSite, roomPolyOf, wallLines } from './rabPlan';
import { hasPeil, retainRows, RETAIN_LABEL, peilSideName } from './rabPeil';
import { barLayout, coverAt, rebarSpec } from './rabRebar';
import { rebarEls, type RebarEl } from './rabRebarInfo';
import { roofParts } from './rabRoofFrame';
import { rooftopRooms } from './rabRooftop';
import { columnsOf, columnDims, slabRoomsOn, structureOf, type ColumnPoint } from './rabStructure';
import { WALL_MAT, wallMatOfSite } from './rabWallMat';

export interface StructAssume {
  /** Daya dukung tanah izin (kN/m²) & percepatan gempa desain periode pendek (g). */
  soil?: number;
  sds?: number;
}
export const SOIL_DEFAULT = 150;
export const SDS_DEFAULT = 0.75;
/** Ukuran pondasi batu kali yang dihitung RAB (m): lebar atas, lebar bawah, tinggi. */
export const STONE = { top: 0.3, bot: 0.6, h: 0.7 };

// Berat jenis (kN/m³) dan beban mati tambahan (kN/m²).
const G_CON = 24;
const G_SOIL = 18;
const G_STONE = 22;
const SIDL = 1.3;
const SIDL_ROOF = 1;
const ROOF_D = 0.5;
const WALL_KN: Record<string, number> = { HEBEL: 6.5, BATA_MERAH: 17, BATAKO: 14 };
const G_PLASTER = 21;

export interface StructType {
  code: string;
  kind: RabRebarKind;
  w: number;
  h: number;
  spec: RabRebarSpec;
  begel_d: number;
  begel_s: number;
  els: RebarEl[];
  /** Jumlah batang elemen & panjang total (m). */
  n: number;
  len: number;
}
const PREFIX: Partial<Record<RabRebarKind, string>> = { K1: 'K', KP: 'KP', SLOOF: 'S', INDUK: 'B', ANAK: 'BA', RING: 'RB', GANTUNG: 'BG' };
const ORDER: RabRebarKind[] = ['K1', 'KP', 'SLOOF', 'INDUK', 'ANAK', 'RING', 'GANTUNG'];

const typeCache = new WeakMap<RabSiteModel, StructType[]>();
/** Elemen yang ukuran & besinya sama memakai satu kode; kode ini dipakai di semua lembar. */
export function structTypes(site: RabSiteModel): StructType[] {
  const hit = typeCache.get(site);
  if (hit) return hit;
  const map = new Map<string, StructType>();
  for (const e of rebarEls(site)) {
    if (!PREFIX[e.kind]) continue;
    const [w, h] = e.s.b ? [e.p.w, e.p.h] : [Math.min(e.p.w, e.p.h), Math.max(e.p.w, e.p.h)];
    const k = `${e.kind}|${w.toFixed(3)}|${h.toFixed(3)}|${e.s.d}|${e.s.s}`;
    const t = map.get(k) || { code: '', kind: e.kind, w, h, spec: rebarSpec(site, e.kind), begel_d: e.s.d, begel_s: e.s.s, els: [], n: 0, len: 0 };
    t.els.push(e);
    t.n++;
    t.len += e.s.len;
    map.set(k, t);
  }
  const out: StructType[] = [];
  for (const k of ORDER) [...map.values()].filter((t) => t.kind === k).sort((a, b) => b.n - a.n || b.w * b.h - a.w * a.h).forEach((t, i) => out.push({ ...t, code: `${PREFIX[k]}${i + 1}` }));
  typeCache.set(site, out);
  return out;
}
export const typeOfEl = (site: RabSiteModel, key: string) => structTypes(site).find((t) => t.els.some((e) => e.key === key)) ?? null;

export interface StructCheck {
  group: string;
  code: string;
  item: string;
  need: string;
  have: string;
  /** Terpakai: 1 = pas batas, lebih = KURANG. */
  ratio: number;
  rule: string;
}
export interface StructReport {
  checks: StructCheck[];
  bad: StructCheck[];
  assume: [string, string][];
  notes: string[];
  /** Hal yang harus diputuskan selain cek yang KURANG. */
  open: string[];
  columns: { c: ColumnPoint; code: string; pu: number; ps: number }[];
}

const f1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 });
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const area1 = (d: number) => (Math.PI * d * d) / 4;
const fcGrade = (g?: string) => (Number(String(g || 'K-225').replace(/\D/g, '')) || 225) * 0.083;
export const fcOf = (site: RabSiteModel) => fcGrade(structureOf(site).con_grade);
/** Dak bisa memakai mutu sendiri. */
export const fcDakOf = (site: RabSiteModel) => fcGrade(structureOf(site).con_grade_dak || structureOf(site).con_grade);
export const fyOf = (ulir?: boolean) => (ulir ? 420 : 280);
/** Kuat lentur rencana satu sisi tarik (kNm): `as` mm², `b` & `d` mm. */
export function flexCap(as: number, fy: number, fc: number, b: number, d: number): number {
  const a = (as * fy) / (0.85 * fc * b);
  return (0.9 * as * fy * Math.max(0, d - a / 2)) / 1e6;
}
/** Kuat geser rencana balok (kN), begel dua kaki. */
export const shearCap = (fc: number, b: number, d: number, av: number, fyt: number, s: number) => (0.75 * (0.17 * Math.sqrt(fc) * b * d + (av * fyt * d) / s)) / 1000;
/** Kuat tekan rencana maksimum kolom bersengkang (kN). */
export const axialCap = (fc: number, ag: number, as: number, fy: number) => (0.65 * 0.8 * (0.85 * fc * (ag - as) + fy * as)) / 1000;

const live = (name: string, area: boolean, roof: boolean) => (roof ? 0.96 : area && /balkon|balcony/i.test(name) ? 2.88 : /kamar tidur|kamar anak|kamar art|kamar utama|bedroom/i.test(name) ? 1.44 : 1.92);
interface Load { x: number; y: number; d: number; l: number }
type Seg = { a: Pt; b: Pt };
const segHit = (p: Pt, u: Pt, s: Seg): number | null => {
  const [ex, ey] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
  const den = u[0] * ey - u[1] * ex;
  if (Math.abs(den) < 1e-9) return null;
  const [qx, qy] = [s.a[0] - p[0], s.a[1] - p[1]];
  const t = (qx * ey - qy * ex) / den;
  const v = (qx * u[1] - qy * u[0]) / den;
  return t > 0.05 && v > -0.02 && v < 1.02 ? t : null;
};

export function structCheck(full0: RabSiteModel, as: StructAssume = {}): StructReport {
  const full = rawView(full0);
  const site = calcView(full);
  const st = structureOf(site);
  const fc = fcOf(site);
  const soil = Number(as.soil) > 0 ? Number(as.soil) : SOIL_DEFAULT;
  const sds = Number(as.sds) > 0 ? Number(as.sds) : SDS_DEFAULT;
  const floors = floorsOf(site);
  const low = floors[0] ?? 1;
  const pos = layoutSite(full);
  const types = structTypes(full);
  const T = drawWallT(site);
  const mat = wallMatOfSite(site);
  const wallQ = WALL_MAT[mat].t * (WALL_KN[mat] ?? 10) + Math.max(0, T - WALL_MAT[mat].t) * G_PLASTER;
  const checks: StructCheck[] = [];
  const open: string[] = [];
  const add = (group: string, code: string, item: string, need: string, have: string, ratio: number, rule: string) => {
    if (!Number.isFinite(ratio)) return;
    checks.push({ group, code, item, need, have, ratio, rule });
  };

  // ---- beban tiap lantai: titik-titik dak & dinding di puncak lantai f
  const parts = roofParts(site);
  const roofRooms = new Set(rooftopRooms(site).map((r) => r.id));
  const STEP = 0.25;
  const levels = floors.map((f) => {
    const rooms = slabRoomsOn(site, full, f).slabRooms.flatMap((r) => { const rc = pos.get(r.id); return rc ? [{ r, poly: roomPolyOf(r, rc), rc }] : []; });
    const pts: Load[] = [];
    let slab = 0;
    for (const { r, poly, rc } of rooms) {
      const roof = roofRooms.has(r.id) || isRooftopFloor(site, r.floor ?? 1);
      const voids = (r.voids || []).filter((v) => v.pts.length > 2).map((v) => ({ kuda: v.kind === 'KUDA', p: v.pts.map((q): Pt => [rc.x + q.x, rc.y + q.y]) }));
      const [xs, ys] = [poly.map((p) => p[0]), poly.map((p) => p[1])];
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const D = st.slab_t * G_CON + (roof ? SIDL_ROOF : SIDL);
      const L = live(r.name, !!r.area, roof);
      const cell: Load[] = [];
      for (let x = x0 + STEP / 2; x < x1; x += STEP) for (let y = y0 + STEP / 2; y < y1; y += STEP) {
        if (!pointInPoly(poly, x, y)) continue;
        const v = voids.find((q) => pointInPoly(q.p, x, y));
        if (v && !v.kuda) continue;
        // Di bawah kuda-kuda tidak ada dak; beban atap ringan ditanggung di tempat yang sama.
        cell.push(v ? { x, y, d: ROOF_D, l: 0.96 } : { x, y, d: D, l: L });
      }
      const k = cell.length ? Math.abs(polyArea(poly)) / (cell.length * STEP * STEP + voids.filter((v) => !v.kuda).reduce((a, v) => a + Math.abs(polyArea(v.p)), 0)) : 1;
      slab += cell.length * STEP * STEP;
      pts.push(...cell.map((c) => ({ ...c, d: c.d * k * STEP * STEP, l: c.l * k * STEP * STEP })));
    }
    if (!rooms.length && f === floors[floors.length - 1] && parts?.area) {
      const all = site.rooms.filter((r) => (r.floor ?? 1) === f && pos.get(r.id)).map((r) => roomPolyOf(r, pos.get(r.id)!));
      for (const poly of all) {
        const c: Pt = [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
        const m2 = Math.abs(polyArea(poly));
        pts.push({ x: c[0], y: c[1], d: ROOF_D * m2, l: 0.96 * m2 });
      }
    }
    // Dinding lantai di atasnya yang menumpu di puncak lantai ini.
    const up = floors[floors.indexOf(f) + 1];
    const walls: (Seg & { q: number })[] = [];
    if (up != null) {
      const H = floorWallH(site, up);
      if (H > 0) for (const w of wallLines(site, up, layoutSite(site))) {
        const ang = w.ang ?? (w.o === 'V' ? 90 : 0);
        walls.push({ a: linePoint(w.o, w.c, w.a, ang), b: linePoint(w.o, w.c, w.b, ang), q: wallQ * H });
      }
    }
    for (const w of walls) {
      const n = Math.max(1, Math.round(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) / 0.5));
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) / n;
      for (let i = 0; i < n; i++) pts.push({ x: w.a[0] + ((w.b[0] - w.a[0]) * (i + 0.5)) / n, y: w.a[1] + ((w.b[1] - w.a[1]) * (i + 0.5)) / n, d: w.q * len, l: 0 });
    }
    const beams = types.filter((t) => t.kind === 'INDUK' || t.kind === 'ANAK' || t.kind === 'RING').flatMap((t) => t.els.filter((e) => e.floor === f && e.s.b && (e.p.slab || (!rooms.length && t.kind === 'RING' && !isRooftopFloor(site, f)))).map((e) => ({ t, e, a: e.s.a as Pt, b: e.s.b as Pt })));
    for (const b of beams) for (const q of [b.a, b.b]) pts.push({ x: q[0], y: q[1], d: (b.t.w * b.t.h * G_CON * b.e.s.len) / 2, l: 0 });
    return { f, rooms, pts, walls, beams, slab };
  });

  // ---- balok
  const factor = (d: number, l: number) => Math.max(1.4 * d, 1.2 * d + 1.6 * l);
  for (const lv of levels) {
    const at = (p: Pt) => lv.rooms.find((q) => pointInPoly(q.poly, p[0], p[1]));
    const worst = new Map<string, StructCheck[]>();
    const keep = (t: StructType, c: Omit<StructCheck, 'group' | 'code'>) => {
      const k = t.code;
      const l = worst.get(k) || [];
      const i = l.findIndex((x) => x.item === c.item);
      if (!Number.isFinite(c.ratio)) return;
      if (i < 0) l.push({ group: 'Balok', code: k, ...c });
      else if (l[i].ratio < c.ratio) l[i] = { group: 'Balok', code: k, ...c };
      worst.set(k, l);
    };
    const posts = columnsOf(site, lv.f, layoutSite(site)).filter((c) => c.kind === 'K1');
    // Kolom di dekat as balok (dinding atas & bawah sering selisih beberapa cm) ikut menumpu, jadi bentangnya dipotong di sana.
    const spans = lv.beams.flatMap((b) => {
      const L = b.e.s.len;
      if (L < 0.5) return [];
      const u: Pt = [(b.b[0] - b.a[0]) / L, (b.b[1] - b.a[1]) / L];
      const ts = posts.flatMap((c) => { const [dx, dy] = [c.x - b.a[0], c.y - b.a[1]]; const t = dx * u[0] + dy * u[1]; return Math.abs(dy * u[0] - dx * u[1]) < 0.2 && t > 0.3 && t < L - 0.3 ? [t] : []; }).sort((x, y) => x - y);
      const all = [0, ...ts, L];
      return all.slice(1).map((t, i) => ({ t: b.t, me: b, u, L: t - all[i], a: [b.a[0] + u[0] * all[i], b.a[1] + u[1] * all[i]] as Pt }));
    });
    for (const b of spans) {
      const { L, u } = b;
      if (L < 0.5) continue;
      const N = 9;
      const w: number[] = [];
      for (let i = 0; i < N; i++) {
        const s = ((i + 0.5) / N) * L;
        const p: Pt = [b.a[0] + u[0] * s, b.a[1] + u[1] * s];
        let q = 1.2 * b.t.w * Math.max(0, b.t.h - (lv.rooms.length ? st.slab_t : 0)) * G_CON;
        for (const k of [1, -1]) {
          const n: Pt = [-u[1] * k, u[0] * k];
          const room = at([p[0] + n[0] * 0.12, p[1] + n[1] * 0.12]);
          if (!room) continue;
          let far = Infinity;
          for (const o of lv.beams) if (o !== b.me) { const h = segHit(p, n, o); if (h != null && h > 0.2 && h < far) far = h; }
          // Tidak ada balok seberang: pelat bertumpu di sini saja sampai tepinya.
          let reach = far / 2;
          if (!Number.isFinite(far)) { reach = 0; while (reach < 6 && at([p[0] + n[0] * (reach + 0.1), p[1] + n[1] * (reach + 0.1)])) reach += 0.1; }
          const wid = Number.isFinite(far) ? Math.min(reach, s, L - s) : reach;
          const roof = roofRooms.has(room.r.id);
          q += wid * factor(st.slab_t * G_CON + (roof ? SIDL_ROOF : SIDL), live(room.r.name, !!room.r.area, roof));
        }
        for (const wl of lv.walls) {
          const l2 = (wl.b[0] - wl.a[0]) ** 2 + (wl.b[1] - wl.a[1]) ** 2 || 1;
          const t = ((p[0] - wl.a[0]) * (wl.b[0] - wl.a[0]) + (p[1] - wl.a[1]) * (wl.b[1] - wl.a[1])) / l2;
          if (t < 0 || t > 1) continue;
          if (Math.hypot(p[0] - wl.a[0] - (wl.b[0] - wl.a[0]) * t, p[1] - wl.a[1] - (wl.b[1] - wl.a[1]) * t) < 0.1) { q += 1.2 * wl.q; break; }
        }
        w.push(q);
      }
      // Momen balok sederhana dari beban tak rata, lalu dibagi untuk balok menerus (SNI 6.5.2: 1/10 tumpuan, 1/11 lapangan).
      const dl = L / N;
      const RA = w.reduce((a, q, i) => a + q * dl * (1 - (i + 0.5) / N), 0);
      const RB = w.reduce((a, q) => a + q * dl, 0) - RA;
      let M0 = 0;
      for (let i = 0; i < N; i++) { const x = (i + 0.5) * dl; M0 = Math.max(M0, RA * x - w.slice(0, i).reduce((a, q, j) => a + q * dl * (x - (j + 0.5) * dl), 0) - (w[i] * dl * dl) / 8); }
      const [neg, posM] = [(M0 * 8) / 10, (M0 * 8) / 11];
      const cov = coverAt(site, b.t.kind, b.t.w, b.t.h);
      const bars = barLayout(b.t.kind, b.t.spec, b.t.w, b.t.h, cov);
      const [top, bot] = [bars.filter((q) => q[1] > b.t.h * 0.15), bars.filter((q) => q[1] < -b.t.h * 0.15)];
      const fy = fyOf(b.t.spec.ulir);
      const [bw, h] = [b.t.w * 1000, b.t.h * 1000];
      const d = h - cov[1] * 1000 - b.t.begel_d - b.t.spec.d / 2;
      const cap = (n: number) => flexCap(n * area1(b.t.spec.d), fy, fc, bw, d);
      const hMin = (L / 16) * (0.4 + fy / 700);
      const row = Math.max(top.filter((q) => q[1] > Math.max(...top.map((x) => x[1])) - 0.01).length, bot.filter((q) => q[1] < Math.min(...bot.map((x) => x[1])) + 0.01).length);
      const gap = row > 1 ? (bw - 2 * cov[0] * 1000 - 2 * b.t.begel_d - row * b.t.spec.d) / (row - 1) : Infinity;
      const Vu = Math.max(RA, RB) * 1.15 - w[0] * (d / 1000);
      const asMin = Math.max((0.25 * Math.sqrt(fc)) / fy, 1.4 / fy) * bw * d;
      const as1 = Math.min(top.length, bot.length) * area1(b.t.spec.d);
      const name = `bentang ${f2(L)} m`;
      keep(b.t, { item: 'Tinggi balok', need: `min ${f1(hMin * 100)} cm (${name})`, have: `${f1(b.t.h * 100)} cm`, ratio: hMin / b.t.h, rule: 'Tabel 9.3.1.1' });
      keep(b.t, { item: 'Lentur tumpuan', need: `${f1(neg)} kNm (${name})`, have: `${f1(cap(top.length))} kNm`, ratio: neg / cap(top.length), rule: '6.5.2, 22.2' });
      keep(b.t, { item: 'Lentur lapangan', need: `${f1(posM)} kNm (${name})`, have: `${f1(cap(bot.length))} kNm`, ratio: posM / cap(bot.length), rule: '6.5.2, 22.2' });
      const vc = shearCap(fc, bw, d, 2 * area1(b.t.begel_d), 280, b.t.begel_s * 1000);
      keep(b.t, { item: 'Geser', need: `${f1(Math.max(0, Vu))} kN (${name})`, have: `${f1(vc)} kN`, ratio: Math.max(0, Vu) / vc, rule: '22.5' });
      keep(b.t, { item: 'Besi tarik minimum', need: `${f1(asMin)} mm²`, have: `${f1(as1)} mm²`, ratio: asMin / as1, rule: '9.6.1.2' });
      if (Number.isFinite(gap)) keep(b.t, { item: 'Sela bersih besi', need: `min ${f1(Math.max(25, b.t.spec.d))} mm`, have: `${f1(gap)} mm`, ratio: gap > 0 ? Math.max(25, b.t.spec.d) / gap : 9, rule: '25.2.1' });
      if (b.t.kind !== 'ANAK' && L > 1) { const ln = (L - st.col_size) * 1000; keep(b.t, { item: 'Bentang bersih', need: `min 4d = ${f1((4 * d) / 10)} cm`, have: `${f1(ln / 10)} cm`, ratio: (4 * d) / ln, rule: '18.6.2.1' }); }
    }
    for (const l of worst.values()) for (const c of l) {
      const i = checks.findIndex((x) => x.group === 'Balok' && x.code === c.code && x.item === c.item);
      if (i < 0) checks.push(c);
      else if (checks[i].ratio < c.ratio) checks[i] = c;
    }
  }

  // ---- pelat: bentang pendek terbesar antar balok
  let span = 0;
  let where = '';
  let qu = 0;
  let edge = 0;
  for (const lv of levels) for (const { r, poly } of lv.rooms) {
    const b = [Math.min(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[1]))];
    for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) {
      const p: Pt = [b[0] + ((b[1] - b[0]) * i) / 14, b[2] + ((b[3] - b[2]) * j) / 14];
      if (!pointInPoly(poly, p[0], p[1])) continue;
      if ((r.voids || []).some((v) => { const rc = pos.get(r.id)!; return v.pts.length > 2 && pointInPoly(v.pts.map((q): Pt => [rc.x + q.x, rc.y + q.y]), p[0], p[1]); })) continue;
      if (lv.beams.some((o) => distToSeg(p, o.a, o.b) < 0.2)) continue;
      // Dua kali jarak ke tumpuan terdekat: di tengah pelat sama dengan bentang pendeknya, juga untuk pelat berbentuk L.
      const free = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as Pt[]).map((v) => Math.min(Infinity, ...lv.beams.map((o) => segHit(p, v, o) ?? Infinity)));
      const s = 2 * Math.min(...free);
      if (!Number.isFinite(s)) { edge++; continue; }
      if (s > span) {
        span = s;
        const roof = roofRooms.has(r.id);
        where = r.name;
        qu = factor(st.slab_t * G_CON + (roof ? SIDL_ROOF : SIDL), live(r.name, !!r.area, roof));
      }
    }
  }
  if (span > 0) {
    const s = rebarSpec(site, 'DAK');
    const fy = fyOf(s.ulir);
    const cov = (s.cover ?? 0.02) * 1000;
    const d = st.slab_t * 1000 - cov - s.d / 2;
    const asm = (area1(s.d) * 1000) / (s.begel_s * 1000);
    const Mu = (qu * span * span) / 10;
    const cap = flexCap(asm, fy, fcDakOf(site), 1000, d);
    const hMin = (span / 24) * (0.4 + fy / 700);
    const need = (fy >= 420 ? 0.0018 : 0.002) * 1000 * st.slab_t * 1000;
    add('Pelat', 'P1', 'Tebal pelat', `min ${f1(hMin * 100)} cm (bentang pendek ${f2(span)} m, ${where})`, `${f1(st.slab_t * 100)} cm`, hMin / st.slab_t, 'Tabel 7.3.1.1');
    add('Pelat', 'P1', 'Lentur pelat', `${f1(Mu)} kNm/m`, `${f1(cap)} kNm/m`, Mu / cap, '6.5.2, 22.2');
    add('Pelat', 'P1', 'Besi susut & suhu', `${f1(need)} mm²/m`, `${f1(asm * s.n)} mm²/m`, need / (asm * s.n), '24.4.3.2');
  }
  if (edge > 3) open.push('Ada dak yang tepinya tidak bertemu balok di seberangnya. Periksa sebagai pelat kantilever bersama ahli struktur.');

  // ---- kolom & pondasi: tiap beban dibawa ke kolom induk terdekat, dijumlah dari atas
  let acc: { x: number; y: number; d: number; l: number }[] = [];
  let off = 0;
  let total = 0;
  const columns: StructReport['columns'] = [];
  let base: { c: ColumnPoint; d: number; l: number }[] = [];
  for (const lv of [...levels].reverse()) {
    const cols = columnsOf(site, lv.f, layoutSite(site)).filter((c) => c.kind === 'K1').map((c) => ({ c, d: 0, l: 0 }));
    if (!cols.length) { acc.push(...lv.pts); continue; }
    const put = (q: Load) => {
      let best = cols[0];
      let bd = Infinity;
      for (const c of cols) { const d = (c.c.x - q.x) ** 2 + (c.c.y - q.y) ** 2; if (d < bd) { bd = d; best = c; } }
      best.d += q.d;
      best.l += q.l;
      return Math.sqrt(bd);
    };
    for (const q of acc) if (put(q) > 0.35 && lv.f !== floors[floors.length - 1]) off++;
    lv.pts.forEach(put);
    for (const q of cols) {
      const { w, l } = columnDims(st, q.c);
      q.d += w * l * q.c.height * G_CON;
      const t = types.find((x) => x.kind === 'K1' && x.els.some((e) => e.floor === lv.f && Math.hypot(e.s.a[0] - q.c.x, e.s.a[1] - q.c.y) < 0.03));
      columns.push({ c: q.c, code: t?.code ?? 'K1', pu: factor(q.d, q.l), ps: q.d + q.l });
    }
    if (lv.f === low) { base = cols; total = cols.reduce((a, q) => a + q.d, 0); }
    acc = cols.map((q) => ({ x: q.c.x, y: q.c.y, d: q.d, l: q.l }));
  }
  if (off > 0) open.push(`${off} kolom lantai atas tidak berdiri tepat di atas kolom lantai bawahnya. Bebannya dianggap pindah ke kolom terdekat; balok pemikulnya harus dihitung ahli struktur.`);
  const Cs = sds / 8;
  const V = Cs * total;
  for (const t of types.filter((x) => x.kind === 'K1')) {
    const mine = columns.filter((q) => q.code === t.code);
    if (!mine.length) continue;
    const top = mine.reduce((a, q) => (q.pu > a.pu ? q : a));
    const fy = fyOf(t.spec.ulir);
    const [ag, asT] = [t.w * t.h * 1e6, t.spec.n * area1(t.spec.d)];
    const cap = axialCap(fc, ag, asT, fy);
    const rho = asT / ag;
    add('Kolom', t.code, 'Tekan', `${f1(top.pu)} kN`, `${f1(cap)} kN`, top.pu / cap, '22.4.2');
    add('Kolom', t.code, 'Besi minimum 1%', `${f1(ag * 0.01)} mm²`, `${f1(asT)} mm² (${f2(rho * 100)}%)`, 0.01 / rho, '18.7.4.1');
    add('Kolom', t.code, 'Besi maksimum 6%', `${f2(rho * 100)}%`, '6%', rho / 0.06, '18.7.4.1');
    add('Kolom', t.code, 'Sisi terkecil', 'min 30 cm (rangka pemikul momen khusus)', `${f1(t.w * 100)} cm`, 0.3 / t.w, '18.7.2.1');
    if (base.length && mine.some((q) => q.c.floor === low)) {
      const cov = coverAt(site, 'K1', t.w, t.h);
      const d = t.h * 1000 - cov[1] * 1000 - t.begel_d - t.spec.d / 2;
      const vu = (1.3 * V) / base.length;
      const vc = shearCap(fc, t.w * 1000, d, 2 * area1(t.begel_d), 280, t.begel_s * 1000);
      add('Kolom', t.code, 'Geser gempa rata-rata', `${f1(vu)} kN`, `${f1(vc)} kN`, vu / vc, 'SNI 1726, 22.5');
    }
  }
  if (base.length && st.foot_size > 0) {
    const F = st.foot_size;
    const A = F * F;
    const top = base.reduce((a, q) => (q.d + q.l > a.d + a.l ? q : a));
    const own = A * (st.foot_t * G_CON + Math.max(0, st.foot_depth - st.foot_t) * G_SOIL);
    const q = (top.d + top.l + own) / A;
    const need = Math.sqrt((top.d + top.l) / Math.max(10, soil - own / A));
    add('Pondasi', 'F1', 'Tekanan tanah', `${f1(q)} kN/m² (kolom terberat ${f1(top.d + top.l)} kN, perlu ± ${f1(need * 100)} cm)`, `${f1(soil)} kN/m²`, q / soil, '13.3.1');
    const s = rebarSpec(site, 'CAKAR');
    const cw = columnDims(st, top.c);
    const d = st.foot_t * 1000 - 75 - s.d;
    if (d > 20) {
      const quf = factor(top.d, top.l) / A;
      const c2 = Math.min(cw.w, cw.l) * 1000;
      const bo = 4 * (c2 + d);
      const vu = quf * Math.max(0, A - ((c2 + d) / 1000) ** 2);
      const vc = (0.75 * 0.33 * Math.sqrt(fc) * bo * d) / 1000;
      add('Pondasi', 'F1', 'Geser pons', `${f1(vu)} kN`, `${f1(vc)} kN`, vu / vc, '22.6');
      const arm = (F - c2 / 1000) / 2;
      const mu = (quf * arm * arm) / 2;
      const cap = flexCap((area1(s.d) * 1000) / (s.begel_s * 1000), fyOf(s.ulir), fc, 1000, d);
      add('Pondasi', 'F1', 'Lentur telapak', `${f1(mu)} kNm/m`, `${f1(cap)} kNm/m`, mu / cap, '13.2, 22.2');
    } else open.push('Telapak terlalu tipis untuk selimut beton 7,5 cm yang bersentuhan dengan tanah.');
    const line = floorWallH(site, low) * wallQ + st.sloof_w * st.sloof_h * G_CON + ((STONE.top + STONE.bot) / 2) * STONE.h * G_STONE;
    add('Pondasi', 'PB1', 'Tekanan tanah batu kali', `${f1(line / STONE.bot)} kN/m²`, `${f1(soil)} kN/m²`, line / STONE.bot / soil, '13.3.1');
  }

  // ---- dinding penahan tanah (beda peil)
  const lowRooms = [...site.rooms, ...(site.calc_area_rooms || [])].filter((r) => (r.floor ?? 1) === low && hasPeil(r));
  for (const r of lowRooms) for (const x of retainRows(r, st)) {
    const Ka = 1 / 3;
    const H = x.h;
    // Sloof tambahan terikat ke kolom, bukan dinding yang berdiri sendiri.
    if (!(H > 0.05 && x.w > 0) || x.kind === 'SLOOF') continue;
    const push = (Ka * G_SOIL * H * H) / 2 + Ka * 10 * H;
    const mo = (Ka * G_SOIL * H ** 3) / 6 + (Ka * 10 * H * H) / 2;
    const W = x.w * H * (x.kind === 'BATU_KALI' ? G_STONE : G_CON);
    const code = `DP ${r.name}, ${peilSideName(site, r, x.side)}`;
    add('Dinding penahan', code, `Guling ${RETAIN_LABEL[x.kind]}`, `${f2(1.5 * mo)} kNm/m`, `${f2((W * x.w) / 2)} kNm/m`, (1.5 * mo) / ((W * x.w) / 2), 'angka aman 1,5');
    add('Dinding penahan', code, 'Geser dasar', `${f2(1.5 * push)} kN/m`, `${f2(0.45 * W)} kN/m`, (1.5 * push) / (0.45 * W), 'angka aman 1,5');
  }

  const bad = checks.filter((c) => c.ratio > 1.0005);
  const k1 = types.find((t) => t.kind === 'K1');
  const assume: [string, string][] = [
    ['Mutu beton', `${st.con_grade || 'K-225'} (fc' ${f1(fc)} MPa)${st.con_grade_dak && st.con_grade_dak !== (st.con_grade || 'K-225') ? `, dak ${st.con_grade_dak} (fc' ${f1(fcDakOf(site))} MPa)` : ''}`],
    ['Besi polos / ulir', '280 / 420 MPa'],
    ['Berat beton', `${G_CON} kN/m³`],
    ['Beban mati lantai (spesi, keramik, plafon, pipa)', `${f1(SIDL)} kN/m²`],
    ['Dinding', `${WALL_MAT[mat].label} jadi ${f1(T * 100)} cm = ${f2(wallQ)} kN/m²`],
    ['Beban hidup kamar / ruang lain / balkon / atap', '1,44 / 1,92 / 2,88 / 0,96 kN/m²'],
    ['Daya dukung tanah izin', `${f1(soil)} kN/m²${as.soil ? '' : ' (perkiraan, belum diuji)'}`],
    ['Gempa SDS', `${f2(sds)} g${as.sds ? '' : ' (perkiraan)'}, R = 8, rho = 1,3`],
    ['Berat mati bangunan', `${f1(total)} kN`],
    ['Gaya geser dasar gempa', `${f1(V)} kN (${f1(Cs * 100)}% berat)`],
    ['Kombinasi beban', '1,4 D dan 1,2 D + 1,6 L'],
  ];
  if (!as.soil) open.push('Daya dukung tanah masih perkiraan. Lakukan uji tanah (sondir) sebelum ukuran pondasi ditetapkan.');
  if (!as.sds) open.push('SDS gempa masih perkiraan. Ambil nilai lokasi dari peta gempa SNI 1726:2019.');
  if (k1 && !k1.spec.ulir) open.push('Tulangan utama kolom masih besi polos. SNI 2847 pasal 20.2.1 meminta besi ulir untuk tulangan utama.');
  return {
    checks, bad, assume, open, columns,
    notes: [
      'Yang belum dihitung: puntir, kolom dengan momen, simpangan antar lantai, angin, lendutan jangka panjang, penurunan tanah, dan sambungan balok-kolom.',
      'Terpakai = beban dibagi kemampuan. Untuk batas minimum: nilai minimum dibagi yang ada. Lebih dari 100% berarti KURANG.',
      'Hitungan ini pemeriksaan awal dari denah. Ahli struktur harus memeriksa dan mengesahkannya sebelum dipakai membangun.',
      'Acuan: SNI 2847:2019 (beton), SNI 1727:2020 (beban), SNI 1726:2019 (gempa).',
    ],
  };
}
