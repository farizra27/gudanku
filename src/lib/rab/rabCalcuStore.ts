/**
 * 27 Des: isi kalkulator disimpan di luar React supaya mengetik di sini tidak menggambar ulang seluruh editor, dan rumusnya
 * tetap ada saat panel ditutup lalu dibuka lagi. Riwayat diingat per perangkat.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { calcAppend, calcDrop, calcRaw, calcToken } from './rabCalcu';
import type { AngleHit, PickHit } from './rabCalcuPick';

export interface CalcMark extends PickHit {
  token: string;
}
export interface CalcPast {
  /** Rumus atau nama hitungannya. */
  src: string;
  out: string;
  /** Hasil untuk dimasukkan lagi ke rumus. */
  token: string;
}
/** Isian angka di editor yang terakhir disentuh: tujuan tombol Isi. */
export interface CalcField {
  el: HTMLInputElement;
  label: string;
  /** Satuan isiannya: m, cm, atau tidak diketahui. */
  unit: 'm' | 'cm' | '';
  /** Hanya menerima bilangan bulat. */
  int: boolean;
}
interface State {
  field: CalcField | null;
  expr: string;
  marks: CalcMark[];
  angle: AngleHit | null;
  past: CalcPast[];
}

const KEY = 'rabku.dwg.kalkulator';
const MAX = 30;
let st: State = { field: null, expr: '', marks: [], angle: null, past: [] };
let loaded = false;
const subs = new Set<() => void>();
const put = (p: Partial<State>) => {
  st = { ...st, ...p };
  subs.forEach((f) => f());
};
const load = () => {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    const q = JSON.parse(window.localStorage.getItem(KEY) || '[]');
    if (Array.isArray(q)) st = { ...st, past: q.filter((x) => x && typeof x.src === 'string' && typeof x.out === 'string' && typeof x.token === 'string').slice(0, MAX) };
  } catch {
    /* abaikan */
  }
};
const EMPTY = st;
export const useCalc = (): State =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => {
      load();
      return st;
    },
    () => EMPTY,
  );

const savePast = (past: CalcPast[]) => {
  put({ past });
  try {
    window.localStorage.setItem(KEY, JSON.stringify(past));
  } catch {
    /* abaikan */
  }
};

export const calc = {
  /** Sorotan di denah ikut hilang bila angkanya dihapus dari rumus. */
  set: (expr: string) => put({ expr, marks: st.marks.filter((m) => expr.includes(m.token)) }),
  add: (token: string) => put({ expr: calcAppend(st.expr, token) }),
  /** Klik objek = masuk ke rumus; klik lagi = keluar. */
  toggle: (h: PickHit) => {
    const old = st.marks.find((m) => m.id === h.id);
    const less = old && calcDrop(st.expr, old.token);
    if (old && less != null) return put({ expr: less, marks: st.marks.filter((m) => m !== old) });
    const token = calcToken(h.val, h.label);
    put({ expr: calcAppend(st.expr, token), marks: [...st.marks.filter((m) => m.id !== h.id), { ...h, token }] });
  },
  angle: (angle: AngleHit | null) => put({ angle }),
  keep: (p: CalcPast) => {
    if (st.past[0]?.src === p.src && st.past[0]?.out === p.out) return;
    savePast([p, ...st.past.filter((q) => q.src !== p.src || q.out !== p.out)].slice(0, MAX));
  },
  forget: () => savePast([]),
};

// ---------------------------------------------------------------- isian editor

const fieldOf = (el: HTMLInputElement): CalcField => {
  const own = el.getAttribute('aria-label') || Array.from(el.labels || [], (l) => l.textContent || '').join(' ') || el.placeholder || '';
  // Satuan sering ditulis di samping isiannya, bukan di namanya.
  const near = [own, el.parentElement?.textContent || '', el.parentElement?.parentElement?.textContent || ''].filter((t) => t.length < 60);
  const hit = near.map((t) => /(^|[^a-z²³])(cm|m)(?![a-z²³])/i.exec(t)?.[2].toLowerCase()).find(Boolean);
  const label = own.replace(/\s+/g, ' ').trim();
  return { el, label: label.length > 34 ? `${label.slice(0, 33)}…` : label || 'isian terakhir', unit: hit === 'cm' || hit === 'm' ? hit : '', int: el.type !== 'number' && el.inputMode === 'numeric' };
};
export const fieldAlive = (f: CalcField | null): f is CalcField => !!f && f.el.isConnected && !f.el.disabled && !f.el.readOnly && f.el.getClientRects().length > 0;

/** Ingat isian angka yang terakhir disentuh selama editor terbuka. */
export function useCalcField() {
  useEffect(() => {
    const on = (e: FocusEvent) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || el.closest('[data-calc]') || el.disabled || el.readOnly) return;
      if (el.type === 'number' || (el.type === 'text' && /^(decimal|numeric)$/.test(el.inputMode))) put({ field: fieldOf(el) });
    };
    document.addEventListener('focusin', on);
    return () => {
      document.removeEventListener('focusin', on);
      put({ field: null, marks: [], angle: null });
    };
  }, []);
}

const write = (el: HTMLInputElement, v: number, max: number) => {
  const t = el.type === 'number' ? String(Number(v.toFixed(max))) : calcRaw(Number(v.toFixed(max)), max);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, t);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
/** Tulis angka ke isian seolah diketik, lalu tinggalkan isiannya supaya tersimpan. */
export function fillField(f: CalcField, v: number, done: (shown: string) => void) {
  const { el } = f;
  el.focus({ preventScroll: true });
  write(el, v, f.int ? 0 : 3);
  window.setTimeout(() => {
    // Isian memotong desimal yang kelebihan; dibulatkan, bukan dipotong.
    const got = (el.value.split(el.type === 'number' ? '.' : ',')[1] || '').length;
    if (!f.int && got < 3 && Math.abs(Number(v.toFixed(3)) - Number(v.toFixed(got))) > 1e-9) write(el, v, got);
    window.setTimeout(() => {
      el.blur();
      window.setTimeout(() => done(el.value), 0);
    }, 0);
  }, 0);
}
