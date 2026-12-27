/**
 * 27 Des: mesin hitung Kalkulator Editor DWG. Ekspresi memakai satuan (m, cm, mm, m², m³, °, %), angka gaya Indonesia
 * (koma desimal, titik ribuan), dan keterangan dalam [kurung siku] yang tidak ikut dihitung.
 */
export interface CalcVal {
  v: number;
  /** Pangkat meter: 0 = angka biasa, 1 = m, 2 = m², 3 = m³. */
  d: number;
  /** Sudut dalam derajat. */
  deg?: boolean;
  /** Ditulis sebagai persen (v sudah dibagi 100). */
  pct?: boolean;
}
export type CalcOut = { ok: true; val: CalcVal; notes: string[] } | { ok: false; error: string; /** Ekspresinya belum selesai diketik. */ open?: boolean };

const UNIT: Record<string, [number, number]> = { mm: [0.001, 1], cm: [0.01, 1], dm: [0.1, 1], m: [1, 1], km: [1000, 1], ha: [10000, 2], are: [100, 2] };
const UNIT_NAME = ['', 'm', 'm²', 'm³'];
const FN = new Set(['akar', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'abs', 'bulat', 'naik', 'turun']);

const grouped = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: n }));
const plain = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: n, useGrouping: false }));
/** Angka yang sangat kecil diberi desimal lebih banyak supaya tidak terbaca 0. */
const places = (v: number, max: number) => {
  const a = Math.abs(v);
  return a > 0 && a < 0.01 ? Math.min(8, Math.max(max, 2 - Math.floor(Math.log10(a)))) : max;
};
export const calcNum = (v: number, max = 3) => grouped[places(v, max)].format(v || 0);
/** Tanpa titik ribuan: aman ditempel ke isian angka dan dibaca ulang oleh kalkulator. */
export const calcRaw = (v: number, max = 3) => plain[places(v, max)].format(v || 0);
export const calcUnit = (q: CalcVal) => (q.deg ? '°' : UNIT_NAME[q.d] ?? `m^${q.d}`);
const join = (n: string, u: string) => (u === '°' || !u ? n + u : `${n} ${u}`);
export const calcText = (q: CalcVal) => join(calcNum(q.v), calcUnit(q));
/** Hasil yang bisa dimasukkan lagi ke ekspresi. */
export const calcToken = (q: CalcVal, label?: string) => join(calcRaw(q.v), calcUnit(q)) + (label ? ` [${label.replace(/[[\]]/g, '')}]` : '');
/** Nilai yang sama dalam satuan lain, atau kosong. */
export function calcAlso(q: CalcVal): string {
  if (q.deg) return `kemiringan ${Math.abs(q.v) < 89.95 ? `${calcNum(Math.tan((q.v * Math.PI) / 180) * 100, 2)}%` : 'tegak'}`;
  if (q.d === 1) return `${calcNum(q.v * 100, 1)} cm`;
  if (q.d === 2) return Math.abs(q.v) < 1 ? `${calcNum(q.v * 1e4, 1)} cm²` : `${calcNum(q.v / 100)} are`;
  if (q.d === 3) return `${calcNum(q.v * 1000, 1)} liter`;
  return '';
}

type Tok = { k: 'N'; v: number } | { k: 'U'; f: number; d: number; deg?: boolean } | { k: 'F'; s: string } | { k: 'O'; s: string };
class CalcError extends Error {
  constructor(m: string, readonly open = false) {
    super(m);
  }
}

function readNumber(s: string, notes: string[]): number {
  if (s.includes(',')) {
    const [a, b, more] = s.split(',');
    if (more !== undefined || b.includes('.')) throw new CalcError(`Angka "${s}" tidak terbaca`);
    if (a.includes('.') && !/^\d{1,3}(\.\d{3})+$/.test(a)) throw new CalcError(`Angka "${s}" tidak terbaca`);
    return Number(`${a.replace(/\./g, '') || '0'}.${b || '0'}`);
  }
  if (!s.includes('.')) return Number(s);
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) {
    const v = Number(s.replace(/\./g, ''));
    notes.push(`${s} dibaca ${plain[0].format(v)}. Pakai koma untuk desimal.`);
    return v;
  }
  if (s.split('.').length > 2 || s === '.') throw new CalcError(`Angka "${s}" tidak terbaca`);
  return Number(s);
}

