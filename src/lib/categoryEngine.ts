// ============================================================================
// Notulen 3 — Master Kategori, Auto-Detect Kategori 2 Lapis & Standar Format ID
// Modul murni (tanpa akses database) agar bisa dipakai di form UI & engine.
// ============================================================================
import type { CategoryType, MasterCategory } from '@/types/database';

const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

export interface StandardCategorySeed {
  category_name: string;
  category_type: CategoryType;
  prefix_code: string;
  is_default_standby: boolean;
  auto_keywords: string;
}

// 14 Kategori Standar (Notulen 3 Bagian A.1)
export const STANDARD_CATEGORIES: StandardCategorySeed[] = [
  {
    category_name: 'Alat Berat',
    category_type: 'ASET',
    prefix_code: 'ALB',
    is_default_standby: false,
    auto_keywords: 'excavator, beko, backhoe, bulldozer, stamper, baby roller, vibro roller, crane, forklift, dump truck, wales, loader',
  },
  {
    category_name: 'Mesin & Power Tools',
    category_type: 'ASET',
    prefix_code: 'MSN',
    is_default_standby: false,
    auto_keywords: 'mesin, molen, bor, gerinda, genset, pompa air, jack hammer, bobok, compressor, kompresor, gergaji mesin, circular saw, mesin las, trafo las, vibrator, planer, serut, blower, mixer',
  },
  {
    category_name: 'Perkakas Tangan',
    category_type: 'ASET',
    prefix_code: 'PKT',
    is_default_standby: true,
    auto_keywords: 'cangkul, sekop, palu, linggis, gergaji tangan, tang, obeng, kunci pas, kunci ring, kunci inggris, sendok semen, roskam, cetok, ember, gerobak, arco, kape, pahat, betel, gunting besi, tatah',
  },
  {
    category_name: 'Alat Ukur',
    category_type: 'ASET',
    prefix_code: 'ALU',
    is_default_standby: true,
    auto_keywords: 'meteran, waterpass, water pass, laser, theodolite, teodolit, siku, unting, penggaris, jangka sorong, rambu ukur, total station, selang timbang',
  },
  {
    category_name: 'Scaffolding & Bekisting',
    category_type: 'ASET',
    prefix_code: 'SCF',
    is_default_standby: false,
    auto_keywords: 'scaffolding, steger, perancah, main frame, cross brace, jack base, u head, catwalk, bekisting, tiang perancah, pipe support',
  },
  {
    category_name: 'Semen & Agregat',
    category_type: 'MATERIAL',
    prefix_code: 'SMN',
    is_default_standby: false,
    auto_keywords: 'semen, mortar, pasir, kerikil, split, batu kali, batu split, sirtu, agregat, beton, ready mix, acian, perekat bata',
  },
  {
    category_name: 'Besi & Kawat',
    category_type: 'MATERIAL',
    prefix_code: 'BSI',
    is_default_standby: false,
    auto_keywords: 'besi, wiremesh, wire mesh, kawat, bendrat, baja ringan, hollow, plat besi, siku besi, unp, wf, cnp, reng',
  },
  {
    category_name: 'Hebel & Bata Dinding',
    category_type: 'MATERIAL',
    prefix_code: 'HBL',
    is_default_standby: false,
    auto_keywords: 'hebel, bata ringan, bata merah, batako, roster, bata, celcon, grand elephant',
  },
  {
    category_name: 'Bambu & Kayu',
    category_type: 'MATERIAL',
    prefix_code: 'BMB',
    is_default_standby: false,
    auto_keywords: 'bambu, kayu, triplek, multiplek, plywood, papan, balok, kaso, usuk, dolken, mdf',
  },
  {
    category_name: 'Pemipaan & Sanitasi',
    category_type: 'MATERIAL',
    prefix_code: 'PMP',
    is_default_standby: false,
    auto_keywords: 'pipa, pvc, ppr, elbow, tee, sock, keran, kran, closet, kloset, wastafel, shower, floor drain, septic, toren, water heater, stop kran, fitting',
  },
  {
    category_name: 'Keramik & Granit',
    category_type: 'MATERIAL',
    prefix_code: 'KRM',
    is_default_standby: false,
    auto_keywords: 'keramik, granit, homogenous, marmer, mozaik, roman, platinum, mulia, niro, nat keramik, list keramik',
  },
  {
    category_name: 'Cat & Kimia Bangunan',
    category_type: 'MATERIAL',
    prefix_code: 'CAT',
    is_default_standby: false,
    auto_keywords: 'cat, plamir, dempul, thinner, waterproofing, sika, aquaproof, no drop, lem pipa, lem, sealant, silicone, epoxy, meni, primer, pelapis, additive, kuas cat, roll cat',
  },
  {
    category_name: 'Consumable & Aksesoris Kerja',
    category_type: 'MATERIAL',
    prefix_code: 'CSM',
    is_default_standby: false,
    auto_keywords: 'mata bor, mata gerinda, batu gerinda, batu potong, isi cutter, cutter, amplas, kawat las, elektroda, paku, sekrup, baut, mur, dynabolt, fischer, lakban, sarung tangan, masker, helm, rompi, tali, terpal, karung, plastik cor, benang',
  },
  {
    category_name: 'Finishing & Aksesoris Umum',
    category_type: 'MATERIAL',
    prefix_code: 'FNS',
    is_default_standby: false,
    auto_keywords: 'gypsum, plafon, list plafon, kusen, pintu, jendela, engsel, handle, kunci pintu, gorden, kaca, aluminium, lampu, saklar, stop kontak, kabel, fitting lampu, wallpaper',
  },
];

