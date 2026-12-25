/**
 * Revisi 14 Des: copy-paste struktur & tampilan.
 * - Salin ruangan/area (lewat tombol di kanvas, menu kartu, atau Ctrl+C saat ruangan dipilih) beserta semua
 *   pengaturannya + struktur di dalamnya (kolom manual, balok/ring tambahan, sloof & plint tambahan, furnitur, objek).
 * - Tempel dengan Ctrl+V di kanvas: masuk ke lantai yang sedang dibuka, di posisi kursor.
 * - Salin satu furnitur / objek / tangga juga bisa.
 * Clipboard disimpan di localStorage agar tetap ada antar-RAB.
 */
import type { RabBeamAdded, RabWallBeam, RabFurniture, RabManualColumn, RabObject, RabPlintSegment, RabRoom, RabSiteModel, RabSloofSegment, RabStair } from '@/types/rab';
import { floorKey, layoutSite, roomPolyOf } from './rabPlan';
import { pointInPoly, type Pt } from './rabGeom';
import { rabUid } from './rabId';
import { stairCenter, stairGeometry } from './rabStairs';
import { cloneElec } from './rabElecEdit';
import { FURNITURE_LABEL } from './rabFurniture';

export type RabClip =
  | {
      kind: 'ROOM';
      anchor: Pt;
      room: RabRoom;
      columns: RabManualColumn[];
      beams: RabBeamAdded[];
      wallBeams?: RabWallBeam[];
      sloof: RabSloofSegment[];
      plint: RabPlintSegment[];
      furniture: RabFurniture[];
      objects: RabObject[];
    }
  | { kind: 'FURN'; anchor: Pt; item: RabFurniture }
  | { kind: 'OBJ'; anchor: Pt; item: RabObject }
  | { kind: 'STAIR'; anchor: Pt; item: RabStair };

const KEY = 'rabku.dwg.clip';
const EV = 'rabku:clip';

export function readClip(): RabClip | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as RabClip) : null;
  } catch {
    return null;
  }
}

function writeClip(c: RabClip): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* abaikan */
  }
  window.dispatchEvent(new CustomEvent(EV));
}

export function onClipChange(cb: () => void): () => void {
  window.addEventListener(EV, cb);
  return () => window.removeEventListener(EV, cb);
}

const grow = (poly: Pt[], m: number): Pt[] => {
  const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length;
  const cy = poly.reduce((a, p) => a + p[1], 0) / poly.length;
  return poly.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    const L = Math.hypot(dx, dy) || 1;
    return [x + (dx / L) * m, y + (dy / L) * m] as Pt;
  });
};

/** Salin ruangan/area beserta struktur & tampilan di dalamnya. */
export function copyRoom(site: RabSiteModel, roomId: string): RabClip | null {
  const clip = roomClip(site, roomId);
  if (clip) writeClip(clip);
  return clip;
}

/** Isi salinan ruangan tanpa menyentuh clipboard. */
export function roomClip(site: RabSiteModel, roomId: string): Extract<RabClip, { kind: 'ROOM' }> | null {
  const pos = layoutSite(site);
  const r = site.rooms.find((x) => x.id === roomId);
  const rc = r ? pos.get(r.id) : null;
  if (!r || !rc) return null;
  const fl = floorKey(r);
  const poly = grow(roomPolyOf(r, rc), 0.05);
  const inside = (x: number, y: number) => pointInPoly(poly, x, y);
  const lineIn = (b: { x1: number; y1: number; x2: number; y2: number }) => inside(b.x1, b.y1) && inside(b.x2, b.y2);
  return {
    kind: 'ROOM',
    anchor: [rc.x + rc.w / 2, rc.y + rc.h / 2],
    room: { ...r, x: rc.x, y: rc.y },
    columns: (site.manual_columns || []).filter((c) => c.floor === fl && inside(c.x, c.y)),
    wallBeams: (site.wall_beams || []).filter((b) => b.floor === fl && (inside(b.x1, b.y1) || inside(b.x2, b.y2))),
    beams: (site.beams_added || []).filter((b) => b.floor === fl && lineIn(b)),
    sloof: (site.sloof_added || []).filter(lineIn),
    plint: (site.plint_added || []).filter((p) => p.floor === fl && lineIn(p)),
    furniture: (site.furniture || []).filter((f) => (f.floor ?? 1) === fl && inside(f.x, f.y)),
    objects: (site.objects || []).filter((o) => (o.floor ?? 1) === fl && inside(o.x, o.y)),
  };
}

export function copyFurniture(site: RabSiteModel, id: string): RabClip | null {
  const f = (site.furniture || []).find((x) => x.id === id);
  if (!f) return null;
  const c: RabClip = { kind: 'FURN', anchor: [f.x, f.y], item: f };
  writeClip(c);
  return c;
}

export function copyObject(site: RabSiteModel, id: string): RabClip | null {
  const o = (site.objects || []).find((x) => x.id === id);
  if (!o) return null;
  const c: RabClip = { kind: 'OBJ', anchor: [o.x, o.y], item: o };
  writeClip(c);
  return c;
}

