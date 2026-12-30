/** Data kolam renang untuk tab Data Denah: struktur, waterproofing, pasangan keramik, air & peralatan. Angkanya sama dengan baris RAB. */
import type { RabLand, RabSiteModel } from '@/types/rab';
import { dakLayerKg, landMatLabel, landOf, landRows1, landUnder, type LandRow } from './rabLand';
import { POOL_SPARE, poolDims, poolQty, poolSteps, poolTile } from './rabPool';
import { barName, rebarSpec } from './rabRebar';

export interface PoolLine {
  label: string;
  v: number;
  unit: string;
  note?: string;
  /** Baris jumlah (dicetak tebal). */
  sum?: boolean;
}
export interface PoolData {
  struct: PoolLine[];
  wp: PoolLine[];
  tile: PoolLine[];
  gear: PoolLine[];
  water: number;
  /** Luas muka air (m²). */
  surface: number;
  steelText: string;
}
const f = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
const clean = (l: PoolLine[]) => l.filter((x) => x.v > 0.0005);

export const poolsOf = (site: RabSiteModel) => landOf(site).filter((e) => e.kind === 'RENANG');

export function poolData(site: RabSiteModel, e: RabLand): PoolData {
  const D = poolDims(e);
  const q = poolQty(e, dakLayerKg(site), landUnder(site, e).dak);
  const rows = landRows1(site, e);
  const pick = (re: RegExp, label?: string): PoolLine[] => rows.filter((r) => re.test(r.name)).map((r: LandRow) => ({ label: label ?? r.name.replace(/ (bawah )?kolam renang/, ''), v: r.volume, unit: r.unit, note: r.explain }));
  const m2 = (label: string, v: number, note?: string, sum?: boolean): PoolLine => ({ label, v, unit: 'm2', note, sum });
  const conc = q.concBase + q.concWall + q.concBak;
  const bak = q.bl > 0;
  const T = poolTile(e);
  const pcs = T ? Math.ceil((q.tile * (1 + POOL_SPARE / 100) * 1e4) / (T.p * T.l) - 1e-9) : 0;
  const s = rebarSpec(site, 'DAK');
  return {
    surface: q.ia,
    water: q.water,
    steelText: `2 lapis ${barName(s.d, s.ulir)}, bagi Ø${s.begel_d}, jarak ${f(s.begel_s * 100)} cm`,
    struct: clean([
      ...pick(/^Galian/, 'Galian tanah'),
      ...pick(/^Urugan pasir/, 'Urugan pasir 5 cm'),
      ...pick(/^Lantai kerja/, 'Lantai kerja 5 cm'),
      { label: 'Beton dasar', v: q.concBase, unit: 'm3', note: `${f(q.area)} m² × ${f(D.base * 100)} cm` },
      { label: 'Beton dinding', v: q.concWall, unit: 'm3', note: `keliling ${f(q.mid)} m × ${f(D.t * 100)} cm × rata-rata ${f(D.avg)} m` },
      { label: 'Beton bak limpahan', v: q.concBak, unit: 'm3', note: `panjang ${f(q.bl)} m` },
      { label: 'Jumlah beton kedap air K-300', v: conc, unit: 'm3', sum: true },
      { label: 'Besi tulangan', v: q.steel, unit: 'kg', note: `± ${f(Math.round(q.steel / conc))} kg per m³ beton, +10% sambungan` },
      ...pick(/^Bekisting/, 'Bekisting'),
      ...pick(/^Waterstop/, 'Waterstop'),
      { label: `Pasangan bata tangga${e.bench ? ' & bangku' : ''}`, v: q.steps, unit: 'm3', note: `${poolSteps(e)} anak tangga` },
      ...pick(/^Urugan tanah kembali/, 'Urugan tanah kembali'),
      ...pick(/^Buang tanah/, 'Buang tanah sisa'),
    ]),
    wp: clean([
      m2('Dasar', q.floor, 'panjang miringnya'),
      m2('Dinding dalam', q.wall, `keliling dalam ${f(q.ip)} m × rata-rata ${f(D.avg)} m`),
      m2('Bak limpahan', q.bakIn, 'dasar & dinding dalam'),
      m2('Jumlah luas', q.wp, undefined, true),
      m2(`Luas oles ${D.wpN} lapis`, q.wp * D.wpN, 'untuk menghitung bahan'),
      { label: 'Uji rendam', v: q.water, unit: 'm3', note: 'air yang dibutuhkan' },
    ]),
    tile: clean([
      m2('Dasar & pijakan tangga', q.floor),
      m2('Dinding dalam', q.wall),
      m2('Sisi tegak tangga', q.rise),
      m2('Bak limpahan', q.bakIn),
      m2('Muka sisi infinity', q.outer),
      m2(`Jumlah pasangan ${landMatLabel(e).toLowerCase()}`, q.tile, undefined, true),
      ...(T
        ? [
            { label: `Kebutuhan ${T.pcs}`, v: pcs, unit: T.pcs, note: `${f(T.p)} × ${f(T.l)} cm, sudah +${POOL_SPARE}% cadangan` },
            ...(T.pack ? [{ label: 'Kebutuhan dus', v: Math.ceil(pcs / T.pack), unit: 'dus', note: `isi ${T.pack} ${T.pcs}` }] : []),
          ]
        : []),
      m2('Plester & acian', q.tile, 'alas pasangan, muka yang sama'),
      ...pick(/^Pasang batu alam luar/, 'Batu alam muka luar'),
      ...pick(/coping/, 'Bibir kolam (coping) anti selip'),
    ]),
    gear: pick(/^(Pompa|Skimmer|Inlet|Main drain|Pipa|Lampu|Tangga stainless)/),
  };
}
