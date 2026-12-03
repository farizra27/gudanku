'use client';

import React, { useMemo, useState } from 'react';
import { ExternalLink, FileSpreadsheet, Globe, Link2, Loader2, Search, Sheet, Upload } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { formatRupiah, getTodayIsoDate, importPriceReferences, matchItemByName } from '@/lib/inventoryEngine';
import {
  detectColumns,
  parseCsv,
  parseDateCell,
  parseDiscountCell,
  parsePrice,
  parseSpreadsheetFile,
  type ColumnMap,
  type Row,
} from '@/lib/spreadsheetParser';
import type { PriceSourceCategory } from '@/types/database';
import type { PriceDraft } from '@/components/PriceReferenceModal';
import { SearchInput } from '@/components/ui/search-input';
import { ImportHistoryList } from '@/components/ImportBadge';
import { listImportBatches } from '@/lib/importInfo';

type Source = 'SHEET' | 'EXCEL' | 'INTERNET';

interface PreviewRow {
  include: boolean;
  rawName: string;
  itemKey: string; // "ASET:id" | "MATERIAL:id" | ''
  price: number;
  store: string;
  date: string;
  discount: ReturnType<typeof parseDiscountCell>;
  url: string | null;
}

/** Notulen 5 — Data Eksternal: impor harga dari Google Sheet, Excel/CSV, dan Internet (URL produk / cari harga pasar). */
export function ExternalPriceImport({
  kind,
  itemId,
  itemName,
  onSaveDraft,
}: {
  kind: 'ASET' | 'MATERIAL';
  itemId: string;
  itemName: string;
  onSaveDraft: (d: PriceDraft) => void;
}) {
  const { snapshot, reload, notify, activeUser } = useAppData();
  const [source, setSource] = useState<Source>('SHEET');
  const [sheetUrl, setSheetUrl] = useState('');
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [rowSource, setRowSource] = useState<PriceSourceCategory>('GOOGLE_SHEET');
  // Update 4 Des 2026: nama file / link Sheet untuk penanda Impor
  const [rowSourceLabel, setRowSourceLabel] = useState('');
  const [loading, setLoading] = useState(false);
  const [productUrl, setProductUrl] = useState('');
  const [query, setQuery] = useState('');
  const [searchRes, setSearchRes] = useState<{
    results: Array<{ title: string; url: string; store: string; snippet: string; prices: number[] }>;
    links: Array<{ label: string; url: string }>;
    error?: string;
  } | null>(null);

  const itemOptions = useMemo(() => {
    if (!snapshot) return [];
    return [
      ...snapshot.materials.filter((m) => !m.is_archived).map((m) => ({ key: `MATERIAL:${m.material_id}`, label: `Material · ${m.material_name} (${m.size})` })),
      ...snapshot.assets
        .filter((a) => !a.is_archived)
        .map((a) => ({ key: `ASET:${a.asset_id}`, label: `Aset · ${a.asset_name} (${a.size})` })),
    ];
  }, [snapshot]);

  if (!snapshot || !activeUser) return null;
  const canEdit = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);

  const buildPreview = (table: Row[], src: PriceSourceCategory, sourceUrl: string | null, label = '') => {
    if (table.length < 2) throw new Error('Data kosong. Baris pertama harus berisi judul kolom (Nama, Harga, Toko, Tanggal, Diskon).');
    const cols: ColumnMap = detectColumns(table[0]);
    const get = (r: Row, i: number) => (i >= 0 ? (r[i] || '').trim() : '');
    const preview = table.slice(1).map((r) => {
      const rawName = get(r, cols.name);
      const match = matchItemByName(snapshot, rawName);
      const price = parsePrice(get(r, cols.price));
      return {
        include: Boolean(match) && price > 0,
        rawName,
        itemKey: match ? `${match.item_type}:${match.item_id}` : '',
        price,
        store: get(r, cols.store),
        date: cols.date >= 0 ? parseDateCell(get(r, cols.date)) : getTodayIsoDate(),
        discount: parseDiscountCell(get(r, cols.discount)),
        url: get(r, cols.url) || sourceUrl,
      };
    });
    setRows(preview.filter((p) => p.rawName || p.price));
    setRowSource(src);
    setRowSourceLabel(label || sourceUrl || '');
  };

  const loadSheet = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/price-import/sheet?url=${encodeURIComponent(sheetUrl)}`);
      const data = (await res.json()) as { csv?: string; error?: string; source_url?: string };
      if (!res.ok || !data.csv) throw new Error(data.error || 'Gagal membaca Google Sheet.');
      buildPreview(parseCsv(data.csv), 'GOOGLE_SHEET', sheetUrl.trim());
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membaca Google Sheet.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadFile = async (file: File) => {
    setLoading(true);
    try {
      buildPreview(await parseSpreadsheetFile(file), 'EXCEL', null, file.name);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membaca file.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const saveRows = async () => {
    const chosen = rows.filter((r) => r.include && r.itemKey && r.price > 0);
    if (chosen.length === 0) {
      notify('Pilih minimal 1 baris yang cocok dengan barang.', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await importPriceReferences(
        snapshot,
        chosen.map((r) => {
          const [t, id] = r.itemKey.split(':');
          return {
            item_type: t as 'ASET' | 'MATERIAL',
            item_id: id,
            price: r.price,
            store_name: r.store || (rowSource === 'GOOGLE_SHEET' ? 'Google Sheet' : 'Excel'),
            price_date: r.date,
            source_category: rowSource,
            discount_status: r.discount.status,
            discount_percent: r.discount.percent,
            source_url: r.url,
          };
        }),
        { source: rowSource === 'GOOGLE_SHEET' ? 'GOOGLE_SHEET' : 'FILE', source_label: rowSourceLabel }
      );
      notify(
        `${res.saved} harga diimpor${res.errors.length ? `, ${res.errors.length} baris dilewati (${res.errors.slice(0, 2).join('; ')})` : ''}.`,
        res.errors.length ? 'info' : 'success'
      );
      setRows([]);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal impor harga.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchProductUrl = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/price-import/url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: productUrl }),
      });
      const data = (await res.json()) as { price?: number; store?: string; title?: string; url?: string; error?: string; candidates?: number[] };
      if (!res.ok) throw new Error(data.error || 'Gagal membuka URL.');
      if (data.error) notify(data.error, 'info');
      else notify(`Harga ditemukan: ${formatRupiah(data.price || 0)} (${data.store}).`, 'success');
      onSaveDraft({
        kind,
        itemId,
        price: data.price || data.candidates?.[0] || 0,
        store: data.store || '',
        url: data.url || productUrl,
        source: 'INTERNET',
        notes: data.title ? `Produk: ${data.title}` : '',
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuka URL.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const runSearch = async () => {
    const q = (query || itemName).trim();
    if (!q) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/price-import/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mencari harga.');
      setSearchRes(data);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mencari harga.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const tabBtn = (s: Source, label: string, Icon: typeof Sheet) => (
    <button
      type="button"
      onClick={() => setSource(s)}
      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-control border px-3 text-xs font-bold ${
        source === s ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
      }`}
    >
      <Icon className="h-3.5 w-3.5" /> {label}
    </button>
  );

  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Ambil Data Harga Eksternal</h2>
        <p className="text-[0.6875rem] text-slate-500">
          Kolom yang dikenali: Nama/Kode Barang, Harga, Toko, Tanggal, Diskon, URL. Baris dicocokkan otomatis ke aset/material.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {tabBtn('SHEET', 'Google Sheet', Sheet)}
        {tabBtn('EXCEL', 'Upload Excel', FileSpreadsheet)}
        {tabBtn('INTERNET', 'Internet', Globe)}
      </div>
      {source !== 'INTERNET' && <ImportHistoryList batches={listImportBatches(snapshot.price_references.map((r) => r.import_info))} />}

      {!canEdit && <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Hanya Admin / Owner / Staff Gudang yang bisa menambah data harga.</div>}

      {canEdit && source === 'SHEET' && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={sheetUrl}
            onChange={(e) => setSheetUrl(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/... (akses: siapa saja yang punya link)"
            className="min-h-[42px] flex-1 rounded-control border border-slate-300 px-3 text-xs"
          />
          <button
            type="button"
            disabled={loading || !sheetUrl.trim()}
            onClick={loadSheet}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-control bg-brand px-4 text-xs font-bold text-white disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Baca Sheet
          </button>
        </div>
      )}

      {canEdit && source === 'EXCEL' && (
        <label className="flex min-h-[64px] cursor-pointer items-center justify-center gap-2 rounded-control border-2 border-dashed border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 hover:border-primary">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Pilih file .xlsx / .csv
          <input
            type="file"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadFile(f);
              e.target.value = '';
            }}
          />
        </label>
      )}

      {canEdit && source === 'INTERNET' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[0.6875rem] font-bold text-slate-700">a. Ambil harga dari URL produk</span>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={productUrl}
                onChange={(e) => setProductUrl(e.target.value)}
                placeholder="https://www.tokopedia.com/... atau link toko online lain"
                className="min-h-[42px] flex-1 rounded-control border border-slate-300 px-3 text-xs"
              />
              <button
                type="button"
                disabled={loading || !productUrl.trim()}
                onClick={fetchProductUrl}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-control bg-brand px-4 text-xs font-bold text-white disabled:opacity-50"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Ambil Harga
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[0.6875rem] font-bold text-slate-700">b. Cari harga pasar berdasarkan nama barang</span>
            <div className="flex flex-col gap-2 sm:flex-row">
              <SearchInput
                wrapperClassName="flex-1"
                value={query}
                onValueChange={setQuery}
                placeholder={itemName || 'Nama barang'}
                className="min-h-[42px] flex-1 rounded-control border border-slate-300 px-3 text-xs"
              />
              <button
                type="button"
                disabled={loading}
                onClick={runSearch}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-control bg-brand px-4 text-xs font-bold text-white disabled:opacity-50"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Cari Harga
              </button>
            </div>
          </div>
          {searchRes && (
            <div className="flex flex-col gap-2">
              {searchRes.error && <div className="rounded-lg bg-amber-50 p-2 text-[0.6875rem] text-amber-900">{searchRes.error}</div>}
              {searchRes.results.length === 0 && !searchRes.error && (
                <div className="text-[0.6875rem] text-slate-500">Tidak ada hasil otomatis. Coba buka marketplace di bawah.</div>
              )}
              {searchRes.results.map((r) => (
                <div key={r.url} className="rounded-control border border-slate-200 bg-slate-50 p-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <a href={r.url} target="_blank" rel="noreferrer" className="font-bold text-slate-900 hover:underline">
                      {r.title}
                    </a>
                    <span className="shrink-0 text-[0.625rem] text-slate-500">{r.store}</span>
                  </div>
                  {r.snippet && <div className="mt-0.5 line-clamp-2 text-[0.6875rem] text-slate-500">{r.snippet}</div>}
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {r.prices.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => onSaveDraft({ kind, itemId, price: p, store: r.store, url: r.url, source: 'INTERNET', notes: r.title })}
                        className="rounded-full border border-amber-400 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-primary-soft"
                        title="Simpan harga ini"
                      >
                        {formatRupiah(p)} · Simpan
                      </button>
                    ))}
                    {r.prices.length === 0 && (
                      <button
                        type="button"
                        onClick={() => onSaveDraft({ kind, itemId, store: r.store, url: r.url, source: 'INTERNET', notes: r.title })}
                        className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[0.6875rem] font-bold text-slate-700"
                      >
                        Isi harga manual
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap gap-1.5">
                {searchRes.links.map((l) => (
                  <a
                    key={l.label}
                    href={l.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[0.6875rem] font-bold text-slate-700"
                  >
                    {l.label} <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
              </div>
              <p className="text-[0.625rem] text-slate-400">
                Harga internet bersifat referensi. Marketplace tertentu memblokir pembacaan otomatis, jadi cek ulang sebelum menyimpan.
              </p>
            </div>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900">
              Pratinjau: {rows.filter((r) => r.include).length} dari {rows.length} baris dipilih
            </span>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setRows([])} className="min-h-[34px] rounded-lg border px-3 text-[0.6875rem] font-bold">
                Batal
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={saveRows}
                className="min-h-[34px] rounded-lg bg-primary px-3 text-[0.6875rem] font-bold text-primary-fg disabled:opacity-50"
              >
                Simpan {rows.filter((r) => r.include && r.itemKey).length} Harga
              </button>
            </div>
          </div>
          <div className="max-h-80 overflow-auto rounded-control border">
            <table className="w-full min-w-[640px] text-left text-[0.6875rem]">
              <thead className="sticky top-0 bg-slate-50 text-[0.625rem] uppercase text-slate-500">
                <tr>
                  <th className="p-2"></th>
                  <th className="p-2">Nama di file</th>
                  <th className="p-2">Cocok ke barang</th>
                  <th className="p-2">Harga</th>
                  <th className="p-2">Toko</th>
                  <th className="p-2">Tanggal</th>
                  <th className="p-2">Diskon</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r, i) => (
                  <tr key={i} className={r.itemKey ? '' : 'bg-red-50/50'}>
                    <td className="p-2">
                      <input
                        type="checkbox"
                        aria-label={`Pilih baris ${i + 1}`}
                        checked={r.include}
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))}
                      />
                    </td>
                    <td className="p-2 font-semibold">{r.rawName || '-'}</td>
                    <td className="p-2">
                      <select
                        value={r.itemKey}
                        onChange={(e) =>
                          setRows(rows.map((x, j) => (j === i ? { ...x, itemKey: e.target.value, include: Boolean(e.target.value) && x.price > 0 } : x)))
                        }
                        className="max-w-[220px] rounded-lg border border-slate-300 bg-white px-1.5 py-1"
                      >
                        <option value="">— tidak cocok —</option>
                        {itemOptions.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2 font-bold">{formatRupiah(r.price)}</td>
                    <td className="p-2">{r.store || '-'}</td>
                    <td className="p-2">{r.date}</td>
                    <td className="p-2">
                      {r.discount.status === 'MEMBER_DISCOUNT'
                        ? `Member${r.discount.percent ? ` ${r.discount.percent}%` : ''}`
                        : r.discount.status === 'NO_DISCOUNT'
                        ? 'Tanpa'
                        : '?'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
