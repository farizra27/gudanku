/**
 * RaB.Ku Tahap 3: "Lihat Saran" material / alat / upah beserta jumlahnya.
 *
 * Sumber koefisien (per 1 satuan pekerjaan), urut prioritas:
 *   1. Riwayat: baris RAB yang sudah DIKUNCI dengan rincian modal (qty ÷ volume), nama & satuan mirip.
 *   2. Standar: tabel benih berdasar AHSP / SNI (angka perkiraan, dibulatkan).
 * Saran hanya masuk ke rincian modal (RAP) baris itu lewat [Pakai]; harga jual klien tidak berubah.
 */
import type { CostCategory, RabHeader, RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { normalizeWorkName } from './rabCalc';
import { sameWallMat } from './rabWallMat';
import { COAT_DEFAULT, coatsInName, paintStepOf, samePaintStep, stripCoats } from './rabPaintCoats';

export interface CoefLine {
  cat: CostCategory;
  name: string;
  unit: string;
  /** Kebutuhan per 1 satuan pekerjaan. */
  coef: number;
  /** Kata kunci untuk mencari material di master Gudangku. */
  match?: string[];
}

export interface SeedEntry {
  label: string;
  /** Semua kelompok harus cocok (tiap kelompok: salah satu kata). */
  when: string[][];
  not?: string[];
  units: string[];
  lines: CoefLine[];
}

const SEMEN = ['semen', 'portland', ' pc '];
const PASIR_PASANG = ['pasir pasang', 'pasir'];
const M = 'MATERIAL' as const;
const U = 'UPAH' as const;
const A = 'ALAT' as const;

/** Tabel benih AHSP/SNI (disederhanakan; kepala tukang & mandor digabung ke pekerja). */
export const COEF_SEED: SeedEntry[] = [
  {
    label: 'Pasangan bata merah 1:4',
    when: [['bata merah', 'batu bata', 'bata']],
    not: ['ringan', 'hebel', 'celcon', 'batako'],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Bata merah', unit: 'bh', coef: 70, match: ['bata merah', 'batu bata'] },
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 11.5, match: SEMEN },
      { cat: M, name: 'Pasir pasang', unit: 'm3', coef: 0.043, match: PASIR_PASANG },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.1 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.3 },
    ],
  },
  {
    label: 'Pasangan bata ringan tebal 10 cm',
    when: [['hebel', 'bata ringan', 'celcon', 'blok ringan']],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Bata ringan 60x20x10', unit: 'bh', coef: 8.75, match: ['hebel', 'bata ringan', 'celcon'] },
      { cat: M, name: 'Perekat bata ringan', unit: 'kg', coef: 3.5, match: ['perekat', 'mortar', 'thinbed'] },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.1 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.2 },
    ],
  },
  {
    label: 'Pasang roster (semen & pasir perkiraan)',
    when: [['pasang roster']],
    not: ['tipe'],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 8, match: SEMEN },
      { cat: M, name: 'Pasir pasang', unit: 'm3', coef: 0.02, match: PASIR_PASANG },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.1 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.3 },
    ],
  },
  {
    label: 'Pasangan batako 40x20x10 (12,5 buah/m²; semen & pasir perkiraan)',
    when: [['batako', 'bataco', 'conblock']],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Batako 40x20x10', unit: 'bh', coef: 12.5, match: ['batako', 'bataco', 'conblock'] },
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 4, match: SEMEN },
      { cat: M, name: 'Pasir pasang', unit: 'm3', coef: 0.012, match: PASIR_PASANG },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.1 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.3 },
    ],
  },
  {
    label: 'Plesteran 1:4 tebal 15 mm',
    when: [['plester', 'plesteran']],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 6.24, match: SEMEN },
      { cat: M, name: 'Pasir pasang', unit: 'm3', coef: 0.024, match: PASIR_PASANG },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.15 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.33 },
    ],
  },
  {
    label: 'Acian',
    when: [['acian', 'aci']],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 3.25, match: SEMEN },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.1 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.2 },
    ],
  },
  {
    label: 'Cat tembok (plamir, 1 dasar, 2 penutup)',
    when: [['cat', 'pengecatan']],
    not: ['kusen', 'besi', 'kayu', 'pagar', 'genteng', 'atap', 'railing'],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Plamir tembok', unit: 'kg', coef: 0.1, match: ['plamir', 'dempul tembok'] },
      { cat: M, name: 'Cat dasar', unit: 'kg', coef: 0.1, match: ['cat dasar', 'sealer', 'alkali'] },
      { cat: M, name: 'Cat penutup', unit: 'kg', coef: 0.26, match: ['cat tembok', 'cat interior', 'cat eksterior', 'cat'] },
      { cat: U, name: 'Tukang cat', unit: 'OH', coef: 0.063 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.02 },
    ],
  },
  {
    label: 'Pasang keramik / granit lantai',
    when: [['keramik', 'granit', 'homogenous', 'marmer', 'teraso', 'tegel']],
    not: ['dinding', 'plint', 'bongkar', 'meja'],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Keramik / granit (+5% sisa potong)', unit: 'm2', coef: 1.05, match: ['keramik', 'granit'] },
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 10, match: SEMEN },
      { cat: M, name: 'Pasir pasang', unit: 'm3', coef: 0.045, match: PASIR_PASANG },
      { cat: M, name: 'Semen warna / nat', unit: 'kg', coef: 1.5, match: ['nat', 'semen warna', 'grout'] },
      { cat: U, name: 'Tukang keramik', unit: 'OH', coef: 0.35 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.7 },
    ],
  },
  {
    label: 'Pasang plint keramik',
    when: [['plint']],
    units: ['m', 'm1'],
    lines: [
      { cat: M, name: 'Plint keramik', unit: 'm', coef: 1.05, match: ['plint'] },
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 0.5, match: SEMEN },
      { cat: U, name: 'Tukang keramik', unit: 'OH', coef: 0.09 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.09 },
    ],
  },
  {
    label: 'Plafon gypsum 9 mm rangka hollow',
    when: [['plafon', 'plafond', 'gypsum']],
    not: ['cat', 'bongkar', 'list'],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Gypsum board 9 mm 120x240', unit: 'lbr', coef: 0.364, match: ['gypsum'] },
      { cat: M, name: 'Rangka hollow galvalum 4x4', unit: 'btg', coef: 0.9, match: ['hollow'] },
      { cat: M, name: 'Sekrup gypsum', unit: 'bh', coef: 20, match: ['sekrup gypsum', 'sekrup'] },
      { cat: U, name: 'Tukang plafon', unit: 'OH', coef: 0.25 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.1 },
    ],
  },
  {
    label: 'Beton mutu K-225 (manual / molen)',
    when: [['beton', 'cor', 'kolom', 'balok', 'sloof', 'plat', 'ring balk', 'poer']],
    not: ['bekisting', 'besi', 'pembesian', 'bongkar', 'lantai kerja', 'rabat'],
    units: ['m3'],
    lines: [
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 371, match: SEMEN },
      { cat: M, name: 'Pasir beton', unit: 'm3', coef: 0.5, match: ['pasir beton', 'pasir cor', 'pasir'] },
      { cat: M, name: 'Kerikil / split 1-2', unit: 'm3', coef: 0.78, match: ['split', 'kerikil', 'koral'] },
      { cat: A, name: 'Molen beton', unit: 'hari', coef: 0.25, match: ['molen', 'mixer'] },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.28 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 1.65 },
    ],
  },
  {
    label: 'Rabat beton K-100 tebal 7 cm',
    when: [['rabat']],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 17.3, match: SEMEN },
      { cat: M, name: 'Pasir beton', unit: 'm3', coef: 0.0434, match: ['pasir beton', 'pasir cor', 'pasir'] },
      { cat: M, name: 'Kerikil / split 1-2', unit: 'm3', coef: 0.0518, match: ['split', 'kerikil', 'koral'] },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.014 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.084 },
    ],
  },
  {
    label: 'Lantai kerja / rabat beton K-100',
    when: [['lantai kerja', 'rabat']],
    units: ['m3'],
    lines: [
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 247, match: SEMEN },
      { cat: M, name: 'Pasir beton', unit: 'm3', coef: 0.62, match: ['pasir beton', 'pasir cor', 'pasir'] },
      { cat: M, name: 'Kerikil / split 1-2', unit: 'm3', coef: 0.74, match: ['split', 'kerikil', 'koral'] },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.2 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 1.2 },
    ],
  },
  {
    label: 'Pembesian dengan besi polos / ulir',
    when: [['besi', 'pembesian', 'tulangan']],
    not: ['cat', 'pagar', 'railing', 'teralis', 'kanopi'],
    units: ['kg'],
    lines: [
      { cat: M, name: 'Besi beton (+5% potongan)', unit: 'kg', coef: 1.05, match: ['besi beton', 'besi ulir', 'besi polos', 'besi'] },
      { cat: M, name: 'Kawat bendrat', unit: 'kg', coef: 0.015, match: ['bendrat', 'kawat'] },
      { cat: U, name: 'Tukang besi', unit: 'OH', coef: 0.007 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.007 },
    ],
  },
  {
    label: 'Bekisting multiplek',
    when: [['bekisting', 'begisting', 'cetakan']],
    units: ['m2'],
    lines: [
      { cat: M, name: 'Kayu kelas III', unit: 'm3', coef: 0.04, match: ['kayu', 'usuk', 'reng'] },
      { cat: M, name: 'Multiplek 9 mm', unit: 'lbr', coef: 0.35, match: ['multiplek', 'plywood', 'triplek'] },
      { cat: M, name: 'Paku 5-12 cm', unit: 'kg', coef: 0.4, match: ['paku'] },
      { cat: M, name: 'Minyak bekisting', unit: 'ltr', coef: 0.2, match: ['minyak bekisting', 'oli'] },
      { cat: U, name: 'Tukang kayu', unit: 'OH', coef: 0.33 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.66 },
    ],
  },
  {
    label: 'Pondasi batu kali 1:4',
    when: [['batu kali', 'pondasi batu', 'batu belah']],
    units: ['m3'],
    lines: [
      { cat: M, name: 'Batu kali', unit: 'm3', coef: 1.2, match: ['batu kali', 'batu belah'] },
      { cat: M, name: 'Semen PC', unit: 'kg', coef: 163, match: SEMEN },
      { cat: M, name: 'Pasir pasang', unit: 'm3', coef: 0.52, match: PASIR_PASANG },
      { cat: U, name: 'Tukang batu', unit: 'OH', coef: 0.75 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 1.5 },
    ],
  },
  {
    label: 'Galian tanah',
    when: [['galian', 'gali']],
    units: ['m3'],
    lines: [{ cat: U, name: 'Pekerja', unit: 'OH', coef: 0.75 }],
  },
  {
    label: 'Urugan pasir',
    when: [['urug', 'urugan']],
    units: ['m3'],
    lines: [
      { cat: M, name: 'Pasir urug', unit: 'm3', coef: 1.2, match: ['pasir urug', 'pasir'] },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.3 },
    ],
  },
  {
    label: 'Pasang bouwplank',
    when: [['bouwplank', 'bowplank', 'uitzet']],
    units: ['m', 'm1'],
    lines: [
      { cat: M, name: 'Kayu kelas III', unit: 'm3', coef: 0.012, match: ['kayu', 'usuk', 'reng'] },
      { cat: M, name: 'Paku 5-12 cm', unit: 'kg', coef: 0.02, match: ['paku'] },
      { cat: U, name: 'Tukang kayu', unit: 'OH', coef: 0.1 },
      { cat: U, name: 'Pekerja', unit: 'OH', coef: 0.1 },
    ],
  },
];

