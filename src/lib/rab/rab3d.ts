/**
 * Mode 3D Editor DWG (tahap awal): model massa bangunan dari data denah yang sama dengan kanvas 2D.
 * Satuan meter. Denah (x, y) → 3D (x, z, y): sumbu tegak = z (di three.js menjadi Y).
 * Isi: dinding per garis as (bolong pintu/jendela), pelat lantai per ruangan (bolong void), kolom,
 * tangga (blok per anak tangga), dinding kuda-kuda & bidang atap rooftop, railing/parapet sisi terbuka.
 * Murni hitungan (tanpa three.js) supaya bisa dipakai ulang & diuji.
 */
import { areaGrass } from './rabGrass';
import { roomTile, tileColor, tileFrame } from './rabFloorTile';
import { hasWallTiles, wallTileItems } from './rabWallTile';
import { clipPiece, wallShapeOf, wallSideH, type LineShape } from './rabWallShape';
import { beamHosts, formedWallBeams, wallBeamDims, wallBeamSpans } from './rabWallBeam';
import type { RabFurniture, RabMcb, RabOpeningType, RabPlumbPipe, RabRoom, RabSiteModel, RabTileKind, RabTileSurface, RoofTileProfile } from '@/types/rab';
import { drawWallT, floorKey, layoutSite, placeOpenings, roomEdges, roomPolyOf, type PlacedOpening, type Rect } from './rabPlan';
import { distToSeg, lineKey, linePoint, pointInPoly, polyArea, relToWorld, sideFromTo, type LineO, type Pt } from './rabGeom';
import { OPEN_BEAM, headRuns, openHeadOf } from './rabOpenHead';
import { mergeIntervals, roomOpenIntervals, subtractIntervals } from './rabRooms';
import { anyBeamOff, areaHasDak, areaWallBeams, autoBeamSegs, beamAtTop, beamTopFloor, columnDims, columnsOf, footCenter, parapetSkip, slabBeamSpans, sloofSegments, structureOf } from './rabStructure';
import { frameLines, wallLines } from './rabPlan';
import { headHeight, KUSEN, openingZ } from './rabOpeningSize';
import { isCustom, MULLION, paneLayout } from './rabWindowPanes';
import { CANOPY_OUT, isGarage, isTrack, panelCells, sectionsOf, slatsOf, TRACK_R } from './rabGarage';

export { openingZ };
import { hasInnerSlab } from './rabRoomExtras';
import { distToPoly, finishEdges, finishSpan, parapetMatOf } from './rabFinishing';
import { PARAPET_FRAME_MIN_H, PARAPET_RING_H, parapetRingH, parapetColExtra, parapetFrames, parapetSpans } from './rabParapetFrame';
import { BURIED_KINDS, INCH_MM, OUTLET_KINDS, PIPE_COLOR, ventsOf, zAt } from './rabPlumbing';
import { furnSize, TOWER_DIM, towerVol } from './rabFurniture';
import { pipeItems } from './rab3dPipe';
import { pipeNetOf } from './rabPipeNet';
import { isSlab3, rebar3, type Rebar3Cage } from './rab3dRebar';
import { fixtureZ, WALL_FIXTURES } from './rabFixture';
import { fixtureParts, pointParts, SAN_FURN } from './rab3dSan';
import { railingGeom, stairGeometry, stairsOn, stairSurfaceZ, stairSloofRect } from './rabStairs';
import { stairParts, type P3 as SP3 } from './rabStairSoffit';
import { roadGeom } from './rabRoad';
import { extraWallMiter, extraWallSegs } from './rabExtraWall';
import { kudaFrame, kudaVoid, roofLinesOf, voidBox } from './rabRooftop';
import { planeMat } from './rabRoofMaterial';
import { roofColorOf } from './rabRoofElevation';
import { ridgeCaps } from './rabRoofTiles';
import { isRooftopRoom, kudaWallH, roofOf } from './rabRooftopIds';
import { roofPlanesOf } from './rabRoofMaterial';
import { ceilingClear, finishT } from './rabFloorFinish';
import { cantsOf, cantSupports, cantWorld } from './rabCantilever';
import { ARCH_DEEP, ARCH_FIELD_COLOR, ARCH_LIST_COLOR, archError, archItems, archMesh, deepSteps } from './rabArch';
import { cornerHole, cornersOf, cornerSide3 } from './rabCornerGlass';
import { lispHexas, lispOn } from './rabLisplang';
import { ROSTER_COLOR, rosterError, rosterHosts, rosterItems, rosterMesh, worldOf, type RosterItem } from './rabRoster';
import { normHex, PAINT_OUT_DEFAULT } from './rabPaint';
import { lintelDims, topianGeom, topianPainted } from './rabTopian';
import { beamDimsAt, buildingCenter, elev0, floorBases, floorWallH, fmtElev, GROUND_DIR, groundAt, ringDims, roomElev } from './rabElevation';
import { coverZ, clipUnder, columnUnderStair, fitPlane, floorDz, floorTilt, growPoly, slabToOuterFace, stairCeil, tiltAt, wallUnderStair } from './rab3dGeom';
import { bareCeilings, CAP_GAP, ceilingParts, ceilingTopZ, intersectPolys, roofCaps, subtractPolys, upperVoids } from './rabCeiling';
import { hasPeil, peilAt, retainWidth, slopeAnchor } from './rabPeil';
import { lineParam } from './rabGeom';
import { calcView } from './rabAreaRoom';
import { areaColumnPoints } from './rabAreaStruct';
import { bandQuad, landFrame, landWalls } from './rabPlotFrame';
import { voidEdgeBeams } from './rabVoidBeam';
import { ceilSteps, ceilZones, cutZones, hasCeilLevels } from './rabCeilLevels';
import { kelvinHex, lampMountZ, lampZAt, roomLamps, topianLamps, type PlacedLamp } from './rabLamp';
import { lampItems } from './rab3dLamp';
import { baseOn } from './rabBaseFace';
import { cutRun, ledsOf } from './rabLed';
import { leafSpans, SLIDE_LAP, splitOf } from './rabLeaves';
import { clipParts, isPanel, leafParts, mapX, panelParts, type PanelPart } from './rabPanel';
import { outlineOf, rectPoly } from './rabPanelShape';
import { plateMesh } from './rabPlate';
import { handleParts, shapeFit } from './rab3dHandle';
import { handleH } from './rabHandle';
import { grooveMesh, type V3 as GV3 } from './rabGroove';
import { decorItems, decorsOf } from './rabWallDecor';
import { fenceElev, gateElev } from './rabFence';
import { allElec, panelMcbs, type PlacedElec } from './rabElec';
import { cablesOf } from './rabCable';
import { cableItems, elecItems, panelWires } from './rab3dElec';
import { mezzLift, mezzOf, mezzParts } from './rabMezz';
import { landLamps, landOf, landParts, pitsOf, type LandPart, type LandTex } from './rabLand';
import { cutPits } from './rabLandGeom';
import { clipHalf } from './rabClip';
import { drainFloor } from './rabDrain';
import { bathItems, hostPt, nicheItems, nichesOf } from './rabBath';
import { plintSegments } from './rabPlint';
import { roofTruss } from './rabRoofTruss';
import { defaultNokPerM, downpipes, gablesOf, gutterEdges, rakeEdges, roofFrameOf } from './rabRoofFrame';

export type P3 = [number, number, number];

export type Solid3 =
  /** Balok tegak dari p0 ke p1 (denah), tebal t, tinggi z0..z1. */
  | { type: 'box'; p0: Pt; p1: Pt; t: number; z0: number; z1: number }
  /** Prisma poligon denah (boleh berlubang), z0..z1. */
  | { type: 'prism'; poly: Pt[]; holes?: Pt[][]; z0: number; z1: number; tilt?: [number, number, number] }
  /** Bidang datar 3D (cembung), mis. bidang atap. */
  | { type: 'face'; pts: P3[] }
  /** Revisi 17 Des: balok/pelat miring — 4 titik bawah + 4 titik atas yang bersesuaian. */
  | { type: 'hexa'; bot: SP3[]; top: SP3[] }
  /** Batang bulat dari a ke b (pipa, pegangan tangga), jari-jari r. */
  | { type: 'tube'; a: P3; b: P3; r: number }
  /** Balok kotak diputar di titik pusat (furnitur, cakar ayam, sanitasi): P × L, rot derajat. */
  | { type: 'obox'; x: number; y: number; w: number; l: number; rot: number; z0: number; z1: number; /** Update 22 Des: radius tepi (m) untuk benda empuk (kasur, sofa) di mode Realistis. */ round?: number }
  /** Update 22 Des: kumpulan segitiga datar (plafon) — hanya terlihat dari sisi normalnya (bawah). */
  | { type: 'tris'; tris: P3[] }
  /** Benda pejal dari segitiga (muka luar searah jarum jam terbalik di koordinat denah), mis. roster. */
  | { type: 'mesh'; tris: P3[]; /** Garis tepinya sudah ditentukan (muka yang dipecah-pecah). */ lines?: [P3, P3][]; /** Bukan benda tertutup: arah mukanya sudah benar. */ open?: true }
  /** Tabung tegak (tower air). */
  | { type: 'cyl'; x: number; y: number; r: number; z0: number; z1: number }
  /** Update 22 Des: kerucut terpancung tegak (kap lampu) — r0 di bawah, r1 di atas. */
  | { type: 'cone'; x: number; y: number; r0: number; r1: number; z0: number; z1: number }
  /** Pemipaan: selimut halus antar penampang (kloset) — tiap penampang jumlah titiknya sama, urut dari bawah ke atas. */
  | { type: 'loft'; rings: P3[][] }
  /** Revisi 3D 17 Des: garis saja (motif material atap: baris genteng, sambungan lembaran). */
  | { type: 'line'; segs: [P3, P3][] };

export type Kind3 =
  | 'WALL'
  | 'FLOOR'
  | 'COLUMN'
  | 'STAIR'
  | 'ROOF'
  | 'KUDA'
  | 'RAIL'
  | 'GLASS'
  | 'FRAME'
  | 'LEAF'
  | 'FURN'
  | 'PIPE'
  | 'SAN'
  | 'FOOT'
  | 'SLOOF'
  | 'BEAM'
  | 'TOPIAN'
  /** Lisplang beton di tepi dak & balok luar. */
  | 'LISP'
  | 'ROSTER'
  | 'ARCH'
  | 'ROAD'
  | 'LAND'
  | 'FENCE'
  /** Update 22 Des: plafon (Ceiling Clearance > 0) — menutup balok dari bawah. */
  | 'CEIL'
  /** Update 22 Des: lampu. */
  | 'LAMP'
  /** Update 22 Des: saklar, stopkontak, Rumah MCB, meteran & kabel listrik (kabel hanya dengan filter Kelistrikan). */
  | 'ELEC'
  | 'CABLE'
  /** QA 18 Des: rangka atap (kuda-kuda, gording, kaso) — opsi tampilan. */
  | 'TRUSS';

/** Batang baja ringan berpenampang kotak b × h dari a ke b (tinggi penampang di bidang tegak). */
function steelBar(a: P3, b: P3, w: number, h: number): Solid3 {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  const pl = Math.hypot(d[0], d[1]);
  const u = pl > 1e-6 ? [-d[1] / pl, d[0] / pl, 0] : [1, 0, 0];
  // v = tegak lurus batang & u.
  const v = [(d[1] * u[2] - d[2] * u[1]) / l, (d[2] * u[0] - d[0] * u[2]) / l, (d[0] * u[1] - d[1] * u[0]) / l];
  const p = (q: P3, i: number, j: number): P3 => [q[0] + (u[0] * i * w + v[0] * j * h) / 2, q[1] + (u[1] * i * w + v[1] * j * h) / 2, q[2] + (u[2] * i * w + v[2] * j * h) / 2];
  const s = (j: number): P3[] => [p(a, -1, j), p(b, -1, j), p(b, 1, j), p(a, 1, j)];
  return { type: 'hexa', bot: s(-1), top: s(1) };
}

/** Kunci lantai khusus untuk tampilan Ground (di bawah ±0,00: pondasi, sloof, pipa & sanitasi tanam). */
export const GROUND = -99;

/** Alat bertuas yang bisa diputar di 3D. */
export const TAPS: string[] = ['KRAN', 'KRAN_WC', 'SHOWER'];

export interface Item3 {
  kind: Kind3;
  floor: number;
  solid: Solid3;
  /** Pelat lantai: ruangan pemiliknya (untuk klik/pilih). */
  roomId?: string;
  /** Mode MEP: jenis instalasinya (warna & legenda), atau SHELL = bangunan yang tembus pandang. */
  mep?: MepKind | 'SHELL';
  /** Batch 24: dinding kuda-kuda / ampig beserta ring & kolom praktisnya (cat sendiri, lihat RabSiteModel.paint_gable). */
  gable?: true;
  /** Dinding, kolom & balok milik tanah (cat sendiri, lihat RabPlot.frame). */
  plotPart?: true;
  /** Dinding: kunci garis as (kelompok untuk filter Potong). */
  wallKey?: string;
  /** Dinding: varian tinggi penuh atau rendah (filter Dinding Rendah / Potong). */
  low?: boolean;
  /** Warna garis khusus (#rrggbb), mis. pipa. */
  color?: string;
  /** Revisi 3D 17 Des: balok — Balok Struktur Lantai atau Ring Balok Atap (filter Tampilan 2D). PANEL = isian Desainer Panel (warna dicat apa adanya). */
  sub?: 'BALOK' | 'RING' | 'PARAPET' | 'PANEL';
  /** Update 22 Des malam: balok gantung di atas pintu/jendela — dicat di kedua muka seperti dinding. */
  hang?: boolean;
  /** Rangka atap: jurai (warnanya dibedakan di mode Struktur). */
  hip?: true;
  /** Update 22 Des malam: warna cat muka atas, bawah & tepi (topian). */
  /** inner = muka tegak yang menghadap arah denah `n` (muka dalam pelat samping kantilever). */
  faces?: { top?: string; bottom?: string; side?: string; inner?: { c: string; n: Pt } };
  /** Bukaan pemilik topian/kantilever ini, supaya beton itu bisa diklik di 3D. */
  cant?: string;
  /** Revisi 20 Des: item tab Ground yang boleh tampil di tab lantai bila filter Tampilan-nya aktif. */
  gsub?: 'CAKAR' | 'SLOOF' | 'TANAM';
  /** Revisi 3D 17 Des: kusen/daun/kaca milik bukaan ini (kunci room_id:opening_idx:unit_idx) → klik = Edit Pintu/Jendela. */
  op?: string;
  /** Revisi 3D 17 Des: gerak daun pintu saat dibuka (putar di engsel / geser), sesuai jenis pintu. */
  anim?: DoorAnim;
  /** Alat & pipa pemipaan yang bisa diklik: `net:<sisi / ball valve>` atau `fix:<F|id / P|id>`. */
  pk?: string;
  /** Kran / ball valve yang tuasnya diputar saat diklik (bersama `anim`); progres 0 = keadaan awal. */
  tap?: string;
  /** Update 22 Des: kunci lampu pemilik bagian ini & bagian yang bercahaya. */
  lamp?: string;
  glow?: boolean;
  /** Update 22 Des: id alat listrik, MCB & kabel. */
  elec?: string;
  /** Kunci lisplang beton (lihat rabLisplang). */
  lisp?: string;
  /** Id bidang roster. */
  roster?: string;
  /** Id ornamen arch. */
  arch?: string;
  /** Shower screen (`scr:id`) atau niche (`nic:id`) kamar mandi. */
  bath?: string;
  /** Ground tank: id titik pemipaannya. */
  tank?: string;
  /** Mezzanine / split level (id). */
  mezz?: string;
  /** Tangga / trap pemilik bagian ini (anak tangga, badan, dan railingnya). */
  stair?: string;
  /** Taman & kolam: id, tekstur, dan pohon pemilik bagian ini. */
  land?: string;
  tx?: LandTex;
  tree?: LandPart['tree'];
  /** Rumput: helai 3D di muka atasnya (dwg3dGrass). */
  blade?: LandPart['blade'];
  mcb?: string;
  /** Tuas MCB & meteran: jarak turun (m) saat dimatikan di 3D. */
  lever?: number;
  cable?: string;
  /** Pipa jaringan otomatis. */
  net?: boolean;
  /** Jenis pipa (mode MEP). */
  pipe?: 'BERSIH' | 'KOTOR' | 'HUJAN';
  /** Talang & pipa tegaknya. */
  gutter?: boolean;
  /** Pipa di dalam dinding: selain bentuk aslinya digambar bayangan samar yang tembus dinding. */
  xray?: boolean;
  /** Update 22 Des: tembus pandang & tidak bisa diklik (dinding di pratinjau kecil). */
  ghost?: boolean;
  /** Revisi 20 Des: material kusen/daun/pagar (warna di `color`). */
  mat?: 'KAYU' | 'ALUMINIUM' | 'BESI' | 'KAIN' | 'KERAMIK' | 'LOGAM';
  /** Revisi 20 Des: desain pintu (asset_id Master Desain Pintu) — foto ditempel di muka daun. */
  design?: string;
  /** Atap genteng berbentuk: bentuk & ukuran efektif keping (m). Mode Realistis menggambar tiap kepingnya timbul. p = 0: keping nok. */
  rt?: { profile: RoofTileProfile; p: number; l: number; matt?: boolean };
  /** Batch 22: keramik ruangan (hanya bila diatur) — ukuran keping (m), warna, pola & kisi di denah. */
  tile?: { s: number; l: number; color: string; granit: boolean; bond: boolean; ox: number; oy: number; ang: number; kind?: RabTileKind; design?: string; surface?: RabTileSurface; /** Keramik dinding: arah kanan muka (dilihat dari dalam ruangan) & tinggi awal kisi; ox, oy = titik awal di arah itu. */ wall?: { e: Pt; z: number; turn?: true } };
  /** Mode Super Realistis: furnitur asal (jenis, posisi, putaran, ukuran, muka lantai) & urutan bagian — untuk diganti model 3D. */
  furn?: { id: string; kind: string; x: number; y: number; rot: number; w: number; l: number; z0: number; part: number };
}

/** Gerak daun pintu terbuka penuh: ROT = putar sudut ang (rad, berlawanan jarum jam di denah) di engsel (px, py); SLIDE = geser (dx, dy) m. */
export type DoorAnim =
  | { mode: 'ROT'; px: number; py: number; ang: number }
  | { mode: 'SLIDE'; dx: number; dy: number }
  /** 27 Des: daun kedua pintu lipat: ujung dalamnya ikut daun pertama yang berputar `ang` di engsel (px, py), ujung luarnya tetap di rel. (qx, qy) = sambungan kedua daun. */
  | { mode: 'FOLD'; px: number; py: number; ang: number; qx: number; qy: number }
  /** QA 18 Des: putar di sumbu mendatar (ax, ay) melalui (px, py, pz) — jendela top-hung. ang rad (aturan tangan kanan di koordinat denah). */
  | { mode: 'AXIS'; px: number; py: number; pz: number; ax: number; ay: number; ang: number }
  /**
   * 28 Des (pintu garasi): panel berpusat (px, py, pz) berjalan di rel sejauh `d` m ke arah satuan (dx, dy, dz); setelah `k` m rel
   * membelok berjari-jari `r` ke arah satuan mendatar (nx, ny).
   */
  | { mode: 'TRACK'; px: number; py: number; pz: number; dx: number; dy: number; dz: number; nx: number; ny: number; k: number; r: number; d: number }
  /** Bilah rolling door: naik sejauh `d` m dan hilang ke dalam gulungan setelah `k` m. */
  | { mode: 'ROLL'; px: number; py: number; pz: number; k: number; d: number }
  /** Tilt-up: satu daun setinggi `h`, tepi atasnya masuk ke arah (nx, ny), tepi bawahnya terangkat; `out` = bagian yang tetap di luar (m). */
  | { mode: 'TILT'; px: number; py: number; pz: number; nx: number; ny: number; h: number; out: number };

/** Revisi 3D 17 Des: filter Tampilan 2D yang ikut berlaku di 3D (saat Tampilkan Struktur mati). */
export interface Show3 {
  kolom?: boolean;
  cakar?: boolean;
  sloof?: boolean;
  balok?: boolean;
  ring?: boolean;
  /** Hanya Tampilkan Ruangan: tangga disembunyikan. */
  noStair?: boolean;
  /** 26 Des: semua struktur disembunyikan, termasuk sloof & pondasi. */
  noStruct?: boolean;
  /** Revisi 20 Des: filter Tampilan 2D lain yang ikut di 3D — Balok Gantung, Plint, label Peil (elevasi). */
  gantung?: boolean;
  plint?: boolean;
  peil?: boolean;
  /** Update 22 Des: filter Kelistrikan — kabel digambar & plafon disembunyikan supaya kabel di atasnya terlihat. */
  listrik?: boolean;
  /** Filter Pemipaan: pipa otomatis digambar & plafon disembunyikan. */
  pipa?: boolean;
  /** Filter Besi Tulangan: hanya beton struktur (tembus pandang) & besinya. */
  besi?: boolean;
  /** Mode Struktur: hanya rangka bangunan, dari cakar ayam sampai rangka atap, berwarna per jenis. */
  frame?: boolean;
  /** Mode MEP: kelistrikan & pemipaan berwarna per jenis, bangunannya menjadi selubung tembus pandang. */
  mep?: boolean;
  /** Hide Furniture & Aksesoris: benda ini tidak digambar (cahaya lampu tetap). */
  hideFurn?: boolean;
  hideElec?: boolean;
  hidePipe?: boolean;
  /** Pipa yang tidak tertanam & ball valve tetap digambar walaupun filter Pemipaan mati. */
  pipaLuar?: boolean;
}

export interface Wall3 {
  key: string;
  floor: number;
  a: Pt;
  b: Pt;
  /** Dinding luar: arah normal ke luar bangunan (denah). null = dinding dalam (ada ruangan di kedua sisi). */
  out: Pt | null;
}

export interface Model3 {
  items: Item3[];
  walls: Wall3[];
  /** Ketinggian dasar tiap lantai (m) & tinggi dinding lantai. */
  base: Map<number, number>;
  height: Map<number, number>;
  bounds: { x0: number; y0: number; x1: number; y1: number; z1: number };
  /** Label ruangan (pusat denah & tinggi lantai). */
  labels: { roomId: string; floor: number; name: string; at: P3 }[];
  /** Besi tulangan & begel (filter Besi Tulangan). */
  rebar?: Rebar3Cage[];
  /** Update 22 Des: titik cahaya lampu dari tab Kelistrikan (satu-satunya lampu di 3D). */
  lamps?: { key: string; floor: number; at: P3; color: string; /** Daya di titik ini (W). */ watt: number; /** Titik LED strip: tanpa pendar bundar. */ strip?: boolean }[];
  /** Update 22 Des malam #2: sapuan cahaya LED strip di plafon & dinding — dua titik pertama di strip, dua berikutnya di tepi redup. */
  washes?: { key: string; floor: number; color: string; pts: [P3, P3, P3, P3]; /** Ujung strip bebas di dinding: sapuannya memudar. */ fade?: boolean }[];
  /** Revisi 17 Des: muka tanah — elevasi ±0,00, titik acuan & kelandaian (arah turun denah, %). */
  ground?: { e0: number; center: Pt; dir: Pt; pct: number; /** Lubang kolam di muka tanah. */ pits?: Pt[][] };
  /** Revisi 3D 17 Des: bukaan (pintu/jendela) — label & titik tengah, untuk tooltip & animasi pintu. */
  openings?: { key: string; floor: number; label: string; at: P3; door: boolean }[];
  /** Mode MEP: bahan arah aliran (rabFlow). */
  flow?: { site: RabSiteModel; cableSite: RabSiteModel; gutters: { a: P3; b: P3; r: number }[] };
}

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const EPS = 0.03;
/** Tebal plester + acian + cat di tiap muka dinding & struktur (m) pada mode Dicat. */
export const PLASTER_T = 0.02;
/** Tepi dak berhenti sekian m di dalam muka plester; muka tepinya digambar terpisah rata dengan dinding. */
export const SLAB_IN = 0.008;
/** Tinggi dinding varian rendah (filter Dinding Rendah / Potong), m. */
export const LOW_WALL_H = 0.45;

/**
 * Ketinggian dasar tiap lantai dari muka tanah. Revisi 17 Des: lantai terbawah = elevasi ±0,00 (site.elev0);
 * naik sebesar tinggi dinding tertinggi + balok induk + tebal dak (lihat rabElevation.floorBases).
 */
export function floorLevels(site: RabSiteModel): { base: Map<number, number>; height: Map<number, number>; slab: number } {
  const slab = num(site.structure?.slab_t, 0.12);
  const base = floorBases(site);
  const height = new Map<number, number>([...base.keys()].map((f) => [f, floorWallH(site, f)]));
  return { base, height, slab };
}

/** Dinding yang bisa diberi roster & bidang rosternya di satu lantai. */
/** Pecah satu garis dinding a..b menurut tinggi ruangan yang menempel (yang tertinggi menang). el/er = 1 di ujung asli garis. */
export function heightRuns(a: number, b: number, hs: { a: number; b: number; h: number }[]): { a: number; b: number; H: number; el: number; er: number }[] {
  const near = hs.filter((x) => x.b > a - EPS && x.a < b + EPS);
  const cuts = [a, ...new Set(near.flatMap((x) => [x.a, x.b]).filter((v) => v > a + EPS && v < b - EPS))].sort((x, y) => x - y);
  const runs: { a: number; b: number; H: number }[] = [];
  cuts.forEach((s, i) => {
    const e = cuts[i + 1] ?? b;
    const mid = (s + e) / 2;
    const own = near.filter((x) => x.a - EPS <= mid && mid <= x.b + EPS).map((x) => x.h);
    const last = runs[runs.length - 1];
    // Celah sempit antar ruangan (setebal dinding) ikut potongan sebelahnya.
    const H = own.length ? Math.max(...own) : (last?.H ?? 0);
    if (last && (Math.abs(last.H - H) < 0.005 || !own.length)) last.b = e;
    else if (last && last.H === 0) Object.assign(last, { b: e, H });
    else runs.push({ a: s, b: e, H });
  });
  return runs.map((q, i) => ({ ...q, H: Math.max(0.05, q.H), el: i ? 0 : 1, er: i < runs.length - 1 ? 0 : 1 }));
}

export const rosterHostsOf = (site: RabSiteModel, f: number) => rosterHosts(site, f, (o, H) => openingZ(o, H, headHeight(site)));
export const rostersOf = (site: RabSiteModel, f: number) => rosterItems(site, f, (o, H) => openingZ(o, H, headHeight(site)));

/** Kurangi rentang [0, H] dengan rentang-rentang lubang. */
function subtractZ(H: number, holes: [number, number][]): [number, number][] {
  return subtractIntervals([[0, H]], mergeIntervals(holes)).filter(([a, b]) => b - a > 0.005);
}

/**
 * Potongan dinding satu garis (rentang s0..s1 sepanjang garis) dengan lubang bukaan.
 * Hasil: daftar [sa, sb, za, zb] — kotak padat.
 */
export function wallPieces(s0: number, s1: number, H: number, holes: { a: number; b: number; z: [number, number] }[]): [number, number, number, number][] {
  const cuts = new Set<number>([s0, s1]);
  for (const h of holes) {
    if (h.b <= s0 || h.a >= s1) continue;
    cuts.add(Math.max(s0, h.a));
    cuts.add(Math.min(s1, h.b));
  }
  const xs = [...cuts].sort((a, b) => a - b);
  const out: [number, number, number, number][] = [];
  let prev: { sa: number; sb: number; zs: [number, number][] } | null = null;
  const flush = () => {
    if (prev) for (const [za, zb] of prev.zs) out.push([prev.sa, prev.sb, za, zb]);
  };
  for (let i = 0; i + 1 < xs.length; i++) {
    const sa = xs[i];
    const sb = xs[i + 1];
    if (sb - sa < 0.002) continue;
    const mid = (sa + sb) / 2;
    const zs = subtractZ(
      H,
      holes.filter((h) => h.a < mid && mid < h.b).map((h) => h.z)
    );
    const same = prev && prev.zs.length === zs.length && prev.zs.every((z, k) => Math.abs(z[0] - zs[k][0]) < 1e-6 && Math.abs(z[1] - zs[k][1]) < 1e-6);
    if (prev && same && Math.abs(prev.sb - sa) < 1e-6) prev.sb = sb;
    else {
      flush();
      prev = { sa, sb, zs };
    }
  }
  flush();
  return out;
}

const sameLine = (o: { o: LineO; c: number; ang?: number }, w: { o: LineO; c: number; ang: number }) => {
  if (o.o !== w.o || Math.abs(o.c - w.c) > EPS) return false;
  if (w.o !== 'D') return true;
  const d = Math.abs((((o.ang ?? 0) - w.ang) % 180) + 180) % 180;
  return d < 0.5 || d > 179.5;
};

/** Batch 22: keramik ruangan untuk tekstur lantai; null = belum diatur. */
function tile3(site: RabSiteModel, r: RabRoom, poly: Pt[]): Item3['tile'] | null {
  const t = roomTile(site, r);
  if (!t || poly.length < 3) return null;
  const { o, ang } = tileFrame(site, r, t, poly);
  const look = t.look ?? t.kind;
  return { s: Math.min(t.p_cm, t.l_cm) / 100, l: Math.max(t.p_cm, t.l_cm) / 100, color: tileColor(t), granit: look === 'GRANIT' || look === 'MARMER', bond: t.pattern === 'BATA', ox: o[0], oy: o[1], ang, ...(look !== 'KERAMIK' && look !== 'GRANIT' ? { kind: look } : {}), ...(t.design_id ? { design: t.design_id } : {}), ...(t.surface ? { surface: t.surface } : {}) };
}