// Pemetaan kategori lama (data QA Update 1/2) -> kategori standar. Kategori lama yang tidak
// terdaftar di sini tetap dipertahankan dan dibuatkan Master Kategori kustom.
export const LEGACY_CATEGORY_MAP: Record<string, string> = {
  mesin: 'Mesin & Power Tools',
  'alat gali manual': 'Perkakas Tangan',
  'peralatan kerja': 'Perkakas Tangan',
  'alat ukur': 'Alat Ukur',
  perancah: 'Scaffolding & Bekisting',
};

export function normalizeText(s: string): string {
  return (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function parseKeywords(raw: string | null | undefined): string[] {
  return (raw || '')
    .split(',')
    .map((k) => normalizeText(k))
    .filter(Boolean);
}

/**
 * Lapis 2 — Auto-select kategori berbasis kata kunci.
 * Prioritas frasa spesifik (lebih panjang / lebih banyak kata) lebih dulu:
 * "mata bor" -> CSM sebelum "bor" -> MSN; "lem pipa" -> CAT sebelum "pipa" -> PMP.
 */
export function detectCategoryByKeywords(
  text: string,
  categories: MasterCategory[],
  type?: CategoryType
): MasterCategory | null {
  const hay = ` ${normalizeText(text).replace(/[^a-z0-9 ]/g, ' ')} `.replace(/\s+/g, ' ');
  if (!hay.trim()) return null;
  let best: { cat: MasterCategory; score: number } | null = null;
  for (const cat of categories) {
    // Update 2 Des 2026: Tambah Aset juga mengenali kategori Consumable (misal "mata bor") agar bisa masuk Unit Set.
    if (type && cat.category_type !== type && !(type === 'ASET' && /consum|habis pakai/i.test(cat.category_name))) continue;
    for (const kw of parseKeywords(cat.auto_keywords)) {
      const needle = ` ${kw.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()} `;
      if (needle.trim() && hay.includes(needle)) {
        // skor: jumlah kata * 100 + panjang karakter -> frasa spesifik menang
        const score = needle.trim().split(' ').length * 100 + needle.trim().length;
        if (!best || score > best.score) best = { cat, score };
      }
    }
  }
  return best ? best.cat : null;
}

/** Saran prefix: 3 konsonan pertama nama kategori (fallback huruf berikutnya). */
export function suggestPrefixCode(categoryName: string): string {
  const clean = categoryName.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!clean) return '';
  const cons = clean.split('').filter((c) => !VOWELS.has(c));
  const out = cons.slice(0, 3);
  for (const ch of clean) {
    if (out.length >= 3) break;
    if (!out.includes(ch)) out.push(ch);
  }
  while (out.length < 3) out.push('X');
  return out.slice(0, 3).join('');
}

/** Saran prefix unik: jika bentrok, geser konsonan berikutnya / ganti huruf terakhir. */
export function suggestUniquePrefix(categoryName: string, taken: Set<string>): string {
  const base = suggestPrefixCode(categoryName);
  if (!base) return '';
  if (!taken.has(base)) return base;
  const clean = categoryName.replace(/[^a-zA-Z]/g, '').toUpperCase();
  const cons = Array.from(new Set(clean.split('').filter((c) => !VOWELS.has(c))));
  for (const ch of [...cons.slice(3), ...'BCDFGHJKLMNPQRSTVWXYZ'.split('')]) {
    const cand = `${base.slice(0, 2)}${ch}`;
    if (!taken.has(cand)) return cand;
  }
  return base;
}

export function sanitizePrefix(raw: string): string {
  return raw.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 3);
}

