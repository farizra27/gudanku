'use client';

/** Manajemen Addendum (CCO): pekerjaan tambah (+) / kurang (−) setelah LOCKED, tanpa mengubah kontrak awal. */
import React, { useState } from 'react';
import { CheckCircle2, FilePlus2, Plus, Trash2 } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { createAddendum, deleteAddendum, deleteAddendumItem, updateAddendum, upsertAddendumItem } from '@/lib/rab/rabStore';
import type { PhaseRef, RabTotals } from '@/lib/rab/rabCalc';
import type { AddendumChangeType, RabAddendum, RabAddendumItem, RabHeader, RabWorkItem } from '@/types/rab';
import { DraftNumber, MoneyInput, btnGhostSm, btnPrimary, btnSecondary, inputCls, rp, selectCls, vol } from './RabUi';

interface Draft {
  work_item_id: string;
  work_name: string;
  progress_master_id: string;
  change_type: AddendumChangeType;
  volume: number;
  unit: string;
  unit_price_rab: number;
  unit_price_rap: number;
}

const EMPTY: Draft = { work_item_id: '', work_name: '', progress_master_id: '', change_type: 'TAMBAH', volume: 1, unit: 'm²', unit_price_rab: 0, unit_price_rap: 0 };

function sumItems(list: RabAddendumItem[]) {
  return {
    rab: list.reduce((s, i) => s + Number(i.volume_delta) * Number(i.unit_price_rab), 0),
    rap: list.reduce((s, i) => s + Number(i.volume_delta) * Number(i.unit_price_rap), 0),
  };
}

