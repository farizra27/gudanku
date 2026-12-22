/**
 * QA 18 Des: rangka dinding parapet.
 *
 * - Kolom lantai tepat di bawah Rooftop yang berdiri di garis parapet rooftop diperpanjang setinggi parapet itu
 *   (`parapetColExtra`), di denah/RAB (tinggi kolom) maupun 3D.
 * - Dinding Parapet (pasangan bata) di semua ruangan/area otomatis diberi kolom praktis di ujung, sudut
 *   & tiap bentang maks, serta ring balok di atasnya (`parapetFrames`) → 3D + RAB.
 *   Revisi 20 Des: SEMUA parapet bata (berapa pun tingginya, termasuk Rooftop) punya kolom; tinggi ring per ruas.
 *
 * Modul ini hanya bergantung ke rabPlan/rabFinishing/rabGeom supaya bisa dipakai rabStructure tanpa impor melingkar.
 */
import type { RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, floorsOf, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { finishEdges, finishSpan, parapetMatOf } from './rabFinishing';
import { extraWallSegs } from './rabExtraWall';
import type { Pt } from './rabGeom';

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

/** Tinggi minimal parapet yang diberi kolom praktis + ring balok (m). Revisi 20 Des: semua parapet (> 0). */
export const PARAPET_FRAME_MIN_H = 0.001;
/** Tinggi ring balok satu ruas parapet setinggi h (m). */
export const parapetRingH = (h: number) => Math.min(PARAPET_RING_H, h / 2);
/** Tinggi ring balok parapet (m). */
export const PARAPET_RING_H = 0.12;

export interface ParapetSpan {
  floor: number;
  roomId: string;
  label: string;
  A: Pt;
  B: Pt;
  len: number;
  h: number;
  w: number;
  beton: boolean;
  /** Update 22 Des: ruas parapet Dinding Tambahan. */
  extra?: boolean;
}

/** Semua ruas parapet terpasang di satu lantai. */
export function parapetSpans(site: RabSiteModel, floor: number, pos: Map<string, Rect> = layoutSite(site)): ParapetSpan[] {
  const out: ParapetSpan[] = [];
  for (const e of finishEdges(site, floor, pos, true)) {
    const f = e.fin;
    if (!f || f.kind !== 'PARAPET' || e.room.view_hidden) continue;
    const { P, Q, len } = finishSpan(e, f);
    if (len < 0.05) continue;
    out.push({ floor, roomId: e.room.id, label: e.label, A: P, B: Q, len, h: num(f.h_custom ?? f.h, 1), w: num(f.w, 0.15), beton: parapetMatOf(f) === 'BETON' });
  }
  for (const r of site.rooms) {
    const rc = r.extra_walls?.length && !r.view_hidden && floorKey(r) === floor ? pos.get(r.id) : undefined;
    if (!rc) continue;
    for (const g of extraWallSegs(r, roomPolyOf(r, rc))) {
      const len = Math.hypot(g.B[0] - g.A[0], g.B[1] - g.A[1]);
      if (g.par && len >= 0.05) out.push({ floor, roomId: r.id, label: `${r.name} · Dinding Tambahan`, A: g.A, B: g.B, len, h: g.h, w: num(g.w.w, drawWallT(site)), beton: g.w.mat === 'BETON', extra: true });
    }
  }
  return out;
}

const distSeg = (p: Pt, A: Pt, B: Pt) => {
  const dx = B[0] - A[0];
  const dy = B[1] - A[1];
  const L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / L2));
  return Math.hypot(p[0] - (A[0] + dx * t), p[1] - (A[1] + dy * t));
};

/**
 * Tambahan tinggi kolom lantai `floor` di titik (x, y) karena parapet Rooftop tepat di atasnya (m). 0 bila lantai di
 * atasnya bukan Rooftop atau titik tidak di garis parapet. `spans` boleh diberikan agar tidak dihitung ulang.
 */
export function parapetColExtra(site: RabSiteModel, floor: number, x: number, y: number, spans?: ParapetSpan[], tol = 0.2): number {
  const rf = site.rooftop?.floor;
  if (rf == null || floor + 1 !== rf) return 0;
  const sp = spans ?? parapetSpans(site, rf);
  let h = 0;
  for (const s of sp) if (distSeg([x, y], s.A, s.B) <= tol) h = Math.max(h, s.h);
  return h;
}