// ----------------------------------------------------------------------------
// FORMAT ID (Notulen 3 Bagian A.4)
// ID Master (Asset_SKUs & Materials) WAJIB memakai "-".
// ID Unit Satuan (Asset_Units) WAJIB rapat TANPA "-".
// ----------------------------------------------------------------------------

export function extractConsonants3(word: string, len = 3): string {
  const clean = word.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!clean) return 'XXX'.slice(0, len);
  const consonants = clean.split('').filter((ch) => !VOWELS.has(ch));
  if (consonants.length >= len) return consonants.slice(0, len).join('');
  const combined = [clean[0], ...clean.slice(1).split('').filter((ch) => !VOWELS.has(ch))];
  for (const ch of clean.slice(1)) {
    if (combined.length >= len) break;
    if (!combined.includes(ch)) combined.push(ch);
  }
  while (combined.length < len) combined.push('X');
  return combined.slice(0, len).join('');
}

// Kode warna baku agar konsisten dengan stiker yang sudah tercetak (misal ORG, NVY, BRU)
const COLOR_CODE_DICTIONARY: Record<string, string> = {
  biru: 'BRU',
  blue: 'BLU',
  merah: 'MRH',
  red: 'RED',
  hijau: 'HJU',
  green: 'GRN',
  kuning: 'KNG',
  yellow: 'YLW',
  orange: 'ORG',
  oranye: 'ORG',
  jingga: 'JGA',
  hitam: 'HTM',
  black: 'BLK',
  putih: 'PTH',
  white: 'WHT',
  abu: 'ABU',
  'abu abu': 'ABU',
  'abu-abu': 'ABU',
  grey: 'GRY',
  gray: 'GRY',
  silver: 'SLV',
  navy: 'NVY',
  coklat: 'CKL',
  cokelat: 'CKL',
  brown: 'BRN',
  ungu: 'UNG',
  pink: 'PNK',
  standar: 'STD',
};

export function colorCode(color: string): string {
  const key = normalizeText(color);
  if (!key) return 'STD';
  if (COLOR_CODE_DICTIONARY[key]) return COLOR_CODE_DICTIONARY[key];
  const firstWord = key.split(' ')[0];
  if (COLOR_CODE_DICTIONARY[firstWord]) return COLOR_CODE_DICTIONARY[firstWord];
  const clean = color.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!clean) return 'STD';
  // 1 huruf pertama + 2 konsonan berikutnya; bila kurang, pakai huruf terakhir
  const out = [clean[0], ...clean.slice(1).split('').filter((c) => !VOWELS.has(c)).slice(0, 2)];
  if (out.length < 3) out.push(clean[clean.length - 1]);
  while (out.length < 3) out.push('X');
  return out.slice(0, 3).join('');
}

function splitNameWords(name: string): string[] {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean);
}

/**
 * Ambil kata dasar nama (untuk 3 konsonan) + digit (3 angka) dari nama barang.
 * Kata yang sama dengan nama kategori (misal "Keramik" pada kategori Keramik) dan kata
 * murni angka/ukuran (40x40) diabaikan untuk kata dasar.
 */
export function parseNameForId(
  name: string,
  categoryName = ''
): { baseWord: string; digits: string | null } {
  const words = splitNameWords(name);
  if (words.length === 0) return { baseWord: 'BRG', digits: null };
  const catWords = new Set(splitNameWords(categoryName).map((w) => w.toLowerCase()));
  let digits: string | null = null;
  for (let i = words.length - 1; i >= 0; i--) {
    const m = words[i].match(/\d+/);
    if (m) {
      digits = m[0].slice(0, 3).padStart(3, '0');
      break;
    }
  }
  const alphaWords = words.filter((w) => /[a-zA-Z]{2,}/.test(w) && !/^\d/.test(w));
  const meaningful = alphaWords.filter((w) => !catWords.has(w.toLowerCase()));
  const pool = meaningful.length > 0 ? meaningful : alphaWords.length > 0 ? alphaWords : words;
  return { baseWord: pool[pool.length - 1], digits };
}