/** Titik berada tepat di samping ruas a–b (bukan melewati ujungnya), paling jauh `off` m. */
const beside = (p: Pt, a: Pt, b: Pt, off: number): boolean => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [ux, uy] = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const t = (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
  return t >= 0 && t <= L && Math.abs((p[0] - a[0]) * uy - (p[1] - a[1]) * ux) <= off;
};

/** Membangun model 3D seluruh bangunan (semua lantai). Filter lantai dilakukan di tampilan. */
export function buildModel3(site: RabSiteModel, opts: { struct?: boolean; show?: Show3; plaster?: boolean; /** Panel keramik dinding ikut dibuat (tampilan 3D & ekspor; gambar kerja tidak memakainya). */ tiles?: boolean } = {}): Model3 {
  if (opts.show?.besi && (opts.plaster || !opts.struct)) return buildModel3(site, { ...opts, struct: true, plaster: false });
  if (opts.show?.frame && (opts.plaster || !opts.struct)) return buildModel3(site, { ...opts, struct: true, plaster: false });
  const sh3 = opts.show || {};
  const showCol = !!opts.struct || !!sh3.kolom;
  const showBalok = !!opts.struct || !!sh3.balok;
  const showRing = !!opts.struct || !!sh3.ring;
  const pos = layoutSite(site);
  const { base, height } = floorLevels(site);
  const t = drawWallT(site);
  const t2 = t / 2;
  // Mode Dicat: plester + acian + cat menebalkan tiap muka dinding & struktur. Balok/kolom yang masuk ke tebal jadi itu
  // dibuat rata dengan muka dinding, jadi tepinya tidak terlihat; yang jauh lebih lebar tetap menonjol berlapis plester.
  const skin = opts.plaster ? PLASTER_T : 0;
  const tw = t + 2 * skin;
  const f2 = tw / 2;
  const slabF2 = skin ? f2 - SLAB_IN : t2;
  const flush = (w: number) => (!skin ? w : w <= tw + 1e-6 ? tw : w + 2 * skin);
  /** Denah yang sama dengan dinding setebal jadinya: untuk benda yang menempel di muka dinding. */
  const siteF: RabSiteModel = skin ? { ...site, wall_t: tw } : site;
  /** As & setengah tebal jadi dinding/balok per lantai (penentu muka kolom). */
  const faces = new Map<number, { a: Pt; b: Pt; h: number }[]>();
  const face = (f: number, a: Pt, b: Pt, h: number) => (faces.get(f) ?? faces.set(f, []).get(f)!).push({ a, b, h });
  /** Kolom berlapis plester; sisi yang tertutup dinding/balok melintang berhenti di muka jadinya. */
  const colBox = (f: number, x: number, y: number, w: number, l: number, rot: number): { x: number; y: number; w: number; l: number; rot: number } => {
    if (!skin) return { x, y, w, l, rot };
    const th = (rot * Math.PI) / 180;
    const half = (d: Pt, h0: number) => {
      let h = h0 + skin;
      for (const s of faces.get(f) || []) {
        const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
        if (L < 0.02) continue;
        const u: Pt = [(s.b[0] - s.a[0]) / L, (s.b[1] - s.a[1]) / L];
        if (Math.abs(u[0] * d[0] + u[1] * d[1]) > 0.05) continue;
        const k = (x - s.a[0]) * u[0] + (y - s.a[1]) * u[1];
        const off = (s.a[0] - x) * d[0] + (s.a[1] - y) * d[1];
        const lim = off + s.h - 0.003;
        if (Math.abs(off) < 0.1 && k > -0.12 && k < L + 0.12 && lim > 0.01 && h0 - lim < 0.05) h = Math.min(h, lim);
      }
      return h;
    };
    const e1: Pt = [Math.cos(th), Math.sin(th)];
    const e2: Pt = [-e1[1], e1[0]];
    const [a1, a0] = [half(e1, w / 2), half([-e1[0], -e1[1]], w / 2)];
    const [b1, b0] = [half(e2, l / 2), half([-e2[0], -e2[1]], l / 2)];
    const [da, db] = [(a1 - a0) / 2, (b1 - b0) / 2];
    return { x: x + e1[0] * da + e2[0] * db, y: y + e1[1] * da + e2[1] * db, w: a0 + a1, l: b0 + b1, rot };
  };
  const shift = (q: Pt, u: Pt, k: number): Pt => (k ? [q[0] + u[0] * k, q[1] + u[1] * k] : q);
  const KUDA_F = -1000;
  const items: Item3[] = [];
  const walls: Wall3[] = [];
  const labels: Model3['labels'] = [];
  const lampPts3: NonNullable<Model3['lamps']> = [];
  const washes3: NonNullable<Model3['washes']> = [];
  const opInfo: NonNullable<Model3['openings']> = [];
  const ops = placeOpenings(site, pos);
  const floors = [...base.keys()];
  const lowest = floors.length ? Math.min(...floors) : 1;
  const slabT = num(site.structure?.slab_t, 0.12);
  const head = headHeight(site);
  const st = structureOf(site);
  const visibleRooms = site.rooms.filter((r) => !r.view_hidden && pos.get(r.id));
  const roomZ = (r: RabRoom) => (base.get(floorKey(r)) ?? 0) + (Number(r.peil) || 0);
  // Revisi 3D 17 Des: Tangga Tampilan (view_only) hanya gambar 2D — tidak dibuat 3D-nya.
  const stairs3 = (fl: number) => stairsOn(site.stairs, fl).filter((sx) => !sx.view_only);
  const add = (it: Item3) => items.push(it);
  /** 29 Des: lantai terbawah yang nanti dilebarkan sampai sisi luar sloof (bagian 7). */
  const lowFloors: { r: RabRoom; room: Pt[]; fin: number; from: number; to: number }[] = [];
  const roomAt = (f: number, x: number, y: number) => visibleRooms.find((r) => floorKey(r) === f && !r.area && pointInPoly(roomPolyOf(r, pos.get(r.id) as Rect), x, y));
  /** Muka lantai jadi (peil, keramik & kelandaian) di satu titik denah. */
  const floorAt = (f: number, x: number, y: number) => {
    const r = roomAt(f, x, y);
    if (!r) return base.get(f) ?? 0;
    const fin = isRooftopRoom(site, r) ? 0 : finishT(site, r);
    return roomZ(r) + fin + floorDz(site, r, roomPolyOf(r, pos.get(r.id) as Rect), x, y, fin > 0);
  };
  const voidBeams = voidEdgeBeams(site, pos);

  // Void: dak_lantai → lubang di lantai ruangan itu sendiri; aturan lama (dak di atas ruangan) → lubang di lantai di atasnya.
  const voidHoles = new Map<number, Pt[][]>();
  for (const r of visibleRooms) {
    const rc = pos.get(r.id)!;
    const f = floorKey(r);
    const target = site.dak_lantai ? f : floors.find((x) => x > f);
    if (target == null) continue;
    for (const v of r.voids || []) {
      if (v.pts.length < 3) continue;
      const list = voidHoles.get(target) || [];
      list.push(v.pts.map((q) => [rc.x + q.x, rc.y + q.y] as Pt));
      voidHoles.set(target, list);
    }
  }

  for (const f of floors) {
    const z0 = base.get(f) ?? 0;
    const rooms = visibleRooms.filter((r) => floorKey(r) === f);
    const polys = new Map<string, Pt[]>(rooms.map((r) => [r.id, roomPolyOf(r, pos.get(r.id) as Rect)]));
    const solidPolys = rooms.filter((r) => !r.area).map((r) => polys.get(r.id)!);

    // QA 18 Des: trap terbenam — lantai ruangan tempat trap diturunkan seukuran tapak trap (lubang di pelat + lantai bertangga).
    const trapSinks = (sh3.noStair ? [] : stairs3(f))
      .filter((sx) => sx.kind === 'TRAP' && sx.trap_mode === 'TERBENAM' && !sx.trap_free)
      .map((sx) => {
        const g = stairGeometry(sx);
        const ps = g.pieces.filter((p) => p.poly.length >= 3).map((p) => p.poly);
        const last = ps[ps.length - 1];
        const c: Pt | null = last ? [last.reduce((a, q) => a + q[0], 0) / last.length, last.reduce((a, q) => a + q[1], 0) / last.length] : null;
        const host = c ? rooms.find((r) => !r.area && pointInPoly(polys.get(r.id)!, c[0], c[1])) : undefined;
        // Revisi 20 Des: celah tipis (≤ 12 cm) antara tapak trap dan tepi ruangan ikut tenggelam — tidak tersisa bibir lantai.
        const hp = host ? polys.get(host.id)! : null;
        const ps2 = hp
          ? ps.map((poly) =>
              poly.map((v): Pt => {
                let q = v;
                for (let i = 0; i < hp.length; i++) {
                  const A = hp[i];
                  const B = hp[(i + 1) % hp.length];
                  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
                  if (L < 1e-6) continue;
                  const ux = (B[0] - A[0]) / L;
                  const uy = (B[1] - A[1]) / L;
                  const tt = (q[0] - A[0]) * ux + (q[1] - A[1]) * uy;
                  const d = (q[0] - A[0]) * -uy + (q[1] - A[1]) * ux;
                  if (tt < -0.01 || tt > L + 0.01 || Math.abs(d) < 0.005 || Math.abs(d) > 0.12) continue;
                  q = [q[0] + uy * d, q[1] - ux * d];
                }
                return q;
              }),
            )
          : ps;
        const fin = host ? (isRooftopRoom(site, host) ? 0 : finishT(site, host)) : 0;
        const zTop = host ? roomZ(host) + fin : z0;
        const H = g.riser * ps2.length;
        return { st: sx, ps: ps2, host, R: g.riser, zTop, tops: ps2.map((_, k) => zTop - H + k * g.riser) };
      })
      .filter((x) => x.host && x.ps.length);
    /**
     * Revisi 20 Des: bagian sisi (penahan peil / tepi lantai) ruangan lain yang terkena trap terbenam ikut turun ke
     * muka anak tangga terbawah trap, sepanjang lebar trap. Hasil: rentang [t0, t1] di sepanjang A→B + elevasi atasnya.
     */
    const exitEdge = (hr: RabRoom, A: Pt, B: Pt): boolean => {
      const hp = polys.get(hr.id)!;
      for (let i = 0; i < hp.length; i++) {
        if (hr.sides[i] !== 'TERBUKA') continue;
        const P = hp[i];
        const Q = hp[(i + 1) % hp.length];
        const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1;
        const off = (v: Pt) => Math.abs((v[0] - P[0]) * -(Q[1] - P[1]) / L + (v[1] - P[1]) * (Q[0] - P[0]) / L);
        if (off(A) < 0.015 && off(B) < 0.015) return true;
      }
      return false;
    };
    const trapCuts = (A: Pt, B: Pt, halfW: number): { a: number; b: number; z: number }[] => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 1e-6) return [];
      const ux = (B[0] - A[0]) / L;
      const uy = (B[1] - A[1]) / L;
      const out: { a: number; b: number; z: number }[] = [];
      for (const tk of trapSinks)
        tk.ps.forEach((poly, k) => {
          let lo = Infinity;
          let hi = -Infinity;
          let near = false;
          for (let i = 0; i < poly.length; i++) {
            const P = poly[i];
            const Q = poly[(i + 1) % poly.length];
            for (let j = 0; j <= 8; j++) {
              const x = P[0] + ((Q[0] - P[0]) * j) / 8;
              const y = P[1] + ((Q[1] - P[1]) * j) / 8;
              const tt = (x - A[0]) * ux + (y - A[1]) * uy;
              const d = Math.abs((x - A[0]) * -uy + (y - A[1]) * ux);
              if (d <= halfW + 0.02 && tt > -0.01 && tt < L + 0.01) {
                near = true;
                lo = Math.min(lo, tt);
                hi = Math.max(hi, tt);
              }
            }
          }
          if (near && hi - lo > 0.02) out.push({ a: Math.max(0, lo), b: Math.min(L, hi), z: tk.tops[k] });
        });
      return out;
    };
    // 29 Des: penahan tanah di ambang pintu garasi / pagar yang turun ikut dipotong sampai kaki pintunya.
    const sunkHere = ops.filter((o) => (o.sink ?? 0) > 0.005 && rooms.some((r) => r.id === o.room_id));
    const sunkCuts = (A: Pt, B: Pt): { a: number; b: number; z: number }[] => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const at = (q: Pt) => [((q[0] - A[0]) * (B[0] - A[0]) + (q[1] - A[1]) * (B[1] - A[1])) / L, Math.abs((B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0])) / L];
      return sunkHere.flatMap((o) => {
        const [p, q] = [at(linePoint(o.o, o.c, o.a, o.ang)), at(linePoint(o.o, o.c, o.b, o.ang))];
        const [lo, hi] = [Math.max(0, Math.min(p[0], q[0])), Math.min(L, Math.max(p[0], q[0]))];
        return p[1] < t2 + 0.03 && q[1] < t2 + 0.03 && hi - lo > 0.02 ? [{ a: lo, b: hi, z: z0 - o.sink! }] : [];
      });
    };
    // 1) Pelat lantai per ruangan: bolong hanya oleh void (Revisi 3D 17 Des: tapak tangga lantai bawah tidak lagi
    //    melubangi dak — tangga terlihat dari atas hanya lewat void).
    // Update 22 Des malam: Area yang memakai Dak Lantai setebal & selebar dak ruangan lain.
    const isDak = (r: RabRoom) => !r.area || (f !== lowest && areaHasDak(site, r));
    const holesHere = [...(voidHoles.get(f) || [])];
    // Revisi 3D 17 Des: dak lantai 2 ke atas (termasuk rooftop) sampai sisi luar dinding, bukan as.
    const wallsHereBelow = f === lowest ? [] : [...frameLines(site, f, pos), ...(floors.includes(f - 1) ? frameLines(site, f - 1, pos) : [])];
    for (const r of rooms) {
      const rc = pos.get(r.id)!;
      const room = polys.get(r.id)!;
      const poly0 = site.dak_lantai && hasInnerSlab(r) ? r.inner_slab_polygon!.map((d) => [rc.x + d.x, rc.y + d.y] as Pt) : room;
      const poly =
        f !== lowest && isDak(r)
          ? slabToOuterFace(
              poly0,
              rooms.filter((o) => o.id !== r.id && isDak(o)).map((o) => polys.get(o.id)!),
              wallsHereBelow,
              slabF2
            )
          : poly0;
      const holes = holesHere.filter((h) => {
        const cx = h.reduce((a, q) => a + q[0], 0) / h.length;
        const cy = h.reduce((a, q) => a + q[1], 0) / h.length;
        return pointInPoly(poly, cx, cy);
      });
      for (const tk of trapSinks) if (tk.host!.id === r.id) holes.push(...tk.ps);
      // Revisi 17 Des: atas pelat = keramik jadi (lantai struktur + tebal pasangan lantai).
      const fin = isRooftopRoom(site, r) ? 0 : finishT(site, r);
      const top = roomZ(r) + fin;
      const thick = (!isDak(r) ? 0.03 : f === lowest ? 0.1 : slabT) + fin;
      const grass = areaGrass(r);
      const tile = grass ? null : tile3(site, r, room);
      // 29 Des: Area berlantai rumput (warna, tekstur, & helai 3D).
      const look = tile ? { tile } : grass ? { color: grass.color, tx: grass.tx, blade: { h: grass.h, mat: grass.mat } } : {};
      // Revisi 3D 17 Des: kelandaian lantai (peil miring garasi + kemiringan keramik) → pelat miring.
      const tilt = floorTilt(site, r, room, fin > 0);
      const drain = drainFloor(site, r, room, fin);
      const from = items.length;
      // Revisi 20 Des: anchor point kelandaian — pelat dipecah: bagian miring (bibir → anchor) & bagian datar.
      const anc = r.peil_slope ? slopeAnchor(r, room) : null;
      if (anc && anc.S < anc.D - 0.01) {
        const inner: Pt = [anc.n[0], anc.n[1]];
        const d0 = (q: Pt) => (q[0] - anc.A[0]) * inner[0] + (q[1] - anc.A[1]) * inner[1];
        const slopeP = clipHalf(poly, (q) => anc.S - d0(q));
        const flatP = clipHalf(poly, (q) => d0(q) - anc.S);
        const hc = (h: Pt[]) => [h.reduce((a, q) => a + q[0], 0) / h.length, h.reduce((a, q) => a + q[1], 0) / h.length] as Pt;
        const tl = slopeP.length >= 3 ? fitPlane(slopeP.map(([x, y]) => [x, y, floorDz(site, r, room, x, y, fin > 0)])) : null;
        const fl = flatP.length >= 3 ? floorTilt(site, { ...r, peil_slope: undefined }, room, fin > 0) : null;
        if (slopeP.length >= 3) {
          const hs = holes.filter((h) => d0(hc(h)) < anc.S);
          add({ kind: 'FLOOR', floor: f, roomId: r.id, ...look, solid: { type: 'prism', poly: slopeP, holes: hs.length ? hs : undefined, z0: top - thick, z1: top, ...(tl ? { tilt: tl } : {}) } });
        }
        if (flatP.length >= 3) {
          const hs = holes.filter((h) => d0(hc(h)) >= anc.S);
          add({ kind: 'FLOOR', floor: f, roomId: r.id, ...look, solid: { type: 'prism', poly: flatP, holes: hs.length ? hs : undefined, z0: top - thick, z1: top, ...(fl ? { tilt: fl } : {}) } });
        }
      } else if (drain?.facets.length && !holes.length) {
        // Kamar mandi miring ke floor drain: dak & adukan di bawahnya datar, keramiknya bidang-bidang miring di atasnya.
        const low = Math.max(...drain.drains.map((q) => q.drop));
        add({ kind: 'FLOOR', floor: f, roomId: r.id, solid: { type: 'prism', poly, z0: top - thick, z1: top - low - 0.013 } });
        for (const q of drain.facets) {
          const tl = fitPlane(q.tri.map(([x, y], i) => [x, y, q.dz[i] + (r.peil_slope ? floorDz(site, r, room, x, y, false) : 0)]));
          add({ kind: 'FLOOR', floor: f, roomId: r.id, ...look, solid: { type: 'prism', poly: q.tri, z0: top - 0.012, z1: top, ...(tl ? { tilt: tl } : {}) } });
        }
      } else add({ kind: 'FLOOR', floor: f, roomId: r.id, ...look, solid: { type: 'prism', poly, holes: holes.length ? holes : undefined, z0: top - thick, z1: top, ...(tilt ? { tilt } : {}) } });
      if (f === lowest && !grass && !isRooftopRoom(site, r) && !(drain?.facets.length && !holes.length)) lowFloors.push({ r, room, fin, from, to: items.length });
      // Update 22 Des malam: void (atau sisa dak) yang menempel dinding luar disisakan bibir dak setebal dinding, supaya
      // tidak ada celah di muka luar antara balok dan dinding lantai ini.
      if (f !== lowest && isDak(r) && (holes.length || poly0 !== room)) {
        const others = rooms.filter((o) => o.id !== r.id && isDak(o)).map((o) => polys.get(o.id)!);
        room.forEach((A, i) => {
          const B = room[(i + 1) % room.length];
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (L < 0.1) return;
          const u: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
          let n: Pt = [-u[1], u[0]];
          const at = (s: number, d: number): Pt => [A[0] + u[0] * s + n[0] * d, A[1] + u[1] * s + n[1] * d];
          if (!pointInPoly(room, ...at(L / 2, 0.02))) n = [-n[0], -n[1]];
          const N = Math.max(2, Math.round(L / 0.05));
          const bare = (k: number) => {
            const s = ((k + 0.5) * L) / N;
            const q = at(s, t2 + 0.02);
            const o = at(s, -0.3);
            const w = at(s, 0);
            return (
              (!pointInPoly(poly, ...q) || holes.some((h) => pointInPoly(h, ...q))) &&
              !others.some((pl) => pointInPoly(pl, ...o)) &&
              wallsHereBelow.some((x) => {
                const lp = lineParam(x.o, x.c, w[0], w[1], x.ang ?? (x.o === 'V' ? 90 : 0));
                return Math.abs(lp.off) <= t2 + 0.03 && lp.t >= x.a - 0.02 && lp.t <= x.b + 0.02;
              })
            );
          };
          let from = -1;
          for (let k = 0; k <= N; k++) {
            const on = k < N && bare(k);
            if (on && from < 0) from = k;
            if (!on && from >= 0) {
              const [s0, s1] = [(from * L) / N, (k * L) / N];
              add({ kind: 'FLOOR', floor: f, roomId: r.id, solid: { type: 'prism', poly: [at(s0, -slabF2), at(s1, -slabF2), at(s1, slabF2), at(s0, slabF2)], z0: top - thick, z1: top } });
              from = -1;
            }
          }
        });
      }
      // Revisi 3D 17 Des: penahan peil — ruangan yang lebih rendah dari lantai dasarnya ditutup dinding penahan
      // di sekelilingnya (dari bawah pelat sampai muka lantai bangunan), mengikuti kelandaian.
      // QA 18 Des: hanya sisi yang diberi penahan (Peil › Penahan tanah per sisi); "Tanpa penahan" = tidak digambar.
      // Lebar mengikuti jenis penahan (batu kali: trapesium atas/bawah).
      // 29 Des: Area juga, termasuk di sisi Tanpa Dinding (Area biasanya terbuka).
      if (!isRooftopRoom(site, r) && r.retain?.length) {
        const zAt = (q: Pt) => top + floorDz(site, r, room, q[0], q[1], fin > 0) - thick;
        for (const ret of r.retain) {
          const [ia, ib] = sideFromTo(room.length, ret.side);
          const A = room[ia];
          const B = room[ib];
          if (!A || !B || (!r.area && r.sides[ret.side] === 'TERBUKA')) continue;
          const za = zAt(A);
          const zb = zAt(B);
          if (z0 - Math.min(za, zb) < thick + 0.01) continue;
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
          const ux = -(B[1] - A[1]) / L;
          const uy = (B[0] - A[0]) / L;
          const wBot = (ret.kind === 'BATU_KALI' ? num(ret.w_bot, 0.6) : retainWidth(ret, st)) / 2;
          const wTop = (ret.kind === 'BATU_KALI' ? num(ret.w_top, 0.3) : retainWidth(ret, st)) / 2;
          const quad = (w: number, zA: number, zB: number): SP3[] => [
            [A[0] + ux * w, A[1] + uy * w, zA],
            [B[0] + ux * w, B[1] + uy * w, zB],
            [B[0] - ux * w, B[1] - uy * w, zB],
            [A[0] - ux * w, A[1] - uy * w, zA],
          ];
          // Revisi 20 Des: sepanjang trap terbenam, puncak penahan turun ke muka anak tangga terbawah trap.
          const cuts = [...trapCuts(A, B, Math.max(wBot, wTop)), ...sunkCuts(A, B)];
          if (!cuts.length) {
            add({ kind: 'WALL', floor: f, color: ret.kind === 'BATU_KALI' ? '#d6d3d1' : undefined, solid: { type: 'hexa', bot: quad(wBot, Math.min(za, z0), Math.min(zb, z0)), top: quad(wTop, z0, z0) } });
          } else {
            const Lr = Math.hypot(B[0] - A[0], B[1] - A[1]);
            const ts = [...new Set([0, Lr, ...cuts.flatMap((q) => [q.a, q.b])])].sort((x, y) => x - y);
            for (let i = 0; i + 1 < ts.length; i++) {
              const ta = ts[i];
              const tb = ts[i + 1];
              if (tb - ta < 0.005) continue;
              const zc = Math.min(z0, ...cuts.filter((q) => q.a <= ta + 1e-6 && q.b >= tb - 1e-6).map((q) => q.z));
              const Pa: Pt = [A[0] + ((B[0] - A[0]) * ta) / Lr, A[1] + ((B[1] - A[1]) * ta) / Lr];
              const Pb: Pt = [A[0] + ((B[0] - A[0]) * tb) / Lr, A[1] + ((B[1] - A[1]) * tb) / Lr];
              const zpa = za + ((zb - za) * ta) / Lr;
              const zpb = za + ((zb - za) * tb) / Lr;
              const q2 = (w: number, zA: number, zB: number): SP3[] => [
                [Pa[0] + ux * w, Pa[1] + uy * w, zA],
                [Pb[0] + ux * w, Pb[1] + uy * w, zB],
                [Pb[0] - ux * w, Pb[1] - uy * w, zB],
                [Pa[0] - ux * w, Pa[1] - uy * w, zA],
              ];
              if (zc - Math.max(zpa, zpb) < 0.005) continue;
              add({ kind: 'WALL', floor: f, color: ret.kind === 'BATU_KALI' ? '#d6d3d1' : undefined, solid: { type: 'hexa', bot: q2(wBot, Math.min(zpa, zc), Math.min(zpb, zc)), top: q2(wTop, zc, zc) } });
            }
          }
        }
      }
      // 29 Des: dinding di kiri-kanan pintu garasi yang turun ikut turun sampai lantai (sisi tanpa penahan tanah).
      for (const side of new Set(sunkHere.filter((o) => o.room_id === r.id && r.sides[o.side] !== 'TERBUKA' && !r.retain?.some((x) => x.side === o.side)).map((o) => o.side))) {
        const [A, B] = sideFromTo(room.length, side).map((i) => room[i]);
        if (!A || !B) continue;
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
        const [ux, uy] = [(-(B[1] - A[1]) / L) * (tw / 2), ((B[0] - A[0]) / L) * (tw / 2)];
        const zAt = (q: Pt) => Math.min(z0, top + floorDz(site, r, room, q[0], q[1], fin > 0) - thick);
        for (const [s0, s1] of subtractIntervals([[0, L]], mergeIntervals(sunkCuts(A, B).map((q): [number, number] => [q.a, q.b])))) {
          if (s1 - s0 < 0.01) continue;
          const at = (s: number): Pt => [A[0] + ((B[0] - A[0]) * s) / L, A[1] + ((B[1] - A[1]) * s) / L];
          const [P, Q] = [at(s0), at(s1)];
          const [zp, zq] = [zAt(P), zAt(Q)];
          if (z0 - Math.min(zp, zq) < thick + 0.01) continue;
          const ring = (a: number, b: number): SP3[] => [[P[0] + ux, P[1] + uy, a], [Q[0] + ux, Q[1] + uy, b], [Q[0] - ux, Q[1] - uy, b], [P[0] - ux, P[1] - uy, a]];
          add({ kind: 'WALL', floor: f, solid: { type: 'hexa', bot: ring(zp, zq), top: ring(z0, z0) } });
        }
      }
      const cx = room.reduce((a, q) => a + q[0], 0) / room.length;
      const cy = room.reduce((a, q) => a + q[1], 0) / room.length;
      // Revisi 20 Des: filter Peil di 3D = elevasi lantai ruangan dari tanah ikut di label.
      labels.push({ roomId: r.id, floor: f, name: sh3.peil && (!r.area || hasPeil(r)) ? `${r.name} · EL ${fmtElev(roomElev(site, r, base))}` : r.name, at: [cx, cy, top + tiltAt(tilt, cx, cy) + 0.05] });
    }

    // 2) Dinding: sisi ruangan segaris digabung (dinding bersama sekali), sisi/segmen terbuka dibuang.
    const lines = new Map<string, { o: LineO; c: number; ang: number; iv: [number, number][]; open: [number, number][]; hs: { a: number; b: number; h: number }[]; shapes: LineShape[] }>();
    for (const r of rooms) {
      const rc = pos.get(r.id)!;
      roomEdges(r, rc).forEach((e) => {
        const k = lineKey(e.o, e.c, e.ang);
        const L = lines.get(k) || { o: e.o, c: e.c, ang: e.ang, iv: [], open: [], hs: [], shapes: [] };
        const openW = roomOpenIntervals(r, e.side, e.b - e.a).map((iv) => relToWorld(e, iv));
        L.iv.push(...subtractIntervals([[e.a, e.b]], openW));
        if (!r.area) L.open.push(...openW);
        L.hs.push({ a: e.a, b: e.b, h: num(r.side_h?.[e.side], num(r.height, 3)) });
        // Update 22 Des malam: bentuk dinding hasil edit dots di 3D.
        const ws = r.area ? null : wallShapeOf(r, e.side);
        if (ws) {
          const [Ls, Hs] = [e.b - e.a, wallSideH(r, e.side)];
          L.shapes.push({ a: e.a, b: e.b, pts: ws.map(([x, z]): Pt => [relToWorld(e, [x * Ls, x * Ls])[0], z * Hs]) });
        }
        lines.set(k, L);
      });
    }
    const fOps = ops.filter((o) => rooms.some((r) => r.id === o.room_id));
    // Revisi 3D 17 Des: kusen & daun sekali per bukaan (kunci), walau bukaan cocok ke 2 garis hampir sejajar.
    const doneOps = new Set<string>();
    // Revisi 3D 17 Des: dinding di bawah tangga (mis. kamar mandi bawah tangga) dipotong mengikuti bidang bawah tangga.
    const aboveF = floors.find((x) => x > f);
    const ceils = stairs3(f).filter((sx) => sx.kind !== 'TRAP').map((sx) => stairCeil(sx, aboveF != null ? (base.get(aboveF) ?? z0 + num(sx.height, 3)) - z0 : num(sx.height, 3)));
    // Update 22 Des: ruangan (terkecil) di titik q → dinding/kolom di tepi tangga dipotong bila seberangnya ruangan tangga itu sendiri.
    const byArea = rooms.map((r) => ({ id: r.id, pl: polys.get(r.id)!, a: polyArea(polys.get(r.id)!) })).sort((x, y) => x.a - y.a);
    const roomIdAt = (q: Pt) => byArea.find((o) => pointInPoly(o.pl, q[0], q[1]))?.id ?? null;
    const stairHost = ceils.map((c) => (c.foot ? roomIdAt(c.foot) : null));
    const minZ = (zs: (number | null)[]): number | null => zs.reduce<number | null>((m, z) => (z == null ? m : m == null ? z : Math.min(m, z)), null);
    const isHostOf = (i: number) => (p: Pt) => stairHost[i] != null && roomIdAt(p) === stairHost[i];
    /** Batas atas dinding di titik as q (normal n) relatif lantai; null = tidak di bawah tangga. */
    const wallCeil = (q: Pt, n: Pt): number | null => minZ(ceils.map((c, i) => wallUnderStair(c, q, n, t2, isHostOf(i))));
    const colCeil = (q: Pt, hw: number, hl: number): number | null => minZ(ceils.map((c, i) => columnUnderStair(c, q, hw, hl, isHostOf(i))));
    const corners = cornersOf(site, pos, f);
    const rosters = rostersOf(site, f).filter((x) => !rosterError(x));
    const arches = archItems(site, f).filter((x) => !archError(x));
    const niches = nichesOf(siteF).filter((x) => x.floor === f && rooms.some((r) => r.id === x.host.room.id));
    /** Bidang roster: tinggi penuh, dan baris bawahnya saja untuk varian dinding rendah. */
    const putRoster = (x: RosterItem, wk: string) => {
      const rows = Math.min(x.p.nz, Math.floor((LOW_WALL_H - x.z0) / x.h + 0.01));
      for (const low of [false, true])
        if (!low || rows > 0) add({ kind: 'ROSTER', floor: f, wallKey: wk, low, roster: x.id, color: normHex(x.p.color) ?? ROSTER_COLOR, solid: { type: 'mesh', tris: rosterMesh(x, z0, low ? rows : x.p.nz) } });
    };
    /** Dinding ber-roster selain dinding ruangan: potongan [awal, akhir, bawah, atas] di sekeliling lubangnya. */
    const rosterCut = (on: string, owner: string, wk: string, s0: number, s1: number, H: number, low: boolean): [number, number, number, number][] | null => {
      const mine = rosters.filter((x) => x.host.key === `${owner}:${on}`);
      if (!mine.length) return null;
      if (!low) for (const x of mine) putRoster(x, wk);
      return wallPieces(s0, s1, H, mine.map((x) => ({ a: x.s0, b: x.s1, z: [x.z0, x.z1] })));
    };
    for (const [key, L] of lines) {
      // 29 Des: satu garis dinding bisa melewati ruangan yang tinggi dindingnya berbeda → dipecah di pergantian tingginya
      // (dulu tingginya diambil dari ruangan di titik tengah saja, sehingga dinding ruangan lain ikut pendek).
      const segs = subtractIntervals(mergeIntervals(L.iv), mergeIntervals(L.open)).flatMap(([a, b], si) => heightRuns(a, b, L.hs).map((q, k) => ({ ...q, wid: k ? `${si}.${k}` : `${si}` })));
      segs.forEach(({ a, b, H, wid, el, er }) => {
        if (b - a < 0.01) return;
        // Revisi 3D 17 Des: bukaan dicocokkan secara geometri (garis hampir sejajar & berimpit, mis. sisi ruangan
        // yang miring 0,2°) supaya bolongan jendela/pintu tidak tertutup dinding ruangan sebelah.
        const here = fOps
          .map((o) => (sameLine(o, L) ? o : projOpening(o, L, t2 + EPS)))
          .filter((o): o is PlacedOpening => !!o && o.b > a - EPS && o.a < b + EPS);
        const holes = here
          .map((o) => ({ a: cornerHole(o, f2)[0], b: cornerHole(o, f2)[1], z: openingZ(o, H, head) }))
          .filter((h): h is { a: number; b: number; z: [number, number] } => !!h.z);
        const wk = `${f}|${key}|${wid}`;
        for (const x of rosters) {
          if (!x.host.on.startsWith('S:')) continue;
          const q = [x.s0, x.s1].map((s) => lineParam(L.o, L.c, ...worldOf(x.host, s), L.ang));
          const [qa, qb] = [Math.min(q[0].t, q[1].t), Math.max(q[0].t, q[1].t)];
          if (q.some((v) => Math.abs(v.off) > t2 + EPS) || qb < a - EPS || qa > b + EPS) continue;
          holes.push({ a: qa, b: qb, z: [x.z0, Math.min(x.z1, H)] });
          const m = (qa + qb) / 2;
          if (m >= a && m < b) putRoster(x, wk);
        }
        // Ornamen arch: list & bidangnya menempel di muka dinding. Bidang cekung memotong plester depannya 3 cm saja: dinding
        // dilubangi bertingkat (tepinya tertutup list) lalu diisi lagi dengan dinding yang lebih tipis di belakangnya.
        const nicheHoles: { a: number; b: number; z: [number, number]; dir: number; deep?: number }[] = [];
        for (const x of arches) {
          const q = [x.s0, x.s1].map((s) => lineParam(L.o, L.c, ...worldOf(x.host, s), L.ang));
          const [qa, qb] = [Math.min(q[0].t, q[1].t), Math.max(q[0].t, q[1].t)];
          const m = (qa + qb) / 2;
          if (q.some((v) => Math.abs(v.off) > t2 + EPS) || m < a || m >= b) continue;
          const face = lineParam(L.o, L.c, ...worldOf(x.host, (x.s0 + x.s1) / 2, x.dir), L.ang);
          const deep = x.p.deep && skin && !L.shapes.some((v) => v.a < qb && v.b > qa) ? ARCH_DEEP : 0;
          const g = archMesh(x, z0, f2 + 0.0005, deep);
          add({ kind: 'ARCH', floor: f, wallKey: wk, low: false, arch: x.id, color: normHex(x.p.field) ?? ARCH_FIELD_COLOR, solid: { type: 'mesh', tris: g.field } });
          add({ kind: 'ARCH', floor: f, wallKey: wk, low: false, arch: x.id, color: normHex(x.p.list) ?? ARCH_LIST_COLOR, solid: { type: 'mesh', tris: g.list } });
          if (deep)
            for (const [u, v, h] of deepSteps(x.p, x.shape)) {
              const e = [u, v].map((d) => (q[1].t > q[0].t ? q[0].t + d : q[0].t - d));
              nicheHoles.push({ a: Math.min(...e), b: Math.max(...e), z: [x.z0, x.z0 + h], dir: Math.sign(face.off) });
            }
        }
        // Niche kamar mandi: dinding dilubangi, lalu sisa batanya diisi lagi di belakang ceruknya.
        for (const x of niches) {
          const q = [x.off, x.off + x.w].map((s) => lineParam(L.o, L.c, ...hostPt(x.host, s), L.ang));
          const [qa, qb] = [Math.min(q[0].t, q[1].t), Math.max(q[0].t, q[1].t)];
          if (q.some((v) => Math.abs(v.off) > t2 + EPS) || qb < a + EPS || qa > b - EPS) continue;
          const zn = x.host.z0 + x.z - z0;
          const face = lineParam(L.o, L.c, ...hostPt(x.host, x.off, 1), L.ang);
          nicheHoles.push({ a: qa, b: qb, z: [zn, zn + x.h], dir: Math.sign(face.off), deep: x.deep });
          const m = (qa + qb) / 2;
          if (m >= a && m < b) for (const it of nicheItems(x)) add({ ...it, wallKey: wk, low: false });
        }
        const P = (s: number, off = 0): Pt => linePoint(L.o, L.c, s, L.ang, off);
        const nrm = ((A: Pt, B: Pt): Pt => [B[0] - A[0], B[1] - A[1]])(P(0), P(0, 1));
        // Mode Dicat: potongan di samping bukaan dibelah setinggi bukaannya, jadi muka tegaknya entah terlihat penuh atau tertanam penuh.
        const jambCut = (ps: [number, number, number, number][]): [number, number, number, number][] =>
          !skin
            ? ps
            : ps.flatMap(([sa, sb, za, zb]) => {
                const zs = holes.filter((h) => Math.abs(h.a - sb) < 1e-3 || Math.abs(h.b - sa) < 1e-3).flatMap((h) => h.z).filter((z) => z > za + 0.02 && z < zb - 0.02);
                const cut = [...new Set([za, ...zs, zb])].sort((x, y) => x - y);
                return cut.slice(1).map((z, i): [number, number, number, number] => [sa, sb, cut[i], z]);
              });
        for (const low of [false, true]) {
          const HH = low ? Math.min(H, LOW_WALL_H) : H;
          const shaped = L.shapes.filter((x) => x.a < b - 0.01 && x.b > a + 0.01);
          if (shaped.length) {
            // Bagian di bawah lantai (hasil tarikan ke bawah) ikut digambar; tangga di atasnya tetap memotong puncak.
            for (const pc of [...wallPieces(a - f2 * el, b + f2 * er, HH, low ? holes : [...holes, ...nicheHoles]), [a - f2 * el, b + f2 * er, -50, 0] as [number, number, number, number]])
              for (const [s0, s1, b0, b1, t0, t1] of clipPiece(pc, shaped, [a, b])) {
                const cap = (s: number, v: number) => (ceils.length ? Math.min(v, wallCeil(P(s), nrm) ?? v) : v);
                const [u0, u1] = [Math.max(b0, cap(s0 + 0.001, t0)), Math.max(b1, cap(s1 - 0.001, t1))];
                if (Math.max(u0 - b0, u1 - b1) < 0.003) continue;
                if (skin && Math.abs(b0 - b1) < 1e-4 && Math.abs(u0 - u1) < 1e-4) {
                  add({ kind: 'WALL', floor: f, wallKey: wk, low, solid: { type: 'box', p0: P(s0), p1: P(s1), t: tw, z0: z0 + b0, z1: z0 + u0 } });
                  continue;
                }
                const ring: [number, number][] = [[s0, f2], [s1, f2], [s1, -f2], [s0, -f2]];
                const at = (zs: number[]) => ring.map(([s, d], k) => [...P(s, d), z0 + zs[k]] as SP3);
                add({ kind: 'WALL', floor: f, wallKey: wk, low, solid: { type: 'hexa', bot: at([b0, b1, b1, b0]), top: at([u0, u1, u1, u0]) } });
              }
          } else for (const [sa, sb, za, zb] of jambCut(wallPieces(a - f2 * el, b + f2 * er, HH, low ? holes : [...holes, ...nicheHoles]))) {
            const under = ceils.length ? clipUnder(sa, sb, za, zb, (sv) => wallCeil(P(sv), nrm)) : null;
            if (!under || (under.length === 1 && Math.abs(under[0][3] - zb) < 1e-6 && Math.abs(under[0][4] - zb) < 1e-6)) {
              add({ kind: 'WALL', floor: f, wallKey: wk, low, solid: { type: 'box', p0: P(sa), p1: P(sb), t: tw, z0: z0 + za, z1: z0 + zb } });
              continue;
            }
            for (const [s0, s1, zz, zt0, zt1] of under) {
              const bot: SP3[] = [
                [...P(s0, f2), z0 + zz],
                [...P(s1, f2), z0 + zz],
                [...P(s1, -f2), z0 + zz],
                [...P(s0, -f2), z0 + zz],
              ] as SP3[];
              const tops = [zt0, zt1, zt1, zt0];
              add({ kind: 'WALL', floor: f, wallKey: wk, low, solid: { type: 'hexa', bot, top: bot.map((q, k) => [q[0], q[1], z0 + tops[k]] as SP3) } });
            }
          }
        }
        for (const h of nicheHoles) {
          // Sedikit lebih dalam dari bidang arch supaya sambungannya tidak tembus ke muka bidang.
          const cut = h.deep ?? ARCH_DEEP + 0.008;
          const o = (-h.dir * cut) / 2;
          add({ kind: 'WALL', floor: f, wallKey: wk, low: false, solid: { type: 'box', p0: P(h.deep ? Math.max(h.a, a) : h.a, o), p1: P(h.deep ? Math.min(h.b, b) : h.b, o), t: tw - cut, z0: z0 + h.z[0], z1: z0 + h.z[1] } });
        }
        // Kusen & daun pintu/jendela, pagar & roster di bolongan dinding.
        for (const o of here) {
          const ok = `${o.room_id}:${o.opening_idx}:${o.unit_idx}`;
          if (doneOps.has(ok)) continue;
          doneOps.add(ok);
          const z = openingZ(o, Math.max(H, ...segs.filter((q) => q.a < o.b - 0.01 && q.b > o.a + 0.01).map((q) => q.H)), head);
          if (!z) continue;
          const dv = doorInfo(o, P, polys.get(o.room_id), t2);
          const cg = o.corner && corners.find((c) => c.id === o.corner!.id);
          if (cg) for (const it of cornerSide3(cg, o.corner!.on, z0, tw)) add({ ...it, floor: f, wallKey: wk });
          else openingParts(o, z, (s, off) => P(s, off), o.type.kind === 'PAGAR' ? z0 + gateElev(site, o, pos, base).z : z0, tw, f, wk, add, dv);
          // QA 18 Des: balok gantung (lintel) di atas bolongan pintu/jendela — topian menempel ke balok ini.
          const ld = showBalok || sh3.gantung ? lintelDims(site, o, pos, skin ? tw : t + 0.01) : null;
          const [la, lb] = ld?.span ?? [o.a, o.b];
          // Update 22 Des: balok gantung di bawah tangga ikut dipotong bidang bawah tangga.
          const lc = ld && ceils.length ? minZ([0, 0.25, 0.5, 0.75, 1].map((k) => wallCeil(P(la + (lb - la) * k), nrm))) : null;
          const lz = ld ? Math.min(z[1] + ld.h, H, lc ?? Infinity) : 0;
          if (ld && lz > z[1] + 0.01) add({ kind: 'BEAM', floor: f, sub: 'BALOK', hang: true, solid: { type: 'box', p0: P(la), p1: P(lb), t: skin ? tw : t + 0.01, z0: z0 + z[1], z1: z0 + lz } });
          const mp = P((o.a + o.b) / 2);
          if (!cg || (cg.g.sash && cg.g.sash.on === o.corner!.on)) opInfo.push({ key: cg ? `ks:${cg.id}` : dv.key, floor: f, label: `${o.type.code || ''} · ${o.type.name || ''}`, at: [mp[0], mp[1], z0 + (z[0] + z[1]) / 2], door: o.type.kind === 'PINTU' });
        }
        // Dinding luar / dalam: cek ruangan di kedua sisi titik tengah.
        const pa = P(a);
        const pb = P(b);
        face(f, pa, pb, f2);
        const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) || 1;
        const n: Pt = [-(pb[1] - pa[1]) / len, (pb[0] - pa[0]) / len];
        const m: Pt = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
        const inside = (sg: number) => solidPolys.some((pl) => pointInPoly(pl, m[0] + n[0] * 0.3 * sg, m[1] + n[1] * 0.3 * sg));
        const iL = inside(1);
        const iR = inside(-1);
        walls.push({ key: wk, floor: f, a: pa, b: pb, out: iL && iR ? null : iL ? [-n[0], -n[1]] : iR ? n : [0, 0] });
      });
    }

    // 2') Bukaan tanpa pintu yang diberi tinggi: balok gantung 10×10 cm + dinding di atasnya sampai puncak dinding.
    headRuns(site).forEach((h, hi) => {
      if (h.floor !== f || !rooms.some((r) => h.rooms.includes(r.id))) return;
      const P = (s: number, off = 0): Pt => linePoint(h.o, h.c, s, h.ang, off);
      const nrm = ((A: Pt, B: Pt): Pt => [B[0] - A[0], B[1] - A[1]])(P(0), P(0, 1));
      const cap = ceils.length ? minZ([0, 0.25, 0.5, 0.75, 1].map((k) => wallCeil(P(h.a + (h.b - h.a) * k), nrm))) : null;
      const H = Math.min(h.H, cap ?? Infinity);
      const beam = showBalok || sh3.gantung;
      const zb = Math.min(H, h.head + OPEN_BEAM);
      const wk = `${f}|head|${hi}`;
      const z = beam ? zb : h.head;
      if (H - z > 0.005) add({ kind: 'WALL', floor: f, wallKey: wk, low: false, solid: { type: 'box', p0: P(h.a), p1: P(h.b), t: tw, z0: z0 + z, z1: z0 + H } });
      if (beam && zb - h.head > 0.005) add({ kind: 'BEAM', floor: f, sub: 'BALOK', hang: true, solid: { type: 'box', p0: P(h.a), p1: P(h.b), t: skin ? tw : t + 0.01, z0: z0 + h.head, z1: z0 + zb } });
      const m = P((h.a + h.b) / 2);
      const side = (sg: number) => solidPolys.some((pl) => pointInPoly(pl, m[0] + nrm[0] * 0.3 * sg, m[1] + nrm[1] * 0.3 * sg));
      const [p1, p2] = [side(1), side(-1)];
      walls.push({ key: wk, floor: f, a: P(h.a), b: P(h.b), out: p1 && p2 ? null : p1 ? [-nrm[0], -nrm[1]] : p2 ? nrm : [0, 0] });
    });

    // 2'') Pagar di sisi tanpa dinding (mis. muka garasi): daun pagar tetap digambar.
    for (const o of fOps) {
      const ok = `${o.room_id}:${o.opening_idx}:${o.unit_idx}`;
      const r = rooms.find((x) => x.id === o.room_id);
      if (doneOps.has(ok) || o.type.kind !== 'PAGAR' || r?.sides[o.side] !== 'TERBUKA') continue;
      doneOps.add(ok);
      const P = (s: number, off = 0): Pt => linePoint(o.o, o.c, s, o.ang ?? (o.o === 'V' ? 90 : 0), off);
      const dv = doorInfo(o, P, polys.get(o.room_id), t2);
      const wk = `${f}|gate|${ok}`;
      const H = openHeadOf(r, o.side) ?? num(r.side_h?.[o.side], num(r.height, 3));
      openingParts(o, [0, H], P, z0 + gateElev(site, o, pos, base).z, tw, f, wk, add, dv);
      const mp = P((o.a + o.b) / 2);
      opInfo.push({ key: dv.key, floor: f, label: `${o.type.code || ''} · ${o.type.name || ''}`, at: [mp[0], mp[1], z0 + num(o.type.height, 1.2) / 2], door: false });
      walls.push({ key: wk, floor: f, a: P(o.a), b: P(o.b), out: [0, 0] });
    }

    // 1b) Update 22 Des: plafon — titik 0 Ceiling Clearance = tepat di bawah balok induk; > 0 → plafon menutup balok dari
    //     bawah. Berlubang di void lantai atas & badan tangga, tepi lubang ditutup bidang tegak sampai bawah balok.
    const ceilCuts = new Map<string, Pt[][]>();
    /** Tepi lubang plafon (void & tangga): celah dari bawah balok sampai bawah dak ditutup gypsum bila tidak ada balok yang tergambar. */
    const ceilRims: { A: Pt; B: Pt; room: RabRoom; z0: number; z1: number; wall?: boolean }[] = [];
    let slabsUp: Pt[][] = [];
    {
      const withCeil = rooms.filter((r) => (ceilingClear(site, r) > 0.001 || hasCeilLevels(site, r)) && !isRooftopRoom(site, r));
      // Void rooftop hanya melubangi dak; plafon di bawahnya tetap utuh.
      const capped = roofCaps(site, f);
      const same = (a: Pt[], b: Pt[]) => a.length === b.length && a.every((q, i) => Math.hypot(q[0] - b[i][0], q[1] - b[i][1]) < 1e-6);
      const above = ((aboveF != null && voidHoles.get(aboveF)) || []).filter((v) => !capped.some((c) => same(c, v)));
      const cuts = withCeil.length && aboveF != null ? upperVoids(site, visibleRooms.filter((r) => floorKey(r) === aboveF), pos, above) : [];
      /** Clearance 0 (atau bagian tanpa level): void rooftop ditutup plafon tepat di bawah balok induk, tepinya naik sampai bawah dak. */
      const capVoids = (r: RabRoom, bare: Pt[][]) => {
        const z = ceilingTopZ(site, r, base) - CAP_GAP;
        const zs = lampMountZ(site, r, base);
        const own = r.ceil_color ? { color: r.ceil_color } : {};
        const tri = capped.flatMap((v) => bare.flatMap((p) => intersectPolys(v, p))).flatMap((p) => p.slice(1, -1).flatMap((_, i) => [p[0], p[i + 1], p[i + 2]]));
        if (!tri.length) return;
        add({ kind: 'CEIL', floor: f, roomId: r.id, ...own, solid: { type: 'tris', tris: tri.map(([x, y]) => [x, y, z] as P3) } });
        if (zs - z < 0.01) return;
        for (const v of capped)
          v.forEach((A, i) => {
            const B = v[(i + 1) % v.length];
            const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
            const n = Math.max(1, Math.ceil(L / 0.1));
            const at = (k: number): Pt => [A[0] + ((B[0] - A[0]) * k) / n, A[1] + ((B[1] - A[1]) * k) / n];
            const [nx, ny] = [(-(B[1] - A[1]) / (L || 1)) * 0.01, ((B[0] - A[0]) / (L || 1)) * 0.01];
            const inside = (m: Pt) => [1, -1].some((k) => pointInPoly(v, m[0] + nx * k, m[1] + ny * k) && bare.some((p) => pointInPoly(p, m[0] + nx * k, m[1] + ny * k)));
            let k0 = -1;
            for (let k = 0; k <= n; k++) {
              const ok = k < n && inside(at(k + 0.5));
              if (ok && k0 < 0) k0 = k;
              if (!ok && k0 >= 0) {
                const [P, Q] = [at(k0), at(k)];
                add({ kind: 'CEIL', floor: f, roomId: r.id, ...own, solid: { type: 'face', pts: [[P[0], P[1], z], [Q[0], Q[1], z], [Q[0], Q[1], zs], [P[0], P[1], zs]] } });
                k0 = -1;
              }
            }
          });
      };
      const nested = (r: RabRoom) => withCeil.length || capped.length ? rooms.filter((o) => o.id !== r.id && !o.area && polyArea(polys.get(o.id)!) < polyArea(polys.get(r.id)!) - 0.01).map((o) => polys.get(o.id)!) : [];
      if (capped.length)
        for (const r of rooms) if (!withCeil.includes(r) && !isRooftopRoom(site, r)) capVoids(r, subtractPolys(polys.get(r.id)!, nested(r)));
      const polysOn = (fl: number) => site.rooms.filter((r) => floorKey(r) === fl && pos.get(r.id)).map((r) => roomPolyOf(r, pos.get(r.id) as Rect));
      if (withCeil.length && aboveF != null)
        slabsUp = visibleRooms.filter((r) => floorKey(r) === aboveF && pos.get(r.id) && (!r.area || areaHasDak(site, r))).flatMap((r) => subtractPolys(roomPolyOf(r, pos.get(r.id) as Rect), cuts));
      const [onF, onUp] = withCeil.length && aboveF != null ? [polysOn(f), polysOn(aboveF)] : [[], []];
      for (const r of withCeil) {
        const zTop = ceilingTopZ(site, r, base);
        const zc = zTop - ceilingClear(site, r);
        const zSlab = zTop + beamDimsAt(site, f).h;
        /** Bawah dak yang terlihat di atas lubang plafon ruangan tangga. */
        const bareSlab: Pt[][] = [];
        // Ruangan tangga: plafon terbuka di atas anak tangga yang dilalui kepala (1,9 m). Ruangan di BAWAH tangga (mis. kamar
        // mandi): badan tangga sendiri menutup atasnya → plafon hanya dilubangi di bagian tangga yang lebih rendah dari plafon.
        let open = cuts;
        ceils.forEach((c, i) => {
          if (stairHost[i] === r.id) {
            for (const q of c.treads) {
              if (z0 + q.z + 1.9 <= zc) continue;
              // Anak tangga yang hanya sedikit masuk ke bawah dak: plafon diteruskan sampai tepi dak, jadi tepinya rata.
              const under = slabsUp.flatMap((s) => intersectPolys(q.poly, s));
              const thin = under.filter((p) => {
                const long = Math.max(...p.map((a, k) => Math.hypot(p[(k + 1) % p.length][0] - a[0], p[(k + 1) % p.length][1] - a[1])));
                return polyArea(p) / (long || 1) < 0.12;
              });
              bareSlab.push(...under.filter((p) => !thin.includes(p)));
              open = [...open, ...(thin.length ? subtractPolys(q.poly, thin) : [q.poly])];
            }
            return;
          }
          const soffit = (q: Pt[]) => c.at(q.reduce((n, v) => n + v[0], 0) / q.length, q.reduce((n, v) => n + v[1], 0) / q.length) ?? Infinity;
          open = [...open.flatMap((v) => subtractPolys(v, c.treads.map((q) => q.poly))), ...c.treads.filter((q) => z0 + soffit(q.poly) < zc + 0.02).map((q) => q.poly)];
        });
        open = [...open, ...bareCeilings(site, r, polys.get(r.id)!, onF, onUp)];
        if (r.leds?.length) ceilCuts.set(r.id, open);
        const own = r.ceil_color ? { color: r.ceil_color } : {};
        const slabTri = bareSlab.flatMap((p) => intersectPolys(p, polys.get(r.id)!)).flatMap((p) => p.slice(1, -1).flatMap((_, k) => [p[0], p[k + 1], p[k + 2]]));
        if (slabTri.length) add({ kind: 'CEIL', floor: f, roomId: r.id, ...own, solid: { type: 'tris', tris: slabTri.map(([x, y]) => [x, y, zSlab - CAP_GAP] as P3) } });
        const rim = (A: Pt, B: Pt) => aboveF != null && ceilRims.push({ A, B, room: r, z0: zTop, z1: zSlab });
        if (hasCeilLevels(site, r)) {
          // Update 22 Des malam #2: plafon bertingkat — bidang datar per level + sisi tegak antar-level.
          const pl = polys.get(r.id)!;
          const near = nested(r);
          const zones = cutZones(ceilZones(site, r, pl), [...open, ...near]);
          for (const z of zones) {
            const tri = z.drop == null ? [] : z.pieces.flatMap((p) => p.slice(1, -1).flatMap((_, i) => [p[0], p[i + 1], p[i + 2]]));
            if (tri.length) add({ kind: 'CEIL', floor: f, roomId: r.id, ...(z.color ? { color: z.color } : {}), solid: { type: 'tris', tris: tri.map(([x, y]) => [x, y, zc - z.drop!] as P3) } });
          }
          if (capped.length) capVoids(r, zones.filter((z) => z.drop == null).flatMap((z) => z.pieces));
          const zOpen = ceilingClear(site, r) > 0.001 ? zTop : lampMountZ(site, r, base);
          for (const s of ceilSteps(zones, pl, near, f2)) {
            const [lo, hi] = [zc - s.lo, s.hi == null ? zOpen : zc - s.hi];
            if (s.hi == null && zOpen === zTop) rim(s.a, s.b);
            if (hi - lo > 0.001) add({ kind: 'CEIL', floor: f, roomId: r.id, ...(s.color ? { color: s.color } : {}), solid: { type: 'face', pts: [[s.a[0], s.a[1], lo], [s.b[0], s.b[1], lo], [s.b[0], s.b[1], hi], [s.a[0], s.a[1], hi]] } });
          }
          continue;
        }
        const { tris, skirts } = ceilingParts(polys.get(r.id)!, open, nested(r), f2);
        if (!tris.length) continue;
        add({ kind: 'CEIL', floor: f, roomId: r.id, ...own, solid: { type: 'tris', tris: tris.map(([x, y]) => [x, y, zc] as P3) } });
        for (const [A, B] of skirts) add({ kind: 'CEIL', floor: f, roomId: r.id, ...own, solid: { type: 'face', pts: [[A[0], A[1], zc], [B[0], B[1], zc], [B[0], B[1], zTop], [A[0], A[1], zTop]] } });
        for (const [A, B] of skirts) rim(A, B);
      }
      // Tepi void tepat di atas dinding: tertutup baloknya; bila baloknya tidak ada / tidak ditampilkan, ditutup gypsum juga.
      const inVoid = (q: Pt) => cuts.some((v) => pointInPoly(v, q[0], q[1]));
      for (const v of cuts)
        v.forEach((A, i) => {
          const B = v[(i + 1) % v.length];
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (L < 0.05) return;
          const n: Pt = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
          const N = Math.max(1, Math.ceil(L / 0.05));
          const at = (k: number, d = 0): Pt => [A[0] + ((B[0] - A[0]) * k) / N + n[0] * d, A[1] + ((B[1] - A[1]) * k) / N + n[1] * d];
          const host = (k: number): RabRoom | null => {
            const [p, q] = [inVoid(at(k + 0.5, 0.03)), inVoid(at(k + 0.5, -0.03))];
            if (p === q || ceilRims.some((g) => !g.wall && beside(at(k + 0.5), g.A, g.B, 0.08))) return null;
            const m = at(k + 0.5, p ? 0.12 : -0.12);
            return withCeil.filter((r) => pointInPoly(polys.get(r.id)!, m[0], m[1])).sort((a, b) => polyArea(polys.get(a.id)!) - polyArea(polys.get(b.id)!))[0] ?? null;
          };
          let from = 0;
          let cur = host(0);
          for (let k = 1; k <= N; k++) {
            const h = k < N ? host(k) : null;
            if (h === cur && k < N) continue;
            if (cur) ceilRims.push({ A: at(from), B: at(k), room: cur, z0: ceilingTopZ(site, cur, base), z1: ceilingTopZ(site, cur, base) + beamDimsAt(site, f).h, wall: true });
            from = k;
            cur = h;
          }
        });
    }

    // 2a) Revisi 17 Des: topian (kanopi beton) di atas ambang atas bukaan dinding Luar.
    for (const o of fOps) {
      if (o.topian?.box) continue;
      const g = topianGeom(site, o, pos);
      const zz = g && openingZ(o, height.get(f) ?? 3, head);
      if (!g || !zz) continue;
      add({ kind: 'TOPIAN', floor: f, cant: `${o.room_id}:${o.opening_idx}:${o.unit_idx}`, ...(topianPainted(o.topian) ? { faces: o.topian!.paint } : {}), solid: { type: 'prism', poly: g.pts, z0: z0 + zz[1] + g.gap, z1: z0 + zz[1] + g.gap + g.t } });
    }

    // 2a'') Kantilever: bingkai beton O / C / tidak simetris mengelilingi bukaan.
    for (const g of cantsOf(site, f, pos, fOps)) {
      const base0 = normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT;
      const [ci, co] = [normHex(g.box.cin) ?? base0, normHex(g.box.cout) ?? base0];
      const cant = `${g.op.room_id}:${g.op.opening_idx}:${g.op.unit_idx}`;
      const W = (q: number[]): SP3 => [...cantWorld(g, q[0], q[1]), z0 + q[2]] as SP3;
      for (const p of g.plates) {
        const flat = p.side === 'T' || p.side === 'B';
        add({
          kind: 'TOPIAN', floor: f, cant,
          faces: p.side === 'T' ? { top: co, bottom: ci, side: co } : p.side === 'B' ? { top: ci, bottom: co, side: co } : { top: co, bottom: co, side: co, inner: { c: ci, n: p.side === 'L' ? g.u : [-g.u[0], -g.u[1]] } },
          solid: flat ? { type: 'prism', poly: p.top.map((q) => cantWorld(g, q[0], q[1])), z0: z0 + p.bot[0][2], z1: z0 + p.top[0][2] } : { type: 'hexa', bot: p.bot.map(W), top: p.top.map(W) },
        });
      }
      const sp = cantSupports(site, g);
      const mid = -drawWallT(site) / 2;
      const bw = skin ? tw : t + 0.01;
      if (sp.sill && (showBalok || sh3.gantung)) add({ kind: 'BEAM', floor: f, sub: 'BALOK', hang: true, solid: { type: 'box', p0: cantWorld(g, sp.sill.s0, mid), p1: cantWorld(g, sp.sill.s1, mid), t: bw, z0: z0 + sp.sill.z0, z1: z0 + sp.sill.z1 } });
      if (showCol) for (const q of sp.posts) {
        const c = cantWorld(g, q.s, mid);
        add({ kind: 'COLUMN', floor: f, solid: { type: 'obox', x: c[0], y: c[1], w: sp.w, l: bw, rot: (Math.atan2(g.u[1], g.u[0]) * 180) / Math.PI, z0, z1: z0 + q.h } });
      }
    }

    // Lisplang beton di tepi dak & balok yang tampak luar.
    for (const g of lispOn(site, f)) {
      if (!pos.get(g.roomId) || site.rooms.find((r) => r.id === g.roomId)?.view_hidden) continue;
      const c = normHex(g.color) ?? normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT;
      for (const h of lispHexas(g, skin)) add({ kind: 'LISP', floor: f, lisp: g.key, faces: { top: c, bottom: c, side: c }, solid: { type: 'hexa', bot: h.bot.map(([x, y, z]) => [x, y, z0 + z] as SP3), top: h.top.map(([x, y, z]) => [x, y, z0 + z] as SP3) } });
    }

    // 2a') Update 22 Des: lampu ruangan (di bawah plafon) & lampu tempel topian.
    const putLamp = (l: PlacedLamp, z: number) => {
      const li = lampItems(l, z);
      li.items.forEach(add);
      for (const at of li.bulbs ?? [li.bulb]) lampPts3.push({ key: l.key, floor: f, at, color: kelvinHex(l.kelvin), watt: l.watt / (li.bulbs?.length || 1) });
    };
    for (const r of rooms) {
      const rc = r.lamps?.length ? pos.get(r.id) : undefined;
      if (!rc) continue;
      const poly = polys.get(r.id)!;
      for (const l of roomLamps(site, r, rc)) putLamp(l, lampZAt(site, r, base, pos, { poly, x: l.x, y: l.y }));
    }
    for (const o of fOps) {
      const g = o.topian?.lamp ? topianGeom(site, o, pos) : null;
      const zz = g && openingZ(o, height.get(f) ?? 3, head);
      if (g && zz) for (const l of topianLamps(site, o, pos)) putLamp(l, z0 + zz[1] + g.gap);
    }

    // Update 22 Des malam #2: LED strip — garis menyala, sapuan cahaya, dan titik cahaya tiap ± 1,5 m.
    for (const p of ledsOf(siteF)) {
      if (p.floor !== f || !rooms.some((r) => r.id === p.room.id)) continue;
      const cut = p.led.place === 'LEVEL' || p.led.place === 'WALL_TOP' ? (ceilCuts.get(p.room.id) ?? []) : [];
      for (const q of p.runs.flatMap((x) => cutRun(x, cut))) {
        const L = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]);
        if (L < 0.01) continue;
        add({ kind: 'LAMP', floor: f, roomId: p.room.id, lamp: p.key, glow: true, color: p.color, solid: { type: 'tube', a: q.a, b: q.b, r: 0.006 } });
        for (const w of q.wash) {
          const e = (v: P3, k: number): P3 => [v[0] + w.off[0] + w.dir[0] * k, v[1] + w.off[1] + w.dir[1] * k, v[2] + w.off[2] + w.dir[2] * k];
          washes3.push({ key: p.key, floor: f, color: p.color, pts: [e(q.a, 0), e(q.b, 0), e(q.b, w.w), e(q.a, w.w)], ...(p.led.place === 'WALL_H' || p.led.place === 'WALL_V' ? { fade: true } : {}) });
        }
        const N = Math.max(1, Math.round(L / 1.5));
        const low = p.led.place === 'WALL_V' ? 0 : p.led.place === 'WALL_H' && p.led.up ? 0.2 : -0.25;
        for (let i = 0; i < N; i++) {
          const t = (i + 0.5) / N;
          const at = [0, 1, 2].map((k) => q.a[k] + (q.b[k] - q.a[k]) * t + q.n[k] * 0.35 + (k === 2 ? low : 0)) as P3;
          lampPts3.push({ key: p.key, floor: f, at, color: p.color, watt: (p.watt / Math.max(0.01, p.len)) * (L / N), strip: true });
        }
      }
    }

    // 2a'') Update 22 Des: alat listrik di dinding.
    for (const p of allElec(siteF, f, pos)) if (rooms.some((r) => r.id === p.room.id)) elecItems(site, p).forEach(add);

    // 2b) Dinding Tambahan (lanjutan sisi).
    for (const r of rooms) {
      const xs = extraWallSegs(r, polys.get(r.id)!);
      for (const sg of xs) {
        const wk = `${f}|xw|${r.id}|${sg.w.id}${sg.i ? `|${sg.i}` : ''}`;
        const th = num(sg.w.w, t);
        // Update 22 Des: sudut antar-ruas bertemu rapat; ruas parapet bata berdiri di bawah ring baloknya.
        const [e0, e1] = extraWallMiter(xs, sg, th);
        const L = Math.hypot(sg.B[0] - sg.A[0], sg.B[1] - sg.A[1]) || 1;
        const u: Pt = [(sg.B[0] - sg.A[0]) / L, (sg.B[1] - sg.A[1]) / L];
        const p0: Pt = [sg.A[0] - u[0] * e0, sg.A[1] - u[1] * e0];
        const p1: Pt = [sg.B[0] + u[0] * e1, sg.B[1] + u[1] * e1];
        const framed = sg.par && sg.w.mat !== 'BETON' && (showRing || opts.struct !== false);
        const H = framed ? sg.h - parapetRingH(sg.h) : sg.h;
        for (const low of [false, true]) {
          const HH = low ? Math.min(H, LOW_WALL_H) : H;
          const cut = rosterCut(`X:${sg.w.id}:${sg.i}`, r.id, wk, -e0 - skin, L + e1 + skin, HH, low);
          for (const [sa, sb, za, zb] of cut ?? [])
            add({ kind: 'WALL', floor: f, wallKey: wk, low, solid: { type: 'box', p0: shift(sg.A, u, sa), p1: shift(sg.A, u, sb), t: flush(th), z0: z0 + za, z1: z0 + zb } });
          if (!cut) add({ kind: 'WALL', floor: f, wallKey: wk, low, solid: { type: 'box', p0: shift(p0, u, -skin), p1: shift(p1, u, skin), t: flush(th), z0, z1: z0 + HH } });
        }
        face(f, sg.A, sg.B, flush(th) / 2);
        walls.push({ key: wk, floor: f, a: sg.A, b: sg.B, out: [0, 0] });
      }
    }

    // 2c) Finishing tepi: railing besi, kaca, parapet — di sisi terbuka, tepi void & tepi dak.
    for (const e of finishEdges(site, f, pos, true)) {
      const fin = e.fin;
      if (!fin) continue;
      const { P: p0, Q: p1, len } = finishSpan(e, fin);
      if (len < 0.05) continue;
      const r = e.room;
      // Ruangan yang disembunyikan (ikon mata) tidak digambar, termasuk railing/parapetnya.
      const poly = polys.get(r.id);
      if (!poly || r.view_hidden) continue;
      const rz = roomZ(r);
      const h = num(fin.h_custom ?? fin.h, fin.kind === 'PARAPET' ? 1 : 1);
      const wk = `${f}|rail|${r.id}|${e.ref.src}|${e.ref.vid || ''}|${e.ref.idx}`;
      // QA 18 Des: parapet bata ≥ 50 cm diberi ring balok di puncaknya (digambar terpisah) → dinding parapet di bawah ring.
      const framed = fin.kind === 'PARAPET' && parapetMatOf(fin) !== 'BETON' && h >= PARAPET_FRAME_MIN_H - 1e-6 && (showRing || opts.struct !== false);
      const hw = framed ? h - Math.min(PARAPET_RING_H, h / 2) : h;
      const ux = (p1[0] - p0[0]) / len;
      const uy = (p1[1] - p0[1]) / len;
      const [par, pw] = [fin.kind === 'PARAPET', num(fin.w, 0.15)];
      if (par) face(f, p0, p1, flush(pw) / 2);
      for (const low of [false, true]) {
        const HH = low ? Math.min(hw, LOW_WALL_H) : hw;
        const cut = par ? rosterCut(`E:${e.ref.src}:${e.ref.vid ?? ''}:${e.ref.idx}`, r.id, wk, -skin, len + skin, HH, low) : null;
        for (const [sa, sb, za, zb] of cut ?? []) railParts(fin.kind, shift(p0, [ux, uy], sa), shift(p0, [ux, uy], sb), rz + za, zb - za, flush(pw), f, wk, low, add);
        if (!cut) railParts(fin.kind, par ? shift(p0, [ux, uy], -skin) : p0, par ? shift(p1, [ux, uy], skin) : p1, rz, HH, par ? flush(pw) : pw, f, wk, low, add);
      }
      const inL = pointInPoly(poly, (p0[0] + p1[0]) / 2 - uy * 0.3, (p0[1] + p1[1]) / 2 + ux * 0.3);
      walls.push({ key: wk, floor: f, a: p0, b: p1, out: inL ? [uy, -ux] : [-uy, ux] });
    }

    // 2d) Pagar bebas (Dinding Tambahan berjenis pagar di denah).
    for (const w of site.walls || []) {
      if ((w.floor ?? 1) !== f || !w.kind || !Number.isFinite(w.x) || !Number.isFinite(w.y)) continue;
      const L = num(w.length);
      if (L < 0.05) continue;
      const A: Pt = [Number(w.x), Number(w.y)];
      const B: Pt = w.dir === 'V' ? [A[0], A[1] + L] : [A[0] + L, A[1]];
      const h = num(w.height, 1.8);
      const wk = `${f}|pagar|${w.id}`;
      // Revisi 22 Des #2: kaki pagar mengikuti lantai miring / tanah di bawahnya, atau elevasi yang diisi.
      const ev = fenceElev(site, w, pos, base);
      for (const low of [false, true]) {
        const HH = low ? Math.min(h, LOW_WALL_H) : h;
        const rise = ev.b - ev.a;
        const cut = rosterCut('F', w.id, wk, 0, L, HH, low);
        const at = (s: number): Pt => [A[0] + ((B[0] - A[0]) * s) / L, A[1] + ((B[1] - A[1]) * s) / L];
        for (const [sa, sb, za, zb] of cut ?? []) fenceParts(w.kind, at(sa), at(sb), z0 + ev.a + za + (rise * sa) / L, zb - za, f, wk, low, add, (rise * (sb - sa)) / L);
        if (!cut) fenceParts(w.kind, A, B, z0 + ev.a, HH, f, wk, low, add, rise);
      }
      walls.push({ key: wk, floor: f, a: A, b: B, out: [0, 0] });
    }

    // 3) Kolom (bila struktur ditampilkan). Revisi 3D 17 Des: atau per filter Tampilan 2D (Kolom / Balok / Ring).
    // Balok di puncak dinding lantai ini = Balok Struktur Lantai milik lantai di atasnya, atau Ring Balok Atap
    // bila lantai ini teratas / tepat di bawah Rooftop (sama seperti filter di denah).
    const beamSub: 'BALOK' | 'RING' = !floors.some((x) => x > f) || site.rooftop?.floor === floors.filter((x) => x > f).sort((a, b) => a - b)[0] ? 'RING' : 'BALOK';
    const beamOn = (k: 'BALOK' | 'RING') => (k === 'RING' ? showRing : showBalok);
    if (showCol || showBalok || showRing) {
      // Revisi 17 Des: balok induk / ring di atas dinding (tidak melewati dinding; dak lantai atas tepat di atasnya).
      const wTop = z0 + (height.get(f) ?? 3);
      // Revisi 20 Des: ukuran Ring Balok terpisah dari Balok Induk.
      const { h: bh, w: bw } = beamDimsAt(site, f);
      const bwF = flush(bw);
      const ringD = ringDims(st);
      // Revisi 3D 17 Des: kolom berhenti di bawah balok; di atas kolom balok dibuat selebar kolom (balok membungkus
      // kolom penuh) sehingga ujung kolom tidak lagi menembus dak / terlihat sebagai garis di atas rooftop.
      // Kolom yang menempel ruangan lebih rendah (beda peil) turun ke lantai ruangan itu, bukan naik ke atas.
      // 29 Des: Area landai / rendah juga, untuk kolom yang tidak menyentuh ruangan (kolom carport).
      const lowRooms = f === lowest ? rooms.filter((r) => (Number(r.peil) || 0) < -1e-6 || !!r.peil_slope).sort((x, y) => Number(!!x.area) - Number(!!y.area)) : [];
      const dropAt = (x: number, y: number) => {
        let d = 0;
        const touch = (pl: Pt[]) => [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]].some(([dx, dy]) => pointInPoly(pl, x + dx, y + dy));
        for (const r of lowRooms) {
          const pl = polys.get(r.id)!;
          if (touch(pl) && !(r.area && solidPolys.some(touch))) d = Math.max(d, -peilAt(r, pl, x, y));
        }
        return d;
      };
      // QA 18 Des: kolom & balok tidak menembus tangga — kolom di bawah tangga berhenti di bidang bawah tangga;
      // bagian balok yang dilalui badan tangga (muka injakan lebih tinggi dari dasar balok) dihilangkan.
      const wallH = wTop - z0;
      const flights = stairs3(f)
        .filter((sx) => sx.kind !== 'TRAP')
        .map((sx) => ({ sx, rise: aboveF != null ? (base.get(aboveF) ?? z0 + num(sx.height, 3)) - z0 : num(sx.height, 3) }));
      // QA 18 Des (revisi): balok di atas dinding yang menempel tepi tangga tidak dipotong (hanya bila as balok di dalam badan tangga).
      // Update 22 Des: aturan tepi tangga sama dengan dinding (lihat wallUnderStair).
      const stairHit = (q: Pt, n?: Pt) =>
        flights.some((fl) => stairSurfaceZ(fl.sx, q[0], q[1], fl.rise) > wallH + 0.005) && (n ? wallCeil(q, n) : colCeil(q, 0.05, 0.05)) != null;
      const beamSpans = (A: Pt, B: Pt, w: number): [Pt, Pt][] => {
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (!flights.length || L < 0.02) return [[A, B]];
        const ux = (B[0] - A[0]) / L;
        const uy = (B[1] - A[1]) / L;
        const n = Math.max(1, Math.ceil(L / 0.05));
        const at = (sv: number, off: number): Pt => [A[0] + ux * sv - uy * off, A[1] + uy * sv + ux * off];
        const out: [Pt, Pt][] = [];
        let s0: number | null = null;
        for (let i = 0; i <= n; i++) {
          const sv = (L * i) / n;
          const hit = stairHit(at(sv, 0), [-uy, ux]);
          if (!hit && s0 == null) s0 = sv;
          if ((hit || i === n) && s0 != null) {
            const s1 = hit ? Math.max(s0, sv - L / n) : sv;
            if (s1 - s0 > 0.03) out.push([at(s0, 0), at(s1, 0)]);
            s0 = null;
          }
        }
        return out;
      };
      // Ruangan dengan Balok Lantai OFF: kepala kolom yang tidak lagi disentuh balok apa pun tidak ikut digambar (melayang).
      const beamLines: [Pt, Pt][] | null = anyBeamOff(rooms)
        ? [
            ...frameLines(site, f, pos).flatMap((wl) => slabBeamSpans(site, f, wl, pos).map(([a, b]) => [linePoint(wl.o, wl.c, a, wl.ang), linePoint(wl.o, wl.c, b, wl.ang)] as [Pt, Pt])),
            ...(site.beams_added || []).filter((b) => !b.unit_k && beamTopFloor(b, floors.length < 2) === f).map((b) => [[b.x1, b.y1], [b.x2, b.y2]] as [Pt, Pt]),
          ]
        : null;
      if (skin) for (const wl of frameLines(site, f, pos)) face(f, linePoint(wl.o, wl.c, wl.a, wl.ang), linePoint(wl.o, wl.c, wl.b, wl.ang), f2);
      const carriesBeam = (x: number, y: number) => !beamLines || beamLines.some(([a, b]) => distToSeg([x, y], a, b) < 0.1);
      for (const c of columnsOf(site, f, pos)) {
        const { w, l } = columnDims(st, c);
        const rot = Number(c.rot) || 0;
        let zc = wTop;
        // Update 22 Des: kolom di bawah tangga berhenti di bidang bawah tangga (dulu lolos di sambungan anak tangga).
        const swap = Math.abs(Math.round(rot / 90)) % 2 === 1;
        if (c.free) zc = Math.min(zc, z0 + c.height); // Dinding Tambahan: setinggi dindingnya, tanpa balok di atasnya
        const cz = colCeil([c.x, c.y], (swap ? l : w) / 2 - 0.005, (swap ? w : l) / 2 - 0.005);
        if (cz != null) zc = Math.min(zc, z0 + cz);
        if (showCol && zc > z0 + 0.05) add({ kind: 'COLUMN', floor: f, solid: { type: 'obox', ...colBox(f, c.x, c.y, w, l, rot), z0: z0 - dropAt(c.x, c.y), z1: zc } });
        if (beamOn(beamSub) && !c.free && carriesBeam(c.x, c.y) && !stairHit([c.x, c.y])) add({ kind: 'BEAM', floor: f, sub: beamSub, solid: { type: 'obox', ...colBox(f, c.x, c.y, Math.max(w, bw), Math.max(l, bw), rot), z0: wTop, z1: wTop + bh } });
      }
      // Revisi 3D 17 Des: ujung balok diperpanjang ½ lebar balok sehingga sisi luar balok bertemu membentuk siku 90°.
      const calc = calcView(site);
      for (const wl of beamOn(beamSub) ? frameLines(calc, f, pos) : []) {
        // Revisi 20 Des: sisi ruangan yang opsi Balok Lantai-nya OFF tidak diberi balok.
        for (const [sa, sb] of slabBeamSpans(calc, f, wl, pos)) {
          if (sb - sa < 0.05) continue;
          const A = linePoint(wl.o, wl.c, sa - bwF / 2, wl.ang);
          const B = linePoint(wl.o, wl.c, sb + bwF / 2, wl.ang);
          for (const [p0, p1] of beamSpans(A, B, bw)) add({ kind: 'BEAM', floor: f, sub: beamSub, solid: { type: 'box', p0, p1, t: bwF, z0: wTop, z1: wTop + bh } });
        }
      }
      // Balok di atas dinding Area, dan balok sisi Area yang dipilih di opsi struktur Area (mis. balok tepi balkon).
      const boxBeam = (A: Pt, B: Pt, w: number, z: number, h: number) => {
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
        const [ex, ey] = [((B[0] - A[0]) / L) * (w / 2), ((B[1] - A[1]) / L) * (w / 2)];
        for (const [p0, p1] of beamSpans([A[0] - ex, A[1] - ey], [B[0] + ex, B[1] + ey], w)) add({ kind: 'BEAM', floor: f, sub: beamSub, solid: { type: 'box', p0, p1, t: flush(w), z0: z, z1: z + h } });
      };
      if (beamOn(beamSub)) {
        for (const b of areaWallBeams(site, f, pos)) boxBeam(b.a, b.b, b.w, b.z >= wallH - 0.005 ? wTop : z0 + b.z, b.h);
        const next = floors.filter((x) => x > f).sort((a, b) => a - b)[0];
        const main = frameLines(calc, f, pos);
        for (const g of [...(next != null ? autoBeamSegs(site, next, 'BALOK', pos) : []), ...autoBeamSegs(site, f, 'RING', pos)]) {
          if (!g.key.startsWith('A')) continue;
          const [mx, my] = [(g.x1 + g.x2) / 2, (g.y1 + g.y2) / 2];
          if (main.some((wl) => { const q = lineParam(wl.o, wl.c, mx, my, wl.ang); return Math.abs(q.off) < 0.05 && slabBeamSpans(calc, f, wl, pos).some(([a, b]) => q.t > a && q.t < b); })) continue;
          boxBeam([g.x1, g.y1], [g.x2, g.y2], st.beam_w, wTop + bh - st.beam_h, st.beam_h);
        }
      }
      if (showCol) {
        const have = columnsOf(site, f, pos);
        for (const c of areaColumnPoints(site)) if (c.floor === f && !have.some((q) => Math.hypot(q.x - c.p[0], q.y - c.p[1]) < 0.15)) add({ kind: 'COLUMN', floor: f, op: `acol:${c.area_id}:${c.idx}`, solid: { type: 'obox', ...colBox(f, c.p[0], c.p[1], st.col_size, Number(st.col_l) || st.col_size, 0), z0, z1: z0 + c.h } });
      }
      // QA 18 Des: balok induk / anak manual = Balok Struktur Lantai → selalu di bawah dak lantainya sendiri (di puncak
      // dinding lantai bawahnya), apa pun tumpuannya (kolom lantai ini / kolom lantai bawah / bebas) — sama dengan denah
      // (filter Balok lantai N = balok di bawah dak lantai N). Lantai terbawah tidak punya Balok Struktur Lantai di denah,
      // jadi balok manual lama di sana tidak digambar. Ring balok manual tetap di puncak dinding lantainya.
      for (const mb of site.beams_added || []) {
        if (mb.unit_k) continue;
        const single = floors.length < 2;
        if (!beamAtTop(mb, single) && mb.floor === lowest) continue;
        const at = beamTopFloor(mb, single);
        if (at !== f) continue;
        const mSub: 'BALOK' | 'RING' = mb.kind === 'RING' && !mb.at ? 'RING' : beamSub;
        if (!beamOn(mSub)) continue;
        const L = Math.hypot(mb.x2 - mb.x1, mb.y2 - mb.y1);
        if (!(L > 0.02)) continue;
        const w = flush(num(mb.w, mb.kind === 'RING' ? ringD.w : bw));
        const h = num(mb.h, mb.kind === 'RING' ? ringD.h : bh);
        const ux = (mb.x2 - mb.x1) / L;
        const uy = (mb.y2 - mb.y1) / L;
        for (const [p0, p1] of beamSpans([mb.x1 - (ux * w) / 2, mb.y1 - (uy * w) / 2], [mb.x2 + (ux * w) / 2, mb.y2 + (uy * w) / 2], w))
          add({
            kind: 'BEAM',
            floor: f,
            sub: mSub,
            color: mb.kind === 'RING' ? '#dc2626' : mb.kind === 'ANAK' ? '#0d9488' : undefined,
            solid: { type: 'box', p0, p1, t: w, z0: wTop + bh - h, z1: wTop + bh },
          });
      }
      // Update 22 Des malam: balok anak/gantung manual di dinding, elevasi dari lantai ini.
      if (showBalok || sh3.gantung) {
        const own = formedWallBeams(site, f, pos).filter((b) => !b.unit_k);
        const hosts = own.length ? beamHosts(site, f, pos) : [];
        for (const b of own) {
          const wd = wallBeamDims(site, b);
          for (const [p0, p1] of wallBeamSpans(b, hosts)) add({ kind: 'BEAM', floor: f, sub: 'BALOK', hang: true, solid: { type: 'box', p0, p1, t: skin ? flush(wd.w) : (b.kind === 'GANTUNG' && !(Number(b.w) > 0) ? Math.max(wd.w, t) : wd.w) + 0.012, z0: z0 + wd.elev, z1: z0 + wd.elev + wd.h } });
        }
      }
      // QA 18 Des: balok tepi void — dak lantai atas yang terpotong void ditutup penuh di sekeliling lubang.
      if (showBalok)
        for (const vb of voidBeams.filter((x) => x.floor === f))
          for (const [p0, p1] of beamSpans(vb.p0, vb.p1, vb.w))
            add({ kind: 'BEAM', floor: f, sub: 'BALOK', solid: { type: 'box', p0, p1, t: flush(vb.w), z0: wTop + bh - vb.h, z1: wTop + bh } });
    }

    // 3b) Tepi void tanpa balok induk/anak (atau baloknya sedang tidak ditampilkan): gypsum tegak dari plafon sampai bawah dak.
    if (ceilRims.length) {
      const boxes = items.flatMap((it) => (it.kind === 'BEAM' && it.floor === f && !it.hang && it.solid.type === 'box' ? [it.solid] : []));
      for (const g of ceilRims) {
        const L = Math.hypot(g.B[0] - g.A[0], g.B[1] - g.A[1]);
        if (L < 0.01) continue;
        const n: Pt = [-(g.B[1] - g.A[1]) / L, (g.B[0] - g.A[0]) / L];
        const near = boxes.filter((b) => b.z0 < g.z1 - 0.01 && b.z1 > g.z0 + 0.01);
        const N = Math.max(1, Math.ceil(L / 0.05));
        const at = (k: number): Pt => [g.A[0] + ((g.B[0] - g.A[0]) * k) / N, g.A[1] + ((g.B[1] - g.A[1]) * k) / N];
        const open = (k: number) => {
          const m = at(k + 0.5);
          if (!g.wall && !slabsUp.some((p) => [0.08, -0.08].some((d) => pointInPoly(p, m[0] + n[0] * d, m[1] + n[1] * d)))) return false;
          return !near.some((b) => beside(m, b.p0, b.p1, b.t / 2 + (g.wall ? 0.06 : 0.03)) && b.z0 <= g.z0 + 0.02);
        };
        let k0 = -1;
        for (let k = 0; k <= N; k++) {
          const on = k < N && open(k);
          if (on && k0 < 0) k0 = k;
          if (!on && k0 >= 0) {
            const [P, Q] = [at(k0), at(k)];
            add({ kind: 'CEIL', floor: f, roomId: g.room.id, ...(g.room.ceil_color ? { color: g.room.ceil_color } : {}), solid: { type: 'face', pts: [[P[0], P[1], g.z0], [Q[0], Q[1], g.z0], [Q[0], Q[1], g.z1], [P[0], P[1], g.z1]] } });
            k0 = -1;
          }
        }
      }
    }

    // 4) Tangga: blok per anak tangga, optrede disesuaikan supaya tepat menyambung ke lantai di atasnya + pegangan.
    const above = floors.find((x) => x > f);
    for (const stx of sh3.noStair ? [] : stairs3(f)) {
      const g = stairGeometry(stx);
      const addS = (it: Item3) => add({ ...it, stair: stx.id });
      const sink = trapSinks.find((x) => x.st.id === stx.id);
      if (sink) {
        // QA 18 Des: trap terbenam — anak tangga turun ke dalam lantai ruangan: anak tangga ke-k (dari bawah) di
        // muka lantai − H + (k−1)·R; tepi lubang ditutup bidang tegak sampai muka lantai / anak tangga tetangga.
        const zTop = sink.zTop;
        const H = sink.R * sink.ps.length;
        const tops = sink.tops;
        const zb = zTop - H - 0.1;
        sink.ps.forEach((poly, k) => {
          addS({ kind: 'STAIR', floor: f, solid: { type: 'prism', poly, z0: zb, z1: tops[k] } });
          poly.forEach((A, i) => {
            const B = poly[(i + 1) % poly.length];
            const near = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01;
            const nb = sink.ps.findIndex((o, j) => j !== k && o.some((q, m) => near(q, B) && near(o[(m + 1) % o.length], A)));
            const up = nb >= 0 ? tops[nb] : zTop;
            if (up - tops[k] < 0.005) return;
            // Revisi 20 Des: tepi trap yang berimpit dengan sisi Terbuka ruangan = jalan keluar trap → tidak ditutup.
            if (nb < 0 && exitEdge(sink.host!, A, B)) return;
            addS({ kind: 'STAIR', floor: f, solid: { type: 'face', pts: [[A[0], A[1], tops[k]], [B[0], B[1], tops[k]], [B[0], B[1], up], [A[0], A[1], up]] } });
          });
        });
        continue;
      }
      if (stx.kind === 'TRAP') {
        // Revisi 3D 17 Des: trap tangga berdiri di lantai ruangan tempat anak tangga pertama (ikut peil ruangan itu).
        const p0 = g.pieces[0]?.poly;
        const c0: Pt = p0 ? [p0.reduce((a, q) => a + q[0], 0) / p0.length, p0.reduce((a, q) => a + q[1], 0) / p0.length] : [stx.x, stx.y];
        // 29 Des: di Area ikut lantai Area; trap bebas (tidak menempel) berdiri di elevasinya sendiri dari ±0,00.
        const under = stx.trap_free ? [] : rooms.filter((r) => polys.get(r.id) && pointInPoly(polys.get(r.id)!, c0[0], c0[1]));
        const pe = (under.some((r) => !r.area) ? under.filter((r) => !r.area).map((r) => Number(r.peil) || 0) : under.map((r) => peilAt(r, polys.get(r.id)!, c0[0], c0[1])));
        const zt = z0 + (pe.length ? Math.min(...pe) : 0) + num(stx.trap_elev, 0);
        for (const pt of stairParts(stx, g.riser * g.treads, zt)) addS({ kind: 'STAIR', floor: f, solid: pt.shape });
        continue;
      }
      const rise = above != null ? (base.get(above) ?? z0 + num(stx.height, 3)) - z0 : num(stx.height, 3);
      // Revisi 17 Des: profil bawah (soffit) — pelat miring, zig-zag, balok tengah/samping, kantilever.
      for (const pt of stairParts(stx, rise, z0)) addS({ kind: 'STAIR', floor: f, solid: pt.shape });
      // Revisi 3D 17 Des: railing hanya yang dibuat user (tiang di titik pilihan, pegangan menyambung antar tiang).
      for (const rg of railingGeom(stx, rise)) {
        rg.posts.forEach((q, i) => {
          addS({ kind: 'RAIL', floor: f, solid: { type: 'obox', x: q.p[0], y: q.p[1], w: 0.05, l: 0.05, rot: 0, z0: z0 + q.z, z1: z0 + q.z + rg.h } });
          const n = rg.posts[i + 1];
          if (n) {
            addS({ kind: 'RAIL', floor: f, solid: { type: 'tube', a: [q.p[0], q.p[1], z0 + q.z + rg.h], b: [n.p[0], n.p[1], z0 + n.z + rg.h], r: 0.025 } });
            addS({ kind: 'RAIL', floor: f, solid: { type: 'tube', a: [q.p[0], q.p[1], z0 + q.z + rg.h / 2], b: [n.p[0], n.p[1], z0 + n.z + rg.h / 2], r: 0.012 } });
          }
        });
      }
    }

    // Batch 21: panel kisi kayu & rak dinding.
    for (const p of decorsOf(siteF)) if (p.floor === f && rooms.some((r) => r.id === p.room.id)) decorItems(p).forEach(add);
    // Kamar mandi: shower screen kaca.
    for (const it of bathItems(siteF, f)) if (rooms.some((r) => r.id === it.roomId)) add(it);

    // 5) Furnitur & sanitasi (finishing).
    for (const fu of site.furniture || []) {
      if ((fu.floor ?? 1) !== f) continue;
      if (SAN_FURN.includes(fu.kind)) {
        const zf = floorAt(f, fu.x, fu.y);
        const { w, l } = furnSize(fu);
        fixtureParts(fu, zf, fixtureZ(fu, site)).forEach((p, part) => add({ kind: 'FURN', floor: f, color: p.color, ...(p.mat ? { mat: p.mat } : {}), ...(p.turn ? { anim: p.turn } : {}), pk: `fix:F|${fu.id}`, ...(TAPS.includes(fu.kind) ? { tap: `F|${fu.id}` } : {}), solid: p.solid, furn: { id: fu.id, kind: fu.kind, x: fu.x, y: fu.y, rot: Number(fu.rot) || 0, w, l, z0: zf, part } }));
      } else furnParts(fu, z0 + mezzLift(site, f, fu.x, fu.y), f, WALL_FIXTURES.includes(fu.kind) || fu.kind === 'SINK_DAPUR' || fu.kind === 'TOWER_AIR' ? (it) => add({ ...it, pk: `fix:F|${fu.id}` }) : add);
    }
    // Mezzanine & split level.
    for (const m of mezzOf(site, f)) for (const p of mezzParts(site, m, floorAt(f, m.x, m.y))) add({ kind: p.rail ? 'RAIL' : 'STAIR', floor: f, mezz: m.id, ...(p.color ? { color: p.color } : {}), solid: p.solid });
    // Taman & kolam.
    for (const e of landOf(site, f)) for (const p of landParts(site, e)) add({ kind: 'LAND', floor: f, land: e.id, ...p });
    for (const l of landLamps(site, f)) lampPts3.push({ key: l.key, floor: f, at: l.at, color: '#bff1ff', watt: 14 });
    // 6) Pemipaan: pipa di atas lantai → lantai ini; di bawah ±0,00 lantai terbawah → Ground.
    const pl = site.plumbing;
    for (const pp of pl?.pipes || []) {
      if ((pp.floor ?? 1) !== f || !pp.pts?.length) continue;
      const r = pipeR(pp);
      const col = PIPE_COLOR[pp.kind] || '#0284c7';
      const P3at = (i: number): P3 => [pp.pts[i][0], pp.pts[i][1], z0 + zAt(pp, i) / 100];
      if (pp.vert) {
        const a = P3at(0);
        const dz = num(pp.vert.h, 1) * (pp.vert.dir === 'TURUN' ? -1 : 1);
        const b: P3 = [a[0], a[1], a[2] + dz];
        add({ kind: 'PIPE', floor: f === lowest && Math.max(a[2], b[2]) <= 0.01 ? GROUND : f, color: col, pipe: pp.kind, solid: { type: 'tube', a, b, r } });
        continue;
      }
      for (let i = 0; i + 1 < pp.pts.length; i++) {
        const a = P3at(i);
        const b = P3at(i + 1);
        const under = f === lowest && (a[2] + b[2]) / 2 < -0.01;
        add({ kind: 'PIPE', floor: under ? GROUND : f, color: col, pipe: pp.kind, solid: { type: 'tube', a, b, r } });
      }
    }
    for (const q of pl?.points || []) {
      if ((q.floor ?? 1) !== f) continue;
      const buried = BURIED_KINDS.includes(q.kind);
      // Septictank, resapan, bak kontrol: tutupnya rata muka tanah (atau lantai bila di dalam ruangan).
      const inRoom = roomAt(f, q.x, q.y);
      // Titik di carport / teras duduk di lantainya (tutupnya rata lantai), bukan di tanah di bawahnya. Ground tank: rata dengan lantai di atasnya, termasuk lantai carport / teras.
      const cover = q.kind === 'GROUND_TANK' || (!inRoom && f === lowest) ? coverZ(site, (r) => (pos.get(r.id) ? roomPolyOf(r, pos.get(r.id)!) : null), base, f, q.x, q.y) : null;
      const zq = cover != null ? cover : buried && !inRoom ? Math.min(z0, groundAt(site, q.x, q.y, buildingCenter(site, pos))) : floorAt(f, q.x, q.y);
      const outZ = cover == null && !buried && !inRoom && f === lowest ? Math.min(z0, groundAt(site, q.x, q.y, buildingCenter(site, pos))) : zq;
      for (const p of pointParts(q, outZ, OUTLET_KINDS.includes(q.kind) ? pipeNetOf(site).outs.get(q.id) : null, q.kind === 'SEPTIC' && ventsOf(site, q.id).length > 0, q.kind === 'ROOF_DRAIN' && pipeNetOf(site).paths.some((p) => p.id.startsWith(`${q.id}>`)))) add({ kind: 'SAN', floor: p.deep && f === lowest ? GROUND : f, color: p.color, ...(p.mat ? { mat: p.mat } : {}), solid: p.solid, ...(q.kind === 'GROUND_TANK' ? { tank: q.id } : { pk: `fix:P|${q.id}` }) });
    }
  }

  // QA 18 Des: kolom lantai di bawah Rooftop diteruskan setinggi parapet rooftop; parapet bata ≥ 50 cm diberi kolom
  // praktis (ujung, sudut, tiap bentang maks) + ring balok di puncaknya.
  {
    const rf = site.rooftop?.floor;
    const zr = rf != null ? base.get(rf) : undefined;
    const kudaCols = opts.struct !== false || !!sh3.kolom;
    if (rf != null && zr != null && floors.includes(rf - 1) && kudaCols) {
      const sp = parapetSpans(site, rf, pos);
      for (const c of columnsOf(site, rf - 1, pos)) {
        const ex = parapetColExtra(site, rf - 1, c.x, c.y, sp);
        if (!(ex > 0.01)) continue;
        const { w, l } = columnDims(st, c);
        add({ kind: 'COLUMN', floor: rf, solid: { type: 'obox', ...colBox(rf, c.x, c.y, w, l, Number(c.rot) || 0), z0: zr, z1: zr + ex } });
      }
    }
    const ringOn = opts.struct !== false || !!sh3.ring;
    for (const fr of parapetFrames(site, pos, parapetSkip(site, pos))) {
      const room = (pp: Pt) => visibleRooms.find((r) => { const rc = pos.get(r.id); if (floorKey(r) !== fr.floor || !rc) return false; const pl = roomPolyOf(r, rc as Rect); return pointInPoly(pl, pp[0], pp[1]) || distToPoly(pp, pl) < 0.05; });
      const zAt = (pp: Pt) => {
        const r = room(pp);
        return r ? roomZ(r) : (base.get(fr.floor) ?? 0);
      };
      if (kudaCols)
        for (const k of fr.kp) {
          const z = zAt(k.p);
          add({ kind: 'COLUMN', floor: fr.floor, solid: { type: 'obox', ...colBox(fr.floor, k.p[0], k.p[1], fr.kpW, fr.kpW, 0), z0: z, z1: z + k.h - (ringOn ? k.rh : 0) } });
        }
      if (ringOn)
        for (const g of fr.ring) {
          const L = Math.hypot(g.B[0] - g.A[0], g.B[1] - g.A[1]) || 1;
          const ux = (g.B[0] - g.A[0]) / L;
          const uy = (g.B[1] - g.A[1]) / L;
          const e = flush(fr.ringW) / 2;
          const z = zAt([(g.A[0] + g.B[0]) / 2, (g.A[1] + g.B[1]) / 2]);
          add({ kind: 'BEAM', floor: fr.floor, sub: 'RING', solid: { type: 'box', p0: [g.A[0] - ux * e, g.A[1] - uy * e], p1: [g.B[0] + ux * e, g.B[1] + uy * e], t: flush(fr.ringW), z0: z + g.h - g.rh, z1: z + g.h } });
        }
    }
  }

  // 7) Ground: cakar ayam, kolom tanam & sloof lantai terbawah (selalu dibuat; tampil di tab Ground).
  if (floors.length) {
    const z0 = base.get(lowest) ?? 0;
    const depth = num(st.foot_depth, 1);
    const ft = num(st.foot_t, 0.2);
    const sh = num(st.sloof_h, 0.2);
    const sw = num(st.sloof_w, 0.15);
    // Revisi 17 Des: galian diukur dari muka tanah (bukan dari lantai); kolom tanam naik sampai lantai yang dielevasi.
    const gc = buildingCenter(site, pos);
    // QA 18 Des: di tab lantai / Seluruh Rumah bangunan tidak lagi melayang — bagian pondasi (kolom tanam, sloof,
    // batu kali) yang berada di atas muka tanah ikut tampil, dipotong tepat di muka tanah.
    const addG = (it: Item3, gz: number) => {
      add(it);
      if (skin && baseOn(site, 'SLOOF') && (baseOn(site, 'PLESTER') || baseOn(site, 'CAT')) && it.kind === 'SLOOF' && it.solid.type === 'box') it = { ...it, solid: { ...it.solid, t: flush(it.solid.t) } };
      const so = it.solid as { type: string; z0?: number; z1?: number; bot?: SP3[]; top?: SP3[] };
      if ((so.type === 'box' || so.type === 'obox') && so.z1! > gz + 0.01) add({ ...it, floor: lowest, solid: { ...(it.solid as object), z0: Math.max(so.z0!, gz) } as Item3['solid'] });
      if (so.type === 'hexa' && so.bot && so.top) {
        const zb = so.bot[0][2];
        const zt = so.top[0][2];
        if (zt > gz + 0.01 && zt - zb > 1e-6) {
          const k = Math.max(0, (gz - zb) / (zt - zb));
          const bot = so.bot.map((q, i) => [q[0] + (so.top![i][0] - q[0]) * k, q[1] + (so.top![i][1] - q[1]) * k, Math.max(zb, gz)] as SP3);
          add({ ...it, floor: lowest, solid: { type: 'hexa', bot, top: so.top } as Item3['solid'] });
        }
      }
    };
    // Penurunan (m, ≥ 0) di titik q: ruangan lantai terbawah di kedua sisi (arah n). Ruangan normal / tanpa ruangan
    // di satu sisi → tidak turun bila sisi lain ruangan normal; hanya turun bila semua ruangan yang disentuh lebih rendah.
    const lowAll = visibleRooms.filter((r) => floorKey(r) === lowest && !isRooftopRoom(site, r)).map((r) => ({ r, pl: roomPolyOf(r, pos.get(r.id) as Rect) }));
    const lowPolys = lowAll.filter((o) => !o.r.area);
    // 29 Des: sloof & kolom di tepi Area (carport) yang tidak menyentuh ruangan ikut peil & kelandaian Area itu.
    const lowAreas = lowAll.filter((o) => o.r.area && hasPeil(o.r));
    const sunk = ops.filter((o) => (o.sink ?? 0) > 0.005 && lowAll.some((x) => x.r.id === o.room_id)).map((o) => ({ o, a: linePoint(o.o, o.c, o.a, o.ang), b: linePoint(o.o, o.c, o.b, o.ang) }));
    /** Ambang pintu garasi / pagar yang turun: sloof di bawahnya ikut turun supaya tidak menonjol di lubang pintu. */
    const sunkAt = (q: Pt): number =>
      sunk.reduce((m, { o, a, b }) => {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const t = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / L;
        const off = Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / L;
        return t > -0.001 && t < L + 0.001 && off < 0.1 ? Math.max(m, o.sink!) : m;
      }, 0);
    // Revisi 20 Des: elevasi sloof ruangan miring bisa diisi manual di sisi bibir (sloof_lip), sisanya linear.
    const sloofPeilRoom = (r: RabRoom): RabRoom =>
      r.peil_slope && r.sloof_lip != null && Number.isFinite(Number(r.sloof_lip)) ? { ...r, peil_slope: { ...r.peil_slope, lip: Number(r.sloof_lip) } } : r;
    // Revisi 20 Des: sisi ruangan rendah yang ditandai sloof_drop → sloof perbatasan ikut turun (ambil penurunan terbesar).
    const onDropSide = (o: { r: RabRoom; pl: Pt[] }, q: Pt): boolean =>
      !!o.r.sloof_drop?.length &&
      o.r.sloof_drop.some((i) => {
        const a = o.pl[i];
        const b = o.pl[(i + 1) % o.pl.length];
        if (!a || !b) return false;
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const t = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (L * L);
        if (t < -0.02 || t > 1.02) return false;
        return Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / L < 0.12;
      });
    const lowDrop = (q: Pt, n: Pt): number => {
      let d: number | null = null;
      let forced: number | null = null;
      let da: number | null = null;
      for (const sg of [0.2, -0.2]) {
        const x = q[0] + n[0] * sg;
        const y = q[1] + n[1] * sg;
        const hit = lowPolys.find((o) => pointInPoly(o.pl, x, y));
        if (!hit) {
          const ar = lowAreas.find((o) => pointInPoly(o.pl, x, y));
          if (ar) da = Math.max(da ?? 0, -peilAt(sloofPeilRoom(ar.r), ar.pl, q[0], q[1]));
          continue;
        }
        const v = Math.max(0, -peilAt(sloofPeilRoom(hit.r), hit.pl, q[0], q[1]));
        d = d == null ? v : Math.min(d, v);
        if (v > 0.005 && onDropSide(hit, q)) forced = Math.max(forced ?? 0, v);
      }
      return Math.max(forced ?? d ?? da ?? 0, sunkAt(q));
    };
    for (const c of columnsOf(site, lowest, pos)) {
      const { w, l } = columnDims(st, c);
      const rot = Number(c.rot) || 0;
      if (c.kind === 'K1') {
        const fc = footCenter(site, st, c, pos);
        const zf = groundAt(site, fc.x, fc.y, gc) - depth;
        add({ kind: 'FOOT', floor: GROUND, gsub: 'CAKAR', solid: { type: 'obox', x: fc.x, y: fc.y, w: st.foot_size, l: st.foot_size, rot, z0: zf, z1: zf + ft } });
        const cd = Math.min(lowDrop([c.x, c.y], [1, 0]), lowDrop([c.x, c.y], [0, 1]));
        if (z0 - cd - sh > zf + ft + 0.01) addG({ kind: 'COLUMN', floor: GROUND, gsub: 'TANAM', solid: { type: 'obox', x: c.x, y: c.y, w, l, rot, z0: zf + ft, z1: z0 - cd - sh } }, groundAt(site, c.x, c.y, gc));
      }
    }
    // Pecah sloof di titik pergantian ruangan rendah ↔ normal supaya tiap potongan punya elevasinya sendiri.
    const sloofPieces: { x1: number; y1: number; x2: number; y2: number; w?: number; h?: number }[] = [];
    for (const s0 of sloofSegments(site, pos)) {
      const L0 = Math.hypot(s0.x2 - s0.x1, s0.y2 - s0.y1);
      if ((!lowAreas.length && !sunk.length && !lowPolys.some((o) => (Number(o.r.peil) || 0) < -1e-6 || !!o.r.peil_slope)) || L0 < 0.1) {
        sloofPieces.push(s0);
        continue;
      }
      const n0: Pt = [-(s0.y2 - s0.y1) / L0, (s0.x2 - s0.x1) / L0];
      const N = Math.max(2, Math.ceil(L0 / 0.05));
      const at = (k: number): Pt => [s0.x1 + ((s0.x2 - s0.x1) * k) / N, s0.y1 + ((s0.y2 - s0.y1) * k) / N];
      let k0 = 0;
      let v0 = lowDrop(at(0.5), n0);
      let st0 = v0 > 0.005;
      for (let k = 1; k <= N; k++) {
        const v = k === N ? 0 : lowDrop(at(k + 0.5 > N ? N : k + 0.5), n0);
        const stk = k === N ? !st0 : v > 0.005;
        // Loncat (mis. di tepi pintu garasi yang turun) juga dipecah; landai biasa tidak.
        const jump = sunk.length > 0 && Math.abs(v - v0) > 0.03;
        v0 = v;
        if (stk !== st0 || k === N || jump) {
          const a = at(k0);
          const b = at(k);
          if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.02) sloofPieces.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], w: s0.w, h: s0.h });
          k0 = k;
          st0 = stk;
        }
      }
    }
    // 29 Des (Fariz): lantai terbawah selebar sisi luar sloof. Di sisi tanpa dinding (teras, carport, ambang pintu) lantai
    // jadi menutup muka atas sloof, jadi sloofnya tidak lagi terlihat sebagai lis di tepi lantai.
    {
      const lines = wallLines(site, lowest, pos);
      const sill0 = ops.filter((o) => lowAll.some((x) => x.r.id === o.room_id) && o.type.kind !== 'JENDELA' && !((o.sill ?? 0) > 0.01));
      const skinned = skin && baseOn(site, 'SLOOF') && (baseOn(site, 'PLESTER') || baseOn(site, 'CAT'));
      const walled = (q: Pt) => {
        const on = (w: { o: 'H' | 'V' | 'D'; c: number; a: number; b: number; ang?: number }) => {
          const p = lineParam(w.o, w.c, q[0], q[1], w.ang ?? (w.o === 'V' ? 90 : 0));
          return Math.abs(p.off) < t2 && p.t > w.a && p.t < w.b;
        };
        return lines.some(on) && !sill0.some(on);
      };
      /** Muka struktur lantai (tanpa keramik) di titik q. */
      const surf = (o: { r: RabRoom; pl: Pt[] }, q: Pt) => roomZ(o.r) + floorDz(site, o.r, o.pl, q[0], q[1], false);
      const extra: Item3[] = [];
      for (const { r, room, fin, from, to } of lowFloors) {
        const me = { r, pl: room };
        const spans = room.map((A, i): [number, number, number][] => {
          const B = room[(i + 1) % room.length];
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (L < 0.05) return [];
          const u: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
          let n: Pt = [-u[1], u[0]];
          if (pointInPoly(room, A[0] + u[0] * (L / 2) + n[0] * 0.02, A[1] + u[1] * (L / 2) + n[1] * 0.02)) n = [-n[0], -n[1]];
          const near = sloofPieces.flatMap((g) => {
            const gl = Math.hypot(g.x2 - g.x1, g.y2 - g.y1) || 1;
            const v: Pt = [(g.x2 - g.x1) / gl, (g.y2 - g.y1) / gl];
            if (Math.abs(v[0] * u[1] - v[1] * u[0]) > 0.02) return [];
            const w = g.w ?? sw;
            const off = ((g.x1 + g.x2) / 2 - A[0]) * n[0] + ((g.y1 + g.y2) / 2 - A[1]) * n[1];
            const [p, q] = [(g.x1 - A[0]) * u[0] + (g.y1 - A[1]) * u[1], (g.x2 - A[0]) * u[0] + (g.y2 - A[1]) * u[1]];
            const hw = (skinned ? flush(w) : w) / 2;
            return Math.abs(off) < 0.06 && off + hw > 0.005 ? [{ a: Math.min(p, q) - 0.01, b: Math.max(p, q) + 0.01, d: off + hw }] : [];
          });
          if (!near.length) return [];
          const N = Math.max(2, Math.ceil(L / 0.05));
          const reach = (s: number): number => {
            const q: Pt = [A[0] + u[0] * s, A[1] + u[1] * s];
            const g = near.filter((x) => s > x.a && s < x.b).reduce((m, x) => Math.max(m, x.d), 0);
            if (!g || walled(q)) return 0;
            const z = surf(me, q);
            // Sloofnya harus setinggi lantai ini (sloof yang turun mengikuti ruangan sebelah tidak ditutup).
            if (Math.abs(z0 - lowDrop(q, n) - z) > 0.03) return 0;
            const o: Pt = [q[0] + n[0] * 0.2, q[1] + n[1] * 0.2];
            return lowAll.some((x) => x.r.id !== r.id && pointInPoly(x.pl, o[0], o[1]) && surf(x, q) > z - 0.05) ? 0 : g;
          };
          // Batas tepat (tepi kusen, ujung sloof) di antara dua titik uji.
          const edge = (s0: number, s1: number, d: number) => {
            for (let k = 0; k < 7; k++) {
              const m = (s0 + s1) / 2;
              if (Math.abs(reach(m) - d) < 0.004) s0 = m;
              else s1 = m;
            }
            return s0;
          };
          const mid = (k: number) => ((k + 0.5) * L) / N;
          const out: [number, number, number][] = [];
          for (let k = 0, k0 = 0; k < N; k = k0) {
            const d = reach(mid(k));
            for (k0 = k + 1; k0 < N && Math.abs(reach(mid(k0)) - d) < 0.004; ) k0++;
            if (!d) continue;
            const s0 = k === 0 ? 0 : edge(mid(k), mid(k - 1), d);
            const s1 = k0 === N ? L : edge(mid(k0 - 1), mid(k0), d);
            if (s1 - s0 > 0.1) out.push([s0, s1, d]);
          }
          return out;
        });
        if (!spans.some((x) => x.length)) continue;
        const wide = growPoly(room, spans);
        const anc = r.peil_slope ? slopeAnchor(r, room) : null;
        for (let k = from; k < to; k++) {
          const it = items[k];
          const so = it.solid;
          if (it.kind !== 'FLOOR' || so.type !== 'prism') continue;
          // Lantai miring yang dipecah di anchor: bagian yang sama dari poligon yang sudah dilebarkan.
          let poly = wide;
          if (anc && anc.S < anc.D - 0.01) {
            const d0 = (q: Pt) => (q[0] - anc.A[0]) * anc.n[0] + (q[1] - anc.A[1]) * anc.n[1];
            const c = so.poly.reduce((m, q) => m + d0(q as Pt), 0) / so.poly.length;
            poly = clipHalf(wide, (q) => (c < anc.S ? anc.S - d0(q) : d0(q) - anc.S));
          }
          if (poly.length < 3) continue;
          // Keramiknya saja yang melebar di atas sloof; pelat di bawahnya tetap di dalam sloof.
          const zs = so.z1 - fin;
          extra.push({ ...it, tile: undefined, solid: { ...so, z1: zs - 0.002 } });
          items[k] = { ...it, solid: { ...so, poly, z0: zs, z1: zs + Math.max(fin, 0.003) } };
        }
      }
      for (const it of extra) add(it);
    }
    const swAll = sw;
    const shAll = sh;
    for (const sg of sloofPieces) {
      // Update 22 Des: sloof bisa punya ukuran L × T sendiri.
      const sw = sg.w ?? swAll;
      const sh = sg.h ?? shAll;
      const L = Math.hypot(sg.x2 - sg.x1, sg.y2 - sg.y1) || 1;
      const ux = (sg.x2 - sg.x1) / L;
      const uy = (sg.y2 - sg.y1) / L;
      const e = sw / 2;
      // QA 18 Des (revisi): sloof & pondasi ruangan yang lebih rendah (peil minus / miring) ikut elevasi ruangan itu.
      // Sloof di batas dengan ruangan normal tetap di elevasi normal (menahan ruangan yang lebih tinggi).
      const ins = Math.min(0.03, L / 4);
      const da = lowDrop([sg.x1 + ux * ins, sg.y1 + uy * ins], [-uy, ux]);
      const db = lowDrop([sg.x2 - ux * ins, sg.y2 - uy * ins], [-uy, ux]);
      const sA: Pt = [sg.x1 - ux * e, sg.y1 - uy * e];
      const sB: Pt = [sg.x2 + ux * e, sg.y2 + uy * e];
      if (da > 0.005 || db > 0.005) {
        const nx0 = -uy * (sw / 2);
        const ny0 = ux * (sw / 2);
        const q4 = (za: number, zb2: number): SP3[] => [
          [sA[0] + nx0, sA[1] + ny0, za],
          [sB[0] + nx0, sB[1] + ny0, zb2],
          [sB[0] - nx0, sB[1] - ny0, zb2],
          [sA[0] - nx0, sA[1] - ny0, za],
        ];
        addG({ kind: 'SLOOF', floor: GROUND, gsub: 'SLOOF', solid: { type: 'hexa', bot: q4(z0 - da - sh, z0 - db - sh), top: q4(z0 - da, z0 - db) } }, Math.max(groundAt(site, sg.x1, sg.y1, gc), groundAt(site, sg.x2, sg.y2, gc)));
      } else
        addG({ kind: 'SLOOF', floor: GROUND, gsub: 'SLOOF', solid: { type: 'box', p0: sA, p1: sB, t: sw, z0: z0 - sh, z1: z0 } }, Math.max(groundAt(site, sg.x1, sg.y1, gc), groundAt(site, sg.x2, sg.y2, gc)));
      // Revisi 3D 17 Des: pondasi batu kali menerus di bawah sloof — trapesium atas 30 / bawah 60 cm (sama dengan RAB),
      // dasar = dasar galian 80 cm − urugan pasir 5 cm dari muka tanah, atas = bawah sloof.
      const gz = Math.min(groundAt(site, sg.x1, sg.y1, gc), groundAt(site, sg.x2, sg.y2, gc));
      const zb = gz - 0.75;
      const zt = z0 - sh - Math.max(da, db);
      if (zt - zb > 0.05) {
        const nx = -uy;
        const ny = ux;
        const A: Pt = [sg.x1 - ux * 0.15, sg.y1 - uy * 0.15];
        const B: Pt = [sg.x2 + ux * 0.15, sg.y2 + uy * 0.15];
        const quad = (w: number, z: number, z2 = z): SP3[] => [
          [A[0] + nx * w, A[1] + ny * w, z],
          [B[0] + nx * w, B[1] + ny * w, z2],
          [B[0] - nx * w, B[1] - ny * w, z2],
          [A[0] - nx * w, A[1] - ny * w, z],
        ];
        addG({ kind: 'FOOT', floor: GROUND, gsub: 'SLOOF', color: '#d6d3d1', solid: { type: 'hexa', bot: quad(0.3, zb), top: quad(0.15, z0 - sh - da, z0 - sh - db) } }, Math.max(groundAt(site, sg.x1, sg.y1, gc), groundAt(site, sg.x2, sg.y2, gc)));
      }
    }
    // Dinding & struktur milik tanah: berdiri di muka tanah, ikut kelandaiannya.
    {
      const LF = landFrame(site);
      const seen = (p: { view_hidden?: boolean }) => !p.view_hidden;
      const gzAt = (p: Pt) => groundAt(site, p[0], p[1], gc);
      const lift = (q: Pt[], z: number): SP3[] => q.map((p) => [p[0], p[1], gzAt(p) + z] as SP3);
      const block = (q: Pt[], a: number, b: number): Solid3 => ({ type: 'hexa', bot: lift(q, a), top: lift(q, b) });
      landWalls(site, tw).filter((w) => seen(w.plot)).forEach((w, k) => {
        const wk = `${lowest}|tanah|${w.plot.id}|${w.side}|${k}`;
        for (const low of [false, true]) add({ kind: 'WALL', plotPart: true, floor: lowest, wallKey: wk, low, solid: block(w.quad, 0, low ? Math.min(w.brick, LOW_WALL_H) : w.brick) });
        face(lowest, w.a, w.b, f2);
        walls.push({ key: wk, floor: lowest, a: w.a, b: w.b, out: w.out });
      });
      // Kolom berdiri sendiri (tanpa dinding) selalu tampak; di dalam dinding mengikuti filter Kolom.
      for (const c of LF.cols.filter((x) => seen(x.plot) && (showCol || x.bare))) {
          const z = gzAt(c.p);
          add({ kind: 'COLUMN', plotPart: true, floor: lowest, solid: { type: 'obox', ...colBox(lowest, c.p[0], c.p[1], c.w, c.l, c.rot), z0: z, z1: z + c.h } });
        }
      const multi = floors.length > 1 && site.rooftop?.floor !== [...floors].sort((a, b) => a - b)[1];
      const [bSub, bOn] = multi ? (['BALOK', showBalok] as const) : (['RING', showRing] as const);
      for (const b of LF.beams.filter((x) => seen(x.plot))) {
        if (b.kind === 'SLOOF') add({ kind: 'SLOOF', floor: GROUND, gsub: 'SLOOF', solid: block(bandQuad(b), -b.h, 0) });
        // Balok anak di dalam dinding: tanpa plester sedikit lebih tebal dari dindingnya supaya terlihat.
        else if (bOn || b.kind === 'INDUK') add({ kind: 'BEAM', plotPart: true, floor: lowest, sub: bSub, ...(b.kind === 'ANAK' ? { color: '#0d9488' } : {}), solid: block(bandQuad({ ...b, w: b.kind === 'ANAK' ? (skin ? tw - 0.004 : Math.max(b.w, t) + 0.012) : flush(b.w) }), b.top - b.h, b.top) });
      }
      for (const s of LF.stone.filter((x) => seen(x.plot))) add({ kind: 'FOOT', floor: GROUND, gsub: 'SLOOF', color: '#d6d3d1', solid: { type: 'hexa', bot: lift(bandQuad({ ...s, w: 0.6 }), -0.75), top: lift(bandQuad({ ...s, w: 0.3 }), -sh) } });
    }
    // Sloof tangga: satu balok di bawah optrede terbawah.
    for (const t of stairs3(lowest)) {
      const q = t.kind === 'TRAP' ? null : stairSloofRect(t, st.sloof_w);
      if (!q) continue;
      const mid = (i: number, j: number): Pt => [(q.poly[i][0] + q.poly[j][0]) / 2, (q.poly[i][1] + q.poly[j][1]) / 2];
      const [p0, p1] = [mid(0, 3), mid(1, 2)];
      addG({ kind: 'SLOOF', floor: GROUND, gsub: 'SLOOF', solid: { type: 'box', p0, p1, t: q.l, z0: z0 - num(t.sloof_h, st.sloof_h), z1: z0 } }, groundAt(site, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, gc));
    }
  }

  // QA 18 Des: manhole 3D — parapet keliling, tutup/pintu sesuai jenis (swing tunggal/double, geser, angkat lepas)
  // dan tangga monyet dari lantai di bawahnya sampai bibir manhole.
  for (const r of visibleRooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const f = floorKey(r);
    for (const mh of r.voids || []) {
      if (mh.kind !== 'MANHOLE' || mh.pts.length < 3) continue;
      const b = voidBox(mh);
      const x0 = rc.x + b.x;
      const y0 = rc.y + b.y;
      const x1 = x0 + b.w;
      const y1 = y0 + b.l;
      const z = base.get(f) ?? 0;
      const ph = mh.parapet?.on ? num(mh.parapet.h, 0) : 0;
      const pw = num(mh.parapet?.w, 2 * t2);
      if (ph > 0) {
        const o = pw / 2;
        const ring: [Pt, Pt][] = [
          [[x0 - pw, y0 - o], [x1 + pw, y0 - o]],
          [[x1 + o, y0], [x1 + o, y1]],
          [[x1 + pw, y1 + o], [x0 - pw, y1 + o]],
          [[x0 - o, y1], [x0 - o, y0]],
        ];
        const pc = mh.parapet?.mat === 'BETON' ? '#cbd5e1' : undefined;
        for (const [p0, p1] of ring) add({ kind: 'KUDA', floor: f, color: pc, solid: { type: 'box', p0, p1, t: pw, z0: z, z1: z + ph } });
      }
      const zl = z + ph;
      // Kusen tutup (rangka siku 4 cm) di bibir lubang.
      const k = Math.min(0.04, b.w / 8, b.l / 8);
      for (const [p0, p1] of [
        [[x0, y0 + k / 2], [x1, y0 + k / 2]],
        [[x0, y1 - k / 2], [x1, y1 - k / 2]],
        [[x0 + k / 2, y0], [x0 + k / 2, y1]],
        [[x1 - k / 2, y0], [x1 - k / 2, y1]],
      ] as [Pt, Pt][])
        add({ kind: 'FRAME', floor: f, solid: { type: 'box', p0, p1, t: k, z0: zl - 0.04, z1: zl } });
      const door = mh.door || 'SWING_1';
      const lt = 0.025;
      const leaf = (ax: number, ay: number, bx: number, by: number) =>
        add({ kind: 'LEAF', floor: f, solid: { type: 'obox', x: (ax + bx) / 2, y: (ay + by) / 2, w: Math.abs(bx - ax), l: Math.abs(by - ay), rot: 0, z0: zl, z1: zl + lt } });
      const handle = (cx: number, cy: number, along: 'x' | 'y') => {
        const hw = Math.min(0.08, b.w / 8);
        const a: P3 = along === 'x' ? [cx - hw, cy, zl + lt + 0.03] : [cx, cy - hw, zl + lt + 0.03];
        const c: P3 = along === 'x' ? [cx + hw, cy, zl + lt + 0.03] : [cx, cy + hw, zl + lt + 0.03];
        add({ kind: 'RAIL', floor: f, solid: { type: 'tube', a, b: c, r: 0.008 } });
      };
      if (door === 'SWING_2') {
        const mx = (x0 + x1) / 2;
        leaf(x0, y0, mx - 0.003, y1);
        leaf(mx + 0.003, y0, x1, y1);
        handle(mx - 0.05, (y0 + y1) / 2, 'y');
        handle(mx + 0.05, (y0 + y1) / 2, 'y');
        // engsel di sisi luar kiri & kanan
        for (const ex of [x0, x1]) add({ kind: 'RAIL', floor: f, solid: { type: 'tube', a: [ex, y0 + 0.05, zl + lt], b: [ex, y1 - 0.05, zl + lt], r: 0.01 } });
      } else if (door === 'GESER') {
        // Tutup geser di atas rel; rel menerus ke satu sisi sepanjang lebar tutup.
        leaf(x0, y0, x1, y1);
        handle(x0 + 0.08, (y0 + y1) / 2, 'y');
        for (const ry of [y0 + k / 2, y1 - k / 2]) add({ kind: 'RAIL', floor: f, solid: { type: 'tube', a: [x0, ry, zl], b: [x1 + b.w, ry, zl], r: 0.012 } });
      } else if (door === 'ANGKAT') {
        leaf(x0 - 0.02, y0 - 0.02, x1 + 0.02, y1 + 0.02);
        handle(x0 + b.w * 0.3, (y0 + y1) / 2, 'x');
        handle(x0 + b.w * 0.7, (y0 + y1) / 2, 'x');
      } else {
        leaf(x0, y0, x1, y1);
        handle((x0 + x1) / 2, y1 - 0.08, 'x');
        add({ kind: 'RAIL', floor: f, solid: { type: 'tube', a: [x0 + 0.05, y0, zl + lt], b: [x1 - 0.05, y0, zl + lt], r: 0.01 } });
      }
      if (mh.ladder) {
        // Tangga monyet: 2 tiang + anak tangga tiap 30 cm, menempel di sisi bawah (y0) lubang.
        const below = [...floors].reverse().find((x) => x < f);
        const zb = below != null ? base.get(below) ?? z - 3 : z - 3;
        const lx0 = x0 + Math.max(0.06, (b.w - 0.4) / 2);
        const lx1 = Math.min(x1 - 0.06, lx0 + 0.4);
        const ly = y0 + 0.1;
        const top = zl + (ph > 0 ? 0 : 0.6);
        for (const lx of [lx0, lx1]) add({ kind: 'RAIL', floor: f, color: '#64748b', solid: { type: 'tube', a: [lx, ly, zb], b: [lx, ly, top], r: 0.015 } });
        for (let zz = zb + 0.3; zz < top - 0.05; zz += 0.3) add({ kind: 'RAIL', floor: f, color: '#64748b', solid: { type: 'tube', a: [lx0, ly, zz], b: [lx1, ly, zz], r: 0.01 } });
      }
    }
  }

  // 8) Rooftop: dinding kuda-kuda keliling void KUDA + bidang atap.
  for (const r of visibleRooms) {
    if (!isRooftopRoom(site, r)) continue;
    const roof = roofOf(site, r);
    const rc = pos.get(r.id);
    if (!roof || !rc) continue;
    const f = floorKey(r);
    // Batch 18: atap tanpa dak menumpu di puncak ring balok, bukan di atas tebal dak.
    const z = (base.get(f) ?? 0) - (r.slab === false ? st.slab_t : 0);
    const kv = kudaVoid(r);
    let eave = z + num(r.height, 1);
    if (kv) {
      const b = voidBox(kv);
      const kh = kudaWallH(kv);
      const x0 = rc.x + b.x;
      const y0 = rc.y + b.y;
      const x1 = x0 + b.w;
      const y1 = y0 + b.l;
      if (kh > 0) {
        const ring: [Pt, Pt][] = [
          [[x0, y0], [x1, y0]],
          [[x1, y0], [x1, y1]],
          [[x1, y1], [x0, y1]],
          [[x0, y1], [x0, y0]],
        ];
        const ends = (A: Pt, B: Pt): { p0: Pt; p1: Pt } => {
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
          const v: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
          return skin ? { p0: shift(A, v, -f2), p1: shift(B, v, f2) } : { p0: A, p1: B };
        };
        // Revisi 3D 17 Des: dinding kuda-kuda di bawah ring balok, ring balok di atasnya + kolom praktis.
        const fr = kudaFrame(site, r, pos);
        const rh = fr ? fr.ringH : 0;
        for (const [p0, p1] of ring) add({ kind: 'KUDA', floor: f, gable: true, solid: { type: 'box', ...ends(p0, p1), t: tw, z0: z, z1: z + kh - rh } });
        if (skin) for (const [p0, p1] of ring) face(KUDA_F, p0, p1, f2);
        const kudaRing = opts.struct !== false || !!sh3.ring;
        if (fr && kudaRing) {
          for (const [A, B] of fr.ring) {
            const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
            const ex = flush(fr.ringW) / 2;
            const ux = (B[0] - A[0]) / L;
            const uy = (B[1] - A[1]) / L;
            add({ kind: 'BEAM', floor: f, sub: 'RING', gable: true, solid: { type: 'box', p0: [A[0] - ux * ex, A[1] - uy * ex], p1: [B[0] + ux * ex, B[1] + uy * ex], t: flush(fr.ringW), z0: z + kh - rh, z1: z + kh } });
          }
          if (opts.struct !== false || sh3.kolom) for (const q of fr.kp) add({ kind: 'COLUMN', floor: f, gable: true, solid: { type: 'obox', ...colBox(KUDA_F, q[0], q[1], fr.kpW, fr.kpW, 0), z0: z, z1: z + kh - rh } });
        } else if (fr) {
          for (const [p0, p1] of ring) add({ kind: 'KUDA', floor: f, gable: true, solid: { type: 'box', ...ends(p0, p1), t: tw, z0: z + kh - rh, z1: z + kh } });
          if (sh3.kolom) for (const q of fr.kp) add({ kind: 'COLUMN', floor: f, gable: true, solid: { type: 'obox', ...colBox(KUDA_F, q[0], q[1], fr.kpW, fr.kpW, 0), z0: z, z1: z + kh - rh } });
        }
      }
      eave = z + kh;
    }
    const roofFaces: P3[][] = [];
    for (const p of roofPlanesOf(site, r, pos)) {
      const u: Pt = p.eave > 0 ? [(p.B[0] - p.A[0]) / p.eave, (p.B[1] - p.A[1]) / p.eave] : [1, 0];
      const off = (p.eave - p.top) / 2;
      const at = (sv: number, tt: number): P3 => [p.A[0] + u[0] * sv + p.n[0] * tt, p.A[1] + u[1] * sv + p.n[1] * tt, eave + (p.run > 0 ? (tt / p.run) * p.rise : 0)];
      const pts = p.top > 1e-6 ? [at(0, 0), at(p.eave, 0), at(p.eave - off, p.run), at(off, p.run)] : [at(0, 0), at(p.eave, 0), at(p.eave / 2, p.run)];
      // Revisi 3D 17 Des: warna & motif material atap (baris genteng / sambungan lembaran), lisplang.
      const m = planeMat(roof, p.id);
      const col = roofColorOf(m);
      const rt = m?.profile && m.calc === 'BIJI' && num(m.eff_p_cm) > 0 && num(m.eff_l_cm) > 0 ? { profile: m.profile, p: num(m.eff_p_cm) / 100, l: num(m.eff_l_cm) / 100, ...(m.matt ? { matt: true } : {}) } : undefined;
      add({ kind: 'ROOF', floor: f, color: col.fill, ...(rt ? { rt } : {}), solid: { type: 'face', pts } });
      roofFaces.push(pts);
      add({ kind: 'ROOF', floor: f, color: '#f8fafc', solid: { type: 'box', p0: p.A, p1: p.B, t: 0.03, z0: eave - 0.2, z1: eave + 0.02 } });
      if (m && !p.approx) {
        const lift = (q: P3): P3 => [q[0], q[1], q[2] + 0.004];
        const segs: [P3, P3][] = [];
        const k = p.run > 0 ? p.slope / p.run : 1;
        const effP = num(m.eff_p_cm) / 100;
        const effL = num(m.eff_l_cm) / 100;
        const wAt = (tt: number) => (p.run > 0 ? p.eave - ((p.eave - p.top) * tt) / p.run : p.eave);
        if (m.calc === 'BIJI' && effP > 0) {
          const step = effP / k;
          const n = Math.min(120, Math.floor(p.run / step));
          for (let i = 1; i <= n; i++) {
            const tt = i * step;
            const w = wAt(tt);
            segs.push([lift(at((p.eave - w) / 2, tt)), lift(at((p.eave + w) / 2, tt))]);
          }
          if (rt) {
            // Genteng gelombang tersusun lurus (garis menerus); genteng datar selang-seling per baris.
            const cols = Math.min(160, Math.ceil(p.eave / effL));
            const reach = (sv: number) => (off > 1e-9 ? Math.min(p.run, (Math.min(sv, p.eave - sv) / off) * p.run) : p.run);
            if (rt.profile !== 'FLAT') {
              for (let j = 1; j < cols; j++) segs.push([lift(at(j * effL, 0)), lift(at(j * effL, reach(j * effL)))]);
            } else if (cols * n < 2500) {
              for (let i = 0; i <= n; i++)
                for (let j = 0; j <= cols; j++) {
                  const sv = (j + (i % 2 ? 0.5 : 0)) * effL;
                  const hi = sv > 0.01 && sv < p.eave - 0.01 ? Math.min((i + 1) * step, reach(sv)) : 0;
                  if (hi > i * step + 0.01) segs.push([lift(at(sv, i * step)), lift(at(sv, hi))]);
                }
            }
          }
        } else if ((m.calc === 'LEMBAR' || m.calc === 'BATANG') && effL > 0) {
          const n = Math.min(160, Math.floor(p.eave / effL));
          for (let j = 1; j <= n; j++) {
            const sv = j * effL;
            const reach = off > 1e-9 ? Math.min(p.run, (Math.min(sv, p.eave - sv) / off) * p.run) : p.run;
            if (reach > 0.01) segs.push([lift(at(sv, 0)), lift(at(sv, reach))]);
          }
        }
        if (segs.length) add({ kind: 'ROOF', floor: f, color: col.line, solid: { type: 'line', segs } });
      }
    }
    // Revisi 3D 17 Des: wuwungan (nok & jurai) — tinggi titik = permukaan atap terendah dari semua bidang.
    const planes = roofPlanesOf(site, r, pos);
    const roofZ = (q: Pt) => {
      let zz = Infinity;
      for (const p of planes) {
        const tt = (q[0] - p.A[0]) * p.n[0] + (q[1] - p.A[1]) * p.n[1];
        zz = Math.min(zz, eave + (p.run > 0 ? (Math.max(0, tt) / p.run) * p.rise : 0));
      }
      return Number.isFinite(zz) ? zz : eave;
    };
    const capCol = roofColorOf(roof.mat).line;
    const capTile = roof.mat?.profile && roof.mat.calc === 'BIJI' ? roof.mat : undefined;
    for (const ln of roofLinesOf(site, r, pos)) {
      if (ln.kind !== 'RIDGE' && ln.kind !== 'HIP') continue;
      if (capTile) {
        // Nok genteng: keping setengah lingkaran bertumpuk, warnanya sama dengan genteng.
        const tris = ridgeCaps([ln.A[0], ln.A[1], roofZ(ln.A)], [ln.B[0], ln.B[1], roofZ(ln.B)], num(roof.nok_per_m, defaultNokPerM(capTile.roof_kind)));
        if (tris.length) add({ kind: 'ROOF', floor: f, color: roofColorOf(capTile).fill, rt: { profile: capTile.profile!, p: 0, l: 0, ...(capTile.matt ? { matt: true } : {}) }, solid: { type: 'mesh', tris } });
        continue;
      }
      const a: P3 = [ln.A[0], ln.A[1], roofZ(ln.A) + 0.05];
      const b: P3 = [ln.B[0], ln.B[1], roofZ(ln.B) + 0.05];
      add({ kind: 'ROOF', floor: f, color: capCol, solid: { type: 'tube', a, b, r: 0.06 } });
    }
    // Batch 18: lisplang tepi miring pelana, talang + pipa tegak, dinding ampig, dan rangka baja ringan (sama dengan hitungan RAB).
    const up = (q: P3, dz = 0): P3 => [q[0], q[1], q[2] + eave + dz];
    for (const [a, b] of rakeEdges(roof, planes)) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const u: Pt = [((b[1] - a[1]) / l) * 0.015, (-(b[0] - a[0]) / l) * 0.015];
      const e = (dz: number): P3[] => [[a, 1], [b, 1], [b, -1], [a, -1]].map(([q, k]) => { const [x, y, zz] = q as P3; return [x + u[0] * (k as number), y + u[1] * (k as number), zz + eave + dz]; });
      add({ kind: 'ROOF', floor: f, color: '#f8fafc', solid: { type: 'hexa', bot: e(-0.2), top: e(0.03) } });
    }
    for (const p of gutterEdges(roof, planes)) {
      const g = 0.07;
      const u: Pt = [(p.B[0] - p.A[0]) / p.eave, (p.B[1] - p.A[1]) / p.eave];
      const q = (P: Pt, k: number): P3 => [P[0] - p.n[0] * g + u[0] * g * k, P[1] - p.n[1] * g + u[1] * g * k, eave - 0.07];
      const ex = roof.kind === 'PERISAI' ? 1 : 0;
      add({ kind: 'ROOF', floor: f, color: '#94a3b8', gutter: true, solid: { type: 'tube', a: q(p.A, -ex), b: q(p.B, ex), r: 0.055 } });
    }
    for (const d of downpipes(site, r, roof, planes, pos)) for (let i = 0; i + 1 < d.path.length; i++) add({ kind: 'ROOF', floor: f, color: '#94a3b8', gutter: true, solid: { type: 'tube', a: d.path[i], b: d.path[i + 1], r: 0.04 } });
    for (const g of gablesOf(site, r, roof, planes, pos)) {
      const cx = rc.x + rc.w / 2;
      const cy = rc.y + rc.h / 2;
      const [A, B] = g.pts;
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      let nx = -(B[1] - A[1]) / l;
      let ny = (B[0] - A[0]) / l;
      if ((cx - A[0]) * nx + (cy - A[1]) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      // Dinding ampig = tiap trapesium antar titik patah profil, setebal dinding.
      const tops = g.pts.slice(2).reverse();
      for (let i = 0; i + 1 < tops.length; i++) {
        const [p, q] = [tops[i], tops[i + 1]];
        const cap = (h: number) => Math.max(0.001, h - 0.02);
        const ring = (z3: (h: number) => number): P3[] => [[p, 0], [q, 0], [q, 1], [p, 1]].map(([v, k]) => { const w = v as P3; const s = ((k as number) - 0.5) * tw; return [w[0] + nx * s, w[1] + ny * s, eave + z3(w[2])]; });
        add({ kind: 'KUDA', floor: f, gable: true, solid: { type: 'hexa', bot: ring(() => 0), top: ring(cap) } });
      }
    }
    if (roof.manual_only) {
      for (const m of roofTruss(roofFaces))
        add({ kind: 'TRUSS', floor: f, color: '#a3b1c2', solid: { type: 'tube', a: m.a, b: m.b, r: m.role === 'KUDA' ? 0.04 : m.role === 'GORDING' ? 0.03 : 0.015 } });
    } else {
      for (const m of roofFrameOf(site, r, pos)?.members || []) {
        const reng = m.role === 'RENG';
        const low = m.role === 'TARIK' || (m.role === 'PENGAKU' && m.a[2] < 0.01);
        // Reng tepat di bawah penutup atap, kanal C di bawah reng; balok tarik di atas dinding.
        add({ kind: 'TRUSS', floor: f, ...(m.role === 'JURAI' ? { hip: true as const } : {}), color: reng ? '#cbd5e1' : '#94a3b8', solid: steelBar(up(m.a, low ? 0.04 : reng ? -0.03 : -0.1), up(m.b, low ? 0.04 : reng ? -0.03 : -0.1), reng ? 0.045 : 0.035, reng ? 0.03 : 0.075) });
      }
    }
  }

  // Batas model.
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let zt = 0;
  const grow = (x: number, y: number, z = 0) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
    zt = Math.max(zt, z);
  };
  for (const it of items) {
    const s = it.solid;
    if (s.type === 'box') {
      grow(s.p0[0], s.p0[1], s.z1);
      grow(s.p1[0], s.p1[1], s.z1);
    } else if (s.type === 'prism') s.poly.forEach((q) => grow(q[0], q[1], s.z1));
    else if (s.type === 'face') s.pts.forEach((q) => grow(q[0], q[1], q[2]));
    else if (s.type === 'tris' || s.type === 'mesh') s.tris.forEach((q) => grow(q[0], q[1], q[2]));
    else if (s.type === 'loft') s.rings[s.rings.length - 1].forEach((q) => grow(q[0], q[1], q[2]));
    else if (s.type === 'hexa') s.top.forEach((q) => grow(q[0], q[1], q[2]));
    else if (s.type === 'line') s.segs.forEach(([a, b]) => (grow(a[0], a[1], a[2]), grow(b[0], b[1], b[2])));
    else if (s.type === 'tube') {
      grow(s.a[0], s.a[1], s.a[2]);
      grow(s.b[0], s.b[1], s.b[2]);
    } else grow(s.x, s.y, s.z1);
  }
  if (!Number.isFinite(x0)) {
    x0 = 0;
    y0 = 0;
    x1 = 10;
    y1 = 10;
  }
  // Revisi 20 Des: filter Plint ikut di 3D — strip plint 10 cm di muka dalam dinding, di atas keramik ruangan.
  if (sh3.plint)
    for (const f of floors)
      for (const sg of plintSegments(siteF, f, pos)) {
        if (sg.removed || sg.stair_id) continue;
        const r = sg.room_id ? visibleRooms.find((x) => x.id === sg.room_id) : undefined;
        const rp = r ? roomPolyOf(r, pos.get(r.id) as Rect) : null;
        const mx = (sg.x1 + sg.x2) / 2;
        const my = (sg.y1 + sg.y2) / 2;
        const fin = r && !isRooftopRoom(site, r) ? finishT(site, r) : 0;
        const z = r && rp ? roomZ(r) + fin + floorDz(site, r, rp, mx, my, fin > 0) : (base.get(f) ?? 0);
        if (Math.hypot(sg.x2 - sg.x1, sg.y2 - sg.y1) < 0.02) continue;
        items.push({ kind: 'FRAME', floor: f, color: '#57534e', solid: { type: 'box', p0: [sg.x1, sg.y1], p1: [sg.x2, sg.y2], t: 0.015, z0: z, z1: z + 0.1 } });
      }
  // Revisi 17 Des: jalan miring (pelat 15 cm, muka atas mengikuti kelandaian).
  const rg = roadGeom(site, pos);
  if (rg) {
    const top = rg.poly.map((q, i) => [q[0], q[1], rg.z[i]] as SP3);
    items.push({ kind: 'ROAD', floor: lowest, solid: { type: 'hexa', top, bot: top.map((q) => [q[0], q[1], q[2] - 0.15] as SP3) } });
  }
  const gs = site.ground;
  for (const f of floors) cutPits(items, f, pitsOf(site, f));
  const pits = pitsOf(site, lowest);
  const ground = { e0: elev0(site), center: ((c) => [c.x, c.y] as Pt)(buildingCenter(site, pos)), dir: (GROUND_DIR[gs?.dir || 'DEPAN'] || GROUND_DIR.DEPAN) as Pt, pct: num(gs?.slope_pct, 0), ...(pits.length ? { pits } : {}) };
  if (sh3.listrik) {
    const shown = new Set(site.rooms.map(floorKey));
    cableItems(cablesOf(siteF)).forEach((it) => shown.has(it.floor) && items.push(it));
  }
  for (const it of pipeItems(site, !!sh3.pipa, !!sh3.pipaLuar)) items.push(it);
  if (opts.tiles && !sh3.besi && !sh3.frame && !sh3.pipa && hasWallTiles(site)) items.push(...wallTileItems(site, items, pos));
  if (sh3.frame) {
    const areas = new Set(site.rooms.filter((r) => r.area).map((r) => r.id));
    const frame = items.flatMap((i): Item3[] => {
      const color = frameColor(site, i, lowest, areas);
      return color ? [{ kind: i.kind, floor: i.floor, solid: i.solid, color, ...(i.sub ? { sub: i.sub } : {}), ...(i.hang ? { hang: true } : {}), ...(i.gsub ? { gsub: i.gsub } : {}) }] : [];
    });
    return { items: frame, walls: [], base, height, bounds: { x0, y0, x1, y1, z1: zt }, labels: [], ground, openings: [] };
  }
  if (sh3.mep) {
    const cab = new Map(cablesOf(siteF).map((c) => [c.id, c.kind]));
    const dev = new Map(allElec(siteF, undefined, pos).map((p) => [p.d.id, p]));
    const gutters = items.flatMap((i) => (i.gutter && i.solid.type === 'tube' ? [{ a: i.solid.a, b: i.solid.b, r: i.solid.r }] : []));
    return { items: mepItems(siteF, items, cab, dev), walls: [], base, height, bounds: { x0, y0, x1, y1, z1: zt }, labels: [], ground, openings: [], flow: { site, cableSite: siteF, gutters } };
  }
  if (sh3.besi) {
    // Hanya beton bertulang: kolom, balok, sloof, cakar ayam, dak, tangga & topian berikut besinya.
    const frame = items.filter((i) => i.kind === 'COLUMN' || i.kind === 'BEAM' || (i.kind === 'STAIR' && !i.mezz) || isSlab3(site, i, lowest) || (i.kind === 'TOPIAN' && i.solid.type === 'hexa') || (i.gsub && (i.kind === 'SLOOF' || i.gsub === 'CAKAR')));
    return { items: frame, walls: [], base, height, bounds: { x0, y0, x1, y1, z1: zt }, labels, ground, openings: [], rebar: rebar3(siteF, items, base) };
  }
  return { items: sh3.listrik || sh3.pipa ? items.filter((i) => i.kind !== 'CEIL') : items, walls, base, height, bounds: { x0, y0, x1, y1, z1: zt }, labels, ground, openings: opInfo, ...(lampPts3.length ? { lamps: lampPts3 } : {}), ...(washes3.length ? { washes: washes3 } : {}) };
}