/** Update 22 Des malam: tinggi parapet di titik (x, y) — 0 bila titik tidak di garis parapet. */
export function parapetHeightNear(spans: ParapetSpan[], x: number, y: number, tol = 0.2): number {
  return spans.reduce((h, s) => (distSeg([x, y], s.A, s.B) <= tol ? Math.max(h, s.h) : h), 0);
}

export interface ParapetFrame {
  floor: number;
  label: string;
  /** Ruas ring balok (di puncak parapet). */
  ring: { A: Pt; B: Pt; len: number; h: number; rh: number }[];
  /** Kolom praktis parapet (tidak termasuk titik kolom struktur dari lantai bawah yang diteruskan). rh = tinggi ring di atasnya. */
  kp: { p: Pt; h: number; rh: number }[];
  ringW: number;
  ringH: number;
  kpW: number;
}

/**
 * Kolom praktis + ring balok Dinding Parapet (bata) setinggi ≥ 50 cm, per lantai. `skip(p)` = titik yang sudah
 * ditempati kolom struktur (mis. K1 lantai bawah Rooftop yang diteruskan), tidak dibuatkan KP lagi.
 */
export function parapetFrames(site: RabSiteModel, pos: Map<string, Rect> = layoutSite(site), skip?: (floor: number, p: Pt, extra?: boolean) => boolean): ParapetFrame[] {
  const st = site.structure || ({} as NonNullable<RabSiteModel['structure']>);
  const span = Math.max(1, num(st.max_span, 3));
  const kpW = num(st.prac_size, 0.13);
  const out: ParapetFrame[] = [];
  const floors = floorsOf(site).filter((f) => site.rooms.some((r) => floorKey(r) === f));
  for (const f of floors) {
    const sp = parapetSpans(site, f, pos).filter((s) => !s.beton && s.h >= PARAPET_FRAME_MIN_H - 1e-6);
    if (!sp.length) continue;
    const ringH = Math.max(...sp.map((s) => parapetRingH(s.h)));
    const kp: { p: Pt; h: number; rh: number }[] = [];
    const addKp = (p: Pt, h: number, extra?: boolean) => {
      const ex = kp.find((q) => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) < 0.05);
      if (ex) {
        if (h > ex.h) {
          ex.h = h;
          ex.rh = parapetRingH(h);
        }
      } else if (!skip?.(f, p, extra)) kp.push({ p, h, rh: parapetRingH(h) });
    };
    for (const s of sp) {
      const n = Math.max(1, Math.ceil(s.len / span - 1e-6));
      for (let i = 0; i <= n; i++) addKp([s.A[0] + ((s.B[0] - s.A[0]) * i) / n, s.A[1] + ((s.B[1] - s.A[1]) * i) / n], s.h, s.extra);
    }
    out.push({
      floor: f,
      label: [...new Set(sp.map((s) => s.label.split(' · ')[0]))].join(', '),
      ring: sp.map((s) => ({ A: s.A, B: s.B, len: s.len, h: s.h, rh: parapetRingH(s.h) })),
      kp,
      ringW: Math.max(...sp.map((s) => s.w), kpW),
      ringH,
      kpW,
    });
  }
  return out;
}

/** Kuantitas RAB rangka parapet: ring balok & kolom praktis (beton m3, bekisting m2). */
export function parapetFrameQty(site: RabSiteModel, skip?: (floor: number, p: Pt, extra?: boolean) => boolean): { ringM3: number; ringForm: number; ringLen: number; kpM3: number; kpForm: number; kpN: number; parts: string } {
  let ringM3 = 0;
  let ringForm = 0;
  let ringLen = 0;
  let kpM3 = 0;
  let kpForm = 0;
  let kpN = 0;
  const parts: string[] = [];
  const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
  for (const fr of parapetFrames(site, layoutSite(site), skip)) {
    const L = fr.ring.reduce((a, r) => a + r.len, 0);
    ringLen += L;
    for (const r of fr.ring) {
      ringM3 += r.len * fr.ringW * r.rh;
      ringForm += r.len * r.rh * 2;
    }
    for (const k of fr.kp) {
      const h = Math.max(0, k.h - k.rh);
      kpM3 += fr.kpW * fr.kpW * h;
      kpForm += fr.kpW * h * 2;
    }
    kpN += fr.kp.length;
    parts.push(`Lt ${fr.floor} (${fr.label}): ring ${f2(L)} m × ${f2(fr.ringW)} × ${f2(fr.ringH)} m (maks); ${fr.kp.length} KP × ${f2(fr.kpW)}²`);
  }
  return { ringM3, ringForm, ringLen, kpM3, kpForm, kpN, parts: parts.join(' · ') };
}
