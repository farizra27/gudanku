/**
 * Baris RAB gaya lama (31 Des): pembesian masuk ke baris betonnya, pengamplasan & cat alkali ke baris catnya, pecahan
 * dinding kuda-kuda & parapet ke baris yang sejenis. Rinciannya disimpan di `detail` baris induk dan tampil di menu RAB Detail.
 *
 * buildAutoRab tetap merinci semuanya (dipakai Menu Belanja & Kebutuhan Material); peringkasan hanya untuk lembar klien.
 * Baris rincian yang sudah berdiri sendiri di lembar tidak diringkas otomatis, supaya tidak terhitung dua kali.
 */
import type { RabItemPart, RabWorkItem } from '@/types/rab';
import { partLabel, partsText, partsVolume } from './rabFoldParts';
import { dwgRefOf, type DraftRow, type DraftSection } from './autoRab';

const r2 = (v: number) => Math.round(v * 100) / 100;
const f = (v: number) => r2(v).toLocaleString('id-ID', { maximumFractionDigits: 2 });

interface Rule {
  child: RegExp;
  /** Kunci baris tujuan, urut pilihan. `all` = masuk ke semua yang ada (plester & acian). */
  into: RegExp[] | ((child: string) => string[]);
  all?: boolean;
  /** Volumenya menambah volume baris tujuan. */
  add?: boolean;
}

const BATA = /^DINDING\|pasangan dinding bata ringan$/;
const PLESTER = /^DINDING\|plesteran 1:4$/;
const ACI = /^DINDING\|acian$/;
const RING = /^STRUKTUR\|beton (balok induk.*|ring balok)$/;
const KP = /^STRUKTUR\|beton kolom praktis$/;
const CAT = /^CAT\|pengecatan dinding$/;
const FORM_REF = 'STRUKTUR|bekisting ring balok & kolom praktis';
const FORM_NAME = 'Bekisting ring balok & kolom praktis (dinding kuda-kuda & parapet)';
const FORM_CHILD = /\|bekisting (ring balok|kolom praktis) (dinding kuda-kuda|parapet)$/;

/** Urutan penting: baris cat parapet diputuskan lebih dulu daripada amplas & alkalinya. */
const RULES: Rule[] = [
  { child: /^STRUKTUR\|pembesian kolom induk$/, into: [/^STRUKTUR\|beton kolom k1$/] },
  { child: /^STRUKTUR\|pembesian kolom praktis$/, into: [KP] },
  { child: /^STRUKTUR\|pembesian sloof$/, into: [/^STRUKTUR\|beton sloof$/] },
  { child: /^STRUKTUR\|pembesian (balok induk|ring balok)$/, into: [RING] },
  { child: /^STRUKTUR\|pembesian balok anak$/, into: [/^STRUKTUR\|beton balok anak di dinding$/, RING] },
  { child: /^STRUKTUR\|pembesian balok gantung$/, into: [/^STRUKTUR\|beton balok gantung pintu & jendela$/, /^STRUKTUR\|beton balok gantung bukaan tanpa daun$/, /^STRUKTUR\|beton balok gantung manual di dinding$/] },
  { child: /^STRUKTUR\|pembesian cakar ayam$/, into: [/^PONDASI\|pondasi footplat$/] },
  { child: /^STRUKTUR\|pembesian tangga$/, into: [/^STRUKTUR\|beton tangga bertulang$/] },
  { child: /^STRUKTUR\|pembesian dak lantai$/, into: [/^STRUKTUR\|plat lantai dak beton$/] },
  { child: /^STRUKTUR\|pembesian topian$/, into: [/^STRUKTUR\|beton topian bertulang$/, /^STRUKTUR\|beton kantilever jendela$/] },
  { child: /^STRUKTUR\|pembesian lisplang beton$/, into: [/^STRUKTUR\|beton lisplang$/] },
  { child: /\|pasangan bata (dinding kuda-kuda|ampig \/ sopi-sopi atap|parapet manhole|parapet dinding)$/, into: [BATA], add: true },
  { child: /\|plester & acian (dinding kuda-kuda|ampig \/ sopi-sopi atap|parapet manhole|parapet dinding|parapet beton)$/, into: [PLESTER, ACI], all: true, add: true },
  { child: /\|beton ring balok (dinding kuda-kuda|parapet)$/, into: [RING], add: true },
  { child: /\|beton kolom praktis (dinding kuda-kuda|parapet)$/, into: [KP], add: true },
  { child: /^CAT\|cat (parapet|dinding kuda-kuda & ampig)$/, into: [CAT], add: true },
  { child: /^CAT\|(pengamplasan|cat alkali) dinding$/, into: [CAT] },
  { child: /^CAT\|(pengamplasan|cat alkali) kantilever jendela$/, into: [/^CAT\|cat kantilever jendela$/] },
  { child: /^CAT\|(pengamplasan|cat alkali) lisplang beton$/, into: [/^CAT\|cat lisplang beton$/] },
  { child: /^CAT\|(pengamplasan|cat alkali) parapet$/, into: [/^CAT\|cat parapet$/, CAT] },
  { child: /^CAT\|(pengamplasan|cat alkali) dinding kuda-kuda & ampig$/, into: [/^CAT\|cat dinding kuda-kuda & ampig$/, CAT] },
  // Knee & T masuk ke pipa yang jenis & ukurannya sama.
  { child: /^SANITASI\|(knee \d+°|t) pipa .+$/, into: (c) => [c.replace(/\|(knee \d+°|t) /, '|')] },
  { child: /^CAT\|(pengamplasan|cat alkali) sloof & pondasi tampak luar$/, into: [/^CAT\|cat sloof & pondasi tampak luar$/] },
];