/** Mode Struktur: warna per jenis, juga dipakai legendanya. */
export const FRAME_COLOR = { FOOT: '#8f6b50', STONE: '#a99078', SLOOF: '#b9814f', COLUMN: '#2f6150', BEAM: '#cb9433', SLAB: '#c9ccc4', TRUSS: '#5f7990', HIP: '#a4503a', RENG: '#93a5b5', BASE: '#8a6d57' } as const;
export const FRAME_LEGEND: [keyof typeof FRAME_COLOR, string][] = [
  ['FOOT', 'Cakar ayam'],
  ['STONE', 'Pondasi batu kali'],
  ['SLOOF', 'Sloof'],
  ['COLUMN', 'Kolom'],
  ['BEAM', 'Balok & ring'],
  ['SLAB', 'Dak & tangga'],
  ['TRUSS', 'Rangka atap'],
];
/** Warna benda di mode Struktur; null = bukan struktur, tidak digambar. */
function frameColor(site: RabSiteModel, i: Item3, lowest: number, areas: Set<string>): string | null {
  const C = FRAME_COLOR;
  if (i.kind === 'FOOT') return i.gsub === 'CAKAR' ? C.FOOT : C.STONE;
  if (i.kind === 'SLOOF') return C.SLOOF;
  if (i.kind === 'COLUMN') return i.gsub === 'TANAM' ? C.SLOOF : C.COLUMN;
  if (i.kind === 'BEAM') return C.BEAM;
  if (i.kind === 'TRUSS') return i.hip ? C.HIP : i.color === '#cbd5e1' ? C.RENG : C.TRUSS;
  if (i.kind === 'STAIR' || i.kind === 'LISP' || (i.kind === 'TOPIAN' && i.solid.type === 'hexa') || isSlab3(site, i, lowest)) return C.SLAB;
  // Lantai kerja lantai terbawah: bidang di antara sloof.
  return i.kind === 'FLOOR' && i.floor === lowest && i.roomId && !areas.has(i.roomId) ? C.BASE : null;
}

