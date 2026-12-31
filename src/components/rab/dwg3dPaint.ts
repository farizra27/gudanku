/**
 * Mode Dicat 3D: warna cat per muka (ruangan/sisi yang dihadap) sebagai warna titik.
 * Dipakai bersama oleh tampilan 3D dan ekspor SketchUp/Blender supaya warnanya sama persis.
 */
import * as THREE from 'three';
import type { RabSiteModel } from '@/types/rab';
import { baseOn } from '@/lib/rab/rabBaseFace';
import { GROUND, SLAB_IN, type Item3, type Model3 } from '@/lib/rab/rab3d';
import { pointInPoly } from '@/lib/rab/rabGeom';
import { gablePaintFaces, makeOutside, makePainter, normHex, PAINT_CEIL, type PaintPart, PAINT_OUT_DEFAULT, paintBreaks, splitAt } from '@/lib/rab/rabPaint';
import { tiltAt } from '@/lib/rab/rab3dGeom';

/** Jenis item yang tertutup cat di mode Dicat (dinding + semua struktur di dalam/atas dinding). */
const PAINTED = new Set<Item3['kind']>(['WALL', 'COLUMN', 'BEAM', 'KUDA']);

/** @param real mode Realistis (material PBR): warna struktur polos beton & tanpa bayangan warna per muka. */
export function makePaint3(site: RabSiteModel, model: Model3, real: boolean) {
  const painter = makePainter(site);
  const extHex = normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT;
  // Revisi 22 Des #2: balok induk/anak/ring — hanya muka ke luar/tetangga yang dicat; sisi dalam tertutup plafon.
  const outside = makeOutside(site);
  // Balok yang melewati batas cat luar sendiri dipotong di batasnya supaya warnanya lurus.
  const breaks = paintBreaks(site);
  const items = breaks.length
    ? model.items.flatMap((it) => {
        const so = it.solid;
        if (so.type !== 'box' || !(it.kind === 'BEAM' || it.kind === 'WALL')) return [it];
        const ts = splitAt(so.p0, so.p1, breaks);
        const at = (t: number): [number, number] => [so.p0[0] + (so.p1[0] - so.p0[0]) * t, so.p0[1] + (so.p1[1] - so.p0[1]) * t];
        return ts.length < 3 ? [it] : ts.slice(1).map((t, k): Item3 => ({ ...it, solid: { ...so, p0: at(ts[k]), p1: at(t) } }));
      })
    : model.items;
  const baseHex = baseOn(site, 'CAT') && site.paint_base ? (normHex(site.paint_base.color) ?? null) : undefined;
  const tmpC = new THREE.Color();
  const gableOn = gablePaintFaces(site) > 0;
  /** Batch 23: balok punya cat sendiri per sisi; balok gantung di dalam dinding ikut dinding. */
  const partOf = (it: Item3): PaintPart | undefined => (it.gable ? 'GABLE' : it.plotPart ? 'LAND' : it.kind === 'BEAM' && !it.hang ? 'BEAM' : undefined);
  const paintGeom = (g0: THREE.BufferGeometry, shade: boolean, it: Item3): THREE.BufferGeometry => {
    // Update 22 Des: balok, kolom & parapet — muka mendatar (bawah balok, puncak) juga ikut cat ruangan.
    const flatToo = it.kind === 'BEAM' || it.kind === 'COLUMN' || it.sub === 'PARAPET';
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (g !== g0) g0.dispose();
    const pa = g.getAttribute('position');
    // RGBA (itemSize 4): path tracer (Render Foto) hanya menyalin warna titik 4 komponen dengan benar.
    const col = new Float32Array(pa.count * 4);
    const A = new THREE.Vector3();
    const B = new THREE.Vector3();
    const C = new THREE.Vector3();
    const n = new THREE.Vector3();
    // Arah keluar muka: menjauhi titik tengah benda (semua benda bercat cembung).
    g.computeBoundingBox();
    const mid = g.boundingBox!.getCenter(new THREE.Vector3());
    // Balok di batas ruangan: as balok tepat di garis dinding, jadi muka atas/bawahnya memakai cat sisi dalam bangunan,
    // diuji per petak (2 segitiga) supaya warnanya tidak bergerigi.
    const so = it.solid;
    const beamAxis = it.kind === 'BEAM' && so.type === 'box' ? so : null;
    const bare = it.kind === 'BEAM' && !it.hang ? (real ? '#b9b6ae' : it.color || '#e2e8f0') : '';
    const part = partOf(it);
    const beamFlat = (i: number, z: number) => {
      const q = Math.floor(i / 6) * 6;
      let x = 0;
      let y = 0;
      for (let k = 0; k < 6; k++) {
        x += pa.getX(Math.min(pa.count - 1, q + k)) / 6;
        y += pa.getZ(Math.min(pa.count - 1, q + k)) / 6;
      }
      const { p0, p1 } = beamAxis!;
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      const u = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L];
      const s = (x - p0[0]) * u[0] + (y - p0[1]) * u[1];
      const [mx, my] = [p0[0] + u[0] * s, p0[1] + u[1] * s];
      const [oa, ob] = [outside(mx - u[1] * 0.12, my + u[0] * 0.12, z), outside(mx + u[1] * 0.12, my - u[0] * 0.12, z)];
      if (bare && (!oa || !ob)) return bare;
      const a = painter(mx - u[1] * 0.12, my + u[0] * 0.12, z, part);
      return a !== extHex ? a : painter(mx + u[1] * 0.12, my - u[0] * 0.12, z, part);
    };
    for (let i = 0; i + 2 < pa.count; i += 3) {
      A.fromBufferAttribute(pa, i);
      B.fromBufferAttribute(pa, i + 1);
      C.fromBufferAttribute(pa, i + 2);
      n.subVectors(C, B).cross(B.clone().sub(A)).normalize();
      let cx = (A.x + B.x + C.x) / 3;
      const cy = (A.y + B.y + C.y) / 3;
      let cz = (A.z + B.z + C.z) / 3;
      if (n.x * (cx - mid.x) + n.y * (cy - mid.y) + n.z * (cz - mid.z) < 0) n.negate();
      let hex = flatToo ? (beamAxis ? beamFlat(i, cy) : painter(cx, cz, cy, part)) : PAINT_CEIL;
      if (flatToo && !beamAxis && so.type === 'box' && Math.abs(n.y) >= 0.7) {
        // Puncak parapet: diuji per petak supaya batas warnanya tidak bergerigi.
        const q = Math.floor(i / 6) * 6;
        cx = cz = 0;
        for (let k = 0; k < 6; k++) {
          cx += pa.getX(q + k) / 6;
          cz += pa.getZ(q + k) / 6;
        }
        hex = painter(cx, cz, cy, part);
      }
      if (Math.abs(n.y) < 0.7) {
        // Muka tegak: titik uji 2 cm di depan muka → ruangan yang dihadap, atau luar bangunan.
        let zt = cy;
        if (part && site.paint_parts && (so.type === 'box' || so.type === 'obox') && pa.count === 36) {
          // Batch 23: satu muka balok satu warna (diuji di tengah petaknya), supaya batasnya tegak lurus.
          const q = Math.floor(i / 6) * 6;
          cx = cz = zt = 0;
          for (let k = 0; k < 6; k++) {
            cx += pa.getX(q + k) / 6;
            zt += pa.getY(q + k) / 6;
            cz += pa.getZ(q + k) / 6;
          }
        }
        hex = bare && !outside(cx + n.x * 0.02, cz + n.z * 0.02, zt) ? bare : painter(cx + n.x * 0.02, cz + n.z * 0.02, zt, part);
      }
      // Update 22 Des malam: sloof & pondasi tampak — muka luar dicat, muka lain dibiarkan.
      if (it.gsub) hex = Math.abs(n.y) < 0.7 && outside(cx + n.x * 0.08, cz + n.z * 0.08, (model.base.get(it.floor) ?? 0) + 0.3) ? (baseHex ?? painter(cx + n.x * 0.02, cz + n.z * 0.02, cy)) : '#b9b6ae';
      if (it.faces) hex = (Math.abs(n.y) < 0.7 ? (it.faces.inner && n.x * it.faces.inner.n[0] + n.z * it.faces.inner.n[1] > 0.9 ? it.faces.inner.c : it.faces.side) : cy > mid.y ? it.faces.top : it.faces.bottom) ?? '#f2ece2';
      tmpC.set(hex);
      if (shade) {
        const f = Math.abs(n.y) >= 0.7 ? 1 : 0.8 + 0.2 * Math.abs(n.x * 0.55 + n.z * 0.83);
        tmpC.multiplyScalar(f);
      }
      for (let k = 0; k < 3; k++) {
        col[(i + k) * 4] = tmpC.r;
        col[(i + k) * 4 + 1] = tmpC.g;
        col[(i + k) * 4 + 2] = tmpC.b;
        col[(i + k) * 4 + 3] = 1;
      }
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    return g;
  };
  /** Update 22 Des malam: muka tepi dak (sisi & bawah) yang menghadap luar bangunan, digambar di depan pelatnya, rata dengan muka plester. */
  // Batch 23: warnanya bisa beda dari baloknya, jadi digambar 4 mm di depan supaya tidak saling menembus.
  const edgeOut = SLAB_IN + (site.paint_parts ? 0.004 : 0);
  const slabEdgeGeom = (it: Item3): THREE.BufferGeometry | null => {
    if (it.solid.type !== 'prism') return null;
    const { poly, z0, z1, tilt } = it.solid;
    const up = (model.base.get(it.floor) ?? 0) + 0.1;
    const P: number[] = [];
    const Q: number[] = [];
    const face = (q: [number, number, number][], n: [number, number, number]) => {
      const m = [0, 1, 2].map((k) => q.reduce((s, v) => s + v[k], 0) / q.length);
      tmpC.set(painter(m[0] + n[0] * 0.02, m[1] + n[1] * 0.02, m[2], it.roomId ? { slab: it.roomId, under: n[2] !== 0 } : undefined));
      if (!real) tmpC.multiplyScalar(n[2] ? 1 : 0.8 + 0.2 * Math.abs(n[0] * 0.55 + n[1] * 0.83));
      for (let i = 1; i + 1 < q.length; i++)
        for (const v of [q[0], q[i], q[i + 1]]) {
          P.push(v[0] + n[0] * edgeOut, v[2] + n[2] * 0.002, v[1] + n[1] * edgeOut);
          Q.push(tmpC.r, tmpC.g, tmpC.b, 1);
        }
    };
    const dz = (x: number, y: number) => (tilt ? tiltAt(tilt, x, y) : 0);
    poly.forEach((A, i) => {
      const B = poly[(i + 1) % poly.length];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 0.01) return;
      let n: [number, number] = [(B[1] - A[1]) / L, -(B[0] - A[0]) / L];
      const ts = splitAt(A, B, breaks);
      for (let k = 0; k + 1 < ts.length; k++) {
        const at = (t: number): [number, number] => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
        const [a, b, m] = [at(ts[k]), at(ts[k + 1]), at((ts[k] + ts[k + 1]) / 2)];
        if (pointInPoly(poly, m[0] + n[0] * 0.02, m[1] + n[1] * 0.02)) n = [-n[0], -n[1]];
        if (!outside(m[0] + n[0] * 0.05, m[1] + n[1] * 0.05, up)) continue;
        // Lewat 6 mm ke balok & dinding di atas-bawahnya supaya tidak ada celah di sambungannya.
        const [lo, hi] = [z0 - 0.006, z1 + 0.006];
        face([[...a, lo + dz(...a)], [...b, lo + dz(...b)], [...b, hi + dz(...b)], [...a, hi + dz(...a)]], [n[0], n[1], 0]);
      }
    });
    // Muka bawah: hanya bila seluruh pelatnya di luar (balkon kantilever).
    const mid = [poly.reduce((s, q) => s + q[0], 0) / poly.length, poly.reduce((s, q) => s + q[1], 0) / poly.length];
    if (!it.solid.holes?.length && !tilt && [mid, ...poly].every((q) => outside(q[0] * 0.95 + mid[0] * 0.05, q[1] * 0.95 + mid[1] * 0.05, z0 - 0.15))) {
      const tri = THREE.ShapeUtils.triangulateShape(poly.map((q) => new THREE.Vector2(q[0], q[1])), []);
      for (const t of tri) face(t.map((k) => [poly[k][0], poly[k][1], z0] as [number, number, number]), [0, 0, -1]);
    }
    if (!P.length) return null;
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(Q, 4));
    out.computeVertexNormals();
    return out;
  };
  /** Item ini tertutup cat (selain itu memakai material aslinya). */
  const painted = (it: Item3) => !it.tile && (PAINTED.has(it.kind) || !!it.faces || it.sub === 'PARAPET' || (baseHex !== undefined && it.gsub === 'SLOOF' && baseOn(site, it.kind === 'SLOOF' ? 'SLOOF' : 'PONDASI'))) && it.floor !== GROUND && !(it.gable && !gableOn);
  /** Warna cat muka tegak benda di titik (x, y, z) denah yang menghadap (nx, ny). */
  const sideColor = (it: Item3, x: number, y: number, z: number, nx: number, ny: number, shade: boolean): [number, number, number] => {
    const inner = it.kind === 'BEAM' && !it.hang && !outside(x + nx * 0.02, y + ny * 0.02, z);
    tmpC.set(inner ? (real ? '#b9b6ae' : it.color || '#e2e8f0') : painter(x + nx * 0.02, y + ny * 0.02, z, partOf(it)));
    if (shade) tmpC.multiplyScalar(0.8 + 0.2 * Math.abs(nx * 0.55 + ny * 0.83));
    return [tmpC.r, tmpC.g, tmpC.b];
  };
  return { items, painted, paintGeom, slabEdgeGeom, sideColor };
}