function lex(src: string, notes: string[]): Tok[] {
  const s = src.replace(/\[[^\]]*(\]|$)/g, ' ').toLowerCase();
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const r = s.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^\s+/.exec(r))) i += m[0].length;
    else if ((m = /^[\d.,]+/.exec(r))) {
      out.push({ k: 'N', v: readNumber(m[0], notes) });
      i += m[0].length;
    } else if ((m = /^(\*\*|\^)/.exec(r))) {
      out.push({ k: 'O', s: '^' });
      i += m[0].length;
    } else if ((m = /^(derajat|deg(?![a-z])|°)/.exec(r))) {
      out.push({ k: 'U', f: 1, d: 0, deg: true });
      i += m[0].length;
    } else if ((m = /^(dari|of|kali)(?![a-z])/.exec(r))) {
      out.push({ k: 'O', s: '×' });
      i += m[0].length;
    } else if ((m = /^bagi(?![a-z])/.exec(r))) {
      out.push({ k: 'O', s: '÷' });
      i += m[0].length;
    } else if ((m = /^(meter persegi|meter)(?![a-z])/.exec(r))) {
      out.push({ k: 'U', f: 1, d: m[1] === 'meter' ? 1 : 2 });
      i += m[0].length;
    } else if ((m = /^(mm|cm|dm|km|m)(?:\s*\^\s*([23])|([²³23]))?(?![a-wyz\d])/.exec(r)) || (m = /^(ha|are)(?![a-z])/.exec(r))) {
      const [f, d] = UNIT[m[1]];
      const p = { '²': 2, '³': 3, '2': 2, '3': 3 }[m[2] ?? m[3] ?? ''] ?? 1;
      out.push({ k: 'U', f: f ** p, d: d * p });
      i += m[0].length;
    } else if ((m = /^[a-z]+/.exec(r)) && FN.has(m[0])) {
      out.push({ k: 'F', s: m[0] });
      i += m[0].length;
    } else if (/^x/.test(r)) {
      out.push({ k: 'O', s: '×' });
      i++;
    } else if ((m = /^[-+*/×÷·:()%−–√π]/.exec(r))) {
      const c = m[0];
      if (c === '√') out.push({ k: 'F', s: 'akar' });
      else if (c === 'π') out.push({ k: 'N', v: Math.PI });
      else out.push({ k: 'O', s: { '*': '×', '·': '×', '/': '÷', ':': '÷', '−': '-', '–': '-' }[c] ?? c });
      i++;
    } else {
      const w = /^([a-z]+|.)/.exec(r)![0];
      throw new CalcError(`"${w}" tidak dikenali`, i + w.length === s.length);
    }
  }
  return out;
}

const RAD = Math.PI / 180;
const flat = (q: CalcVal): CalcVal => ({ v: q.v, d: q.d, ...(q.deg ? { deg: true } : {}) });

