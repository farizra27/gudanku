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
        {alu && (
          <div className="inline-flex gap-1" role="group" aria-label="Warna aluminium">
            {[
              { c: ALU_BLACK, l: 'Hitam' },
              { c: ALU_WHITE, l: 'Putih' },
            ].map((o) => {
              const on = (t.color === ALU_WHITE ? ALU_WHITE : ALU_BLACK) === o.c;
              return (
                <button
                  key={o.c}
                  type="button"
                  disabled={readOnly}
                  data-testid={`opening-alu-${o.l.toLowerCase()}`}
                  onClick={() => put({ color: o.c })}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 font-semibold ${on ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-200 bg-white text-slate-600'}`}
                >
                  <span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: o.c }} />
                  {o.l}
                </button>
              );
            })}
          </div>
        )}
        {door && alu && <span className="text-[0.6875rem] text-slate-500">Daun aluminium berkaca di tengah (seperti jendela).</span>}
      </div>
      {!alu && (
        <ColorField
          label={`Warna ${gate ? 'pagar' : frameOnly ? 'kusen' : 'kusen & daun'}`}
          value={t.color}
          placeholder={mat === 'KAYU' ? 'Warna kayu bawaan' : 'Warna bawaan'}
          disabled={readOnly}
          testId="opening-color"
          onChange={(hex) => put({ color: hex })}
        />
      )}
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
