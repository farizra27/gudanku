'use client';

/** DWG Notulen 01 T5: Settings › Master Data › Master Ukuran Struktur (template ukuran, auto-merge duplikat). */
import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  COMPONENT_LABEL,
  COMPONENT_TYPES,
  deleteStructureTemplate,
  describeSize,
  saveStructureTemplate,
  updateStructureTemplate,
  useStructureTemplates,
} from '@/lib/rab/structureTemplates';
import type { StructureComponentType } from '@/types/rab';

const inp = 'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums focus:border-primary focus:outline-none';

function Num({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [d, setD] = useState(String(value));
  React.useEffect(() => setD(String(value)), [value]);
  return (
    <input
      className={inp}
      inputMode="decimal"
      value={d}
      onChange={(e) => setD(e.target.value)}
      onBlur={() => {
        const n = Number(d.replace(',', '.'));
        if (Number.isFinite(n) && n >= 0 && n !== value) onCommit(n);
        else setD(String(value));
      }}
    />
  );
}

export function MasterStructureSizePanel() {
  const rows = useStructureTemplates();
  const [type, setType] = useState<StructureComponentType>('KOLOM_INDUK');
  const [name, setName] = useState('');
  const [dims, setDims] = useState({ l: 0, w: 0, h: 0 });
  const [msg, setMsg] = useState('');

  const add = async () => {
    if (dims.l + dims.w + dims.h <= 0) {
      setMsg('Isi minimal satu ukuran.');
      return;
    }
    const { row, merged } = await saveStructureTemplate({ component_type: type, template_name: name, dims });
    setMsg(merged ? `Ukuran sama sudah ada, digabung ke "${row.template_name}".` : `Template "${row.template_name}" ditambahkan.`);
    setName('');
  };

  return (
    <section className="flex flex-col gap-4" data-testid="master-structure-sizes">
      <div>
        <h3 className="text-base font-bold text-slate-900">Master Ukuran Struktur</h3>
        <p className="text-xs text-slate-500">
          Template ukuran komponen struktur untuk DWG Builder (cm). Ukuran identik pada jenis komponen yang sama otomatis digabung sehingga daftar tetap bersih.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-card border border-slate-200 bg-white p-3 sm:grid-cols-6">
        <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-slate-600">
          Komponen
          <select className={inp} value={type} onChange={(e) => setType(e.target.value as StructureComponentType)} aria-label="Komponen">
            {COMPONENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {COMPONENT_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-slate-600 sm:col-span-4">
          Nama template
          <input className={inp} value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. K1 20×20" aria-label="Nama template" />
        </label>
        {(['l', 'w', 'h'] as const).map((k) => (
          <label key={k} className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            {k === 'l' ? 'P (cm)' : k === 'w' ? 'L (cm)' : 'T (cm)'}
            <Num value={dims[k]} onCommit={(v) => setDims((d) => ({ ...d, [k]: v }))} />
          </label>
        ))}
        <div className="col-span-2 flex items-end sm:col-span-3">
          <button type="button" onClick={() => void add()} className="inline-flex min-h-[36px] items-center gap-1 rounded-control bg-primary px-3 text-xs font-bold text-primary-fg">
            <Plus className="h-4 w-4" /> Tambah template
          </button>
        </div>
      </div>
      {msg && (
        <p className="text-xs font-semibold text-emerald-700" role="status">
          {msg}
        </p>
      )}
      {COMPONENT_TYPES.map((t) => {
        const list = rows.filter((r) => r.component_type === t);
        if (!list.length) return null;
        return (
          <div key={t} className="rounded-card border border-slate-200 bg-white">
            <h4 className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-900">
              {COMPONENT_LABEL[t]} <span className="font-normal text-slate-500">({list.length})</span>
            </h4>
            <ul>
              {list.map((r) => (
                <li key={r.structure_size_id} className="grid grid-cols-2 items-end gap-2 border-b border-slate-100 px-3 py-2 last:border-0 sm:grid-cols-[1fr_5rem_5rem_5rem_auto]">
                  <input
                    className={`${inp} col-span-2 sm:col-span-1`}
                    defaultValue={r.template_name}
                    aria-label="Nama template"
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== r.template_name) void updateStructureTemplate(r.structure_size_id, { template_name: v });
                    }}
                  />
                  <Num value={r.length_cm} onCommit={(v) => void updateStructureTemplate(r.structure_size_id, { length_cm: v }).then((x) => x.merged && setMsg('Ukuran sama dengan template lain, digabung.'))} />
                  <Num value={r.width_cm} onCommit={(v) => void updateStructureTemplate(r.structure_size_id, { width_cm: v }).then((x) => x.merged && setMsg('Ukuran sama dengan template lain, digabung.'))} />
                  <Num value={r.height_cm} onCommit={(v) => void updateStructureTemplate(r.structure_size_id, { height_cm: v }).then((x) => x.merged && setMsg('Ukuran sama dengan template lain, digabung.'))} />
                  <button
                    type="button"
                    onClick={() => void deleteStructureTemplate(r.structure_size_id)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-slate-200 text-red-600 hover:bg-red-50"
                    aria-label={`Hapus ${r.template_name} (${describeSize(r)})`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {!rows.length && <p className="text-sm text-slate-500">Belum ada template. Tambahkan di atas, atau simpan dari tab Struktur di Editor DWG.</p>}
    </section>
  );
}
