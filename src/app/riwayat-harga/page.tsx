'use client';

import { PriceChangeHistory } from '@/components/UnitPriceTools';
import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, LineChart, TrendingDown, TrendingUp, Minus, Wallet, ArrowDownToLine, Plus, Trash2, ExternalLink, Search } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import {
  canViewPrices,
  deletePriceReference,
  formatDiscountBadge,
  formatRupiah,
  formatShortDate,
  getPriceHistory,
  getPriceReferences,
  PRICE_SOURCE_LABEL,
  type PricePoint,
} from '@/lib/inventoryEngine';
import { PriceReferenceModal, type PriceDraft } from '@/components/PriceReferenceModal';
import { ExternalPriceImport } from '@/components/ExternalPriceImport';
import { ImportBadge } from '@/components/ImportBadge';
import type { PriceReference } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';
import { SearchInput } from '@/components/ui/search-input';

/** Update 5 Des 2026: pilihan barang Riwayat Harga (Aset & Material sekaligus). */
type PriceOption = { kind: Kind; id: string; name: string; label: string; unit: string; hay: string; n: number };

function PriceItemSearch({
  options,
  selected,
  onPick,
}: {
  options: PriceOption[];
  selected?: PriceOption;
  onPick: (o: PriceOption) => void;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = (terms.length ? options.filter((o) => terms.every((t) => o.hay.includes(t))) : [...options].sort((a, b) => b.n - a.n)).slice(0, 40);
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 z-[1] h-4 w-4 -translate-y-1/2 text-slate-400" />
        <SearchInput
          aria-label="Cari barang"
          value={q}
          onValueChange={(v) => {
            setQ(v);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          placeholder="Cari semua barang (Aset & Material)..."
          className="h-11 min-h-[44px] w-full rounded-control border border-slate-300 bg-white pl-9 pr-3 text-sm"
        />
        {open && (
          <ul
            role="listbox"
            className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-control border border-slate-200 bg-white py-1 shadow-lg"
          >
            {results.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">Barang tidak ditemukan.</li>}
            {results.map((o) => (
              <li key={`${o.kind}-${o.id}`}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected?.id === o.id && selected?.kind === o.kind}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onPick(o);
                    setQ('');
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-2 border-0 bg-transparent px-3 py-2 text-left text-xs shadow-none hover:bg-slate-50"
                >
                  <KindTag kind={o.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-slate-900">{o.label}</span>
                    <span className="block truncate text-[0.6875rem] text-slate-500">
                      {o.id} · {o.n === 0 ? 'belum ada data harga' : `${o.n} data harga`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selected && (
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <KindTag kind={selected.kind} />
          <span className="min-w-0 flex-1 break-words">
            <span className="font-semibold text-slate-900">{selected.label}</span> · {selected.id} ·{' '}
            {selected.n === 0 ? 'belum ada data harga' : `${selected.n} data harga`}
          </span>
        </div>
      )}
    </div>
  );
}

function KindTag({ kind }: { kind: Kind }) {
  return (
    <span
      className={`shrink-0 rounded px-1.5 py-0.5 text-[0.625rem] font-semibold ${
        kind === 'ASET' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'
      }`}
    >
      {kind === 'ASET' ? 'Aset' : 'Material'}
    </span>
  );
}

/** Titik harga + info referensi (Notulen 5: badge diskon & sumber data). */
type Point = PricePoint & { ref?: PriceReference };

function refToPoint(r: PriceReference): Point {
  return {
    id: r.ref_id,
    date: r.price_date.slice(0, 10),
    ts: r.created_at,
    price: Number(r.price),
    supplier: r.store_name,
    qty: 1,
    qtyLabel: PRICE_SOURCE_LABEL[r.source_category],
    ref: r,
  };
}

function DiscountBadge({ r }: { r: PriceReference }) {
  const tone =
    r.discount_status === 'MEMBER_DISCOUNT'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : r.discount_status === 'NO_DISCOUNT'
      ? 'bg-slate-50 text-slate-600 border-slate-200'
      : 'bg-amber-50 text-amber-800 border-amber-200';
  return <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.625rem] font-semibold ${tone}`}>{formatDiscountBadge(r)}</span>;
}

/** Update 16 Des 2026: kunci toko — nama beda huruf besar/spasi dianggap satu toko. */
function storeKey(name: string) {
  return (name || '').trim().replace(/\s+/g, ' ').toLowerCase() || '-';
}

interface StoreSummary {
  key: string;
  name: string;
  last: Point;
  prev: Point | null;
  lowest: number;
  avg: number;
  count: number;
}

/** Nama tampilan toko: ejaan paling sering; seri → yang memakai huruf besar lebih banyak. */
function pickStoreName(ps: Point[]) {
  const freq = new Map<string, number>();
  for (const p of ps) {
    const n = (p.supplier || '').trim().replace(/\s+/g, ' ');
    if (n) freq.set(n, (freq.get(n) || 0) + 1);
  }
  const upper = (t: string) => (t.match(/[A-Z]/g) || []).length;
  let best = '';
  for (const [n, c] of freq) {
    const bc = freq.get(best) || 0;
    if (!best || c > bc || (c === bc && upper(n) > upper(best))) best = n;
  }
  return best || '-';
}

/** Ringkasan harga per toko (points sudah urut tanggal naik). */
function summarizeStores(points: Point[]): StoreSummary[] {
  const map = new Map<string, Point[]>();
  for (const p of points) {
    const k = storeKey(p.supplier);
    const arr = map.get(k);
    if (arr) arr.push(p);
    else map.set(k, [p]);
  }
  return Array.from(map.entries()).map(([key, ps]) => {
    const last = ps[ps.length - 1];
    const q = ps.reduce((s, p) => s + Math.max(p.qty, 0), 0);
    const avg = q > 0 ? ps.reduce((s, p) => s + p.price * Math.max(p.qty, 0), 0) / q : ps.reduce((s, p) => s + p.price, 0) / ps.length;
    return {
      key,
      name: pickStoreName(ps),
      last,
      prev: ps.length > 1 ? ps[ps.length - 2] : null,
      lowest: Math.min(...ps.map((p) => p.price)),
      avg,
      count: ps.length,
    };
  });
}

type Kind = 'ASET' | 'MATERIAL';
type Granularity = 'HARIAN' | 'BULANAN' | 'TAHUNAN';

interface Bucket {
  key: string;
  label: string;
  price: number; // rata-rata tertimbang qty dalam periode
  qty: number;
  suppliers: string[];
  firstDate: string;
  lastDate: string;
  count: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function bucketize(points: PricePoint[], g: Granularity): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const p of points) {
    const key = g === 'HARIAN' ? p.date : g === 'BULANAN' ? p.date.slice(0, 7) : p.date.slice(0, 4);
    const label =
      g === 'HARIAN'
        ? formatShortDate(p.date)
        : g === 'BULANAN'
        ? `${MONTHS[Number(key.slice(5, 7)) - 1] || key.slice(5, 7)} ${key.slice(0, 4)}`
        : key;
    const w = Math.max(p.qty, 0.0001);
    const b = map.get(key);
    if (!b) {
      map.set(key, {
        key,
        label,
        price: p.price,
        qty: w,
        suppliers: [p.supplier],
        firstDate: p.date,
        lastDate: p.date,
        count: 1,
      });
    } else {
      b.price = (b.price * b.qty + p.price * w) / (b.qty + w);
      b.qty += w;
      if (!b.suppliers.includes(p.supplier)) b.suppliers.push(p.supplier);
      if (p.date < b.firstDate) b.firstDate = p.date;
      if (p.date > b.lastDate) b.lastDate = p.date;
      b.count += 1;
    }
  }
  return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
}

function niceStep(range: number) {
  const raw = range / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

function shortRupiah(v: number) {
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1).replace('.0', '')} M`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace('.0', '')} jt`;
  if (v >= 1_000) return `${Math.round(v / 1_000)} rb`;
  return String(Math.round(v));
}

/** Grafik garis harga (SVG murni, tanpa dependensi baru) dengan crosshair + tooltip. */
function PriceChart({ buckets, average }: { buckets: Bucket[]; average: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 260;
  const pad = { l: 56, r: 16, t: 16, b: 34 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;

  const prices = buckets.map((b) => b.price);
  const minP = Math.min(...prices, average);
  const maxP = Math.max(...prices, average);
  const spread = maxP - minP || maxP * 0.2 || 1000;
  const step = niceStep(spread * 1.2);
  const yMin = Math.max(0, Math.floor((minP - spread * 0.1) / step) * step);
  const yMax = Math.ceil((maxP + spread * 0.1) / step) * step || step;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 0.5; v += step) ticks.push(v);

  const x = (i: number) => pad.l + (buckets.length === 1 ? iw / 2 : (i / (buckets.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - ((v - yMin) / (yMax - yMin || 1)) * ih;
  const path = buckets.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(b.price).toFixed(1)}`).join(' ');
  const labelEvery = Math.max(1, Math.ceil(buckets.length / 6));
  const hb = hover !== null ? buckets[hover] : null;

  const pickIndex = (clientX: number, rect: DOMRect) => {
    const px = ((clientX - rect.left) / rect.width) * W;
    if (buckets.length === 1) return 0;
    const i = Math.round(((px - pad.l) / iw) * (buckets.length - 1));
    return Math.min(buckets.length - 1, Math.max(0, i));
  };

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-none select-none"
        role="img"
        aria-label="Grafik riwayat harga beli"
        onMouseMove={(e) => setHover(pickIndex(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onMouseLeave={() => setHover(null)}
        onTouchStart={(e) => setHover(pickIndex(e.touches[0].clientX, e.currentTarget.getBoundingClientRect()))}
        onTouchMove={(e) => setHover(pickIndex(e.touches[0].clientX, e.currentTarget.getBoundingClientRect()))}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#64748b">
              {shortRupiah(t)}
            </text>
          </g>
        ))}
        {/* Garis rata-rata */}
        <line x1={pad.l} x2={W - pad.r} y1={y(average)} y2={y(average)} stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="5 4" />
        <text x={W - pad.r} y={y(average) - 6} textAnchor="end" fontSize={11} fill="#475569" fontWeight={700}>
          Rata-rata
        </text>
        {buckets.map((b, i) =>
          i % labelEvery === 0 || i === buckets.length - 1 ? (
            <text key={b.key} x={x(i)} y={H - 10} textAnchor="middle" fontSize={11} fill="#64748b">
              {b.label}
            </text>
          ) : null
        )}
        {hb && hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="#cbd5e1" strokeWidth={1} />
        )}
        <path d={path} fill="none" stroke="#d97706" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {buckets.map((b, i) => (
          <circle
            key={b.key}
            cx={x(i)}
            cy={y(b.price)}
            r={hover === i ? 6 : 4}
            fill="#d97706"
            stroke="#ffffff"
            strokeWidth={2}
          />
        ))}
      </svg>
      {hb && hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-52 rounded-control border border-slate-200 bg-white p-2.5 text-[0.6875rem] shadow-lg"
          style={{
            left: `${Math.min(Math.max((x(hover) / W) * 100, 2), 98)}%`,
            transform: x(hover) > W * 0.6 ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)',
          }}
        >
          <div className="font-bold text-slate-500">
            {hb.firstDate === hb.lastDate
              ? formatShortDate(hb.firstDate)
              : `${formatShortDate(hb.firstDate)} – ${formatShortDate(hb.lastDate)}`}
          </div>
          <div className="mt-0.5 text-sm font-bold text-slate-900">{formatRupiah(Math.round(hb.price))}</div>
          {hb.count > 1 && <div className="text-slate-500">Rata-rata dari {hb.count} pembelian</div>}
          <div className="mt-1 text-slate-700">
            Sumber: <strong>{hb.suppliers.join(', ')}</strong>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RiwayatHargaPage() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [view, setView] = useState<'MANUAL' | 'EXTERNAL'>('MANUAL');
  const [draft, setDraft] = useState<PriceDraft | null>(null);
  const [kind, setKind] = useState<Kind>('MATERIAL');
  const [itemId, setItemId] = useState('');
  const [gran, setGran] = useState<Granularity>('HARIAN');
  const [estQty, setEstQty] = useState(10);
  const [showTable, setShowTable] = useState(false);
  const [store, setStore] = useState(''); // '' = Semua toko
  const [showAllStores, setShowAllStores] = useState(false);

  // Update 3 Des 2026: dibuka dari Detail Unit Material (?kind=MATERIAL&id=...) → langsung filter barang itu
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const k = sp.get('kind');
      const id = sp.get('id');
      if (k === 'ASET' || k === 'MATERIAL') setKind(k);
      if (id) setItemId(id);
    } catch {
      /* abaikan */
    }
  }, []);

  // Update 5 Des 2026: satu daftar Aset + Material untuk Search Bar (ganti dropdown per jenis)
  const allOptions = useMemo(() => {
    if (!snapshot) return [] as PriceOption[];
    const assets: PriceOption[] = snapshot.assets
      .filter((a) => !a.is_archived)
      .map((a) => ({
        kind: 'ASET' as const,
        id: a.asset_id,
        name: a.asset_name,
        label: `${a.asset_name} (${a.size})`,
        unit: 'Unit',
        hay: `${a.asset_name} ${a.size} ${a.asset_id}`.toLowerCase(),
        n: getPriceHistory(snapshot, 'ASET', a.asset_id).length + getPriceReferences(snapshot, 'ASET', a.asset_id).length,
      }));
    const mats: PriceOption[] = snapshot.materials
      .map((m) => ({
        kind: 'MATERIAL' as const,
        id: m.material_id,
        name: m.material_name,
        label: `${m.material_name} (${m.size})`,
        unit: m.purchase_unit,
        hay: `${m.material_name} ${m.size} ${m.material_id} ${m.factory_code || ''}`.toLowerCase(),
        n: getPriceHistory(snapshot, 'MATERIAL', m.material_id).length + getPriceReferences(snapshot, 'MATERIAL', m.material_id).length,
      }));
    return [...mats, ...assets].sort((a, b) => a.label.localeCompare(b.label));
  }, [snapshot]);
  const options = useMemo(() => allOptions.filter((o) => o.kind === kind), [allOptions, kind]);

  const selectedId = itemId && options.some((o) => o.id === itemId) ? itemId : options.find((o) => o.n > 0)?.id || options[0]?.id || '';
  const selected = options.find((o) => o.id === selectedId);
  const allPoints = useMemo<Point[]>(() => {
    if (!snapshot || !selectedId) return [];
    if (view === 'EXTERNAL') return getPriceReferences(snapshot, kind, selectedId, 'EXTERNAL').map(refToPoint);
    // Transaksi & Manual: nota pembelian + harga yang diinput manual
    return [...getPriceHistory(snapshot, kind, selectedId), ...getPriceReferences(snapshot, kind, selectedId, 'MANUAL').map(refToPoint)].sort(
      (a, b) => a.date.localeCompare(b.date) || a.ts.localeCompare(b.ts)
    );
  }, [snapshot, kind, selectedId, view]);
  const stores = useMemo(() => summarizeStores(allPoints), [allPoints]);
  // Filter toko otomatis kembali ke "Semua" bila toko tidak ada di barang/sumber yang dipilih
  const activeStore = store && stores.some((s) => s.key === store) ? store : '';
  const points = useMemo(
    () => (activeStore ? allPoints.filter((p) => storeKey(p.supplier) === activeStore) : allPoints),
    [allPoints, activeStore]
  );
  const buckets = useMemo(() => bucketize(points, gran), [points, gran]);

  if (!snapshot || !activeUser) return null;
  // Notulen 6: akun ADMIN_GUDANG tanpa izin lihat & input harga tidak bisa membuka Riwayat Harga
  if (!canViewPrices(snapshot)) {
    return (
      <div className="rounded-card border border-slate-200 bg-white p-6 text-center text-sm text-slate-600 shadow-sm">
        <div className="text-base font-bold text-slate-900">Riwayat Harga disembunyikan</div>
        Akun Anda tidak diberi izin Lihat & Input Harga oleh OWNER.
      </div>
    );
  }
  const canEdit = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);

  const unit = selected?.unit || 'Unit';
  const totalQty = points.reduce((s, p) => s + Math.max(p.qty, 0), 0);
  const avg =
    points.length === 0
      ? 0
      : totalQty > 0
      ? points.reduce((s, p) => s + p.price * Math.max(p.qty, 0), 0) / totalQty
      : points.reduce((s, p) => s + p.price, 0) / points.length;
  const lowest = points.length ? points.reduce((m, p) => (p.price < m.price ? p : m), points[0]) : null;
  const last = points[points.length - 1] || null;
  // Update 16 Des 2026: badge +/-% dibanding pembelian sebelumnya di TOKO YANG SAMA
  const prev = last ? stores.find((s) => s.key === storeKey(last.supplier))?.prev || null : null;
  const lastByStore = [...stores].sort((a, b) => a.last.price - b.last.price || a.name.localeCompare(b.name));
  const cheapestLast = lastByStore.length ? lastByStore[0].last.price : 0;
  const shownStores = showAllStores ? lastByStore : lastByStore.slice(0, 5);
  const changePct = last && prev && prev.price > 0 ? ((last.price - prev.price) / prev.price) * 100 : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900 sm:text-2xl">
            <LineChart className="h-6 w-6 text-primary-ink" /> Riwayat Harga
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Pantau harga beli per {kind === 'ASET' ? 'unit aset' : 'satuan beli material'} dari nota supplier, input manual, dan
            data eksternal.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setDraft({ kind, itemId: selectedId })}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover md:w-auto"
          >
            <Plus className="h-4 w-4" /> Tambah Harga
          </button>
        )}
      </div>

      {/* Selector */}
      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3 shadow-sm">
        <PriceItemSearch
          options={allOptions}
          selected={selected}
          onPick={(o) => {
            setKind(o.kind);
            setItemId(o.id);
          }}
        />
      </div>

      {/* Toggle sumber data */}
      <div className="inline-flex w-fit rounded-control border border-slate-300 bg-white p-1">
        {(
          [
            ['MANUAL', 'Transaksi & Manual'],
            ['EXTERNAL', 'Data Eksternal'],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`min-h-[36px] rounded-lg px-4 text-xs font-bold ${view === v ? 'bg-brand text-white' : 'text-slate-700'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'EXTERNAL' && (
        <ExternalPriceImport kind={kind} itemId={selectedId} itemName={selected?.name || ''} onSaveDraft={setDraft} />
      )}

      {points.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          {view === 'MANUAL'
            ? 'Belum ada riwayat harga untuk barang ini. Data muncul dari Tambah Aset/Material, nota Masuk Suplier, atau tombol Tambah Harga.'
            : 'Belum ada data harga eksternal untuk barang ini. Impor dari Google Sheet, Excel, atau Internet di atas.'}
        </div>
      ) : (
        <>
          {/* Update 16 Des 2026: filter per toko */}
          {stores.length > 1 && (
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {[{ key: '', name: 'Semua toko', count: allPoints.length }, ...[...stores].sort((a, b) => a.name.localeCompare(b.name))].map((s) => (
                <button
                  key={s.key || 'ALL'}
                  type="button"
                  onClick={() => setStore(s.key)}
                  className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-full border px-3 text-[0.6875rem] font-bold ${
                    activeStore === s.key ? 'border-amber-600 bg-amber-50 text-amber-900' : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {s.name} <span className="font-medium text-slate-400">({s.count})</span>
                </button>
              ))}
            </div>
          )}
          {/* 3 Stat cards — Notulen 5: Harga Terakhir di urutan pertama */}
          {/* Notulen 7 (HP): Card 1 penuh 1 baris di atas, Card 2 | Card 3 berdampingan di bawah */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="col-span-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:col-span-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                <LineChart className="h-4 w-4 text-primary-ink" /> Harga Terakhir
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-2xl font-bold text-slate-900">{formatRupiah(last!.price)}</span>
                {changePct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium ${
                      changePct > 0.05
                        ? 'bg-red-50 text-red-700'
                        : changePct < -0.05
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                    title="Dibanding pembelian sebelumnya di toko yang sama"
                  >
                    {changePct > 0.05 ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : changePct < -0.05 ? (
                      <TrendingDown className="h-3 w-3" />
                    ) : (
                      <Minus className="h-3 w-3" />
                    )}
                    {changePct > 0 ? '+' : ''}
                    {changePct.toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="text-[0.6875rem] text-slate-500">
                {formatShortDate(last!.date)} · {last!.supplier}
                {changePct !== null ? ' · vs pembelian sebelumnya di toko ini' : ''}
              </div>
              {last!.ref && (
                <div className="mt-1">
                  <DiscountBadge r={last!.ref} />
                </div>
              )}
              {/* Update 16 Des 2026: harga terakhir per suplier (teks kecil), urut termurah, maks 5 */}
              {!activeStore && stores.length > 1 && (
                <div className="mt-2 border-t border-slate-100 pt-2">
                  <div className="text-[0.625rem] font-bold uppercase text-slate-400">Terakhir per suplier</div>
                  <ul className="mt-0.5 flex flex-col gap-0.5">
                    {shownStores.map((s) => (
                      <li key={s.key} className="flex items-baseline justify-between gap-2 text-[0.6875rem]">
                        <button
                          type="button"
                          onClick={() => setStore(s.key)}
                          className="min-w-0 truncate text-left text-slate-600 hover:underline"
                          title={`Tampilkan ${s.name} saja`}
                        >
                          {s.name}
                        </button>
                        <span className="shrink-0 whitespace-nowrap">
                          <strong className={s.last.price === cheapestLast ? 'text-emerald-700' : 'text-slate-800'}>
                            {formatRupiah(s.last.price)}
                          </strong>
                          <span className="text-slate-400"> · {formatShortDate(s.last.date)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {lastByStore.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setShowAllStores((v) => !v)}
                      className="mt-0.5 text-[0.6875rem] font-bold text-slate-600 underline"
                    >
                      {showAllStores ? 'Tampilkan 5 saja' : `Lihat semua (${lastByStore.length} toko)`}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                <ArrowDownToLine className="h-4 w-4 text-emerald-600" /> Harga Terendah
              </div>
              <div className="mt-1 break-words text-lg font-bold text-slate-900 sm:text-2xl">{formatRupiah(lowest!.price)}</div>
              <div className="text-[0.6875rem] text-slate-500">
                {formatShortDate(lowest!.date)} · {lowest!.supplier}
              </div>
            </div>
            <div className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                <Wallet className="h-4 w-4 text-slate-600" /> Harga Rata-rata
              </div>
              <div className="mt-1 break-words text-lg font-bold text-slate-900 sm:text-2xl">{formatRupiah(Math.round(avg))}</div>
              <div className="text-[0.6875rem] text-slate-500">
                Tertimbang jumlah, dari {points.length} pembelian per {unit}
              </div>
            </div>
          </div>

          {/* Update 16 Des 2026: perbandingan antar toko (selalu semua toko, tidak ikut filter) */}
          {stores.length > 1 && (
            <section className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900">Perbandingan antar toko</h2>
              <p className="text-[0.6875rem] text-slate-500">Harga per {unit}, urut dari harga terakhir termurah. Ketuk nama toko untuk memfilter.</p>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-[0.625rem] uppercase text-slate-500">
                    <tr>
                      <th className="py-1.5 pr-3">Toko / Supplier</th>
                      <th className="py-1.5 pr-3">Terakhir</th>
                      <th className="py-1.5 pr-3">Terendah</th>
                      <th className="py-1.5 pr-3">Rata-rata</th>
                      <th className="py-1.5 pr-3">Beli</th>
                      <th className="py-1.5">Tgl Terakhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lastByStore.map((s) => {
                      const cheapest = s.last.price === cheapestLast;
                      return (
                        <tr key={s.key} className={activeStore === s.key ? 'bg-amber-50' : ''}>
                          <td className="py-1.5 pr-3">
                            <button type="button" onClick={() => setStore(activeStore === s.key ? '' : s.key)} className="text-left font-semibold text-slate-800 hover:underline">
                              {s.name}
                            </button>
                            {cheapest && (
                              <span className="ml-1 whitespace-nowrap rounded-full bg-emerald-50 px-1.5 py-0.5 text-[0.625rem] font-semibold text-emerald-700">
                                Termurah
                              </span>
                            )}
                          </td>
                          <td className={`whitespace-nowrap py-1.5 pr-3 font-bold ${cheapest ? 'text-emerald-700' : 'text-slate-900'}`}>
                            {formatRupiah(s.last.price)}
                            {cheapestLast > 0 && !cheapest && (
                              <span className="ml-1 text-[0.625rem] font-medium text-red-600">
                                +{(((s.last.price - cheapestLast) / cheapestLast) * 100).toFixed(1)}%
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-1.5 pr-3">{formatRupiah(s.lowest)}</td>
                          <td className="whitespace-nowrap py-1.5 pr-3">{formatRupiah(Math.round(s.avg))}</td>
                          <td className="py-1.5 pr-3">{s.count}×</td>
                          <td className="whitespace-nowrap py-1.5">{formatShortDate(s.last.date)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Chart */}
          <section className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Harga beli per {unit} — {selected?.label}
                {activeStore && <span className="font-medium text-amber-700"> · {stores.find((s) => s.key === activeStore)?.name}</span>}
              </h2>
              <div className="flex gap-1.5">
                {(
                  [
                    ['HARIAN', 'Harian'],
                    ['BULANAN', 'Bulanan'],
                    ['TAHUNAN', 'Tahunan'],
                  ] as const
                ).map(([g, label]) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGran(g)}
                    className={`min-h-[34px] rounded-lg border px-3 text-[0.6875rem] font-bold ${
                      gran === g ? 'border-amber-600 bg-amber-50 text-amber-900' : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <PriceChart buckets={buckets} average={avg} />
            <button
              type="button"
              onClick={() => setShowTable((v) => !v)}
              className="mt-1 text-[0.6875rem] font-bold text-slate-600 underline"
            >
              {showTable ? 'Sembunyikan tabel' : 'Lihat sebagai tabel'}
            </button>
            {showTable && (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-[0.625rem] uppercase text-slate-500">
                    <tr>
                      <th className="py-1.5 pr-3">Tanggal</th>
                      <th className="py-1.5 pr-3">Harga / {unit}</th>
                      <th className="py-1.5 pr-3">{view === 'EXTERNAL' ? 'Sumber' : 'Jumlah'}</th>
                      <th className="py-1.5 pr-3">Toko / Supplier</th>
                      <th className="py-1.5 pr-3">Diskon</th>
                      <th className="py-1.5"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...points].reverse().map((p) => (
                      <tr key={p.id}>
                        <td className="py-1.5 pr-3">{formatShortDate(p.date)}</td>
                        <td className="py-1.5 pr-3 font-bold">{formatRupiah(p.price)}</td>
                        <td className="py-1.5 pr-3">
                          {p.qtyLabel}
                          {p.ref?.import_info && <ImportBadge info={p.ref.import_info} className="ml-1" />}
                        </td>
                        <td className="py-1.5 pr-3">
                          {p.supplier}
                          {p.ref?.source_url && (
                            <a href={p.ref.source_url} target="_blank" rel="noreferrer" className="ml-1 inline-flex text-slate-400 hover:text-slate-700" aria-label="Buka sumber">
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </td>
                        <td className="py-1.5 pr-3">{p.ref ? <DiscountBadge r={p.ref} /> : <span className="text-slate-400">Nota</span>}</td>
                        <td className="py-1.5 text-right">
                          {p.ref && canEdit && (
                            <button
                              type="button"
                              aria-label="Hapus harga"
                              onClick={async () => {
                                await deletePriceReference(snapshot, p.ref!.ref_id);
                                notify('Data harga dihapus.', 'success');
                                await reload();
                              }}
                              className="rounded p-1 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Update 2 Des 2026 21:19: riwayat Edit Harga unit (kenaikan / penurunan harga) */}
          {kind === 'ASET' && <PriceChangeHistory assetId={selectedId} showUnit />}

          {/* Quick Estimator */}
          <section className="rounded-card border border-white/10 bg-brand p-4 text-white shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Calculator className="h-4 w-4 text-primary" /> Quick Estimator
            </h2>
            {/* Notulen 7 (HP): Jumlah, Harga Terakhir, Harga Rata-rata bertumpuk 3 baris (grid-cols-1) */}
            <div className="mt-3 grid grid-cols-1 gap-3 md:flex md:flex-wrap md:items-end">
              <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-white/75">
                Jumlah ({unit})
                <NumberInput
                  min={0}
                  value={estQty}
                  onChange={(e) => setEstQty(Math.max(0, Number(e.target.value) || 0))}
                  className="min-h-[44px] w-full rounded-control border border-white/20 bg-white/10 px-3 text-base font-bold text-white sm:text-sm md:w-32"
                />
              </label>
              <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 md:gap-2">
                <div className="rounded-control bg-white/10 p-3">
                  <div className="text-[0.6875rem] font-bold text-white/60">× Harga Terakhir ({formatRupiah(last!.price)})</div>
                  <div className="text-lg font-bold text-primary">{formatRupiah(Math.round(estQty * last!.price))}</div>
                </div>
                <div className="rounded-control bg-white/10 p-3">
                  <div className="text-[0.6875rem] font-bold text-white/60">
                    × Harga Rata-rata ({formatRupiah(Math.round(avg))})
                  </div>
                  <div className="text-lg font-bold text-white">{formatRupiah(Math.round(estQty * avg))}</div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
      <PriceReferenceModal draft={draft} onClose={() => setDraft(null)} />
    </div>
  );
}
