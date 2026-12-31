/**
 * QA 18 Des: balok tepi void — dak yang terpotong void ditutup penuh di sekeliling lubang (sebelumnya tepi lubang
 * bolong: tidak ada balok bila tepi void tidak berada di atas dinding lantai bawah). Balok berada di bawah dak yang
 * dilubangi, di puncak dinding lantai di bawahnya, setinggi & selebar balok standar (Struktur). Bagian tepi void yang
 * sudah berada di atas garis dinding lantai bawah (sudah ada balok induk) dilewati. Void KUDA (rooftop): balok tepat
 * di bawah dinding kuda-kuda (as di tepi void) sehingga dinding kuda-kuda tertutup penuh sampai plafon lantai bawah.
 */
import type { RabSiteModel } from '@/types/rab';
import { floorKey, floorsOf, layoutSite, roomPolyOf, frameLines, type Rect } from './rabPlan';
import { linePoint, pointInPoly, type Pt } from './rabGeom';
import { hasInnerSlab } from './rabRoomExtras';
import { offVoidSpans, parseBeamKey, structureOf } from './rabStructure';
import { subtractIntervals } from './rabRooms';

export interface VoidBeam {
  /** Lantai tempat balok digambar (puncak dinding lantai ini = di bawah dak yang dilubangi). */
  floor: number;
  p0: Pt;
  p1: Pt;
  w: number;
  h: number;
}

const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

function distSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/** Garis as balok tepi void tanpa perpanjangan ½ lebar di ujungnya (sama dengan cara balok lain dicatat). */
export function voidBeamAxis(b: VoidBeam): [Pt, Pt] {
  const L = Math.hypot(b.p1[0] - b.p0[0], b.p1[1] - b.p0[1]) || 1;
  const e = Math.min(b.w / 2, L / 2 - 0.02);
  const ux = ((b.p1[0] - b.p0[0]) / L) * e;
  const uy = ((b.p1[1] - b.p0[1]) / L) * e;
  return [[b.p0[0] + ux, b.p0[1] + uy], [b.p1[0] - ux, b.p1[1] - uy]];
}