/** Hitung ekspresi. Kosong = null. */
export function calcEval(src: string): CalcOut | null {
  const notes: string[] = [];
  try {
    const t = lex(src, notes);
    if (!t.length) return null;
    let i = 0;
    const op = (s: string) => {
      const q = t[i];
      if (q?.k !== 'O' || q.s !== s) return false;
      i++;
      return true;
    };
    const sum = (): CalcVal => {
      let a = term();
      for (;;) {
        const sg = op('+') ? 1 : op('-') ? -1 : 0;
        if (!sg) return a;
        const b = term();
        // 200 + 10% = tambah sepersepuluh dari 200.
        if (b.pct && !a.pct) {
          a = { ...flat(a), v: a.v * (1 + sg * b.v) };
          continue;
        }
        if (a.pct && b.pct) {
          a = { v: a.v + sg * b.v, d: 0, pct: true };
          continue;
        }
        let d = a.d;
        if (a.d !== b.d) {
          if (a.d && b.d) throw new CalcError(`${UNIT_NAME[a.d] ?? 'Satuan ini'} dan ${UNIT_NAME[b.d] ?? 'satuan itu'} tidak bisa ${sg > 0 ? 'dijumlahkan' : 'dikurangkan'}`);
          if (a.deg || b.deg) throw new CalcError('Sudut dan ukuran tidak bisa dijumlahkan');
          d = a.d || b.d;
          notes.push(`Angka tanpa satuan dibaca ${UNIT_NAME[d] ?? 'sama'}.`);
        }
        a = { v: a.v + sg * b.v, d, ...(a.deg || b.deg ? { deg: true } : {}) };
      }
    };
    const term = (): CalcVal => {
      let a = unary();
      for (;;) {
        const q = t[i];
        const div = q?.k === 'O' && q.s === '÷';
        // 2(3 + 4) = perkalian.
        const paren = q?.k === 'O' && q.s === '(';
        if (!(q?.k === 'O' && (q.s === '×' || div)) && !paren && q?.k !== 'F') return a;
        if (!paren && q.k !== 'F') i++;
        const b = unary();
        if (div && b.v === 0) throw new CalcError('Tidak bisa dibagi nol');
        a = { v: div ? a.v / b.v : a.v * b.v, d: div ? a.d - b.d : a.d + b.d, ...((a.deg && !b.deg) || (b.deg && !a.deg && !div) ? { deg: true } : {}) };
      }
    };
    const unary = (): CalcVal => {
      if (op('-')) {
        const a = unary();
        return { ...a, v: -a.v };
      }
      if (op('+')) return unary();
      return power();
    };
    const power = (): CalcVal => {
      const a = post();
      if (!op('^')) return a;
      const b = unary();
      if (b.d || (a.d && !Number.isInteger(b.v))) throw new CalcError('Pangkat harus angka bulat tanpa satuan');
      return { v: a.v ** b.v, d: a.d * b.v };
    };
    const post = (): CalcVal => {
      let a = atom();
      for (;;) {
        const q = t[i];
        if (q?.k === 'U') {
          if (a.d || a.deg) throw new CalcError('Satuannya tertulis dua kali');
          i++;
          a = q.deg ? { v: a.v, d: 0, deg: true } : { v: a.v * q.f, d: q.d };
        } else if (op('%')) a = { v: a.v / 100, d: a.d, pct: !a.d };
        else return a;
      }
    };
    const atom = (): CalcVal => {
      const q = t[i];
      if (!q) throw new CalcError('Belum lengkap', true);
      if (q.k === 'N') {
        i++;
        return { v: q.v, d: 0 };
      }
      if (q.k === 'F') {
        i++;
        return fn(q.s, post());
      }
      if (op('(')) {
        const a = sum();
        // Kurung tutup di ujung boleh lupa.
        if (!op(')') && i < t.length) throw new CalcError('Kurungnya belum ditutup');
        return flat(a);
      }
      throw new CalcError(q.k === 'U' ? 'Satuan harus sesudah angka' : `"${q.s}" tidak pada tempatnya`);
    };
    const fn = (s: string, a: CalcVal): CalcVal => {
      if (s === 'akar' || s === 'sqrt') {
        if (a.v < 0) throw new CalcError('Akar dari angka minus tidak ada');
        if (a.d % 2) throw new CalcError('Akar hanya untuk angka biasa atau m²');
        return { v: Math.sqrt(a.v), d: a.d / 2 };
      }
      if (s === 'abs') return { ...flat(a), v: Math.abs(a.v) };
      if (s === 'bulat') return { ...flat(a), v: Math.round(a.v) };
      if (s === 'naik') return { ...flat(a), v: Math.ceil(a.v - 1e-9) };
      if (s === 'turun') return { ...flat(a), v: Math.floor(a.v + 1e-9) };
      if (a.d) throw new CalcError(`${s} memakai ${s[0] === 'a' ? 'angka biasa' : 'sudut dalam derajat'}`);
      if (s === 'sin') return { v: Math.sin(a.v * RAD), d: 0 };
      if (s === 'cos') return { v: Math.cos(a.v * RAD), d: 0 };
      if (s === 'tan') {
        if (Math.abs(Math.cos(a.v * RAD)) < 1e-12) throw new CalcError('tan 90° tidak ada nilainya');
        return { v: Math.tan(a.v * RAD), d: 0 };
      }
      if (s !== 'atan' && Math.abs(a.v) > 1) throw new CalcError(`${s} hanya untuk angka −1 sampai 1`);
      return { v: (s === 'asin' ? Math.asin(a.v) : s === 'acos' ? Math.acos(a.v) : Math.atan(a.v)) / RAD, d: 0, deg: true };
    };
    const a = sum();
    if (i < t.length) {
      const q = t[i];
      throw new CalcError(q.k === 'O' ? `"${q.s}" tidak pada tempatnya` : 'Tanda hitung di antara dua angka belum ada');
    }
    if (a.d < 0 || a.d > 3 || !Number.isInteger(a.d)) throw new CalcError('Satuan hasilnya bukan m, m², atau m³');
    if (!Number.isFinite(a.v)) throw new CalcError('Hasilnya terlalu besar');
    // Sisa pembulatan biner (0,1 + 0,2) tidak ikut tampil.
    const v = Number(a.v.toPrecision(12));
    return { ok: true, val: { ...flat(a), v }, notes: [...new Set(notes)] };
  } catch (e) {
    if (e instanceof CalcError) return { ok: false, error: e.message, open: e.open };
    throw e;
  }
}

