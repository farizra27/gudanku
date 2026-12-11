'use client';

/**
 * RaB.Ku Tahap 4: halaman "Daftar Belanja".
 * Kebutuhan material dari rincian modal (RAP) dikurangi stok gudang, dibulatkan ke kemasan,
 * dikelompokkan per fase Gudangku, dengan saran "beli duluan" dari tanggal fase − lama pesan.
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, ClipboardCopy, ShoppingCart } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { setShoppingChecked } from '@/lib/rab/rabStore';
import { BUY_AHEAD_DAYS, buildShoppingList, URGENCY_LABEL, type PhaseWindow, type ShoppingLine, type Urgency } from '@/lib/rab/shoppingList';
import { isItemRow } from '@/lib/rab/rabSheet';
import type { RabHeader, RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { Toggle, btnSecondary, rp } from './RabUi';

const fmtQ = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
const fmtD = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

const URGENCY_CLS: Record<Urgency, string> = {
  TERLAMBAT: 'bg-red-50 text-red-700 border-red-200',
  BELI_DULUAN: 'bg-amber-50 text-amber-800 border-amber-200',
  NANTI: 'bg-slate-50 text-slate-600 border-slate-200',
  FASE_SELESAI: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

function qtyText(l: ShoppingLine) {
  if (l.buyQty <= 0) return 'cukup dari stok';
  if (!l.pack) return `${fmtQ(l.buyQty)} ${l.unit}`;
  return l.pack.perPack > 1 ? `${l.pack.qty} ${l.pack.unit} (${fmtQ(l.pack.qty * l.pack.perPack)} ${l.unit})` : `${l.pack.qty} ${l.pack.unit}`;
}

export function ShoppingPanel({ header, items, breakdowns }: { header: RabHeader; items: RabWorkItem[]; breakdowns: RabRapBreakdown[] }) {
  const { snapshot, activeUser, notify } = useAppData();
  const { run } = useRabData();
  const [hideBought, setHideBought] = useState(false);
  const checked = header.shopping_checked || {};
  const readOnly = false; // QA 11 Des 2026: semua versi bisa diedit

  const { lines } = useMemo(
    () => (snapshot ? buildShoppingList(snapshot, header, items, breakdowns) : { lines: [] as ShoppingLine[] }),
    [snapshot, header, items, breakdowns]
  );
  const itemRows = items.filter(isItemRow);
  const cepat = itemRows.filter((i) => i.rap_mode !== 'RINCI').length;

  const toBuy = lines.filter((l) => l.buyQty > 0);
  const open = toBuy.filter((l) => !checked[l.key]);
  const urgent = open.filter((l) => l.urgency === 'TERLAMBAT' || l.urgency === 'BELI_DULUAN').sort((a, b) => a.buyBy.localeCompare(b.buyBy));
  const totalCost = toBuy.reduce((s, l) => s + l.cost, 0);
  const boughtCost = toBuy.filter((l) => checked[l.key]).reduce((s, l) => s + (checked[l.key]?.cost ?? l.cost), 0);

  const byPhase = useMemo(() => {
    const m = new Map<string, { w: PhaseWindow; lines: ShoppingLine[] }>();
    lines.forEach((l) => {
      const k = l.phase.phaseId || '-';
      const g = m.get(k) || { w: l.phase, lines: [] };
      g.lines.push(l);
      m.set(k, g);
    });
    return [...m.values()].sort((a, b) => a.w.order - b.w.order);
  }, [lines]);

  const toggle = (l: ShoppingLine, v: boolean) =>
    void run(() =>
      setShoppingChecked(
        activeUser,
        header.id,
        l.key,
        v ? { qty: l.pack ? l.pack.qty : l.buyQty, unit: l.pack ? l.pack.unit : l.unit, cost: l.cost } : null
      )
    );

  const copy = async () => {
    const txt = [
      `Daftar belanja ${header.rab_code}`,
      ...byPhase.flatMap((g) => {
        const ls = g.lines.filter((l) => l.buyQty > 0 && !checked[l.key]);
        return ls.length ? [``, `${g.w.name} (mulai ${fmtD(g.w.start)})`, ...ls.map((l) => `- ${l.name}: ${qtyText(l)} · beli sebelum ${fmtD(l.buyBy)}`)] : [];
      }),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(txt);
      notify('Daftar belanja disalin. Tempel di WhatsApp / catatan.', 'success');
    } catch {
      notify('Gagal menyalin ke clipboard.', 'error');
    }
  };

  const Row = ({ l, showPhase }: { l: ShoppingLine; showPhase?: boolean }) => {
    const done = !!checked[l.key];
    if (hideBought && done) return null;
    return (
      <tr className={`border-b border-slate-100 align-top ${done ? 'text-slate-400' : 'text-slate-800'}`}>
        <td className="px-2 py-2">
          <input
            type="checkbox"
            className="h-5 w-5 accent-emerald-600"
            aria-label={`Sudah dibeli: ${l.name}`}
            disabled={readOnly || l.buyQty <= 0}
            checked={done}
            onChange={(e) => toggle(l, e.target.checked)}
          />
        </td>
        <td className="px-2 py-2">
          <div className={`font-medium ${done ? 'line-through' : ''}`}>{l.name}</div>
          <div className="text-xs text-slate-500">
            {showPhase ? `${l.phase.name} · ` : ''}untuk {l.sources.slice(0, 2).join(', ')}
            {l.sources.length > 2 ? ` +${l.sources.length - 2}` : ''}
            {!l.materialId && <span className="ml-1 text-amber-700">· belum terhubung master Gudangku</span>}
          </div>
        </td>
        <td className="px-2 py-2 text-right tabular-nums">
          {fmtQ(l.needQty)} {l.unit}
        </td>
        <td className="px-2 py-2 text-right tabular-nums">{l.stockUsed > 0 ? `${fmtQ(l.stockUsed)} ${l.unit}` : '–'}</td>
        <td className="px-2 py-2 text-right font-semibold tabular-nums">{qtyText(l)}</td>
        <td className="px-2 py-2 text-right tabular-nums">{l.buyQty > 0 ? rp(l.cost) : '–'}</td>
        <td className="px-2 py-2">
          {l.buyQty > 0 && (
            <div className="flex flex-col items-start gap-0.5">
              <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${URGENCY_CLS[done ? 'FASE_SELESAI' : l.urgency]}`}>
                {done ? 'Sudah dibeli' : URGENCY_LABEL[l.urgency]}
              </span>
              <span className="text-xs text-slate-500">
                sebelum {fmtD(l.buyBy)} · pesan {l.leadDays} hr
              </span>
            </div>
          )}
        </td>
      </tr>
    );
  };

  const table = (ls: ShoppingLine[], showPhase?: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] text-sm">
        <thead className="text-xs font-semibold text-slate-500">
          <tr className="border-b border-slate-200">
            <th className="w-10 px-2 py-1.5" aria-label="Sudah dibeli" />
            <th className="px-2 py-1.5 text-left">Material</th>
            <th className="w-28 px-2 py-1.5 text-right">Butuh</th>
            <th className="w-28 px-2 py-1.5 text-right">Pakai stok</th>
            <th className="w-44 px-2 py-1.5 text-right">Beli</th>
            <th className="w-32 px-2 py-1.5 text-right">Perkiraan</th>
            <th className="w-44 px-2 py-1.5 text-left">Kapan</th>
          </tr>
        </thead>
        <tbody>
          {ls.map((l) => (
            <Row key={l.key} l={l} showPhase={showPhase} />
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <ShoppingCart className="h-4 w-4" /> Daftar Belanja
          <span className="text-sm font-normal text-slate-500">· {toBuy.length} material</span>
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <Toggle checked={hideBought} onChange={setHideBought} label="Sembunyikan yang sudah dibeli" />
            Sembunyikan yang sudah dibeli
          </label>
          <button type="button" className={btnSecondary} onClick={() => void copy()} disabled={!open.length}>
            <ClipboardCopy /> Salin daftar
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <div className="rounded-card border border-slate-200 bg-white p-3 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Perkiraan belanja</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-slate-900">{rp(totalCost)}</div>
        </div>
        <div className="rounded-card border border-emerald-200 bg-emerald-50 p-3 shadow-sm">
          <div className="text-xs font-semibold text-emerald-800">Sudah dibeli</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-emerald-900">{rp(boughtCost)}</div>
        </div>
        <div className="rounded-card border border-amber-200 bg-amber-50 p-3 shadow-sm">
          <div className="text-xs font-semibold text-amber-800">Beli duluan ({BUY_AHEAD_DAYS} hari)</div>
          <div className="mt-1 text-lg font-bold text-amber-900">{urgent.filter((l) => l.urgency === 'BELI_DULUAN').length} material</div>
        </div>
        <div className="rounded-card border border-red-200 bg-red-50 p-3 shadow-sm">
          <div className="text-xs font-semibold text-red-700">Terlambat pesan</div>
          <div className="mt-1 text-lg font-bold text-red-800">{urgent.filter((l) => l.urgency === 'TERLAMBAT').length} material</div>
        </div>
      </div>

      {cepat > 0 && (
        <p className="flex items-start gap-2 rounded-card border border-slate-200 bg-white p-3 text-sm text-slate-600">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          {cepat} dari {itemRows.length} baris masih Mode Cepat (tanpa rincian material), jadi belum masuk daftar ini. Buka Modal Internal (RAP) lalu pakai 💡 Lihat Saran untuk
          mengisi rinciannya.
        </p>
      )}

      {lines.length === 0 ? (
        <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
          Belum ada material di rincian modal. Daftar belanja dihitung dari rincian Material tiap baris (Mode Rinci).
        </p>
      ) : (
        <>
          {urgent.length > 0 && (
            <section className="flex flex-col gap-2 rounded-card border border-amber-300 bg-amber-50/60 p-4 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-bold text-amber-900">
                <CalendarClock className="h-4 w-4" /> Beli duluan
                <span className="font-normal text-amber-800">· batas beli (mulai fase − lama pesan) sudah lewat atau dalam {BUY_AHEAD_DAYS} hari</span>
              </h3>
              {table(urgent, true)}
            </section>
          )}

          {byPhase.map((g) => (
            <section key={g.w.phaseId || '-'} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{g.w.name}</h3>
                <div className="text-xs text-slate-500">
                  {g.w.phaseId ? (
                    <>
                      {fmtD(g.w.start)} – {fmtD(g.w.end)}
                      {g.w.estimated ? ' (perkiraan dari durasi master)' : ''} ·{' '}
                      {g.w.status === 'SELESAI' ? 'selesai' : g.w.status === 'BERJALAN' ? `berjalan${g.w.progressPct != null ? ` ${g.w.progressPct}%` : ''}` : 'belum mulai'}
                    </>
                  ) : (
                    'baris tanpa fase Gudangku, dianggap dibutuhkan sejak awal proyek'
                  )}
                </div>
              </div>
              {table(g.lines)}
            </section>
          ))}
        </>
      )}
      <p className="text-xs text-slate-500">
        Stok gudang dipakai dulu untuk fase paling awal. Jumlah beli dibulatkan ke satuan beli di master material. Lama pesan diatur di Master Material Gudangku (kosong = 1
        hari). Centang &quot;sudah dibeli&quot; tersimpan di RAB ini dan tetap bisa diisi setelah RAB dikunci.
      </p>
    </div>
  );
}