/** Tampilan = hanya gambar (tidak dihitung RAB); Struktur = duplikat penuh (ikut dihitung). */
export function copyStair(st: RabStair, mode: 'VIEW' | 'STRUCT'): RabClip {
  const item: RabStair = { ...st, name: `${st.name.replace(/ \((tampilan|salinan)\)$/, '')} (${mode === 'VIEW' ? 'tampilan' : 'salinan'})`, view_only: mode === 'VIEW' ? true : undefined };
  if (mode === 'VIEW') delete item.sloof;
  const c: RabClip = { kind: 'STAIR', anchor: stairCenter(stairGeometry(st)), item };
  writeClip(c);
  return c;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function uniqueName(site: Pick<RabSiteModel, 'rooms'>, name: string): string {
  const taken = new Set(site.rooms.map((r) => r.name));
  const base = name.replace(/ \(\d+\)$/, '');
  let k = 2;
  while (taken.has(`${base} (${k})`)) k++;
  return `${base} (${k})`;
}

/** Tempel clipboard ke lantai `floor` dengan titik acuan (pojok ruangan / pusat objek) di `at`. */
export function pasteClip(site: RabSiteModel, clip: RabClip, floor: number, at: Pt): { site: RabSiteModel; newId: string } {
  const dx = at[0] - clip.anchor[0];
  const dy = at[1] - clip.anchor[1];
  if (clip.kind === 'FURN') {
    const id = rabUid();
    return { site: { ...site, furniture: [...(site.furniture || []), { ...clip.item, id, floor, x: r3(clip.item.x + dx), y: r3(clip.item.y + dy) }] }, newId: id };
  }
  if (clip.kind === 'STAIR') {
    const id = rabUid();
    return { site: { ...site, stairs: [...(site.stairs || []), { ...clip.item, id, floor, x: r3((Number(clip.item.x) || 0) + dx), y: r3((Number(clip.item.y) || 0) + dy) }] }, newId: id };
  }
  if (clip.kind === 'OBJ') {
    const id = rabUid();
    return { site: { ...site, objects: [...(site.objects || []), { ...clip.item, id, floor, x: r3(clip.item.x + dx), y: r3(clip.item.y + dy) }] }, newId: id };
  }
  const id = rabUid();
  const mv = <T extends { x1: number; y1: number; x2: number; y2: number }>(b: T): T => ({ ...b, x1: r3(b.x1 + dx), y1: r3(b.y1 + dy), x2: r3(b.x2 + dx), y2: r3(b.y2 + dy) });
  const room: RabRoom = {
    ...clip.room,
    id,
    name: uniqueName(site, clip.room.name),
    floor,
    x: r3(Number(clip.room.x) + dx),
    y: r3(Number(clip.room.y) + dy),
    // Turunan unit duplikat tidak ikut: salinan berdiri sendiri.
    unit_k: undefined,
    // Void, dak dalam & titik memakai koordinat relatif ruangan, jadi ikut tanpa diubah; id void dibuat baru.
    voids: clip.room.voids?.map((v) => ({ ...v, id: rabUid() })),
    // Update 22 Des: saklar & stopkontak ikut (tombol ke lampu ruangan salinan); Rumah MCB & meteran tidak.
    ...(clip.room.elec ? { elec: cloneElec(clip.room.elec, new Map([[clip.room.id, id]]), new Map(), false) } : {}),
  };
  const next: RabSiteModel = {
    ...site,
    rooms: [...site.rooms, room],
    manual_columns: clip.columns.length ? [...(site.manual_columns || []), ...clip.columns.map((c) => ({ ...c, id: rabUid(), floor, x: r3(c.x + dx), y: r3(c.y + dy), unit_k: undefined }))] : site.manual_columns,
    ...(clip.wallBeams?.length ? { wall_beams: [...(site.wall_beams || []), ...clip.wallBeams.map((b) => ({ ...mv(b), id: rabUid(), floor, unit_k: undefined }))] } : {}),
    beams_added: clip.beams.length ? [...(site.beams_added || []), ...clip.beams.map((b) => ({ ...mv(b), id: rabUid(), floor, unit_k: undefined, auto_key: undefined }))] : site.beams_added,
    sloof_added: clip.sloof.length ? [...(site.sloof_added || []), ...clip.sloof.map((b) => ({ ...mv(b), id: rabUid(), auto_key: undefined }))] : site.sloof_added,
    plint_added: clip.plint.length ? [...(site.plint_added || []), ...clip.plint.map((b) => ({ ...mv(b), id: rabUid(), floor }))] : site.plint_added,
    furniture: clip.furniture.length ? [...(site.furniture || []), ...clip.furniture.map((f) => ({ ...f, id: rabUid(), floor, x: r3(f.x + dx), y: r3(f.y + dy) }))] : site.furniture,
    objects: clip.objects.length ? [...(site.objects || []), ...clip.objects.map((o) => ({ ...o, id: rabUid(), floor, x: r3(o.x + dx), y: r3(o.y + dy), unit_k: undefined }))] : site.objects,
  };
  return { site: next, newId: id };
}

export function clipLabel(c: RabClip | null): string {
  if (!c) return '';
  if (c.kind === 'ROOM') return c.room.name;
  if (c.kind === 'FURN') return `furnitur ${FURNITURE_LABEL[c.item.kind] || c.item.kind}`;
  if (c.kind === 'STAIR') return c.item.name;
  return `objek ${c.item.kind}`;
}
