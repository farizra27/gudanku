'use client';

/**
 * Tabel kerja "Proses Kerja" per tab fase (laptop-first, navigasi Tab / Enter ala Excel) +
 * kartu untuk HP. Kolom RAB (klien, biru) dan RAP (modal internal, ungu) dibedakan tegas.
 */
import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, Layers, Lightbulb, ListPlus, Plus, Trash2, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { addBreakdown, addWorkItem, deleteWorkItem, duplicateWorkItem, moveWorkItem, setRapMode, updateWorkItem, type ItemPatch } from '@/lib/rab/rabStore';
import { HIGHLIGHT_CLASS, HIGHLIGHT_LABEL, RAB_TONE, RAP_TONE, RAB_UNITS, THIN_MARGIN_PCT, COST_CATEGORY_LABEL } from '@/lib/rab/rabDefaults';
import { normalizeWorkName, type RabTotals } from '@/lib/rab/rabCalc';
import { isBudgeted } from '@/lib/rab/gudangkuRead';
import type { HighlightStatus, RabCompanionRule, RabHeader, RabRapBreakdown, RabWorkItem, RabWorkMaster } from '@/types/rab';
import { BreakdownDrawer } from './BreakdownDrawer';
import { WorkNameInput } from './WorkNameInput';
import { DraftNumber, DraftText, btnGhostSm, pct, rp } from './RabUi';

const NEXT_HL: Record<HighlightStatus, HighlightStatus> = { FIX: 'PERKIRAAN', PERKIRAAN: 'CEK_HARGA', CEK_HARGA: 'FIX' };

const cellInput =
  'h-10 w-full rounded-control border border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:border-transparent disabled:bg-transparent';

/** Enter = pindah ke baris berikutnya di kolom yang sama (seperti Excel). Tab tetap bawaan browser. */
function onGridKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'Enter' || e.shiftKey) return;
  const el = e.target as HTMLElement;
  const row = Number(el.dataset.row);
  const col = el.dataset.col;
  if (!col || Number.isNaN(row)) return;
  const next = e.currentTarget.querySelector<HTMLInputElement>(`[data-row="${row + 1}"][data-col="${col}"]`);
  if (next) {
    e.preventDefault();
    setTimeout(() => {
      next.focus();
      next.select?.();
    }, 0);
  }
}

export interface CompanionHit {
  rule: RabCompanionRule;
}

function companionFor(item: RabWorkItem, bds: RabRapBreakdown[], phaseItems: RabWorkItem[], rules: RabCompanionRule[]): RabCompanionRule[] {
  const text = normalizeWorkName([item.work_name, ...bds.map((b) => b.item_name)].join(' '));
  if (!text) return [];
  const present = [...bds.map((b) => ({ work_name: b.item_name } as RabWorkItem)), ...phaseItems];
  const seen = new Set<string>();
  return rules.filter((r) => {
    const kw = normalizeWorkName(r.trigger_keyword);
    if (!kw || !text.includes(kw)) return false;
    const k = normalizeWorkName(r.suggested_item_name);
    if (seen.has(k)) return false;
    seen.add(k);
    return !isBudgeted(r.suggested_item_name, present);
  });
}

