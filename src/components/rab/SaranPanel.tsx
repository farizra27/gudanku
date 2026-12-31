'use client';

/**
 * RaB.Ku Tahap 3: panel "Lihat Saran" per baris (tampilan Modal / RAP).
 * Jumlah = koefisien × volume baris. [Pakai] hanya menambah rincian modal (RAP) baris ini.
 */
import React, { useMemo, useState } from 'react';
import { Check, History, Lightbulb, Plus, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { addBreakdown, setRapMode, type BreakdownInput } from '@/lib/rab/rabStore';
import { getMaterialPickList, type MaterialPickInfo } from '@/lib/rab/gudangkuRead';
import { historyFor, learnedPrice, normUnit, seedFor, type CoefLine, type SeedEntry } from '@/lib/rab/rabCoefficients';
import { normalizeWorkName } from '@/lib/rab/rabCalc';
import { paintStepOf } from '@/lib/rab/rabPaintCoats';
import { COST_CATEGORY_LABEL } from '@/lib/rab/rabDefaults';
import type { RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { btnGhostSm, rp } from './RabUi';

interface SaranLine extends CoefLine {
  key: string;
  qty: number;
  price: number;
  priceSource: string;
  material: MaterialPickInfo | null;
  used: boolean;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const fmtQ = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 3 });

/**
 * Cari material Gudangku yang cocok. Satuan harus sama, kecuali kg → sak bila berat per sak
 * tertulis di nama/ukuran (mis. "Semen Tiga Roda 50kg"): jumlah dikonversi ke sak.
 */
function findMaterial(line: CoefLine, mats: MaterialPickInfo[]): { info: MaterialPickInfo; factor: number; unit: string } | null {
  if (line.cat !== 'MATERIAL' || !line.match?.length) return null;
  const u = normUnit(line.unit);
  for (const kw of line.match) {
    const k = normalizeWorkName(kw);
    for (const m of mats) {
      const text = normalizeWorkName(`${m.material.material_name} ${m.material.size || ''}`);
      if (!` ${text} `.includes(` ${k}`)) continue;
      const mu = normUnit(m.unit);
      if (mu === u) return { info: m, factor: 1, unit: m.unit };
      const w = `${m.material.material_name} ${m.material.size || ''}`.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*kg/);
      if (u === 'kg' && mu === 'sak' && w) {
        const kg = Number(w[1].replace(',', '.'));
        if (kg > 0) return { info: m, factor: 1 / kg, unit: m.unit };
      }
    }
  }
  return null;
}

/**
 * Baris gaya RAB lama: bahan & upah rinciannya (pembesian, amplas, alkali) ikut disarankan. Bahan yang sama dijumlahkan.
 * Rincian yang menambah volume tidak dihitung lagi, karena sudah ada di volume barisnya.
 */
function withParts(seed: SeedEntry | null, item: RabWorkItem): Pick<SeedEntry, 'label' | 'lines'> | null {
  const vol = Number(item.volume) || 0;
  const more = (item.detail || []).filter((p) => !p.add).flatMap((p) => {
    const e = seedFor(p.name, p.unit);
    return e ? [{ e, k: vol > 0 ? p.volume / vol : 0 }] : [];
  });
  if (!more.length) return seed;
  const lines = new Map<string, CoefLine>();
  for (const { l, k } of [...(seed?.lines || []).map((l) => ({ l, k: 1 })), ...more.flatMap(({ e, k }) => e.lines.map((l) => ({ l, k })))]) {
    const key = `${l.cat}|${l.name}|${l.unit}`;
    const was = lines.get(key);
    lines.set(key, { ...l, coef: (was?.coef || 0) + l.coef * k });
  }
  return { label: [seed?.label, ...new Set(more.map((m) => m.e.label))].filter(Boolean).join(' + '), lines: [...lines.values()] };
}

