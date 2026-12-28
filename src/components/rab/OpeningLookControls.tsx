'use client';

/**
 * Revisi 20 Des: material & warna tipe pintu / jendela / pagar (+ desain pintu dari Master Data).
 * Pintu & jendela: Kayu (warna bebas, hex) atau Aluminium (hanya hitam / putih; pintu aluminium berkaca di tengah).
 * Pagar: Besi (bawaan), Kayu, atau Aluminium.
 */
import React from 'react';
import type { RabOpeningType } from '@/types/rab';
import { ALU_BLACK, ALU_WHITE } from '@/lib/rab/rab3d';
import { DOOR_DESIGN_TARGET, useFinishAssets } from '@/lib/rab/rabAssets';
import { isPanel } from '@/lib/rab/rabPanel';
import { ColorField } from './RoomPaintSection';

const sel = 'h-8 rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 disabled:bg-slate-50';

/** Pilihan warna aluminium; `same` menambah pilihan ikut warna kusen. */
function AluPick({ label, value, same, readOnly, testId, onPick }: { label: string; value?: string; same?: boolean; readOnly?: boolean; testId: string; onPick: (c?: string) => void }) {
  const opts: { c?: string; l: string }[] = [...(same ? [{ l: 'Ikut kusen' }] : []), { c: ALU_BLACK, l: 'Hitam' }, { c: ALU_WHITE, l: 'Putih' }];
  return (
    <div className="inline-flex flex-wrap gap-1" role="group" aria-label={label}>
      {opts.map((o) => {
        const on = value === o.c;
        return (
          <button
            key={o.l}
            type="button"
            disabled={readOnly}
            aria-pressed={on}
            data-testid={`${testId}-${o.c ? o.l.toLowerCase() : 'ikut'}`}
            onClick={() => onPick(o.c)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 font-semibold ${on ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-200 bg-white text-slate-600'}`}
          >
            {o.c && <span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: o.c }} />}
            {o.l}
          </button>
        );
      })}
    </div>
  );
}

export function OpeningLookControls({ t, put, readOnly }: { t: RabOpeningType; put: (p: Partial<RabOpeningType>) => void; readOnly?: boolean }) {
  const { rows } = useFinishAssets();
  if (t.kind === 'ROSTER') return null;
  const gate = t.kind === 'PAGAR';
  // Daun berdesain punya bahan & warna sendiri; yang tersisa di sini hanya kusennya.
  const frameOnly = isPanel(t);
  const door = t.kind === 'PINTU' && !t.garage && !frameOnly;
  const mat = t.mat || (gate ? 'BESI' : 'KAYU');
  const designs = rows.filter((r) => r.target === DOOR_DESIGN_TARGET);
  const alu = mat === 'ALUMINIUM';
  const design = door && !alu && t.design_id ? designs.find((d) => d.asset_id === t.design_id) : undefined;
  // Daun berfoto tidak bercat, jadi warnanya tidak ditawarkan.
  const leaf = !gate && !frameOnly && !design;
  return (
    <div className="flex flex-col gap-1.5 rounded-control border border-slate-100 bg-slate-50/70 p-2 text-xs" data-testid="opening-look">
      <div className="flex flex-wrap items-center gap-1.5">
        <label className="inline-flex items-center gap-1 font-semibold text-slate-600">
          {frameOnly ? 'Material kusen' : 'Material'}
          <select
            className={sel}
            disabled={readOnly}
            value={mat}
            aria-label={`Material ${t.code}`}
            data-testid="opening-mat"
            onChange={(e) => {
              const m = e.target.value as NonNullable<RabOpeningType['mat']>;
              const def = gate ? 'BESI' : 'KAYU';
              // Aluminium hanya hitam/putih: warna lain diganti hitam; desain foto hanya untuk pintu kayu.
              put({
                mat: m === def ? undefined : m,
                ...((m === 'ALUMINIUM') !== alu ? { leaf_color: undefined } : {}),
                ...(m === 'ALUMINIUM' ? { color: t.color === ALU_WHITE ? ALU_WHITE : ALU_BLACK, design_id: undefined } : {}),
                ...(t.mat === 'ALUMINIUM' && m !== 'ALUMINIUM' ? { color: undefined } : {}),
              });
            }}
          >
            {gate && <option value="BESI">Besi</option>}
            <option value="KAYU">Kayu</option>
            <option value="ALUMINIUM">Aluminium</option>
          </select>
        </label>
        {alu && leaf && <span className="w-full font-semibold text-slate-600">Warna kusen</span>}
        {alu && <AluPick label={leaf || frameOnly ? 'Warna kusen' : 'Warna aluminium'} value={t.color === ALU_WHITE ? ALU_WHITE : ALU_BLACK} readOnly={readOnly} testId="opening-alu" onPick={(c) => put({ color: c })} />}
        {door && alu && <span className="text-[0.6875rem] text-slate-500">Daun aluminium berkaca di tengah (seperti jendela).</span>}
      </div>
      {alu && leaf && (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="opening-leaf">
          <span className="w-full font-semibold text-slate-600">Warna daun</span>
          <AluPick label="Warna daun" value={t.leaf_color} same readOnly={readOnly} testId="opening-leaf-alu" onPick={(c) => put({ leaf_color: c })} />
        </div>
      )}
      {!alu && leaf && <span className="font-semibold text-slate-600">Warna kusen</span>}
      {!alu && (
        <ColorField
          label={gate ? 'pagar' : 'kusen'}
          value={t.color}
          placeholder={mat === 'KAYU' ? 'Warna kayu bawaan' : 'Warna bawaan'}
          disabled={readOnly}
          testId="opening-color"
          onChange={(hex) => put({ color: hex })}
        />
      )}
      {!alu && leaf && (
        <div className="flex flex-col gap-1.5" data-testid="opening-leaf">
          <span className="font-semibold text-slate-600">Warna daun</span>
          <ColorField label="daun" value={t.leaf_color} placeholder="Ikut warna kusen" disabled={readOnly} testId="opening-leaf-color" onChange={(hex) => put({ leaf_color: hex })} />
        </div>
      )}
      {design && <span className="text-[0.6875rem] text-slate-500">Daunnya memakai foto desain pintu. Pilih Polos untuk memberi warna daun sendiri.</span>}
      {door && !alu && (
        <div className="flex items-center gap-2">
          {design?.image && <img src={design.image} alt="" className="h-12 w-8 shrink-0 rounded border border-slate-200 object-cover" />}
          <label className="inline-flex min-w-0 flex-1 items-center gap-1 font-semibold text-slate-600">
            Desain pintu
            <select
              className={`${sel} min-w-0 flex-1`}
              disabled={readOnly}
              value={t.design_id && designs.some((d) => d.asset_id === t.design_id) ? t.design_id : ''}
              aria-label={`Desain pintu ${t.code}`}
              data-testid="opening-design"
              onChange={(e) => put({ design_id: e.target.value || undefined })}
            >
              <option value="">Polos (tanpa foto)</option>
              {designs.map((d) => (
                <option key={d.asset_id} value={d.asset_id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {door && !alu && !designs.length && <span className="text-[0.6875rem] text-slate-500">Tambah foto desain pintu di Settings › Master Data › Desain Pintu.</span>}
    </div>
  );
}