function AddendumCard({ a, items, workItems, phases }: { a: RabAddendum; items: RabAddendumItem[]; workItems: RabWorkItem[]; phases: PhaseRef[] }) {
  const { activeUser } = useAppData();
  const { run } = useRabData();
  const [d, setD] = useState<Draft>(EMPTY);
  const draft = a.status === 'DRAFT';
  const s = sumItems(items);
  const phaseName = (id: string | null) => phases.find((p) => p.id === id)?.name || 'Lain-lain';

  const pickWork = (id: string) => {
    const w = workItems.find((x) => x.id === id);
    if (!w) return setD({ ...d, work_item_id: '' });
    setD({ ...d, work_item_id: w.id, work_name: w.work_name, progress_master_id: w.progress_master_id || '', unit: w.unit, unit_price_rab: w.unit_price_rab, unit_price_rap: w.unit_price_rap });
  };

  const add = async () => {
    const ok = await run(
      () =>
        upsertAddendumItem(activeUser, {
          addendum_id: a.id,
          work_item_id: d.work_item_id || null,
          progress_master_id: d.progress_master_id || null,
          work_name: d.work_name,
          change_type: d.change_type,
          volume_delta: d.volume,
          unit: d.unit,
          unit_price_rab: d.unit_price_rab,
          unit_price_rap: d.unit_price_rap,
        }),
      `Item ${d.change_type === 'TAMBAH' ? 'tambah' : 'kurang'} dicatat di ${a.addendum_code}.`
    );
    if (ok) setD(EMPTY);
  };

  return (
    <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-base font-bold text-slate-900">{a.addendum_code}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${draft ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{draft ? 'Draft' : 'Disetujui'}</span>
          </div>
          <div className="text-sm text-slate-600">{a.title || '-'}</div>
        </div>
        <div className="text-right text-sm">
          <div className="font-bold tabular-nums text-sky-700">RAB {s.rab >= 0 ? '+' : ''}{rp(s.rab)}</div>
          <div className="tabular-nums text-violet-700">RAP {s.rap >= 0 ? '+' : ''}{rp(s.rap)}</div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-xs font-semibold text-slate-500">
            <tr className="border-b border-slate-200">
              <th className="px-2 py-1.5 text-left">Jenis</th>
              <th className="px-2 py-1.5 text-left">Pekerjaan</th>
              <th className="px-2 py-1.5 text-right">Volume</th>
              <th className="px-2 py-1.5 text-right">Harga RAB</th>
              <th className="px-2 py-1.5 text-right">Harga RAP</th>
              <th className="px-2 py-1.5 text-right">Jumlah RAB</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={7} className="px-2 py-3 text-center text-xs text-slate-500">Belum ada item.</td>
              </tr>
            )}
            {items.map((i) => (
              <tr key={i.id} className="border-b border-slate-100">
                <td className="px-2 py-1.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${i.change_type === 'TAMBAH' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                    {i.change_type === 'TAMBAH' ? '+ Tambah' : '− Kurang'}
                  </span>
                </td>
                <td className="px-2 py-1.5">
                  <div className="font-medium text-slate-900">{i.work_name}</div>
                  <div className="text-xs text-slate-500">{phaseName(i.progress_master_id)}</div>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {vol(i.volume_delta)} {i.unit}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">{rp(i.unit_price_rab)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-violet-700">{rp(i.unit_price_rap)}</td>
                <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{rp(i.volume_delta * i.unit_price_rab)}</td>
                <td className="px-1 py-1.5">
                  {draft && (
                    <button type="button" aria-label="Hapus item addendum" className={`${btnGhostSm} text-red-700`} onClick={() => void run(() => deleteAddendumItem(activeUser, i.id))}>
                      <Trash2 />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {draft && (
        <div className="flex flex-col gap-2 rounded-card bg-slate-50 p-3">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-[1.2fr_1.2fr_140px]">
            <select className={selectCls} value={d.work_item_id} onChange={(e) => pickWork(e.target.value)} aria-label="Pekerjaan dari RAB">
              <option value="">— Pekerjaan baru (di luar RAB) —</option>
              {workItems.map((w) => (
                <option key={w.id} value={w.id}>
                  {phaseName(w.progress_master_id)} · {w.work_name}
                </option>
              ))}
            </select>
            <input className={inputCls} placeholder="Uraian pekerjaan" value={d.work_name} onChange={(e) => setD({ ...d, work_name: e.target.value })} />
            <div className="grid grid-cols-2 gap-1 rounded-control border border-slate-200 bg-white p-1">
              {(['TAMBAH', 'KURANG'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setD({ ...d, change_type: t })}
                  className={`min-h-[36px] rounded-[5px] text-xs font-semibold ${d.change_type === t ? (t === 'TAMBAH' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800') : 'text-slate-600'}`}
                >
                  {t === 'TAMBAH' ? '+ Tambah' : '− Kurang'}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_1fr_1fr_1.4fr_1.4fr_auto]">
            {!d.work_item_id && (
              <select className={selectCls} value={d.progress_master_id} onChange={(e) => setD({ ...d, progress_master_id: e.target.value })} aria-label="Fase">
                <option value="">Fase…</option>
                {phases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex h-11 items-center rounded-control border-[1.5px] border-slate-200 bg-white">
              <DraftNumber value={d.volume} decimals={2} aria-label="Volume" onCommit={(v) => setD({ ...d, volume: Math.abs(v) })} className="h-full w-full min-w-0 bg-transparent px-2 text-right text-sm outline-none" />
            </div>
            <input className={inputCls} placeholder="Satuan" value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })} />
            <MoneyInput value={d.unit_price_rab} ariaLabel="Harga satuan RAB" onCommit={(v) => setD({ ...d, unit_price_rab: v })} />
            <MoneyInput value={d.unit_price_rap} ariaLabel="Harga satuan RAP" onCommit={(v) => setD({ ...d, unit_price_rap: v })} className="bg-violet-50" />
            <button type="button" className={`${btnPrimary} col-span-2 md:col-span-1`} disabled={!d.work_name.trim() || !d.volume} onClick={() => void add()}>
              <Plus /> Catat
            </button>
          </div>
          <div className="mt-1 grid grid-cols-2 gap-2 md:flex md:justify-end">
            <button type="button" className={btnSecondary} onClick={() => void run(() => deleteAddendum(activeUser, a.id), `${a.addendum_code} dihapus.`)}>
              <Trash2 /> Hapus Draft
            </button>
            <button type="button" className={btnPrimary} disabled={items.length === 0} onClick={() => void run(() => updateAddendum(activeUser, a.id, { approve: true }), `${a.addendum_code} disetujui.`)}>
              <CheckCircle2 /> Setujui Addendum
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AddendumPanel({ header, workItems, phases, totals }: { header: RabHeader; workItems: RabWorkItem[]; phases: PhaseRef[]; totals: RabTotals }) {
  const { activeUser } = useAppData();
  const { rab, run } = useRabData();
  const [title, setTitle] = useState('');
  const adds = (rab?.rab_addendums || []).filter((a) => a.rab_id === header.id).sort((a, b) => a.addendum_code.localeCompare(b.addendum_code));
  const itemsOf = (id: string) => (rab?.rab_addendum_items || []).filter((i) => i.addendum_id === id);
  const approved = sumItems(adds.filter((a) => a.status === 'APPROVED').flatMap((a) => itemsOf(a.id)));

  if (header.status !== 'LOCKED' && !header.approved_at) {
    return (
      <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
        Addendum (CCO) tersedia untuk versi RAB yang ditandai <b>Disetujui</b> (Menu › Daftar Versi/Draft RAB).
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-card border border-slate-200 bg-white p-3 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Nilai Kontrak Awal (tetap)</div>
          <div className="text-lg font-bold tabular-nums text-slate-900">{rp(totals.grandTotal)}</div>
          <div className="text-xs text-slate-500">Subtotal {rp(totals.subtotalRabNet)} sebelum Fee & PPN</div>
        </div>
        <div className="rounded-card border border-blue-200 bg-blue-50 p-3 shadow-sm">
          <div className="text-xs font-semibold text-blue-700">Addendum disetujui (sebelum Fee & PPN)</div>
          <div className="text-lg font-bold tabular-nums text-slate-900">
            {approved.rab >= 0 ? '+' : ''}
            {rp(approved.rab)}
          </div>
          <div className="text-xs text-violet-700">RAP {approved.rap >= 0 ? '+' : ''}{rp(approved.rap)}</div>
        </div>
        <div className="rounded-card border border-emerald-200 bg-emerald-50 p-3 shadow-sm">
          <div className="text-xs font-semibold text-emerald-700">Subtotal RAB setelah Addendum</div>
          <div className="text-lg font-bold tabular-nums text-slate-900">{rp(totals.subtotalRabNet + approved.rab)}</div>
        </div>
      </section>
      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3 shadow-sm md:flex-row">
        <input className={inputCls} placeholder="Judul addendum (mis. Tambah kanopi carport)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button
          type="button"
          className={`${btnPrimary} w-full shrink-0 md:w-auto`}
          onClick={async () => {
            const id = await run(() => createAddendum(activeUser, header.id, title), 'Addendum baru dibuat.');
            if (id) setTitle('');
          }}
        >
          <FilePlus2 /> Buat Addendum
        </button>
      </div>
      {adds.map((a) => (
        <AddendumCard key={a.id} a={a} items={itemsOf(a.id)} workItems={workItems} phases={phases} />
      ))}
    </div>
  );
}
