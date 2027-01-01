'use client';

/**
 * Mode 3D Editor DWG: tampilan Wireframe, Hidden Line & Realistis (PBR + bayangan), kamera bebas (freeroam).
 * Kontrol: WASD = maju/mundur/kiri/kanan · Q = turun · E = naik · Shift = cepat ·
 * tahan roda scroll (atau klik kanan) + gerak mouse = putar/tilting · putar roda = maju/mundur searah pandangan.
 * Mode Jalan: kaki menempel di lantai, tangga & tanah (rabWalk); panah / WASD = berjalan, seret = menoleh, klik lantai = pindah ke sana.
 * Filter dinding ala Sims: Tegak / Potong / Rendah. Klik lantai ruangan = pilih ruangan (Edit Ruangan).
 */
import type { LiveCam } from '@/components/live/LiveCanvasLayer';
import type { OpeningSpot } from '@/lib/rab/rabOpeningDrop';
import { drawWallT } from '@/lib/rab/rabPlan';
import { mezzById, MEZZ_LABEL, mezzLift, mezzText } from '@/lib/rab/rabMezz';
import { fixtureTol, snapFixture } from '@/lib/rab/rabFixture';
import { furnitureName } from '@/lib/rab/rabFurnitureName';
import { furnSize } from '@/lib/rab/rabFurniture';
import { WallShape3D, type WallCam, type WallShapeHandle } from './WallShape3D';
import { TemplateFrame3D, type TplPlace } from './TemplateTools';
import type { TplPose } from '@/lib/rab/rabTemplate';
import { Lisplang3D } from './Lisplang3D';
import { Cant3D } from './CantileverTools';
import { Corner3D } from './CornerGlassTools';
import { Arch3D } from './ArchTools';
import { Bath3D } from './BathTools';
import { Tank3D } from './TankTools';
import { Mezz3D } from './MezzTools';
import { Land3D } from './LandTools';
import { Roster3D } from './RosterTools';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { Box, BrickWall, Camera, ChevronDown, ChevronUp, Columns3, PlugZap, DoorOpen, Download, Footprints, House, Info, Keyboard, Moon, PaintRoller, PencilLine, RotateCcw, RotateCw, Share2, SunMedium, SwatchBook, Waves, X } from 'lucide-react';
import { useClickAway } from '@/components/useClickAway';
import type { RabFurniture, RabSiteModel } from '@/types/rab';
import { REBAR3_COLOR, REBAR3_LABEL, type Rebar3Type } from '@/lib/rab/rab3dRebar';
import { elTitle, rebarAt3, rebarBoxes, rebarEl } from '@/lib/rab/rabRebarInfo';
import { rebarGroup } from './dwg3dRebar';
import { buildModel3, FRAME_COLOR, FRAME_LEGEND, GROUND, MEP_KIND, wallCut, type DoorAnim, type Item3, type MepKind, type Model3, type Show3 } from '@/lib/rab/rab3d';
import type { Pt } from '@/lib/rab/rabGeom';
import { layoutSite, roomPolyOf } from '@/lib/rab/rabPlan';
import { dotName } from '@/lib/rab/rabRoomShape';
import { PIPE_FURN } from '@/lib/rab/rabPipeSnap';
import type { NetPath } from '@/lib/rab/rabPipeNet';
import { Pipe3D } from './Pipe3D';
import { landBare, withLandFrame } from '@/lib/rab/rabPlotFrame';
import { designTexture, floorStyleOf, floorTileTexture, LAMP_GLOW, onTileImage, planeUV, tileUV, RealKit, sunDirection, worldUV, type SunOpts } from './dwg3dReal';
import { WALL_FINISHES, type WallFinish } from './dwg3dWall';
import { allElec, gangOf, lampsOfKey, MCB_META, mcbLoads, mcbTitle, panelMcbs, twoWayOf, unitOf, type PlacedElec } from '@/lib/rab/rabElec';
import type { PlacedLamp } from '@/lib/rab/rabLamp';
import { SwitchPopup3D, type SwitchPopupHandle } from './SwitchPopup3D';
import { FURN_MODEL, SuperKit } from './dwg3dSuper';
import { FurnTurn3D, quarterTurn, type FurnPose } from './FurnTurn';
import { GrassLayer } from './dwg3dGrass';
import { PhotoRender, type PhotoProgress } from './dwg3dPhoto';
import { geomOf, meshLines, sealTris } from './dwg3dGeom';
import { makePaint3 } from './dwg3dPaint';
import { makeSeams, makeUnionEdges } from './dwg3dEdges';
import { FLOW_PICKS, flowsOf, traceFlow, type FlowKind, type FlowPick } from '@/lib/rab/rabFlow';
import { FlowLayer } from './dwg3dFlow';
import { FlowPanel } from './FlowPanel';
import { floorName } from '@/lib/rab/rabFloors';
import { McbPopup3D } from './McbPopup3D';
import { mcbLive } from '@/lib/rab/rabMcbLive';
import { AMP_COLOR } from '@/lib/rab/rab3dElec';
import { modalKeys } from './useModalKeys';
import { groundZ, walkKind, walkWorldOf } from './dwg3dWalk';
import { WALK_EYE, type Foot, type WalkWorld } from '@/lib/rab/rabWalk';
import { WalkBar } from './WalkBar';

/** REAL = Realistis: material PBR bertekstur, matahari + bayangan, langit & tanah rumput. */
/** SUPER = Super Realistis: Realistis + semak & rumput 3D, perabot model sungguhan, lantai per jenis ruangan, Render Foto kualitas tinggi. */
export type Render3 = 'WIRE' | 'HIDDEN' | 'REAL' | 'SUPER';
export type WallMode3 = 'UP' | 'CUT' | 'DOWN';
export type Level3 = 'FLOOR' | 'ALL' | 'GROUND';
/** Revisi 3D 17 Des: pintu — terbuka saat kamera mendekat (Otomatis), selalu terbuka, atau selalu tertutup. */
export type DoorMode3 = 'AUTO' | 'OPEN' | 'CLOSED';
const LS_DOOR = 'rabku.dwg3d.door';
/** QA 18 Des: atap — penutup saja, rangka saja (kuda-kuda & reng baja ringan), atau keduanya. */
export type RoofMode3 = 'COVER' | 'FRAME' | 'BOTH';
const LS_ROOF = 'rabku.dwg3d.roof';
/** Jarak kamera (m) ke tengah pintu agar pintu terbuka otomatis. */
const DOOR_NEAR = 2.4;
/** Revisi 22 Des #2: lama tekan (ms) untuk membuka menu edit di 3D pada HP — sama dengan mengangkat ruangan di denah 2D. */
const HOLD_MS = 400;

/** Matriks gerak daun pintu pada progres e (0 = tertutup … 1 = terbuka penuh). Denah (x, y) = three (x, z). */
function doorMatrix(a: DoorAnim, e: number, out: THREE.Matrix4): THREE.Matrix4 {
  if (a.mode === 'SLIDE') return out.makeTranslation(a.dx * e, 0, a.dy * e);
  if (a.mode === 'FOLD') {
    // Putar balik di sambungan, lalu pindahkan sambungan ke tempat barunya di ujung daun pertama.
    const t = a.ang * e;
    const [x, y] = [a.qx - a.px, a.qy - a.py];
    const nx = a.px + x * Math.cos(t) - y * Math.sin(t);
    const ny = a.py + x * Math.sin(t) + y * Math.cos(t);
    return out.makeTranslation(nx, 0, ny).multiply(new THREE.Matrix4().makeRotationY(t)).multiply(new THREE.Matrix4().makeTranslation(-a.qx, 0, -a.qy));
  }
  if (a.mode === 'AXIS') {
    // QA 18 Des: sumbu mendatar (jendela top-hung). Denah (x, y, z) → three (x, z, y) membalik orientasi → sudut −ang.
    const ax = new THREE.Vector3(a.ax, 0, a.ay).normalize();
    const r = new THREE.Matrix4().makeRotationAxis(ax, -a.ang * e);
    return out.makeTranslation(a.px, a.pz, a.py).multiply(r).multiply(new THREE.Matrix4().makeTranslation(-a.px, -a.pz, -a.py));
  }
  if (a.mode === 'ROLL') {
    const s = Math.min(a.d * e, a.k);
    // Bilah yang sudah masuk gulungan disusutkan di dalam rumah gulungannya.
    return s < a.k ? out.makeTranslation(0, s, 0) : out.makeTranslation(a.px, a.pz + s, a.py).multiply(new THREE.Matrix4().makeScale(0.001, 0.001, 0.001)).multiply(new THREE.Matrix4().makeTranslation(-a.px, -a.pz, -a.py));
  }
  if (a.mode === 'TRACK' || a.mode === 'TILT') {
    const n = new THREE.Vector3(a.nx, 0, a.ny);
    const dir = a.mode === 'TILT' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(a.dx, a.dz, a.dy);
    const pos = new THREE.Vector3(a.px, a.pz, a.py);
    let q: number;
    if (a.mode === 'TILT') {
      q = (Math.PI / 2) * e;
      pos.addScaledVector(dir, (a.h / 2) * (1 - Math.cos(q))).addScaledVector(n, (a.h / 2 - a.out) * Math.sin(q));
    } else {
      const s = a.d * e;
      q = Math.min(Math.max(0, (s - a.k) / a.r), Math.PI / 2);
      pos.addScaledVector(dir, Math.min(s, a.k) + a.r * Math.sin(q)).addScaledVector(n, a.r * (1 - Math.cos(q)) + Math.max(0, s - a.k - (a.r * Math.PI) / 2));
    }
    const r = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3().crossVectors(dir, n).normalize(), q);
    return out.makeTranslation(pos.x, pos.y, pos.z).multiply(r).multiply(new THREE.Matrix4().makeTranslation(-a.px, -a.pz, -a.py));
  }
  // Putar berlawanan jarum jam di denah = putar −sudut terhadap sumbu Y three.js.
  const r = new THREE.Matrix4().makeRotationY(-a.ang * e);
  return out.makeTranslation(a.px, 0, a.py).multiply(r).multiply(new THREE.Matrix4().makeTranslation(-a.px, 0, -a.py));
}

/** 0 = sembunyi, 1 = tampil, 2 = bayangan (garis pucat saja, mis. pelat lantai dasar di tampilan Ground). */
function visOf(it: Item3, level: Level3, floor: number, lowest: number, sh?: Show3): 0 | 1 | 2 {
  if (it.mep) return 1;
  // 26 Des: Sembunyikan Tampilan Struktur → pondasi, sloof & kolom tanam (termasuk potongan di atas tanah) ikut hilang.
  if (sh?.noStruct && it.gsub) return 0;
  if (level === 'GROUND') return it.floor === GROUND ? 1 : it.kind === 'FLOOR' && it.floor === lowest ? 2 : 0;
  // Revisi 20 Des: filter Tampilan 2D Cakar Ayam / Sloof / Kolom → pondasi, sloof & kolom tanam ikut tampil di tab lantai
  // (utuh dari tab Ground; potongan di atas tanah yang dobel disembunyikan).
  if (it.gsub && sh) {
    const on = !!sh.besi || !!sh.frame || (it.gsub === 'CAKAR' ? !!sh.cakar : it.gsub === 'SLOOF' ? !!sh.sloof : !!sh.kolom);
    if (it.floor === GROUND) return on ? 1 : 0;
    if (on) return 0;
  }
  if (it.floor === GROUND) return 0;
  return level === 'ALL' || it.floor <= floor ? 1 : 0;
}