/** Baris anak (kunci) → baris tujuannya. `keep` = kunci yang harus tetap berdiri sendiri. */
function plan(refs: string[], keep: Set<string>): Map<string, { to: string[]; add: boolean }> {
  const out = new Map<string, { to: string[]; add: boolean }>();
  for (const r of RULES) {
    for (const c of refs) {
      if (out.has(c) || keep.has(c) || !r.child.test(c)) continue;
      const into = typeof r.into === 'function' ? r.into(c) : r.into;
      const to = into.map((re) => refs.find((x) => x !== c && !out.has(x) && (typeof re === 'string' ? re === x : re.test(x)))).filter((x): x is string => !!x);
      // Plester & acian: bila salah satunya tidak ada, anaknya tetap sendiri supaya tidak ada pekerjaan yang hilang.
      if (r.all ? to.length === into.length : to.length) out.set(c, { to: r.all ? to : [to[0]], add: !!r.add });
    }
  }
  return out;
}

/** Kunci baris yang termasuk rincian (dipakai untuk mengenali baris lama yang bisa diringkas). */
export const isFoldableRef = (ref: string) => RULES.some((r) => r.child.test(ref)) || FORM_CHILD.test(ref);

/** Keterangan besi dalam uraian: "(8 Ø12 · begel Ø8–15 cm)". */
const SPEC_RE = /\s*\([^()]*Ø[^()]*\)/g;
export const stripSpec = (name: string) => name.replace(SPEC_RE, '');

const SHORT: [RegExp, string][] = [[/balok induk/i, 'induk'], [/ring balok/i, 'ring'], [/balok anak/i, 'anak']];
/** Uraian baris beton beserta besinya, seperti RAB lama. */
export function withSpec(name: string, parts: Pick<RabItemPart, 'name'>[] | undefined): string {
  const list = (parts || []).filter((p) => /^pembesian/i.test(p.name)).map((p) => ({ n: p.name, s: p.name.match(/\((.*)\)\s*$/)?.[1] })).filter((x) => x.s);
  const base = stripSpec(name).trim();
  if (!list.length) return base;
  const one = list.length === 1 && !/balok induk .*&/i.test(base);
  return `${base} (${list.map((x) => (one ? x.s : `${SHORT.find(([re]) => re.test(x.n))?.[1] ?? 'lain'} ${x.s}`)).join('; ')})`;
}

/** Uraian baris lembar yang disesuaikan dengan besi terbaru; null = sudah sesuai. Keterangan besi yang sengaja dihapus tidak dimunculkan lagi. */
export function syncSpec(it: Pick<RabWorkItem, 'work_name' | 'detail'>, parts: RabItemPart[] | undefined): string | null {
  if (!parts?.length || (it.detail?.length && stripSpec(it.work_name) === it.work_name)) return null;
  const want = withSpec(it.work_name, parts);
  return want === it.work_name ? null : want;
}

export const samePartsText = (a: RabItemPart[] | null | undefined, b: RabItemPart[] | null | undefined) =>
  JSON.stringify((a || []).map((p) => [p.name, p.unit, r2(p.volume), !!p.add, p.explain || ''])) === JSON.stringify((b || []).map((p) => [p.name, p.unit, r2(p.volume), !!p.add, p.explain || '']));

const partOf = (r: { ref?: string; name: string; unit: string; volume: number; explain?: string | null }, add: boolean): RabItemPart => ({
  ref: r.ref!,
  name: r.name,
  unit: r.unit,
  volume: r2(r.volume),
  explain: r.explain || null,
  ...(add ? { add: true } : {}),
});