/** Satuan dinormalkan: m²→m2, m³→m3, buah/pcs→bh, lembar→lbr, batang→btg, liter→ltr, m'/m1→m. */
export function normUnit(u: string): string {
  const s = (u || '').toLowerCase().replace(/\s/g, '').replace('²', '2').replace('³', '3');
  const map: Record<string, string> = {
    'm2': 'm2', 'meterpersegi': 'm2', 'm3': 'm3', 'kubik': 'm3', "m'": 'm', 'm1': 'm', 'm': 'm', 'ml': 'm', 'mlari': 'm',
    'bh': 'bh', 'buah': 'bh', 'pcs': 'bh', 'biji': 'bh', 'lbr': 'lbr', 'lembar': 'lbr', 'btg': 'btg', 'batang': 'btg',
    'ltr': 'ltr', 'liter': 'ltr', 'l': 'ltr', 'kg': 'kg', 'sak': 'sak', 'zak': 'sak', 'oh': 'oh', 'hari': 'hari', 'hr': 'hari',
  };
  return map[s] ?? s;
}

function hasWord(text: string, w: string): boolean {
  return ` ${text} `.includes(` ${normalizeWorkName(w)} `) || (w.includes(' ') && text.includes(normalizeWorkName(w)));
}

/**
 * Update 22 Des: koefisien cat per lapis (AHSP 1 plamir + 1 dasar + 2 penutup dibagi per lapis), jumlah lapis dari uraian.
 * `hasAlkaliRow` = lembar RAB sudah punya baris cat alkali sendiri → plamir & cat dasar tidak dihitung lagi di baris cat dinding.
 */
