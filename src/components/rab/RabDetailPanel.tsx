'use client';

/**
 * RAB Detail (31 Des): isi tiap pekerjaan di lembar RAB. Hanya baca: harga satuan diisi di Lembar RAB,
 * di sini yang tampil hanya total pekerjaannya.
 */
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ListTree, SquareArrowOutUpRight } from 'lucide-react';
import { partOfItem, sheetFold } from '@/lib/rab/rabFold';
import { isEstimate } from '@/lib/rab/rabSheetStyle';
import { fmt } from '@/lib/rab/rabRooms';
import { buildSheet, type SheetRow } from '@/lib/rab/rabSheet';
import { rowTabId } from '@/lib/rab/rabVersions';
import type { RabTotals } from '@/lib/rab/rabCalc';
import type { RabItemPart, RabWorkItem } from '@/types/rab';
import { CompactRows } from './CompactRows';
import { btnSecondary, rp } from './RabUi';

interface Line {
  row: SheetRow;
  item: RabWorkItem;
  parts: (RabItemPart & { own?: boolean })[];
  /** Total baris + baris rinciannya yang masih berdiri sendiri. */
  total: number;
}

export function RabDetailPanel({
  rabId,
  rows,
  tabs,
  totals,
  readOnly,
  onOpenRow,
}: {
  rabId: string;
  rows: RabWorkItem[];
  tabs: { id: string; name: string }[];
  totals: Pick<RabTotals, 'byId'>;
  readOnly: boolean;
  onOpenRow: (item: RabWorkItem) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const groups = useMemo(() => {
    // Lembar lama: baris rincian yang masih berdiri sendiri ditampilkan di bawah pekerjaan induknya.
    const { to } = sheetFold(rows);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const kids = new Map<string, { it: RabWorkItem; add: boolean }[]>();
    // Plester & acian punya dua induk; barisnya ditampilkan di induk pertama supaya totalnya tidak dobel.
    for (const [id, { ids, add }] of to) kids.set(ids[0], [...(kids.get(ids[0]) || []), { it: byId.get(id)!, add }]);
    return tabs.map((t) => {
      const out: { head: SheetRow | null; lines: Line[] }[] = [];
      for (const r of buildSheet(rows.filter((x) => rowTabId(x) === t.id), totals)) {
        if (r.kind === 'BAGIAN' || r.kind === 'SUB') out.push({ head: r, lines: [] });
        else if (r.kind === 'ITEM' && r.item && r.item.work_name.trim() && !to.has(r.item.id)) {
          if (!out.length) out.push({ head: null, lines: [] });
          const own = kids.get(r.item.id) || [];
          out[out.length - 1].lines.push({
            row: r,
            item: r.item,
            parts: [...(r.item.detail || []), ...own.map((k) => ({ ...partOfItem(k.it, k.add), own: true }))],
            total: r.rab + own.reduce((a, k) => a + (totals.byId.get(k.it.id)?.totalRab || 0), 0),
          });
        }
      }
      return { tab: t, groups: out.filter((g) => g.lines.length) };
    });
  }, [rows, tabs, totals]);
  const withParts = groups.flatMap((g) => g.groups.flatMap((x) => x.lines.filter((l) => l.parts.length).map((l) => l.item.id)));
  const allOpen = withParts.length > 0 && withParts.every((id) => open.has(id));
  const toggle = (id: string) =>
    setOpen((cur) => {
      const n = new Set(cur);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  return (
    <div className="flex flex-col gap-3" data-testid="rab-detail">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm text-slate-600">Klik pekerjaan untuk melihat isinya. Harga satuan diisi di Lembar RAB; di sini hanya total tiap pekerjaan.</p>
        {withParts.length > 0 && (
          <button type="button" className={btnSecondary} onClick={() => setOpen(allOpen ? new Set() : new Set(withParts))} data-testid="detail-all">
            <ListTree /> {allOpen ? 'Tutup semua' : `Buka ${withParts.length} yang punya rincian`}
          </button>
        )}
      </div>
      {!readOnly && <CompactRows rabId={rabId} rows={rows} />}
      {groups.every((g) => !g.groups.length) && <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Lembar RAB masih kosong. Isi dulu dari Saran RAB di Ruangan & Ukuran.</p>}
      {groups.map(({ tab, groups: gs }) =>
        gs.length ? (
          <React.Fragment key={tab.id}>
            {tabs.length > 1 && <h3 className="mt-2 text-sm font-bold text-slate-900">{tab.name}</h3>}
            {gs.map((g, gi) => (
              <section key={g.head?.key || gi} className="overflow-hidden rounded-card border border-slate-200 bg-white" data-testid="detail-section">
                {g.head && (
                  <header className="flex items-baseline justify-between gap-3 bg-slate-100/70 px-3 py-2 text-sm font-bold text-slate-900">
                    <span className="min-w-0">
                      {g.head.no}. {g.head.item?.work_name}
                    </span>
                    <span className="shrink-0 tabular-nums">{rp(g.lines.reduce((a, l) => a + l.total, 0))}</span>
                  </header>
                )}
                {g.lines.map((l) => {
                  const on = open.has(l.item.id);
                  return (
                    <div key={l.item.id} className="border-t border-slate-100 first:border-t-0" data-testid="detail-row">
                      <button type="button" aria-expanded={on} onClick={() => toggle(l.item.id)} className="flex min-h-[44px] w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-slate-50">
                        {on ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
                        <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                          <span className="block min-w-0 flex-1 text-slate-900">
                            {l.row.no}. {l.item.work_name}
                            {l.parts.length > 0 && <span className="ml-2 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{l.parts.length} rincian</span>}
                            {isEstimate(l.item) && <span className="ml-2 whitespace-nowrap rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">taksiran</span>}
                          </span>
                          <span className="block shrink-0 text-xs tabular-nums text-slate-500 sm:w-28 sm:text-right sm:text-sm sm:text-slate-700">
                            {fmt(Number(l.item.volume))} {l.item.unit}
                          </span>
                        </span>
                        <span className="shrink-0 text-right font-semibold sm:w-32 tabular-nums text-slate-900">{rp(l.total)}</span>
                      </button>
                      {on && (
                        <div className="bg-slate-50 px-3 pb-3 pl-9 pt-1 text-sm" data-testid="detail-body">
                          {l.parts.length > 0 && (
                            <ul className="divide-y divide-slate-200">
                              {l.parts.map((p, i) => (
                                <li key={`${p.ref}${i}`} className="py-1.5">
                                  <div className="flex items-baseline justify-between gap-3">
                                    <span className="min-w-0 text-slate-800">{p.name}</span>
                                    <span className="shrink-0 tabular-nums text-slate-800">
                                      {fmt(p.volume)} {p.unit}
                                    </span>
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    {p.own ? 'Masih baris sendiri di lembar, totalnya sudah dijumlahkan di atas. ' : p.add ? 'Sudah termasuk di volume pekerjaan ini. ' : ''}
                                    {p.explain}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                            <p className="min-w-0 flex-1 text-xs text-slate-500">
                              {l.item.volume_formula_text ? `Rumus volume: ${l.item.volume_formula_text}` : l.parts.length ? '' : 'Volume diketik sendiri, tidak ada rincian dari denah.'}
                            </p>
                            <button type="button" className={btnSecondary} onClick={() => onOpenRow(l.item)}>
                              <SquareArrowOutUpRight /> Buka di Lembar RAB
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            ))}
          </React.Fragment>
        ) : null
      )}
    </div>
  );
}
