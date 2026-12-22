/** Besi tulangan & begel di 3D: ribuan batang digambar sekaligus (instancing), tembus pandang betonnya diatur di Dwg3DView. */
import * as THREE from 'three';
import { GROUND } from '@/lib/rab/rab3d';
import { REBAR3_COLOR, type Rebar3Cage } from '@/lib/rab/rab3dRebar';

/** Silinder satuan (jari-jari 1, tinggi 1) dengan gelap-terang di kelilingnya supaya tampak bulat tanpa lampu. */
function unitBar(seg: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, seg, 1, false);
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(0.8 + 0.2 * Math.cos(2 * Math.atan2(p.getZ(i), p.getX(i))), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export function rebarGroup(cages: Rebar3Cage[], visible: (floor: number) => boolean): THREE.Group {
  const out = new THREE.Group();
  const show = cages.filter((c) => visible(c.floor) || (!!c.deep && visible(GROUND)));
  const up = new THREE.Vector3(0, 1, 0);
  const [a, b, d, s] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  for (const thin of [false, true]) {
    const bars = show.flatMap((c) => c.bars.filter((x) => (x.type === 'BEGEL') === thin));
    if (!bars.length) continue;
    const mesh = new THREE.InstancedMesh(unitBar(thin ? 5 : 8), new THREE.MeshBasicMaterial({ vertexColors: true }), bars.length);
    bars.forEach((x, i) => {
      a.set(x.a[0], x.a[2], x.a[1]);
      b.set(x.b[0], x.b[2], x.b[1]);
      d.subVectors(b, a);
      const len = d.length();
      q.setFromUnitVectors(up, d.divideScalar(len || 1));
      // Dilebihkan satu jari-jari di tiap ujung supaya tekukan tidak bercelah.
      m.compose(a.add(b).multiplyScalar(0.5), q, s.set(x.r, len + x.r, x.r));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, col.set(REBAR3_COLOR[x.type]));
    });
    mesh.name = thin ? 'begel' : 'tulangan';
    mesh.computeBoundingSphere();
    out.add(mesh);
  }
  return out;
}