/** ID Master SKU Aset: [Prefix Kategori]-[3 konsonan nama]-[3 angka / 001] (contoh MSN-MKT-001). */
export function buildAssetSkuId(prefix: string, assetName: string, existing: Set<string>): string {
  const { baseWord, digits } = parseNameForId(assetName);
  const namePart = extractConsonants3(baseWord);
  const p = sanitizePrefix(prefix) || 'AST';
  const baseDigits = digits || '001';
  let candidate = `${p}-${namePart}-${baseDigits}`;
  let seq = Number(baseDigits) || 1;
  while (existing.has(candidate)) {
    seq += 1;
    candidate = `${p}-${namePart}-${String(seq).padStart(3, '0')}`;
  }
  return candidate;
}

export function sanitizeFactoryCode(raw: string | null | undefined): string {
  return (raw || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
}

/**
 * ID Master Material: [Prefix]-[3 konsonan nama]-[Kode Pabrik | 3 angka nama | 001]
 * Contoh: KRM-RMN-KIH097, SMN-RDT-050, PMP-PVC-001.
 */
export function buildMaterialId(
  prefix: string,
  materialName: string,
  factoryCode: string | null | undefined,
  existing: Set<string>,
  categoryName = ''
): string {
  const { baseWord, digits } = parseNameForId(materialName, categoryName);
  const namePart = extractConsonants3(baseWord);
  const p = sanitizePrefix(prefix) || 'MAT';
  const fc = sanitizeFactoryCode(factoryCode);
  if (fc) {
    let candidate = `${p}-${namePart}-${fc}`;
    let n = 2;
    while (existing.has(candidate)) {
      candidate = `${p}-${namePart}-${fc}${n}`;
      n += 1;
    }
    return candidate;
  }
  const baseDigits = digits || '001';
  let candidate = `${p}-${namePart}-${baseDigits}`;
  let seq = Number(baseDigits) || 1;
  while (existing.has(candidate)) {
    seq += 1;
    candidate = `${p}-${namePart}-${String(seq).padStart(3, '0')}`;
  }
  return candidate;
}

export function sanitizeSerial(raw: string | null | undefined): string {
  return (raw || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 20);
}

/**
 * ID Unit Satuan Aset (TANPA "-"), 1 ID = 1 unit:
 * - Dengan S/N : [3 konsonan nama][kode warna][S/N]      -> MKTBRU738KHN
 * - Tanpa S/N  : [3 konsonan nama][kode warna][3 angka]  -> TGRORG500, TGRORG50001, BSCNVY001
 */
export function buildUnitIds(
  assetName: string,
  color: string,
  serials: Array<string | null | undefined>,
  existing: Set<string>
): string[] {
  const { baseWord, digits } = parseNameForId(assetName);
  const namePart = extractConsonants3(baseWord);
  const prefix = `${namePart}${colorCode(color)}`;
  const taken = new Set(existing);
  const results: string[] = [];
  const totalWithoutSerial = serials.filter((s) => !sanitizeSerial(s)).length;

  let seqIdx = 1;
  for (const raw of serials) {
    const sn = sanitizeSerial(raw);
    if (sn) {
      let candidate = `${prefix}${sn}`;
      let n = 2;
      while (taken.has(candidate)) {
        candidate = `${prefix}${sn}${n}`;
        n += 1;
      }
      taken.add(candidate);
      results.push(candidate);
      continue;
    }
    if (digits) {
      const base = `${prefix}${digits}`;
      // Unit tunggal pertama memakai kode dasar (TGRORG500); berikutnya TGRORG50001, TGRORG50002, ...
      if (totalWithoutSerial === 1 && !taken.has(base)) {
        taken.add(base);
        results.push(base);
        continue;
      }
      let candidate = `${base}${String(seqIdx).padStart(2, '0')}`;
      while (taken.has(candidate)) {
        seqIdx += 1;
        candidate = `${base}${String(seqIdx).padStart(2, '0')}`;
      }
      seqIdx += 1;
      taken.add(candidate);
      results.push(candidate);
    } else {
      let candidate = `${prefix}${String(seqIdx).padStart(3, '0')}`;
      while (taken.has(candidate)) {
        seqIdx += 1;
        candidate = `${prefix}${String(seqIdx).padStart(3, '0')}`;
      }
      seqIdx += 1;
      taken.add(candidate);
      results.push(candidate);
    }
  }
  return results;
}

export function findCategoryByName(categories: MasterCategory[], name: string): MasterCategory | undefined {
  const n = normalizeText(name);
  return categories.find((c) => normalizeText(c.category_name) === n);
}

export function isWithinHours(iso: string | null | undefined, hours: number, nowMs = Date.now()): boolean {
  if (!iso) return false;
  const t = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).getTime();
  if (Number.isNaN(t)) return false;
  return nowMs - t >= 0 && nowMs - t <= hours * 3600 * 1000;
}
