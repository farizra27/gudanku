/**
 * Live RaB.Ku — selisih (delta) antar dua versi data JSON.
 *
 * Yang dikirim ke pengguna lain hanya bagian yang berubah, supaya dua orang yang mengedit bagian berbeda
 * (mis. ruangan berbeda, atau pintu dan kolom) tidak saling menimpa. Daftar berisi objek ber-`id` dibandingkan
 * per anggota; daftar lain dan nilai biasa diganti utuh. Bila satu hal yang sama diubah dua orang, yang
 * terakhir menang. Anggota yang sudah dihapus tidak dihidupkan lagi oleh ubahan orang lain.
 */
type Obj = Record<string, unknown>;

export type Delta =
  /** Ganti utuh. */
  | { v: unknown }
  /** Objek: kunci yang berubah + kunci yang dihapus. */
  | { o: Record<string, Delta>; r?: string[] }
  /** Daftar ber-id: ubahan per anggota, anggota baru (di belakang `after`), yang dihapus, urutan baru. */
  | { a: Record<string, Delta>; add?: { after: string | null; v: Obj }[]; del?: string[]; ord?: string[] };

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

function idsOf(x: unknown): string[] | null {
  if (!Array.isArray(x)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of x) {
    const id = isObj(e) ? e.id : undefined;
    if (typeof id !== 'string' || seen.has(id)) return null;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Selisih a → b; undefined bila sama. Nilai `undefined` dianggap tidak ada (sama seperti di JSON). */
export function diff(a: unknown, b: unknown): Delta | undefined {
  if (a === b) return undefined;
  if (isObj(a) && isObj(b)) {
    const o: Record<string, Delta> = {};
    const r: string[] = [];
    for (const k of Object.keys(b)) {
      if (b[k] === undefined) continue;
      const d = a[k] === undefined ? { v: b[k] } : diff(a[k], b[k]);
      if (d) o[k] = d;
    }
    for (const k of Object.keys(a)) if (a[k] !== undefined && b[k] === undefined) r.push(k);
    if (!r.length && !Object.keys(o).length) return undefined;
    return r.length ? { o, r } : { o };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const ia = idsOf(a);
    const ib = idsOf(b);
    if (ia && ib && (ia.length || ib.length)) {
      const A = new Map(ia.map((id, i) => [id, a[i]]));
      const inB = new Set(ib);
      const ch: Record<string, Delta> = {};
      const add: { after: string | null; v: Obj }[] = [];
      ib.forEach((id, i) => {
        if (!A.has(id)) add.push({ after: i ? ib[i - 1] : null, v: b[i] as Obj });
        else {
          const d = diff(A.get(id), b[i]);
          if (d) ch[id] = d;
        }
      });
      const del = ia.filter((id) => !inB.has(id));
      const keptA = ia.filter((id) => inB.has(id));
      const keptB = ib.filter((id) => A.has(id));
      const moved = keptA.some((id, i) => id !== keptB[i]);
      if (!add.length && !del.length && !moved && !Object.keys(ch).length) return undefined;
      return { a: ch, ...(add.length ? { add } : {}), ...(del.length ? { del } : {}), ...(moved ? { ord: ib } : {}) };
    }
    if (a.length === b.length && a.every((x, i) => diff(x, b[i]) === undefined)) return undefined;
  }
  return { v: b };
}

/** Terapkan delta ke `t`. Bagian yang tidak berubah tetap objek yang sama. */
export function apply<T>(t: T, d: Delta | undefined): T {
  if (!d) return t;
  if ('v' in d) return d.v as T;
  if ('o' in d) {
    const out: Obj = isObj(t) ? { ...t } : {};
    for (const k of Object.keys(d.o)) out[k] = apply(out[k], d.o[k]);
    for (const k of d.r || []) delete out[k];
    return out as T;
  }
  const ids = t === undefined || t === null ? [] : idsOf(t);
  // Bentuk daftar berubah total di sisi lain: ubahan per anggota tidak bisa dipasang.
  if (!ids) return t;
  let list = [...((t as unknown as Obj[]) || [])];
  if (d.del?.length) {
    const gone = new Set(d.del);
    list = list.filter((e) => !gone.has(e.id as string));
  }
  list = list.map((e) => (Object.prototype.hasOwnProperty.call(d.a, e.id as string) ? apply(e, d.a[e.id as string]) : e));
  for (const { after, v } of d.add || []) {
    const at = list.findIndex((e) => e.id === v.id);
    if (at >= 0) {
      list[at] = v;
      continue;
    }
    const j = after === null ? -1 : list.findIndex((e) => e.id === after);
    list.splice(after !== null && j < 0 ? list.length : j + 1, 0, v);
  }
  if (d.ord) {
    const rank = new Map(d.ord.map((id, i) => [id, i]));
    const known = list.filter((e) => rank.has(e.id as string)).sort((x, y) => rank.get(x.id as string)! - rank.get(y.id as string)!);
    let i = 0;
    list = list.map((e) => (rank.has(e.id as string) ? known[i++] : e));
  }
  return list as unknown as T;
}

/** Gabung tiga arah: ubahan lokal (base → mine) dipasang di atas versi terbaru orang lain. */
export function merge3<T>(base: T, mine: T, theirs: T): T {
  return apply(theirs, diff(base, mine));
}