/** Saran RAB dalam bentuk lembar klien. `inSheet` = kunci baris yang sudah ada di lembar. */
export function foldDraft(sections: DraftSection[], inSheet: Iterable<string> = [], priceOf: (name: string, unit: string) => { price: number; from: string } | null = () => null): DraftSection[] {
  const keep = new Set(inSheet);
  const rows = sections.flatMap((s) => s.rows);
  const byRef = new Map(rows.filter((r) => r.ref && r.type === 'ITEM').map((r) => [r.ref!, r]));
  const p = plan([...byRef.keys()], keep);
  const parts = new Map<string, RabItemPart[]>();
  for (const [c, { to, add }] of p) for (const t of to) parts.set(t, [...(parts.get(t) || []), partOf(byRef.get(c)!, add)]);
  // Bekisting pecahan kuda-kuda & parapet: satu baris sendiri di Struktur.
  const forms = [...byRef.values()].filter((r) => FORM_CHILD.test(r.ref!) && !keep.has(r.ref!));
  const formRefs = new Set(forms.map((r) => r.ref!));
  const formParts = forms.map((r) => partOf(r, true));
  const formRow: DraftRow | null = forms.length
    ? (() => {
        const volume = r2(partsVolume(formParts));
        const hint = priceOf(FORM_NAME, 'm2');
        return { ref: FORM_REF, type: 'ITEM', name: FORM_NAME, unit: 'm2', volume, source: 'RUMUS', explain: formParts.map((x) => `${partLabel(x.name)} ${f(x.volume)}`).join(' + '), price: hint?.price ?? 0, priceFrom: hint?.from ?? null, parts: formParts };
      })()
    : null;
  const mapped = sections.map((s) => {
    const kept = s.rows
      .filter((r) => !r.ref || (!p.has(r.ref) && !formRefs.has(r.ref)))
      .map((r): DraftRow => {
        const ps = r.ref ? parts.get(r.ref) : undefined;
        if (!ps) return r;
        const more = partsVolume(ps);
        const own = more > 0 ? r.explain.replace(/ · parapet \([^)]*\) ada di baris Plester & acian parapet/, '') : r.explain;
        return { ...r, name: withSpec(r.name, ps), volume: r2(r.volume + more), explain: own + partsText(ps), parts: ps };
      });
    return { ...s, rows: s.key === 'STRUKTUR' && formRow ? [...kept, formRow] : kept };
  });
  // Tanpa Bagian Struktur: bekistingnya ikut Bagian pertama yang tadinya memuatnya.
  if (formRow && !mapped.some((s) => s.key === 'STRUKTUR')) {
    const at = sections.findIndex((s) => s.rows.some((r) => r.ref && formRefs.has(r.ref)));
    mapped[at] = { ...mapped[at], rows: [...mapped[at].rows, formRow] };
  }
  return mapped.filter((s) => s.rows.length > 0);
}

/** Baris lama yang bisa diringkas: id anak → id induk (per tab lembar). `form` = kumpulan bekisting yang menjadi satu baris. */
export function sheetFold(rows: RabWorkItem[]): { to: Map<string, { ids: string[]; add: boolean }>; form: RabWorkItem[][] } {
  const to = new Map<string, { ids: string[]; add: boolean }>();
  const form: RabWorkItem[][] = [];
  const tabs = new Map<string, RabWorkItem[]>();
  for (const r of rows) if ((r.row_type || 'ITEM') === 'ITEM' && r.dwg_source_ref) tabs.set(r.tab_id || 'main', [...(tabs.get(r.tab_id || 'main') || []), r]);
  for (const list of tabs.values()) {
    const first = new Map<string, RabWorkItem>();
    const twice = new Set<string>();
    for (const r of list) {
      if (first.has(r.dwg_source_ref!)) twice.add(r.dwg_source_ref!);
      else first.set(r.dwg_source_ref!, r);
    }
    // Saran yang ditempel dua kali: induknya tidak bisa dipastikan, jadi dibiarkan.
    for (const x of twice) first.delete(x);
    for (const [c, v] of plan([...first.keys()], new Set())) to.set(first.get(c)!.id, { ids: v.to.map((t) => first.get(t)!.id), add: v.add });
    const fr = [...first.values()].filter((r) => FORM_CHILD.test(r.dwg_source_ref!));
    if (fr.length) form.push(fr);
  }
  return { to, form };
}

export const partOfItem = (it: RabWorkItem, add: boolean): RabItemPart => partOf({ ref: it.dwg_source_ref || dwgRefOf('', it.work_name), name: it.work_name, unit: it.unit, volume: Number(it.volume) || 0, explain: it.volume_formula_text }, add);
export { FORM_NAME, FORM_REF };