function paintSeed(workName: string, hasAlkaliRow: boolean): SeedEntry | null {
  const step = paintStepOf(workName);
  if (!step) return null;
  const base = { when: [], units: ['m2'] };
  const upah = (lapis: number): CoefLine[] => [
    { cat: U, name: 'Tukang cat', unit: 'OH', coef: r4(0.01575 * lapis) },
    { cat: U, name: 'Pekerja', unit: 'OH', coef: r4(0.005 * lapis) },
  ];
  if (step === 'AMPLAS')
    return {
      ...base,
      label: 'Pengamplasan dinding setelah acian (perkiraan, bukan AHSP)',
      lines: [
        { cat: M, name: 'Amplas', unit: 'lbr', coef: 0.1, match: ['amplas'] },
        { cat: U, name: 'Tukang cat', unit: 'OH', coef: 0.02 },
      ],
    };
  const plafon = /plafon|plafond|gypsum/.test(normalizeWorkName(workName));
  if (step === 'ALKALI') {
    const n = coatsInName(workName) ?? COAT_DEFAULT.ALKALI;
    return {
      ...base,
      label: `Cat alkali / cat dasar ${n} lapis`,
      lines: [{ cat: M, name: 'Cat alkali (alkali resisting primer)', unit: 'kg', coef: r4(0.1 * n), match: ['alkali', 'cat dasar', 'sealer'] }, ...upah(n)],
    };
  }
  const n = coatsInName(workName) ?? COAT_DEFAULT[plafon ? 'PLAFON' : 'DINDING'];
  const dasar = plafon || !hasAlkaliRow || /alkali|cat dasar|sealer|primer/i.test(workName);
  return {
    ...base,
    label: `Cat ${plafon ? 'plafon' : 'tembok'} ${n} lapis${dasar ? ' + plamir & 1 cat dasar' : ' (cat alkali di baris sendiri)'}`,
    lines: [
      ...(dasar
        ? ([
            { cat: M, name: 'Plamir tembok', unit: 'kg', coef: 0.1, match: ['plamir', 'dempul tembok'] },
            { cat: M, name: 'Cat dasar', unit: 'kg', coef: 0.1, match: ['cat dasar', 'sealer', 'alkali'] },
          ] as CoefLine[])
        : []),
      { cat: M, name: 'Cat penutup', unit: 'kg', coef: r4(0.13 * n), match: ['cat tembok', 'cat interior', 'cat eksterior', 'cat'] },
      ...upah(n + (dasar ? 2 : 0)),
    ],
  };
}
const r4 = (v: number) => Math.round(v * 10000) / 10000;

