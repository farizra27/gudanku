'use client';
/** Update 22 Des: penampil 3D kecil (putar, zoom, geser) untuk pratinjau Kelistrikan di Edit Ruangan. */
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Item3, P3 } from '@/lib/rab/rab3d';
import { geomOf } from './dwg3dGeom';

export interface Mini3DView {
  /** Posisi & titik pandang awal (denah x, y, elevasi z). */
  from: P3;
  to: P3;
}

export function Mini3D({ items, view, viewKey, className, onPick, rot, zoom, bg }: { items: Item3[]; view: Mini3DView; /** Ganti kunci = kamera kembali ke posisi awal. */ viewKey: string; className?: string; onPick?: (it: Item3) => void; /** Putar benda (derajat) di sumbu X/Y/Z terhadap titik pandang. */ rot?: P3; /** Zoom lewat tombol: n berubah = kalikan jarak kamera dengan f. */ zoom?: { n: number; f: number }; bg?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const ctx = useRef<{ r: THREE.WebGLRenderer; s: THREE.Scene; c: THREE.PerspectiveCamera; o: OrbitControls; g: THREE.Group; pv: THREE.Group; draw: () => void } | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let r: THREE.WebGLRenderer;
    try {
      r = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      el.textContent = 'Perangkat ini tidak mendukung tampilan 3D.';
      return;
    }
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.domElement.style.display = 'block';
    r.domElement.style.touchAction = 'none';
    el.appendChild(r.domElement);
    const s = new THREE.Scene();
    s.background = new THREE.Color(bg || '#eef2f7');
    s.add(new THREE.HemisphereLight(0xffffff, 0xf1f0ec, 2.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 6, 4);
    s.add(sun);
    const c = new THREE.PerspectiveCamera(55, 1, 0.01, 200);
    const o = new OrbitControls(c, r.domElement);
    const g = new THREE.Group();
    const pv = new THREE.Group();
    pv.add(g);
    s.add(pv);
    let raf = 0;
    const draw = () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          r.render(s, c);
        });
    };
    o.addEventListener('change', draw);
    const size = () => {
      const [w, h] = [el.clientWidth || 300, el.clientHeight || 220];
      r.setSize(w, h);
      c.aspect = w / h;
      c.updateProjectionMatrix();
      draw();
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    let down: [number, number] | null = null;
    const onDown = (e: PointerEvent) => (down = [e.clientX, e.clientY]);
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || !pick.current) return;
      const b = r.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), c);
      const hit = ray.intersectObjects(g.children, false).find((h) => (h.object as THREE.Mesh).isMesh && !(h.object.userData.it as Item3 | undefined)?.ghost);
      if (hit) pick.current(hit.object.userData.it as Item3);
    };
    r.domElement.addEventListener('pointerdown', onDown);
    r.domElement.addEventListener('pointerup', onUp);
    ctx.current = { r, s, c, o, g, pv, draw };
    size();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      o.dispose();
      clear(g);
      r.dispose();
      r.forceContextLoss();
      r.domElement.remove();
      ctx.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const x = ctx.current;
    if (!x) return;
    clear(x.g);
    for (const it of items) {
      if (it.solid.type === 'line') continue;
      const geo = geomOf(it);
      if (!geo.getAttribute('normal')) geo.computeVertexNormals();
      const col = it.color ?? '#e7e5e0';
      const m = new THREE.Mesh(
        geo,
        it.glow
          ? new THREE.MeshBasicMaterial({ color: col })
          : new THREE.MeshStandardMaterial({ color: col, roughness: 0.65, side: it.solid.type === 'tris' ? THREE.FrontSide : THREE.DoubleSide, transparent: !!it.ghost, opacity: it.ghost ? 0.14 : 1, depthWrite: !it.ghost }),
      );
      m.userData.it = it;
      x.g.add(m);
      if (it.glow) {
        // Pendar lampu supaya titik kecil (downlight) tetap terlihat dari jauh.
        geo.computeBoundingSphere();
        const b = geo.boundingSphere!;
        // Lampu memanjang (TL, LED strip): pendar mengikuti batangnya, bukan bola sebesar panjangnya.
        const bar = it.solid.type === 'tube' && b.radius > 0.1 ? it.solid : null;
        const halo = new THREE.Mesh(bar ? geomOf({ ...it, solid: { ...bar, r: 0.045 } }) : new THREE.SphereGeometry(b.radius * 1.8 + 0.03, 16, 12), new THREE.MeshBasicMaterial({ color: bar ? col : '#fbbf24', transparent: true, opacity: 0.35, depthWrite: false }));
        if (!bar) halo.position.copy(b.center);
        halo.userData.it = it;
        x.g.add(halo);
      }
    }
    x.draw();
  }, [items]);

  const v = useRef(view);
  v.current = view;
  useEffect(() => {
    const x = ctx.current;
    if (!x) return;
    const { from, to } = v.current;
    x.c.position.set(from[0], from[2], from[1]);
    x.o.target.set(to[0], to[2], to[1]);
    x.o.update();
    x.pv.position.set(to[0], to[2], to[1]);
    x.g.position.set(-to[0], -to[2], -to[1]);
    x.draw();
  }, [viewKey]);

  const [rx, ry, rz] = rot || [0, 0, 0];
  useEffect(() => {
    const x = ctx.current;
    if (!x) return;
    const D = Math.PI / 180;
    x.pv.rotation.set(rx * D, ry * D, rz * D);
    x.draw();
  }, [rx, ry, rz]);

  const zn = zoom?.n ?? 0;
  const zf = useRef(1);
  zf.current = zoom?.f ?? 1;
  useEffect(() => {
    const x = ctx.current;
    if (!x || !zn) return;
    x.c.position.sub(x.o.target).multiplyScalar(zf.current).add(x.o.target);
    x.o.update();
    x.draw();
  }, [zn]);

  return <div ref={box} className={className} data-testid="mini-3d" />;
}

function clear(g: THREE.Group) {
  for (const o of [...g.children]) {
    g.remove(o);
    (o as THREE.Mesh).geometry?.dispose();
    ((o as THREE.Mesh).material as THREE.Material)?.dispose();
  }
}