export function useSaran(item: RabWorkItem, own: RabRapBreakdown[]) {
  const { snapshot } = useAppData();
  const { rab } = useRabData();
  const mats = useMemo(() => (snapshot ? getMaterialPickList(snapshot) : []), [snapshot]);
  return useMemo(() => {
    const vol = Number(item.volume) || 0;
    const ownNames = new Set(own.map((b) => normalizeWorkName(b.item_name)));
    const hist = rab ? historyFor(item, rab.rab_headers, rab.rab_work_items, rab.rab_rap_breakdowns) : null;
    // Update 22 Des: lembar yang sudah punya baris cat alkali → cat dasar tidak dihitung lagi di baris cat dinding.
    const hasAlkaliRow = !!rab?.rab_work_items.some((i) => i.rab_id === item.rab_id && (i.tab_id || 'main') === (item.tab_id || 'main') && (i.row_type || 'ITEM') === 'ITEM' && (paintStepOf(i.work_name) === 'ALKALI' || !!i.detail?.some((p) => paintStepOf(p.name) === 'ALKALI')));
    const seed = withParts(seedFor(item.work_name, item.unit, { hasAlkaliRow }), item);
    const build = (lines: CoefLine[], prefix: string): SaranLine[] =>
      lines.map((l, i) => {
        const found = findMaterial(l, mats);
        const material = found?.info ?? null;
        const unit = found ? found.unit : l.unit;
        const coef = l.coef * (found?.factor ?? 1);
        const gk = material ? material.pricePerBase || material.lastRefPrice || 0 : 0;
        const learned = rab ? learnedPrice(material ? `${material.material.material_name}${material.material.size ? ` ${material.material.size}` : ''}` : l.name, unit, rab.rab_rap_breakdowns) ?? learnedPrice(l.name, l.unit, rab.rab_rap_breakdowns) : null;
        const price = gk || learned || 0;
        const name = material ? `${material.material.material_name}${material.material.size ? ` ${material.material.size}` : ''}` : l.name;
        return {
          ...l,
          name,
          unit,
          coef,
          key: `${prefix}${i}`,
          qty: r3(coef * vol),
          price,
          priceSource: gk ? 'harga Gudangku' : learned ? 'harga RAB lalu' : 'isi harga',
          material,
          used: ownNames.has(normalizeWorkName(name)) || ownNames.has(normalizeWorkName(l.name)),
        };
      });
    return {
      hist: hist ? { ...hist, lines: build(hist.lines, 'h') } : null,
      seed: seed ? { label: seed.label, lines: build(seed.lines, 's') } : null,
    };
  }, [item, own, rab, mats]);
}

