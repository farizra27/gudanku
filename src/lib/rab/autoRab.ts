/**
 * RaB.Ku Tahap H: saran RAB lengkap otomatis dari Ruangan & Ukuran + denah + struktur.
 *
 * Susunan mengikuti format Excel pengguna (bangunan baru, per jenis pekerjaan):
 * Persiapan · Tanah & Pondasi · Struktur Beton · Dinding · Kusen Pintu & Jendela · Atap · Plafon ·
 * Lantai · Pengecatan · Sanitasi · Listrik.
 *
 * Volume:
 * - ⚡ AUTO  : uraian dikenali Ruangan & Ukuran / Struktur (ikut berubah bila ruangan diubah).
 * - 📐 RUMUS : dihitung sekali dari denah (galian, atap, titik lampu, dsb.) lalu bisa diketik ulang.
 * Harga satuan: dari Master Pekerjaan / RAB lama dengan uraian mirip & satuan sama; kosong bila belum ada.
 */
import { archTotals } from './rabArch';
import { wallBeamTotals } from './rabWallBeam';
import { baseArea, baseOn, exposedBase } from './rabBaseFace';
import { kudaVoid, rooftopQty, TOP_ROOF_LABEL } from './rabRooftop';
import type { MasterMaterialSpec, RabHistoricalImport, RabItemPart, RabOpeningType, RabRowType, RabSiteModel, RabWorkItem, RabWorkMaster } from '@/types/rab';
import { normalizeWorkName } from './rabCalc';
import { normUnit } from './rabCoefficients';
import { sameWallMat, WALL_MAT, wallMatOfSite } from './rabWallMat';
import { coatsOf, samePaintStep, stripCoats, withCoats } from './rabPaintCoats';
import { autoVolumeFor1, openingTypes, roomOpenings, roomQty, siteSummary, unitCount } from './rabRooms';
import { floorKey, floorsOf, layoutSite, roomPolyOf, sunkOpenings } from './rabPlan';
import { isFreeRoom } from './rabGeom';
import { exteriorRows } from './rabExterior';
import { hasPlumbing } from './rabPlumbing';
import { allPlumbingRows, cleanPipeRows } from './rabPipeRab';
import { parentUnitSite, rabUnitMultiplier } from './rabUnitRab';
import { elev0, floorBases, ringDims, roomElev } from './rabElevation';
import { headBeamTotals } from './rabOpenHead';
import { isGarage, isPlainDoor } from './rabGarage';
import { handleRows } from './rabHandleSet';
import { isPanel, panelRows } from './rabPanel';
import { ceilTotals } from './rabCeilLevels';
import { cantTotals } from './rabCantilever';
import { lispTotals } from './rabLisplang';
import { rosterBuy, rosterRows } from './rabRoster';
import { cornerRows } from './rabCornerGlass';
import { lintelTotals, topianTotals } from './rabTopian';
import { SOFFIT_LABEL, soffitOf, stairConcrete, trapQty } from './rabStairSoffit';
import { railingGeom } from './rabStairs';
import { floorToFloor } from './rabStairAuto';
import { avgDepth, hasPeil, peilGalian, peilSideName, RETAIN_LABEL, retainRows, slopeFactor } from './rabPeil';
import { parapetSkip, roofless, structureOf, structureSummary } from './rabStructure';
import { gablePaintFaces } from './rabPaint';
import { parapetFrameQty } from './rabParapetFrame';
import { BAR_STOCK, barName, REBAR_LABEL, kindText, rebarSummary } from './rabRebar';
import { voidBeamQty } from './rabVoidBeam';
import { calcView } from './rabAreaRoom';
import { LAMP_META, lampTotals } from './rabLamp';
import { elecTotals } from './rabElec';
import { LED_PSU_W, ledTotals } from './rabLed';
import { bathTotals } from './rabBath';
import { tankRows } from './rabTank';
import { mezzRows } from './rabMezz';
import { landRows } from './rabLand';
import { decorTotals } from './rabWallDecor';
import { finishTotals } from './rabFinishing';
import { roofMaterialQty } from './rabRoofMaterial';
import { FASCIA_BAR, GUTTER_BAR, roofParts, STEEL_BAR } from './rabRoofFrame';
import { tileQty } from './rabPieceQty';
import { hasFloorTiles, sameTile, tileDetail, tileProducts, tileRef, tileRows } from './rabFloorTile';
import { isByOwner, isLaborOnly, workKey } from './rabWorkKey';
import { hasWallTiles, wallTileRows } from './rabWallTile';
import { extraWallBeton } from './rabExtraWall';
import { furnitureRab, towerRows } from './rabFurniture';

export type VolumeSource = 'AUTO' | 'RUMUS' | 'TETAP';

