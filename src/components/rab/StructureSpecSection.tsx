'use client';

/**
 * DWG Notulen 01 Tahap 5: daftar komponen struktur (P × L × T) dengan Combobox template
 * (pilih dari Master Ukuran Struktur atau ketik manual) + tombol "Simpan sebagai Template".
 */
import { hangW, type WallMat } from '@/lib/rab/rabWallMat';
import React, { useState } from 'react';
import { BookmarkPlus, Check, ChevronDown, PencilLine } from 'lucide-react';
import { useClickAway } from '@/components/useClickAway';
import { structureOf } from '@/lib/rab/rabStructure';
import { wallThickness } from '@/lib/rab/rabRooms';
import {
  SPEC_COMPONENTS,
  applyTemplate,
  componentDims,
  describeSize,
  fieldValue,
  saveStructureTemplate,
  useStructureTemplates,
  type SpecComponent,
} from '@/lib/rab/structureTemplates';
import type { MasterStructureSize, RabSiteModel, RabStructure } from '@/types/rab';
import { DraftNumber } from './RabUi';
import { StructThumb } from './CardThumbs';
import { WallMatCard } from './WallMatCard';
import { CardActionRow, CardMenu, useCardActionsBelow } from './CardActions';

/** Kelompok kartu: pondasi, kolom, lalu balok & bidang. */
const GROUPS: { title: string; ids: string[] }[] = [
  { title: 'Pondasi & Balok Tanah', ids: ['cakar', 'sloof'] },
  { title: 'Kolom & Elemen Vertikal', ids: ['kolom_induk', 'kolom_tanam', 'kolom_praktis'] },
  { title: 'Balok & Bidang Struktur', ids: ['balok_induk', 'ring_balok', 'balok_anak', 'balok_gantung', 'dak'] },
  { title: 'Dinding', ids: ['dinding'] },
];
const rest = SPEC_COMPONENTS.filter((c) => !GROUPS.some((g) => g.ids.includes(c.id)));
const SPEC_GROUPS = [...GROUPS.map((g) => ({ title: g.title, list: g.ids.flatMap((id) => SPEC_COMPONENTS.filter((c) => c.id === id)) })), ...(rest.length ? [{ title: 'Lainnya', list: rest }] : [])];

const field =
  'h-10 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-right text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';

