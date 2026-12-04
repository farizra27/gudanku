'use client';

import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { deleteCompanionRule, upsertCompanionRule } from '@/lib/rab/rabStore';
import { COST_CATEGORY_LABEL } from '@/lib/rab/rabDefaults';
import type { CostCategory } from '@/types/rab';
import { RabModal, btnGhostSm, btnPrimary, btnSecondary, inputCls, selectCls } from './RabUi';

const EMPTY = { id: '', trigger_keyword: '', suggested_category: 'MATERIAL' as CostCategory, suggested_item_name: '', suggested_unit: '' };

/** Aturan Saran Item (Smart Companion) — pengaturan ringan untuk Owner. */
export function CompanionRulesModal({ onClose }: { onClose: () => void }) {
  const { activeUser } = useAppData();
  const { rab, run } = useRabData();
  const [form, setForm] = useState(EMPTY);
  const [q, setQ] = useState('');

  const groups = useMemo(() => {
    const m = new Map<string, NonNullable<typeof rab>['rab_companion_rules']>();
    for (const r of rab?.rab_companion_rules || []) {
      if (q && !`${r.trigger_keyword} ${r.suggested_item_name}`.toLowerCase().includes(q.toLowerCase())) continue;
      const k = r.trigger_keyword;
      m.set(k, [...(m.get(k) || []), r]);
    }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [rab, q]);

  const save = async () => {
    const ok = await run(
      () =>
        upsertCompanionRule(activeUser, {
          id: form.id || undefined,
          trigger_keyword: form.trigger_keyword,
          suggested_category: form.suggested_category,
          suggested_item_name: form.suggested_item_name,
          suggested_unit: form.suggested_unit || null,
        }).then(() => true),
      form.id ? 'Aturan saran diperbarui.' : 'Aturan saran ditambahkan.'
    );
    if (ok) setForm(EMPTY);
  };

  return (
    <RabModal
      size="lg"
      title="Aturan Saran Item (Smart Companion)"
      subtitle="Saat Owner menambah pekerjaan / material yang mengandung kata kunci, RaB.Ku menyarankan item pendukung. 100% hanya untuk cross-check internal."
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-2 rounded-card border border-slate-200 bg-slate-50 p-3 md:grid-cols-[1fr_150px_1.4fr_110px_auto]">
          <input className={inputCls} placeholder="Kata kunci (mis. Keramik)" value={form.trigger_keyword} onChange={(e) => setForm({ ...form, trigger_keyword: e.target.value })} />
          <select className={selectCls} value={form.suggested_category} onChange={(e) => setForm({ ...form, suggested_category: e.target.value as CostCategory })}>
            {(Object.keys(COST_CATEGORY_LABEL) as CostCategory[]).map((c) => (
              <option key={c} value={c}>
                {COST_CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
          <input className={inputCls} placeholder="Item yang disarankan" value={form.suggested_item_name} onChange={(e) => setForm({ ...form, suggested_item_name: e.target.value })} />
          <input className={inputCls} placeholder="Satuan" value={form.suggested_unit} onChange={(e) => setForm({ ...form, suggested_unit: e.target.value })} />
          <div className="grid grid-cols-2 gap-2 md:flex">
            {form.id && (
              <button type="button" className={btnSecondary} onClick={() => setForm(EMPTY)}>
                Batal
              </button>
            )}
            <button type="button" className={`${btnPrimary} ${form.id ? '' : 'col-span-2'}`} onClick={() => void save()} disabled={!form.trigger_keyword.trim() || !form.suggested_item_name.trim()}>
              {form.id ? <Save /> : <Plus />} {form.id ? 'Simpan' : 'Tambah'}
            </button>
          </div>
        </div>

        <input className={inputCls} placeholder="Cari kata kunci / item…" value={q} onChange={(e) => setQ(e.target.value)} />

        {groups.length === 0 && <p className="text-center text-sm text-slate-500">Belum ada aturan.</p>}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {groups.map(([kw, rules]) => (
            <div key={kw} className="rounded-card border border-slate-200 bg-white p-3 shadow-sm">
              <div className="mb-2 text-sm font-bold text-slate-900">“{kw}”</div>
              <ul className="flex flex-col gap-1">
                {rules.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 text-sm">
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{COST_CATEGORY_LABEL[r.suggested_category]}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-800">
                      {r.suggested_item_name}
                      {r.suggested_unit ? <span className="text-slate-500"> · {r.suggested_unit}</span> : null}
                    </span>
                    {r.is_system_default && <span className="hidden text-[0.625rem] font-semibold uppercase text-slate-400 sm:inline">bawaan</span>}
                    <button
                      type="button"
                      aria-label={`Ubah ${r.suggested_item_name}`}
                      className={btnGhostSm}
                      onClick={() =>
                        setForm({
                          id: r.id,
                          trigger_keyword: r.trigger_keyword,
                          suggested_category: r.suggested_category,
                          suggested_item_name: r.suggested_item_name,
                          suggested_unit: r.suggested_unit || '',
                        })
                      }
                    >
                      <Pencil />
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus ${r.suggested_item_name}`}
                      className={`${btnGhostSm} text-red-700`}
                      onClick={() => void run(() => deleteCompanionRule(activeUser, r.id), 'Aturan saran dihapus.')}
                    >
                      <Trash2 />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </RabModal>
  );
}