export function SaranPanel({ item, breakdowns, readOnly, onUsed, onClose }: { item: RabWorkItem; breakdowns: RabRapBreakdown[]; readOnly: boolean; onUsed: () => void; onClose: () => void }) {
  const { activeUser } = useAppData();
  const { run } = useRabData();
  const { hist, seed } = useSaran(item, breakdowns);
  const [busy, setBusy] = useState(false);

  const pakai = async (lines: SaranLine[]) => {
    const todo = lines.filter((l) => !l.used && l.qty > 0);
    if (!todo.length || busy) return;
    setBusy(true);
    await run(async () => {
      if (item.rap_mode !== 'RINCI') await setRapMode(activeUser, item.id, 'RINCI');
      for (const l of todo) {
        const sisa = !!l.material && l.material.sisaProyekQty > 0;
        const input: BreakdownInput = {
          cost_category: l.cat,
          item_name: l.name,
          qty: l.qty,
          unit: l.unit,
          unit_price_rap: l.price,
          material_id: l.material?.material.material_id ?? null,
          is_sisa_proyek_or_owned: sisa,
          notes: `Saran: ${fmtQ(l.coef)} ${l.unit}/${item.unit} × ${fmtQ(Number(item.volume))}${sisa ? ` · sisa proyek ${l.material!.sisaProyekQty} ${l.unit}` : ''}`,
        };
        await addBreakdown(activeUser, item.id, input);
      }
    }, `${todo.length} saran masuk ke rincian modal.`);
    setBusy(false);
    onUsed();
  };

  const group = (title: React.ReactNode, lines: SaranLine[]) => {
    const open = lines.filter((l) => !l.used);
    const total = open.reduce((s, l) => s + l.qty * l.price, 0);
    return (
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-700">{title}</div>
          {!readOnly && open.length > 0 && (
            <button type="button" disabled={busy} className={`${btnGhostSm} border border-amber-300 bg-white`} onClick={() => void pakai(lines)}>
              <Plus /> Pakai semua ({open.length}) · {rp(total)}
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead className="text-slate-500">
              <tr className="border-b border-amber-200">
                <th className="px-1.5 py-1 text-left">Kategori</th>
                <th className="px-1.5 py-1 text-left">Item</th>
                <th className="px-1.5 py-1 text-right">Koef × Vol</th>
                <th className="px-1.5 py-1 text-right">Jumlah</th>
                <th className="px-1.5 py-1 text-right">Harga</th>
                <th className="px-1.5 py-1 text-right">Subtotal</th>
                <th className="w-20" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key} className={`border-b border-amber-100 ${l.used ? 'text-slate-400' : 'text-slate-800'}`}>
                  <td className="px-1.5 py-1">{COST_CATEGORY_LABEL[l.cat]}</td>
                  <td className="px-1.5 py-1">
                    {l.name}
                    {l.material?.sisaProyekQty ? <span className="ml-1 rounded-full bg-emerald-50 px-1.5 font-semibold text-emerald-700">sisa proyek</span> : null}
                  </td>
                  <td className="px-1.5 py-1 text-right tabular-nums">
                    {fmtQ(l.coef)} × {fmtQ(Number(item.volume))}
                  </td>
                  <td className="px-1.5 py-1 text-right font-semibold tabular-nums">
                    {fmtQ(l.qty)} {l.unit}
                  </td>
                  <td className="px-1.5 py-1 text-right tabular-nums" title={l.priceSource}>
                    {l.price ? rp(l.price) : <span className="text-amber-700">isi nanti</span>}
                  </td>
                  <td className="px-1.5 py-1 text-right tabular-nums">{rp(l.qty * l.price)}</td>
                  <td className="px-1.5 py-1 text-right">
                    {l.used ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <Check className="h-3.5 w-3.5" /> dipakai
                      </span>
                    ) : (
                      !readOnly && (
                        <button type="button" disabled={busy} className={`${btnGhostSm} border border-slate-200 bg-white`} onClick={() => void pakai([l])}>
                          Pakai
                        </button>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3 rounded-card border border-amber-200 bg-amber-50/60 p-3" data-testid="saran-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-bold text-amber-900">
          <Lightbulb className="h-4 w-4" /> Saran material, alat & upah
          <span className="font-normal text-amber-800">· untuk {fmtQ(Number(item.volume))} {item.unit}, masuk ke modal saja</span>
        </div>
        <button type="button" aria-label="Tutup saran" className="grid h-7 w-7 place-items-center rounded-control text-amber-800 hover:bg-amber-100" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {!hist && !seed && (
        <p className="text-xs text-amber-900">
          Belum ada saran untuk &quot;{item.work_name || 'baris ini'}&quot; ({item.unit}). Saran muncul dari RAB terkunci yang mirip, atau dari tabel standar untuk pekerjaan umum
          (bata, plester, acian, cat, keramik, plafon, beton, pembesian, bekisting, pondasi, galian, urugan, bouwplank).
        </p>
      )}
      {hist &&
        group(
          <span className="inline-flex items-center gap-1">
            <History className="h-3.5 w-3.5" /> Dari RAB {hist.rabCode} (terkunci): &quot;{hist.workName}&quot;
          </span>,
          hist.lines
        )}
      {seed && group(<>Standar AHSP (perkiraan): {seed.label}</>, seed.lines)}
    </div>
  );
}
