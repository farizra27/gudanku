/**
 * Bukaan tanpa pintu (permintaan Fariz 22 Des): sisi/ruas dinding yang dibuka bisa diberi tinggi bukaan
 * (RabRoom.open_head, m dari lantai). Kosong = terbuka penuh, tanpa pasangan & tanpa balok.
 * Terisi = balok gantung (hebel: 10×10 cm) tepat di atas bukaan, lalu pasangan dinding dari atas balok sampai puncak dinding.
 */
import type { RabRoom, RabRoomPaint, RabSiteModel } from '@/types/rab';
import { lineKey, relToWorld, type LineO } from './rabGeom';
import { floorKey, layoutSite, roomEdges } from './rabPlan';
import { roomOpenIntervals } from './rabRooms';
import { hangW } from './rabWallMat';

/** Tinggi balok gantung bukaan tanpa pintu (m); lebarnya = lebar balok gantung proyek (hangW, hebel 10 cm). */
export const OPEN_BEAM = 0.1;

export interface HeadRun {
  floor: number;
  o: LineO;
  c: number;
  ang: number;
  a: number;
  b: number;
  /** Tinggi bukaan & puncak dinding dari lantai (m). */
  head: number;
  H: number;
  /** Ruangan yang memakai dinding di atas bukaan ini. */
  rooms: string[];
  /** Ruangan yang sisinya sendiri terbuka di ruas ini (muka dindingnya belum dihitung lewat sisi). */
  openRooms: string[];
}

const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const wallH = (r: RabRoom, side: number) => (r.side_h?.[side] != null ? num(r.side_h[side]) : num(r.height));

/** Tinggi bukaan yang berlaku di sisi ini; null = terbuka penuh (atau sisi railing/parapet). */
export function openHeadOf(r: RabRoom, side: number): number | null {
  const v = num(r.open_head?.[side]);
  return v > 0 && v < wallH(r, side) - 0.005 && !r.open_edges?.[side] ? v : null;
}

const cache = new WeakMap<RabSiteModel, HeadRun[]>();

export function headRuns(site: RabSiteModel): HeadRun[] {
  const hit = cache.get(site);
  if (hit) return hit;
  const pos = layoutSite(site);
  type E = { r: RabRoom; side: number; rev: boolean; a: number; b: number; H: number; open: { a: number; b: number; head: number }[] };
  const lines = new Map<string, { floor: number; o: LineO; c: number; ang: number; es: E[] }>();
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc || r.area) continue;
    for (const e of roomEdges(r, rc)) {
      const k = `${floorKey(r)}|${r.unit_type_id || ''}|${lineKey(e.o, e.c, e.ang)}`;
      const L = lines.get(k) || { floor: floorKey(r), o: e.o, c: e.c, ang: e.ang, es: [] };
      const head = openHeadOf(r, e.side);
      const open = head == null ? [] : roomOpenIntervals(r, e.side, e.b - e.a).map((iv) => relToWorld(e, iv)).map(([a, b]) => ({ a, b, head }));
      L.es.push({ r, side: e.side, rev: e.rev, a: e.a, b: e.b, H: wallH(r, e.side), open });
      lines.set(k, L);
    }
  }
  const out: HeadRun[] = [];
  for (const L of lines.values()) {
    const open = L.es.flatMap((e) => e.open);
    if (!open.length) continue;
    const cuts = [...new Set([...open.flatMap((q) => [q.a, q.b]), ...L.es.flatMap((e) => [e.a, e.b])])].sort((p, q) => p - q);
    let last: HeadRun | null = null;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [a, b] = [cuts[i], cuts[i + 1]];
      if (b - a < 0.005) continue;
      const mid = (a + b) / 2;
      const hit2 = open.filter((q) => q.a < mid && mid < q.b);
      if (!hit2.length) {
        last = null;
        continue;
      }
      const es = L.es.filter((e) => e.a < mid && mid < e.b);
      const head = Math.min(...hit2.map((q) => q.head));
      const H = Math.max(...es.map((e) => e.H));
      const rooms = [...new Set(es.map((e) => e.r.id))];
      const openRooms = [...new Set(es.filter((e) => roomOpenIntervals(e.r, e.side, e.b - e.a).map((iv) => relToWorld(e, iv)).some(([p, q]) => p < mid && mid < q)).map((e) => e.r.id))];
      if (last && last.head === head && last.H === H && last.rooms.join() === rooms.join() && last.openRooms.join() === openRooms.join()) last.b = b;
      else {
        last = { floor: L.floor, o: L.o, c: L.c, ang: L.ang, a, b, head, H, rooms, openRooms };
        out.push(last);
      }
    }
  }
  cache.set(site, out);
  return out;
}

/** Pasangan (m²) & muka dinding (m²) di atas bukaan yang ditanggung ruangan ini. */
export function headQty(site: RabSiteModel, roomId: string): { bata: number; face: number } {
  let bata = 0;
  let face = 0;
  for (const h of headRuns(site)) {
    if (!h.rooms.includes(roomId)) continue;
    const len = h.b - h.a;
    bata += (len * Math.max(0, h.H - h.head - OPEN_BEAM)) / h.rooms.length;
    if (h.openRooms.includes(roomId)) face += len * (h.H - h.head) * (h.rooms.length === 1 ? 2 : 1);
  }
  return { bata, face };
}

/** Balok gantung bukaan tanpa pintu; dudukan = pengaturan balok gantung (bawaan 15 cm tiap sisi). */
export function headBeamTotals(site: RabSiteModel): { n: number; len: number; m3: number; form: number; why: string } {
  const s = site.structure?.hang_seat;
  const seat = s != null && Number(s) >= 0 ? Number(s) : 0.15;
  const list = headRuns(site);
  const open = list.reduce((a, h) => a + h.b - h.a, 0);
  const len = open + list.length * 2 * seat;
  const w = hangW(site);
  return {
    n: list.length,
    len,
    m3: len * w * OPEN_BEAM,
    form: len * OPEN_BEAM * 2 + open * w,
    why: `${list.length} bukaan tanpa pintu · panjang = bukaan + 2 × ${seat.toLocaleString('id-ID')} m · ${Math.round(w * 1000) / 10} × 10 cm`,
  };
}

/** Batch 23: cat per sisi ikut pindah saat nomor sisi berubah. */
function mapPaint(p: RabRoomPaint, to: (side: number) => number[]): RabRoomPaint {
  const out = { ...p };
  for (const k of ['sides', 'ext', 'beam_in', 'beam', 'slab'] as const) {
    const rec = p[k];
    if (rec) out[k] = Object.fromEntries(Object.entries(rec).flatMap(([s, v]) => to(Number(s)).map((n) => [String(n), v] as const)));
  }
  if (p.in_free) out.in_free = [...new Set(p.in_free.flatMap(to))].sort((a, b) => a - b);
  return out;
}

/** Pindahkan data per sisi (tinggi bukaan, sisi tanpa Balok Lantai, cat) saat nomor sisi berubah. */
export function mapHeads(r: RabRoom, to: (side: number) => number[]): Pick<RabRoom, 'open_head' | 'slab_beam_off' | 'paint'> {
  const beams = {
    ...(r.slab_beam_off?.length ? { slab_beam_off: [...new Set(r.slab_beam_off.flatMap(to))].sort((a, b) => a - b) } : {}),
    ...(r.paint ? { paint: mapPaint(r.paint, to) } : {}),
  };
  if (!r.open_head) return beams;
  const out: Record<number, number> = {};
  for (const [k, v] of Object.entries(r.open_head)) for (const s of to(Number(k))) out[s] = v;
  return { open_head: out, ...beams };
}