/** Sambungkan angka baru ke ekspresi: di belakang angka = dijumlah, di belakang tanda hitung = dilanjutkan. */
export function calcAppend(expr: string, token: string): string {
  const s = expr.trimEnd();
  const tail = s.replace(/\[[^\]]*\]\s*$/, '').trimEnd();
  if (!s) return token;
  return /([-+*/×÷^(:−√]|\b(dari|kali|bagi|x)|\d\s*x)$/i.test(tail) ? `${s} ${token}` : `${s} + ${token}`;
}
/** Buang angka yang diambil dari denah beserta tanda tambahnya; null = tidak ada di ekspresi. */
export function calcDrop(expr: string, token: string): string | null {
  const at = expr.lastIndexOf(token);
  if (at < 0) return null;
  const a = expr.slice(0, at).trimEnd();
  const b = expr.slice(at + token.length).trimStart();
  if (/\+$/.test(a)) return [a.slice(0, -1).trimEnd(), b].filter(Boolean).join(' ');
  return [a, !a && /^\+/.test(b) ? b.slice(1).trimStart() : b].filter(Boolean).join(' ');
}

// ---------------------------------------------------------------- segitiga siku-siku

export type TriKey = 'a' | 't' | 'c' | 's' | 'g';
/** Dua isian apa pun dari alas, tinggi, sisi miring, sudut (°) atau kemiringan (%) → sisanya. */
export function solveTri(q: Partial<Record<TriKey, number>>): { ok: true; out: Record<TriKey, number> } | { ok: false; error: string } | null {
  const bad = (error: string) => ({ ok: false as const, error });
  const s = q.s ?? (q.g != null ? Math.atan(q.g / 100) / RAD : undefined);
  const { a, t, c } = q;
  if ([a, t, c].some((v) => v != null && !(v > 0))) return bad('Panjang harus lebih dari 0');
  if (s != null && !(s > 0 && s < 90)) return bad('Sudut harus di antara 0° dan 90°');
  const done = (A: number, T: number) => ({ ok: true as const, out: { a: A, t: T, c: Math.hypot(A, T), s: Math.atan2(T, A) / RAD, g: (T / A) * 100 } });
  if (a != null && t != null) return done(a, t);
  if (c != null && (a != null || t != null)) {
    const leg = (a ?? t)!;
    if (c <= leg) return bad('Sisi miring harus lebih panjang dari alas dan tingginya');
    const o = Math.sqrt(c * c - leg * leg);
    return a != null ? done(a, o) : done(o, leg);
  }
  if (s == null) return null;
  const k = s * RAD;
  if (a != null) return done(a, a * Math.tan(k));
  if (t != null) return done(t / Math.tan(k), t);
  if (c != null) return done(c * Math.cos(k), c * Math.sin(k));
  return null;
}
