'use client';

/**
 * Laci rincian internal Mode RINCI (100% tersembunyi dari klien).
 * Material (baca materials + price_references + material_stocks), Alat (baca assets/Asset_SKUs),
 * Upah Tukang & Subkon (isian bebas). Auto-deteksi stok SISA_PROYEK & aset milik sendiri → Harga RAP Rp. 0.
 */
import React, { useMemo, useState } from 'react';
import { Leaf, Plus, Search, Trash2 } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { addBreakdown, deleteBreakdown, updateBreakdown } from '@/lib/rab/rabStore';
import { getAssetPickList, getMaterialPickList } from '@/lib/rab/gudangkuRead';
import { breakdownSubtotal } from '@/lib/rab/rabCalc';
import { COST_CATEGORY_LABEL, RAP_TONE } from '@/lib/rab/rabDefaults';
import type { CostCategory, RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { DraftNumber, DraftText, btnGhostSm, inputCls, rp, selectCls } from './RabUi';

type Filter = 'SEMUA' | CostCategory;

export function BreakdownDrawer({ item, breakdowns, readOnly }: { item: RabWorkItem; breakdowns: RabRapBreakdown[]; readOnly: boolean }) {
  const { snapshot, activeUser } = useAppData();
  const { run } = useRabData();
  const [filter, setFilter] = useState<Filter>('SEMUA');
  const [q, setQ] = useState('');
  const [manual, setManual] = useState({ cat: 'UPAH' as CostCategory, name: '', unit: 'm²' });

  const materials = useMemo(() => (snapshot ? getMaterialPickList(snapshot) : []), [snapshot]);
  const assets = useMemo(() => (snapshot ? getAssetPickList(snapshot) : []), [snapshot]);
  const total = breakdowns.reduce((s, b) => s + breakdownSubtotal(b), 0);
  const byCat = (c: CostCategory) => breakdowns.filter((b) => b.cost_category === c).reduce((s, b) => s + breakdownSubtotal(b), 0);

  const ql = q.trim().toLowerCase();
  const matShown = filter === 'SEMUA' || filter === 'MATERIAL' ? materials.filter((m) => !ql || `${m.material.material_name} ${m.material.size} ${m.material.category}`.toLowerCase().includes(ql)) : [];
  const astShown = filter === 'SEMUA' || filter === 'ALAT' ? assets.filter((a) => !ql || `${a.name} ${a.category}`.toLowerCase().includes(ql)) : [];
  const groupBy = <T,>(list: T[], key: (x: T) => string) => {
    const m = new Map<string, T[]>();
    list.forEach((x) => m.set(key(x), [...(m.get(key(x)) || []), x]));
    return Array.from(m.entries());
  };

  const add = (input: Parameters<typeof addBreakdown>[2]) => run(() => addBreakdown(activeUser, item.id, input));

  return (
    <div className={`rounded-card border ${RAP_TONE.border} bg-white p-3`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-bold text-violet-800">Laci Rincian Modal (RAP) · internal</div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(['MATERIAL', 'ALAT', 'UPAH', 'SUBKON'] as CostCategory[]).map((c) => (
            <span key={c} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
              {COST_CATEGORY_LABEL[c]}: <b className="tabular-nums">{rp(byCat(c))}</b>
            </span>
          ))}
          <span className={`rounded-full border px-2 py-0.5 font-semibold ${RAP_TONE.chip}`}>
            Total {rp(total)} ÷ {item.volume} {item.unit} = {rp(item.volume > 0 ? total / item.volume : 0)}/{item.unit}
          </span>
        </div>
      </div>

      {/* Daftar rincian */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-xs font-semibold text-slate-500">
            <tr className="border-b border-slate-200">
              <th className="px-1.5 py-1.5 text-left">Kategori</th>
              <th className="px-1.5 py-1.5 text-left">Item</th>
              <th className="w-24 px-1.5 py-1.5 text-right">Qty</th>
              <th className="w-20 px-1.5 py-1.5 text-left">Satuan</th>
              <th className="w-40 px-1.5 py-1.5 text-right">Harga RAP</th>
              <th className="w-32 px-1.5 py-1.5 text-right">Subtotal</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {breakdowns.length === 0 && (
              <tr>
                <td colSpan={7} className="px-2 py-3 text-center text-xs text-slate-500">
                  Belum ada rincian. Pilih material / alat dari gudang atau tambah upah & subkon di bawah.
                </td>
              </tr>
            )}
            {breakdowns.map((b) => (
              <tr key={b.id} className={`border-b border-slate-100 ${b.is_sisa_proyek_or_owned ? 'bg-emerald-50' : ''}`}>
                <td className="px-1.5 py-1">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{COST_CATEGORY_LABEL[b.cost_category]}</span>
                </td>
                <td className="px-1.5 py-1">
                  <DraftText
                    value={b.item_name}
                    disabled={readOnly}
                    onCommit={(v) => void run(() => updateBreakdown(activeUser, b.id, { item_name: v }))}
                    className="h-9 w-full rounded-control border border-transparent bg-transparent px-1.5 text-sm hover:border-slate-200 focus:border-primary focus:outline-none"
                  />
                  {b.is_sisa_proyek_or_owned && (
                    <div className="flex items-center gap-1 px-1.5 text-xs font-semibold text-emerald-700">
                      <Leaf className="h-3 w-3" /> {b.material_id ? 'Pakai stok SISA_PROYEK' : 'Aset milik sendiri'} · RAP Rp. 0, RAB tetap normal
                      {!readOnly && (
                        <button type="button" className="ml-1 underline" onClick={() => void run(() => updateBreakdown(activeUser, b.id, { is_sisa_proyek_or_owned: false }))}>
                          batalkan
                        </button>
                      )}
                    </div>
                  )}
                </td>
                <td className="px-1.5 py-1">
                  <DraftNumber
                    value={b.qty}
                    decimals={2}
                    disabled={readOnly}
                    onCommit={(v) => void run(() => updateBreakdown(activeUser, b.id, { qty: v }))}
                    className="h-9 w-full rounded-control border border-slate-200 bg-white px-1.5 text-right text-sm tabular-nums focus:border-primary focus:outline-none"
                  />
                </td>
                <td className="px-1.5 py-1">
                  <DraftText
                    value={b.unit}
                    disabled={readOnly}
                    onCommit={(v) => void run(() => updateBreakdown(activeUser, b.id, { unit: v }))}
                    className="h-9 w-full rounded-control border border-slate-200 bg-white px-1.5 text-sm focus:border-primary focus:outline-none"
                  />
                </td>
                <td className="px-1.5 py-1">
                  <DraftNumber
                    value={b.unit_price_rap}
                    disabled={readOnly || b.is_sisa_proyek_or_owned}
                    onCommit={(v) => void run(() => updateBreakdown(activeUser, b.id, { unit_price_rap: v }))}
                    className={`h-9 w-full rounded-control border border-slate-200 px-1.5 text-right text-sm tabular-nums focus:border-primary focus:outline-none ${RAP_TONE.cell}`}
                  />
                </td>
                <td className="px-1.5 py-1 text-right tabular-nums font-semibold text-slate-900">{rp(breakdownSubtotal(b))}</td>
                <td className="px-1 py-1 text-right">
                  {!readOnly && (
                    <button type="button" aria-label={`Hapus ${b.item_name}`} className={`${btnGhostSm} text-red-700`} onClick={() => void run(() => deleteBreakdown(activeUser, b.id))}>
                      <Trash2 />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!readOnly && (
        <div className="mt-3 flex flex-col gap-2 rounded-card bg-slate-50 p-2.5">
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
              {(['SEMUA', 'MATERIAL', 'ALAT', 'UPAH', 'SUBKON'] as Filter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`min-h-[36px] shrink-0 rounded-full border px-3 text-xs font-semibold ${
                    filter === f ? 'border-transparent bg-brand text-brand-fg' : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {f === 'SEMUA' ? 'Semua' : COST_CATEGORY_LABEL[f]}
                </button>
              ))}
            </div>
            {(filter === 'SEMUA' || filter === 'MATERIAL' || filter === 'ALAT') && (
              <label className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className={`${inputCls} pl-8`} placeholder="Cari material / alat di gudang…" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
            )}
          </div>

          {(filter === 'SEMUA' || filter === 'MATERIAL' || filter === 'ALAT') && (
            <div className="max-h-56 overflow-y-auto rounded-control border border-slate-200 bg-white">
              {groupBy(matShown, (m) => m.material.category || 'Lainnya').map(([group, list]) => (
                <div key={`m-${group}`}>
                  <div className="sticky top-0 bg-slate-100 px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-600">Material · {group}</div>
                  {list.map((m) => {
                    const sisa = m.sisaProyekQty > 0;
                    return (
                      <button
                        key={m.material.material_id}
                        type="button"
                        className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                        onClick={() =>
                          void add({
                            cost_category: 'MATERIAL',
                            material_id: m.material.material_id,
                            item_name: `${m.material.material_name}${m.material.size ? ` ${m.material.size}` : ''}`,
                            qty: 1,
                            unit: m.unit,
                            unit_price_rap: m.pricePerBase || m.lastRefPrice || 0,
                            is_sisa_proyek_or_owned: sisa,
                            notes: sisa ? `Sisa proyek tersedia ${m.sisaProyekQty} ${m.unit}` : null,
                          })
                        }
                      >
                        <span className="min-w-0 truncate">
                          {m.material.material_name} {m.material.size}
                          {sisa && <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 text-xs font-semibold text-emerald-700">SISA_PROYEK {m.sisaProyekQty}</span>}
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-slate-600">
                          {rp(m.pricePerBase)}/{m.unit}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
              {groupBy(astShown, (a) => a.category).map(([group, list]) => (
                <div key={`a-${group}`}>
                  <div className="sticky top-0 bg-slate-100 px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-600">Alat · {group}</div>
                  {list.map((a) => {
                    const owned = a.healthyInWarehouse > 0;
                    return (
                      <button
                        key={a.assetId}
                        type="button"
                        className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                        onClick={() =>
                          void add({
                            cost_category: 'ALAT',
                            asset_sku_id: a.assetId,
                            item_name: a.name,
                            qty: 1,
                            unit: 'hari',
                            unit_price_rap: 0,
                            is_sisa_proyek_or_owned: owned,
                            notes: owned ? `${a.healthyInWarehouse} unit Sehat di gudang` : 'Tidak ada unit Sehat di gudang: isi biaya sewa',
                          })
                        }
                      >
                        <span className="min-w-0 truncate">{a.name}</span>
                        <span className={`shrink-0 text-xs font-semibold ${owned ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {owned ? `Milik sendiri · ${a.healthyInWarehouse} Sehat` : 'Perlu sewa'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
              {matShown.length + astShown.length === 0 && <div className="p-3 text-center text-xs text-slate-500">Tidak ada yang cocok.</div>}
            </div>
          )}

          {(filter === 'SEMUA' || filter === 'UPAH' || filter === 'SUBKON') && (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-[150px_1fr_100px_auto]">
              <select className={selectCls} value={manual.cat} onChange={(e) => setManual({ ...manual, cat: e.target.value as CostCategory })}>
                <option value="UPAH">Upah Tukang</option>
                <option value="SUBKON">Subkon</option>
                <option value="MATERIAL">Material lain</option>
                <option value="ALAT">Alat sewa</option>
              </select>
              <input className={inputCls} placeholder="mis. Upah tukang pasang bata" value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} />
              <input className={inputCls} placeholder="Satuan" value={manual.unit} onChange={(e) => setManual({ ...manual, unit: e.target.value })} />
              <button
                type="button"
                disabled={!manual.name.trim()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control bg-brand px-3 text-sm font-semibold text-brand-fg disabled:opacity-50"
                onClick={() => {
                  void add({ cost_category: manual.cat, item_name: manual.name, qty: item.volume || 1, unit: manual.unit || item.unit, unit_price_rap: 0 });
                  setManual({ ...manual, name: '' });
                }}
              >
                <Plus className="h-4 w-4" /> Tambah
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