export function WorkItemsTable({
  header,
  phaseId,
  items,
  breakdowns,
  totals,
  masters,
  rules,
  readOnly,
}: {
  header: RabHeader;
  phaseId: string | null;
  items: RabWorkItem[];
  breakdowns: RabRapBreakdown[];
  totals: RabTotals;
  masters: RabWorkMaster[];
  rules: RabCompanionRule[];
  readOnly: boolean;
}) {
  const { activeUser } = useAppData();
  const { run } = useRabData();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({});
  const bdByItem = useMemo(() => {
    const m = new Map<string, RabRapBreakdown[]>();
    breakdowns.forEach((b) => m.set(b.work_item_id, [...(m.get(b.work_item_id) || []), b]));
    return m;
  }, [breakdowns]);

  const patch = (id: string, p: ItemPatch) => void run(() => updateWorkItem(activeUser, id, p));
  const addRow = (afterItemId?: string) => void run(() => addWorkItem(activeUser, { rabId: header.id, phaseId, afterItemId }));

  const companionAdd = (item: RabWorkItem, r: RabCompanionRule) => {
    if (item.rap_mode === 'RINCI') {
      void run(
        () =>
          addBreakdown(activeUser, item.id, {
            cost_category: r.suggested_category,
            item_name: r.suggested_item_name,
            qty: r.suggested_unit === item.unit ? item.volume : 1,
            unit: r.suggested_unit || item.unit,
            unit_price_rap: 0,
          }),
        `Saran "${r.suggested_item_name}" ditambahkan ke rincian.`
      );
    } else {
      void run(
        () =>
          addWorkItem(activeUser, {
            rabId: header.id,
            phaseId,
            afterItemId: item.id,
            values: { work_name: r.suggested_item_name, unit: r.suggested_unit || item.unit, volume: 1, highlight_status: 'CEK_HARGA', block_group: item.block_group },
          }),
        `Baris "${r.suggested_item_name}" ditambahkan di bawah.`
      );
    }
  };

  const Companion = ({ item }: { item: RabWorkItem }) => {
    if (readOnly) return null;
    const hits = companionFor(item, bdByItem.get(item.id) || [], items, rules).filter((r) => !dismissed[`${item.id}|${r.id}`]);
    if (hits.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 rounded-control border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
        <Lightbulb className="h-3.5 w-3.5 shrink-0" />
        <span className="font-semibold">Saran pendukung (internal):</span>
        {hits.slice(0, 6).map((r) => (
          <span key={r.id} className="inline-flex items-center overflow-hidden rounded-full border border-amber-200 bg-white">
            <button type="button" className="inline-flex min-h-[28px] items-center gap-1 px-2 font-medium text-slate-800 hover:bg-amber-50" onClick={() => companionAdd(item, r)}>
              <Plus className="h-3 w-3" /> {r.suggested_item_name}
              <span className="text-slate-500">· {COST_CATEGORY_LABEL[r.suggested_category]}</span>
            </button>
            <button type="button" aria-label="Abaikan saran" className="grid h-7 w-7 place-items-center text-slate-400 hover:text-slate-700" onClick={() => setDismissed((d) => ({ ...d, [`${item.id}|${r.id}`]: true }))}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
    );
  };

  const HlButton = ({ item }: { item: RabWorkItem }) => {
    const c = HIGHLIGHT_CLASS[item.highlight_status];
    return (
      <button
        type="button"
        disabled={readOnly}
        title="Klik untuk ganti stabilo: Fix → Perkiraan → Cek Harga"
        aria-label={`Stabilo ${HIGHLIGHT_LABEL[item.highlight_status]}. Klik untuk mengganti.`}
        onClick={() => patch(item.id, { highlight_status: NEXT_HL[item.highlight_status] })}
        className={`inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-xs font-semibold ${c.chip}`}
      >
        <span className={`h-2 w-2 rounded-full ${c.dot}`} />
        {HIGHLIGHT_LABEL[item.highlight_status]}
      </button>
    );
  };

  const ModeSwitch = ({ item }: { item: RabWorkItem }) => (
    <div className="inline-grid grid-cols-2 overflow-hidden rounded-control border border-slate-200 text-xs font-semibold">
      {(['CEPAT', 'RINCI'] as const).map((m) => (
        <button
          key={m}
          type="button"
          disabled={readOnly}
          onClick={() => {
            if (item.rap_mode !== m) void run(() => setRapMode(activeUser, item.id, m));
            if (m === 'RINCI') setOpen((o) => ({ ...o, [item.id]: true }));
          }}
          className={`min-h-[32px] px-2 ${item.rap_mode === m ? 'bg-violet-100 text-violet-800' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
        >
          {m === 'CEPAT' ? 'Cepat' : 'Rinci'}
        </button>
      ))}
    </div>
  );

  const RowActions = ({ item, idx }: { item: RabWorkItem; idx: number }) =>
    readOnly ? null : (
      <div className="flex items-center justify-end gap-0.5">
        <button type="button" title="+ Sisipkan di Bawah" aria-label="Sisipkan baris di bawah" className={btnGhostSm} onClick={() => addRow(item.id)}>
          <ListPlus />
        </button>
        <button type="button" title="Geser ke atas" aria-label="Geser ke atas" disabled={idx === 0} className={btnGhostSm} onClick={() => void run(() => moveWorkItem(activeUser, item.id, -1))}>
          <ArrowUp />
        </button>
        <button type="button" title="Geser ke bawah" aria-label="Geser ke bawah" disabled={idx === items.length - 1} className={btnGhostSm} onClick={() => void run(() => moveWorkItem(activeUser, item.id, 1))}>
          <ArrowDown />
        </button>
        <button type="button" title="Duplikat Baris" aria-label="Duplikat baris" className={btnGhostSm} onClick={() => void run(() => duplicateWorkItem(activeUser, item.id))}>
          <Copy />
        </button>
        <button type="button" title="Hapus baris" aria-label="Hapus baris" className={`${btnGhostSm} text-red-700`} onClick={() => void run(() => deleteWorkItem(activeUser, item.id), 'Baris pekerjaan dihapus.')}>
          <Trash2 />
        </button>
      </div>
    );

  const nameInput = (item: RabWorkItem, idx: number, cls: string) => (
    <WorkNameInput
      value={item.work_name}
      masters={masters}
      disabled={readOnly}
      data-row={idx}
      data-col="name"
      aria-label="Uraian Proses Kerja"
      onCommitName={(v) => patch(item.id, { work_name: v })}
      onPick={(s, price) => patch(item.id, { work_name: s.name, unit: s.unit, unit_price_rab: Math.round(price), highlight_status: 'PERKIRAAN' })}
      className={cls}
    />
  );

  return (
    <div className="flex flex-col gap-3" onKeyDown={onGridKeyDown}>
      {/* ---------- Laptop: tabel lebar ---------- */}
      <div className="hidden overflow-x-auto rounded-card border border-slate-200 bg-white shadow-sm lg:block">
        <table className="w-full min-w-[1280px] border-collapse text-sm">
          <thead className="text-xs font-semibold">
            <tr className="text-slate-600">
              <th rowSpan={2} className="w-10 border-b border-slate-200 bg-slate-50 px-2 py-2">No</th>
              <th rowSpan={2} className="w-28 border-b border-slate-200 bg-slate-50 px-2 py-2 text-left">Stabilo</th>
              <th rowSpan={2} className="border-b border-slate-200 bg-slate-50 px-2 py-2 text-left">Uraian Proses Kerja</th>
              <th rowSpan={2} className="w-24 border-b border-slate-200 bg-slate-50 px-2 py-2 text-right">Volume</th>
              <th rowSpan={2} className="w-24 border-b border-slate-200 bg-slate-50 px-2 py-2 text-left">Satuan</th>
              <th colSpan={2} className={`border-b border-sky-200 px-2 py-1.5 text-center ${RAB_TONE.head}`}>PENAWARAN KLIEN (RAB)</th>
              <th colSpan={3} className={`border-b border-violet-200 px-2 py-1.5 text-center ${RAP_TONE.head}`}>MODAL INTERNAL (RAP)</th>
              <th rowSpan={2} className="w-32 border-b border-slate-200 bg-slate-50 px-2 py-2 text-right">Margin</th>
              <th rowSpan={2} className="w-44 border-b border-slate-200 bg-slate-50 px-2 py-2 text-right">Aksi Baris</th>
            </tr>
            <tr>
              <th className={`w-40 border-b border-sky-200 px-2 py-1.5 text-right ${RAB_TONE.head}`}>Harga Satuan RAB</th>
              <th className={`w-36 border-b border-sky-200 px-2 py-1.5 text-right ${RAB_TONE.head}`}>Total RAB</th>
              <th className={`w-28 border-b border-violet-200 px-2 py-1.5 text-center ${RAP_TONE.head}`}>Mode Modal</th>
              <th className={`w-40 border-b border-violet-200 px-2 py-1.5 text-right ${RAP_TONE.head}`}>Harga Satuan RAP</th>
              <th className={`w-36 border-b border-violet-200 px-2 py-1.5 text-right ${RAP_TONE.head}`}>Total RAP</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={12} className="px-3 py-8 text-center text-sm text-slate-500">
                  Belum ada pekerjaan di fase ini. Klik <b>+ Tambah Baris</b> atau pakai Co-Pilot Checklist.
                </td>
              </tr>
            )}
            {items.map((item, idx) => {
              const c = totals.byId.get(item.id);
              const bds = bdByItem.get(item.id) || [];
              const isOpen = item.rap_mode === 'RINCI' && open[item.id];
              const thin = c && c.totalRab > 0 && c.marginPct < THIN_MARGIN_PCT;
              return (
                <React.Fragment key={item.id}>
                  <tr className={`border-b border-slate-100 align-top ${HIGHLIGHT_CLASS[item.highlight_status].row}`}>
                    <td className="px-2 py-2 text-center text-xs font-semibold text-slate-500">{idx + 1}</td>
                    <td className="px-2 py-1.5">
                      {HlButton({ item })}
                    </td>
                    <td className="px-2 py-1.5">
                      {nameInput(item, idx, cellInput.replace('tabular-nums', ''))}
                      <div className="mt-1 flex items-center gap-1.5">
                        <Layers className="h-3 w-3 shrink-0 text-slate-400" />
                        <DraftText
                          value={item.block_group || ''}
                          disabled={readOnly}
                          placeholder="Blok (mis. Kamar Mandi Lt. 1)"
                          aria-label="Blok pekerjaan"
                          onCommit={(v) => patch(item.id, { block_group: v.trim() || null })}
                          className="h-7 w-full max-w-[260px] rounded border border-transparent bg-transparent px-1 text-xs text-slate-600 placeholder:text-slate-400 hover:border-slate-200 focus:border-primary focus:bg-white focus:outline-none"
                        />
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <DraftNumber value={item.volume} decimals={2} disabled={readOnly} data-row={idx} data-col="vol" aria-label="Volume" onCommit={(v) => patch(item.id, { volume: v })} className={`${cellInput} text-right`} />
                    </td>
                    <td className="px-2 py-1.5">
                      <DraftText value={item.unit} disabled={readOnly} list="rab-units" data-row={idx} data-col="unit" aria-label="Satuan" onCommit={(v) => patch(item.id, { unit: v || 'ls' })} className={cellInput} />
                    </td>
                    <td className={`px-2 py-1.5 ${RAB_TONE.cell}`}>
                      <DraftNumber value={item.unit_price_rab} disabled={readOnly} data-row={idx} data-col="rab" aria-label="Harga Satuan RAB" onCommit={(v) => patch(item.id, { unit_price_rab: v })} className={`${cellInput} text-right`} />
                      {c?.discounted && <div className="mt-0.5 text-right text-xs font-semibold text-sky-700">Cara A: {rp(c.unitPriceRab)}</div>}
                    </td>
                    <td className={`px-2 py-2 text-right font-semibold tabular-nums text-slate-900 ${RAB_TONE.cell}`}>{rp(c?.totalRab || 0)}</td>
                    <td className={`px-2 py-1.5 text-center ${RAP_TONE.cell}`}>
                      {ModeSwitch({ item })}
                    </td>
                    <td className={`px-2 py-1.5 ${RAP_TONE.cell}`}>
                      {item.rap_mode === 'CEPAT' ? (
                        <DraftNumber value={item.unit_price_rap} disabled={readOnly} data-row={idx} data-col="rap" aria-label="Harga Satuan RAP" onCommit={(v) => patch(item.id, { unit_price_rap: v })} className={`${cellInput} text-right`} />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setOpen((o) => ({ ...o, [item.id]: !o[item.id] }))}
                          className="flex h-10 w-full items-center justify-between gap-1 rounded-control border border-violet-200 bg-white px-2 text-sm font-semibold tabular-nums text-violet-800"
                        >
                          {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          {rp(item.unit_price_rap)}
                        </button>
                      )}
                      {item.rap_mode === 'RINCI' && <div className="mt-0.5 text-right text-xs text-violet-700">{bds.length} rincian</div>}
                    </td>
                    <td className={`px-2 py-2 text-right font-semibold tabular-nums text-slate-900 ${RAP_TONE.cell}`}>{rp(c?.totalRap || 0)}</td>
                    <td className={`px-2 py-2 text-right tabular-nums ${c && c.margin < 0 ? 'text-red-700' : thin ? 'text-amber-700' : 'text-emerald-700'}`}>
                      <div className="font-semibold">{rp(c?.margin || 0)}</div>
                      <div className="text-xs">{pct(c?.marginPct || 0)}</div>
                    </td>
                    <td className="px-1 py-1.5">
                      {RowActions({ item, idx })}
                    </td>
                  </tr>
                  {(isOpen || companionFor(item, bds, items, rules).length > 0) && (
                    <tr className="border-b border-slate-100">
                      <td />
                      <td colSpan={11} className="px-2 pb-3 pt-1">
                        <div className="flex flex-col gap-2">
                          {Companion({ item })}
                          {isOpen && <BreakdownDrawer item={item} breakdowns={bds} readOnly={readOnly} />}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ---------- HP / tablet: kartu ---------- */}
      <div className="flex flex-col gap-3 lg:hidden">
        {items.length === 0 && <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Belum ada pekerjaan di fase ini.</p>}
        {items.map((item, idx) => {
          const c = totals.byId.get(item.id);
          const bds = bdByItem.get(item.id) || [];
          const isOpen = item.rap_mode === 'RINCI' && open[item.id];
          return (
            <div key={item.id} className={`flex flex-col gap-2.5 rounded-card border border-slate-200 p-3 shadow-sm ${HIGHLIGHT_CLASS[item.highlight_status].row}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">#{idx + 1}</span>
                {HlButton({ item })}
              </div>
              {nameInput(item, idx, `${cellInput.replace('tabular-nums', '')} h-11`)}
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Volume
                  <DraftNumber value={item.volume} decimals={2} disabled={readOnly} onCommit={(v) => patch(item.id, { volume: v })} className={`${cellInput} h-11 text-right`} />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Satuan
                  <DraftText value={item.unit} disabled={readOnly} list="rab-units" onCommit={(v) => patch(item.id, { unit: v || 'ls' })} className={`${cellInput} h-11`} />
                </label>
                <label className={`flex flex-col gap-1 rounded-control p-1.5 text-xs font-semibold text-sky-700 ${RAB_TONE.cell}`}>
                  Harga Satuan RAB
                  <DraftNumber value={item.unit_price_rab} disabled={readOnly} onCommit={(v) => patch(item.id, { unit_price_rab: v })} className={`${cellInput} h-11 text-right`} />
                  <span className="text-right text-slate-900">{rp(c?.totalRab || 0)}</span>
                </label>
                <div className={`flex flex-col gap-1 rounded-control p-1.5 text-xs font-semibold text-violet-700 ${RAP_TONE.cell}`}>
                  <div className="flex items-center justify-between">
                    Harga RAP {ModeSwitch({ item })}
                  </div>
                  {item.rap_mode === 'CEPAT' ? (
                    <DraftNumber value={item.unit_price_rap} disabled={readOnly} onCommit={(v) => patch(item.id, { unit_price_rap: v })} className={`${cellInput} h-11 text-right`} />
                  ) : (
                    <button type="button" onClick={() => setOpen((o) => ({ ...o, [item.id]: !o[item.id] }))} className="flex h-11 items-center justify-between rounded-control border border-violet-200 bg-white px-2 text-sm text-violet-800">
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />} {rp(item.unit_price_rap)}
                    </button>
                  )}
                  <span className="text-right text-slate-900">{rp(c?.totalRap || 0)}</span>
                </div>
              </div>
              <div className={`flex items-center justify-between rounded-control bg-white px-2 py-1.5 text-sm ${c && c.margin < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                <span className="text-xs font-semibold text-slate-600">Margin</span>
                <span className="font-semibold tabular-nums">
                  {rp(c?.margin || 0)} · {pct(c?.marginPct || 0)}
                </span>
              </div>
              {Companion({ item })}
              {isOpen && <BreakdownDrawer item={item} breakdowns={bds} readOnly={readOnly} />}
              {RowActions({ item, idx })}
            </div>
          );
        })}
      </div>

      {!readOnly && (
        <button
          type="button"
          onClick={() => addRow()}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-card border-[1.5px] border-dashed border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 md:w-auto md:self-start md:px-5"
        >
          <Plus className="h-4 w-4" /> Tambah Baris
        </button>
      )}

      <datalist id="rab-units">
        {RAB_UNITS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
    </div>
  );
}