export type MepKind = 'LAMPU' | 'KABEL_LAMPU' | 'KABEL_STOP' | 'PANEL' | 'BERSIH' | 'KOTOR' | 'HUJAN' | 'SAN';
/** Mode MEP: warna & nama per jenis, urut seperti legendanya. */
export const MEP_KIND: Record<MepKind, { color: string; name: string }> = {
  LAMPU: { color: '#e0a11b', name: 'Lampu' },
  KABEL_LAMPU: { color: '#c81e1e', name: 'Saklar & kabel lampu' },
  KABEL_STOP: { color: '#1d4ed8', name: 'Stopkontak & AC' },
  PANEL: { color: '#1f2937', name: 'MCB & kabel utama' },
  BERSIH: { color: '#0ea5e9', name: 'Air bersih' },
  KOTOR: { color: '#92400e', name: 'Air kotor' },
  HUJAN: { color: '#15803d', name: 'Air hujan & talang' },
  SAN: { color: '#8b7fb8', name: 'Sanitair & tangki' },
};
/** Isi rumah yang bukan ruangan dan bukan instalasi: tidak ikut digambar di mode MEP. */
const MEP_SKIP: Kind3[] = ['FURN', 'LAND', 'ROAD', 'TRUSS', 'CEIL', 'FENCE'];
function mepItems(site: RabSiteModel, items: Item3[], cab: Map<string, string>, dev: Map<string, PlacedElec>): Item3[] {
  const seen = new Set<string>();
  return items.flatMap((i): Item3[] => {
    const as = (mep: MepKind, more: Partial<Item3> = {}): Item3[] => [{ kind: i.kind, floor: i.floor, solid: i.solid, color: MEP_KIND[mep].color, mep, ...(i.pk ? { pk: i.pk } : {}), ...(i.net ? { net: true } : {}), ...more }];
    if (i.kind === 'LAMP') return as('LAMPU', { lamp: i.lamp });
    if (i.kind === 'CABLE') {
      const k = cab.get(i.cable ?? '');
      return as(k === 'SUMBER' || k === 'LANTAI' ? 'PANEL' : k === 'STOPKONTAK' || k === 'AC' ? 'KABEL_STOP' : 'KABEL_LAMPU', { cable: i.cable });
    }
    if (i.kind === 'ELEC') {
      const p = dev.get(i.elec ?? '');
      // Rumah MCB digambar terbuka supaya arus di tiap MCB terlihat; kotaknya tetap berwarna jenisnya.
      if (p?.d.kind === 'PANEL') {
        if (seen.has(p.d.id)) return [];
        seen.add(p.d.id);
        const wire = (m: RabMcb) => (!cab.has(m.id) ? null : m.role === 'SUMBER' || m.role === 'LANTAI' ? '#94a3b8' : MEP_KIND[m.role === 'LAMPU' ? 'KABEL_LAMPU' : 'KABEL_STOP'].color);
        const box = elecItems(site, p, true).map((x, k): Item3 => (k < 5 ? { ...x, color: MEP_KIND.PANEL.color } : x));
        return [...box, ...panelWires(p, panelMcbs(site, p.d, p.floor), wire)].map((x) => ({ ...x, mep: 'PANEL' }));
      }
      if (p?.d.kind !== 'SAKLAR' && p?.d.kind !== 'STOPKONTAK') return as('PANEL', { elec: i.elec, ...(i.lever ? { lever: i.lever, color: '#f8fafc' } : {}) });
      // Saklar & stopkontak hanya 8 cm: diganti satu kotak 12 cm supaya terlihat dari luar rumah.
      if (seen.has(p.d.id)) return [];
      seen.add(p.d.id);
      return as(p.d.kind === 'SAKLAR' ? 'KABEL_LAMPU' : 'KABEL_STOP', { elec: i.elec, solid: { type: 'obox', x: p.x, y: p.y, w: 0.12, l: 0.12, rot: (Math.atan2(p.u[1], p.u[0]) * 180) / Math.PI, z0: p.z - 0.06, z1: p.z + 0.06 } });
    }
    if (i.kind === 'PIPE') return as(i.pipe ?? 'BERSIH');
    if (i.kind === 'SAN') return as('SAN', i.tank ? { tank: i.tank } : {});
    if (i.kind === 'FURN' && i.furn && (SAN_FURN.includes(i.furn.kind as RabFurniture['kind']) || i.pk)) return as('SAN');
    if (i.gutter) return as('HUJAN');
    // Pondasi & sloof tidak ikut supaya pipa di bawah lantai terlihat; garis genteng dilewati.
    if (MEP_SKIP.includes(i.kind) || i.gsub || i.floor === GROUND || i.solid.type === 'line' || i.solid.type === 'mesh') return [];
    return [{ kind: i.kind, floor: i.floor, solid: i.solid, mep: 'SHELL', ...(i.wallKey ? { wallKey: i.wallKey, low: i.low } : {}) }];
  });
}

