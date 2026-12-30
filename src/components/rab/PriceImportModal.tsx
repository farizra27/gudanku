'use client';

/** Masukkan daftar harga: file Excel/CSV/PDF atau tempelan WhatsApp. Kecocokan ditampilkan dulu; disimpan hanya setelah disetujui. */
import React, { useMemo, useRef, useState } from 'react';
import { FileDown, FileUp } from 'lucide-react';
import { unitText } from '@/lib/rab/rabBuyList';
import { matchPrices, readTable, readText, shopXlsx, type BuyMenu, type PriceLine, type PriceMatch } from '@/lib/rab/rabBuyMenu';
import { downloadBlob } from '@/lib/rab/xlsxWriter';
import { btnPrimary, btnSecondary, inputCls, RabModal, rp } from './RabUi';

type Kind = 'BAHAN' | 'KERJA';
interface Pick extends PriceMatch { id: number; on: boolean }
const LEVEL = { COCOK: ['Cocok', 'bg-emerald-50 text-emerald-800 border-emerald-200'], RAGU: ['Ragu', 'bg-amber-50 text-amber-900 border-amber-200'], TIDAK: ['Tidak ketemu', 'bg-slate-100 text-slate-600 border-slate-200'] } as const;

async function pdfLines(f: File): Promise<string> {
  const { openPdf } = await import('@/lib/rab/rabPdfRead');
  const doc = await openPdf(f);
  const out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    // Tulisan yang sebaris (tinggi sama) disatukan dari kiri ke kanan.
    const rows: { y: number; t: { x: number; s: string }[] }[] = [];
    for (const it of tc.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const [x, y] = [it.transform[4], it.transform[5]];
      let r = rows.find((q) => Math.abs(q.y - y) < 3);
      if (!r) rows.push((r = { y, t: [] }));
      r.t.push({ x, s: it.str.trim() });
    }
    out.push(...rows.sort((a, b) => b.y - a.y).map((r) => r.t.sort((a, b) => a.x - b.x).map((t) => t.s).join('\t')));
  }
  return out.join('\n');
}

