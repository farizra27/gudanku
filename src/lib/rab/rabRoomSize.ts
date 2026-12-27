/**
 * 27 Des: salin ukuran (bentuk) satu ruangan/area lalu tempel ke ruangan lain, berapa pun jumlah sisinya.
 * Yang ikut hanya bentuk & ukuran. Nama, bukaan, cat, listrik, dst. milik ruangan tujuan tetap, dipindahkan ke sisi yang sepadan.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { bboxOf, fromWorldPoly, localPoly, normRot, polyArea, type Pt } from './rabGeom';
import { floorKey, layoutSite, roomPolyOf } from './rabPlan';
import { carryDak, carryExtraWalls } from './rabExtraWallEdit';
import { openingTypes, roomOpenings } from './rabRooms';
import { deleteRoomDot, insertRoomDot } from './rabRoomShape';
import { autoMergeSides } from './rabWallCycle';

export interface SizeClip {
  id: string;
  name: string;
  /** Titik sudut A, B, C, ... seperti terlihat di denah (m), relatif ke pojok kiri atasnya. */
  pts: Pt[];
}

const KEY = 'rabku.dwg.size';
const EV = 'rabku:size-clip';
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function readSize(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export function parseSize(raw: string | null): SizeClip | null {
  try {
    const c = raw ? (JSON.parse(raw) as SizeClip) : null;
    return c && Array.isArray(c.pts) && c.pts.length >= 3 && c.pts.every((p) => p.length === 2 && p.every(Number.isFinite)) ? c : null;
  } catch {
    return null;
  }
}
export function onSizeChange(cb: () => void): () => void {
  window.addEventListener(EV, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EV, cb);
    window.removeEventListener('storage', cb);
  };
}

export function sizeOf(site: RabSiteModel, roomId: string): SizeClip | null {
  const r = site.rooms.find((x) => x.id === roomId);
  const rc = r && layoutSite(site).get(r.id);
  if (!r || !rc) return null;
  const P = roomPolyOf(r, rc);
  const b = bboxOf(P);
  return { id: r.id, name: r.name, pts: P.map(([x, y]) => [r3(x - b.x0), r3(y - b.y0)] as Pt) };
}

export function copySize(site: RabSiteModel, roomId: string): SizeClip | null {
  const c = sizeOf(site, roomId);
  if (!c) return null;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* abaikan */
  }
  window.dispatchEvent(new Event(EV));
  return c;
}

/** "3 × 4 m" atau "8 sisi, 63,54 m²". */
export function sizeText(c: SizeClip): string {
  const f = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  const b = bboxOf(c.pts);
  const area = polyArea(c.pts);
  const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
  return c.pts.length === 4 && Math.abs(area - w * h) < 0.005 ? `${f(w)} × ${f(h)} m` : `${c.pts.length} sisi, ${f(area)} m²`;
}

/**
 * Pasangan titik (berurutan, A selalu dengan A) antara dua poligon dalam kotak satuan, jumlah jarak terkecil.
 * `few` dipasangkan semuanya; hasil = nomor titik `many` untuk tiap titik `few`.
 */
function pairDots(few: Pt[], many: Pt[]): number[] {
  const unit = (P: Pt[]): Pt[] => {
    const b = bboxOf(P);
    return P.map(([x, y]) => [(x - b.x0) / (b.x1 - b.x0 || 1), (y - b.y0) / (b.y1 - b.y0 || 1)]);
  };
  const [A, B] = [unit(few), unit(many)];
  const [n, m] = [A.length, B.length];
  const cost = (i: number, j: number) => Math.hypot(A[i][0] - B[j][0], A[i][1] - B[j][1]);
  const best: number[][] = Array.from({ length: n }, () => Array(m).fill(Infinity));
  const from: number[][] = Array.from({ length: n }, () => Array(m).fill(-1));
  best[0][0] = cost(0, 0);
  for (let i = 1; i < n; i++)
    for (let j = i; j <= m - (n - i); j++)
      for (let k = i - 1; k < j; k++) {
        const c = best[i - 1][k] + cost(i, j);
        if (c < best[i][j]) [best[i][j], from[i][j]] = [c, k];
      }
  let j = best[n - 1].reduce((a, v, i, l) => (v < l[a] ? i : a), n - 1);
  const out = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    out[i] = j;
    j = from[i][j];
  }
  return out;
}

/** Ruangan `roomId` memakai bentuk & ukuran salinan. Pojok kiri atasnya di denah tetap. */
export function pasteSize(site: RabSiteModel, roomId: string, clip: SizeClip): RabSiteModel {
  const r0 = site.rooms.find((x) => x.id === roomId);
  const pos = layoutSite(site);
  const rc = pos.get(roomId);
  if (!r0 || !rc) return site;
  const types = openingTypes(site);
  const old = roomPolyOf(r0, rc);
  const S = clip.pts;
  const M = S.length;
  let r: RabRoom = { ...r0, openings: r0.openings ?? roomOpenings(r0, site).map((o) => ({ type_id: o.type.id, count: o.count })) };
  // Samakan dulu jumlah titiknya; data tiap sisi (bukaan, cat, listrik) dipindahkan oleh fungsi tambah/hapus dots.
  if (old.length > M) {
    const keep = new Set(pairDots(S, old));
    for (let j = old.length - 1; j >= 0; j--) if (!keep.has(j)) r = deleteRoomDot(r, j, r.openings!, types);
  } else if (old.length < M) {
    const at = pairDots(old, S);
    for (let i = old.length - 1; i >= 0; i--) {
      const end = i + 1 < at.length ? at[i + 1] : M;
      const path = Array.from({ length: end - at[i] + 1 }, (_, k) => S[(at[i] + k) % M]);
      const acc = [0];
      for (let k = 1; k < path.length; k++) acc.push(acc[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
      const L = acc[acc.length - 1] || 1;
      for (let k = path.length - 2; k >= 1; k--) r = insertRoomDot(r, i, Math.max(0.02, Math.min(0.98, acc[k] / (acc[k + 1] || L))), r.openings!, types, true);
    }
  }
  const b = bboxOf(old);
  const f = fromWorldPoly(S.map(([x, y]) => [b.x0 + x, b.y0 + y] as Pt), normRot(r0.rot));
  const box = M === 4 && localPoly({ width: f.width, length: f.length }).every((p, k) => Math.hypot(p[0] - f.poly[k][0], p[1] - f.poly[k][1]) < 2e-3);
  const next: RabRoom = { ...r, id: r0.id, name: r0.name, poly: box ? undefined : f.poly, x: f.x, y: f.y, width: f.width, length: f.length };
  // Posisi otomatis dibekukan supaya ruangan lain tidak ikut berpindah.
  const base: RabSiteModel = { ...site, rooms: site.rooms.map((q) => (floorKey(q) === floorKey(r0) && pos.has(q.id) ? { ...q, x: pos.get(q.id)!.x, y: pos.get(q.id)!.y } : q)) };
  const out: RabSiteModel = { ...base, rooms: base.rooms.map((q) => (q.id === roomId ? next : q)) };
  return autoMergeSides(carryDak(base, carryExtraWalls(base, out)), [roomId]);
}