type Add = (it: Item3) => void;

/** Jari-jari pipa (m) dari ukuran inci / Ø mm; minimal 1,2 cm agar terlihat. */
function pipeR(pp: Pick<RabPlumbPipe, 'inch' | 'dia'>): number {
  const mm = (pp.inch ? INCH_MM[pp.inch] : 0) || Number(pp.dia) || 20;
  return Math.max(0.012, mm / 2000);
}

/** Kotak lokal (u, v = pusat relatif titik acuan sebelum diputar) → obox dunia. */
function oboxAt(x: number, y: number, rot: number, u: number, v: number, w: number, l: number, z0: number, z1: number): Solid3 {
  const a = (rot * Math.PI) / 180;
  return { type: 'obox', x: x + u * Math.cos(a) - v * Math.sin(a), y: y + u * Math.sin(a) + v * Math.cos(a), w, l, rot, z0, z1 };
}

/** Revisi 3D 17 Des: data gerak daun — kunci bukaan, engsel di ujung s kecil?, sisi bukaan (±1 arah offset garis), arah geser. */
interface DoorInfo {
  key: string;
  /** Engsel (atau arah geser) di ujung s kecil garis dinding. */
  low: boolean;
  /** Sisi daun membuka: +1 = arah offset positif garis dinding, −1 = sebaliknya. */
  side: 1 | -1;
  /** Sisi ruangan pemilik bukaan. */
  into: 1 | -1;
}