export function PriceImportModal({ menu, projectName, onSave, onClose }: { menu: BuyMenu; projectName: string; onSave: (p: Record<string, { price: number; unit: string; src: string }>, n: number) => void; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>('BAHAN');
  const [text, setText] = useState('');
  const [from, setFrom] = useState('');
  const [rows, setRows] = useState<Pick[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = kind === 'BAHAN' ? menu.goods : menu.jobs;
  const byKey = useMemo(() => new Map(list.map((i) => [i.key, i])), [list]);

  const show = (lines: PriceLine[], src: string) => {
    if (!lines.length) { setRows(null); setErr('Tidak ada harga yang terbaca. Tulis satu barang per baris, misalnya: Semen Gresik 50 kg 62.000'); return; }
    const order = { RAGU: 0, COCOK: 1, TIDAK: 2 };
    setErr('');
    setFrom(src);
    setRows(matchPrices(lines, list).map((m, id) => ({ ...m, id, on: m.level === 'COCOK' })).sort((a, b) => order[a.level] - order[b.level]));
  };
  const read = async (f: File) => {
    setBusy(true);
    setErr('');
    try {
      if (/\.pdf$/i.test(f.name)) show(readText(await pdfLines(f)), f.name);
      else { const { parseSpreadsheetFile } = await import('@/lib/spreadsheetParser'); show(readTable(await parseSpreadsheetFile(f)), f.name); }
    } catch (e) {
      setRows(null);
      setErr(e instanceof Error ? e.message : 'File tidak bisa dibaca.');
    } finally {
      setBusy(false);
    }
  };
  const set = (id: number, p: Partial<Pick>) => setRows((l) => l && l.map((r) => (r.id === id ? { ...r, ...p } : p.on && r.on && r.key === (p.key ?? l.find((q) => q.id === id)?.key) ? { ...r, on: false } : r)));
  const chosen = (rows || []).filter((r) => r.on && r.key && byKey.has(r.key));
  const seg = (on: boolean) => `min-h-[44px] rounded-xl px-3 text-sm ${on ? 'bg-[#141414] font-semibold text-[#fff]' : 'text-slate-600 hover:bg-slate-50'}`;

  return (
    <RabModal
      title="Masukkan daftar harga"
      subtitle="Harga baru disimpan setelah Anda periksa. Yang ragu tidak dipilih otomatis."
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>Batal</button>
          <button type="button" className={btnPrimary} disabled={!chosen.length} data-testid="price-save" onClick={() => onSave(Object.fromEntries(chosen.map((r) => [r.key!, { price: r.price, unit: byKey.get(r.key!)!.unit, src: from }])), chosen.length)}>
            Simpan {chosen.length} harga
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1" role="tablist" aria-label="Jenis harga">
          {(['BAHAN', 'KERJA'] as Kind[]).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={seg(kind === k)} onClick={() => { setKind(k); setRows(null); setErr(''); }}>
              {k === 'BAHAN' ? 'Harga bahan' : 'Harga pekerjaan'}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
          Tempel dari WhatsApp atau Excel
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={'Semen Gresik 50 kg 62.000\nBesi 10 full 78rb/btg\nPasir beton 310.000/m3'} className={`${inputCls} h-auto py-2 font-normal`} data-testid="price-text" />
        </label>
        <div className="grid gap-2 sm:grid-cols-3">
          <button type="button" className={btnPrimary} disabled={!text.trim() || busy} onClick={() => show(text.includes('\t') ? readTable(text.split(/\r?\n/).map((l) => l.split('\t'))) : readText(text), 'Tempelan harga toko')} data-testid="price-read">Baca tempelan</button>
          <button type="button" className={btnSecondary} disabled={busy} onClick={() => input.current?.click()}>
            <FileUp /> {busy ? 'Membaca…' : 'Excel, CSV, atau PDF'}
          </button>
          <button type="button" className={btnSecondary} onClick={() => downloadBlob(shopXlsx(list, projectName), `Permintaan Harga ${projectName}.xlsx`.replace(/[\\/:*?"<>|]/g, '-'))}>
            <FileDown /> Excel untuk diisi
          </button>
          <input ref={input} type="file" accept=".xlsx,.csv,.pdf" className="hidden" data-testid="price-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
        </div>
        {err && <p role="alert" className="rounded-control border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
        {rows && (
          <ul className="divide-y divide-slate-100 rounded-card border border-slate-200" data-testid="price-rows">
            {rows.map((r) => {
              const it = r.key ? byKey.get(r.key) : undefined;
              return (
                <li key={r.id} className="grid gap-2 px-3 py-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-4" data-testid="price-row" data-level={r.level}>
                  <label className="flex min-w-0 items-start gap-2.5">
                    <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600" checked={r.on} disabled={!r.key} onChange={(e) => set(r.id, { on: e.target.checked })} aria-label={`Pakai harga ${r.name}`} />
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-medium text-slate-900">{r.name}</span>
                      <span className="text-sm font-bold tabular-nums text-slate-900">{rp(r.price)}{r.unit && <span className="font-normal text-slate-500"> / {unitText(r.unit)}</span>}</span>
                    </span>
                  </label>
                  <div className="min-w-0">
                    <select className={`${inputCls} !px-2`} value={r.key ?? ''} aria-label={`Barang untuk ${r.name}`} onChange={(e) => set(r.id, { key: e.target.value || null, on: !!e.target.value })}>
                      <option value="">Tidak dipakai</option>
                      {list.map((i) => <option key={i.key} value={i.key}>{i.no}. {i.name}</option>)}
                    </select>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className={`rounded-full border px-2 py-0.5 font-semibold ${LEVEL[r.level][1]}`}>{LEVEL[r.level][0]}</span>
                      {r.why && <span>{r.why}</span>}
                      {it && <span>Per {it.pack?.note ?? unitText(it.unit)}{it.price > 0 && `, sekarang ${rp(it.price)}`}</span>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </RabModal>
  );
}
