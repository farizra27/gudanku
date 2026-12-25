/**
 * Data RAB yang sama tetap objek yang sama.
 *
 * Setiap simpan & sinkron membaca ulang seluruh tabel dari penyimpanan, dan hasil bacaan selalu objek baru walaupun
 * isinya sama. Akibatnya semua hitungan denah (yang disimpan menurut objeknya) diulang. Di sini bagian yang isinya
 * tidak berubah dikembalikan ke objek lama.
 */
import type { RabDataSnapshot, RabSiteModel } from '@/types/rab';
import { diff } from '@/lib/live/delta';

const same = (a: unknown, b: unknown) => diff(a, b) === undefined;

/** Denah yang baru disimpan dari layar ini; bacaan ulangnya dikembalikan ke objek ini. */
let mine: WeakRef<RabSiteModel>[] = [];
export function rememberSite(site: RabSiteModel) {
  if (typeof WeakRef === 'undefined') return;
  mine = [new WeakRef(site), ...mine.filter((w) => w.deref() && w.deref() !== site)].slice(0, 4);
}
export function sameSite(site: RabSiteModel, prev?: RabSiteModel): RabSiteModel {
  for (const c of [prev, ...mine.map((w) => w.deref())]) if (c && same(c, site)) return c;
  return site;
}

type Row = { id: string };
/** Bacaan baru dengan bagian yang tidak berubah memakai objek dari bacaan sebelumnya. */
export function shareRab(prev: RabDataSnapshot | null, next: RabDataSnapshot): RabDataSnapshot {
  const out = { ...next } as unknown as Record<string, Row[]>;
  const old = (prev || {}) as unknown as Record<string, Row[]>;
  let kept = 0;
  for (const k of Object.keys(out)) {
    const was = old[k] || [];
    const by = new Map(was.map((r) => [r.id, r]));
    const list = out[k].map((r) => {
      const o = by.get(r.id);
      if (k === 'rab_headers') {
        const h = r as Row & { site?: RabSiteModel };
        const site = h.site && sameSite(h.site, (o as typeof h | undefined)?.site);
        if (site !== h.site) r = { ...h, site } as Row;
      }
      return o && same(o, r) ? o : r;
    });
    const all = !!old[k] && list.length === was.length && list.every((r, i) => r === was[i]);
    out[k] = all ? was : list;
    if (all) kept++;
  }
  return prev && kept === Object.keys(out).length ? prev : (out as unknown as RabDataSnapshot);
}