/** Engsel & sisi bukaan seperti gambar denah: Kiri = engsel di ujung awal sisi; Dalam = ke arah ruangan pemilik bukaan. */
function doorInfo(o: PlacedOpening, P: (s: number, off?: number) => Pt, poly: Pt[] | undefined, t2: number): DoorInfo {
  const key = `${o.room_id}:${o.opening_idx}:${o.unit_idx}`;
  const oang = o.o === 'D' ? (o.ang ?? 0) : o.o === 'V' ? 90 : 0;
  const d0 = linePoint(o.o, 0, 0, oang);
  const d1 = linePoint(o.o, 0, 1, oang);
  const w0 = P(0);
  const w1 = P(1);
  const same = (d1[0] - d0[0]) * (w1[0] - w0[0]) + (d1[1] - d0[1]) * (w1[1] - w0[1]) >= 0;
  const hand = o.dside != null && o.rev ? (o.hand === 'LEFT' ? 'RIGHT' : 'LEFT') : o.hand;
  const low = (hand === 'LEFT') === same;
  const mid = (o.a + o.b) / 2;
  const q = P(mid, t2 + 0.15);
  const q2 = P(mid, -(t2 + 0.15));
  const into: 1 | -1 = poly ? (pointInPoly(poly, q[0], q[1]) ? 1 : pointInPoly(poly, q2[0], q2[1]) ? -1 : 1) : 1;
  return { key, low, side: o.dir === 'OUT' ? (-into as 1 | -1) : into, into };
}