function TemplateCombo({ templates, disabled, onPick }: { templates: MasterStructureSize[]; disabled: boolean; onPick: (t: MasterStructureSize) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-10 w-full items-center justify-between gap-2 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate">{templates.length ? 'Pilih template…' : 'Belum ada template'}</span>
        <ChevronDown className="h-4 w-4 shrink-0" />
      </button>
      {open && templates.length > 0 && (
        <ul role="listbox" className="absolute z-30 mt-1 max-h-56 w-full min-w-[12rem] overflow-auto rounded-control border border-slate-200 bg-white py-1 shadow-lg">
          {templates.map((t) => (
            <li key={t.structure_size_id}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  onPick(t);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-100"
              >
                <span className="truncate font-semibold text-slate-800">{t.template_name}</span>
                <span className="shrink-0 tabular-nums text-slate-500">{describeSize(t)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function StructureSpecSection({
  site,
  readOnly,
  onChange,
}: {
  site: RabSiteModel;
  readOnly: boolean;
  onChange: (patch: { structure?: RabStructure; wall_t?: number; wall_mat?: WallMat }) => void;
}) {
  const st = structureOf(site);
  // Lebar balok gantung kosong = ikut tebal bahan dinding.
  const view: RabStructure = { ...st, hang_w: hangW(site) };
  const wallT = wallThickness(site);
  const templates = useStructureTemplates();
  const [msg, setMsg] = useState<Record<string, string>>({});
  // Notulen 02 (Struktur): tiap komponen tampil sebagai kartu seperti Ruangan; form ukuran dibuka lewat Edit.
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const actionsBelow = useCardActionsBelow();
  const setOpen = (id: string, on: boolean) =>
    setOpenIds((prev) => {
      const n = new Set(prev);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const sizeText = (c: SpecComponent) => {
    const dimParts: string[] = [];
    const extras: string[] = [];
    const seen = new Set<string>();
    for (const d of ['l', 'w', 'h'] as const) {
      const f = c.fields.find((x) => x.dims.includes(d));
      if (!f) continue;
      seen.add(d);
      const v = fieldValue(view, wallT, f);
      dimParts.push(`${d === 'l' ? 'P' : d === 'w' ? 'L' : 'T'} ${String(v).replace('.', ',')}`);
    }
    for (const f of c.fields) if (!f.dims.length) extras.push(`${f.label.replace(/\s*\(.*\)/, '')} ${String(fieldValue(view, wallT, f)).replace('.', ',')}${f.cm ? ' cm' : ' m'}`);
    const main = dimParts.length ? `${dimParts.join(' × ')} cm` : '';
    return { main: main || extras.shift() || '', extras };
  };

  const setField = (c: SpecComponent, key: string, cmv: number, cm: boolean) => {
    const val = cm ? cmv / 100 : cmv;
    if (!(val >= 0)) return;
    const rounded = Math.round(val * 1000) / 1000;
    if (key === 'wall_t') {
      if (rounded > 0) onChange({ wall_t: rounded });
      return;
    }
    if (key === 'hang_w' && !(rounded > 0)) {
      onChange({ structure: { ...st, hang_w: undefined } });
      return;
    }
    if (rounded <= 0 && !['tanam_h'].includes(key)) return;
    onChange({ structure: { ...st, [key]: rounded } });
    void c;
  };

  const pick = (c: SpecComponent, t: MasterStructureSize) => {
    const patch = applyTemplate(c, t);
    const nextSt: RabStructure = { ...st };
    let nextWall: number | undefined;
    for (const [k, v] of Object.entries(patch)) {
      if (v == null) continue;
      if (k === 'wall_t') nextWall = v;
      else (nextSt as unknown as Record<string, number>)[k] = v;
    }
    onChange({ structure: nextSt, ...(nextWall != null ? { wall_t: nextWall } : {}) });
  };

  const saveTpl = async (c: SpecComponent) => {
    const { dims, extra } = componentDims(c, view, wallT);
    try {
      const { row, merged } = await saveStructureTemplate({
        component_type: c.type,
        template_name: `${c.label} ${describeSize({ component_type: c.type, length_cm: dims.l, width_cm: dims.w, height_cm: dims.h })}`,
        dims,
        extra,
      });
      setMsg((m) => ({
        ...m,
        [c.id]: merged ? `Ukuran sama sudah ada, digabung ke "${row.template_name}".` : `Tersimpan sebagai template "${row.template_name}".`,
      }));
    } catch (e) {
      setMsg((m) => ({ ...m, [c.id]: e instanceof Error ? e.message : 'Gagal menyimpan template.' }));
    }
  };

  return (
    <section className="flex flex-col gap-3" data-testid="structure-spec">
      <p className="text-xs text-slate-500">
        Isi ukuran manual, atau pilih dari template Master Ukuran Struktur. Simpan ukuran yang sering dipakai sebagai template (ukuran yang sama otomatis digabung).
      </p>
      {SPEC_GROUPS.map((g) => (
        <div key={g.title} className="flex flex-col gap-2" data-testid="spec-group">
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-900">{g.title}</h4>
            <span className="shrink-0 text-xs text-slate-500">{g.list.length + (g.title === 'Dinding' ? 1 : 0)} elemen</span>
          </div>
      {g.title === 'Dinding' && <WallMatCard site={site} readOnly={readOnly} onPick={(wall_mat) => onChange({ wall_mat })} />}
      {g.list.map((c) => {
        if (!openIds.has(c.id)) {
          const size = sizeText(c);
          return (
          <div key={c.id} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white px-3 py-2 shadow-sm" data-testid={`spec-card-${c.id}`}>
            <div className="flex items-center gap-2.5">
              <StructThumb id={c.id} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-900">{c.label}</div>
                <div className="text-sm font-medium tabular-nums text-slate-800" data-testid="spec-size">
                  {size.main}
                  {c.id !== 'cakar' && size.extras.map((x) => ` · ${x}`)}
                </div>
                {c.id === 'cakar' &&
                  size.extras.map((x) => (
                    <span key={x} className="mt-1 inline-block rounded-full bg-[#fdf0c4] px-2 py-0.5 text-xs font-semibold text-[#6b4f00]">
                      {x}
                    </span>
                  ))}
              </div>
              {!readOnly && !actionsBelow && <CardMenu actions={[{ label: 'Edit', icon: <PencilLine />, aria: `Edit ${c.label}`, onClick: () => setOpen(c.id, true), testId: 'spec-edit' }]} title={c.label} />}
            </div>
            {c.id === 'kolom_praktis' && (
              <div className="-mx-3 flex items-center gap-2 border-t last:-mb-2 last:rounded-b-card border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                <span className={`h-2 w-2 shrink-0 rounded-full border ${st.auto_kp === true ? 'border-emerald-600 bg-emerald-500' : 'border-slate-400 bg-slate-200'}`} aria-hidden />
                Kolom praktis otomatis di tengah dinding: {st.auto_kp === true ? 'aktif' : 'mati'}
              </div>
            )}
            {!readOnly && actionsBelow && <CardActionRow actions={[{ label: 'Edit', icon: <PencilLine />, aria: `Edit ${c.label}`, onClick: () => setOpen(c.id, true), testId: 'spec-edit' }]} />}
          </div>
          );
        }
        return (
        <div key={c.id} className="rounded-card border-2 border-primary/60 bg-slate-50/60 p-3" data-testid={`spec-${c.id}`}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900">{c.label}</h4>
            <button
              type="button"
              disabled={readOnly}
              onClick={() => void saveTpl(c)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-control border border-slate-200 px-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <BookmarkPlus className="h-3.5 w-3.5" /> Simpan sebagai Template
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-slate-600">
              Template
              <TemplateCombo templates={templates.filter((t) => t.component_type === c.type)} disabled={readOnly} onPick={(t) => pick(c, t)} />
            </label>
            {c.fields.map((f) => (
              <label key={String(f.key)} className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600">
                {f.label}
                <DraftNumber
                  value={fieldValue(view, wallT, f)}
                  decimals={f.cm ? 1 : 2}
                  disabled={readOnly}
                  onCommit={(v) => setField(c, String(f.key), v, f.cm)}
                  className={field}
                  aria-label={`${c.label} ${f.label}`}
                />
              </label>
            ))}
          </div>
          {c.note && <p className="mt-1.5 text-xs text-slate-500">{c.note}</p>}
          {c.id === 'kolom_praktis' && (
            <label className="mt-2 flex items-start gap-2 text-xs text-slate-700" data-testid="auto-kp">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" disabled={readOnly} checked={st.auto_kp === true} onChange={(e) => onChange({ structure: { ...st, auto_kp: e.target.checked } })} />
              <span>
                <b>Kolom praktis otomatis di tengah dinding</b>
                <span className="block text-slate-500">Bila aktif, sistem menambah kolom praktis tiap {String(st.max_span).replace('.', ',')} m di sepanjang dinding. Bawaannya mati: tempatkan kolom praktis sendiri lewat Tambah Kolom.</span>
              </span>
            </label>
          )}
          {msg[c.id] && (
            <p className="mt-1 text-xs font-semibold text-emerald-700" role="status">
              {msg[c.id]}
            </p>
          )}
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={() => setOpen(c.id, false)}
              data-testid="spec-done"
              className="inline-flex min-h-[32px] items-center gap-1 rounded-control bg-primary px-3 text-xs font-bold text-slate-900 hover:brightness-95"
            >
              <Check className="h-3.5 w-3.5" /> Selesai
            </button>
          </div>
        </div>
        );
      })}
        </div>
      ))}
    </section>
  );
}