export function seedFor(workName: string, unit: string, opts: { hasAlkaliRow?: boolean } = {}): SeedEntry | null {
  const t = normalizeWorkName(workName);
  const u = normUnit(unit);
  if (u === 'm2') {
    const p = paintSeed(workName, !!opts.hasAlkaliRow);
    if (p) return p;
  }
  return (
    COEF_SEED.find(
      (e) => e.units.includes(u) && e.when.every((grp) => grp.some((w) => hasWord(t, w))) && !(e.not || []).some((w) => hasWord(t, w))
    ) || null
  );
}

function tokens(s: string): Set<string> {
  return new Set(normalizeWorkName(s).split(' ').filter((x) => x.length > 1));
}
function similarity(a: string, b: string): number {
  const A1 = tokens(a);
  const B1 = tokens(b);
  if (!A1.size || !B1.size) return 0;
  let inter = 0;
  A1.forEach((x) => B1.has(x) && inter++);
  return inter / (A1.size + B1.size - inter);
}

export interface HistorySource {
  rabCode: string;
  workName: string;
  lines: CoefLine[];
  score: number;
}

/** Koefisien dari RAB terkunci yang paling mirip (nama ≥ 60% mirip, satuan sama, ada rincian). */
export function historyFor(
  item: Pick<RabWorkItem, 'id' | 'work_name' | 'unit'>,
  headers: RabHeader[],
  items: RabWorkItem[],
  breakdowns: RabRapBreakdown[]
): HistorySource | null {
  const locked = new Map(headers.filter((h) => h.status === 'LOCKED').map((h) => [h.id, h]));
  const u = normUnit(item.unit);
  const byItem = new Map<string, RabRapBreakdown[]>();
  breakdowns.forEach((b) => byItem.set(b.work_item_id, [...(byItem.get(b.work_item_id) || []), b]));
  let best: { it: RabWorkItem; h: RabHeader; score: number } | null = null;
  for (const it of items) {
    const h = locked.get(it.rab_id);
    if (!h || it.id === item.id || normUnit(it.unit) !== u || !(Number(it.volume) > 0) || !byItem.get(it.id)?.length) continue;
    // Update 22 Des: amplas / alkali / cat tidak saling meniru; jumlah lapis berbeda → koefisien riwayat tidak dipakai.
    if (!samePaintStep(item.work_name, it.work_name) || !sameWallMat(item.work_name, it.work_name)) continue;
    const ca = coatsInName(item.work_name);
    const cb = coatsInName(it.work_name);
    if (paintStepOf(item.work_name) && ca != null && cb != null && ca !== cb) continue;
    const score = similarity(stripCoats(item.work_name), stripCoats(it.work_name));
    if (score < 0.6) continue;
    if (!best || score > best.score || (score === best.score && (h.locked_at || '') > (best.h.locked_at || ''))) best = { it, h, score };
  }
  if (!best) return null;
  const vol = Number(best.it.volume);
  return {
    rabCode: best.h.rab_code,
    workName: best.it.work_name,
    score: best.score,
    lines: byItem.get(best.it.id)!.map((b) => ({ cat: b.cost_category, name: b.item_name, unit: b.unit, coef: Number(b.qty) / vol })),
  };
}

/** Harga modal terakhir untuk nama + satuan yang sama dari rincian RAB mana pun (dipelajari). */
export function learnedPrice(name: string, unit: string, breakdowns: RabRapBreakdown[]): number | null {
  const n = normalizeWorkName(name);
  const u = normUnit(unit);
  const hit = breakdowns
    .filter((b) => Number(b.unit_price_rap) > 0 && normalizeWorkName(b.item_name) === n && normUnit(b.unit) === u)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return hit ? Number(hit.unit_price_rap) : null;
}