/** Berdiri di dalam ruangan menghadap bukaan: apakah kirinya di ujung awal (s kecil) garis dinding? Dibalik bila unitnya dicerminkan. */
function leftAtA(o: PlacedOpening, u: Pt, P: (s: number, off?: number) => Pt, into: 1 | -1): boolean {
  const nIn = ((A: Pt, B: Pt): Pt => [(B[0] - A[0]) * into, (B[1] - A[1]) * into])(P(0), P(0, 1));
  const mir = o.hand !== (o.type.swing_hand ?? 'LEFT');
  return u[0] * -nIn[1] + u[1] * nIn[0] < 0 !== mir;
}

/** Kusen + daun pintu/jendela, pagar & roster di bolongan dinding. P(s, off) = titik di garis dinding. */
function openingParts(o: PlacedOpening, [zb, zt]: [number, number], P: (s: number, off?: number) => Pt, z0: number, t: number, f: number, wk: string, add: Add, dv?: DoorInfo) {
  const kind = o.type.kind;
  const op = dv?.key;
  // Revisi 20 Des: warna & material per tipe bukaan. Aluminium hanya hitam/putih (bawaan hitam).
  const look = openingLook(o.type);
  const leafLook = openingLook(o.type, true);
  const box = (k: Kind3, s0: number, s1: number, za: number, zb2: number, th: number, off = 0, anim?: DoorAnim, design?: string) =>
    add({
      kind: k,
      floor: f,
      wallKey: wk,
      low: false,
      op,
      ...(anim ? { anim } : {}),
      ...(k !== 'GLASS' && (k === 'LEAF' ? leafLook : look).color ? { color: (k === 'LEAF' ? leafLook : look).color } : {}),
      ...(k !== 'GLASS' && look.mat ? { mat: look.mat } : {}),
      ...(design ? { design } : {}),
      solid: { type: 'box', p0: P(s0, off), p1: P(s1, off), t: th, z0: z0 + za, z1: z0 + zb2 },
    });
  /** 28 Des: daun pintu dari Desainer Panel, dilihat dari luar ruangan. */
  const design = kind === 'PINTU' && isPanel(o.type) ? o.type.panel : null;
  /** Berdiri di luar menghadap bukaan: kirinya di ujung a? */
  const outLeft = kind === 'PINTU' || kind === 'PAGAR' ? !leftAtA(o, ((A: Pt, B: Pt): Pt => [B[0] - A[0], B[1] - A[1]])(P(0), P(1)), P, dv?.into ?? 1) : false;
  /** Letak garis pisah dua daun di antara lo..hi. */
  const cutAt = (lo: number, hi: number) => lo + (hi - lo) * (outLeft ? splitOf(o.type) : 1 - splitOf(o.type));
  /** Potongan yang bukan kotak polos: plat bertali air (muka plat & dalam alurnya dua benda), berlubang, atau dipotong bentuk rangkanya. S(x) = letak x desain di garis dinding. */
  const putCuts = (p: PanelPart, S: (x: number) => number, z: number, off: number, base: Omit<Item3, 'solid'>) => {
    const m = p.cuts ? grooveMesh(p, p.th, p.cuts, p.poly) : plateMesh(p.poly ?? rectPoly(p), p.holes ?? [], p.th);
    const out = -(dv?.into ?? 1);
    const at = (q: GV3): P3 => {
      const c = P(S(q[0]), off + out * q[1]);
      return [c[0], c[1], z + q[2]];
    };
    // Sumbu desain bisa tercermin terhadap denah: urutan segitiganya dibalik supaya mukanya tetap ke luar.
    const [o, ex, ey] = [at([0, 0, 0]), at([1, 0, 0]), at([0, 1, 0])];
    const flip = (ex[0] - o[0]) * (ey[1] - o[1]) - (ex[1] - o[1]) * (ey[0] - o[0]) < 0;
    const put = (tris: GV3[], lines: [GV3, GV3][], color: string) => {
      const v = tris.map(at);
      if (flip) for (let i = 0; i + 2 < v.length; i += 3) [v[i + 1], v[i + 2]] = [v[i + 2], v[i + 1]];
      const glass = p.k === 'GLASS';
      add({ ...base, ...(glass ? { kind: 'GLASS' as const, ...(p.frost ? { color: '#e3eaec' } : {}) } : { sub: 'PANEL' as const, color, mat: p.mat === 'WPC' ? 'KAYU' as const : p.mat }), solid: { type: 'mesh', tris: v, lines: lines.map(([a, b]) => [at(a), at(b)]), open: true } });
    };
    put(m.face, m.lines, p.color);
    for (const q of m.inner) put(q.tris, q.lines, q.color);
  };
  /** Potongan desain (x dari kiri dilihat dari luar) pada bidang s0..s1, alasnya di za. */
  const putDesign = (parts: PanelPart[], s0: number, s1: number, za: number, off: number, anim?: DoorAnim) => {
    for (const p of parts) {
      if (p.cuts || p.poly || p.holes) {
        putCuts(p, (x) => (outLeft ? s0 + x : s1 - x), z0 + za, off, { kind: 'LEAF', floor: f, wallKey: wk, low: false, op, ...(anim ? { anim } : {}) });
        continue;
      }
      const [e0, e1] = outLeft ? [s0 + p.x0, s0 + p.x1] : [s1 - p.x1, s1 - p.x0];
      const solid: Solid3 = { type: 'box', p0: P(e0, off), p1: P(e1, off), t: p.th, z0: z0 + za + p.z0, z1: z0 + za + p.z1 };
      const glass = p.k === 'GLASS';
      add({ kind: glass ? 'GLASS' : 'LEAF', floor: f, wallKey: wk, low: false, op, ...(anim ? { anim } : {}), ...(glass ? (p.frost ? { color: '#e3eaec' } : {}) : { sub: 'PANEL' as const, color: p.color, mat: p.mat === 'WPC' ? 'KAYU' : p.mat }), solid });
    }
  };
  // Revisi 20 Des: daun pintu — kayu = panel pejal (boleh foto desain); aluminium = rangka + kaca di tengah seperti jendela.
  const doorLeaf = (s0: number, s1: number, za: number, zb2: number, th: number, off = 0, anim?: DoorAnim) => {
    if (design) {
      // Tiap daun mengambil bagiannya sendiri dari desain (daun geser yang menumpang ikut benar).
      const mid = (s0 + s1) / 2;
      const [e0, e1] = [o.a + KUSEN, o.b - KUSEN];
      const at = (outLeft ? mid - e0 : e1 - mid) / (e1 - e0);
      const [u0, u1] = leafSpans(o.type).find((q) => at < q[1]) ?? [0, 1];
      putDesign(leafParts(design, { u0, u1, w: s1 - s0, H: zb2 - za }), s0, s1, za, off, anim);
      return;
    }
    if (isGarage(o.type)) {
      garagePanel(s0, s1, za, zb2, off, anim, true);
      return;
    }
    if (look.mat !== 'ALUMINIUM') {
      box('LEAF', s0, s1, za, zb2, th, off, anim, o.type.design_id || undefined);
      return;
    }
    const bw = Math.min(0.07, (s1 - s0) / 4);
    const kick = Math.min(0.22, (zb2 - za) / 5);
    box('LEAF', s0, s0 + bw, za, zb2, th, off, anim);
    box('LEAF', s1 - bw, s1, za, zb2, th, off, anim);
    box('LEAF', s0 + bw, s1 - bw, zb2 - bw, zb2, th, off, anim);
    box('LEAF', s0 + bw, s1 - bw, za, za + kick, th, off, anim);
    box('GLASS', s0 + bw, s1 - bw, za + kick, zb2 - bw, 0.008, off, anim);
  };
  /** Bidang utuh daun garasi (s0, s1, z0, z1): desain digambar sekali lalu dipotong per lembar. */
  let whole: [number, number, number, number] | null = null;
  let sheet: PanelPart[] | null = null;
  /** 28 Des: panel pintu garasi menurut tampilannya (polos, garis, kotak, kaca, papan). */
  const garagePanel = (s0: number, s1: number, za: number, zb2: number, off: number, anim: DoorAnim | undefined, top: boolean, rows?: number) => {
    if (design && whole) {
      const [a0, a1, b0, b1] = whole;
      const [x0, x1] = outLeft ? [s0 - a0, s1 - a0] : [a1 - s1, a1 - s0];
      const all = (sheet ??= panelParts(design, a1 - a0, b1 - b0));
      putDesign(clipParts(all, { x0, x1, z0: za - b0, z1: zb2 - b0 }), a0, a1, b0, off, anim);
      return;
    }
    for (const c of panelCells(o.type.garage ?? 'GARIS', s1 - s0, zb2 - za, top, rows)) {
      const th = c.k === 'GLASS' ? 0.008 : c.k === 'BASE' ? (o.type.garage === 'POLOS' ? 0.04 : 0.028) : 0.044;
      box(c.k === 'GLASS' ? 'GLASS' : 'LEAF', s0 + c.x0, s0 + c.x1, za + c.z0, za + c.z1, th, off, anim);
    }
  };
  const garageTrack = (v: string) => {
    const [la, lb, zTop] = [a + KUSEN, b - KUSEN, zt - KUSEN];
    const [cx, W] = [(la + lb) / 2, lb - la];
    const unit = (A: Pt, B: Pt): Pt => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      return [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    };
    const n = unit(P(cx), P(cx, sd));
    const w = unit(P(la), P(lb));
    const steel = (p0: Pt, p1: Pt, th: number, z1: number, z2: number) => add({ kind: 'FRAME', floor: f, wallKey: wk, low: false, op, color: '#94a3b8', solid: { type: 'box', p0, p1, t: th, z0: z0 + z1, z1: z0 + z2 } });
    if (v === 'TILT' || v === 'CANOPY') {
      const off = sd * (Math.min(t, 0.12) / 2 - 0.025);
      const h = zTop - zb;
      const c = P(cx, off);
      const out = v === 'CANOPY' ? h * CANOPY_OUT : 0;
      whole = [la + 0.004, lb - 0.004, zb + 0.005, zTop - 0.004];
      garagePanel(la + 0.004, lb - 0.004, zb + 0.005, zTop - 0.004, off, { mode: 'TILT', px: c[0], py: c[1], pz: z0 + (zb + zTop) / 2, nx: n[0], ny: n[1], h, out }, true);
      // Rel mendatar di kedua tepi, setinggi ambang atas.
      for (const s of [la - 0.03, lb + 0.03]) steel(P(s, sd * (t / 2)), P(s, sd * (t / 2 + h - out)), 0.03, zTop - 0.02, zTop + 0.03);
      return;
    }
    const off = sd * (t / 2 + 0.035);
    const [s0, s1] = [la - 0.035, lb + 0.035];
    const zMax = zTop + 0.035;
    const h = zMax - zb;
    whole = [s0, s1, zb, zMax];
    if (v === 'ROLLING') {
      const m = slatsOf(h);
      const c = P(cx, off);
      for (let i = 0; i < m; i++) {
        const [za, zc] = [zb + (h * i) / m, zb + (h * (i + 1)) / m];
        const mid = (za + zc) / 2;
        box('LEAF', s0, s1, za + 0.003, zc - 0.003, i % 2 ? 0.02 : 0.026, off, { mode: 'ROLL', px: c[0], py: c[1], pz: z0 + mid, k: Math.max(0.02, zMax + 0.1 - mid), d: h });
      }
      box('FRAME', s0 - 0.05, s1 + 0.05, zMax, zMax + 0.32, 0.32, sd * (t / 2 + 0.165));
      for (const s of [s0 - 0.02, s1 + 0.02]) steel(P(s - 0.02, off), P(s + 0.02, off), 0.05, zb, zMax);
      return;
    }
    const R = TRACK_R;
    if (v === 'SECT_SIDE') {
      const k = dv?.low ?? true ? -1 : 1;
      const m = sectionsOf(s1 - s0);
      const pw = (s1 - s0) / m;
      const end = k < 0 ? s0 : s1;
      for (let i = 0; i < m; i++) {
        const [p0, p1] = [s0 + pw * i, s0 + pw * (i + 1)];
        const c = P((p0 + p1) / 2, off);
        garagePanel(p0 + 0.002, p1 - 0.002, zb + 0.01, zMax, off, { mode: 'TRACK', px: c[0], py: c[1], pz: z0 + (zb + zMax) / 2, dx: w[0] * k, dy: w[1] * k, dz: 0, nx: n[0], ny: n[1], k: Math.abs(end - (p0 + p1) / 2), r: R, d: s1 - s0 + 0.05 }, true);
      }
      steel(P(s0, off), P(s1, off), 0.05, zMax, zMax + 0.05);
      const e = end + k * R;
      for (const [q0, q1] of [[0, 45], [45, 90]].map((x) => x.map((g) => (g * Math.PI) / 180)))
        steel(P(end + k * R * Math.sin(q0), off + sd * R * (1 - Math.cos(q0))), P(end + k * R * Math.sin(q1), off + sd * R * (1 - Math.cos(q1))), 0.05, zMax, zMax + 0.05);
      steel(P(e, off + sd * R), P(e, off + sd * (W + 0.05)), 0.05, zMax, zMax + 0.05);
      return;
    }
    const m = sectionsOf(h);
    for (let i = 0; i < m; i++) {
      const [za, zc] = [zb + (h * i) / m, zb + (h * (i + 1)) / m];
      const mid = (za + zc) / 2;
      const c = P(cx, off);
      garagePanel(s0, s1, za + 0.002, zc - 0.002, off, { mode: 'TRACK', px: c[0], py: c[1], pz: z0 + mid, dx: 0, dy: 0, dz: 1, nx: n[0], ny: n[1], k: Math.max(0, zMax - mid), r: R, d: h + 0.08 }, i === m - 1, 1);
    }
    for (const s of [s0 - 0.025, s1 + 0.025]) {
      steel(P(s - 0.02, off), P(s + 0.02, off), 0.05, zb, zMax);
      // Belokan rel didekati empat potong tegak kecil.
      for (let i = 0; i < 4; i++) {
        const [q0, q1] = [(i * Math.PI) / 8, ((i + 1) * Math.PI) / 8];
        steel(P(s, off + sd * R * (1 - Math.cos(q0))), P(s, off + sd * R * (1 - Math.cos(q1)) + sd * 0.02), 0.03, zMax + R * Math.sin(q0), zMax + R * Math.sin(q1) + 0.02);
      }
      steel(P(s, off + sd * R), P(s, off + sd * (R + h)), 0.03, zMax + R - 0.02, zMax + R + 0.02);
    }
  };
  // Revisi 3D 17 Des: animasi buka pintu — putar 90° di engsel ke sisi bukaan, atau geser sejajar dinding.
  const sd = dv?.side ?? 1;
  const u = ((A: Pt, B: Pt): Pt => [B[0] - A[0], B[1] - A[1]])(P(0), P(1));
  const rot = (hs: number, fs: number, off: number, side: number = sd, angAbs = Math.PI / 2): DoorAnim => {
    const H = P(hs, off);
    const v: Pt = [(fs - hs) * u[0], (fs - hs) * u[1]];
    const n = ((A: Pt, B: Pt): Pt => [(B[0] - A[0]) * side, (B[1] - A[1]) * side])(P(0), P(0, 1));
    return { mode: 'ROT', px: H[0], py: H[1], ang: (v[0] * n[1] - v[1] * n[0] >= 0 ? 1 : -1) * angAbs };
  };
  /** Sepasang daun lipat: engsel di hs, sambungan di ms, ujung rel di es. */
  const fold = (hs: number, ms: number, off: number, side: number = sd): [DoorAnim, DoorAnim] => {
    const r1 = rot(hs, ms, off, side, (80 * Math.PI) / 180) as Extract<DoorAnim, { mode: 'ROT' }>;
    const q = P(ms, off);
    return [r1, { mode: 'FOLD', px: r1.px, py: r1.py, ang: r1.ang, qx: q[0], qy: q[1] }];
  };
  const slide = (d: number): DoorAnim => ({ mode: 'SLIDE', dx: u[0] * d, dy: u[1] * d });
  const { a, b } = o;
  /** 28 Des: pagar/gerbang dari Desainer Panel (susunannya dilihat dari luar). */
  const panelGate = (hz: number, lowS: boolean) => {
    const v = o.type.door_variant;
    const design = o.type.panel!;
    const spans = leafSpans(o.type);
    const into = dv?.into ?? 1;
    const hung = v === 'SLIDING' || v === 'BARN';
    // Daun geser berjalan di belakang dinding dan menumpang 5 cm di kedua tepi; di sisi tanpa dinding selebar bukaannya.
    const lap = hung && !wk.includes('|gate|') ? 0.05 : 0;
    const [ga, gb] = [a - lap, b + lap];
    const W = gb - ga;
    const fd = Number(design.frame.d) || 0.04;
    const side = v === 'BARN' ? sd : into;
    const off = hung ? side * (t / 2 + fd / 2 + 0.015) : 0;
    const S = (x: number) => (outLeft ? ga + x : gb - x);
    const [lift, top] = [Math.min(0.02, hz / 20), v === 'BARN' ? 0.05 : 0];
    const H = hz - lift - top;
    const put = (k: Kind3, p: { x0: number; x1: number; z0: number; z1: number; th: number }, extra: Partial<Item3>, anim?: DoorAnim) =>
      add({ kind: k, floor: f, wallKey: wk, low: false, op, ...extra, ...(anim ? { anim } : {}), solid: { type: 'box', p0: P(Math.min(S(p.x0), S(p.x1)), off), p1: P(Math.max(S(p.x0), S(p.x1)), off), t: p.th, z0: z0 + lift + p.z0, z1: z0 + lift + p.z1 } });
    const m = cutAt(ga, gb);
    for (const [u0, u1] of spans) {
      const [e0, e1] = [S(W * u0), S(W * u1)];
      const [s0, s1] = [Math.min(e0, e1), Math.max(e0, e1)];
      const low = (s0 + s1) / 2 < m;
      let anim: DoorAnim | undefined;
      if (hung) anim = slide((lowS ? -1 : 1) * W);
      else if (v === 'SWING' || v === 'PIVOT') anim = lowS ? rot(a, b, 0) : rot(b, a, 0);
      else if (v === 'DOUBLE_SWING') anim = low ? rot(s0, s1, 0) : rot(s1, s0, 0);
      else if (v === 'BIFOLD') {
        const w = (low ? m - a : b - m) / 2;
        const [a1, a2] = low ? fold(a, a + w, 0) : fold(b, b - w, 0);
        anim = (low ? s0 - a : b - s1) < w / 2 ? a1 : a2;
      }
      for (const p of panelParts(design, W, H, u0, u1)) {
        // Celah 3 mm antar daun.
        const q = mapX(p, (x) => (u0 > 0 && x <= W * u0 + 1e-4 ? x + 0.003 : u1 < 1 && x >= W * u1 - 1e-4 ? x - 0.003 : x));
        if (p.cuts || p.poly || p.holes) putCuts(q, S, z0 + lift, off, { kind: 'FENCE', floor: f, wallKey: wk, low: false, op, ...(anim ? { anim } : {}) });
        else if (p.k === 'GLASS') put('GLASS', q, p.frost ? { color: '#e3eaec' } : {}, anim);
        else put('FENCE', q, { sub: 'PANEL', color: p.color, mat: p.mat === 'WPC' ? 'KAYU' : p.mat }, anim);
      }
    }
    if (!hung) return;
    // Rel sepanjang bukaan + jalur gesernya. Tanpa `op` supaya tidak ikut ke detail gambar kerja pagarnya.
    const [r0, r1] = lowS ? [ga - W, gb] : [ga, gb + W];
    const [rz, rh] = v === 'BARN' ? [hz - 0.045, 0.045] : [0, 0.015];
    add({ kind: 'FENCE', floor: f, wallKey: wk, low: false, color: '#8b9097', mat: 'BESI', solid: { type: 'box', p0: P(r0, off), p1: P(r1, off), t: 0.03, z0: z0 + rz, z1: z0 + rz + rh } });
  };
  if (kind === 'PAGAR') {
    // QA 18 Des: pagar di bolongan dinding = pintu pagar beranimasi (default dua daun ayun; Geser / Swing bila dipilih).
    const hz = Math.min(zt + (o.sink ?? 0), num(o.type.height, 1.2));
    const withAnim = (anim?: DoorAnim): Add => (it) => add({ ...it, op, ...(anim ? { anim } : {}) });
    const gv = o.type.door_variant || 'DOUBLE_SWING';
    const lowS = dv?.low ?? true;
    if (isPanel(o.type)) {
      panelGate(hz, lowS);
      return;
    }
    const fk = look.mat === 'KAYU' ? 'PAGAR_KAYU' : 'PAGAR_BESI';
    const wa = (anim?: DoorAnim): Add => {
      const w0 = withAnim(anim);
      return (it) => w0({ ...it, ...(look.color ? { color: look.color } : {}), ...(look.mat ? { mat: look.mat } : {}) });
    };
    if (gv === 'SLIDING' || gv === 'BARN') fenceSpan(fk, P(a), P(b), z0, hz, f, wk, false, wa(slide((lowS ? -1 : 1) * (b - a) * 0.95)));
    else if (gv === 'SWING' || gv === 'PIVOT') fenceSpan(fk, P(a), P(b), z0, hz, f, wk, false, wa(lowS ? rot(a, b, 0) : rot(b, a, 0)));
    else if (gv === 'BIFOLD') {
      const m = cutAt(a, b);
      for (const [h, k, p] of [[a, 1, (m - a) / 2], [b, -1, (b - m) / 2]] as const) {
        const [a1, a2] = fold(h, h + k * p, 0);
        fenceSpan(fk, P(h), P(h + k * (p - 0.004)), z0, hz, f, wk, false, wa(a1));
        fenceSpan(fk, P(h + k * (p + 0.004)), P(h + k * (2 * p - 0.004)), z0, hz, f, wk, false, wa(a2));
      }
    } else {
      const m = cutAt(a, b);
      fenceSpan(fk, P(a), P(m - 0.005), z0, hz, f, wk, false, wa(rot(a, m, 0)));
      fenceSpan(fk, P(m + 0.005), P(b), z0, hz, f, wk, false, wa(rot(b, m, 0)));
    }
    return;
  }
  if (kind === 'ROSTER') {
    // Roster: kisi-kisi blok di bolongan.
    const step = 0.2;
    const nx = Math.max(1, Math.round((b - a) / step));
    const nz = Math.max(1, Math.round((zt - zb) / step));
    for (let i = 0; i <= nx; i++) {
      const s = a + ((b - a) * i) / nx;
      box('FENCE', Math.max(a, s - 0.015), Math.min(b, s + 0.015), zb, zt, t * 0.9);
    }
    for (let j = 0; j <= nz; j++) {
      const z = zb + ((zt - zb) * j) / nz;
      box('FENCE', a, b, Math.max(zb, z - 0.015), Math.min(zt, z + 0.015), t * 0.9);
    }
    return;
  }
  const K = KUSEN;
  const fd = Math.min(t, 0.12);
  if (b - a < 2 * K + 0.05) return;
  // Kusen: tiang kiri/kanan, ambang atas (& bawah untuk jendela).
  box('FRAME', a, a + K, zb, zt, fd);
  box('FRAME', b - K, b, zb, zt, fd);
  box('FRAME', a + K, b - K, zt - K, zt, fd);
  const win = kind === 'JENDELA';
  if (win) box('FRAME', a + K, b - K, zb, zb + K, fd);
  const la = a + K;
  const lb = b - K;
  const lz0 = win ? zb + K : zb;
  const lz1 = zt - K;
  if (!win) {
    const v = o.type.door_variant || (o.type.garage ? 'SECTIONAL' : 'SWING');
    const th = design ? Math.max(0.03, Math.min(0.1, num(design.frame.d, 0.04))) : 0.04;
    if (isGarage(o.type) && isTrack(v)) {
      garageTrack(v);
      return;
    }
    /**
     * Gagang di daun yang tepi bebasnya di `edge` (`dirIn` = arah s menuju engsel). `only` = hanya muka ini yang menonjol
     * (daun geser menempel ke daun / dinding di sebelahnya), muka lainnya pelat tanam.
     */
    const handle = (edge: number, dirIn: 1 | -1, w: number, tl: number, off: number, anim?: DoorAnim, only?: number, h1 = lz1) => {
      if (!o.handle) return;
      const back = o.type.mat === 'ALUMINIUM' && !design ? 0.035 : design ? Math.max(0.03, Math.min(0.06, num(design.frame.w, 0.12) / 2)) : 0.06;
      const [e0, e1] = [o.a + KUSEN, o.b - KUSEN];
      const poly = design && outlineOf(design.frame.pts, e1 - e0, h1 - lz0);
      // Gagang ikut masuk bila tepi daunnya miring, dan tidak melewati sisi atas yang rendah.
      const fit = poly ? shapeFit(poly, outLeft ? edge - e0 : e1 - edge, (outLeft ? dirIn : -dirIn) as 1 | -1, Math.min(handleH(o.handle), h1 - lz0 - 0.15), back) : null;
      const Q = (d: number, side: 1 | -1, n: number, z: number): P3 => [...P(edge + dirIn * (d + (fit?.shift ?? 0)), off + side * (tl / 2 + n)), z0 + lz0 + z] as P3;
      for (const g of handleParts(o.handle, { Q, w: w - (fit?.shift ?? 0), H: Math.min(h1 - lz0, fit?.top ?? Infinity), back, out: (dv?.into ?? 1) === 1 ? -1 : 1, only: only as 1 | -1 | undefined }))
        add({ kind: 'LEAF', floor: f, wallKey: wk, low: false, op, ...(anim ? { anim } : {}), color: g.color, mat: 'LOGAM', solid: g.solid });
    };
    const smart = o.handle?.kind === 'SMART';
    // Daun ayun rata dengan muka kusen di sisi bukaan; engsel di muka itu.
    const fo = sd * (fd / 2 - th / 2);
    const ho = sd * (fd / 2);
    const lowS = dv?.low ?? true;
    if (v === 'DOUBLE_SWING') {
      const m = cutAt(la, lb);
      doorLeaf(la, m - 0.003, lz0, lz1, th, fo, rot(la, m, ho));
      doorLeaf(m + 0.003, lb, lz0, lz1, th, fo, rot(lb, m, ho));
      // Kunci digital hanya di daun kanan (dilihat dari luar).
      if (!smart || !outLeft) handle(m - 0.003, -1, m - la, th, fo, rot(la, m, ho));
      if (!smart || outLeft) handle(m + 0.003, 1, lb - m, th, fo, rot(lb, m, ho));
    } else if (v === 'BIFOLD') {
      // Empat daun: tiap pasang melipat ke kusennya sendiri di sisi bukaan.
      const m = cutAt(la, lb);
      const g = 0.002;
      for (const [h, k, p] of [[la, 1, (m - la) / 2], [lb, -1, (lb - m) / 2]] as const) {
        const [a1, a2] = fold(h, h + k * p, 0);
        const at = (i: number, e: number) => h + k * (i * p + e);
        const leaf = (s0: number, s1: number, an: DoorAnim) => doorLeaf(Math.min(s0, s1), Math.max(s0, s1), lz0, lz1, 0.035, 0, an);
        leaf(at(0, g), at(1, -g), a1);
        leaf(at(1, g), at(2, -g), a2);
        if (!smart || (k === 1) !== outLeft) handle(at(2, -g), -k as 1 | -1, p, 0.035, 0, a2);
      }
    } else if (v === 'SLIDING') {
      // Dua panel di rel berbeda; panel di ujung yang berlawanan arah geser bergerak menumpuk panel lainnya.
      const m = cutAt(la, lb);
      const lap = SLIDE_LAP * (lb - la);
      const so = design ? th / 2 + 0.003 : 0.022;
      doorLeaf(la, m + lap, lz0, lz1, 0.03, -so, lowS ? undefined : slide(lb - m - lap));
      doorLeaf(m - lap, lb, lz0, lz1, 0.03, so, lowS ? slide(-(m - lap - la)) : undefined);
      const ts = design ? th : 0.03;
      if (lowS) handle(lb, -1, lb - m, ts, so, slide(-(m - lap - la)), 1);
      else handle(la, 1, m - la, ts, -so, slide(lb - m - lap), -1);
    } else if (v === 'BARN') {
      // Daun barn menggantung di muka dinding sisi bukaan, digeser selebar daun.
      const d = lb - la + 0.1;
      doorLeaf(la - 0.05, lb + 0.05, lz0, lz1 + 0.03, th, sd * (t / 2 + 0.01 + th / 2), slide(lowS ? -d : d));
      handle(lowS ? lb + 0.05 : la - 0.05, lowS ? -1 : 1, d, th, sd * (t / 2 + 0.01 + th / 2), slide(lowS ? -d : d), sd);
    } else {
      doorLeaf(la, lb, lz0, lz1, th, fo, lowS ? rot(la, lb, ho) : rot(lb, la, ho));
      handle(lowS ? lb : la, lowS ? -1 : 1, lb - la, th, fo, lowS ? rot(la, lb, ho) : rot(lb, la, ho));
    }
    return;
  }
  const axis = (s: number, off: number, z: number, side: number, below: boolean, deg: number): DoorAnim => {
    const H = P(s, off);
    const L = Math.hypot(u[0], u[1]) || 1;
    const [ax, ay] = [u[0] / L, u[1] / L];
    const nOut = ((A: Pt, B: Pt): Pt => [(B[0] - A[0]) * side, (B[1] - A[1]) * side])(P(0), P(0, 1));
    // putar +θ di sumbu a: titik di bawah engsel bergerak ke arah a × (0,0,−1) = (−ay, ax); di atas engsel sebaliknya
    const sg = (-ay * nOut[0] + ax * nOut[1] >= 0 ? 1 : -1) * (below ? 1 : -1);
    return { mode: 'AXIS', px: H[0], py: H[1], pz: z0 + z, ax, ay, ang: (sg * deg * Math.PI) / 180 };
  };
  if (isCustom(o.type)) {
    // 28 Des: jendela kustom; susunan kacanya dibaca dari dalam ruangan (kiri = kiri orang di dalam).
    const into = dv?.into ?? 1;
    const aLeft = leftAtA(o, u, P, into);
    const S = (x: number) => (aLeft ? la + x : lb - x);
    const { rects, joints } = paneLayout(o.type, lb - la, lz1 - lz0);
    const M = MULLION;
    for (const j of joints)
      if (j.d === 'X') box('FRAME', S(j.at) - M, S(j.at) + M, lz0 + j.from, lz0 + j.to, fd - 0.004);
      else box('FRAME', Math.min(S(j.from), S(j.to)), Math.max(S(j.from), S(j.to)), lz0 + j.at - M, lz0 + j.at + M, fd - 0.002);
    const sash = (s0: number, s1: number, za: number, zc: number, off: number, an?: DoorAnim, bw = 0.04) => {
      const b1 = Math.min(bw, (s1 - s0) / 4, (zc - za) / 4);
      if (b1 > 0.004) {
        box('LEAF', s0, s0 + b1, za, zc, 0.03, off, an);
        box('LEAF', s1 - b1, s1, za, zc, 0.03, off, an);
        box('LEAF', s0 + b1, s1 - b1, za, za + b1, 0.03, off, an);
        box('LEAF', s0 + b1, s1 - b1, zc - b1, zc, 0.03, off, an);
      }
      box('GLASS', s0 + b1, s1 - b1, za + b1, zc - b1, 0.008, off, an);
    };
    for (const q of rects) {
      const [e0, e1] = [S(q.x0 + q.in[0]), S(q.x1 - q.in[1])];
      let [s0, s1] = [Math.min(e0, e1), Math.max(e0, e1)];
      const [za, zc] = [lz0 + q.z0 + q.in[2], lz0 + q.z1 - q.in[3]];
      const side = q.p.dir === 'IN' ? into : -into;
      const low = (q.p.hand !== 'RIGHT') === aLeft;
      const h = side * (fd / 2);
      const m = (s0 + s1) / 2;
      if (q.v === 'MATI' && q.rail == null) sash(s0, s1, za, zc, 0, undefined, 0.012);
      else if (q.v === 'GESER' || q.rail != null) {
        const off = into * (q.rail ? 0.022 : -0.022);
        // Daun geser menumpang 3 cm ke kaca sebelahnya supaya tertutup rapat.
        if (q.v === 'GESER') {
          if (low ? s0 > la + 0.01 : false) s0 -= 0.03;
          if (!low && s1 < lb - 0.01) s1 += 0.03;
        }
        const d = (q.run ?? 0) * (low ? -1 : 1);
        sash(s0, s1, za, zc, off, q.v === 'GESER' && d ? slide(d) : undefined);
      } else if (q.v === 'SWING') sash(s0, s1, za, zc, 0, low ? rot(s0, s1, h, side, (80 * Math.PI) / 180) : rot(s1, s0, h, side, (80 * Math.PI) / 180));
      else if (q.v === 'ATAS') sash(s0, s1, za, zc, 0, axis(m, h, zc, side, true, 35));
      else if (q.v === 'BAWAH') sash(s0, s1, za, zc, 0, axis(m, h, za, side, false, 30));
      else if (q.v === 'POROS_V') sash(s0, s1, za, zc, 0, rot(m, s1, 0, side, (75 * Math.PI) / 180));
      else if (q.v === 'POROS_H') sash(s0, s1, za, zc, 0, axis(m, 0, (za + zc) / 2, side, true, 50));
      else {
        const [hs, es] = low ? [s0, s1] : [s1, s0];
        const [a1, a2] = fold(hs, m, 0, side);
        sash(Math.min(hs, m), Math.max(hs, m), za, zc, 0, a1);
        sash(Math.min(m, es), Math.max(m, es), za, zc, 0, a2);
      }
    }
    return;
  }
  // Jendela: daun (rangka + kaca) sebanyak jumlah daun.
  const nLeaf = Math.max(1, Math.min(6, Math.round(Number(o.type.leaf_count) || (o.type.window_variant === 'DOUBLE_SWING' ? 2 : 1))));
  const bar = 0.04;
  // QA 18 Des: animasi jendela — Swing horizontal / Double swing: daun berputar di engsel samping (ke luar);
  // Swing vertikal (top-hung): daun berputar di engsel atas, bawah terdorong ke luar. Standar = mati (tanpa animasi).
  const wv = o.type.window_variant || 'STANDARD';
  const into = o.dir === 'OUT' ? -sd : sd;
  const wside = o.dir === 'IN' ? into : -into;
  const ho = wside * (fd / 2);
  for (let i = 0; i < nLeaf; i++) {
    const s0 = la + ((lb - la) * i) / nLeaf;
    const s1 = la + ((lb - la) * (i + 1)) / nLeaf;
    let an: DoorAnim | undefined;
    if (wv === 'SWING_H' || wv === 'DOUBLE_SWING') {
      const leftHinge = nLeaf === 1 ? dv?.low ?? true : i < nLeaf / 2;
      an = leftHinge ? rot(s0, s1, ho, wside, (Math.PI * 80) / 180) : rot(s1, s0, ho, wside, (Math.PI * 80) / 180);
    } else if (wv === 'SWING_V') {
      const H = P((s0 + s1) / 2, ho);
      const L = Math.hypot(u[0], u[1]) || 1;
      const ax = u[0] / L;
      const ay = u[1] / L;
      const nOut = ((A: Pt, B: Pt): Pt => [(B[0] - A[0]) * wside, (B[1] - A[1]) * wside])(P(0), P(0, 1));
      // putar +θ di sumbu a: titik di bawah engsel bergerak ke arah a × (0,0,−1) = (−ay, ax)
      const sg = -ay * nOut[0] + ax * nOut[1] >= 0 ? 1 : -1;
      an = { mode: 'AXIS', px: H[0], py: H[1], pz: z0 + lz1, ax, ay, ang: sg * (Math.PI * 35) / 180 };
    }
    box('LEAF', s0, s0 + bar, lz0, lz1, bar, 0, an);
    box('LEAF', s1 - bar, s1, lz0, lz1, bar, 0, an);
    box('LEAF', s0 + bar, s1 - bar, lz0, lz0 + bar, bar, 0, an);
    box('LEAF', s0 + bar, s1 - bar, lz1 - bar, lz1, bar, 0, an);
    box('GLASS', s0 + bar, s1 - bar, lz0 + bar, lz1 - bar, 0.008, 0, an);
  }
}