export interface CompactPlan {
  /** Baris yang hilang dari lembar karena masuk ke baris lain. */
  removed: RabWorkItem[];
  /** Baris yang berubah (volume, harga, uraian, rincian). */
  changed: RabWorkItem[];
  before: number;
  after: number;
  /** Baris yang dibiarkan karena sudah punya rincian modal sendiri. */
  skipped: RabWorkItem[];
}

/**
 * Ringkas lembar lama. Baris anak yang berharga: totalnya pindah ke harga satuan induk, jadi jumlahnya tetap.
 * Baris anak tanpa harga yang menambah volume: memakai harga satuan induknya, jadi jumlahnya naik sebesar pekerjaan yang tadinya Rp. 0.
 */
export function compactPlan(rows: RabWorkItem[], hasBreakdown: (id: string) => boolean): CompactPlan {
  const { to, form } = sheetFold(rows);
  const cur = new Map(rows.map((r) => [r.id, { ...r }]));
  const removed: RabWorkItem[] = [];
  const skipped: RabWorkItem[] = [];
  const touched = new Set<string>();
  const n = (v: unknown) => Number(v) || 0;
  const total = (r: RabWorkItem) => n(r.volume) * n(r.unit_price_rab);
  const before = rows.reduce((a, r) => a + ((r.row_type || 'ITEM') === 'ITEM' ? total(r) : 0), 0);
  const put = (p: RabWorkItem, c: RabWorkItem, add: boolean, share: number) => {
    const v0 = n(p.volume);
    const v1 = add ? r2(v0 + n(c.volume)) : v0;
    if (!(v1 > 0)) return;
    const ct = total(c) * share;
    if (ct > 0) p.unit_price_rab = (total(p) + ct) / v1;
    const cr = n(c.volume) * n(c.unit_price_rap) * share;
    if (cr > 0) p.unit_price_rap = (v0 * n(p.unit_price_rap) + cr) / v1;
    p.volume = v1;
    p.detail = [...(p.detail || []), ...(c.detail || []), partOfItem(c, add)];
    p.volume_formula_text = `${p.volume_formula_text || ''}${add ? partsText([partOfItem(c, add)]) : ''}` || null;
    touched.add(p.id);
  };
  for (const [id, { ids, add }] of to) {
    const c = cur.get(id)!;
    const ps = ids.map((x) => cur.get(x)!);
    if (hasBreakdown(id) || (n(c.unit_price_rap) > 0 && ps.some((x) => x.rap_mode === 'RINCI')) || ps.some((x) => !(n(x.volume) + (add ? n(c.volume) : 0) > 0))) {
      skipped.push(c);
      continue;
    }
    const w = ps.map((x) => n(x.unit_price_rab));
    const sum = w.reduce((a, b) => a + b, 0);
    ps.forEach((x, i) => put(x, c, add, ps.length === 1 ? 1 : sum > 0 ? w[i] / sum : i === 0 ? 1 : 0));
    cur.delete(id);
    removed.push(c);
  }
  for (const list of form) {
    const ok = list.filter((r) => !hasBreakdown(r.id));
    skipped.push(...list.filter((r) => hasBreakdown(r.id)));
    if (ok.length < 2) continue;
    const [first, ...rest] = ok;
    const vol = r2(ok.reduce((a, r) => a + n(r.volume), 0));
    if (!(vol > 0)) continue;
    const p: RabWorkItem = { ...first, work_name: FORM_NAME, dwg_source_ref: FORM_REF, volume: vol, unit_price_rab: 0, unit_price_rap: 0, volume_mode: 'MANUAL', detail: ok.map((r) => partOfItem(r, true)) };
    // Yang belum berharga memakai rata-rata harga yang sudah ada.
    const priced = (k: 'unit_price_rab' | 'unit_price_rap') => {
      const l = ok.filter((r) => n(r[k]) > 0);
      const v = l.reduce((a, r) => a + n(r.volume), 0);
      return v > 0 ? l.reduce((a, r) => a + n(r.volume) * n(r[k]), 0) / v : 0;
    };
    p.unit_price_rab = priced('unit_price_rab');
    p.unit_price_rap = priced('unit_price_rap');
    p.volume_formula_text = p.detail!.map((x) => `${partLabel(x.name)} ${f(x.volume)}`).join(' + ');
    cur.set(first.id, p);
    touched.add(first.id);
    for (const r of rest) {
      cur.delete(r.id);
      removed.push(r);
    }
  }
  for (const id of touched) {
    const p = cur.get(id);
    if (p) p.work_name = withSpec(p.work_name, p.detail || undefined);
  }
  const after = [...cur.values()].reduce((a, r) => a + ((r.row_type || 'ITEM') === 'ITEM' ? total(r) : 0), 0);
  return { removed, changed: [...touched].flatMap((id) => cur.get(id) ?? []), before, after, skipped };
}