const LS_RENDER = 'rabku.dwg3d.render';
/** Posisi matahari mode Realistis (jam, tanggal, lintang, arah utara) — disimpan per perangkat. */
const LS_SUN = 'rabku.dwg3d.sun';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function dayOfYear(d = new Date()) {
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);
}
function dayLabel(n: number) {
  const d = new Date(Date.UTC(2026, 0, 1) + (n - 1) * 86400000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
function hourLabel(h: number) {
  const m = Math.round(h * 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
function readSun(): SunOpts {
  const d: SunOpts = { hour: 10, day: dayOfYear(), lat: -5.1, north: 0 };
  try {
    const v = JSON.parse(localStorage.getItem(LS_SUN) || 'null') as Partial<SunOpts> | null;
    if (!v) return d;
    const n = (x: unknown, lo: number, hi: number, df: number) => (typeof x === 'number' && isFinite(x) ? Math.max(lo, Math.min(hi, x)) : df);
    return { hour: n(v.hour, 0, 24, d.hour), day: n(v.day, 1, 365, d.day), lat: n(v.lat, -60, 60, d.lat), north: n(v.north, 0, 359, d.north) };
  } catch {
    return d;
  }
}
/** Pendar lampu dalam persen (100 = kekuatan lama), disimpan per perangkat. */
const LS_GLOW = 'rabku.dwg3d.glow';
function readGlow(): number {
  try {
    const s = localStorage.getItem(LS_GLOW);
    const v = Number(s);
    return s !== null && s !== '' && isFinite(v) ? Math.max(0, Math.min(150, v)) : LAMP_GLOW * 100;
  } catch {
    return LAMP_GLOW * 100;
  }
}
const LS_WALL = 'rabku.dwg3d.wall';
/** Revisi 20 Des: tampilan rumah dicat / tidak dicat. */
export type PaintMode3 = 'OFF' | 'ON';
const LS_PAINT = 'rabku.dwg3d.paint';
/** Mode Struktur: seluruh bangunan atau rangka strukturnya saja. */
const LS_FRAME = 'rabku.dwg3d.frame';
const FRAME_SHOW: Show3 = { frame: true };
/** Mode MEP: kelistrikan & pemipaan di dalam bangunan yang tembus pandang. */
const MEP_SHOW: Show3 = { mep: true, listrik: true, pipa: true };
/** Persentase transparan ruangan di mode MEP (0 = padat, 100 = tidak tampak). */
const LS_CLEAR = 'rabku.dwg3d.clear';
/** Muka & garis bangunan tembus pandang menurut persentasenya. */
function setClear(m: THREE.Material, pct: number, line: boolean) {
  const o = 1 - pct / 100;
  m.opacity = line ? Math.min(1, o * 2.2) : o;
  m.depthWrite = !line && pct === 0;
  m.visible = pct < 100;
}
/** Tekstur dinding mode Realistis. */
const LS_FINISH = 'rabku.dwg3d.finish';

/** Update 22 Des: semua benda bercat memakai material dinding berplester (bukan beton) supaya warnanya sama dengan dinding. */
const PLASTER: Item3 = { kind: 'WALL', floor: 1, solid: { type: 'line', segs: [] } };

/** Revisi 20 Des: analog sentuh (joystick). onMove(x, y) dengan x kanan +, y atas +, masing-masing −1..1. */
function Stick({ onMove, label, testId }: { onMove: (x: number, y: number) => void; label: string; testId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const pid = useRef<number | null>(null);
  const [k, setK] = useState<[number, number]>([0, 0]);
  const at = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const R = r.width / 2;
    let dx = (e.clientX - (r.left + R)) / (R * 0.72);
    let dy = (e.clientY - (r.top + R)) / (R * 0.72);
    const m = Math.hypot(dx, dy);
    if (m > 1) {
      dx /= m;
      dy /= m;
    }
    setK([dx, dy]);
    // Zona mati kecil supaya tidak bergeser sendiri.
    const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
    onMove(dz(dx), dz(-dy));
  };
  const end = () => {
    pid.current = null;
    setK([0, 0]);
    onMove(0, 0);
  };
  return (
    <div
      ref={ref}
      className="relative h-[7.5rem] w-[7.5rem] touch-none select-none rounded-full border-2 border-white/80 bg-slate-900/25 shadow-lg backdrop-blur-sm"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        pid.current = e.pointerId;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => {
        if (pid.current === e.pointerId) at(e);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      role="application"
      aria-label={label}
      data-testid={testId}
    >
      <span className="pointer-events-none absolute inset-x-0 top-1.5 text-center text-[0.5625rem] font-bold uppercase tracking-wide text-white drop-shadow">{label}</span>
      <span
        className="pointer-events-none absolute left-1/2 top-1/2 h-12 w-12 rounded-full border-2 border-slate-300 bg-white/95 shadow-md"
        style={{ transform: `translate(calc(-50% + ${k[0] * 2.7}rem), calc(-50% + ${k[1] * 2.7}rem))` }}
      />
    </div>
  );
}

const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e']);
/** Mode Jalan: tombol panah = W A S D. */
const ARROWS: Record<string, string> = { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd' };
/** Kecepatan berjalan & berlari (m/detik). */
const WALK_SPEED = 2;
const RUN_SPEED = 4.5;
/** Batas bawah kamera (m dari ±0,00). */
const MIN_Y = 0.3;

function readLs<T extends string>(k: string, ok: readonly T[], d: T): T {
  try {
    const v = localStorage.getItem(k) as T | null;
    return v && ok.includes(v) ? v : d;
  } catch {
    return d;
  }
}

/** Revisi 3D 17 Des: geometri garis untuk solid 'line' (motif material atap). */
function lineGeomOf(it: Item3): THREE.BufferGeometry | null {
  const s = it.solid;
  if (s.type !== 'line') return null;
  const v: number[] = [];
  for (const [a, b] of s.segs) v.push(a[0], a[2], a[1], b[0], b[2], b[1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return g;
}

interface Built {
  group: THREE.Group;
  /** Per item: mesh (muka) + garis tepi. */
  parts: { it: Item3; mesh: THREE.Mesh; edges: THREE.LineSegments }[];
  /** Revisi 3D 17 Des: pintu beranimasi — titik tengah (three) & daun yang bergerak. */
  doors: { key: string; /** Tuas kran / ball valve. */ tap?: boolean; at: THREE.Vector3; parts: { it: Item3; mesh: THREE.Mesh; edges: THREE.LineSegments }[] }[];
}

/** Tangga, trap, mezzanine, split level & furniture di 3D: nama dan tulisan tombol editnya (null = bukan itu / sudah dihapus). */
function stepPart(site: RabSiteModel, key?: string | null): { name: string; edit: string } | null {
  if (key?.startsWith('stair:')) {
    const s = site.stairs?.find((x) => x.id === key.slice(6));
    return s ? { name: s.name || (s.kind === 'TRAP' ? 'Trap' : 'Tangga'), edit: s.kind === 'TRAP' ? 'Edit Trap' : 'Edit Tangga' } : null;
  }
  if (key?.startsWith('furn:')) {
    const f = site.furniture?.find((x) => x.id === key.slice(5));
    return f ? { name: furnitureName(site, f), edit: 'Edit Furniture' } : null;
  }
  const m = key?.startsWith('mezz:') ? mezzById(site, key.slice(5)) : null;
  return m ? { name: mezzText(m), edit: `Edit ${MEZZ_LABEL[m.kind]}` } : null;
}

export function Dwg3DView({
  site,
  showStruct,
  floor: floorSet,
  level: levelSet,
  selectedRoomId,
  dotsRoomId,
  onPickRoom,
  lockRooms = false,
  mobile,
  show: showSet,
  selectedOpKey,
  hotOps,
  onPickOpening,
  onEditRoom,
  renderRoomInfo,
  locked: lockedSet = false,
  onWalkFloor,
  onSite,
  lispKey,
  lispDot = null,
  onLisp,
  rosterId,
  cornerId,
  onCornerSelect,
  archId,
  bathId,
  tankId,
  mezzId,
  stairId,
  onEditStep,
  onMoveFurn,
  landId,
  camRef,
  wallHitRef,
  dropSpot = null,
  onMep,
  onFlow,
  placing,
  liveCam,
  tplPlace,
  onTplPose,
  first,
  pipeSel,
  pipeAt = null,
  pipePath,
  structSel = null,
  cablePath = null,
  pipeMore,
  onPipeSel,
  onPipeError,
}: {
  /** Tampilan awal bila perangkat ini belum pernah memilih (halaman klien). */
  first?: { render: Render3; wall: WallMode3; paint: PaintMode3 };
  /** Pemipaan terpilih: sisi pipa (R| / M|), sudut tambahan (C|), ball valve (V|), alat (F|) atau titik (P|). */
  pipeSel?: string | null;
  /** Letak klik di pipa terpilih. */
  pipeAt?: [number, number, number] | null;
  /** Jalur ujung awal ke tujuan yang disorot. */
  pipePath?: NetPath | null;
  /** Kolom / ruas balok yang disorot (lihat rabRebarInfo). */
  structSel?: string | null;
  /** Jalur kabel yang disorot, dari ujung awal ke tujuan. */
  cablePath?: [[number, number, number], [number, number, number]][] | null;
  /** Sisi pipa lain yang ikut dipilih (Shift + klik). */
  pipeMore?: string[];
  onPipeSel?: (key: string) => void;
  onPipeError?: (text: string) => void;
  /** Diisi di sini: titik dinding / lantai yang terlihat di bawah kursor, untuk Bukaan & Pagar yang diseret dari panel. */
  wallHitRef?: React.MutableRefObject<((cx: number, cy: number) => { x: number; y: number; floor?: number } | null) | null>;
  /** Pratinjau letak bukaan yang sedang diseret. */
  dropSpot?: (Pick<OpeningSpot, 'A' | 'B' | 'z' | 'floor' | 'error'> & { poly?: [number, number][]; at?: [number, number] }) | null;
  /** Mode MEP dibuka / ditutup: semua instalasi bisa diklik walau filternya mati. */
  onMep?: (on: boolean) => void;
  /** Lihat aliran dibuka / diklik: isian yang masih terbuka ditutup supaya panel alirannya terlihat. */
  onFlow?: () => void;
  /** Kartu bukaan yang menunggu klik dinding. */
  placing?: { /** Titik sasaran selain dinding yang terlihat (lampu). */ at?: (x: number, y: number) => { x: number; y: number; floor?: number } | null; onAim: (p: { x: number; y: number; floor?: number } | null) => void; onPlace: (p: { x: number; y: number; floor?: number }) => void };
  /** Kamera terakhir, supaya panel bisa menjatuhkan benda ke lantai di 3D. */
  camRef?: React.MutableRefObject<WallCam | null>;
  /** Live: baca & atur posisi kamera (mode ikuti). */
  liveCam?: React.MutableRefObject<LiveCam | null>;
  /** Template yang sedang ditempatkan. */
  tplPlace?: TplPlace | null;
  onTplPose?: (p: TplPose) => void;
  /** Ornamen arch terpilih. */
  archId?: string | null;
  /** Shower screen (`scr:id`), niche (`nic:id`) atau waterproofing dinding (`wp:ruangan`) terpilih. */
  bathId?: string | null;
  /** Ground tank terpilih (id titik pemipaannya). */
  tankId?: string | null;
  /** Mezzanine / split level terpilih. */
  mezzId?: string | null;
  /** Tangga / trap terpilih (disorot). */
  stairId?: string | null;
  /** Tombol Edit di kartu kecil tangga, trap, atau mezzanine (`stair:id` / `mezz:id`). */
  onEditStep?: (key: string) => void;
  /** Furniture selesai diseret: letak & putaran barunya. */
  onMoveFurn?: (f: RabFurniture) => void;
  /** Elemen taman / kolam terpilih. */
  landId?: string | null;
  /** Bidang roster terpilih (diedit di muka dindingnya). */
  rosterId?: string | null;
  /** Kaca sudut terpilih. */
  cornerId?: string | null;
  onCornerSelect?: (id: string) => void;
  /** Lisplang beton terpilih (diedit lewat dots di 3D). */
  lispKey?: string | null;
  lispDot?: number | null;
  onLisp?: (key: string | null, dot: number | null) => void;
  /** Mode Jalan: pejalan berpindah lantai (lewat tangga, klik, atau tombol lantai). */
  onWalkFloor?: (floor: number) => void;
  /** Update 22 Des malam: ubah dinding langsung di 3D (kosong = hanya lihat). */
  onSite?: (s: RabSiteModel) => void;
  site: RabSiteModel;
  showStruct: boolean;
  /** Lantai aktif: lantai ini & di bawahnya tampil (kecuali Seluruh Rumah). */
  floor: number;
  /** FLOOR = lantai aktif & di bawahnya · ALL = Seluruh Rumah · GROUND = di bawah ±0,00 (pondasi, sloof, pipa & sanitasi tanam). */
  level: Level3;
  selectedRoomId: string | null;
  /** Edit Ruangan sedang terbuka: sudut-sudut ruangan ini diberi huruf dots (A, B, C, ...). */
  dotsRoomId?: string | null;
  onPickRoom: (roomId: string | null) => void;
  /** Update 22 Des: filter Tampilan aktif → ruangan tidak bisa diklik. */
  lockRooms?: boolean;
  mobile: boolean;
  /** Revisi 3D 17 Des: filter Tampilan 2D (Kolom, Balok, Ring, Hanya Tampilkan Ruangan) ikut berlaku di 3D. */
  show?: Show3;
  /** Revisi 3D 17 Des: bukaan terpilih (disorot) & klik kusen/daun = Edit Pintu/Jendela. */
  selectedOpKey?: string | null;
  /** 28 Des: jendela lain yang ikut disorot (pilih banyak / segrup). */
  hotOps?: string[];
  onPickOpening?: (key: string, floor: number, multi?: boolean, at?: [number, number, number]) => void;
  /** Revisi 20 Des: klik ruangan di 3D hanya memilih + memunculkan tombol Edit Ruangan & Informasi. */
  onEditRoom?: (roomId: string) => void;
  renderRoomInfo?: (roomId: string, close: () => void) => ReactNode;
  /** Revisi 22 Des #2: Lock Edit — hanya kamera & tombol saklar yang bisa dipakai. */
  locked?: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  const holdRef = useRef<HTMLDivElement>(null);
  const swRef = useRef<SwitchPopupHandle>(null);
  const wallRef = useRef<WallShapeHandle>(null);
  const furnRef = useRef<WallShapeHandle>(null);
  const furnPose = useRef<FurnPose | null>(null);
  const lispRef = useRef<WallShapeHandle>(null);
  const rosterRef = useRef<WallShapeHandle>(null);
  const cantRef = useRef<WallShapeHandle>(null);
  const cornerRef = useRef<WallShapeHandle>(null);
  const archRef = useRef<WallShapeHandle>(null);
  const bathRef = useRef<WallShapeHandle>(null);
  const tankRef = useRef<WallShapeHandle>(null);
  const mezzRef = useRef<WallShapeHandle>(null);
  const landRef = useRef<WallShapeHandle>(null);
  const pipeRef = useRef<WallShapeHandle>(null);
  const tplRef = useRef<WallShapeHandle>(null);
  const camOut = useRef(camRef);
  camOut.current = camRef;
  const hitOut = useRef(wallHitRef);
  hitOut.current = wallHitRef;
  const liveCamOut = useRef(liveCam);
  liveCamOut.current = liveCam;
  /** Update 22 Des malam: ruangan yang dindingnya sedang diubah lewat dots. */
  const [wallEdit, setWallEdit] = useState<string | null>(null);
  const redraw = useCallback(() => {
    if (ctx.current) ctx.current.dirty = true;
  }, []);
  const [renderSet, setRender] = useState<Render3>(() => readLs(LS_RENDER, ['WIRE', 'HIDDEN', 'REAL', 'SUPER'] as const, first?.render ?? 'HIDDEN'));
  const [wallSet, setWallMode] = useState<WallMode3>(() => readLs(LS_WALL, ['UP', 'CUT', 'DOWN'] as const, first?.wall ?? 'CUT'));
  const [help, setHelp] = useState(!mobile);
  const [doorMode, setDoorMode] = useState<DoorMode3>(() => readLs(LS_DOOR, ['AUTO', 'OPEN', 'CLOSED'] as const, 'AUTO'));
  const [roofMode, setRoofMode] = useState<RoofMode3>(() => readLs(LS_ROOF, ['COVER', 'FRAME', 'BOTH'] as const, 'COVER'));
  const [paintSet, setPaintMode] = useState<PaintMode3>(() => readLs(LS_PAINT, ['OFF', 'ON'] as const, first?.paint ?? 'OFF'));
  const [finish, setFinish] = useState<WallFinish>(() => readLs(LS_FINISH, WALL_FINISHES, 'HALUS'));
  /** Mode Struktur: seluruh rangka semua lantai, apa pun lantai & filter yang aktif. Filter Besi Tulangan lebih diutamakan. */
  const [frameSet, setFrame] = useState<'OFF' | 'ON' | 'MEP'>(() => readLs(LS_FRAME, ['OFF', 'ON', 'MEP'] as const, 'OFF'));
  const [clear, setClearPct] = useState(() => {
    try {
      const v = Number(localStorage.getItem(LS_CLEAR) ?? 85);
      return v >= 0 && v <= 100 ? v : 85;
    } catch {
      return 85;
    }
  });
  const clearRef = useRef(clear);
  clearRef.current = clear;
  const frame = frameSet === 'ON' && !showSet?.besi;
  const mep = frameSet === 'MEP' && !showSet?.besi;
  const onMepRef = useRef(onMep);
  onMepRef.current = onMep;
  useEffect(() => {
    onMepRef.current?.(mep);
    return () => onMepRef.current?.(false);
  }, [mep]);
  /** Lihat aliran: selalu mati saat 3D dibuka supaya ringan di HP. */
  const [flowSet, setFlow] = useState(false);
  const flow = mep && flowSet;
  const onFlowRef = useRef(onFlow);
  onFlowRef.current = onFlow;
  useEffect(() => {
    if (flow) onFlowRef.current?.();
  }, [flow]);
  const [flowRun, setFlowRun] = useState(true);
  const [flowPick, setFlowPick] = useState<FlowPick>('ALL');
  /** Benda yang jalurnya disorot (kunci klik 3D). */
  const [flowKey, setFlowKey] = useState<string | null>(null);
  /** Lantai & titik klik benda itu, untuk membuka isiannya. */
  const flowHit = useRef<{ floor: number; at?: [number, number, number] } | null>(null);
  const [flowLoad, setFlowLoad] = useState<number | null>(null);
  const [flowRain, setFlowRain] = useState<number | null>(null);
  /** Tanah berdinding tanpa struktur: di Mode Struktur ditawarkan untuk ditambahkan. */
  const bareLand = useMemo(() => (frame ? landBare(site) : []), [frame, site]);
  /** Mode Struktur / MEP: seluruh rumah dengan gaya gambarnya sendiri. */
  const only = frame || mep;
  const show = frame ? FRAME_SHOW : mep ? MEP_SHOW : showSet;
  /** Mode Jalan: selalu mulai dari mode terbang; seluruh rumah tampil dengan dinding utuh, dan tidak ada yang bisa diedit. */
  const [walkSet, setWalk] = useState(false);
  const walk = walkSet && levelSet !== 'GROUND';
  const locked = lockedSet || walk;
  /** Lantai untuk tampilan. Saat berjalan tetap, supaya model tidak dibangun ulang di tengah tangga. */
  const topMost = useMemo(() => Math.max(...site.rooms.map((r) => r.floor ?? 1), 1), [site]);
  const floor = walk ? topMost : floorSet;
  const level: Level3 = only || walk ? 'ALL' : levelSet;
  // Filter Besi Tulangan: selalu Hidden Line tanpa cat supaya beton tembus pandang & besinya terlihat.
  const besi = !!show?.besi;
  const render: Render3 = besi || only ? 'HIDDEN' : renderSet;
  const wallMode: WallMode3 = besi || only || walk ? 'UP' : wallSet;
  const paintMode: PaintMode3 = besi || only ? 'OFF' : paintSet;
  /** Revisi 20 Des: ruangan yang baru diklik di 3D → kartu kecil Edit Ruangan / Informasi di titik klik. */
  const [roomPop, setRoomPop] = useState<{ id: string; x: number; y: number; info: boolean } | null>(null);
  /** Tangga, trap, atau mezzanine yang baru diklik → kartu kecil dengan tombol Edit di titik klik. */
  const [stepPop, setStepPop] = useState<{ key: string; x: number; y: number } | null>(null);
  /** Revisi 20 Des: notifikasi singkat mode yang baru dipilih (ikon kategori). */
  const [toast, setToast] = useState<string | null>(null);
  const toastT = useRef(0);
  const flash = (t: string) => {
    setToast(t);
    window.clearTimeout(toastT.current);
    toastT.current = window.setTimeout(() => setToast(null), 1400);
  };
  /** Revisi 20 Des: Render Foto siap diunduh (gambar & berkas). */
  const [shotImg, setShotImg] = useState<{ url: string; file: File } | null>(null);
  const [glError, setGlError] = useState(false);
  /** Mode Realistis: tekstur foto & langit sudah dimuat (null = belum dicoba, false = sedang dimuat). */
  const [photoOk, setPhotoOk] = useState<boolean | null>(null);
  /** Mode Super Realistis: model pohon & perabot sudah dimuat (null = belum dicoba, false = sedang dimuat). */
  const [superOk, setSuperOk] = useState<boolean | null>(null);
  const isReal = render === 'REAL' || render === 'SUPER';
  /** Render Foto (path tracing) yang sedang berjalan / selesai; null = tidak ada. */
  const [shot, setShot] = useState<PhotoProgress | null>(null);
  const [shotErr, setShotErr] = useState<string | null>(null);
  const [sunRaw, setSun] = useState<SunOpts>(readSun);
  // 27 Des: kompas proyek yang diputar menentukan arah utara matahari; tanpa itu dipakai isian di panel ini.
  const sun = useMemo(() => (site.north ? { ...sunRaw, north: site.north } : sunRaw), [sunRaw, site.north]);
  const [glow, setGlow] = useState(readGlow);
  const [sunLoc, setSunLoc] = useState(false);
  const [sunOpen, setSunOpen] = useState(!mobile);
  const sunBox = useClickAway(isReal && sunOpen, () => setSunOpen(false), { tap: true });
  const sunElev = useMemo(() => sunDirection(sun).elev, [sun]);
  const sunRef = useRef(sun);
  sunRef.current = sun;
  useEffect(() => {
    try {
      localStorage.setItem(LS_RENDER, renderSet);
      localStorage.setItem(LS_WALL, wallSet);
      localStorage.setItem(LS_DOOR, doorMode);
      localStorage.setItem(LS_ROOF, roofMode);
      localStorage.setItem(LS_FRAME, frameSet);
      localStorage.setItem(LS_CLEAR, String(clear));
      localStorage.setItem(LS_PAINT, paintSet);
      localStorage.setItem(LS_FINISH, finish);
    } catch {
      /* abaikan */
    }
  }, [renderSet, wallSet, doorMode, roofMode, paintSet, finish, frameSet, clear]);
  const showKey = JSON.stringify(show || {});
  // Mode Dicat: dinding & struktur berlapis plester + acian + cat 2 cm, tepi strukturnya rata dengan dinding.
  const plaster = paintMode === 'ON' && render !== 'WIRE';

  // Pengaman: bila data denah memicu error, mode 3D tetap terbuka (model kosong + pesan), tidak membuat halaman crash.
  const { model, modelErr } = useMemo((): { model: Model3; modelErr: string | null } => {
    try {
      const m = buildModel3(site, { struct: showStruct, show, plaster, tiles: true });
      const { hideFurn: hf, hideElec: he, hidePipe: hp } = show || {};
      if (hf || he || hp)
        m.items = m.items.filter((it) => {
          if (it.kind === 'FURN') return !(it.furn && (PIPE_FURN as string[]).includes(it.furn.kind) ? hp : hf);
          if (it.kind === 'LAMP' || it.kind === 'ELEC') return !he;
          if (it.kind === 'SAN' || it.kind === 'PIPE') return !hp || it.floor === GROUND;
          return true;
        });
      return { model: m, modelErr: null };
    } catch (e) {
      console.error('[Dwg3D] gagal membangun model 3D', e);
      return {
        model: { items: [], walls: [], base: new Map(), height: new Map(), bounds: { x0: 0, y0: 0, x1: 10, y1: 10, z1: 3 }, labels: [] },
        modelErr: e instanceof Error ? e.message : String(e),
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site, showStruct, showKey, plaster]);

  const roomDots = useMemo((): [number, number, number][] => {
    const r = dotsRoomId ? site.rooms.find((x) => x.id === dotsRoomId) : null;
    const rc = r ? layoutSite(site).get(r.id) : null;
    if (!r || !rc) return [];
    const z = model.labels.find((l) => l.roomId === r.id)?.at[2] ?? model.base.get(r.floor ?? 1) ?? 0;
    return roomPolyOf(r, rc).map((q) => [q[0], q[1], z + 0.05]);
  }, [site, dotsRoomId, model]);
  useEffect(() => {
    redraw();
  }, [roomDots, wallEdit, redraw]);
  // Revisi 22 Des #2: saklar → tombol → lampu; keadaan hanya untuk tampilan (tidak disimpan).
  // Update 22 Des malam: siang bawaannya OFF, malam ON; berganti siang/malam mengembalikan ke bawaan.
  const switches = useMemo(() => {
    const lamps = (model.lamps || []) as unknown as PlacedLamp[];
    // Meteran memutus semua lampu; bila tiap unit punya meteran sendiri, hanya lampu unitnya.
    const all = allElec(site);
    const alone = all.filter((p) => p.d.kind === 'METER').length < 2;
    const unit = new Map(site.rooms.map((r) => [r.id, unitOf(r)]));
    const meterLamps = (m: PlacedElec) => [...new Set(lamps.map((l) => l.key))].filter((k) => alone || unit.get(k.split('|')[0]) === unitOf(m.room));
    return new Map(
      all
        .filter((p) => p.d.kind === 'SAKLAR' || p.d.kind === 'METER' || p.d.kind === 'PANEL')
        .map((p) => [p.d.id, { p, btn: p.d.kind === 'PANEL' ? [] : p.d.kind === 'METER' ? [meterLamps(p)] : Array.from({ length: gangOf(p.d) }, (_, i) => [...new Set((p.d.btn?.[i] || []).flatMap((k) => lampsOfKey(lamps, k).map((l) => l.key)))]) }] as const),
    );
  }, [site, model]);
  const day = sunElev > 0;
  /** Tombol yang ditekan (berbeda dari bawaan siang/malam). */
  const [swFlip, setSwFlip] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setSwFlip((v) => (v.size ? new Set() : v)), [day]);
  const swOn = (k: string) => swFlip.has(k) === day;
  /** Meteran listrik yang dimatikan: lampunya mati semua, posisi saklar tetap seperti semula. */
  const [mainOff, setMainOff] = useState<ReadonlySet<string>>(new Set());
  const toggleMain = (id: string) =>
    setMainOff((cur) => {
      const nx = new Set(cur);
      if (!nx.delete(id)) nx.add(id);
      return nx;
    });
  /** MCB yang dimatikan di 3D (id MCB); tidak disimpan. */
  const [mcbOff, setMcbOff] = useState<ReadonlySet<string>>(new Set());
  const toggleMcb = (id: string) =>
    setMcbOff((cur) => {
      const nx = new Set(cur);
      if (!nx.delete(id)) nx.add(id);
      return nx;
    });
  const power = useMemo(() => mcbLive(model.flow?.cableSite ?? site, mcbOff, mainOff), [model, site, mcbOff, mainOff]);
  const [swPop, setSwPop] = useState<string | null>(null);
  const swCur = swPop ? switches.get(swPop) : undefined;
  const swMain = swCur?.p.d.kind === 'METER';
  /** Isi Rumah MCB yang sedang dibuka. */
  const mcbRows = useMemo(() => {
    const p = swCur?.p;
    if (p?.d.kind !== 'PANEL') return [];
    const loads = mcbLoads(site, p);
    return panelMcbs(site, p.d, p.floor).map((m) => {
      const n = (loads.get(m.id) || []).length;
      const what = m.role === 'SUMBER' ? 'semua MCB di kotak ini' : m.role === 'LANTAI' ? `semua listrik ${floorName(site, m.floor ?? 2)}` : n ? `${n} ${m.role === 'LAMPU' ? 'saklar' : 'stopkontak'}` : 'belum ada alat';
      return { id: m.id, title: mcbTitle(site, m), amp: MCB_META[m.role].amp, color: AMP_COLOR[MCB_META[m.role].amp], on: !mcbOff.has(m.id), live: !power.mcbs.has(m.id), what };
    });
  }, [swCur, site, mcbOff, power]);
  const mcbCut = mcbRows.length && mcbRows.every((m) => !m.live) && mcbRows[0].on ? 'Listrik belum sampai ke kotak ini karena sumbernya dimatikan.' : null;
  /** Lampu yang mati: bawaan siang/malam, dibalik bila tombol yang ditekan ganjil (dua saklar satu lampu = saklar tukar). */
  const lampOff = useMemo(() => {
    const off = new Set<string>(day ? (model.lamps || []).map((l) => l.key) : []);
    for (const [id, s] of switches)
      if (s.p.d.kind === 'SAKLAR') s.btn.forEach((keys, i) => {
        if (swFlip.has(`${id}#${i}`)) for (const k of keys) if (!off.delete(k)) off.add(k);
      });
    for (const id of mainOff) for (const k of switches.get(id)?.btn[0] ?? []) off.add(k);
    for (const k of power.lamps) off.add(k);
    return off;
  }, [switches, swFlip, mainOff, power, day, model]);

  // Objek three.js yang hidup selama komponen terpasang.
  const hotKey = hotOps?.join() ?? '';
  const ctx = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    yaw: number;
    pitch: number;
    keys: Set<string>;
    built: Built | null;
    grid: THREE.GridHelper | null;
    dirty: boolean;
    /** Sumber daya mode Realistis (dibuat saat pertama kali dipakai). */
    kit: RealKit | null;
    /** Render Foto aktif (path tracing). */
    photo: PhotoRender | null;
    /** Revisi 20 Des: analog kanan (gerak) & kiri (kamera), −1..1. */
    stickMove: [number, number];
    stickLook: [number, number];
    /** Lingkungan & perabot mode Super Realistis. */
    sup?: SuperKit | null;
    /** Rumput berhelai (Area & Taman). */
    lawn?: GrassLayer | null;
    /** Bahan bangunan tembus pandang di mode MEP. */
    shell?: { wall: THREE.Material; glass: THREE.Material; line: THREE.Material } | null;
    /** Muka lampu yang dimatikan (mode non-Realistis). */
    lampDark: THREE.MeshBasicMaterial;
    /** Kabel & alat yang listriknya mati: muka & garisnya abu-abu. */
    cutFace: THREE.MeshBasicMaterial;
    cutLine: THREE.LineBasicMaterial;
    /** Garis kuning saklar yang lampunya mati; tidak ikut Render Foto. */
    swRing: THREE.Group | null;
    /** Garis berjalan Lihat aliran. */
    flow?: FlowLayer | null;
    flowRun?: boolean;
    /** Mode Jalan: pijakan, posisi kaki, dan tinggi mata yang sedang bergerak halus. */
    walk: { world: WalkWorld; foot: Foot } | null;
  } | null>(null);
  // Nilai terbaru untuk loop animasi (tanpa memasang ulang loop).
  const step = stepPart(site, stepPop?.key);
  const flows = useMemo(() => (flow && model.flow ? flowsOf(model.flow, power.still) : []), [flow, model, power]);
  /** Jenis aliran yang ada di denah, juga yang sedang dimatikan. */
  const flowHas = useMemo(() => new Set<FlowKind>((flow && model.flow ? flowsOf(model.flow) : []).map((g) => g.kind)), [flow, model]);
  const flowTrace = useMemo(() => (flow && flowKey && model.flow ? traceFlow(model.flow, flowKey, power.still) : null), [flow, flowKey, model, power]);
  /** Klik saat Lihat aliran: sorot jalur benda itu; klik tempat kosong = semua bergerak lagi. */
  const pickFlow = (key: string | null, at: { floor: number; at?: [number, number, number] } | null = null) => {
    flowHit.current = at;
    const ok = !!key && !!model.flow && !!traceFlow(model.flow, key);
    if (key && !ok) flash('Benda ini belum tersambung ke jaringan');
    setFlowKey(ok ? key : null);
  };
  /** Furniture yang diklik di 3D: bisa langsung diputar. */
  const turnF = stepPop?.key.startsWith('furn:') ? site.furniture?.find((f) => f.id === stepPop.key.slice(5)) : undefined;
  /** Mode Jalan: tempat pejalan untuk panel (lantai, ruangan / tangga, kepala menembus dak). */
  const [walkAt, setWalkAt] = useState<{ floor: number; id?: string; kind: Foot['kind']; bump: boolean } | null>(null);
  const walkFloorT = useRef(0);
  const onWalkFloorRef = useRef(onWalkFloor);
  onWalkFloorRef.current = onWalkFloor;
  const noteFoot = (f: Foot) => {
    setWalkAt((v) => (v && v.floor === f.floor && v.id === f.id && v.kind === f.kind && v.bump === !!f.bump ? v : { floor: f.floor, ...(f.id ? { id: f.id } : {}), kind: f.kind, bump: !!f.bump }));
    window.clearTimeout(walkFloorT.current);
    walkFloorT.current = window.setTimeout(() => onWalkFloorRef.current?.(f.floor), 250);
  };
  const live = useRef({ site, model, render, wallMode, roofMode, floor, level, selectedRoomId, onPickRoom, lockRooms, onPickOpening, placing, doorMode, setShot, show, setRoomPop, setStepPop, onMoveFurn, paint: paintMode === 'ON', locked, switches, swPop, setSwPop, toggleMain, flow, pickFlow, walk, setWalk, flash, noteFoot });
  live.current = { site, model, render, wallMode, roofMode, floor, level, selectedRoomId, onPickRoom, lockRooms, onPickOpening, placing, doorMode, setShot, show, setRoomPop, setStepPop, onMoveFurn, paint: paintMode === 'ON', locked, switches, swPop, setSwPop, toggleMain, flow, pickFlow, walk, setWalk, flash, noteFoot };
  /** Progres buka tiap pintu (0..1), bertahan saat model dibangun ulang. */
  const doorP = useRef(new Map<string, number>());
  /** Kran & ball valve yang tuasnya diputar dari keadaan awal (kran tertutup, ball valve terbuka). */
  const tapFlip = useRef(new Set<string>());

  // 29 Des: gambar Desain Lantai selesai dimuat → gambar ulang layar 3D.
  useEffect(() => {
    const redraw = () => {
      if (ctx.current) ctx.current.dirty = true;
    };
    onTileImage.add(redraw);
    return () => void onTileImage.delete(redraw);
  }, []);

  const lowestOf = (m: Model3) => (m.base.size ? Math.min(...m.base.keys()) : 1);

  /** Berdiri di titik awal satu lantai: ruang tamu / keluarga dulu, Area paling akhir. */
  const goFloor = (f: number) => {
    const c = ctx.current;
    if (!c?.walk) return;
    const s = c.walk.world.start(f, (id) => {
      const r = site.rooms.find((x) => x.id === id);
      return r?.area ? 2 : /tamu|keluarga/i.test(r?.name ?? '') ? 0 : 1;
    });
    if (!s) return flash('Belum ada lantai yang bisa diinjak di sana');
    c.walk.foot = s.foot;
    c.camera.position.set(s.foot.x, s.foot.z + WALK_EYE, s.foot.y);
    c.yaw = Math.atan2(-s.dir[0], -s.dir[1]);
    c.pitch = -0.05;
    c.dirty = true;
    noteFoot(s.foot);
  };
  const goFloorRef = useRef(goFloor);
  goFloorRef.current = goFloor;
  // Pijakan dihitung dari bangunan yang utuh, juga saat Mode Struktur / MEP / Besi Tulangan hanya menampilkan sebagian.
  const walkBase = useMemo(() => {
    if (!walk) return null;
    if (!only && !besi) return model;
    try {
      return buildModel3(site, { struct: true, show: {} });
    } catch {
      return model;
    }
  }, [walk, only, besi, model, site]);
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    if (!walkBase) {
      c.walk = null;
      setWalkAt(null);
      window.clearTimeout(walkFloorT.current);
      return;
    }
    const world = walkWorldOf(walkBase, (site.plots || []).map((p) => p.pts as [number, number][]));
    const p = c.camera.position;
    // Denah berubah saat berjalan: tetap di tempat. Dari mode terbang: turun ke lantai di bawah kamera bila kamera di dalam rumah.
    const old = c.walk?.foot;
    const foot = old ? world.at(old.x, old.y, old.z, 0.5) : world.land(p.x, p.z, p.y);
    c.walk = { world, foot: foot ?? { x: p.x, y: p.z, z: 0, floor: floorSet, kind: 'GROUND' } };
    if (!foot || (!old && foot.kind === 'GROUND')) goFloorRef.current(old?.floor ?? (levelSet === 'ALL' ? lowestOf(walkBase) : floorSet));
    else {
      if (!old) c.pitch = Math.max(-0.5, Math.min(0.5, c.pitch));
      noteFoot(foot);
    }
    c.dirty = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkBase]);
  // Tab lantai editor ditekan saat berjalan → pindah ke titik awal lantai itu.
  useEffect(() => {
    const w = ctx.current?.walk;
    if (w && w.foot.floor !== floorSet) goFloorRef.current(floorSet);
  }, [floorSet, levelSet]);
  useEffect(() => {
    if (levelSet === 'GROUND') setWalk(false);
  }, [levelSet]);
  useEffect(() => () => window.clearTimeout(walkFloorT.current), []);
  const startWalk = (on: boolean) => {
    setRoomPop(null);
    setStepPop(null);
    setWallEdit(null);
    if (on && levelSet === 'GROUND') return flash('Pilih salah satu lantai dulu');
    setWalk(on);
    flash(on ? 'Mode Jalan' : 'Mode Terbang');
  };

  /** Kamera awal: dari tenggara atas, memandang ke tengah bangunan. */
  const resetCamera = () => {
    const c = ctx.current;
    if (!c) return;
    const b = live.current.model.bounds;
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const size = Math.max(6, b.x1 - b.x0, b.y1 - b.y0);
    const pos = new THREE.Vector3(cx + size * 0.75, Math.max(b.z1, 3) + size * 0.7, cy + size * 1.05);
    const tgt = new THREE.Vector3(cx, live.current.level === 'GROUND' ? -0.8 : (live.current.model.base.get(live.current.floor) ?? 0) + 0.5, cy);
    const dir = tgt.clone().sub(pos).normalize();
    c.camera.position.copy(pos);
    c.yaw = Math.atan2(-dir.x, -dir.z);
    c.pitch = Math.asin(dir.y);
    c.dirty = true;
  };

  // Pasang renderer, scene, kamera & input sekali.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      setGlError(true);
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setClearColor(0xf8fafc, 1);
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    // HP: jari di kanvas hanya menggerakkan kamera; browser tidak ikut menggeser/memperbesar halaman (memutus gerakan).
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('data-testid', 'dwg3d-canvas');
    box.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 2000);
    camera.rotation.order = 'YXZ';
    const c = { renderer, scene, camera, yaw: 0, pitch: -0.5, keys: new Set<string>(), built: null as Built | null, grid: null as THREE.GridHelper | null, dirty: true, kit: null as RealKit | null, lawn: null as GrassLayer | null, photo: null as PhotoRender | null, stickMove: [0, 0] as [number, number], stickLook: [0, 0] as [number, number], sup: null as SuperKit | null, lampDark: new THREE.MeshBasicMaterial({ color: 0x64748b, side: THREE.DoubleSide, userData: { kit: true } }), cutFace: new THREE.MeshBasicMaterial({ color: 0xa8adb5, side: THREE.DoubleSide, userData: { kit: true } }), cutLine: new THREE.LineBasicMaterial({ color: 0x8b919b, userData: { kit: true } }), swRing: null as THREE.Group | null, flow: null as FlowLayer | null, flowRun: true, walk: null as { world: WalkWorld; foot: Foot } | null };
    ctx.current = c;
    if (liveCamOut.current)
      liveCamOut.current.current = {
        get: () => [camera.position.x, camera.position.y, camera.position.z, c.yaw, c.pitch],
        set: ([x, y, z, yaw, pitch]) => {
          if (c.walk) {
            c.walk = null;
            live.current.setWalk(false);
          }
          camera.position.set(x, y, z);
          c.yaw = yaw;
          c.pitch = pitch;
          c.dirty = true;
        },
      };
    resetCamera();

    const resize = () => {
      const w = Math.max(1, box.clientWidth);
      const h = Math.max(1, box.clientHeight);
      renderer.setSize(w, h, false);
      c.kit?.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      c.dirty = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    // --- Keyboard: WASD / Q / E (+ Shift). Ditangkap lebih dulu supaya pintasan editor 2D tidak ikut jalan.
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalKeys.open || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const k0 = e.key.toLowerCase();
      if (c.walk && k0 === 'escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        live.current.setWalk(false);
        return;
      }
      const k = (c.walk && ARROWS[k0]) || k0;
      if (MOVE_KEYS.has(k)) {
        c.keys.add(k);
        e.preventDefault();
        e.stopImmediatePropagation();
      } else if (k === 'shift') c.keys.add('shift');
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      c.keys.delete(ARROWS[k] ?? k);
      if (k === 'shift') c.keys.delete('shift');
    };
    const onBlur = () => c.keys.clear();
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);

    // --- Mouse / sentuh.
    const el = renderer.domElement;
    let look: { id: number; x: number; y: number } | null = null;
    let down: { x: number; y: number; t: number } | null = null;
    let drag: { x: number; y: number } | null = null;
    // Revisi 22 Des #2: HP — tekan & tahan membuka menu edit; ketukan singkat hanya untuk saklar, memasang dari kartu, dan instalasi di Mode MEP.
    let holdT = 0;
    let held = false;
    const stopHold = () => {
      window.clearTimeout(holdT);
      if (holdRef.current) holdRef.current.style.display = 'none';
    };
    const startHold = (x: number, y: number) => {
      stopHold();
      if (live.current.locked || live.current.flow || c.walk) return;
      const ring = holdRef.current;
      if (ring) {
        const r = box.getBoundingClientRect();
        const zx = r.width > 0 ? box.clientWidth / r.width : 1;
        ring.style.left = `${(x - r.left) * zx}px`;
        ring.style.top = `${(y - r.top) * zx}px`;
        ring.style.display = 'block';
      }
      holdT = window.setTimeout(() => {
        stopHold();
        down = null;
        held = true;
        try {
          navigator.vibrate?.(15);
        } catch {
          /* abaikan */
        }
        // Furniture: geser jari untuk memindahkan, lepas tanpa menggeser = buka pengaturannya.
        const [pid] = touches.keys();
        if (pid == null || !grabFurn(x, y, true, pid)) pick(x, y, true);
      }, HOLD_MS);
    };
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; mx: number; my: number } | null = null;
    const rotateBy = (dx: number, dy: number, k = 0.0045) => {
      c.yaw -= dx * k;
      c.pitch = Math.max(-1.55, Math.min(1.55, c.pitch - dy * k));
      c.dirty = true;
    };
    const onPointerDown = (e: PointerEvent) => {
      e.stopPropagation();
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 1) {
          down = { x: e.clientX, y: e.clientY, t: Date.now() };
          held = false;
          startHold(e.clientX, e.clientY);
        } else {
          down = null;
          stopHold();
          dropFurn(false);
        }
        el.setPointerCapture?.(e.pointerId);
        return;
      }
      if (e.button === 1 || e.button === 2) {
        e.preventDefault();
        look = { id: e.pointerId, x: e.clientX, y: e.clientY };
        el.setPointerCapture?.(e.pointerId);
        if (tipRef.current) tipRef.current.style.display = 'none';
      } else if (e.button === 0) {
        down = { x: e.clientX, y: e.clientY, t: Date.now() };
        // Mode Jalan: seret tombol kiri = menoleh.
        if (c.walk) {
          drag = { x: e.clientX, y: e.clientY };
          el.setPointerCapture?.(e.pointerId);
          return;
        }
        if (grabFurn(e.clientX, e.clientY, false, e.pointerId)) el.setPointerCapture?.(e.pointerId);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        const prev = touches.get(e.pointerId);
        if (!prev) return;
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (mv && mv.pid === e.pointerId) return moveFurn(e.clientX, e.clientY, false);
        if (touches.size === 1) {
          if (held) return;
          // Getaran jari selama menahan tidak memutar kamera.
          if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 8) return;
          if (down) {
            down = null;
            stopHold();
          }
          rotateBy(e.clientX - prev.x, e.clientY - prev.y, 0.006);
        } else if (touches.size === 2) {
          const [a, b] = [...touches.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          if (pinch) {
            const sp = speedOf();
            // Cubit = maju/mundur searah pandangan; geser 2 jari = geser kamera mendatar.
            moveLocal(0, 0, ((d - pinch.d) / 60) * sp * 0.25);
            moveFlat(-((mx - pinch.mx) / 80) * sp * 0.25, ((my - pinch.my) / 80) * sp * 0.25);
          }
          pinch = { d, mx, my };
        }
        return;
      }
      if (look && e.pointerId === look.id) {
        rotateBy(e.clientX - look.x, e.clientY - look.y);
        look = { id: look.id, x: e.clientX, y: e.clientY };
        return;
      }
      if (mv) {
        moveFurn(e.clientX, e.clientY, e.shiftKey);
        if (mv.moved) {
          down = null;
          return;
        }
      }
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down = null;
      if (drag) {
        if (!down) {
          rotateBy(e.clientX - drag.x, e.clientY - drag.y);
          drag = { x: e.clientX, y: e.clientY };
          el.style.cursor = 'grabbing';
        }
        return;
      }
      hover(e.clientX, e.clientY);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        touches.delete(e.pointerId);
        if (touches.size < 2) pinch = null;
        stopHold();
        if (mv && mv.pid === e.pointerId) {
          const { x0, y0 } = mv;
          const ok = e.type === 'pointerup';
          if (!dropFurn(ok) && ok) pick(x0, y0, true);
        }
        if (down && touches.size === 0 && e.type === 'pointerup') {
          if (c.walk) walkTap(e.clientX, e.clientY, true);
          else if (!tapSwitch(e.clientX, e.clientY, true) && tapPicks(e.clientX, e.clientY)) pick(e.clientX, e.clientY, true);
        }
        if (touches.size === 0) down = null;
        return;
      }
      if (mv && (e.button === 0 || e.type !== 'pointerup') && dropFurn(e.type === 'pointerup')) return;
      if (drag && (e.button === 0 || e.type !== 'pointerup')) {
        drag = null;
        el.style.cursor = 'default';
        if (down && c.walk && e.type === 'pointerup') walkTap(e.clientX, e.clientY, false);
        down = null;
        return;
      }
      if (look && e.pointerId === look.id) look = null;
      else if (down && e.button === 0 && !tapSwitch(e.clientX, e.clientY, false)) pick(e.clientX, e.clientY, false, e.shiftKey);
      down = null;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const sp = speedOf();
      const amt = -Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 100) * sp * 0.12;
      const f = new THREE.Vector3();
      if (c.walk) return walkBy(0, -Math.sign(e.deltaY) * Math.min(0.6, Math.abs(e.deltaY) / 200));
      camera.getWorldDirection(f);
      camera.position.addScaledVector(f, amt);
      c.dirty = true;
    };
    const onCtx = (e: Event) => e.preventDefault();
    // "Klik hantu" sesudah sentuhan dibatalkan supaya tidak jatuh ke kartu yang baru muncul di bawah jari.
    const onTouchEnd = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    const onLeave = () => {
      if (tipRef.current) tipRef.current.style.display = 'none';
    };
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerUp);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('contextmenu', onCtx);
    el.addEventListener('touchend', onTouchEnd, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('auxclick', onCtx);

    // Kecepatan gerak: makin tinggi kamera makin cepat (seperti kamera kota).
    function speedOf() {
      const g = live.current.level === 'GROUND' ? -0.5 : live.current.model.base.get(live.current.floor) ?? 0;
      const h = Math.abs(camera.position.y - g);
      return Math.max(3, Math.min(60, 3 + h * 0.9));
    }
    function moveFlat(dx: number, dz: number) {
      // dx: kanan (+), dz: maju (+) di bidang datar menurut arah pandang.
      const fw = new THREE.Vector3(-Math.sin(c.yaw), 0, -Math.cos(c.yaw));
      const rt = new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw));
      if (c.walk) return walkBy(dx, dz);
      camera.position.addScaledVector(fw, dz).addScaledVector(rt, dx);
      c.dirty = true;
    }
    /** Mode Jalan: kaki melangkah dx ke kanan & dz ke depan; mata menyusul di loop. */
    function walkBy(dx: number, dz: number) {
      const w = c.walk;
      if (!w) return;
      const [s, k] = [Math.sin(c.yaw), Math.cos(c.yaw)];
      const f = w.world.move(w.foot, dx * k - dz * s, -dx * s - dz * k);
      if (f === w.foot) return;
      w.foot = f;
      c.dirty = true;
      live.current.noteFoot(f);
    }
    /** Pijakan di titik layar ini: hanya sisi atas lantai, dak, anak tangga & tanah yang benar-benar terlihat. */
    function footAt(x: number, y: number): Foot | null {
      const w = c.walk;
      if (!w) return null;
      const r = el.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      // Kaca, railing & plafon dari atas ditembus; benda lain menghalangi.
      const parts = (c.built?.parts || []).filter((p) => p.mesh.userData.shown && p.it.kind !== 'GLASS' && p.it.kind !== 'RAIL' && p.it.kind !== 'PIPE' && p.it.kind !== 'CABLE' && p.it.mep !== 'SHELL');
      const h = ray.intersectObjects(parts.map((p) => p.mesh), false)[0];
      const { origin: o, direction: d } = ray.ray;
      // Tanah: bidang datar / landai (dua putaran cukup untuk kelandaian kecil).
      const gz = groundZ(live.current.model);
      let t = Infinity;
      if (d.y < -1e-3) {
        t = (gz(o.x, o.z) - o.y) / d.y;
        for (let i = 0; i < 6; i++) t = (gz(o.x + d.x * t, o.z + d.z * t) - o.y) / d.y;
      }
      if (h && h.distance < t) {
        const it = parts.find((p) => p.mesh === h.object)!.it;
        const k = walkKind(it, new Set());
        const n = h.face?.normal;
        if ((k !== 'SLAB' && k !== 'STEP' && k !== 'LAND') || !n || Math.abs(n.y) < 0.7 || d.y >= 0) return null;
        return w.world.place(h.point.x, h.point.z, h.point.y);
      }
      return t > 0 && t < 200 ? w.world.place(o.x + d.x * t, o.z + d.z * t, o.y + d.y * t) : null;
    }
    /** Ketuk / klik saat berjalan: saklar & kran tetap berfungsi, selain itu pindah ke titik itu. */
    function walkTap(x: number, y: number, touch: boolean) {
      const tap = !!hitAt(x, y, touch)?.tap;
      if (tapSwitch(x, y, touch) || tap) return;
      const f = footAt(x, y);
      if (!f) return live.current.flash('Klik lantai, tanah, atau anak tangga');
      c.walk!.foot = f;
      c.dirty = true;
      live.current.noteFoot(f);
    }
    function moveLocal(dx: number, dy: number, dz: number) {
      if (c.walk) return walkBy(dx, dz);
      const f = new THREE.Vector3();
      camera.getWorldDirection(f);
      camera.position.addScaledVector(f, dz);
      camera.position.y += dy;
      if (dx) moveFlat(dx, 0);
      c.dirty = true;
    }

    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    /** Revisi 3D 17 Des: yang terkena klik — lantai ruangan, atau kusen/daun/kaca pintu/jendela (yang terdekat). */
    /** Filter Struktur aktif: kolom, balok & sloof yang filternya menyala bisa diklik untuk melihat info besinya. */
    const structOf = (it: Item3): boolean => {
      const h = live.current.show;
      if (!h || !live.current.onPickOpening) return false;
      if (h.frame) return it.kind === 'COLUMN' || it.kind === 'BEAM' || (it.kind === 'SLOOF' && it.gsub === 'SLOOF');
      if (it.kind === 'COLUMN') return !!(h.besi || h.kolom);
      if (it.kind === 'SLOOF') return it.gsub === 'SLOOF' && !!(h.besi || h.sloof);
      return it.kind === 'BEAM' && !!(h.besi || (it.hang ? h.gantung : it.sub === 'BALOK' ? h.balok : h.ring));
    };
    function hitAt(x: number, y: number, furn = false): { room?: string; op?: string; floor?: number; tap?: string; at?: [number, number, number]; furn?: string } | null {
      const r = el.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const beton = (c.built?.parts || []).filter((p) => p.edges.visible && structOf(p.it));
      const bm = beton.map((p) => p.mesh);
      let bh = bm.length ? ray.intersectObjects(bm, false)[0] : undefined;
      // Kolom & balok terlihat tipis dari jauh: dicoba juga beberapa piksel di sekitarnya.
      for (let i = 0; bm.length && !bh && i < 8; i++) {
        const [t, R] = [(i * Math.PI) / 4, furn ? 14 : 6];
        ndc.set(((x + R * Math.cos(t) - r.left) / r.width) * 2 - 1, -((y + R * Math.sin(t) - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        bh = ray.intersectObjects(bm, false)[0];
      }
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const bp = bh && beton.find((p) => p.mesh === bh.object);
      const el3 = bp && rebarAt3(live.current.site, bp.it, [bh!.point.x, bh!.point.z, bh!.point.y]);
      if (live.current.show?.besi || live.current.show?.frame) return el3 ? { op: `struct:${el3.key}`, floor: bp!.it.floor } : null;
      const meshes = (c.built?.parts || [])
        .filter((p) => p.it.mep !== 'SHELL')
        .filter((p) => (p.it.furn && p.mesh.userData.shown && !live.current.lockRooms) || (p.it.kind === 'FLOOR' && p.mesh.visible) || (p.it.kind === 'ELEC' && p.edges.visible) || ((p.it.op || p.it.kind === 'LAMP' || p.it.kind === 'LISP' || p.it.kind === 'ROSTER' || p.it.arch || p.it.bath || p.it.tank || ((p.it.stair || p.it.mezz) && !live.current.lockRooms) || p.it.land || p.it.cant || p.it.pk) && p.edges.visible && (!!live.current.onPickOpening || live.current.flow)))
        .map((p) => p.mesh);
      const all = ray.intersectObjects(meshes, false);
      let hit = all[0];
      // Perabot di balik dinding tidak ikut terkena.
      if (hit?.object.userData.furn && !hit.object.userData.pk && walled(hit.distance)) hit = all.find((q) => !q.object.userData.furn) as typeof hit;
      // Filter Pemipaan aktif: pipa di dalam pembungkus tetap bisa diklik menembus pembungkusnya.
      if (String(hit?.object.userData.pk ?? '').startsWith('net:B|')) hit = all.find((q) => q.distance < hit.distance + 0.8 && /^net:[RMVCK]\|/.test(String(q.object.userData.pk ?? ''))) ?? hit;
      // Pipa & tuas kecil: dicoba juga beberapa piksel di sekitarnya.
      if (!hit?.object.userData.op) {
        // Di Mode MEP lampu & saklar juga: dari luar rumah gambarnya hanya beberapa piksel.
        const small = meshes.filter((m) => m.userData.pk || (live.current.show?.mep && /^(lamp|elec):/.test(String(m.userData.op ?? ''))));
        const R = furn ? 14 : 6;
        for (let i = 0; small.length && i < 8; i++) {
          const t = (i * Math.PI) / 4;
          ndc.set(((x + R * Math.cos(t) - r.left) / r.width) * 2 - 1, -((y + R * Math.sin(t) - r.top) / r.height) * 2 + 1);
          ray.setFromCamera(ndc, camera);
          const h = ray.intersectObjects(small, false)[0];
          if (h && (!hit || h.distance < hit.distance + 0.3)) {
            hit = h;
            break;
          }
        }
      }
      if (el3 && (!hit || hit.object.userData.roomId || bh!.distance < hit.distance)) return { op: `struct:${el3.key}`, floor: bp.it.floor };
      if (!hit) return null;
      const u = hit.object.userData as { roomId?: string; op?: string; floor?: number; furn?: string; pk?: string; tap?: string };
      if (u.pk) return { op: u.pk, floor: u.floor, at: [hit.point.x, hit.point.z, hit.point.y], ...(u.tap ? { tap: u.tap } : {}), ...(u.furn ? { furn: u.furn } : {}) };
      if (u.furn) return { op: `furn:${u.furn}`, floor: u.floor, at: [hit.point.x, hit.point.z, hit.point.y], furn: u.furn };
      return u.op ? { op: u.op, floor: u.floor } : u.roomId ? { room: u.roomId } : null;
    }
    /** Ada dinding yang tampil di depan jarak ini, di sinar terakhir. */
    function walled(dist: number): boolean {
      const walls = (c.built?.parts || []).filter((p) => p.it.kind === 'WALL' && p.mesh.userData.shown && p.edges.visible).map((p) => p.mesh);
      const w = ray.intersectObjects(walls, false)[0];
      return !!w && w.distance < dist - 0.15;
    }

    // --- Seret furniture: mouse langsung, HP sesudah ditahan.
    type FurnObjs = { id: string; built: Built | null; objs: { o: THREE.Object3D; m: THREE.Matrix4; auto: boolean }[] };
    type FurnDrag = { f: RabFurniture; cur: RabFurniture; pid: number; x0: number; y0: number; moved: boolean; z: number; from: [number, number]; pos: ReturnType<typeof layoutSite>; live: FurnObjs; box: THREE.LineSegments };
    let mv: FurnDrag | null = null;
    /** Titik di bidang datar setinggi z di bawah kursor. */
    function planeAt(x: number, y: number, z: number): [number, number] | null {
      const r = el.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const { origin: o, direction: q } = ray.ray;
      const t = Math.abs(q.y) < 1e-4 ? -1 : (z - o.y) / q.y;
      return t > 0 && t < 80 ? [o.x + q.x * t, o.z + q.z * t] : null;
    }
    /** Semua gambar satu benda beserta letak aslinya. */
    function furnObjs(id: string): FurnObjs {
      const all = [...(c.built?.parts || []).filter((p) => p.it.furn?.id === id).flatMap((p) => [p.mesh, p.edges] as THREE.Object3D[]), ...(c.sup?.group.children.filter((o) => o.userData.furn === id) ?? [])];
      return {
        id,
        built: c.built,
        objs: all.map((o) => {
          if (o.matrixAutoUpdate) o.updateMatrix();
          return { o, m: o.matrix.clone(), auto: o.matrixAutoUpdate };
        }),
      };
    }
    /** Pindahkan / putar gambarnya sementara, dari f ke cur. Model yang baru dibangun ulang di tengah seretan ikut dipindah. */
    function poseFurn(v: FurnObjs, f: RabFurniture, cur: RabFurniture, up: number): FurnObjs {
      const n = v.built === c.built ? v : furnObjs(v.id);
      const rot = (a?: number) => (-(Number(a) || 0) * Math.PI) / 180;
      const M = new THREE.Matrix4().makeTranslation(cur.x, up, cur.y).multiply(new THREE.Matrix4().makeRotationY(rot(cur.rot) - rot(f.rot))).multiply(new THREE.Matrix4().makeTranslation(-f.x, 0, -f.y));
      for (const q of n.objs) {
        q.o.matrixAutoUpdate = false;
        q.o.matrix.multiplyMatrices(M, q.m);
        q.o.matrixWorldNeedsUpdate = true;
      }
      c.dirty = true;
      return n;
    }
    function restFurn(v: FurnObjs) {
      for (const q of v.objs) {
        q.o.matrix.copy(q.m);
        q.o.matrixAutoUpdate = q.auto;
        q.o.matrixWorldNeedsUpdate = true;
      }
      c.dirty = true;
    }
    let turning: FurnObjs | null = null;
    furnPose.current = {
      z0: (id) => (c.built?.parts || []).find((p) => p.it.furn?.id === id)?.it.furn?.z0 ?? 0,
      turn: (id, a) => {
        const f = live.current.site.furniture?.find((q) => q.id === id);
        if (a == null || !f) {
          if (turning) restFurn(turning);
          turning = null;
        } else turning = poseFurn(turning?.id === id ? turning : furnObjs(id), f, { ...f, rot: a }, 0);
      },
    };
    function grabFurn(x: number, y: number, touch: boolean, pid: number): boolean {
      const L = live.current;
      if (mv || L.locked || L.flow || !L.onMoveFurn || L.lockRooms || L.placing || c.photo) return false;
      const h = hitAt(x, y, touch);
      const f = h?.furn && L.site.furniture?.find((q) => q.id === h.furn);
      if (!f || !h?.at) return false;
      const r = el.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (walled(ray.ray.origin.distanceTo(new THREE.Vector3(h.at[0], h.at[2], h.at[1])))) return false;
      const parts = (c.built?.parts || []).filter((p) => p.it.furn?.id === f.id);
      const z0 = parts[0]?.it.furn?.z0 ?? 0;
      // Setinggi titik yang dipegang; bila hampir sejajar mata, dipakai muka lantai supaya tidak melompat jauh.
      const z = Math.abs(camera.position.y - h.at[2]) < 0.6 ? z0 : h.at[2];
      const from = planeAt(x, y, z);
      if (!from) return false;
      const bb = new THREE.Box3();
      for (const p of parts) bb.expandByObject(p.mesh);
      const { w, l } = furnSize(f);
      const [y0, y1] = bb.isEmpty() ? [z0, z0 + 0.8] : [bb.min.y, bb.max.y];
      const g = new THREE.BoxGeometry(w, Math.max(0.05, y1 - y0), l);
      const box = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0x2563eb, depthTest: false, transparent: true }));
      g.dispose();
      box.renderOrder = 6;
      box.position.y = (y0 + y1) / 2;
      mv = { f, cur: f, pid, x0: x, y0: y, moved: false, z, from, pos: layoutSite(L.site), live: furnObjs(f.id), box };
      return true;
    }
    function moveFurn(x: number, y: number, free: boolean) {
      const d = mv!;
      if (!d.moved) {
        if (Math.hypot(x - d.x0, y - d.y0) <= 6) return;
        d.moved = true;
        scene.add(d.box);
        live.current.setStepPop(null);
        live.current.setRoomPop(null);
        if (tipRef.current) tipRef.current.style.display = 'none';
        el.style.cursor = 'grabbing';
      }
      const p = planeAt(x, y, d.z);
      if (!p) return;
      const k = free ? 100 : 20;
      const rd = (v: number) => Math.round(v * k) / k;
      const s = live.current.site;
      d.cur = snapFixture(s, { ...d.f, x: rd(d.f.x + p[0] - d.from[0]), y: rd(d.f.y + p[1] - d.from[1]) }, d.pos, fixtureTol(d.f.kind));
      const fl = d.f.floor ?? 1;
      const up = PIPE_FURN.includes(d.f.kind) ? 0 : mezzLift(s, fl, d.cur.x, d.cur.y) - mezzLift(s, fl, d.f.x, d.f.y);
      d.live = poseFurn(d.live, d.f, d.cur, up);
      const h0 = (d.box.userData.y ??= d.box.position.y) as number;
      d.box.position.set(d.cur.x, h0 + up, d.cur.y);
      d.box.rotation.y = (-(Number(d.cur.rot) || 0) * Math.PI) / 180;
      c.dirty = true;
    }
    /** Selesai (save) atau batal; true bila memang diseret. */
    function dropFurn(save: boolean): boolean {
      const d = mv;
      if (!d) return false;
      mv = null;
      scene.remove(d.box);
      d.box.geometry.dispose();
      (d.box.material as THREE.Material).dispose();
      el.style.cursor = 'default';
      c.dirty = true;
      const same = d.cur.x === d.f.x && d.cur.y === d.f.y && (Number(d.cur.rot) || 0) === (Number(d.f.rot) || 0);
      if (save && !same) live.current.onMoveFurn?.(d.cur);
      else restFurn(d.live);
      return d.moved;
    }
    /** Dinding, bukaan, atau lantai terdekat yang terlihat di titik ini (atap & plafon ditembus). */
    function wallHit(x: number, y: number): { x: number; y: number; floor?: number } | null {
      const r = el.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const parts = (c.built?.parts || []).filter((p) => p.mesh.userData.shown && p.edges.visible && !p.it.plotPart && (p.it.kind === 'WALL' || p.it.kind === 'FLOOR' || !!p.it.op));
      const hit = ray.intersectObjects(parts.map((p) => p.mesh), false)[0];
      const f = hit && parts.find((p) => p.mesh === hit.object)?.it.floor;
      if (!hit) return null;
      // Sedikit ke arah kamera: dinding bersama menjadi milik ruangan yang sedang dilihat.
      const q = hit.point.addScaledVector(ray.ray.direction, -0.01);
      return { x: q.x, y: q.z, ...(f != null && live.current.model.base.has(f) ? { floor: f } : {}) };
    }
    if (hitOut.current) hitOut.current.current = wallHit;
    function floorHit(x: number, y: number): string | null {
      return hitAt(x, y)?.room ?? null;
    }
    /** Saklar di titik ini; jari diberi toleransi 26 px karena saklar kecil, asal tidak terhalang dinding. */
    function switchAt(x: number, y: number, touch: boolean): { id: string; floor: number } | null {
      const h = hitAt(x, y);
      const own = h?.op?.startsWith('elec:') ? h.op.slice(5) : null;
      if (own && live.current.switches.has(own)) return { id: own, floor: h!.floor! };
      if (!touch || (h?.op && !h.op.startsWith('elec:'))) return null;
      const r = el.getBoundingClientRect();
      const shown = new Set((c.built?.parts || []).filter((p) => p.it.kind === 'ELEC' && p.edges.visible).map((p) => p.it.elec));
      const walls = (c.built?.parts || []).filter((p) => p.it.kind === 'WALL' && p.edges.visible).map((p) => p.mesh);
      let best: { id: string; floor: number } | null = null;
      let bd = 26;
      const v = new THREE.Vector3();
      for (const [id, s] of live.current.switches) {
        if (!shown.has(id)) continue;
        v.set(s.p.x + s.p.n[0] * 0.03, s.p.z, s.p.y + s.p.n[1] * 0.03);
        const to = v.clone().sub(camera.position);
        const far = to.length();
        v.project(camera);
        if (v.z > 1 || far > 25) continue;
        const d = Math.hypot(r.left + ((v.x + 1) / 2) * r.width - x, r.top + ((1 - v.y) / 2) * r.height - y);
        if (d >= bd) continue;
        ray.set(camera.position, to.normalize());
        ray.far = far - 0.01;
        const blocked = ray.intersectObjects(walls, false).length > 0;
        ray.far = Infinity;
        if (blocked) continue;
        bd = d;
        best = { id, floor: s.p.floor };
      }
      return best;
    }
    /** Rumah MCB / meteran di titik ini saat Lihat aliran. Dari jauh kotaknya kecil, jadi beberapa piksel di sekitarnya ikut. */
    function boxAt(x: number, y: number, touch: boolean): string | null {
      const op = hitAt(x, y)?.op;
      const is = (id: string) => /^(PANEL|METER)$/.test(live.current.switches.get(id)?.p.d.kind ?? '');
      if (op?.startsWith('elec:') && is(op.slice(5))) return op.slice(5);
      if (op && !op.startsWith('cab:')) return null;
      const r = el.getBoundingClientRect();
      let best: string | null = null;
      let bd = touch ? 24 : 9;
      const v = new THREE.Vector3();
      for (const [id, s] of live.current.switches) {
        if (!is(id)) continue;
        v.set(s.p.x, s.p.z, s.p.y).project(camera);
        if (v.z > 1) continue;
        const d = Math.hypot(r.left + ((v.x + 1) / 2) * r.width - x, r.top + ((1 - v.y) / 2) * r.height - y);
        if (d < bd) [bd, best] = [d, id];
      }
      return best;
    }
    /** Ketuk saklar → tombol-tombolnya muncul melayang. Ketuk tempat lain → tombol saklar ditutup. */
    function tapSwitch(x: number, y: number, touch: boolean): boolean {
      // Sedang memasang dari kartu: klik selalu berarti pasang.
      if (live.current.placing && !live.current.locked) return false;
      if (live.current.flow) {
        // Rumah MCB & meteran membuka tuasnya; benda lain disorot jalurnya.
        const box = boxAt(x, y, touch);
        live.current.setSwPop(box);
        const h = box ? null : hitAt(x, y, touch);
        // Isian benda sebelumnya ditutup, supaya tombol Atur di panel aliran tidak tertutup.
        onFlowRef.current?.();
        live.current.pickFlow(h?.op ?? null, h?.floor != null ? { floor: h.floor, at: h.at } : null);
        c.dirty = true;
        return true;
      }
      // Kran & ball valve: tuasnya berputar buka / tutup; klik mouse sekaligus memilihnya.
      const tap = hitAt(x, y, touch)?.tap;
      if (tap) {
        if (!tapFlip.current.delete(tap)) tapFlip.current.add(tap);
        c.dirty = true;
        live.current.setSwPop(null);
        return false;
      }
      const s = switchAt(x, y, touch);
      live.current.setSwPop(s?.id ?? null);
      if (s && live.current.switches.get(s.id)?.p.d.kind === 'METER') live.current.toggleMain(s.id);
      if (s) {
        live.current.setRoomPop(null);
        live.current.setStepPop(null);
      }
      c.dirty = true;
      return !!s;
    }
    /** HP: ketukan singkat cukup (tanpa menahan) untuk memasang dari kartu dan untuk memilih instalasi di Mode MEP. */
    function tapPicks(x: number, y: number): boolean {
      if (live.current.locked) return false;
      return !!live.current.placing || (!!live.current.show?.mep && /^(net|fix|cab|tank|lamp|elec):/.test(hitAt(x, y, true)?.op ?? ''));
    }
    function pick(x: number, y: number, touch = false, multi = false) {
      if (tipRef.current) tipRef.current.style.display = 'none';
      if (live.current.locked) return;
      if (live.current.placing) {
        const w = (live.current.placing.at ?? wallHit)(x, y);
        if (w) live.current.placing.onPlace(w);
        return;
      }
      const sw = touch ? switchAt(x, y, true) : null;
      const h = sw ? { op: `elec:${sw.id}`, floor: sw.floor } : hitAt(x, y, touch);
      live.current.setSwPop(null);
      const r = box!.getBoundingClientRect();
      const zx = r.width > 0 ? box!.clientWidth / r.width : 1;
      // Furniture: muncul tombol Putar & Edit. Alat sanitair sekaligus tetap terpilih seperti biasa.
      const fu = !!h?.op?.startsWith('furn:');
      if (fu && live.current.lockRooms) return;
      const fk = h?.op?.startsWith('fix:F|') && !live.current.lockRooms ? `furn:${h.op.slice(6)}` : null;
      live.current.setStepPop(h?.op && (fu || fk || /^(stair|mezz):/.test(h.op)) ? { key: fk ?? h.op, x: (x - r.left) * zx, y: (y - r.top) * zx } : null);
      if (h?.op && h.floor != null) {
        live.current.setRoomPop(null);
        if (fu) return live.current.onPickRoom(null);
        live.current.onPickOpening?.(h.op, h.floor, multi, 'at' in h ? h.at : undefined);
        return;
      }
      const room = h && 'room' in h ? h.room : undefined;
      if (room && live.current.lockRooms) return;
      live.current.onPickRoom(room ?? null);
      // Revisi 20 Des: tidak langsung membuka Edit Ruangan — munculkan tombol Edit Ruangan & Informasi di titik klik.
      live.current.setRoomPop(room ? { id: room, x: (x - r.left) * zx, y: (y - r.top) * zx, info: false } : null);
    }
    /** Tombol saklar mengikuti saklarnya & miring menurut arah pandang ke dinding. */
    function placeSwitch() {
      const s = live.current.swPop ? live.current.switches.get(live.current.swPop) : undefined;
      if (!s || !swRef.current) return;
      const { p } = s;
      const v = new THREE.Vector3(p.x, p.z + p.h / 2, p.y);
      const [dx, dy, dz] = [camera.position.x - p.x, camera.position.y - p.z, camera.position.z - p.y];
      const front = dx * p.n[0] + dz * p.n[1];
      v.project(camera);
      if (v.z > 1 || v.z < -1) return swRef.current.place(null);
      const lim = (a: number, m: number) => Math.max(-m, Math.min(m, (a * 180) / Math.PI));
      swRef.current.place({
        x: ((v.x + 1) / 2) * box!.clientWidth,
        y: ((1 - v.y) / 2) * box!.clientHeight,
        ry: lim(-Math.atan2(dx * p.n[1] - dz * p.n[0], Math.max(0.01, front)), 38),
        rx: lim(-Math.atan2(dy, Math.hypot(dx, dz)), 28),
        w: box!.clientWidth,
        h: box!.clientHeight,
      });
    }
    let hoverRaf = 0;
    function hover(x: number, y: number) {
      if (hoverRaf) return;
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = 0;
        const tip = tipRef.current;
        if (!tip) return;
        if (live.current.placing && !live.current.locked) {
          tip.style.display = 'none';
          el.style.cursor = 'copy';
          live.current.placing.onAim((live.current.placing.at ?? wallHit)(x, y));
          return;
        }
        if (c.walk) {
          tip.style.display = 'none';
          el.style.cursor = footAt(x, y) ? 'pointer' : 'grab';
          return;
        }
        if (live.current.flow) {
          const bx = boxAt(x, y, false);
          const on = !!bx || !!hitAt(x, y)?.op;
          tip.style.display = on ? 'block' : 'none';
          el.style.cursor = on ? 'pointer' : 'default';
          if (!on) return;
          const r = box!.getBoundingClientRect();
          tip.textContent = bx ? `Klik untuk mematikan atau menyalakan ${live.current.switches.get(bx)?.p.d.kind === 'METER' ? 'listrik rumah' : 'MCB'}` : 'Klik untuk melihat jalurnya saja';
          tip.style.left = `${x - r.left + 14}px`;
          tip.style.top = `${y - r.top + 14}px`;
          return;
        }
        const h = live.current.locked ? null : hitAt(x, y);
        const id = h?.room ?? null;
        const ob = h?.op ? live.current.model.openings?.find((o) => o.key === h.op) : null;
        const se = h?.op?.startsWith('struct:') ? rebarEl(live.current.site, h.op.slice(7)) : null;
        const sp = stepPart(live.current.site, h?.op);
        const lb = sp ?? (se ? { name: elTitle(live.current.site, se) } : id ? live.current.model.labels.find((l) => l.roomId === id) : ob ? { name: ob.label } : h?.op && /^cab:/.test(h.op) ? { name: 'Kabel listrik' } : h?.op && /^(net|fix):/.test(h.op) ? { name: h.op.startsWith('net:V|') ? 'Ball valve' : h.op.startsWith('net:K|') ? 'Sudut pipa' : h.op.startsWith('net:B|') ? 'Pembungkus pipa' : h.op.startsWith('net:') ? 'Pipa' : 'Alat pemipaan' } : null);
        if (!lb) {
          tip.style.display = 'none';
          el.style.cursor = 'default';
          return;
        }
        const r = box!.getBoundingClientRect();
        tip.textContent = `${lb.name} · klik untuk ${h?.tap ? 'putar buka/tutup & atur' : ob || sp ? 'edit' : se ? 'info besi' : 'pilih'}${h?.furn && live.current.onMoveFurn ? ', seret untuk memindahkan' : ''}`;
        tip.style.display = 'block';
        tip.style.left = `${x - r.left + 14}px`;
        tip.style.top = `${y - r.top + 14}px`;
        el.style.cursor = h?.furn && live.current.onMoveFurn ? 'grab' : 'pointer';
      });
    }

    // --- Loop animasi.
    let raf = 0;
    let last = performance.now();
    let shotTick = 0;
    let flowAcc = 0;
    const fwd = new THREE.Vector3();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (c.keys.size) {
        const sp = (c.walk ? (c.keys.has('shift') ? RUN_SPEED : WALK_SPEED) : speedOf() * (c.keys.has('shift') ? 3 : 1)) * dt;
        let dx = 0;
        let dz = 0;
        let dy = 0;
        if (c.keys.has('w')) dz += 1;
        if (c.keys.has('s')) dz -= 1;
        if (c.keys.has('d')) dx += 1;
        if (c.keys.has('a')) dx -= 1;
        if (c.keys.has('e')) dy += 1;
        if (c.keys.has('q')) dy -= 1;
        if (dx || dz) moveFlat(dx * sp, dz * sp);
        if (dy && !c.walk) {
          camera.position.y += dy * sp;
          c.dirty = true;
        }
      }
      // Revisi 20 Des: analog kanan = gerak (seperti WASD), analog kiri = putar/tilting kamera.
      if (c.stickMove[0] || c.stickMove[1]) {
        const sp = (c.walk ? WALK_SPEED * 1.25 : speedOf()) * dt;
        moveFlat(c.stickMove[0] * sp, c.stickMove[1] * sp);
      }
      if (c.stickLook[0] || c.stickLook[1]) {
        c.yaw -= c.stickLook[0] * 1.9 * dt;
        c.pitch = Math.max(-1.55, Math.min(1.55, c.pitch + c.stickLook[1] * 1.3 * dt));
        c.dirty = true;
      }
      // Mode Jalan: mata menyusul kaki dengan halus, termasuk naik turun anak tangga.
      if (c.walk) {
        const { x, y, z } = c.walk.foot;
        const p = camera.position;
        const to = new THREE.Vector3(x, z + WALK_EYE, y);
        if (!p.equals(to)) {
          const far = Math.hypot(p.x - x, p.z - y);
          const k = far > 0.5 ? 1 - Math.exp(-9 * dt) : 1 - Math.exp(-22 * dt);
          p.x += (x - p.x) * k;
          p.z += (y - p.z) * k;
          p.y += (to.y - p.y) * (1 - Math.exp(-(far > 0.5 ? 9 : 12) * dt));
          if (p.distanceTo(to) < 0.002) p.copy(to);
          c.dirty = true;
        }
      }
      camera.rotation.set(c.pitch, c.yaw, 0);
      // Revisi 3D 17 Des: animasi buka/tutup pintu (putar di engsel / geser) menurut mode Pintu & jarak kamera.
      if (c.built && !c.photo) {
        const dm = live.current.doorMode;
        for (const d of c.built.doors) {
          const vis = d.parts.some((p) => p.edges.visible);
          const want = d.tap ? (tapFlip.current.has(d.key.slice(4)) ? 1 : 0) : dm === 'OPEN' ? 1 : dm === 'CLOSED' || !vis ? 0 : camera.position.distanceTo(d.at) < DOOR_NEAR ? 1 : 0;
          const p0 = doorP.current.get(d.key) ?? 0;
          if (p0 === want) continue;
          const p1 = want > p0 ? Math.min(1, p0 + dt * (d.tap ? 3 : 1.4)) : Math.max(0, p0 - dt * (d.tap ? 3 : 1.4));
          doorP.current.set(d.key, p1);
          setDoor(d, p1);
          c.dirty = true;
        }
      }
      // Kamera tidak menembus tanah (tetap bisa setinggi mata di dalam ruangan lantai dasar).
      const minY = live.current.level === 'GROUND' ? -8 : MIN_Y;
      if (!c.walk && camera.position.y < minY) camera.position.y = minY;
      // Render Foto: hitung sampel path tracing; kamera bergerak = batal, kembali ke tampilan real time.
      if (c.photo) {
        camera.updateMatrixWorld();
        if (c.photo.moved()) {
          c.photo.dispose();
          c.photo = null;
          c.dirty = true;
          live.current.setShot(null);
        } else {
          const ph = c.photo;
          if (!ph.done && ph.samples >= 0) {
            ph.step();
            if (++shotTick % 8 === 0 || ph.done) live.current.setShot({ samples: ph.samples, target: ph.target, preparing: false });
          }
          return;
        }
      }
      // Revisi 22 Des #2: lampu yang disaklar redup/menyala bertahap.
      if (c.kit?.stepLamps(dt)) c.dirty = true;
      if (c.kit && !c.photo && (live.current.render === 'REAL' || live.current.render === 'SUPER') && c.kit.stepIndoor(dt, camera.position, live.current.level !== 'ALL' || live.current.wallMode !== 'UP' || live.current.roofMode === 'FRAME', live.current.level === 'FLOOR' ? (live.current.model.base.get(live.current.floor) ?? 0) + (live.current.model.height.get(live.current.floor) ?? 3) : Infinity)) c.dirty = true;
      // Lihat aliran: paling banyak 30 gambar per detik. Kamera diam = hanya garisnya yang maju, tanpa menghitung ulang yang lain.
      if (c.flow) {
        flowAcc += dt;
        if (c.dirty || (c.flowRun && flowAcc >= 0.03)) {
          if (c.flowRun) c.flow.step(flowAcc);
          c.flow.fit(camera, box!.clientHeight);
          flowAcc = 0;
          if (!c.dirty) renderer.render(scene, camera);
        }
      }
      if (c.dirty) {
        c.dirty = false;
        camera.updateMatrixWorld();
        applyCut();
        if ((live.current.render === 'REAL' || live.current.render === 'SUPER') && c.kit) c.kit.render(scene, camera, doorP.current);
        else renderer.render(scene, camera);
        placeLabels();
        placeDots();
        placeSwitch();
        const view: WallCam = {
          eye: [camera.position.x, camera.position.z, camera.position.y],
          project: (x, y, z) => {
            const v = new THREE.Vector3(x, z, y).project(camera);
            return v.z > 1 || v.z < -1 ? null : [((v.x + 1) / 2) * box!.clientWidth, ((1 - v.y) / 2) * box!.clientHeight];
          },
          ray: (px, py) => {
            const r = el.getBoundingClientRect();
            ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
            ray.setFromCamera(ndc, camera);
            const { origin: o, direction: d } = ray.ray;
            return { o: [o.x, o.z, o.y], d: [d.x, d.z, d.y] };
          },
        };
        wallRef.current?.place(view);
        lispRef.current?.place(view);
        rosterRef.current?.place(view);
        cantRef.current?.place(view);
        cornerRef.current?.place(view);
        archRef.current?.place(view);
        bathRef.current?.place(view);
        tankRef.current?.place(view);
        mezzRef.current?.place(view);
        landRef.current?.place(view);
        furnRef.current?.place(view);
        pipeRef.current?.place(view);
        tplRef.current?.place(view);
        if (camOut.current) camOut.current.current = view;
      }
    };
    raf = requestAnimationFrame(tick);

    /** Daun pintu pada progres p (dihaluskan). */
    function setDoor(d: Built['doors'][number], p: number) {
      const e = p * p * (3 - 2 * p);
      const m = new THREE.Matrix4();
      for (const q of d.parts) {
        doorMatrix(q.it.anim!, e, m);
        for (const o of [q.mesh, q.edges]) {
          o.matrix.copy(m);
          o.matrixWorldNeedsUpdate = true;
        }
      }
    }
    (c as unknown as { setDoor: typeof setDoor }).setDoor = setDoor;
    /** Filter Potong: pilih varian dinding (penuh / rendah) per garis dinding menurut posisi kamera. */
    function applyCut() {
      const b = c.built;
      if (!b) return;
      const { wallMode: wm, model: m, floor: fl, level: lv } = live.current;
      const low0 = lowestOf(m);
      const fh = lv === 'ALL';
      const cut = new Set<string>();
      if (wm === 'CUT') {
        camera.getWorldDirection(fwd);
        const gy = m.base.get(fl) ?? 0;
        const cam: Pt = [camera.position.x, camera.position.z];
        let tgt: Pt;
        if (fwd.y < -0.05) {
          const k = Math.min(200, (camera.position.y - gy) / -fwd.y);
          tgt = [camera.position.x + fwd.x * k, camera.position.z + fwd.z * k];
        } else tgt = [camera.position.x + fwd.x * 15, camera.position.z + fwd.z * 15];
        if (lv !== 'GROUND') for (const w of m.walls) if ((fh || w.floor <= fl) && wallCut(w, cam, tgt)) cut.add(w.key);
      }
      for (const p of b.parts) {
        // Revisi 3D 17 Des: mode Rendah — balok & kolom lantai teratas yang tampil ikut disembunyikan (tidak melayang).
        if (p.it.kind === 'BEAM' || p.it.kind === 'CEIL' || (p.it.kind === 'COLUMN' && p.it.floor !== GROUND)) {
          const topF = lv === 'ALL' ? Math.max(...m.base.keys()) : fl;
          const vis = visOf(p.it, lv, fl, low0, live.current.show) === 1 && !(wm === 'DOWN' && p.it.floor === topF);
          p.mesh.visible = vis && live.current.render !== 'WIRE';
          // Revisi 20 Des: mode Dicat — struktur tertutup cat; di Hidden Line hanya sudut luarnya yang bergaris (dwg3dEdges).
          p.edges.visible = vis && !(live.current.paint && live.current.render !== 'WIRE' && live.current.render !== 'HIDDEN' && p.it.floor !== GROUND);
          continue;
        }
        if (!p.it.wallKey) continue;
        const vis = visOf(p.it, lv, fl, low0, live.current.show) === 1 && (wm === 'DOWN' ? !!p.it.low : wm === 'UP' ? !p.it.low : cut.has(p.it.wallKey!) === !!p.it.low);
        p.mesh.visible = vis && live.current.render !== 'WIRE';
        p.edges.visible = vis;
      }
    }
    /** Label nama ruangan lantai teratas yang tampil, mengikuti proyeksi kamera. */
    function placeLabels() {
      const host = labelsRef.current;
      if (!host) return;
      const { model: m, floor: fl, level: lv } = live.current;
      const top = lv === 'ALL' ? Math.max(...m.base.keys()) : lv === 'GROUND' ? -Infinity : fl;
      const w = box!.clientWidth;
      const h = box!.clientHeight;
      const v = new THREE.Vector3();
      for (const node of Array.from(host.children) as HTMLElement[]) {
        const lb = m.labels.find((l) => l.roomId === node.dataset.room);
        if (!lb || lb.floor !== top) {
          node.style.display = 'none';
          continue;
        }
        v.set(lb.at[0], lb.at[2], lb.at[1]);
        const d = v.distanceTo(camera.position);
        v.project(camera);
        if (v.z > 1 || v.z < -1 || d > 120) {
          node.style.display = 'none';
          continue;
        }
        node.style.display = 'block';
        node.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
      }
    }
    /** Huruf dots Edit Ruangan: menghadap kamera, besarnya mengikuti jarak (perspektif). */
    function placeDots() {
      const host = dotsRef.current;
      if (!host?.children.length) return;
      const w = box!.clientWidth;
      const h = box!.clientHeight;
      const v = new THREE.Vector3();
      for (const node of Array.from(host.children) as HTMLElement[]) {
        const [x, y, z] = (node.dataset.at || '').split(',').map(Number);
        v.set(x, z, y);
        const d = v.distanceTo(camera.position);
        v.project(camera);
        if (v.z > 1 || v.z < -1) {
          node.style.display = 'none';
          continue;
        }
        const k = Math.min(2.2, Math.max(0.6, 14 / Math.max(0.5, d)));
        node.style.display = 'grid';
        node.style.zIndex = String(Math.max(1, Math.round(1000 - d * 5)));
        node.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%) scale(${k.toFixed(3)})`;
      }
    }
    (c as unknown as { apply: () => void }).apply = () => {
      applyCut();
    };
    // Pengujian otomatis (hanya bila localStorage rabku.dwg3d.debug = 1): atur kamera ke posisi & titik pandang tertentu.
    try {
      if (localStorage.getItem('rabku.dwg3d.debug') === '1')
        (window as unknown as { __dwg3dCam?: (p: number[], t: number[]) => void }).__dwg3dCam = (p, t) => {
          camera.position.set(p[0], p[2], p[1]);
          const dir = new THREE.Vector3(t[0], t[2], t[1]).sub(camera.position).normalize();
          c.yaw = Math.atan2(-dir.x, -dir.z);
          c.pitch = Math.asin(dir.y);
          if (c.walk) {
            const f = c.walk.world.land(p[0], p[1], p[2]);
            if (f) c.walk.foot = f;
          }
          c.dirty = true;
        };
      if (localStorage.getItem('rabku.dwg3d.debug') === '1') (window as unknown as { __dwg3dFoot?: () => unknown }).__dwg3dFoot = () => c.walk && { ...c.walk.foot, eye: camera.position.y, yaw: c.yaw };
    } catch {
      /* abaikan */
    }

    return () => {
      cancelAnimationFrame(raf);
      if (hoverRaf) cancelAnimationFrame(hoverRaf);
      stopHold();
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      el.removeEventListener('wheel', onWheel);
      c.photo?.dispose();
      disposeBuilt(c.built);
      c.kit?.dispose();
      c.sup?.dispose();
      c.lawn?.dispose();
      c.lampDark.dispose();
      c.cutFace.dispose();
      c.cutLine.dispose();
      c.flow?.dispose();
      c.grid?.geometry.dispose();
      renderer.dispose();
      el.remove();
      ctx.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bangun ulang mesh saat model / mode berubah.
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    if (c.photo) {
      c.photo.dispose();
      c.photo = null;
      setShot(null);
    }
    disposeBuilt(c.built);
    if (c.built) c.scene.remove(c.built.group);
    const group = new THREE.Group();
    const parts: Built['parts'] = [];
    const hidden = render === 'HIDDEN';
    // Mode Realistis: material PBR, tone mapping & bayangan matahari.
    const superMode = render === 'SUPER';
    const real = render === 'REAL' || superMode;
    if (real && !c.kit) {
      c.kit = new RealKit(c.renderer, mobile, () => (c.dirty = true));
      const box = boxRef.current;
      if (box) c.kit.setSize(Math.max(1, box.clientWidth), Math.max(1, box.clientHeight));
    }
    const kit = real ? c.kit : null;
    kit?.setFx(superMode);
    kit?.setLampGlow(glow / 100);
    kit?.setFinish(finish);
    if (kit && !kit.photoReady && photoOk === null) {
      setPhotoOk(false);
      void kit.load().then(() => setPhotoOk(true));
    }
    if (superMode && !c.sup) c.sup = new SuperKit(mobile);
    const sup = superMode ? c.sup! : null;
    if (sup && !sup.ready && superOk === null) {
      setSuperOk(false);
      void sup.load().then(
        () => setSuperOk(true),
        (e) => {
          console.error('[Dwg3D] model Super Realistis gagal dimuat', e);
          setSuperOk(true);
        },
      );
    }
    if (c.sup && c.sup.group.parent) c.sup.group.parent.remove(c.sup.group);
    // Super Realistis: jenis lantai per ruangan (ditebak dari nama ruangan).
    if (kit) {
      kit.floorStyle.clear();
      if (superMode) for (const lb of model.labels) kit.floorStyle.set(lb.roomId, floorStyleOf(lb.name));
    }
    c.renderer.toneMapping = real ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    c.renderer.toneMappingExposure = 0.95;
    c.renderer.shadowMap.enabled = real || (frame && !mobile);
    if (!real) c.kit?.detach(c.scene);
    // Garis tepi tidak digambar di mode Realistis (objek tetap ada supaya klik & filter bekerja).
    const noEdge = new THREE.LineBasicMaterial({ visible: false });
    const faceMat = (color: number, opacity = 1) =>
      new (only ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial)({
        color,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
        transparent: opacity < 1,
        opacity,
        ...(only ? { flatShading: true } : {}),
      });
    const FACE: Partial<Record<Item3['kind'], number>> = {
      FLOOR: 0xf1f5f9,
      ROOF: 0xe2e8f0,
      FRAME: 0xe7e5e4,
      LEAF: 0xfafaf9,
      FURN: 0xf5f5f4,
      SAN: 0xe5e7eb,
      FOOT: 0xe2e8f0,
      SLOOF: 0xe2e8f0,
      BEAM: 0xe2e8f0,
      TOPIAN: 0xe9d5ff,
      LISP: 0xffedd5,
      ROSTER: 0xf1f0ec,
      ARCH: 0xfafaf7,
      ROAD: 0xd6d3d1,
      FENCE: 0xf8fafc,
      CEIL: 0xf1f0ec,
    };
    const faceCache = new Map<string, THREE.Material>();
    // Mode MEP: satu bahan untuk semua ruangan (kaca kebiruan), persentasenya diganti tanpa membangun ulang.
    const veil = (line: boolean, color: number) => {
      const m = line ? new THREE.LineBasicMaterial({ color, transparent: true, depthWrite: false }) : new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      setClear(m, clearRef.current, line);
      return m;
    };
    const shell = mep ? { wall: veil(false, 0xcfc9bd), glass: veil(false, 0xa9d5df), line: veil(true, 0x8f897d) } : null;
    c.shell = shell;
    const faceOf = (it: Item3, sel: boolean): THREE.Material => {
      if (shell && it.mep === 'SHELL') return it.kind === 'GLASS' ? shell.glass : shell.wall;
      // Revisi 3D 17 Des: warna sendiri (material atap, balok ring/anak, pondasi) untuk muka ROOF/BEAM/FOOT.
      // QA 18 Des: semua jenis boleh berwarna sendiri (tower air biru, penahan batu kali, dll.).
      const own = !!it.color;
      // Revisi 20 Des: daun pintu berdesain (foto Master Desain Pintu) di mode non-Realistis juga memakai fotonya.
      const tile = !sel && !besi && it.tile ? floorTileTexture(it.tile).map : null;
      const dtx = tile ?? (!sel && it.kind === 'LEAF' && it.design ? designTexture(it.design) : null);
      const key = sel ? 'sel' : tile ? `tile-${tile.uuid}` : it.solid.type === 'tris' ? `ceil${it.color ?? ''}` : dtx ? `design-${it.design}` : it.kind === 'GLASS' ? `glass${it.color ?? ''}` : it.tx === 'WATER' ? `water${it.color}` : it.kind === 'PIPE' || own ? `${it.kind}${it.color}` : it.kind;
      let m = faceCache.get(key);
      if (!m && dtx) {
        const dm = faceMat(0xffffff);
        dm.map = dtx;
        m = dm;
        faceCache.set(key, m);
      }
      if (!m) {
        m =
          it.kind === 'GLASS' && !sel
            ? new THREE.MeshBasicMaterial({ color: it.color ? 0xe2edf1 : 0xbae6fd, transparent: true, opacity: it.color ? 0.75 : 0.35, depthWrite: false, side: THREE.DoubleSide })
            : faceMat(sel ? 0xfde68a : it.kind === 'PIPE' || own ? new THREE.Color(it.color || '#0284c7').getHex() : FACE[it.kind] ?? 0xffffff, besi && !sel ? 0.13 : 1);
        if (besi && !sel) {
          m.depthWrite = false;
          (m as THREE.MeshBasicMaterial).color.set(0x94a3b8);
        }
        // Update 22 Des: plafon hanya terlihat dari bawah (dari atas tetap tembus ke dalam ruangan).
        if (key.startsWith('ceil')) m.side = THREE.FrontSide;
        if (it.tx === 'WATER' && !sel) Object.assign(m, { transparent: true, opacity: 0.55, depthWrite: false });
        faceCache.set(key, m);
      }
      return m;
    };
    const edgeCache = new Map<string, THREE.LineBasicMaterial>();
    const edgeOf = (color: string | number) => {
      const k = String(color);
      let m = edgeCache.get(k);
      if (!m) {
        m = new THREE.LineBasicMaterial({ color, depthTest: hidden });
        edgeCache.set(k, m);
      }
      return m;
    };
    /** Pipa di dalam dinding: bayangan samar yang selalu terlihat. */
    const ghosts = new Map<string, THREE.MeshBasicMaterial>();
    const ghostOf = (color: string) => {
      let m = ghosts.get(color);
      if (!m) ghosts.set(color, (m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false })));
      return m;
    };
    const furnRep: Item3[] = [];
    const treeRep: Item3[] = [];
    const lowest = lowestOf(model);
    const top = level === 'ALL' ? Math.max(...model.base.keys()) : level === 'GROUND' ? GROUND : floor;
    // Revisi 20 Des: mode Dicat — dinding & struktur diberi warna cat per muka (ruangan/sisi yang dihadap), lihat dwg3dPaint.
    const paint = paintMode === 'ON' && render !== 'WIRE' ? makePaint3(site, model, !!kit) : null;
    const paintFlat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const paintReal = new Map<string, THREE.Material>();
    /** `solid` = benda pejal: hanya muka depannya digambar, jadi muka di dalam sambungan tidak tampak sebagai garis. */
    const paintMatOf = (base: THREE.Material, solid = false) => {
      const key = `${base.uuid}${solid}`;
      let m = paintReal.get(key);
      if (!m) {
        const cl = base.clone() as THREE.MeshStandardMaterial;
        cl.vertexColors = true;
        cl.color?.set(0xffffff);
        cl.userData = {};
        if (solid) {
          cl.side = THREE.FrontSide;
          cl.shadowSide = THREE.DoubleSide;
        }
        m = cl;
        paintReal.set(key, m);
      }
      return m;
    };
    const items = paint?.items ?? model.items;
    const seams = paint ? makeSeams(items, (it, x, y, z, nx, ny) => paint.sideColor(it, x, y, z, nx, ny, !kit)) : null;
    const union = paint && !kit ? makeUnionEdges(items) : null;
    for (const it of items) {
      if (kit?.skip(it)) continue;
      const sel = (it.kind === 'FLOOR' && it.roomId === selectedRoomId) || (!!it.op && (it.op === selectedOpKey || !!hotOps?.includes(it.op))) || (!!it.stair && it.stair === stairId);
      const painted = !!paint && paint.painted(it) && !sel;
      const g = painted ? paint!.paintGeom(geomOf(it, 0.1), !kit, it) : geomOf(it, 0, !!kit);
      if (painted) seams?.(it, g);
      if (it.kind === 'CEIL' && it.solid.type === 'tris') sealTris(g);
      if (kit?.textured(painted ? PLASTER : it)) {
        const sf = it.solid;
        if (it.kind === 'ROOF' && sf.type === 'face' && sf.pts.length >= 3)
          planeUV(g, new THREE.Vector3(sf.pts[0][0], sf.pts[0][2], sf.pts[0][1]), new THREE.Vector3(sf.pts[1][0], sf.pts[1][2], sf.pts[1][1]));
        else worldUV(g);
      }
      if (it.tile) tileUV(g, it.tile);
      const mesh = new THREE.Mesh(g, painted ? (kit ? paintMatOf(kit.matOf(PLASTER, false), it.solid.type === 'box' || it.solid.type === 'obox') : paintFlat) : kit ? kit.matOf(it, sel) : faceOf(it, sel));
      if (frame) mesh.castShadow = mesh.receiveShadow = true;
      if (kit) {
        mesh.castShadow = it.kind !== 'GLASS' && it.kind !== 'CEIL';
        mesh.receiveShadow = true;
      }
      mesh.userData.roomId = it.roomId;
      if (paint && it.kind === 'FLOOR' && it.floor !== GROUND && it.floor > lowest && !sel) {
        const eg = paint.slabEdgeGeom(it);
        if (eg) {
          if (kit?.textured(PLASTER)) worldUV(eg);
          const em = new THREE.Mesh(eg, kit ? paintMatOf(kit.matOf(PLASTER, false)) : paintFlat);
          em.userData.roomId = it.roomId;
          em.receiveShadow = !!kit;
          mesh.add(em);
        }
      }
      // Update 22 Des: lampu & alat listrik ikut bisa diklik (kunci `lamp:` / `elec:`).
      const pickKey = it.op ?? (it.kind === 'LAMP' ? `lamp:${it.lamp}` : it.kind === 'ELEC' ? `elec:${it.elec}` : it.kind === 'LISP' ? `lisp:${it.lisp}` : it.kind === 'ROSTER' ? `roster:${it.roster}` : it.bath ? `bath:${it.bath}` : it.tank ? `tank:${it.tank}` : it.mezz ? `mezz:${it.mezz}` : it.stair ? `stair:${it.stair}` : it.land ? `land:${it.land}` : it.arch ? `arch:${it.arch}` : it.cant ? `cant:${it.cant}` : null);
      if (pickKey) {
        mesh.userData.op = pickKey;
        mesh.userData.floor = it.floor;
      }
      if (it.pk) {
        mesh.userData.pk = it.pk;
        mesh.userData.op = it.pk;
        mesh.userData.tap = it.tap;
        mesh.userData.floor = it.floor;
      }
      if (it.furn) {
        mesh.userData.furn = it.furn.id;
        mesh.userData.floor = it.floor;
      }
      const v0 = visOf(it, level, floor, lowest, show);
      // QA 18 Des: opsi atap — rangka disembunyikan di mode Penutup; penutup atap disembunyikan di mode Rangka.
      const v = (it.kind === 'TRUSS' && roofMode === 'COVER' && !frame) || (it.kind === 'ROOF' && roofMode === 'FRAME') ? 0 : v0;
      const struct = it.kind === 'COLUMN' || it.kind === 'FOOT' || it.kind === 'SLOOF' || it.kind === 'BEAM';
      // Lantai di bawah lantai aktif / bayangan digambar pucat (fokus ke lantai aktif).
      const lm = shell && it.mep === 'SHELL'
        ? (shell.line as THREE.LineBasicMaterial)
        : it.mep
        ? edgeOf(it.color!)
        : sel
        ? edgeOf(0xca8a04)
        : v === 2
          ? edgeOf(0xcbd5e1)
          : (it.kind === 'PIPE' && !it.net) || it.kind === 'CABLE'
            ? edgeOf(it.color || '#0284c7')
            : it.kind === 'GLASS'
              ? edgeOf(0x7dd3fc)
              : it.kind === 'ROSTER' || it.kind === 'ARCH'
                ? edgeOf(0x94a3b8)
              : frame && it.kind === 'TRUSS'
                ? edgeOf(0x51697e)
              : struct
                ? edgeOf(besi ? 0x94a3b8 : frame ? 0x1f2937 : 0x2563eb)
                : it.floor < top
                  ? edgeOf(0x94a3b8)
                  : edgeOf(0x1e293b);
      const lg = lineGeomOf(it);
      const ug = union && (painted || it.kind === 'FLOOR') && it.kind !== 'TOPIAN' && it.floor !== GROUND && !sel ? union(it) : null;
      const edges = new THREE.LineSegments(
        lg ?? ug ?? meshLines(it) ?? (kit && it.rt ? new THREE.BufferGeometry() : null) ?? new THREE.EdgesGeometry(g, it.solid.type === 'cyl' || it.solid.type === 'cone' || it.solid.type === 'loft' || ((it.kind === 'SAN' || it.kind === 'FURN' || it.kind === 'LEAF' || it.net) && it.solid.type === 'tube') ? 30 : 20),
        (kit && !sel && v !== 2) || it.kind === 'CEIL' || (painted && it.kind !== 'WALL' && it.kind !== 'TOPIAN' && !ug) ? noEdge : lg ? edgeOf(it.color || 0x475569) : painted ? edgeOf(0x64748b) : lm,
      );
      mesh.userData.shown = v === 1;
      mesh.visible = v === 1 && (hidden || real);
      edges.visible = v > 0;
      if (it.xray && mesh.visible) {
        const gm = new THREE.Mesh(g, ghostOf(it.color || '#0284c7'));
        gm.renderOrder = 5;
        gm.castShadow = false;
        mesh.add(gm);
      }
      // Super Realistis: massa sederhana perabot yang diganti model 3D disembunyikan.
      if (sup?.ready && it.kind === 'FURN' && it.furn && FURN_MODEL[it.furn.kind]) {
        mesh.visible = false;
        edges.visible = false;
        furnRep.push(it);
      }
      // Super Realistis: pohon taman diganti model sungguhan (palem tetap bentuk aslinya).
      if (sup?.ready && it.tree && !it.tree.palm) {
        mesh.visible = false;
        treeRep.push(it);
      }
      if (it.tx === 'WATER') mesh.renderOrder = 1;
      if (sel) edges.renderOrder = 2;
      if (it.kind === 'GLASS') mesh.renderOrder = 1;
      if (it.anim) {
        mesh.matrixAutoUpdate = false;
        edges.matrixAutoUpdate = false;
      }
      group.add(mesh, edges);
      parts.push({ it, mesh, edges });
    }
    // Revisi 3D 17 Des: kelompokkan daun bergerak per pintu; progres buka sebelumnya dipertahankan.
    const doorMap = new Map<string, Built['doors'][number]>();
    for (const p of parts) {
      if (p.it.anim && p.it.tap) {
        const key = `tap:${p.it.tap}`;
        const d = doorMap.get(key) ?? { key, tap: true, at: new THREE.Vector3(), parts: [] };
        doorMap.set(key, d);
        d.parts.push(p);
        continue;
      }
      if (!p.it.anim || !p.it.op) continue;
      let d = doorMap.get(p.it.op);
      if (!d) {
        const o = model.openings?.find((x) => x.key === p.it.op);
        d = { key: p.it.op, at: o ? new THREE.Vector3(o.at[0], o.at[2], o.at[1]) : new THREE.Vector3(), parts: [] };
        doorMap.set(p.it.op, d);
      }
      d.parts.push(p);
    }
    if (model.rebar) group.add(rebarGroup(model.rebar, (f) => visOf({ kind: 'COLUMN', floor: f, ...(f === GROUND ? { gsub: 'SLOOF' as const } : {}) } as Item3, level, floor, lowest, show) === 1));
    const doors = [...doorMap.values()];
    if (only) {
      // Cahaya supaya tiap muka struktur terbaca; ikut dibuang bersama modelnya.
      const { x0, x1, y0, y1, z1 } = model.bounds;
      const [cx, cy, R] = [(x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 + 2) / 2 + 1];
      const sun = new THREE.DirectionalLight(0xffffff, 1.9);
      sun.position.set(cx - R, z1 + R * 1.3, cy + R * 0.7);
      sun.target.position.set(cx, z1 / 2, cy);
      sun.castShadow = frame && !mobile;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.normalBias = 0.03;
      Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 0.1, far: R * 5 });
      group.add(new THREE.HemisphereLight(0xffffff, 0xb8b2a8, 1.9), sun, sun.target);
    }
    c.scene.add(group);
    c.built = { group, parts, doors };
    const sd = (c as unknown as { setDoor?: (d: Built['doors'][number], p: number) => void }).setDoor;
    for (const d of doors) sd?.(d, doorP.current.get(d.key) ?? 0);
    // Grid tanah.
    if (c.grid) {
      c.scene.remove(c.grid);
      c.grid.geometry.dispose();
    }
    const b = model.bounds;
    const size = Math.ceil(Math.max(b.x1 - b.x0, b.y1 - b.y0) + 20);
    const grid = new THREE.GridHelper(size, size, 0xcbd5e1, 0xe2e8f0);
    // Revisi 17 Des: grid = muka tanah (0). Lantai sejajar tanah → sedikit di bawah pelat lantai (seperti dulu).
    // Kelandaian tanah: grid dimiringkan di titik tengah bangunan, turun ke arah sisi yang dipilih.
    const gr = model.ground;
    const gy = !gr || gr.e0 < 0.11 ? Math.min(0, (gr?.e0 ?? 0) - 0.11) : 0;
    if (gr && gr.pct > 0) {
      const th = Math.atan(gr.pct / 100);
      grid.position.set(gr.center[0], gy, gr.center[1]);
      // Denah (x, y) → three (x, z). Turun ke +z (depan) = putar +X; ke +x (kanan) = putar −Z.
      grid.rotation.set(gr.dir[1] * th, 0, -gr.dir[0] * th);
    } else {
      grid.position.set((b.x0 + b.x1) / 2, gy, (b.y0 + b.y1) / 2);
    }
    c.scene.add(grid);
    c.grid = grid;
    if (kit) {
      grid.visible = false;
      kit.sunOpts = sunRef.current;
      // Revisi 22 Des #2: hanya lampu dari tab Kelistrikan yang ada & menyala di 3D.
      kit.setLamps(level === 'GROUND' ? [] : (model.lamps || []).filter((l) => level === 'ALL' || l.floor <= floor).map((l) => ({ key: l.key, color: l.color, watt: l.watt, strip: l.strip, at: new THREE.Vector3(l.at[0], l.at[2], l.at[1]) })));
      kit.setWashes(level === 'GROUND' ? [] : (model.washes || []).filter((w) => level === 'ALL' || w.floor <= floor));
      kit.attach(c.scene, model, gy, gr && gr.pct > 0 ? grid.rotation.clone() : null, grid.position.clone());
      // Tampilan Ground (di bawah ±0,00): tanah rumput disembunyikan supaya pondasi & pipa tanam terlihat.
      if (kit.ground) kit.ground.visible = level !== 'GROUND';
    }
    if (sup?.ready) {
      // Jalan/akses tidak ditanami semak.
      const blocked: [number, number, number, number][] = [];
      for (const it of model.items)
        if (it.kind === 'ROAD' && it.solid.type === 'hexa') {
          const xs = it.solid.top.map((q) => q[0]);
          const ys = it.solid.top.map((q) => q[1]);
          blocked.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
        }
      // Rumput liar tidak tumbuh di taman, paving, dan kolam yang dipasang.
      const bare: typeof blocked = [];
      for (const it of model.items) if (it.kind === 'LAND' && it.solid.type === 'prism' && it.floor === lowest) bare.push([Math.min(...it.solid.poly.map((q) => q[0])), Math.min(...it.solid.poly.map((q) => q[1])), Math.max(...it.solid.poly.map((q) => q[0])), Math.max(...it.solid.poly.map((q) => q[1]))]);
      // 29 Des: tanaman & rumput liar hilang dari bawah Ruangan & Area semua lantai, juga dari dalam bidang tanah.
      if (kit?.fx) sup.dress(kit.fx);
      const at = layoutSite(site);
      const built = [...site.rooms.flatMap((r) => (r.view_hidden || !at.get(r.id) ? [] : [roomPolyOf(r, at.get(r.id)!)])), ...(site.plots || []).filter((q) => !q.view_hidden && Object.values(q.frame?.sides || {}).some((d) => d.wall)).map((q) => q.pts)];
      sup.populate(model, gy, furnRep, [...blocked, ...bare], level !== 'GROUND', treeRep, bare, built);
      sup.setFloorVisible((f) => visOf({ floor: f, kind: 'FURN' } as Item3, level, floor, lowest) === 1);
      c.scene.add(sup.group);
    }
    // 29 Des: rumput berhelai di Area & Taman (Hidden Line, Realistis, Super Realistis).
    if (c.lawn) {
      c.scene.remove(c.lawn.group);
      c.lawn.dispose();
      c.lawn = null;
    }
    if ((hidden || real) && !besi && model.items.some((it) => it.blade)) {
      const fx = superMode ? kit?.fx : null;
      c.lawn = new GrassLayer(parts.filter((q) => q.mesh.userData.shown).map((q) => q.it), mobile, real, fx ? (m) => fx.patch(m, 'leaf') : undefined);
      c.scene.add(c.lawn.group);
      if (sup && kit?.fx) kit.fx.skip = [...sup.grass, ...c.lawn.meshes];
    }
    if (kit) {
      kit.day.dress(c.scene);
      kit.day.setParts(parts, doorMode, superMode);
      if (superMode) {
        kit.shade.dress(c.scene);
        kit.setShade(parts);
      }
    }
    (c as unknown as { apply?: () => void }).apply?.();
    c.dirty = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, render, frameSet, floor, level, selectedRoomId, selectedOpKey, hotKey, stairId, roofMode, photoOk, paintMode, superOk, finish]);

  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    (c as unknown as { apply?: () => void }).apply?.();
    c.dirty = true;
    if (c.built && isReal) c.kit?.day.setParts(c.built.parts, doorMode, render === 'SUPER');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallMode, doorMode]);

  // Lihat aliran: garis berjalan di jaringan yang dipilih, atau di jalur benda yang diklik saja.
  useEffect(() => {
    const c = ctx.current;
    if (!c || !flow) return;
    const kinds = FLOW_PICKS.find(([k]) => k === flowPick)![2];
    const dry = (k: FlowKind) => (flowLoad === 0 && (k === 'UTAMA' || k === 'LAMPU' || k === 'STOP')) || (flowRain === 0 && k === 'HUJAN');
    const segs = flowTrace ? flowTrace.segs : flows.filter((g) => kinds.includes(g.kind) && !dry(g.kind));
    if (!segs.length) return;
    const l = new FlowLayer(segs);
    c.flow = l;
    c.scene.add(l.mesh);
    c.dirty = true;
    return () => {
      c.scene.remove(l.mesh);
      l.dispose();
      if (c.flow === l) c.flow = null;
      c.dirty = true;
    };
    // Penggeser hanya menghentikan garis di angka 0.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, flows, flowTrace, flowPick, flowLoad === 0, flowRain === 0]);
  useEffect(() => {
    if (ctx.current) ctx.current.flowRun = flowRun;
  }, [flowRun]);

  // Sorotan jalur kabel terpilih (merah muda): kuning = ujung awal, hijau = tujuan.
  useEffect(() => {
    const c = ctx.current;
    if (!c || !cablePath?.length) return;
    const g = new THREE.Group();
    const mat = (color: number) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
    const [run, hot, end] = [mat(0xdb2777), mat(0xf59e0b), mat(0x16a34a)];
    const v = (p: [number, number, number]) => new THREE.Vector3(p[0], p[2], p[1]);
    const up = new THREE.Vector3(0, 1, 0);
    for (const [p, q] of cablePath) {
      const [a, b] = [v(p), v(q)];
      const len = a.distanceTo(b);
      if (len < 1e-4) continue;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len + 0.03, 8), run);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(up, b.sub(a).normalize());
      m.renderOrder = 30;
      g.add(m);
    }
    for (const [p, m] of [[cablePath[0][0], hot], [cablePath[cablePath.length - 1][1], end]] as const) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), m);
      s.position.copy(v(p));
      s.renderOrder = 31;
      g.add(s);
    }
    c.scene.add(g);
    c.dirty = true;
    return () => {
      c.scene.remove(g);
      g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      run.dispose();
      hot.dispose();
      end.dispose();
      c.dirty = true;
    };
  }, [cablePath, model]);

  // Bukaan yang sedang diseret: kotak hijau (bisa) atau merah (tidak bisa) di dinding yang dituju.
  const spotBase = dropSpot ? (model.base.get(dropSpot.floor) ?? 0) : 0;
  const spotKey = dropSpot ? JSON.stringify([dropSpot.A, dropSpot.B, dropSpot.z, !!dropSpot.error, spotBase, drawWallT(site), dropSpot.poly ?? null, dropSpot.at ?? null]) : '';
  useEffect(() => {
    const c = ctx.current;
    if (!c || !spotKey) return;
    const [A, B, z, bad, base, t, poly, at] = JSON.parse(spotKey) as [[number, number], [number, number], [number, number], boolean, number, number, [number, number][] | null, [number, number] | null];
    const color = bad ? 0xdc2626 : 0x16a34a;
    const fill = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, depthTest: false, depthWrite: false });
    const line = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true });
    const geo = new THREE.BoxGeometry(Math.hypot(B[0] - A[0], B[1] - A[1]), z[1] - z[0], t + 0.04);
    const edge = new THREE.EdgesGeometry(geo);
    const g = new THREE.Group();
    // Lampu & alat listrik: batas ruangan yang dituju, dan garis tegak dari lampu ke lantainya.
    const ring = poly && new THREE.BufferGeometry().setFromPoints([...poly, poly[0]].map((p) => new THREE.Vector3(p[0], base + 0.04, p[1])));
    const drop = at && z[1] > 0 && new THREE.BufferGeometry().setFromPoints([0.04, z[0]].map((h) => new THREE.Vector3(at[0], base + h, at[1])));
    for (const q of [ring, drop]) {
      if (!q) continue;
      const l = new THREE.Line(q, line);
      l.renderOrder = 32;
      g.add(l);
    }
    for (const o of z[1] > z[0] ? [new THREE.Mesh(geo, fill), new THREE.LineSegments(edge, line)] : []) {
      o.position.set((A[0] + B[0]) / 2, base + (z[0] + z[1]) / 2, (A[1] + B[1]) / 2);
      o.rotation.y = -Math.atan2(B[1] - A[1], B[0] - A[0]);
      o.renderOrder = 32;
      g.add(o);
    }
    c.scene.add(g);
    c.dirty = true;
    return () => {
      c.scene.remove(g);
      for (const o of [geo, edge, fill, line, ring, drop]) if (o) o.dispose();
      c.dirty = true;
    };
  }, [spotKey]);

  // Sorotan kolom / ruas balok terpilih, terlihat menembus benda lain.
  useEffect(() => {
    const c = ctx.current;
    const e = rebarEl(site, structSel);
    if (!c || !e) return;
    const g = new THREE.Group();
    const fill = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.32, depthTest: false, depthWrite: false });
    const line = new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false, transparent: true });
    for (const b of rebarBoxes(model.items, e, Math.min(...model.base.keys()))) {
      const geo = new THREE.BoxGeometry(b.w + 0.02, b.z1 - b.z0 + 0.02, b.l + 0.02);
      const parts = [new THREE.Mesh(geo, fill), new THREE.LineSegments(new THREE.EdgesGeometry(geo), line)];
      for (const q of parts) {
        q.position.set(b.x, (b.z0 + b.z1) / 2, b.y);
        q.rotation.y = (-b.rot * Math.PI) / 180;
        q.renderOrder = 30;
        g.add(q);
      }
    }
    c.scene.add(g);
    c.dirty = true;
    return () => {
      c.scene.remove(g);
      g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      fill.dispose();
      line.dispose();
      c.dirty = true;
    };
  }, [structSel, model, site]);

  // Mode MEP: persentase transparan ruangan.
  useEffect(() => {
    const c = ctx.current;
    if (!c?.shell) return;
    setClear(c.shell.wall, clear, false);
    setClear(c.shell.glass, clear, false);
    setClear(c.shell.line, clear, true);
    c.dirty = true;
  }, [clear]);

  // Revisi 22 Des #2: lampu mati/nyala menurut tombol saklar (tanpa membangun ulang model).
  useEffect(() => {
    const c = ctx.current;
    if (!c?.built) return;
    const kit = isReal ? c.kit : null;
    kit?.setLampsOff(lampOff);
    for (const p of c.built.parts) {
      if (!p.it.glow || !p.it.lamp) continue;
      if (kit) p.mesh.material = kit.glowOf(p.it);
      else {
        p.mesh.userData.mat0 ??= p.mesh.material;
        p.mesh.material = lampOff.has(p.it.lamp) ? c.lampDark : (p.mesh.userData.mat0 as THREE.Material);
      }
    }
    // Tuas MCB & meteran turun saat dimatikan.
    for (const p of c.built.parts) if (p.it.lever) for (const o of [p.mesh, p.edges]) o.position.y = (p.it.mcb ? mcbOff.has(p.it.mcb) : mainOff.has(p.it.elec!)) ? -p.it.lever : 0;
    // Kabel yang listriknya mati menjadi abu-abu; di Mode MEP alat & lampunya juga.
    for (const { it, mesh, edges } of c.built.parts) {
      const wire = it.kind === 'CABLE';
      if (!wire && it.mep !== 'KABEL_LAMPU' && it.mep !== 'KABEL_STOP' && it.mep !== 'LAMPU') continue;
      const cut = wire ? power.dead.has(it.cable ?? it.mcb ?? '') : it.lamp ? power.lamps.has(it.lamp) : power.devs.has(it.elec ?? '');
      mesh.userData.own ??= [mesh.material, edges.material];
      const [face, line] = mesh.userData.own as [THREE.Material, THREE.Material];
      mesh.material = cut ? c.cutFace : face;
      edges.material = cut ? c.cutLine : line;
    }
    c.dirty = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lampOff, mainOff, mcbOff, power, model, render, floor, level, selectedRoomId, selectedOpKey, hotKey, stairId, roofMode, photoOk, paintMode, superOk, finish]);
  // 1 Jan: garis kuning tipis di sekeliling saklar yang semua lampunya mati. Saklar tanpa lampu tidak diberi garis.
  useEffect(() => {
    const c = ctx.current;
    if (!c?.built) return;
    // Pelat saklar = bagian pertama tiap alat; letaknya sudah termasuk tebal plester di mode Dicat.
    const plate = new Map<string, Item3>();
    for (const { it, edges } of c.built.parts) if (it.kind === 'ELEC' && !it.mep && edges.visible && !plate.has(it.elec!)) plate.set(it.elec!, it);
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, fog: false });
    const up = new THREE.Vector3(0, 1, 0);
    for (const [id, { p, btn }] of switches) {
      const keys = btn.flat();
      const s = plate.get(id)?.solid;
      if (p.d.kind !== 'SAKLAR' || s?.type !== 'box' || !keys.length || keys.some((k) => !lampOff.has(k))) continue;
      const box = (path: THREE.Path, w: number, h: number) => path.moveTo(-w, -h).lineTo(w, -h).lineTo(w, h).lineTo(-w, h).closePath();
      const ring = new THREE.Shape();
      const hole = new THREE.Path();
      box(ring, p.w / 2 + 0.004, p.h / 2 + 0.004);
      box(hole, p.w / 2 - 0.001, p.h / 2 - 0.001);
      ring.holes.push(hole);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(ring), mat);
      const n = new THREE.Vector3(p.n[0], 0, p.n[1]);
      m.matrix.makeBasis(new THREE.Vector3().crossVectors(up, n), up, n).setPosition((s.p0[0] + s.p1[0]) / 2 + p.n[0] * 0.0065, (s.z0 + s.z1) / 2, (s.p0[1] + s.p1[1]) / 2 + p.n[1] * 0.0065);
      m.matrixAutoUpdate = false;
      g.add(m);
    }
    c.swRing = g;
    c.scene.add(g);
    c.dirty = true;
    return () => {
      c.scene.remove(g);
      c.swRing = null;
      for (const o of g.children) (o as THREE.Mesh).geometry.dispose();
      mat.dispose();
      c.dirty = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [switches, lampOff, model, render, frameSet, floor, level, selectedRoomId, selectedOpKey, hotKey, stairId, roofMode, photoOk, paintMode, superOk, finish]);
  useEffect(() => {
    if (ctx.current) ctx.current.dirty = true;
  }, [swPop]);

  // Slider matahari: atur ulang cahaya tanpa membangun ulang model.
  useEffect(() => {
    try {
      localStorage.setItem(LS_SUN, JSON.stringify(sunRaw));
    } catch {
      /* abaikan */
    }
    const c = ctx.current;
    if (!c?.kit || !isReal) return;
    if (c.photo) {
      c.photo.dispose();
      c.photo = null;
      setShot(null);
    }
    c.kit.sunOpts = sun;
    c.kit.applySun(c.scene);
    c.dirty = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sun]);

  // Slider Pendar lampu: hanya nilai cahaya yang berubah, model tidak dibangun ulang.
  useEffect(() => {
    try {
      localStorage.setItem(LS_GLOW, String(glow));
    } catch {
      /* abaikan */
    }
    const c = ctx.current;
    if (!c?.kit) return;
    c.kit.setLampGlow(glow / 100);
    c.dirty = true;
  }, [glow]);

  /** Render Foto: path tracing dari posisi kamera sekarang (mode Realistis). */
  const startShot = async () => {
    const c = ctx.current;
    if (!c || c.photo || !c.kit) return;
    setShotErr(null);
    const sup = live.current.render === 'SUPER' ? c.sup : null;
    const ph = new PhotoRender(c.renderer, c.scene, c.camera, mobile, { hq: !!sup, hide: [...(sup ? sup.grass : []), ...(c.kit.fx ? [c.kit.fx.dome] : []), ...(c.lawn?.meshes ?? []), ...(c.swRing ? [c.swRing] : [])], ...(c.lawn?.meshes.length ? { extra: () => c.lawn!.photo(mobile ? 1500 : 9000) } : {}) });
    c.photo = ph;
    setShot({ samples: 0, target: ph.target, preparing: true });
    try {
      // Satu frame real time dulu supaya bayangan & matriks terbaru, lalu bangun BVH.
      c.kit.render(c.scene, c.camera, doorP.current);
      const ok = await ph.prepare();
      if (ok && c.photo === ph) setShot({ samples: 0, target: ph.target, preparing: false });
    } catch (e) {
      console.error('[Dwg3D] Render Foto gagal', e);
      ph.dispose();
      if (c.photo === ph) c.photo = null;
      c.dirty = true;
      setShot(null);
      setShotErr(e instanceof Error ? e.message : String(e));
    }
  };
  const stopShot = () => {
    const c = ctx.current;
    if (!c) return;
    c.photo?.dispose();
    c.photo = null;
    c.dirty = true;
    setShot(null);
  };
  /**
   * Revisi 20 Des: unduh Render Foto. Dulu memakai <a download> dengan data URL yang tidak dipasang ke halaman → di
   * Safari/iPhone & beberapa browser tidak terjadi apa-apa. Sekarang: gambar diambil sebagai Blob → berkas PNG, lalu
   * (1) HP: lembar Bagikan (Simpan Gambar / Files), (2) selain itu unduhan lewat URL objek yang dipasang ke dokumen,
   * dan (3) pratinjau gambar yang bisa ditekan lama / disimpan manual bila keduanya diblokir browser.
   */
  const downloadShot = () => {
    const c = ctx.current;
    if (!c) return;
    const name = `RaBKu-render-3d-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`;
    // Revisi 20 Des: gambar diambil SINKRON (masih dalam ketukan pengguna) supaya unduhan tidak diblokir browser.
    let blob: Blob;
    try {
      const data = c.renderer.domElement.toDataURL('image/png');
      const bin = atob(data.slice(data.indexOf(',') + 1));
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      blob = new Blob([buf], { type: 'image/png' });
    } catch {
      return;
    }
    const file = new File([blob], name, { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    if (shotImg) URL.revokeObjectURL(shotImg.url);
    setShotImg({ url, file });
    // HP (Safari iOS): unduhan blob sering tidak muncul → tampilkan pratinjau dengan Bagikan / Simpan ke Foto (tekan lama).
    if (mobile) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => a.remove(), 1000);
  };

  // Tombol gerak di layar (HP / tanpa keyboard).
  const hold = (k: string, on: boolean) => {
    const c = ctx.current;
    if (!c) return;
    if (on) c.keys.add(k);
    else c.keys.delete(k);
  };
  const padBtn = (k: string, label: ReactNode, title: string) => (
    <button
      type="button"
      className="grid h-10 w-10 select-none place-items-center rounded-control border border-slate-300 bg-white/95 text-xs font-bold text-slate-800 shadow-sm active:bg-primary/20"
      onPointerDown={(e) => {
        e.preventDefault();
        hold(k, true);
      }}
      onPointerUp={() => hold(k, false)}
      onPointerLeave={() => hold(k, false)}
      onPointerCancel={() => hold(k, false)}
      title={title}
      aria-label={title}
      data-testid={`dwg3d-pad-${k}`}
    >
      {label}
    </button>
  );

  const seg = (on: boolean) =>
    `min-h-[30px] rounded-full px-2.5 text-xs font-semibold ${on ? 'bg-primary/20 text-slate-900 ring-1 ring-primary' : 'text-slate-600 hover:bg-slate-100'}`;
  const topFloor = level === 'ALL' ? Math.max(...model.base.keys()) : level === 'GROUND' ? GROUND : floor;

  return (
    <div className="absolute inset-0 z-[35] bg-slate-50" data-testid="dwg3d" data-shot-path="">
      <div ref={boxRef} data-shot-keep="" className="absolute inset-0" />
      {glError && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-slate-600">
          Perangkat/browser ini tidak mendukung WebGL, jadi tampilan 3D tidak bisa dibuka.
        </div>
      )}
      {/* Revisi 22 Des #2: lingkaran penanda selama menahan jari. */}
      <div ref={holdRef} className="pointer-events-none absolute z-20 h-16 w-16 -translate-x-1/2 -translate-y-1/2" style={{ display: 'none' }} data-testid="dwg3d-hold">
        <span className="block h-full w-full rounded-full border-[3px] border-primary bg-primary/15" style={{ animation: `dwg3d-hold ${HOLD_MS}ms ease-in both` }} />
        <style>{'@keyframes dwg3d-hold{from{transform:scale(.25);opacity:0}30%{opacity:.35}to{transform:scale(1);opacity:1}}'}</style>
      </div>
      {swCur && !shot && swCur.p.d.kind === 'PANEL' && (
        <McbPopup3D
          ref={swRef}
          title={`Rumah MCB ${floorName(site, swCur.p.floor)} · ${swCur.p.room.name}`}
          rows={mcbRows}
          cut={mcbCut}
          onToggle={toggleMcb}
          onEdit={
            locked || !onPickOpening
              ? undefined
              : () => {
                  setSwPop(null);
                  onPickOpening(`elec:${swPop}`, swCur.p.floor);
                }
          }
          onClose={() => setSwPop(null)}
        />
      )}
      {swCur && !shot && swCur.p.d.kind !== 'PANEL' && (
        <SwitchPopup3D
          ref={swRef}
          title={swMain ? 'Meteran Listrik' : `Saklar · ${swCur.p.room.name}`}
          main={swMain}
          on={swMain ? [!mainOff.has(swPop!)] : swCur.btn.map((keys, i) => (keys.length && twoWayOf(site, swCur.p.d, i) ? !lampOff.has(keys[0]) : swOn(`${swPop}#${i}`)))}
          lamps={swCur.btn.map((k) => k.length)}
          onToggle={(i) =>
            swMain ? toggleMain(swPop!) : setSwFlip((cur) => {
              const nx = new Set(cur);
              const k = `${swPop}#${i}`;
              if (!nx.delete(k)) nx.add(k);
              return nx;
            })
          }
          onEdit={
            locked || !onPickOpening
              ? undefined
              : () => {
                  setSwPop(null);
                  onPickOpening(`elec:${swPop}`, swCur.p.floor);
                }
          }
          onClose={() => setSwPop(null)}
        />
      )}
      {/* Revisi 24 Des: huruf dots di sudut ruangan yang sedang diedit, selalu menghadap pengguna & mengecil bila jauh. */}
      <div ref={dotsRef} className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" style={shot ? { display: 'none' } : undefined} data-testid="dwg3d-dots">
        {!wallEdit &&
          roomDots.map((q, i) => (
            <span
              key={i}
              data-at={q.join(',')}
              className="absolute left-0 top-0 grid h-7 w-7 origin-center place-items-center rounded-full border-2 border-white bg-primary text-xs font-bold text-slate-900 shadow-md"
              style={{ display: 'none' }}
              data-testid="dwg3d-dot"
            >
              {dotName(i)}
            </span>
          ))}
      </div>
      {/* Label nama ruangan */}
      <div ref={labelsRef} className="pointer-events-none absolute inset-0 overflow-hidden" style={shot || walk ? { display: 'none' } : undefined}>
        {model.labels
          .filter((l) => l.floor === topFloor)
          .map((l) => (
            <span
              key={l.roomId}
              data-room={l.roomId}
              className={`absolute left-0 top-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold shadow-sm ${
                l.roomId === selectedRoomId ? 'bg-yellow-300 text-slate-900' : 'bg-white/85 text-slate-700'
              }`}
              style={{ display: 'none' }}
            >
              {l.name}
            </span>
          ))}
      </div>
      {mep && (
        <>
          <label className="absolute left-1/2 top-3 z-10 flex h-10 w-max max-w-[calc(100%-8rem)] -translate-x-1/2 items-center gap-2 rounded-card border border-slate-200 bg-white/95 px-3 text-xs font-semibold text-slate-700 shadow-md">
            <span className="max-sm:hidden">Ruangan transparan</span>
            <span className="sm:hidden">Transparan</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={clear}
              onChange={(e) => setClearPct(Number(e.target.value))}
              onPointerUp={(e) => e.currentTarget.blur()}
              className="w-40 min-w-0 flex-1 accent-primary"
              aria-label="Persentase transparan ruangan"
              data-testid="dwg3d-mep-clear"
            />
            <span className="w-9 text-right tabular-nums">{clear}%</span>
          </label>
          {flow && flowHas.size > 0 && (
            <FlowPanel
              site={site}
              has={flowHas}
              pick={flowPick}
              onPick={(k) => {
                setFlowPick(k);
                setFlowKey(null);
              }}
              run={flowRun}
              onRun={setFlowRun}
              trace={flowTrace}
              onClear={() => setFlowKey(null)}
              onEdit={
                locked || !onPickOpening || !flowKey
                  ? undefined
                  : () => {
                      const h = flowHit.current;
                      if (h) onPickOpening(flowKey, h.floor, false, h.at);
                    }
              }
              load={flowLoad}
              onLoad={setFlowLoad}
              rain={flowRain}
              onRain={setFlowRain}
              onSite={locked ? undefined : onSite}
              numbers={!first}
              mobile={mobile}
              off={power.mcbs}
              offN={mcbOff.size + mainOff.size}
              onAllOn={() => {
                setMcbOff(new Set());
                setMainOff(new Set());
              }}
            />
          )}
          {!(flow && flowHas.size > 0) && <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap justify-center gap-x-3 gap-y-1 rounded-card bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow max-[429px]:bottom-[9.5rem]" data-testid="dwg3d-mep-legend">
            {model.items.some((it) => it.mep && it.mep !== 'SHELL') ? null : 'Belum ada kelistrikan atau pemipaan di denah ini.'}
            {(Object.keys(MEP_KIND) as MepKind[])
              .filter((k) => model.items.some((it) => it.mep === k))
              .map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: MEP_KIND[k].color }} />
                  {MEP_KIND[k].name}
                </span>
              ))}
          </div>}
        </>
      )}
      {frame && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap justify-center gap-x-3 gap-y-1 rounded-card bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow max-[429px]:bottom-[9.5rem]" data-testid="dwg3d-frame-legend">
          {FRAME_LEGEND.filter(([k]) => model.items.some((it) => it.color === FRAME_COLOR[k])).map(([k, t]) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: FRAME_COLOR[k] }} />
              {t}
            </span>
          ))}
          {bareLand.length > 0 && (
            <span className="pointer-events-auto flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-slate-200 pt-1.5 text-slate-600" data-testid="dwg3d-land-bare">
              Dinding tanah belum punya struktur.
              {onSite && !locked && (
                <button type="button" className={`rounded-control bg-slate-900 px-2.5 font-semibold text-white hover:bg-slate-700 ${mobile ? 'min-h-[36px]' : 'min-h-[28px]'}`} title="Kolom induk, balok induk, sloof, dan pondasi. Ikut masuk RAB." onClick={() => onSite(withLandFrame(site))} data-testid="dwg3d-land-add">
                  Tambah struktur tanah
                </button>
              )}
            </span>
          )}
        </div>
      )}
      {besi && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 flex-wrap justify-center gap-x-3 gap-y-1 rounded-card bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow" data-testid="dwg3d-rebar-legend">
          {(Object.keys(REBAR3_LABEL) as Rebar3Type[]).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-4 rounded-full" style={{ background: REBAR3_COLOR[k] }} />
              {REBAR3_LABEL[k]}
            </span>
          ))}
        </div>
      )}
      {isReal && (photoOk === false || (render === 'SUPER' && superOk === false)) && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-600 shadow" data-testid="dwg3d-real-loading">
          {photoOk === false ? 'Memuat tekstur foto…' : 'Memuat tanaman & perabot 3D…'}
        </div>
      )}
      {shot && (
        <div
          className="absolute bottom-3 left-1/2 z-20 flex w-[min(28rem,calc(100%-1.5rem))] -translate-x-1/2 flex-col gap-2 rounded-card border border-slate-200 bg-white/95 p-3 text-xs text-slate-700 shadow-lg backdrop-blur"
          data-testid="dwg3d-shot-panel"
        >
          <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
            <span>
              {shot.preparing
                ? 'Menyiapkan Render Foto…'
                : shot.samples >= shot.target
                  ? 'Render Foto selesai'
                  : `Render Foto: ${shot.samples} / ${shot.target} sampel`}
            </span>
            <span data-testid="dwg3d-shot-pct">{shot.preparing ? '' : `${Math.min(100, Math.round((shot.samples / shot.target) * 100))}%`}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-primary transition-[width]" style={{ width: `${shot.preparing ? 2 : Math.min(100, (shot.samples / shot.target) * 100)}%` }} />
          </div>
          <div className="text-[0.6875rem] text-slate-500">
            {shot.samples >= shot.target
              ? 'Unduh gambarnya, atau tutup untuk kembali bergerak.'
              : 'Gambar makin halus seiring waktu. Jangan gerakkan kamera; bergerak = render dibatalkan.'}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50 disabled:opacity-50"
              onClick={downloadShot}
              disabled={shot.preparing}
              data-testid="dwg3d-shot-download"
            >
              <Download className="h-3.5 w-3.5" /> Unduh PNG
            </button>
            <button
              type="button"
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"
              onClick={stopShot}
              data-testid="dwg3d-shot-close"
            >
              <X className="h-3.5 w-3.5" /> Tutup
            </button>
          </div>
        </div>
      )}
      {shotErr && !shot && (
        <div className="absolute bottom-3 left-1/2 z-20 max-w-[90%] -translate-x-1/2 rounded-control border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 shadow-md" role="alert">
          Render Foto tidak bisa dijalankan di perangkat ini ({shotErr}).
        </div>
      )}
      {modelErr && (
        <div className="absolute left-1/2 top-3 z-20 max-w-[90%] -translate-x-1/2 rounded-control border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 shadow-md" role="alert" data-testid="dwg3d-error">
          Model 3D gagal dibuat dari denah ini ({modelErr}). Kembali ke 2D untuk mengedit.
        </div>
      )}
      <div ref={tipRef} className="pointer-events-none absolute z-10 whitespace-nowrap rounded-control border border-slate-200 bg-white px-2 py-1 text-[0.6875rem] font-semibold text-slate-800 shadow-md" style={{ display: 'none' }} data-testid="dwg3d-tip" />

      {/* Revisi 20 Des: mode 3D per kategori = 1 tombol ikon; ketuk/klik berulang untuk berganti mode. Desktop: hover = nama. */}
      <div ref={sunBox} className="absolute left-3 top-3 z-10 flex flex-col gap-1.5" role="toolbar" aria-label="Mode 3D" data-testid="dwg3d-modes">
        {(() => {
          type Cat = { k: string; name: string; icon: ReactNode; opts: readonly (readonly [string, string, string])[]; cur: string; set: (v: string) => void };
          const cats: Cat[] = [
            { k: 'frame', name: 'Struktur', icon: <Columns3 />, cur: frameSet === 'ON' ? 'ON' : 'OFF', set: (v) => { setFrame(v as 'OFF' | 'ON'); setStepPop(null); setRoomPop(null); }, opts: [['OFF', 'Seluruh bangunan', 'Dinding, atap, dan isinya tampil'], ['ON', 'Struktur saja', 'Cakar ayam, sloof, kolom, balok, dak, tangga, sampai rangka atap']] },
            { k: 'mep', name: 'MEP', icon: <PlugZap />, cur: frameSet === 'MEP' ? 'ON' : 'OFF', set: (v) => { setFrame(v === 'ON' ? 'MEP' : 'OFF'); setStepPop(null); setRoomPop(null); }, opts: [['OFF', 'Seluruh bangunan', 'Dinding, atap, dan isinya tampil'], ['ON', 'Mode MEP', 'Lampu, kabel, saklar, stopkontak, dan pipa berwarna per jenis; ruangannya transparan']] },
            ...(mep ? [{ k: 'flow', name: 'Aliran', icon: <Waves />, cur: flowSet ? 'ON' : 'OFF', set: (v: string) => { setFlow(v === 'ON'); setFlowRun(true); setFlowKey(null); setSwPop(null); }, opts: [['OFF', 'Diam', 'Kabel dan pipa tidak bergerak'], ['ON', 'Lihat aliran', 'Garis berjalan menurut arah listrik dan air. Klik kran atau lampu untuk melihat jalurnya saja']] as const }] : []),
            { k: 'render', name: 'Tampilan', icon: <Box />, cur: renderSet, set: (v) => setRender(v as Render3), opts: [['WIRE', 'Wireframe', 'Garis saja'], ['HIDDEN', 'Hidden Line', 'Garis + muka tertutup'], ['REAL', 'Realistis', 'Material bertekstur, cahaya matahari & bayangan'], ['SUPER', 'Super Realistis', 'Realistis + semak & rumput 3D, perabot sungguhan, lantai per jenis ruangan, Render Foto kualitas tinggi']] },
            { k: 'wall', name: 'Dinding', icon: <BrickWall />, cur: wallSet, set: (v) => setWallMode(v as WallMode3), opts: [['UP', 'Tegak', 'Semua dinding setinggi aslinya'], ['CUT', 'Potong', 'Dinding yang menghalangi pandangan dipendekkan'], ['DOWN', 'Rendah', 'Semua dinding dipendekkan']] },
            { k: 'door', name: 'Bukaan', icon: <DoorOpen />, cur: doorMode, set: (v) => setDoorMode(v as DoorMode3), opts: [['AUTO', 'Otomatis', 'Pintu, jendela & pagar terbuka saat kamera mendekat'], ['OPEN', 'Buka', 'Semua pintu, jendela swing & pagar terbuka'], ['CLOSED', 'Tutup', 'Semua tertutup']] },
            ...(model.items.some((it) => it.kind === 'TRUSS')
              ? [{ k: 'roof', name: 'Atap', icon: <House />, cur: roofMode, set: (v: string) => setRoofMode(v as RoofMode3), opts: [['COVER', 'Penutup', 'Penutup atap saja'], ['FRAME', 'Rangka', 'Rangka atap saja: kuda-kuda & reng baja ringan'], ['BOTH', 'Keduanya', 'Penutup atap + rangka di bawahnya']] as const }]
              : []),
            { k: 'paint', name: 'Cat', icon: <PaintRoller />, cur: paintSet, set: (v) => setPaintMode(v as PaintMode3), opts: [['OFF', 'Tidak dicat', 'Dinding & struktur apa adanya, tanpa plester'], ['ON', 'Dicat', 'Dinding diplester, diaci & dicat (2 cm per muka; warna per ruangan/sisi di Edit Ruangan › Warna Cat), menutupi kolom, balok & ring']] },
            ...(isReal
              ? [{ k: 'finish', name: 'Tekstur dinding', icon: <SwatchBook />, cur: finish, set: (v: string) => setFinish(v as WallFinish), opts: [['HALUS', 'Cat halus', 'Dinding diaci rata lalu dicat, bersih tanpa bercak'], ['ROLL', 'Cat bertekstur', 'Bintik halus bekas roll (kulit jeruk)'], ['KAMPROT', 'Kamprot', 'Semprotan kasar, biasanya untuk dinding luar'], ['SEMEN', 'Semen ekspos', 'Acian semen abu-abu; warna cat ikut mewarnai semennya']] as const }]
              : []),
          ];
          return cats.filter((c) => !only || c.k === 'frame' || c.k === 'mep' || c.k === 'flow').map((c) => {
            const i = Math.max(0, c.opts.findIndex((o) => o[0] === c.cur));
            const [, label, desc] = c.opts[i];
            const next = c.opts[(i + 1) % c.opts.length];
            const on = c.k === 'paint' || c.k === 'frame' || c.k === 'mep' || c.k === 'flow' ? c.cur === 'ON' : false;
            return (
              <div key={c.k} className="group relative flex items-center">
                <button
                  type="button"
                  className={`relative grid h-10 w-10 place-items-center rounded-card border bg-white/95 text-slate-700 shadow-md backdrop-blur hover:bg-slate-50 [&_svg]:h-[1.125rem] [&_svg]:w-[1.125rem] ${on ? 'border-primary ring-2 ring-primary/60' : 'border-slate-200'}`}
                  onClick={() => {
                    c.set(next[0]);
                    flash(`${c.name}: ${next[1]}`);
                  }}
                  aria-label={`${c.name}: ${label}. Ketuk untuk ganti ke ${next[1]}`}
                  data-testid={`dwg3d-mode-${c.k}`}
                  data-mode={c.cur}
                >
                  {c.icon}
                  <span className="absolute -bottom-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-slate-800 px-1 text-[0.5625rem] font-bold text-white">{i + 1}</span>
                </button>
                {!mobile && (
                  <span className="pointer-events-none absolute left-12 top-1/2 z-20 hidden -translate-y-1/2 whitespace-nowrap rounded-control border border-slate-200 bg-white px-2 py-1 text-[0.6875rem] text-slate-700 shadow-md group-hover:block" data-testid={`dwg3d-mode-${c.k}-tip`}>
                    <b className="text-slate-900">{c.name}: {label}</b>
                    <span className="block text-slate-500">{desc}</span>
                    <span className="block text-slate-400">Klik → {next[1]}</span>
                  </span>
                )}
              </div>
            );
          });
        })()}
        {/* Revisi 20 Des: panel Matahari (siang/malam) dibuka/tutup lewat ikon matahari di mode Realistis. */}
        {isReal && (
          <button
            type="button"
            className={`relative grid h-10 w-10 place-items-center rounded-card border bg-white/95 text-slate-700 shadow-md backdrop-blur hover:bg-slate-50 [&_svg]:h-[1.125rem] [&_svg]:w-[1.125rem] ${sunOpen ? 'border-primary ring-2 ring-primary/60' : 'border-slate-200'}`}
            onClick={() => setSunOpen((v) => !v)}
            aria-pressed={sunOpen}
            aria-label={sunOpen ? 'Tutup panel Matahari' : 'Buka panel Matahari (siang/malam, posisi matahari, pendar lampu)'}
            title={`${sunElev > 0 ? 'Siang' : 'Malam'}: atur siang/malam, posisi matahari & pendar lampu`}
            data-night={sunElev > 0 ? undefined : 'true'}
            data-testid="dwg3d-sun-toggle"
          >
            {sunElev > 0 ? <SunMedium /> : <Moon />}
          </button>
        )}
        {isReal && sunOpen && (
          <div className="absolute left-14 top-0 flex w-[17rem] max-w-[calc(100vw-5rem)] flex-col gap-1 rounded-card border border-slate-200 bg-white/95 p-2 shadow-md backdrop-blur" role="group" aria-label="Matahari" data-testid="dwg3d-sun">
            <div className="flex items-center gap-1">
              <span className="px-0.5 text-[0.6875rem] font-bold uppercase tracking-wide text-slate-500">Matahari</span>
              <button type="button" className={seg(sunElev > 0)} aria-pressed={sunElev > 0} onClick={() => setSun((v) => ({ ...v, hour: 10 }))} data-testid="dwg3d-day">
                Siang
              </button>
              <button type="button" className={seg(sunElev <= 0)} aria-pressed={sunElev <= 0} onClick={() => setSun((v) => ({ ...v, hour: 20 }))} data-testid="dwg3d-night">
                Malam
              </button>
              <button
                type="button"
                className="ml-auto text-[0.6875rem] font-semibold text-slate-500 underline-offset-2 hover:underline"
                onClick={() => setSunLoc((v) => !v)}
                aria-expanded={sunLoc}
                data-testid="dwg3d-sun-loc"
              >
                Lokasi
              </button>
            </div>
            <label className="flex items-center gap-2 text-[0.6875rem] text-slate-600">
              <span className="w-12 shrink-0">Jam</span>
              <input
                type="range"
                min={0}
                max={24}
                step={0.25}
                value={sun.hour}
                onChange={(e) => setSun((v) => ({ ...v, hour: Number(e.target.value) }))}
                className="min-w-0 flex-1 accent-primary"
                aria-label="Jam (posisi matahari harian)"
                data-testid="dwg3d-sun-hour"
              />
              <span className="w-10 text-right font-semibold tabular-nums text-slate-800">{hourLabel(sun.hour)}</span>
            </label>
            <label className="flex items-center gap-2 text-[0.6875rem] text-slate-600">
              <span className="w-12 shrink-0">Tanggal</span>
              <input
                type="range"
                min={1}
                max={365}
                step={1}
                value={sun.day}
                onChange={(e) => setSun((v) => ({ ...v, day: Number(e.target.value) }))}
                className="min-w-0 flex-1 accent-primary"
                aria-label="Tanggal (posisi matahari tahunan)"
                data-testid="dwg3d-sun-day"
              />
              <span className="w-10 text-right font-semibold tabular-nums text-slate-800">{dayLabel(sun.day)}</span>
            </label>
            {!!model.lamps?.length && (
              <label className="flex items-center gap-2 border-t border-slate-200 pt-1 text-[0.6875rem] text-slate-600">
                <span className="shrink-0">Pendar lampu</span>
                <input
                  type="range"
                  min={0}
                  max={150}
                  step={5}
                  value={glow}
                  onChange={(e) => setGlow(Number(e.target.value))}
                  className="min-w-0 flex-1 accent-primary"
                  aria-label="Pendar lampu (persen)"
                  title="Mengatur silaunya saja. Terang ruangan tidak berubah."
                  data-testid="dwg3d-lamp-glow"
                />
                <span className="w-10 text-right font-semibold tabular-nums text-slate-800">{glow}%</span>
              </label>
            )}
            {sunLoc && (
              <>
                <label className="flex items-center gap-2 text-[0.6875rem] text-slate-600">
                  <span className="w-12 shrink-0">Utara</span>
                  <input
                    type="range"
                    min={0}
                    max={359}
                    step={1}
                    value={sun.north}
                    disabled={!!site.north}
                    onChange={(e) => setSun((v) => ({ ...v, north: Number(e.target.value) }))}
                    className="min-w-0 flex-1 accent-primary"
                    aria-label="Arah utara denah (derajat searah jarum jam dari atas denah)"
                    data-testid="dwg3d-sun-north"
                  />
                  <span className="w-10 text-right font-semibold tabular-nums text-slate-800">{sun.north}°</span>
                </label>
                <label className="flex items-center gap-2 text-[0.6875rem] text-slate-600">
                  <span className="w-12 shrink-0">Lintang</span>
                  <input
                    type="number"
                    min={-60}
                    max={60}
                    step={0.1}
                    value={sun.lat}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (isFinite(n)) setSun((v) => ({ ...v, lat: Math.max(-60, Math.min(60, n)) }));
                    }}
                    className="w-20 rounded-control border border-slate-300 px-1.5 py-0.5 text-right text-xs"
                    aria-label="Lintang lokasi (derajat, selatan negatif)"
                    data-testid="dwg3d-sun-lat"
                  />
                  <span className="text-[0.625rem] text-slate-400">° (LS negatif, mis. Makassar −5,1)</span>
                </label>
                <div className="text-[0.625rem] leading-snug text-slate-400">{site.north ? 'Utara mengikuti kompas denah.' : 'Utara 0° = arah atas denah.'} Jam = waktu matahari setempat.</div>
              </>
            )}
          </div>
        )}
      </div>
      {walk && walkAt && !shot && (
        <WalkBar site={site} at={walkAt} floors={[...model.base.keys()].sort((a, b) => a - b)} low={mep} mobile={mobile} onFloor={goFloor} />
      )}
      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full bg-slate-900/85 px-3 py-1.5 text-xs font-semibold text-white shadow-lg" role="status" data-testid="dwg3d-toast">
          {toast}
        </div>
      )}

      {/* Revisi 20 Des: klik ruangan → pilih + tombol Edit Ruangan & Informasi (tidak langsung membuka Edit Ruangan). */}
      {roomPop && selectedRoomId === roomPop.id && !shot && (
        <div
          className="absolute z-30 flex flex-col gap-1.5"
          style={{ left: Math.max(8, Math.min(roomPop.x + 10, (boxRef.current?.clientWidth ?? 400) - (onSite ? 430 : 290))), top: Math.max(8, Math.min(roomPop.y + 10, (boxRef.current?.clientHeight ?? 400) - (roomPop.info ? 360 : 60))) }}
          data-testid="dwg3d-room-pop"
        >
          <div className="flex items-center gap-1 rounded-card border border-slate-200 bg-white p-1 shadow-lg">
            <span className="max-w-[9rem] truncate px-1.5 text-xs font-bold text-slate-800">{model.labels.find((l) => l.roomId === roomPop.id)?.name.split(' · ')[0] ?? 'Ruangan'}</span>
            {onEditRoom && (
              <button
                type="button"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-primary px-3 text-xs font-bold text-slate-900 hover:brightness-95"
                onClick={() => {
                  setRoomPop(null);
                  onEditRoom(roomPop.id);
                }}
                data-testid="dwg3d-room-edit"
              >
                <PencilLine className="h-3.5 w-3.5" /> Edit Ruangan
              </button>
            )}
            {onSite && !locked && (
              <button
                type="button"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => {
                  setWallEdit(roomPop.id);
                  setRoomPop(null);
                }}
                data-testid="dwg3d-room-wall"
              >
                <BrickWall className="h-3.5 w-3.5" /> Edit Dinding
              </button>
            )}
            {renderRoomInfo && (
              <button
                type="button"
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-full border px-3 text-xs font-semibold hover:bg-slate-50 ${roomPop.info ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-300 bg-white text-slate-700'}`}
                aria-pressed={roomPop.info}
                onClick={() => setRoomPop({ ...roomPop, info: !roomPop.info })}
                data-testid="dwg3d-room-info"
              >
                <Info className="h-3.5 w-3.5" /> Informasi
              </button>
            )}
            <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={() => setRoomPop(null)} aria-label="Tutup">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {roomPop.info && renderRoomInfo && <div className="max-h-[60vh] w-[22rem] max-w-[86vw]">{renderRoomInfo(roomPop.id, () => setRoomPop({ ...roomPop, info: false }))}</div>}
        </div>
      )}

      {/* Klik tangga, trap, mezzanine, atau split level → pilih + tombol Edit. */}
      {turnF && onMoveFurn && !locked && !shot && !wallEdit && <FurnTurn3D ref={furnRef} key={turnF.id} f={turnF} mobile={mobile} pose={furnPose} onTurn={onMoveFurn} requestDraw={redraw} />}
      {stepPop && step && onEditStep && !locked && !shot && (stepPop.key.startsWith('furn:') || stepPop.key === `stair:${stairId}` || stepPop.key === `mezz:${mezzId}`) && (
        <div
          className="absolute z-30 flex items-center gap-1 rounded-card border border-slate-200 bg-white p-1 shadow-lg"
          style={{ left: Math.max(8, Math.min(stepPop.x + 10, (boxRef.current?.clientWidth ?? 400) - (turnF ? (mobile ? 340 : 390) : 330))), top: Math.max(8, Math.min(stepPop.y + (turnF ? -70 : 10), (boxRef.current?.clientHeight ?? 400) - 60)) }}
          data-testid="dwg3d-step-pop"
        >
          <span className={`${turnF ? 'max-w-[9rem] max-[429px]:max-w-[4.75rem]' : 'max-w-[9rem]'} truncate px-1.5 text-xs font-bold text-slate-800`}>{step.name}</span>
          {turnF && onMoveFurn && (
            <button type="button" className="inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50" onClick={() => onMoveFurn(quarterTurn(turnF))} aria-label="Putar 90°" title="Putar 90°. Untuk sudut lain, seret pegangan putarnya." data-testid="dwg3d-furn-turn">
              <RotateCw className="h-3.5 w-3.5" /> Putar 90°
            </button>
          )}
          <button
            type="button"
            className="inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-full bg-primary px-3 text-xs font-bold text-slate-900 hover:brightness-95"
            onClick={() => {
              setStepPop(null);
              onEditStep(stepPop.key);
            }}
            data-testid="dwg3d-step-edit"
          >
            <PencilLine className="h-3.5 w-3.5" /> {step.edit}
          </button>
          <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={() => setStepPop(null)} aria-label="Tutup">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {wallEdit && onSite && !locked && !shot && (
        <WallShape3D ref={wallRef} key={wallEdit} site={site} roomId={wallEdit} base={model.base.get(site.rooms.find((r) => r.id === wallEdit)?.floor ?? 1) ?? 0} mobile={mobile} onSite={onSite} onClose={() => setWallEdit(null)} requestDraw={redraw} />
      )}

      {lispKey && onSite && onLisp && !locked && !shot && !wallEdit && (
        <Lisplang3D ref={lispRef} site={site} runKey={lispKey} floor={floor} base={model.base.get(floor) ?? 0} dot={lispDot} mobile={mobile} onSite={onSite} onDot={(i) => onLisp(lispKey, i)} requestDraw={redraw} />
      )}

      {rosterId && onSite && !locked && !shot && !wallEdit && <Roster3D ref={rosterRef} key={rosterId} site={site} id={rosterId} floor={floor} base={model.base.get(floor) ?? 0} mobile={mobile} onSite={onSite} requestDraw={redraw} />}

      {tplPlace && onTplPose && onSite && !locked && !shot && !wallEdit && <TemplateFrame3D ref={tplRef} place={tplPlace} floor={floor} base={model.base.get(tplPlace.t.kind === 'HOUSE' ? 1 : tplPlace.floor) ?? 0} onPose={onTplPose} requestDraw={redraw} />}
      {landId && onSite && !locked && !shot && !wallEdit && <Land3D ref={landRef} key={landId} site={site} id={landId} mobile={mobile} onSite={onSite} requestDraw={redraw} />}
      {mezzId && onSite && !locked && !shot && !wallEdit && <Mezz3D ref={mezzRef} key={mezzId} site={site} id={mezzId} mobile={mobile} onSite={onSite} requestDraw={redraw} />}
      {tankId && onSite && !locked && !shot && !wallEdit && <Tank3D ref={tankRef} key={tankId} site={site} id={tankId} mobile={mobile} onSite={onSite} requestDraw={redraw} />}
      {pipeSel && onSite && onPipeSel && !locked && !shot && !wallEdit && <Pipe3D ref={pipeRef} key={pipeSel} site={site} sel={pipeSel} path={pipePath ?? null} more={pipeMore} at={pipeAt} mobile={mobile} onSite={onSite} onSelect={onPipeSel} onError={onPipeError ?? (() => {})} requestDraw={redraw} />}
      {bathId && onSite && !locked && !shot && !wallEdit && <Bath3D ref={bathRef} key={bathId} site={site} id={bathId} floor={floor} mobile={mobile} onSite={onSite} requestDraw={redraw} />}
      {archId && onSite && !locked && !shot && !wallEdit && <Arch3D ref={archRef} key={archId} site={site} id={archId} floor={floor} base={model.base.get(floor) ?? 0} mobile={mobile} onSite={onSite} requestDraw={redraw} />}
      {cornerId && onSite && onCornerSelect && !locked && !shot && !wallEdit && <Corner3D ref={cornerRef} site={site} id={cornerId} floor={floor} base={model.base.get(floor) ?? 0} mobile={mobile} onSite={onSite} onSelect={onCornerSelect} requestDraw={redraw} />}
      {selectedOpKey && onSite && !locked && !shot && !wallEdit && <Cant3D ref={cantRef} key={selectedOpKey} site={site} opKey={selectedOpKey} base={model.base.get(floor) ?? 0} mobile={mobile} onSite={onSite} requestDraw={redraw} />}

      {/* Reset kamera + Render Foto (HP: tombol ikon) + bantuan kontrol */}
      <div className="absolute right-3 top-3 z-10 flex flex-col items-end gap-2">
        <button
          type="button"
          className={mobile ? 'grid h-10 w-10 place-items-center rounded-card border border-slate-200 bg-white/95 text-slate-700 shadow-md hover:bg-slate-50' : 'inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3 text-xs font-semibold text-slate-700 shadow-md hover:bg-slate-50'}
          onClick={() => (walk ? goFloor(walkAt?.floor ?? floorSet) : resetCamera())}
          title={walk ? 'Kembali ke titik awal lantai ini' : 'Reset kamera'}
          aria-label="Reset kamera"
          data-testid="dwg3d-reset"
        >
          <RotateCcw className={mobile ? 'h-[1.125rem] w-[1.125rem]' : 'h-3.5 w-3.5'} /> {!mobile && 'Reset kamera'}
        </button>
        {mobile ? (
          <button
            type="button"
            className={`grid h-10 w-10 place-items-center rounded-card border bg-white/95 text-slate-700 shadow-md hover:bg-slate-50 ${walk ? 'border-primary ring-2 ring-primary/60' : 'border-slate-200'}`}
            onClick={() => startWalk(!walk)}
            aria-pressed={walk}
            aria-label={walk ? 'Mode Jalan menyala. Ketuk untuk kembali terbang' : 'Jalan: berjalan kaki di dalam rumah'}
            data-testid="dwg3d-walk"
          >
            <Footprints className="h-[1.125rem] w-[1.125rem]" />
          </button>
        ) : (
          <div className="inline-flex rounded-full border border-slate-200 bg-white/95 p-0.5 text-xs font-semibold shadow-md" role="group" aria-label="Cara bergerak">
            <button type="button" className={`min-h-[30px] rounded-full px-3 ${walk ? 'text-slate-600 hover:bg-slate-100' : 'bg-primary/20 text-slate-900 ring-1 ring-primary'}`} aria-pressed={!walk} onClick={() => walk && startWalk(false)} title="Kamera bebas, juga untuk melihat rumah dari luar" data-testid="dwg3d-fly">
              Terbang
            </button>
            <button type="button" className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-full px-3 ${walk ? 'bg-primary/20 text-slate-900 ring-1 ring-primary' : 'text-slate-600 hover:bg-slate-100'}`} aria-pressed={walk} onClick={() => !walk && startWalk(true)} title="Berjalan kaki: naik turun tangga, dinding menahan" data-testid="dwg3d-walk">
              <Footprints className="h-3.5 w-3.5" /> Jalan
            </button>
          </div>
        )}
        {isReal && !shot && (
          <button
            type="button"
            className={mobile ? 'grid h-10 w-10 place-items-center rounded-card border border-primary/50 bg-white/95 text-slate-800 shadow-md hover:bg-primary/10' : 'inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-primary/40 bg-white/95 px-3 text-xs font-semibold text-slate-800 shadow-md hover:bg-primary/10'}
            onClick={() => void startShot()}
            title="Render foto realistis (path tracing) dari posisi kamera sekarang. Kamera jangan digerakkan selama proses."
            aria-label="Render Foto"
            data-testid="dwg3d-shot"
          >
            <Camera className={mobile ? 'h-[1.125rem] w-[1.125rem]' : 'h-3.5 w-3.5'} /> {!mobile && 'Render Foto'}
          </button>
        )}
        {!mobile &&
          (help ? (
            <div className="w-60 rounded-card border border-slate-200 bg-white/95 p-2.5 text-[0.6875rem] leading-relaxed text-slate-700 shadow-md backdrop-blur" data-testid="dwg3d-help">
              <div className="mb-1 flex items-center justify-between">
                <b className="text-xs text-slate-900">Kontrol 3D</b>
                <button type="button" className="grid h-6 w-6 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={() => setHelp(false)} aria-label="Tutup bantuan">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {walk ? (
                <>
                  <div><b>Panah / W A S D</b> berjalan</div>
                  <div><b>Shift</b> berlari</div>
                  <div><b>Seret</b> menoleh</div>
                  <div><b>Klik lantai, tanah, atau anak tangga</b> pindah ke sana</div>
                  <div><b>Tombol lantai</b> pindah ke titik awal lantai itu</div>
                  <div><b>Esc</b> kembali ke mode Terbang</div>
                </>
              ) : (
                <>
                  <div><b>W A S D</b> maju · kiri · mundur · kanan</div>
                  <div><b>Q / E</b> turun / naik</div>
                  <div><b>Shift</b> bergerak lebih cepat</div>
                  <div><b>Tahan roda scroll</b> + gerak mouse = putar &amp; tilting (atau klik kanan)</div>
                  <div><b>Putar roda</b> maju/mundur searah pandangan</div>
                  <div><b>Jalan</b> berjalan kaki, naik turun tangga</div>
                </>
              )}
              {!locked && (
                <>
                  <div><b>Klik lantai ruangan</b> pilih ruangan → tombol Edit Ruangan / Informasi</div>
                  <div><b>Klik pintu / jendela</b> buka Edit Pintu/Jendela</div>
                  <div><b>Klik tangga / trap / mezzanine</b> pilih → tombol Edit</div>
                  <div><b>Seret furniture</b> pindahkan (klik = Putar & Edit)</div>
                </>
              )}
              <div><b>Klik saklar / meteran listrik</b> nyalakan &amp; matikan lampu. Garis kuning di saklar = semua lampunya mati</div>
              <div><b>Ikon kiri atas</b> klik berulang untuk ganti Struktur · MEP · Tampilan · Dinding · Bukaan · Atap · Cat{isReal ? ' · Tekstur dinding' : ''}</div>
            </div>
          ) : (
            <button type="button" className="grid h-8 w-8 place-items-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-md hover:bg-slate-50" onClick={() => setHelp(true)} title="Kontrol 3D" aria-label="Kontrol 3D" data-testid="dwg3d-help-open">
              <Keyboard className="h-4 w-4" />
            </button>
          ))}
      </div>

      {/* Revisi 20 Des: HP = 2 analog — kiri putar/tilting kamera, kanan gerak (pengganti W A S D) + naik/turun. */}
      {mobile && !shot && (
        <>
          <div className="absolute bottom-4 left-3 z-10" data-testid="dwg3d-stick-look-wrap">
            <Stick
              label="Kamera"
              testId="dwg3d-stick-look"
              onMove={(x, y) => {
                const c = ctx.current;
                if (c) c.stickLook = [x, y];
              }}
            />
          </div>
          <div className="absolute bottom-4 right-3 z-10 flex items-end gap-1.5" data-testid="dwg3d-pad">
            <div className={walk ? 'hidden' : 'flex flex-col gap-1.5'}>
              {padBtn('e', <ChevronUp className="h-4 w-4" />, 'Naik')}
              {padBtn('q', <ChevronDown className="h-4 w-4" />, 'Turun')}
            </div>
            <Stick
              label="Gerak"
              testId="dwg3d-stick-move"
              onMove={(x, y) => {
                const c = ctx.current;
                if (c) c.stickMove = [x, y];
              }}
            />
          </div>
        </>
      )}
      {shotImg && (
        <div className="absolute inset-0 z-40 grid place-items-center bg-slate-900/70 p-4" data-testid="dwg3d-shot-preview">
          <div className="flex max-h-full w-[min(40rem,100%)] flex-col gap-2 rounded-card bg-white p-3 shadow-xl">
            <div className="flex items-center justify-between text-sm font-bold text-slate-900">
              <span>Render Foto</span>
              <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={() => { URL.revokeObjectURL(shotImg.url); setShotImg(null); }} aria-label="Tutup pratinjau">
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shotImg.url} alt="Render Foto 3D" className="max-h-[60vh] w-full rounded-control object-contain" />
            <div className="text-[0.6875rem] text-slate-500">{mobile ? 'Tekan Bagikan › Simpan Gambar, atau tekan lama gambar lalu pilih Simpan ke Foto.' : 'Berkas PNG sudah diunduh. Bila tidak muncul, klik kanan gambar › Simpan gambar.'}</div>
            <div className="flex flex-wrap justify-end gap-2">
              <a href={shotImg.url} download={shotImg.file.name} className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-bold text-slate-900" data-testid="dwg3d-shot-save">
                <Download className="h-3.5 w-3.5" /> Unduh PNG
              </a>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <button
                  type="button"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                  onClick={() => void navigator.share({ files: [shotImg.file], title: 'Render Foto RaB.Ku' }).catch(() => undefined)}
                >
                  <Share2 className="h-3.5 w-3.5" /> Bagikan
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function disposeBuilt(b: Built | null) {
  if (!b) return;
  for (const p of b.parts) {
    p.mesh.geometry.dispose();
    p.edges.geometry.dispose();
  }
  const mats = new Set<THREE.Material>();
  for (const p of b.parts) {
    mats.add(p.mesh.material as THREE.Material);
    mats.add(p.edges.material as THREE.Material);
  }
  // Material mode Realistis dipakai ulang (cache RealKit) — tidak dibuang di sini.
  mats.forEach((m) => !m.userData.kit && m.dispose());
  b.group.parent?.remove(b.group);
}