/** Kunci stabil baris saran (tahan terhadap perubahan angka ukuran di uraian) untuk melacak sinkron RAB. */
export function dwgRefOf(sectionKey: string, name: string): string {
  const stable = name
    .replace(/\(.*?\)/g, '')
    .replace(/\d+\s*[x/]\s*\d+/gi, '')
    .replace(/t=\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return `${sectionKey}|${stable}`;
}

export interface DraftRow {
  /** Kunci stabil (lihat dwgRefOf). */
  ref?: string;
  type: RabRowType;
  name: string;
  unit: string;
  volume: number;
  source: VolumeSource;
  /** Keterangan asal volume (tooltip). */
  explain: string;
  price: number;
  priceFrom: string | null;
  /** Rincian yang diringkas ke baris ini (rabFold.ts). */
  parts?: RabItemPart[];
}

export interface DraftSection {
  key: string;
  title: string;
  rows: DraftRow[];
}

export interface PriceHint {
  price: number;
  from: string;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const f = (v: number) => r2(v).toLocaleString('id-ID', { maximumFractionDigits: 2 });

function tokens(s: string): Set<string> {
  return new Set(normalizeWorkName(s).split(' ').filter((x) => x.length > 1 && !/^\d+$/.test(x)));
}
function similarity(a: string, b: string): number {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((x) => B.has(x) && inter++);
  return inter / (A.size + B.size - inter);
}

const COUNTED = ['bh', 'unit', 'set', 'ls'];

/**
 * Kemiripan dua uraian pekerjaan (0–1). 0 = bukan pekerjaan yang sama (satuan, bahan dinding, ukuran keramik, atau tahap cat berbeda).
 * 31 Des: uraian berpadanan (rabWorkKey.ts) dianggap sama walau katanya berbeda; barang hitungan boleh beda sebutan (bh / unit / set).
 */
export function workMatch(rawA: string, unitA: string, rawB: string, unitB: string): number {
  const ka = workKey(rawA);
  const kb = workKey(rawB);
  if (ka && kb && ka !== kb) return 0;
  const same = !!ka && ka === kb;
  const ua = normUnit(unitA);
  const ub = normUnit(unitB);
  if (ua !== ub && !(same && COUNTED.includes(ua) && COUNTED.includes(ub))) return 0;
  const a = stripCoats(rawA);
  if (!samePaintStep(a, rawB) || !sameWallMat(a, rawB) || !sameTile(a, rawB)) return 0;
  if (normalizeWorkName(rawA) === normalizeWorkName(rawB)) return 1;
  const s = similarity(a, stripCoats(rawB));
  if (same) return 0.95 + s * 0.05;
  return s < (ka || kb ? 0.6 : 0.5) ? 0 : s;
}

/** Tanggal RAB lama untuk urutan "proyek terakhir": tanggal bila ada, kalau tidak tahunnya. */
export const importAt = (i: Pick<RabHistoricalImport, 'rab_date' | 'rab_year'> | undefined, year = 0) => i?.rab_date || String(i?.rab_year || year || '');

/** Harga dari impor Excel RAB lama: padanannya di proyek yang paling baru. */
export function oldPriceFinder(masters: RabWorkMaster[], imports: RabHistoricalImport[]) {
  const files = new Map(imports.map((i) => [i.id, i]));
  const ms = masters
    .filter((m) => m.source_type === 'EXCEL_IMPORT' && Number(m.unit_price) > 0)
    .map((m) => ({ m, at: importAt(files.get(m.import_id || ''), m.reference_year) }));
  return (name: string, unit: string): PriceHint | null => {
    if (isByOwner(name)) return null;
    let best: { s: number; at: string; m: RabWorkMaster } | null = null;
    for (const { m, at } of ms) {
      const s = workMatch(name, unit, m.work_name, m.unit);
      if (!s) continue;
      const exact = s >= 0.95;
      const was = !!best && best.s >= 0.95;
      if (!best || (exact && !was) || (exact === was && (at > best.at || (at === best.at && s > best.s)))) best = { s, at, m };
    }
    if (!best) return null;
    const f = files.get(best.m.import_id || '');
    return { price: Number(best.m.unit_price), from: `${OLD_PRICE}${oldSource(f, best.m)}` };
  };
}

const OLD_PRICE = 'RAB lama: ';
export const oldSource = (f: RabHistoricalImport | undefined, m: Pick<RabWorkMaster, 'work_name' | 'reference_year'>) =>
  `${f?.old_project_name || 'Excel'}${m.reference_year && !f?.old_project_name?.includes(String(m.reference_year)) ? ` (${m.reference_year})` : ''}${isLaborOnly(m.work_name) ? ', ongkos pasang saja' : ''}`;
/** Asal harga RAB lama dari keterangan harga saran; null = harga dari sumber lain. */
export const oldSourceOf = (from: string | null | undefined) => (from?.startsWith(OLD_PRICE) ? from.slice(OLD_PRICE.length) : null);

/**
 * Pencari harga: pekerjaan yang sama di RAB aplikasi, lalu Excel RAB lama dari proyek terakhir, lalu RAB aplikasi yang hanya mirip.
 */
export function makePriceFinder(masters: RabWorkMaster[], items: RabWorkItem[], excludeRabId?: string, imports: RabHistoricalImport[] = []) {
  const ms = masters.filter((m) => m.source_type !== 'EXCEL_IMPORT' && Number(m.unit_price) > 0);
  const its = items.filter((i) => Number(i.unit_price_rab) > 0 && (i.row_type || 'ITEM') === 'ITEM' && i.rab_id !== excludeRabId);
  const old = oldPriceFinder(masters, imports);
  return (name: string, unit: string): PriceHint | null => {
    if (isByOwner(name)) return null;
    let best: { s: number; at: string; hint: PriceHint } | null = null;
    for (const m of ms) {
      const s = workMatch(name, unit, m.work_name, m.unit);
      const at = String(m.reference_year || 0);
      if (s && (!best || s > best.s + 0.05 || (Math.abs(s - best.s) <= 0.05 && at > best.at)))
        best = { s, at, hint: { price: Number(m.unit_price), from: `Master: ${m.work_name} (${m.reference_year})` } };
    }
    if (!best || best.s < 0.8) {
      let bi: { s: number; at: string; it: RabWorkItem } | null = null;
      for (const it of its) {
        const s = workMatch(name, unit, it.work_name, it.unit);
        if (s && (!bi || s > bi.s + 0.05 || (Math.abs(s - bi.s) <= 0.05 && it.updated_at > bi.at))) bi = { s, at: it.updated_at, it };
      }
      if (bi && (!best || bi.s >= 0.8)) best = { s: bi.s, at: '', hint: { price: Number(bi.it.unit_price_rab), from: `RAB lain: ${bi.it.work_name}` } };
    }
    return best && best.s >= 0.8 ? best.hint : (old(name, unit) ?? best?.hint ?? null);
  };
}

export const isWet = (name: string) => /kamar mandi|\bkm\b|wc|toilet/i.test(name);
const isOpen = (name: string) => /balkon|teras|carport|garasi/i.test(name);

/** Susun saran RAB lengkap. */
/** Revisi 16 Des: `specs` = Master Spesifikasi Material (untuk material atap). Kosong = pakai salinan ukuran di rujukan. */
export function buildAutoRab(site: RabSiteModel, priceOf: (name: string, unit: string) => PriceHint | null = () => null, specs?: MasterMaterialSpec[]): DraftSection[] {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const base = buildAutoRab1(site, priceOf, specs);
  const mat = wallMatOfSite(site);
  /** Update 22 Des: jumlah buah bata ditulis di penjelasan (volume tetap m²), setelah unit duplikat ditambahkan. */
  const withPcs = () => {
    const row = base.find((s) => s.key === 'DINDING')?.rows.find((r) => r.name === WALL_MAT[mat].row);
    if (row) row.explain = `${row.explain} · butuh ≈ ${f(Math.ceil(r2(row.volume * WALL_MAT[mat].perM2)))} buah ${WALL_MAT[mat].label.toLowerCase()}`;
    return base;
  };
  // Update 10 Des: unit duplikat ber-RAB → tambah (m − 1) × volume unit asli (baris lumpsum TETAP tidak dikali).
  const m = rabUnitMultiplier(site);
  if (m === 1) return withPcs();
  const par = buildAutoRab1(parentUnitSite(site), priceOf, specs);
  for (const s of base) {
    const ps = par.find((q) => q.key === s.key);
    if (!ps) continue;
    for (const row of s.rows) {
      if (row.type !== 'ITEM' || row.source === 'TETAP') continue;
      const pr = ps.rows.find((q) => q.name === row.name && q.unit === row.unit);
      if (!pr || !(pr.volume > 0)) continue;
      row.volume = r2(row.volume + (m - 1) * pr.volume);
      row.explain = `${row.explain} + ${m - 1} unit duplikat × ${f(pr.volume)}`;
    }
    // Baris yang hanya ada di unit asli (mis. denah unit berbeda tidak punya) tetap diikutkan.
    for (const pr of ps.rows) {
      if (pr.type !== 'ITEM' || pr.source === 'TETAP' || s.rows.some((q) => q.name === pr.name && q.unit === pr.unit)) continue;
      s.rows.push({ ...pr, volume: r2((m - 1) * pr.volume), explain: `${m - 1} unit duplikat × ${f(pr.volume)}` });
    }
  }
  return withPcs();
}

function buildAutoRab1(site: RabSiteModel, priceOf: (name: string, unit: string) => PriceHint | null = () => null, specs?: MasterMaterialSpec[]): DraftSection[] {
  if (!site.rooms.length) return [];
  const S = siteSummary(site);
  const st = structureOf(site);
  const SS = structureSummary(site);
  const floors = floorsOf(site);
  const lowest = floors[0];
  const pos = layoutSite(site);
  const groundRooms = site.rooms.filter((r) => floorKey(r) === lowest);
  const ground = groundRooms.reduce((a, r) => a + roomQty(r, site).LANTAI, 0);
  // Kotak luar lantai dasar (untuk bouwplank & pembersihan).
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  groundRooms.forEach((r) => {
    const rc = pos.get(r.id);
    if (!rc) return;
    if (isFreeRoom(r)) {
      // Tahap 3: ruangan diputar / bersisi miring → kotak pembatas dari titik sudutnya.
      for (const [px, py] of roomPolyOf(r, rc)) {
        x0 = Math.min(x0, px);
        y0 = Math.min(y0, py);
        x1 = Math.max(x1, px);
        y1 = Math.max(y1, py);
      }
      return;
    }
    x0 = Math.min(x0, rc.x);
    y0 = Math.min(y0, rc.y);
    x1 = Math.max(x1, rc.x + rc.w);
    y1 = Math.max(y1, rc.y + rc.h);
  });
  const bw = Number.isFinite(x0) ? x1 - x0 : Math.sqrt(ground);
  const bh = Number.isFinite(y0) ? y1 - y0 : Math.sqrt(ground);
  // Atap: ruangan tanpa dak di atasnya (kecuali balkon/teras terbuka), miring 30° + overstek 60 cm.
  const roofRooms = site.rooms.filter((r) => roofless(site, r, pos) && !/balkon/i.test(r.name));
  const roofPlan = roofRooms.reduce((a, r) => a + (Number(r.length) || 0) * (Number(r.width) || 0), 0);
  const roofTop = site.rooms.filter((r) => floorKey(r) === floors[floors.length - 1]);
  const roofPerim = roofTop.reduce((a, r) => a + roomQty(r, site).KELILING, 0) > 0 ? 2 * (bw + bh) + 4 * 0.6 * 2 : 0;
  const roofArea = roofPlan > 0 ? (roofPlan + 2 * (bw + bh) * 0.6) / Math.cos(Math.PI / 6) : 0;
  // Batch 18: "Atap (tanpa dak)" bukan ruangan yang dihuni, jadi tidak diberi perkiraan lampu, saklar & stop kontak.
  const lived = site.rooms.filter((r) => !(r.slab === false && kudaVoid(r)));
  const wet = site.rooms.filter((r) => isWet(r.name));
  const dryRooms = lived.filter((r) => !isWet(r.name));
  // Panjang pondasi menerus = panjang sloof, kecuali sisi tanah yang hanya memakai salah satunya.
  const sloofLen = r2(Math.max(0, (SS.qty.SLOOF.m || 0) + (SS.land_stone ?? 0)));

  const LP = lispTotals(site);
  const KT = cantTotals(site);
  const sections: DraftSection[] = [];
  const sec = (key: string, title: string) => {
    const s: DraftSection = { key, title, rows: [] };
    sections.push(s);
    return s;
  };
  /** Baris yang volumenya dikenali ⚡ (Ruangan/Struktur). Dilewati bila volumenya 0. */
  const auto = (s: DraftSection, name: string, unit: string) => {
    const a = autoVolumeFor1({ work_name: name, unit }, s.title, site);
    if (!a || a.value <= 0) return;
    push(s, name, unit, a.value, 'AUTO', a.explain);
  };
  const rule = (s: DraftSection, name: string, unit: string, vol: number, explain: string) => {
    if (!(vol > 0)) return;
    push(s, name, unit, r2(vol), 'RUMUS', explain);
  };
  const fixed = (s: DraftSection, name: string, unit: string, vol: number, explain: string) => push(s, name, unit, vol, 'TETAP', explain);
  const push = (s: DraftSection, name: string, unit: string, volume: number, source: VolumeSource, explain: string) => {
    const p = priceOf(name, unit);
    s.rows.push({ ref: dwgRefOf(s.key, name), type: 'ITEM', name, unit, volume, source, explain, price: p?.price || 0, priceFrom: p?.from || null });
  };

  // A. Persiapan
  const A = sec('PERSIAPAN', 'Pekerjaan Persiapan');
  rule(A, 'Pembersihan lahan', 'm2', (bw + 2) * (bh + 2), `(${f(bw)} + 2) × (${f(bh)} + 2) m`);
  rule(A, 'Pengukuran dan pasang bouwplank', "m'", 2 * (bw + bh) + 8, `keliling bangunan ${f(2 * (bw + bh))} m + 2 m tiap sisi`);
  fixed(A, 'Direksi keet & gudang material', 'ls', 1, 'lumpsum');
  fixed(A, 'Air & listrik kerja', 'ls', 1, 'lumpsum');

  // B. Tanah & Pondasi
  const B = sec('PONDASI', 'Pekerjaan Tanah & Pondasi');
  const fs = st.foot_size + 0.4;
  rule(B, 'Galian tanah pondasi setempat', 'm3', SS.foot_count * fs * fs * st.foot_depth, `${SS.foot_count} titik × (${f(fs)})² × ${f(st.foot_depth)} m`);
  rule(B, 'Galian tanah pondasi menerus', 'm3', sloofLen * 0.8 * 0.8, `${f(sloofLen)} m' × 0,8 × 0,8`);
  rule(B, 'Urugan pasir bawah pondasi t=5cm', 'm3', sloofLen * 0.8 * 0.05 + SS.foot_count * fs * fs * 0.05, 'dasar galian × 5 cm');
  rule(B, 'Pasangan pondasi batu kali 1:5', 'm3', sloofLen * ((0.3 + 0.6) / 2) * 0.7, `${f(sloofLen)} m' × trapesium 30/60 × 70 cm`);
  // Notulen 02 revisi 4: ruangan lebih rendah (beda peil) — galian & penahan tanah per sisi.
  // Revisi 10 Des malam (Fariz): beda peil di Area (mis. garasi turun) ikut galian & penahan tanah.
  const low = [...site.rooms, ...(site.calc_area_rooms || [])].filter((r) => floorKey(r) === lowest && hasPeil(r));
  if (low.length) {
    // Luas galian = luas lantai datar (sudah dikurangi objek yang menimpa), bukan luas miring.
    const flat = (r: (typeof low)[number]) => roomQty(r, site).LANTAI / slopeFactor(r);
    const e0 = elev0(site);
    const gal = low.filter((r) => peilGalian(r, flat(r), e0) > 0);
    rule(B, 'Galian tanah ruangan rendah (beda peil)', 'm3', gal.reduce((a, r) => a + peilGalian(r, flat(r), e0), 0), gal.map((r) => `${r.name}: ${f(flat(r))} m² × ${f(Math.max(0, avgDepth(r) - Math.max(0, e0)))} m`).join(' + '));
    const rows = low.flatMap((r) => retainRows(r, st).map((x) => ({ r, x })));
    const byKind = (k: 'SLOOF' | 'BETON' | 'BATU_KALI') => rows.filter((q) => q.x.kind === k);
    const why = (list: typeof rows) => list.map(({ r, x }) => `${r.name} ${peilSideName(site, r, x.side)}: ${f(x.len)} m × ${f(x.w)} × ${f(x.h)} m`).join(' + ');
    const sum = (list: typeof rows) => list.reduce((a, q) => a + q.x.m3, 0);
    rule(B, `${RETAIN_LABEL.SLOOF} penahan tanah (beda peil)`, 'm3', sum(byKind('SLOOF')), why(byKind('SLOOF')));
    rule(B, `${RETAIN_LABEL.BETON} penahan tanah (beda peil)`, 'm3', sum(byKind('BETON')), why(byKind('BETON')));
    rule(B, `Pasangan batu kali penahan tanah 1:5 (beda peil)`, 'm3', sum(byKind('BATU_KALI')), why(byKind('BATU_KALI')) + ' (lebar = rata-rata trapesium)');
  }
  // Revisi 17 Des: lantai Lt. terbawah ditinggikan dari tanah (elevasi ruangan) → urugan tanah peninggian.
  {
    const bases = floorBases(site);
    const up = site.rooms.filter((r) => floorKey(r) === lowest && !r.area && roomElev(site, r, bases) > 0.005);
    rule(B, 'Urugan tanah peninggian lantai (elevasi)', 'm3', up.reduce((a, r) => a + roomQty(r, site).LANTAI * roomElev(site, r, bases), 0), up.map((r) => `${r.name}: ${f(roomQty(r, site).LANTAI)} m² × ${f(roomElev(site, r, bases))} m`).join(' + '));
  }
  auto(B, 'Pondasi footplat 80x80', 'titik');
  rule(B, 'Urugan tanah kembali', 'm3', (SS.foot_count * fs * fs * st.foot_depth + sloofLen * 0.64) / 3, '⅓ volume galian');
  rule(B, 'Urugan pasir bawah lantai t=5cm', 'm3', ground * 0.05, `lantai dasar ${f(ground)} m² × 5 cm`);

  auto(B, 'Rabat beton lantai dasar t=7cm', 'm2');

  // C. Struktur Beton
  const C = sec('STRUKTUR', 'Pekerjaan Struktur Beton');
  auto(C, `Beton sloof ${Math.round(st.sloof_w * 100)}/${Math.round(st.sloof_h * 100)}`, 'm3');
  auto(C, `Beton kolom K1 ${Math.round(st.col_size * 100)}/${Math.round(st.col_size * 100)}`, 'm3');
  auto(C, `Beton kolom praktis ${Math.round(st.prac_size * 100)}/${Math.round(st.prac_size * 100)}`, 'm3');
  {
    // Revisi 20 Des: ukuran balok induk & ring balok terpisah (volume satu baris, ukuran keduanya disebut bila beda).
    const rd = ringDims(st);
    const bi = `${Math.round(st.beam_w * 100)}/${Math.round(st.beam_h * 100)}`;
    const rb = `${Math.round(rd.w * 100)}/${Math.round(rd.h * 100)}`;
    auto(C, bi === rb ? `Beton ring balok ${bi}` : `Beton balok induk ${bi} & ring balok ${rb}`, 'm3');
  }
  auto(C, `Plat lantai dak beton t=${Math.round(st.slab_t * 100)}cm`, 'm3');
  // Besi tulangan & begel tiap jenis kolom/balok (kg). Kunci baris tetap walaupun isi besinya diubah.
  {
    const RB = rebarSummary(site);
    for (const r of RB.rows) {
      const nm = `Pembesian ${REBAR_LABEL[r.kind].toLowerCase()}`;
      const stek = r.stek_m > 0 ? ` + stek ${f(r.stek_m)} m` : '';
      rule(C, `${nm} (${kindText(r.kind, r.spec)})`, 'kg', r.kg, r.m2 != null ? `${r.kind === 'DAK' ? '' : `${r.n} buah · `}${r.m2 > 0 ? `luas ${f(r.m2)} m² · ` : ''}tulangan utama ${f(r.main_m)} m · tulangan bagi ${f(r.begel_m)} m${r.siku_n ? ` · siku anak tangga ${f(r.siku_n)} buah = ${f(r.siku_m!)} m` : ''}` : `${r.n} buah · tulangan ${barName(r.spec.d, r.spec.ulir)} ${f(r.main_m)} m${stek} · begel ${f(r.begel_n)} buah = ${f(r.begel_m)} m`);
      const row = C.rows.find((x) => x.name.startsWith(`${nm} (`));
      if (row) row.ref = dwgRefOf('STRUKTUR', nm);
    }
    const last = C.rows[C.rows.length - 1];
    if (RB.rows.length && last) last.explain += ` · total besi semua jenis ± ${RB.buy.map((b) => `${b.batang} batang ${barName(b.d, b.ulir)}`).join(', ')} (@${BAR_STOCK} m)`;
  }
  // Revisi 17 Des: topian / kanopi beton di atas pintu & jendela dinding Luar.
  {
    const T = topianTotals(site);
    rule(C, 'Beton topian (kanopi beton) bertulang', 'm3', T.m3, `${T.n} topian: ${T.why}`);
    rule(C, 'Bekisting topian', 'm2', T.m2 * 1.3, `luas bawah ${f(T.m2)} m² + sisi (×1,3)`);
    // Kantilever jendela: empat pelat, ditambah balok ambang bawah & kolom praktis penahannya.
    rule(C, 'Beton kantilever jendela', 'm3', KT.m3, `${KT.why} · besinya masuk baris Pembesian topian`);
    rule(C, 'Bekisting kantilever jendela', 'm2', KT.form, `muka dalam, muka luar, bibir, dan ujung pelat; muka atas pelat mendatar dicor terbuka · ${KT.why}`);
    rule(C, 'Beton balok ambang bawah kantilever', 'm3', KT.sill.m3, KT.sill.why);
    rule(C, 'Bekisting balok ambang bawah kantilever (2 sisi)', 'm2', KT.sill.form, KT.sill.why);
    rule(C, 'Beton kolom praktis kantilever', 'm3', KT.post.m3, KT.post.why);
    rule(C, 'Bekisting kolom praktis kantilever (2 sisi)', 'm2', KT.post.form, KT.post.why);
    // Lisplang beton di tepi dak & balok luar; bekisting sisi dalamnya = muka balok/dinding.
    rule(C, 'Beton lisplang', 'm3', LP.m3, `${LP.why} (panjang × tebal × tinggi)`);
    rule(C, 'Bekisting lisplang (muka luar + bawah)', 'm2', LP.form, LP.why);
    // QA 18 Des: balok gantung (lintel) tiap pintu & jendela; beton topian menempel ke balok gantung ini.
    const LT = lintelTotals(site);
    rule(C, 'Beton balok gantung (lintel) pintu & jendela', 'm3', LT.m3, LT.why);
    rule(C, 'Bekisting balok gantung (2 sisi + bawah)', 'm2', LT.form, `panjang ${f(LT.len)} m × tinggi × 2 sisi + alas bolongan`);
    // Bukaan tanpa pintu yang diberi tinggi: balok gantung setinggi 10 cm.
    const HB = headBeamTotals(site);
    rule(C, 'Beton balok gantung bukaan tanpa daun', 'm3', HB.m3, HB.why);
    rule(C, 'Bekisting balok gantung bukaan tanpa daun (2 sisi + bawah)', 'm2', HB.form, `panjang ${f(HB.len)} m × 10 cm × 2 sisi + alas bukaan`);
    // Update 22 Des malam: balok anak/gantung manual di dinding (hanya yang terbentuk).
    const WB = wallBeamTotals(site);
    for (const [k, nm] of [['ANAK', 'balok anak'], ['GANTUNG', 'balok gantung manual']] as const) {
      rule(C, `Beton ${nm} di dinding`, 'm3', WB[k].m3, `${WB[k].n} balok: ${WB[k].why}`);
      rule(C, `Bekisting ${nm} di dinding (2 sisi + bawah)`, 'm2', WB[k].form, `panjang ${f(WB[k].len)} m × (2 × tinggi + lebar)`);
    }
    // QA 18 Des: balok tepi void (dak terpotong void ditutup penuh).
    const VB = voidBeamQty(site);
    rule(C, 'Beton balok tepi void', 'm3', VB.m3, `${VB.n} ruas, panjang ${f(VB.len)} m (tepi void yang tidak di atas dinding)`);
    rule(C, 'Bekisting balok tepi void (2 sisi + bawah)', 'm2', VB.form, `panjang ${f(VB.len)} m × (2 × tinggi + lebar)`);
  }
  // Revisi 17 Des: beton tangga sesuai profil bawah (soffit) — tangga struktur LURUS saja.
  {
    const list = (site.stairs || []).filter((x) => !x.view_only && x.kind === 'LURUS');
    let m3 = 0;
    const why: string[] = [];
    for (const x of list) {
      const v = stairConcrete(x, floorToFloor(site, x.floor ?? 1, Number(x.height) || 3));
      m3 += v;
      why.push(`${x.name} (${SOFFIT_LABEL[soffitOf(x)]}) ${f(v)} m³`);
    }
    rule(C, 'Beton tangga bertulang', 'm3', m3, why.join(' · '));
  }
  // Revisi 3D 17 Des: trap tangga / split level — isi beton atau pasangan bata (keramik di Pekerjaan Lantai).
  const traps = (site.stairs || []).filter((x) => !x.view_only && x.kind === 'TRAP').map((x) => ({ x, q: trapQty(x) }));
  {
    const bt = traps.filter((t) => t.q.mat === 'BETON');
    const bb = traps.filter((t) => t.q.mat === 'BATA');
    const why = (l: typeof traps) => l.map((t) => `${t.x.name} (${t.q.n} anak tangga, tinggi ${f(t.q.h * 100)} cm) ${f(t.q.vol)} m³`).join(' · ');
    rule(C, 'Beton trap tangga (split level)', 'm3', bt.reduce((a, t) => a + t.q.vol, 0), why(bt));
    rule(C, 'Pasangan bata isi trap tangga (split level)', 'm3', bb.reduce((a, t) => a + t.q.vol, 0), why(bb));
  }

  // D. Dinding
  const D = sec('DINDING', 'Pekerjaan Dinding');
  // Update 22 Des: bahan dinding pilihan (hebel / bata merah / batako); kunci baris tetap supaya lembar lama tetap tersinkron.
  {
    const M = WALL_MAT[wallMatOfSite(site)];
    auto(D, M.row, 'm2');
    const row = D.rows.find((x) => x.name === M.row);
    if (row) row.ref = dwgRefOf('DINDING', WALL_MAT.HEBEL.row);
  }
  auto(D, 'Plesteran 1:4', 'm2');
  auto(D, 'Acian', 'm2');
  // Update 22 Des malam: sloof & pondasi tampak luar yang dicat (Edit Ruangan › Warna Cat).
  const BF = site.paint_base ? exposedBase(site) : null;
  const bfA = BF ? baseArea(site, BF) : 0;
  const bfWhy = BF ? `muka luar di atas tanah ${f(BF.len)} m': ${[...(baseOn(site, 'SLOOF') ? [`sloof ${f(BF.sloof)} m²`] : []), ...(baseOn(site, 'PONDASI') ? [`pondasi ${f(BF.pondasi)} m²`] : [])].join(' + ')}` : '';
  if (baseOn(site, 'PLESTER')) rule(D, 'Plesteran sloof & pondasi tampak luar', 'm2', bfA, bfWhy);
  if (baseOn(site, 'ACI')) rule(D, 'Acian sloof & pondasi tampak luar', 'm2', bfA, bfWhy);
  // Revisi Batch 19: parapet (dinding, beton, manhole) & dinding tambahan beton — 2 muka + atas; bata tambahan sudah di baris dinding.
  const finP = finishTotals(site, site.calc_area_rooms || []);
  const xbP = [...site.rooms, ...(site.calc_area_rooms || [])].map(extraWallBeton);
  const mhP = rooftopQty(site)?.manholeParapetFace ?? 0;
  const parA = finP.parapetWall.face + finP.parapet.face + xbP.reduce((a, x) => a + x.face, 0) + mhP;
  const parWhy = `luas yang sama dengan plester & acian parapet, panjang × (2 × tinggi + lebar atas): ${[...finP.parapetWall.parts, ...finP.parapet.parts, ...xbP.flatMap((x) => x.parts), ...(mhP > 0 ? [`parapet manhole ${f(mhP)} m²`] : [])].join(' + ')}`;
  if (parA > 0) for (const row of D.rows) if (row.name === 'Plesteran 1:4' || row.name === 'Acian') row.explain = `${row.explain} · parapet (${f(parA)} m²) ada di baris Plester & acian parapet`;
  const lpWhy = `muka luar + bawah + atas · ${LP.why}`;
  rule(D, 'Plester & acian lisplang beton', 'm2', LP.face, lpWhy);
  rule(D, 'Plester & acian kantilever jendela', 'm2', KT.face, `muka dalam + muka luar + bibir · ${KT.why}`);
  rule(D, 'Pasang list profil lisplang klasik', "m'", LP.list, `panjang muka luar lisplang berprofil ${f(LP.list)} m'`);
  // 31 Des: keramik dinding yang diatur (Finishing › Keramik) = satu baris per bahan & ukuran; belum diatur = baris lama.
  if (hasWallTiles(site)) {
    for (const w of wallTileRows(site, (r) => roomQty(r, site).KELILING)) {
      rule(D, w.name, 'm2', w.m2, w.explain);
      const row = D.rows.find((x) => x.name === w.name);
      if (row) row.ref = w.ref;
    }
  } else if (wet.length) {
    const kmWall = wet.reduce((a, r) => a + roomQty(r, site).KELILING * 1.8, 0);
    const tq = site.mat_pick?.dinding_km ? tileQty(kmWall, site.mat_pick.dinding_km, specs) : null;
    rule(D, 'Pasang keramik dinding kamar mandi 25x40 (t=1,8m)', 'm2', kmWall, `keliling kamar mandi × 1,8 m${tq ? ` · beli ≈ ${tq.detail}` : ''}`);
  }

  // Roster berkeping: satu baris per motif & ukuran keping.
  const RS = rosterRows(site);
  for (const r of RS) rule(D, r.name, 'm2', r.m2, `${r.pcs} keping terpasang, beli ${rosterBuy(r)} keping (cadangan 5%): ${r.parts.join(' + ')}`);

  // E. Kusen pintu & jendela (per tipe)
  const E = sec('KUSEN', 'Pekerjaan Kusen, Pintu & Jendela');
  const counts = new Map<string, number>();
  // Revisi 10 Des malam (Fariz): bukaan yang dipasang di Area ikut dihitung.
  [...site.rooms, ...(site.calc_area_rooms || [])].forEach((r) => {
    const cnt = r.unit_type_id ? site.unit_types.find((u) => u.id === r.unit_type_id)?.count ?? 1 : 1;
    roomOpenings(r, site).forEach((o) => counts.set(o.type.id, (counts.get(o.type.id) || 0) + o.count * cnt));
  });
  // 29 Des: pintu garasi & pagar yang turun mengikuti lantai landai lebih tinggi dari tipenya → baris sendiri per tinggi.
  const kusenOf = (t: RabOpeningType): { t: RabOpeningType; n: number }[] => {
    const own = new Map<number, number>();
    for (const o of sunkOpenings(site)) {
      if (o.type.id !== t.id) continue;
      const u = site.rooms.find((r) => r.id === o.room_id)?.unit_type_id;
      own.set(o.type.height, (own.get(o.type.height) || 0) + (u ? (site.unit_types.find((x) => x.id === u)?.count ?? 1) : 1));
    }
    const rest = (counts.get(t.id) || 0) - [...own.values()].reduce((a, b) => a + b, 0);
    return [{ t, n: rest }, ...[...own].sort((a, b) => a[0] - b[0]).map(([height, n]) => ({ t: { ...t, height }, n }))];
  };
  for (const { t, n } of openingTypes(site).flatMap(kusenOf)) {
    if (!(n > 0)) continue;
    // 28 Des: daun dari Desainer Panel dihitung per bahan, bukan satu baris per m² atau per unit; kusennya tetap per unit.
    if (isPanel(t)) {
      if (t.kind === 'PINTU') rule(E, `${isGarage(t) ? 'Kusen & rel garasi' : 'Kusen'} tipe ${t.code} (${f(t.width)} × ${f(t.height)} m)`, 'unit', n, `${n} buah ${t.name.toLowerCase()} dari ruangan; daunnya dihitung per bahan`);
      for (const r of panelRows(t, n)) rule(E, r.name, r.unit, r.vol, r.why);
      continue;
    }
    if (t.kind === 'PAGAR' || t.kind === 'ROSTER') {
      // Notulen 02 (B): pagar besi & roster di dinding ruangan dihitung per m².
      const m2 = Math.round(n * (Number(t.width) || 0) * (Number(t.height) || 0) * 100) / 100;
      rule(E, `${t.kind === 'PAGAR' ? 'Pagar besi' : 'Pasang roster'} tipe ${t.code} (${f(t.width)} × ${f(t.height)} m)`, 'm2', m2, `${n} buah × ${f(t.width)} × ${f(t.height)} m`);
      continue;
    }
    const label = isGarage(t) ? 'Kusen, daun & rel garasi' : t.kind === 'PINTU' ? 'Kusen & daun' : 'Kusen, daun & kaca';
    // Uraian sengaja tanpa kata 'pintu'/'jendela' agar tidak tertimpa jumlah total semua tipe.
    rule(E, `${label} tipe ${t.code} (${f(t.width)} × ${f(t.height)} m)`, 'unit', n, `${n} buah ${t.name.toLowerCase()} dari ruangan`);
  }
  for (const c of cornerRows(site)) rule(E, c.name, 'unit', c.n, `${c.n} buah di ${c.parts.join(', ')} · per unit: aluminium ${f(c.alu)} m, kaca 8 mm ${f(c.glass)} m²`);
  if ((counts.size && [...counts.values()].some((v) => v > 0))) {
    const sum = (f: (t: RabOpeningType) => boolean) => openingTypes(site).filter(f).reduce((a, t) => a + (counts.get(t.id) || 0), 0);
    const nDoor = sum(isPlainDoor);
    const nGar = sum(isGarage);
    if (nDoor || !nGar) rule(E, 'Kunci & engsel pintu', 'set', nDoor, `${nDoor} pintu`);
    if (nGar) rule(E, 'Kunci, per & aksesoris rel garasi', 'set', nGar, `${nGar} pintu garasi`);
    for (const h of handleRows(site)) rule(E, h.name, 'set', h.n, h.why);
  }

  // F. Atap
  const F = sec('ATAP', 'Pekerjaan Atap');
  const RT = rooftopQty(site);
  if (RT && site.rooftop) {
    // Revisi 14 Des: atap di atas void kuda-kuda rooftop. Revisi 15 Des: semua rooftop + pelana satu sisi/gabungan (luas per bidang miring).
    // Batch 18: jumlah batang kanal C & reng dari rangka sebenarnya (volume baris tetap m² supaya harga tidak dobel).
    const P = roofParts(site);
    rule(F, 'Rangka atap baja ringan', 'm2', RT.roofArea, `denah atap ${f(RT.roofPlan)} m² (void kuda-kuda + overstek) dihitung per bidang miring${P ? ` · ${P.parts.join(' · ')} · kanal C75 ${f(P.c75)} m ≈ ${P.c75Bars} batang @${STEEL_BAR} m · sekrup ± ${f(P.screws)} buah · dynabolt ± ${f(P.dynabolt)} buah` : ''}`);
    // Revisi 16 Des: material atap dari Master Spesifikasi (hitungan bertumpuk per bidang); kosong = baris m² lama.
    const RM = roofMaterialQty(site, specs);
    if (RM.totals.length) {
      for (const t of RM.totals) rule(F, `Penutup atap ${t.ref.name}`, t.unit === 'm²' ? 'm2' : t.unit, t.qty, t.parts.join(' + '));
      if (P) rule(F, 'Reng atap baja ringan', "m'", Math.ceil(P.reng - 1e-9), `baris reng tiap bidang miring, dari tritisan sampai nok ≈ ${P.rengBars} batang @${STEEL_BAR} m · ${P.parts.join(' · ')}`);
      const rengRow = F.rows.find((x) => x.name === 'Reng atap baja ringan');
      if (rengRow) rengRow.ref = dwgRefOf('ATAP', 'Reng atap');
    } else rule(F, 'Penutup atap genteng metal', 'm2', RT.roofArea, 'sama dengan luas rangka');
    if (P) {
      rule(F, 'Lisplang GRC', "m'", P.fascia, `tepi tritisan ${f(P.fasciaEave)} m${P.fasciaRake > 0 ? ` + tepi miring ${f(P.fasciaRake)} m` : ''} ≈ ${P.fasciaBars} lembar @${FASCIA_BAR} m`);
      rule(F, 'Bubungan / nok atap', "m'", P.ridge + P.hip, `Ridge ${f(P.ridge)} m + Hip ${f(P.hip)} m (panjang miring) ≈ ${f(P.nokPcs)} buah nok`);
      rule(F, 'Talang air datar', "m'", P.gutter, `tepi bawah bidang miring ≈ ${P.gutterBars} batang @${GUTTER_BAR} m`);
      rule(F, 'Pipa talang tegak PVC 3"', "m'", P.pipeLen, `${P.pipes} titik turun`);
    }
    // Revisi 16 Des: sudut dalam 90° tanpa garis Valley tetap dihitung talang (perkiraan garis bagi 45°).
    if (P) rule(F, 'Talang jurai dalam (valley)', "m'", P.valley + P.valleyMissing, P.valleyMissing > 0 ? `garis Valley ${f(P.valley)} m (panjang miring) + sudut dalam belum digambar ${f(P.valleyMissing)} m` : 'garis Valley, panjang miring');
    // Batch 18: ampig (sopi-sopi) = dinding segitiga di ujung atap pelana.
    if (P) {
      rule(F, 'Pasangan bata ampig / sopi-sopi atap', 'm2', P.gable, `${P.gableN} bidang di bawah ujung atap pelana`);
      rule(F, 'Plester & acian ampig / sopi-sopi atap (2 muka)', 'm2', P.gable * 2, `${f(P.gable)} m² × 2 muka`);
    }
    rule(F, 'Pasangan bata dinding kuda-kuda (rooftop)', 'm2', RT.kudaWall, RT.kudaParts);
    rule(F, 'Plester & acian dinding kuda-kuda (2 muka)', 'm2', RT.kudaWall * 2, `${f(RT.kudaWall)} m² × 2 muka`);
    // Revisi 3D 17 Des: ring balok + kolom praktis dinding kuda-kuda rooftop.
    rule(F, 'Beton ring balok dinding kuda-kuda (rooftop)', 'm3', RT.kudaRingBeton, RT.kudaFrameParts);
    rule(F, 'Bekisting ring balok dinding kuda-kuda (2 sisi)', 'm2', RT.kudaRingForm, 'keliling void × tinggi ring × 2 sisi');
    rule(F, 'Beton kolom praktis dinding kuda-kuda (rooftop)', 'm3', RT.kudaKpBeton, `${RT.kudaKpN} KP (sudut + tiap bentang maks)`);
    rule(F, 'Bekisting kolom praktis dinding kuda-kuda (2 muka)', 'm2', RT.kudaKpForm, `${RT.kudaKpN} KP × lebar × tinggi × 2 muka`);
    rule(F, 'Tutup manhole rooftop', 'unit', RT.manholes, `${RT.manholes} manhole`);
    rule(F, 'Pasangan bata parapet manhole', 'm2', RT.manholeParapet, 'keliling manhole × tinggi parapet');
    // Revisi 16 Des: parapet manhole bisa Beton (P×L×T); plester & acian 2 muka + atas untuk keduanya.
    rule(F, 'Beton parapet manhole', 'm3', RT.manholeParapetBeton, 'keliling manhole × tebal × tinggi parapet');
    rule(F, 'Plester & acian parapet manhole (2 muka + atas)', 'm2', RT.manholeParapetFace, 'keliling manhole × (2 × tinggi + tebal)');
    rule(F, 'Tangga monyet besi manhole', 'unit', RT.ladders, `${RT.ladders} manhole bertangga`);
    for (const t of RT.topRoofs) rule(F, `Atap ${TOP_ROOF_LABEL[t.material].toLowerCase()} ruangan rooftop`, 'm2', t.area, 'luas denah ruangan beratap ringan di lantai rooftop');
  } else {
    rule(F, 'Rangka atap baja ringan', 'm2', roofArea, `(${f(roofPlan)} m² + overstek 60 cm) ÷ cos 30°`);
    rule(F, 'Penutup atap genteng metal', 'm2', roofArea, 'sama dengan luas rangka');
    rule(F, 'Lisplang GRC', "m'", roofPerim, 'keliling atap + overstek');
    rule(F, 'Talang air', "m'", roofArea > 0 ? bw * 2 : 0, '2 sisi memanjang');
  }

  // G. Plafon
  const G = sec('PLAFON', 'Pekerjaan Plafon');
  auto(G, 'Rangka & plafon gypsum 9mm', 'm2');
  rule(G, 'List profil plafon', "m'", S.KELILING, 'keliling ruangan');
  // Update 22 Des malam #2: plafon bertingkat & dual tone.
  const CT = ceilTotals(site);
  rule(G, 'Sisi tegak plafon bertingkat gypsum 9mm', 'm2', CT.side, `panjang tepi level × selisih tinggi (${CT.why})`);
  rule(G, 'List tepi plafon bertingkat', "m'", CT.edge, CT.why);

  // H. Lantai
  const H = sec('LANTAI', 'Pekerjaan Lantai');
  // Batch 22: satu baris per jenis & ukuran keramik ruangan; dus dan sisa potongan dari susunan kepingnya.
  if (hasFloorTiles(site)) {
    for (const g of tileRows(tileProducts(site, (r) => roomQty(r, site).LANTAI, (r) => unitCount(site.unit_types, r.unit_type_id)))) {
      auto(H, g.name, 'm2');
      const row = H.rows.find((x) => x.name === g.name);
      if (!row) continue;
      row.ref = tileRef(g.name);
      row.explain = `${row.explain} · beli ≈ ${g.products.map((p) => tileDetail(site, p)).join(' · ')}`;
    }
  } else auto(H, 'Pasang keramik lantai 60x60', 'm2');
  // Revisi 16 Des (B5): jumlah dus keramik lantai dari Master Spesifikasi (volume tetap m²).
  if (site.mat_pick?.lantai && !hasFloorTiles(site)) {
    const row = H.rows.find((x) => x.name === 'Pasang keramik lantai 60x60');
    const tq = row ? tileQty(Number(row.volume), site.mat_pick.lantai, specs) : null;
    if (row && tq) row.explain = `${row.explain} · beli ≈ ${tq.detail}`;
  }
  auto(H, 'Plint keramik', "m'");
  rule(H, 'Pasang keramik trap tangga (injakan + optrede)', 'm2', traps.reduce((a, t) => a + t.q.keramik, 0), traps.map((t) => `${t.x.name} ${f(t.q.keramik)} m²`).join(' · '));

  // Revisi 14 Des: waterproofing 2 jenis (lihat rabWaterproof.ts).
  const WP = sec('WATERPROOF', 'Pekerjaan Waterproofing');
  auto(WP, 'Waterproofing coating 2 komponen (dak, sudut dak & dinding)', 'm2');
  auto(WP, 'Cat waterproofing eksterior dinding luar (selain fasad)', 'm2');

  // I. Pengecatan
  const I = sec('CAT', 'Pekerjaan Pengecatan');
  // Update 22 Des: setelah acian → amplas → cat alkali → cat dinding. Jumlah lapis dari Ringkasan bangunan.
  auto(I, 'Pengamplasan dinding', 'm2');
  auto(I, withCoats('Cat alkali dinding', coatsOf(site, 'ALKALI')), 'm2');
  auto(I, withCoats('Pengecatan dinding', coatsOf(site, 'DINDING')), 'm2');
  auto(I, withCoats('Pengecatan plafon', coatsOf(site, 'PLAFON')), 'm2');
  if (CT.tones) {
    const row = I.rows.find((x) => /^Pengecatan plafon/.test(x.name));
    if (row) row.explain = `${row.explain} · per warna termasuk sisi tegak: ${CT.tones}`;
  }
  rule(I, withCoats('Pengecatan sisi tegak plafon bertingkat', coatsOf(site, 'PLAFON')), 'm2', CT.side, 'sama dengan luas sisi tegaknya');
  {
    const TP = topianTotals(site);
    rule(I, withCoats('Pengecatan topian', coatsOf(site, 'DINDING')), 'm2', TP.paint, TP.paintWhy);
  }
  const ktWhy = `muka dalam + muka luar + bibir · ${KT.why}`;
  rule(I, 'Pengamplasan kantilever jendela', 'm2', KT.face, ktWhy);
  rule(I, withCoats('Cat alkali kantilever jendela', coatsOf(site, 'ALKALI')), 'm2', KT.face, ktWhy);
  rule(I, withCoats('Cat kantilever jendela', coatsOf(site, 'DINDING')), 'm2', KT.face, ktWhy);
  rule(I, 'Pengamplasan lisplang beton', 'm2', LP.face, lpWhy);
  rule(I, withCoats('Cat alkali lisplang beton', coatsOf(site, 'ALKALI')), 'm2', LP.face, lpWhy);
  rule(I, withCoats('Cat lisplang beton', coatsOf(site, 'DINDING')), 'm2', LP.face, lpWhy);
  rule(I, withCoats('Cat roster', coatsOf(site, 'DINDING')), 'm2', RS.reduce((a, r) => a + r.paint, 0), 'luas bidang roster berwarna × 2 muka; sisi dalam lubangnya belum dihitung');
  {
    const AR = archTotals(site);
    rule(I, 'List profil ornamen arch', "m'", AR.len, `garis luar arch: 2 kaki + lengkung, ${AR.n} buah · ${AR.why}`);
    rule(I, withCoats('Cat bidang ornamen arch', coatsOf(site, 'DINDING')), 'm2', AR.area, `luas di dalam garis luar arch, sudah dikurangi dari cat dinding · ${AR.why}`);
  }
  // Urutan cat parapet sama dengan dinding: amplas → alkali → cat.
  rule(I, 'Pengamplasan parapet (2 muka + atas)', 'm2', parA, parWhy);
  rule(I, withCoats('Cat alkali parapet', coatsOf(site, 'ALKALI')), 'm2', parA, parWhy);
  rule(I, withCoats('Cat parapet', coatsOf(site, 'DINDING')), 'm2', parA, parWhy);
  // Batch 24: dinding kuda-kuda & ampig memakai urutan yang sama; muka dalamnya tertutup atap, jadi bawaannya 1 muka.
  {
    const n = gablePaintFaces(site);
    const gb = (site.rooftop && roofParts(site)?.gable) || 0;
    const kd = (site.rooftop && rooftopQty(site)?.kudaWall) || 0;
    const why = `${n} muka${n === 1 ? ' (luar)' : ''} × (${[...(kd > 0 ? [`dinding kuda-kuda ${f(kd)} m²`] : []), ...(gb > 0 ? [`ampig ${f(gb)} m²`] : [])].join(' + ')})`;
    rule(I, 'Pengamplasan dinding kuda-kuda & ampig', 'm2', (kd + gb) * n, why);
    rule(I, withCoats('Cat alkali dinding kuda-kuda & ampig', coatsOf(site, 'ALKALI')), 'm2', (kd + gb) * n, why);
    rule(I, withCoats('Cat dinding kuda-kuda & ampig', coatsOf(site, 'DINDING')), 'm2', (kd + gb) * n, why);
  }
  // Sloof & pondasi tampak yang dikerjakan memakai urutan cat yang sama.
  if (baseOn(site, 'ALKALI')) {
    rule(I, 'Pengamplasan sloof & pondasi tampak luar', 'm2', bfA, bfWhy);
    rule(I, withCoats('Cat alkali sloof & pondasi tampak luar', coatsOf(site, 'ALKALI')), 'm2', bfA, bfWhy);
  }
  if (baseOn(site, 'CAT')) rule(I, withCoats('Cat sloof & pondasi tampak luar', coatsOf(site, 'DINDING')), 'm2', bfA, bfWhy);

  // J. Sanitasi
  const J = sec('SANITASI', 'Pekerjaan Sanitasi & Plumbing');
  if (hasPlumbing(site)) {
    // Tahap 7: dari gambar pemipaan di DWG Builder.
    for (const [name, unit, vol, why] of allPlumbingRows(site, specs)) rule(J, name, unit, vol, why);
  } else {
    if (wet.length) {
      rule(J, 'Kloset duduk', 'unit', wet.length, `${wet.length} kamar mandi`);
      rule(J, 'Wastafel', 'unit', wet.length, `${wet.length} kamar mandi`);
      rule(J, 'Kran air & shower', 'set', wet.length, `${wet.length} kamar mandi`);
      rule(J, 'Floor drain', 'unit', wet.length, `${wet.length} kamar mandi`);
    }
    const clean = cleanPipeRows(site, specs);
    for (const [name, unit, vol, why] of clean) rule(J, name, unit, vol, why);
    if (!clean.length) rule(J, 'Instalasi pipa air bersih', 'titik', wet.length * 3 + 2, '3 titik tiap kamar mandi + dapur & taman');
    rule(J, 'Instalasi pipa air kotor & bekas', "m'", wet.length * 8 + 6, '± 8 m tiap kamar mandi + saluran dapur');
    fixed(J, 'Septictank & resapan', 'unit', 1, '1 unit');

}
  // Revisi 15 Des: tower air dari Finishing.
  for (const [name, unit, vol, why] of towerRows(site)) rule(J, name, unit, vol, why);

  // K. Listrik
  const K = sec('LISTRIK', 'Pekerjaan Listrik');
  // Update 22 Des: ruangan yang lampunya digambar (tab Kelistrikan) dihitung dari gambar; sisanya tetap perkiraan luas.
  const LT = lampTotals(site, [...site.rooms, ...(site.calc_area_rooms || [])]);
  const estRooms = lived.filter((r) => !LT.rooms.has(r.id));
  const lamps = estRooms.reduce((a, r) => a + Math.max(1, Math.round(roomQty(r, site).LANTAI / 9)), 0);
  rule(K, 'Instalasi titik lampu', 'titik', lamps + LT.n, LT.n ? `${LT.n} lampu dari denah (${LT.rooms.size} ruangan${LT.topian ? `, ${LT.topian} di topian` : ''})${lamps ? ` + ${lamps} perkiraan untuk ${estRooms.length} ruangan tanpa gambar lampu (1 titik tiap ± 9 m²)` : ''}` : '1 titik tiap ± 9 m² (min. 1 per ruangan)');
  for (const [t, c] of LT.byType) rule(K, `Lampu ${LAMP_META[t].label.replace(/^Lampu /, '')}`, 'bh', c, `jumlah lampu di denah (tab Kelistrikan): ${[...(LT.watts.get(t) || [])].sort((a, b) => a[0] - b[0]).map(([w, q]) => `${q} × ${w.toLocaleString('id-ID')} W`).join(', ')}`);
  // Update 22 Des malam #2: LED strip per meter jalur di denah.
  const LD = ledTotals(site);
  if (LD.strips) {
    const m2 = (v: number) => Math.round(v * 100) / 100;
    rule(K, 'Instalasi titik LED strip', 'titik', LD.strips, '1 titik sambung tiap LED strip di denah');
    rule(K, 'LED strip putih', "m'", m2(LD.white), `panjang jalur (${LD.whyWhite})`);
    rule(K, 'LED strip RGB', "m'", m2(LD.rgb), `panjang jalur (${LD.whyRgb})`);
    rule(K, 'Profil aluminium LED strip', "m'", m2(LD.white + LD.rgb), 'sepanjang LED strip');
    rule(K, `Adaptor LED strip ${LED_PSU_W} W`, 'bh', LD.psu, 'daya tiap strip + 20% cadangan, min. 1 per strip');
    rule(K, 'Controller RGB & remote', 'bh', LD.ctrl, '1 tiap LED strip RGB');
  }
  // Update 22 Des: saklar, stopkontak, Rumah MCB & meteran yang digambar dihitung dari gambar; ruangan lain tetap perkiraan.
  const ET = elecTotals(site, [...site.rooms, ...(site.calc_area_rooms || [])]);
  const swEst = lived.filter((r) => !ET.switchRooms.has(r.id)).length;
  rule(K, 'Instalasi saklar', 'titik', ET.switches + swEst, ET.switches ? `${ET.switches} saklar (${ET.buttons} tombol) dari denah${swEst ? ` + ${swEst} perkiraan untuk ruangan tanpa saklar (1 per ruangan)` : ''}` : '1 per ruangan');
  if (ET.two) rule(K, 'Tombol saklar tukar (two-way)', 'bh', ET.two, `${ET.two / 2} pasang tombol two-way di denah, 2 tombol tiap pasang`);
  const skEst = dryRooms.filter((r) => !isOpen(r.name) && !ET.socketRooms.has(r.id)).length * 2;
  rule(K, 'Instalasi stop kontak', 'titik', ET.sockets + skEst, ET.sockets ? `${ET.sockets} stopkontak dari denah${skEst ? ` + ${skEst} perkiraan untuk ruangan tanpa gambar stopkontak (2 per ruangan)` : ''}` : '2 per ruangan (kecuali kamar mandi & ruang terbuka)');
  if (ET.ac) rule(K, 'Instalasi stop kontak AC', 'titik', ET.ac, 'jumlah stopkontak AC di denah');
  if (ET.panels) {
    rule(K, 'Rumah MCB (box panel)', 'bh', ET.panels, 'jumlah Rumah MCB di denah');
    for (const a of ['C20', 'C16', 'C10'] as const) if (ET.mcb[a]) rule(K, `MCB ${a}`, 'bh', ET.mcb[a], `isi ${ET.panels} Rumah MCB`);
    fixed(K, 'Grounding', 'ls', 1, 'lumpsum');
  } else fixed(K, 'Panel MCB & grounding', 'ls', 1, 'lumpsum');
  if (ET.meters) rule(K, 'Meteran listrik (kWh meter)', 'bh', ET.meters, 'jumlah meteran di denah');

  // L. Eksterior & Taman (DWG Notulen 01 T4b): Area, garasi, pagar, vegetasi dari denah.
  // Revisi 10 Des malam: finishing tepi terbuka & void (kosong = tidak ada baris).
  const FN = sec('FINISHING', 'Pekerjaan Railing, Parapet, Kaca & Meja Beton');
  const fin = finishTotals(site, site.calc_area_rooms || []);
  rule(FN, 'Railing / guardrail besi', "m'", fin.guard, fin.guardParts.join(' + '));
  // Revisi 3D 17 Des: railing tangga — panjang pegangan miring antar tiang yang ditaruh user.
  {
    const parts: string[] = [];
    let len = 0;
    for (const st of (site.stairs || []).filter((x) => !x.view_only)) {
      const rise = floorToFloor(site, st.floor ?? 1, Number(st.height) || 3);
      for (const r of railingGeom(st, rise)) {
        len += r.len;
        parts.push(`${st.name} ${r.side === 'KIRI' ? 'kiri' : 'kanan'} ${f(r.len)} m (${r.posts.length} tiang, tinggi ${f(r.h)} m)`);
      }
    }
    rule(FN, 'Railing tangga besi (pegangan + tiang)', "m'", len, parts.join(' + '));
  }
  // Revisi 16 Des: Parapet Dinding (bata) & Parapet Beton (P×L×T seperti kolom/balok); plester & acian 2 muka + atas.
  // Waterproofing parapet (cat waterproof) ada di bagian Waterproofing.
  rule(FN, 'Pasangan bata parapet dinding', 'm2', fin.parapetWall.m2, fin.parapetWall.parts.join(' + '));
  rule(FN, 'Plester & acian parapet dinding (2 muka + atas)', 'm2', fin.parapetWall.face, `panjang × (2 × tinggi + lebar atas): ${fin.parapetWall.parts.join(' + ')}`);
  // QA 18 Des: rangka parapet bata ≥ 50 cm — kolom praktis (ujung, sudut, tiap bentang maks) + ring balok di puncak.
  {
    const PF = parapetFrameQty(site, parapetSkip(site));
    rule(FN, 'Beton ring balok parapet', 'm3', PF.ringM3, PF.parts);
    rule(FN, 'Bekisting ring balok parapet (2 sisi)', 'm2', PF.ringForm, `panjang ring ${f(PF.ringLen)} m × tinggi ring × 2 sisi`);
    rule(FN, 'Beton kolom praktis parapet', 'm3', PF.kpM3, `${PF.kpN} KP (ujung, sudut, tiap bentang maks; titik kolom struktur yang diteruskan tidak dihitung lagi)`);
    rule(FN, 'Bekisting kolom praktis parapet (2 muka)', 'm2', PF.kpForm, `${PF.kpN} KP × lebar × tinggi × 2 muka`);
  }
  const xb = [...site.rooms, ...(site.calc_area_rooms || [])].map(extraWallBeton).reduce((a, x) => ({ m3: a.m3 + x.m3, face: a.face + x.face, parts: [...a.parts, ...x.parts] }), { m3: 0, face: 0, parts: [] as string[] });
  rule(FN, 'Beton parapet', 'm3', fin.parapet.m3 + xb.m3, [...fin.parapet.parts, ...xb.parts].join(' + '));
  rule(FN, 'Plester & acian parapet beton (2 muka + atas)', 'm2', fin.parapet.face + xb.face, `panjang × (2 × tinggi + lebar atas): ${[...fin.parapet.parts, ...xb.parts].join(' + ')}`);
  const fr = furnitureRab(site);
  rule(FN, 'Meja beton (pelat beton bertulang)', 'm3', fr.betonM3, fr.betonParts.join(' + '));
  rule(FN, 'Pasangan bata dinding meja beton', 'm2', fr.bataM2, fr.bataParts.join(' + '));
  rule(FN, 'Plester & acian dinding meja beton (2 muka)', 'm2', fr.bataM2 * 2, `${f(fr.bataM2)} m² × 2 muka`);
  for (const [mm, m2] of [...fin.kaca.entries()].sort((a, b) => a[0] - b[0])) rule(FN, `Railing kaca tempered ${mm} mm`, 'm2', m2, fin.kacaParts.filter((x) => x.endsWith(`(${mm} mm)`)).join(' + '));
  // Batch 21: panel kisi & rak dinding (LED-nya masuk Pekerjaan Listrik).
  const DT = decorTotals(site);
  const IN = sec('INTERIOR', 'Pekerjaan Interior');
  rule(IN, 'Panel kisi kayu', 'm2', Math.round(DT.panel * 100) / 100, DT.whyPanel);
  rule(IN, 'Rak dinding multiplek 18 mm + HPL', "m'", Math.round(DT.shelf * 100) / 100, DT.whyShelf);
  // Kamar mandi: shower screen, tanggul & niche (waterproofing dindingnya di Pekerjaan Waterproofing).
  const BT = bathTotals(site);
  const KM = sec('KAMAR_MANDI', 'Pekerjaan Kamar Mandi');
  for (const [mm, g] of [...BT.glass].sort((a, b) => a[0] - b[0])) rule(KM, `Shower screen kaca tempered ${mm} mm (profil & pasang)`, 'm2', g.m2, `panjang kaca × tinggi: ${g.why.join(' + ')}`);
  rule(KM, 'Pintu shower kaca (engsel, handel & karet seal)', 'set', BT.doors.swing, BT.why.door.join(' + '));
  rule(KM, 'Pintu shower kaca geser (rel, roda, handel & karet seal)', 'set', BT.doors.slide, BT.why.door.join(' + '));
  rule(KM, 'Tanggul shower bata + keramik', "m'", BT.curb, BT.why.curb.join(' + '));
  rule(KM, 'Niche dinding (bobok, waterproofing & keramik)', 'unit', BT.niche, `${BT.why.niche.join(' + ')}; keramik ${f(BT.nicheM2)} m²`);
  // Ground tank: struktur, pelapis & perlengkapannya (pipanya di Pekerjaan Sanitasi & Plumbing).
  const GT = sec('GROUND_TANK', 'Pekerjaan Ground Tank');
  for (const r of tankRows(site)) rule(GT, r.name, r.unit, r.volume, r.explain);

  const MZ = sec('MEZZANINE', 'Pekerjaan Mezzanine & Split Level');
  for (const r of mezzRows(site)) rule(MZ, r.name, r.unit, r.volume, r.explain);

  const TK = sec('TAMAN_KOLAM', 'Pekerjaan Taman & Kolam');
  for (const r of landRows(site)) rule(TK, r.name, r.unit, r.volume, r.explain);

  const L = sec('EKSTERIOR', 'Pekerjaan Eksterior & Taman');
  for (const r of exteriorRows(site)) rule(L, r.name, r.unit, r.volume, r.explain);

  return sections.filter((s) => s.rows.length > 0);
}

export function sectionTotal(s: DraftSection): number {
  return s.rows.reduce((a, r) => a + r.volume * r.price, 0);
}
