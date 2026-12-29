/** Geometri three.js dari item model 3D (dipakai Editor DWG 3D & pratinjau kecil Kelistrikan). */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Item3 } from '@/lib/rab/rab3d';
import { roofTileGeom } from './dwg3dTiles';

/** Benda yang garis tepinya sudah ditentukan (panel bertali air). */
export function meshLines(it: Item3): THREE.BufferGeometry | null {
  if (it.solid.type !== 'mesh' || !it.solid.lines) return null;
  const v = it.solid.lines.flatMap(([a, b]) => [a[0], a[2], a[1], b[0], b[2], b[1]]);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
}

/** Geometri three.js dari satu item model. */
export function geomOf(it: Item3, seg = 0, round = false): THREE.BufferGeometry {
  const s = it.solid;
  if (round && it.rt) {
    const tiles = roofTileGeom(it);
    if (tiles) return tiles;
  }
  if (s.type === 'box') {
    const dx = s.p1[0] - s.p0[0];
    const dy = s.p1[1] - s.p0[1];
    const len = Math.max(0.005, Math.hypot(dx, dy));
    const h = Math.max(0.005, s.z1 - s.z0);
    // Revisi 20 Des: mode Dicat — muka dibagi tiap ±seg m supaya warna bisa berganti di batas ruangan sepanjang dinding.
    const g = seg > 0 ? new THREE.BoxGeometry(len, h, Math.max(0.01, s.t), Math.max(1, Math.ceil(len / seg))) : new THREE.BoxGeometry(len, h, Math.max(0.01, s.t));
    g.rotateY(-Math.atan2(dy, dx));
    g.translate((s.p0[0] + s.p1[0]) / 2, (s.z0 + s.z1) / 2, (s.p0[1] + s.p1[1]) / 2);
    return g;
  }
  if (s.type === 'prism') {
    const shape = new THREE.Shape(s.poly.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of s.holes || []) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.005, s.z1 - s.z0), bevelEnabled: false });
    // Bidang denah (x, y) diekstrusi ke +z → putar +90° pada sumbu X: (x, y, d) → (x, -d, y), lalu angkat ke z1.
    g.rotateX(Math.PI / 2);
    g.translate(0, s.z1, 0);
    // Revisi 3D 17 Des: pelat miring (kelandaian lantai) — geser tegak tiap titik menurut bidang a + gx·x + gy·y.
    if (s.tilt) {
      const [ta, gx, gy] = s.tilt;
      const pa = g.getAttribute('position');
      for (let i = 0; i < pa.count; i++) pa.setY(i, pa.getY(i) + ta + gx * pa.getX(i) + gy * pa.getZ(i));
      pa.needsUpdate = true;
      g.computeVertexNormals();
    }
    return g;
  }
  if (s.type === 'obox') {
    const rd = round && s.round ? Math.min(s.round, s.w / 2.05, s.l / 2.05, (s.z1 - s.z0) / 2.05) : 0;
    const g = rd > 0.004 ? new RoundedBoxGeometry(s.w, s.z1 - s.z0, s.l, 3, rd) : new THREE.BoxGeometry(Math.max(0.005, s.w), Math.max(0.005, s.z1 - s.z0), Math.max(0.005, s.l));
    g.rotateY((-s.rot * Math.PI) / 180);
    g.translate(s.x, (s.z0 + s.z1) / 2, s.y);
    return g;
  }
  if (s.type === 'cyl') {
    const g = new THREE.CylinderGeometry(s.r, s.r, Math.max(0.005, s.z1 - s.z0), 20);
    g.translate(s.x, (s.z0 + s.z1) / 2, s.y);
    return g;
  }
  if (s.type === 'cone') {
    const g = new THREE.CylinderGeometry(s.r1, s.r0, Math.max(0.005, s.z1 - s.z0), 24);
    g.translate(s.x, (s.z0 + s.z1) / 2, s.y);
    return g;
  }
  if (s.type === 'tube') {
    const A = new THREE.Vector3(s.a[0], s.a[2], s.a[1]);
    const B = new THREE.Vector3(s.b[0], s.b[2], s.b[1]);
    const d = B.clone().sub(A);
    const len = Math.max(0.005, d.length());
    const g = new THREE.CylinderGeometry(s.r, s.r, len, it.kind === 'SAN' || it.kind === 'FURN' || it.kind === 'LEAF' || it.net ? (s.r > 0.05 ? 24 : 14) : s.r > 0.02 && it.kind === 'LAMP' ? 20 : 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    return g;
  }
  if (s.type === 'hexa') {
    // 8 titik: 0–3 bawah, 4–7 atas (urut sama) → 6 muka.
    const P = [...s.bot, ...s.top].map((q) => [q[0], q[2], q[1]]);
    const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const v: number[] = [];
    // Update 22 Des: arah muka selalu ke luar (urutan titik denah bisa terbalik) — bayangan mode Realistis tidak berbintik.
    const e = (i: number, j: number) => [P[j][0] - P[i][0], P[j][1] - P[i][1], P[j][2] - P[i][2]];
    const [e1, e2, up] = [e(0, 1), e(0, 3), [0, 1, 2].map((k) => P[4][k] + P[5][k] + P[6][k] + P[7][k] - P[0][k] - P[1][k] - P[2][k] - P[3][k])];
    const vol = up[0] * (e1[1] * e2[2] - e1[2] * e2[1]) + up[1] * (e1[2] * e2[0] - e1[0] * e2[2]) + up[2] * (e1[0] * e2[1] - e1[1] * e2[0]);
    for (const [a, b, c, d] of quads) for (const i of vol >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) v.push(...P[i]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(solidTris(v), 3));
    g.computeVertexNormals();
    return g;
  }
  if (s.type === 'loft') {
    // Selimut memakai titik bersama antar sisi supaya normalnya halus; tutup bawah & atas terpisah (tepi tajam).
    const n = s.rings[0].length;
    const v: number[] = [];
    const idx: number[] = [];
    for (const r of s.rings) for (const q of r) v.push(q[0], q[2], q[1]);
    let area = s.rings[0].reduce((a, q, i) => a + q[0] * s.rings[0][(i + 1) % n][1] - s.rings[0][(i + 1) % n][0] * q[1], 0);
    if (Math.abs(area) < 1e-7) {
      // Penampang tegak (kenop pintu): arah muka dibaca dari sumbunya, bukan dari luas di denah.
      const [p, q, r, e] = [s.rings[0][0], s.rings[0][Math.floor(n / 3)], s.rings[0][Math.floor((2 * n) / 3)], s.rings[s.rings.length - 1][0]];
      const [u, w, d] = [q, r, e].map((k) => [k[0] - p[0], k[1] - p[1], k[2] - p[2]]);
      area = (u[1] * w[2] - u[2] * w[1]) * d[0] + (u[2] * w[0] - u[0] * w[2]) * d[1] + (u[0] * w[1] - u[1] * w[0]) * d[2];
    }
    const tri = (a: number, b: number, c: number) => (area > 0 ? idx.push(a, c, b) : idx.push(a, b, c));
    for (let k = 0; k + 1 < s.rings.length; k++)
      for (let i = 0; i < n; i++) {
        const [a, b] = [k * n + i, k * n + ((i + 1) % n)];
        tri(a, b, b + n);
        tri(a, b + n, a + n);
      }
    for (const [ring, up] of [[s.rings[0], false], [s.rings[s.rings.length - 1], true]] as const) {
      const o = v.length / 3;
      for (const q of ring) v.push(q[0], q[2], q[1]);
      for (let i = 1; i + 1 < n; i++) up ? tri(o, o + i, o + i + 1) : tri(o, o + i + 1, o + i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  const g = new THREE.BufferGeometry();
  const v: number[] = [];
  if (s.type === 'line') {
    // Garis saja: mesh kosong; garis dibuat di lineGeomOf.
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    return g;
  }
  // Sumbu denah → three.js bercermin: urutan titik dibalik supaya muka luarnya tetap menghadap ke luar.
  if (s.type === 'mesh') for (let i = 0; i + 2 < s.tris.length; i += 3) for (const p of [s.tris[i], s.tris[i + 2], s.tris[i + 1]]) v.push(p[0], p[2], p[1]);
  else if (s.type === 'tris') for (const p of s.tris) v.push(p[0], p[2], p[1]);
  else for (let i = 1; i + 1 < s.pts.length; i++)
    for (const p of [s.pts[0], s.pts[i], s.pts[i + 1]]) v.push(p[0], p[2], p[1]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(solidTris(v), 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Buang segitiga tanpa luas (tiga titik segaris). Segitiga seperti itu tidak punya arah muka (normal 0,0,0): di kartu grafis
 * warnanya menjadi "bukan angka" dan efek cahaya menyebarkannya hingga layar 3D kosong.
 */
export function solidTris(v: number[]): number[] {
  const out: number[] = [];
  const f = Math.fround;
  for (let i = 0; i + 8 < v.length; i += 9) {
    const a = [0, 1, 2].map((k) => f(v[i + 3 + k]) - f(v[i + k]));
    const b = [0, 1, 2].map((k) => f(v[i + 6 + k]) - f(v[i + k]));
    const area2 = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
    if (area2 > 1e-8) for (let k = 0; k < 9; k++) out.push(v[i + k]);
  }
  return out;
}

/**
 * Update 22 Des malam #2: lebarkan tiap segitiga plafon 1 mm. Potongan plafon bertemu di tengah ruas potongan lain, sehingga
 * sebagian piksel di sambungannya tembus ke atas dan tampak sebagai bintik hitam. Hanya untuk tampilan (ekspor tidak memakainya).
 */
export function sealTris(g: THREE.BufferGeometry, e = 0.001): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  if (g.index) return g;
  for (let i = 0; i + 2 < p.count; i += 3) {
    const v = [0, 1, 2].map((k) => [p.getX(i + k), p.getZ(i + k)]);
    const s = (v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[1][1] - v[0][1]) * (v[2][0] - v[0][0]) > 0 ? 1 : -1;
    const n = v.map((a, k) => {
      const b = v[(k + 1) % 3];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [((b[1] - a[1]) / L) * s, (-(b[0] - a[0]) / L) * s];
    });
    v.forEach((a, k) => {
      const [m, q] = [n[(k + 2) % 3], n[k]];
      const d = 1 + m[0] * q[0] + m[1] * q[1];
      const f = Math.min(e / Math.max(d, 1e-4), (4 * e) / (Math.hypot(m[0] + q[0], m[1] + q[1]) || 1));
      p.setX(i + k, a[0] + (m[0] + q[0]) * f);
      p.setZ(i + k, a[1] + (m[1] + q[1]) * f);
    });
  }
  return g;
}