/** Finishing tepi: parapet (pejal), kaca (panel + tutup atas), railing besi (tiang + pipa atas/tengah/bawah). */
function railParts(kind: string, A: Pt, B: Pt, z: number, h: number, pw: number, f: number, wk: string, low: boolean, add: Add) {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (L < 0.02) return;
  const ux = (B[0] - A[0]) / L;
  const uy = (B[1] - A[1]) / L;
  const at = (s: number): Pt => [A[0] + ux * s, A[1] + uy * s];
  const it = (k: Kind3, solid: Solid3) => add({ kind: k, floor: f, wallKey: wk, low, solid });
  if (kind === 'PARAPET') {
    // Revisi 20 Des: tandai parapet (dinding bata) supaya mode Realistis/Dicat memakai plester, bukan logam railing.
    add({ kind: 'RAIL', sub: 'PARAPET', floor: f, wallKey: wk, low, solid: { type: 'box', p0: A, p1: B, t: pw, z0: z, z1: z + h } });
    return;
  }
  if (kind === 'KACA') {
    it('GLASS', { type: 'box', p0: A, p1: B, t: 0.012, z0: z + 0.05, z1: z + h - 0.04 });
    it('RAIL', { type: 'box', p0: A, p1: B, t: 0.04, z0: z + h - 0.04, z1: z + h });
    it('RAIL', { type: 'box', p0: A, p1: B, t: 0.04, z0: z, z1: z + 0.05 });
    return;
  }
  const n = Math.max(1, Math.ceil(L / 1.2));
  const ang = (Math.atan2(uy, ux) * 180) / Math.PI;
  for (let i = 0; i <= n; i++) {
    const p = at((L * i) / n);
    it('RAIL', { type: 'obox', x: p[0], y: p[1], w: 0.04, l: 0.04, rot: ang, z0: z, z1: z + h });
  }
  it('RAIL', { type: 'box', p0: A, p1: B, t: 0.05, z0: z + h - 0.05, z1: z + h });
  if (h > 0.5) it('RAIL', { type: 'box', p0: A, p1: B, t: 0.025, z0: z + h * 0.5 - 0.0125, z1: z + h * 0.5 + 0.0125 });
  it('RAIL', { type: 'box', p0: A, p1: B, t: 0.025, z0: z + 0.08, z1: z + 0.105 });
}

/** Pagar bebas: dinding pejal / roster (tebal 12 cm) atau pagar besi (tiang tiap 2 m, jeruji tiap 12 cm). */
/** Revisi 20 Des: tampilan bukaan per tipe — material & warna efektif (aluminium hanya hitam/putih). */
export function openingLook(t: Pick<RabOpeningType, 'mat' | 'color' | 'leaf_color'> & { kind?: string }, leaf = false): Pick<RabOpeningType, 'mat' | 'color'> {
  const hex = (v?: string) => (v && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : undefined);
  const mat = t.mat;
  // 28 Des: daun boleh berwarna lain; kosong = ikut kusen.
  const own = (leaf && hex(t.leaf_color)) || hex(t.color);
  if (mat === 'ALUMINIUM') return { mat, color: own === ALU_WHITE ? ALU_WHITE : ALU_BLACK };
  if (mat === 'KAYU') return { mat, color: own || (t.kind === 'PAGAR' ? '#8a6446' : undefined) };
  return { mat, color: own };
}
export const ALU_BLACK = '#1f2937';
export const ALU_WHITE = '#f8fafc';

/** z = kaki pagar di A; rise = selisih tinggi kaki di B (pagar miring mengikuti lantai: tiang tetap tegak, palang sejajar lantai). */
function fenceSpan(kind: string, A: Pt, B: Pt, z: number, h: number, f: number, wk: string, low: boolean, add: Add, rise = 0) {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (L < 0.02) return;
  const it = (solid0: Solid3) => {
    let solid = solid0;
    if (Math.abs(rise) > 0.002 && solid.type === 'obox') {
      const dz = (rise * ((solid.x - A[0]) * (B[0] - A[0]) + (solid.y - A[1]) * (B[1] - A[1]))) / (L * L);
      solid = { ...solid, z0: solid.z0 + dz, z1: solid.z1 + dz };
    } else if (Math.abs(rise) > 0.002 && solid.type === 'box') {
      const n: Pt = [(-(B[1] - A[1]) / L) * (solid.t / 2), ((B[0] - A[0]) / L) * (solid.t / 2)];
      const quad = (za: number): SP3[] => [[A[0] + n[0], A[1] + n[1], za], [B[0] + n[0], B[1] + n[1], za + rise], [B[0] - n[0], B[1] - n[1], za + rise], [A[0] - n[0], A[1] - n[1], za]];
      solid = { type: 'hexa', bot: quad(solid.z0), top: quad(solid.z1) };
    }
    add({ kind: 'FENCE', floor: f, wallKey: wk, low, solid });
  };
  if (kind === 'PAGAR_KAYU') {
    // Revisi 20 Des: pagar kayu — tiang, dua balok melintang & papan tegak 9 cm berjarak 3 cm.
    const ux = (B[0] - A[0]) / L;
    const uy = (B[1] - A[1]) / L;
    const ang = (Math.atan2(uy, ux) * 180) / Math.PI;
    const posts = Math.max(1, Math.ceil(L / 2));
    for (let i = 0; i <= posts; i++) {
      const s = (L * i) / posts;
      it({ type: 'obox', x: A[0] + ux * s, y: A[1] + uy * s, w: 0.08, l: 0.08, rot: ang, z0: z, z1: z + h });
    }
    it({ type: 'box', p0: A, p1: B, t: 0.04, z0: z + h - 0.25, z1: z + h - 0.18 });
    it({ type: 'box', p0: A, p1: B, t: 0.04, z0: z + 0.15, z1: z + 0.22 });
    const n = Math.max(1, Math.floor(L / 0.12));
    const w = Math.min(0.09, L / n - 0.01);
    for (let i = 0; i < n; i++) {
      const s = (L * (i + 0.5)) / n;
      it({ type: 'obox', x: A[0] + ux * s, y: A[1] + uy * s, w, l: 0.02, rot: ang, z0: z + 0.05, z1: z + h - 0.02 });
    }
    return;
  }
  if (kind !== 'PAGAR_BESI') {
    it({ type: 'box', p0: A, p1: B, t: 0.12, z0: z, z1: z + h });
    return;
  }
  const ux = (B[0] - A[0]) / L;
  const uy = (B[1] - A[1]) / L;
  const ang = (Math.atan2(uy, ux) * 180) / Math.PI;
  const posts = Math.max(1, Math.ceil(L / 2));
  for (let i = 0; i <= posts; i++) {
    const s = (L * i) / posts;
    it({ type: 'obox', x: A[0] + ux * s, y: A[1] + uy * s, w: 0.06, l: 0.06, rot: ang, z0: z, z1: z + h });
  }
  it({ type: 'box', p0: A, p1: B, t: 0.04, z0: z + h - 0.04, z1: z + h });
  it({ type: 'box', p0: A, p1: B, t: 0.04, z0: z + 0.08, z1: z + 0.12 });
  const bars = Math.min(400, Math.floor(L / 0.12));
  for (let i = 1; i < bars; i++) {
    const s = (L * i) / bars;
    it({ type: 'obox', x: A[0] + ux * s, y: A[1] + uy * s, w: 0.015, l: 0.015, rot: ang, z0: z + 0.12, z1: z + h - 0.04 });
  }
}
const fenceParts = fenceSpan;

/** Update 22 Des: warna kain kasur & sofa. */
const KAIN = { sandaran: '#d3c5ae', sprei: '#f7f5f0', selimut: '#b3c4d1', bantal: '#ffffff', sofa: '#cdc9be', bantalan: '#dcd8cd' };

/** Furnitur & perlengkapan sanitasi sebagai massa sederhana (tinggi umum per jenis). */
function furnParts(fu: RabFurniture, z0: number, f: number, add0: Add) {
  const { w, l } = furnSize(fu);
  const rot = Number(fu.rot) || 0;
  let part = 0;
  const add: Add = (x) => add0({ ...x, furn: { id: fu.id, kind: fu.kind, x: fu.x, y: fu.y, rot, w, l, z0, part: part++ } });
  const it = (u: number, v: number, ww: number, ll: number, za: number, zb: number) => add({ kind: 'FURN', floor: f, solid: oboxAt(fu.x, fu.y, rot, u, v, ww, ll, z0 + za, z0 + zb) });
  const soft = (u: number, v: number, ww: number, ll: number, za: number, zb: number, round: number, color: string) =>
    add({ kind: 'FURN', floor: f, mat: 'KAIN', color, solid: { ...(oboxAt(fu.x, fu.y, rot, u, v, ww, ll, z0 + za, z0 + zb) as Extract<Solid3, { type: 'obox' }>), round } });
  switch (fu.kind) {
    case 'KASUR_110':
    case 'KASUR_120':
    case 'KASUR_180': {
      // Update 22 Des: kasur berkain — divan, kasur, selimut, bantal & sandaran kepala (tepi membulat di Realistis).
      const hb = 0.08;
      soft(0, -l / 2 + hb / 2, w, hb, 0, 1.0, 0.035, KAIN.sandaran);
      soft(0, hb / 2, w - 0.02, l - hb, 0.04, 0.26, 0.03, KAIN.sandaran);
      soft(0, hb / 2, w, l - hb, 0.26, 0.48, 0.06, KAIN.sprei);
      soft(0, 0.3, w + 0.03, l - 0.62, 0.3, 0.505, 0.055, KAIN.selimut);
      const np = w >= 1.5 ? 2 : 1;
      const pw = Math.min(0.7, w / np - 0.1);
      for (let i = 0; i < np; i++) soft(np === 1 ? 0 : (i - 0.5) * (w / 2), -l / 2 + hb + 0.24, pw, 0.4, 0.46, 0.6, 0.065, KAIN.bantal);
      return;
    }
    case 'SOFA_1':
    case 'SOFA_PANJANG': {
      // Update 22 Des: sofa berkain — rangka, sandaran, lengan & bantalan duduk/punggung per tempat duduk.
      const arm = Math.min(0.17, w / 5);
      const back = 0.18;
      const n = fu.kind === 'SOFA_1' ? 1 : Math.max(2, Math.round((w - 2 * arm) / 0.65));
      const cw = (w - 2 * arm) / n;
      soft(0, 0.02, w - 0.04, l - 0.08, 0.06, 0.3, 0.03, KAIN.sofa);
      soft(0, -l / 2 + back / 2, w - 0.02, back, 0.06, 0.8, 0.06, KAIN.sofa);
      for (const sg of [-1, 1]) soft(sg * (w / 2 - arm / 2), 0.02, arm, l - 0.04, 0.06, 0.6, 0.06, KAIN.sofa);
      for (let i = 0; i < n; i++) {
        const u = -w / 2 + arm + cw * (i + 0.5);
        soft(u, back / 2 + 0.01, cw - 0.01, l - back - 0.04, 0.29, 0.45, 0.05, KAIN.bantalan);
        soft(u, -l / 2 + back + 0.07, cw - 0.03, 0.16, 0.43, 0.78, 0.06, KAIN.bantalan);
      }
      return;
    }
    case 'MEJA_BUNDAR':
      add({ kind: 'FURN', floor: f, solid: { type: 'cyl', x: fu.x, y: fu.y, r: Math.min(w, l) / 2, z0: z0 + 0.72, z1: z0 + 0.75 } });
      add({ kind: 'FURN', floor: f, solid: { type: 'cyl', x: fu.x, y: fu.y, r: 0.05, z0, z1: z0 + 0.72 } });
      return;
    case 'MEJA_PANJANG':
    case 'MEJA_KOTAK':
      it(0, 0, w, l, 0.72, 0.75);
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) it(su * (w / 2 - 0.05), sv * (l / 2 - 0.05), 0.05, 0.05, 0, 0.72);
      return;
    case 'MEJA_BETON': {
      const top = num(fu.h, 0.85);
      it(0, 0, w, l, top - num(fu.t, 0.08), top);
      return;
    }
    case 'DINDING_MEJA':
      it(0, 0, w, l, 0, num(fu.h, 0.85));
      return;
    case 'KOMPOR':
    case 'SINK_DAPUR':
      it(0, 0, w, l, 0, 0.9);
      return;
    case 'WASTAFEL':
      it(0, 0, w, l, 0.7, 0.85);
      return;
    case 'TOWER_AIR': {
      const dim = TOWER_DIM[towerVol(fu)];
      // QA 18 Des: tower air berwarna biru.
      add({ kind: 'FURN', floor: f, color: '#3b82f6', solid: { type: 'cyl', x: fu.x, y: fu.y, r: Math.max(w, l, dim.d) / 2, z0, z1: z0 + dim.h } });
      return;
    }
    default:
      it(0, 0, w, l, 0, 0.8);
  }
}

/** Dua ruas denah berpotongan? */
export function segCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Filter Potong (ala Sims): dinding dipendekkan bila menghalangi pandangan —
 * dinding luar yang menghadap kamera, atau dinding apa pun di antara kamera dan titik yang dilihat.
 */
export function wallCut(w: Wall3, cam: Pt, target: Pt): boolean {
  if (w.out && (w.out[0] !== 0 || w.out[1] !== 0)) {
    const m: Pt = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    if ((cam[0] - m[0]) * w.out[0] + (cam[1] - m[1]) * w.out[1] > 0) return true;
  }
  return segCross(cam, target, w.a, w.b);
}

/**
 * Revisi 3D 17 Des: bukaan di garis lain yang hampir sejajar & berimpit dengan garis dinding L (selisih sudut < 2°,
 * jarak ≤ tol) → bukaan dengan rentang a..b diproyeksikan ke parameter garis L. null bila tidak berimpit.
 */
function projOpening(o: PlacedOpening, L: { o: LineO; c: number; ang: number }, tol: number): PlacedOpening | null {
  const oang = o.o === 'D' ? (o.ang ?? 0) : o.o === 'V' ? 90 : 0;
  const lang = L.o === 'D' ? L.ang : L.o === 'V' ? 90 : 0;
  const d = Math.abs((((oang - lang) % 180) + 180) % 180);
  if (!(d < 2 || d > 178)) return null;
  const A = linePoint(o.o, o.c, o.a, oang);
  const B = linePoint(o.o, o.c, o.b, oang);
  const pa = lineParam(L.o, L.c, A[0], A[1], lang);
  const pb = lineParam(L.o, L.c, B[0], B[1], lang);
  if (Math.abs(pa.off) > tol || Math.abs(pb.off) > tol) return null;
  return { ...o, a: Math.min(pa.t, pb.t), b: Math.max(pa.t, pb.t) };
}