/** withRemoved = sertakan yang sudah dihapus / diganti user (kuncinya ada di beams_removed). */
export function voidEdgeBeams(site: RabSiteModel, pos: Map<string, Rect> = layoutSite(site), withRemoved = false): VoidBeam[] {
  const st = structureOf(site);
  const w = num(st.beam_w, 0.15);
  const h = num(st.beam_h, 0.3);
  const floors = floorsOf(site);
  const wallCache = new Map<number, [Pt, Pt][]>();
  const wallsOf = (f: number) => {
    let v = wallCache.get(f);
    if (!v) {
      // Bagian yang baloknya hilang karena Balok Lantai ruangan OFF tidak dianggap berbalok: tepi dak di sana tetap ditutup.
      v = frameLines(site, f, pos).flatMap((wl) =>
        subtractIntervals([[wl.a, wl.b]], offVoidSpans(site, f, wl, pos)).map(([a, b]) => [linePoint(wl.o, wl.c, a, wl.ang), linePoint(wl.o, wl.c, b, wl.ang)] as [Pt, Pt])
      );
      wallCache.set(f, v);
    }
    return v;
  };
  const out: VoidBeam[] = [];
  for (const r of site.rooms) {
    // Batch 18: atap tanpa dak tidak punya tepi dak yang perlu ditutup balok.
    if (r.view_hidden || (r.slab === false && r.voids?.some((v) => v.kind === 'KUDA'))) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    const f = floorKey(r);
    const target = site.dak_lantai ? f : floors.find((x) => x > f);
    if (target == null) continue;
    const at = [...floors].reverse().find((x) => x < target);
    if (at == null) continue;
    // garis dinding lantai bawah + balok manual (induk/anak) di bawah dak ini → sudah ada balok, tidak digandakan
    const frames = wallsOf(at);
    // Balok manual hasil edit balok tepi void tidak dihitung: aslinya sudah dicoret lewat beams_removed.
    const fromVoid = (key?: string) => {
      const g = key ? parseBeamKey(key) : null;
      return !!g && !g.area && !frames.some(([a, b]) => distSeg([g.x1, g.y1], a, b) < 0.03 && distSeg([g.x2, g.y2], a, b) < 0.03);
    };
    const walls = [
      ...frames,
      ...(site.beams_added || []).filter((b) => !b.unit_k && (b.at ? (b.at === 'TOP' ? b.floor === at : b.floor === target) : b.kind !== 'RING' && b.floor === target) && !fromVoid(b.auto_key)).map((b) => [[b.x1, b.y1], [b.x2, b.y2]] as [Pt, Pt]),
    ];
    // Tepi void: tiap tepi poligon void manual, ditambah tepi dak dalam (void otomatis dari bentuk dak) yang tidak
    // berimpit dengan sisi ruangan. inward = arah ke tengah lubang (balok digeser ke arah dak).
    const edges: { A: Pt; B: Pt; c: Pt; kuda: boolean }[] = [];
    for (const v of r.voids || []) {
      if (v.pts.length < 3) continue;
      const pts = v.pts.map((q) => [rc.x + q.x, rc.y + q.y] as Pt);
      const c: Pt = [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];
      for (let i = 0; i < pts.length; i++) edges.push({ A: pts[i], B: pts[(i + 1) % pts.length], c, kuda: v.kind === 'KUDA' });
    }
    if (site.dak_lantai && hasInnerSlab(r)) {
      const room = roomPolyOf(r, rc);
      const inner = r.inner_slab_polygon!.map((q) => [rc.x + q.x, rc.y + q.y] as Pt);
      for (let i = 0; i < inner.length; i++) {
        const A = inner[i];
        const B = inner[(i + 1) % inner.length];
        const m: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        let onRoom = false;
        for (let j = 0; j < room.length && !onRoom; j++) if (distSeg(m, room[j], room[(j + 1) % room.length]) < 0.02) onRoom = true;
        if (onRoom) continue;
        // titik di luar dak (sisi lubang): coba kedua sisi tepi
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
        const n: Pt = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
        const p1: Pt = [m[0] + n[0] * 0.05, m[1] + n[1] * 0.05];
        const out1 = !pointInPoly(inner, p1[0], p1[1]);
        const c: Pt = out1 ? [m[0] + n[0], m[1] + n[1]] : [m[0] - n[0], m[1] - n[1]];
        edges.push({ A, B, c, kuda: false });
      }
    }
    {
      for (const { A, B, c: hc, kuda } of edges) {
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (L < 0.05) continue;
        const ux = (B[0] - A[0]) / L;
        const uy = (B[1] - A[1]) / L;
        // Balok di luar lubang: as balok digeser ½ lebar ke arah dak (bukan ke dalam void).
        const [cx, cy] = hc;
        let nx = -uy;
        let ny = ux;
        const mx = (A[0] + B[0]) / 2;
        const my = (A[1] + B[1]) / 2;
        if ((cx - mx) * nx + (cy - my) * ny > 0) {
          nx = -nx;
          ny = -ny;
        }
        const off = kuda ? 0 : w / 2;
        const ext = w / 2;
        const n = Math.max(1, Math.ceil(L / 0.05));
        const ptAt = (s: number): Pt => [A[0] + ux * s + nx * off, A[1] + uy * s + ny * off];
        let s0: number | null = null;
        for (let k = 0; k <= n; k++) {
          const s = (L * k) / n;
          const onEdge: Pt = [A[0] + ux * s, A[1] + uy * s];
          const onWall = walls.some(([a, b]) => distSeg(onEdge, a, b) < w / 2 + 0.06);
          if (!onWall && s0 == null) s0 = s;
          if ((onWall || k === n) && s0 != null) {
            const s1 = onWall ? Math.max(s0, s - L / n) : s;
            // perpanjang ½ lebar di kedua ujung supaya sudut tertutup
            if (s1 - s0 > 0.1) out.push({ floor: at, p0: ptAt(s0 - ext), p1: ptAt(s1 + ext), w, h });
            s0 = null;
          }
        }
      }
    }
  }
  if (withRemoved || !site.beams_removed?.length) return out;
  const gone = site.beams_removed.map(parseBeamKey).filter((g) => g && !g.area);
  return out.filter((b) => {
    const [p, q] = voidBeamAxis(b);
    return !gone.some((g) => g!.floor === b.floor && [p, q].every((v) => distSeg(v, [g!.x1, g!.y1], [g!.x2, g!.y2]) < 0.03));
  });
}

export function voidBeamQty(site: RabSiteModel): { n: number; len: number; m3: number; form: number } {
  const list = voidEdgeBeams(site);
  let len = 0;
  let m3 = 0;
  let form = 0;
  for (const b of list) {
    const L = Math.hypot(b.p1[0] - b.p0[0], b.p1[1] - b.p0[1]);
    len += L;
    m3 += L * b.w * b.h;
    form += L * (2 * b.h + b.w);
  }
  return { n: list.length, len, m3, form };
}
