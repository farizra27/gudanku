'use client';

/** Menu Belanja: bahan bernomor dari denah, dalam kemasan toko, dengan harga, sumbernya, dan lima tahap belanja. */
import React, { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { ChevronDown, ClipboardList, FileDown, RotateCcw, Search, Store, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { STAGES, unitText } from '@/lib/rab/rabBuyList';
import { buyMenu, GROUPS, menuChecks, menuXlsx, shopXlsx, type MenuItem } from '@/lib/rab/rabBuyMenu';
import { normalizeWorkName } from '@/lib/rab/rabCalc';
import { setBuySheet } from '@/lib/rab/rabStore';
import { downloadBlob } from '@/lib/rab/xlsxWriter';
import type { RabHeader, RabSiteModel, RabWorkItem } from '@/types/rab';
import { PriceImportModal } from './PriceImportModal';
import { btnPrimary, btnSecondary, DraftNumber, inputCls, rp } from './RabUi';
import { buyPlaces } from './workSheetBuy';

const q2 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
/** Warna tahap: kuning, hitam, dan abu design system. */
const STAGE_BG = ['bg-[#FAD000]', 'bg-[#d4d4d8]', 'bg-[#a16207]', 'bg-[#71717a]', 'bg-[#fef08a]'];
const cols = 'md:grid md:grid-cols-[2.5rem_minmax(0,1fr)_8.5rem_10rem_8.5rem_9.5rem] md:items-center md:gap-3';
const cell = 'h-11 rounded-control border-[1.5px] border-slate-200 bg-white text-right text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25';
type Filter = 'SEMUA' | 'KOSONG' | 'LAMA';
type Save = (p: Parameters<typeof setBuySheet>[2], msg?: string) => void;

const Row = React.memo(function Row({ i, place, save }: { i: MenuItem; place?: string; save: Save }) {
  const changed = i.qty !== i.calc;
  const weak = i.price <= 0 || i.old;
  return (
    <div className={`flex flex-col gap-2 border-b border-slate-100 px-3 py-2.5 last:border-b-0 ${cols}`} data-testid="buy-row" data-no={i.no}>
      <div className="flex min-w-0 gap-2 md:contents">
        <span className="grid h-6 min-w-[1.75rem] shrink-0 place-items-center self-start rounded-md bg-slate-100 px-1 text-xs font-bold tabular-nums text-slate-700 md:self-center">{i.no}</span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-900">
            {i.name}
            {i.pack && <span className="font-normal text-slate-500"> · {i.pack.note}</span>}
          </div>
          <div className={`text-xs ${weak ? 'font-semibold text-red-700' : 'text-slate-500'}`} data-testid="buy-source">
            {i.sourceText}
            {i.old && ' · harga lebih dari 6 bulan'}
          </div>
          <div className="text-xs text-slate-500">
            Butuh {q2(i.need)} {unitText(i.needUnit)}
            {i.spare > 0 && ` + cadangan ${Math.round(i.spare * 100)}%`}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 md:contents">
        <label className="min-w-0">
          <span className="text-xs text-slate-500 md:hidden">Jumlah</span>
          <span className="flex items-center gap-1.5">
            <DraftNumber value={i.qty} decimals={2} onCommit={(v) => save({ qty: { [i.key]: v === i.calc ? null : Math.max(0, v) } })} aria-label={`Jumlah ${i.name}`} className={`${cell} w-full min-w-0 px-2 ${changed ? '!border-amber-400 bg-amber-50' : ''}`} />
            <span className="w-10 shrink-0 truncate text-xs text-slate-500">{unitText(i.unit)}</span>
          </span>
        </label>
        <label className="min-w-0">
          <span className="text-xs text-slate-500 md:hidden">Harga satuan</span>
          <DraftNumber
            value={i.price > 0 ? i.price : ''}
            placeholder="Isi harga"
            onCommit={(v) => save({ price: { [i.key]: v > 0 ? { price: v, unit: i.unit } : null } })}
            aria-label={`Harga satuan ${i.name}`}
            className={`${cell} w-full px-2.5 ${i.price > 0 ? '' : '!border-red-300 placeholder:text-red-400'}`}
          />
        </label>
      </div>
      <div className={`flex items-baseline justify-between gap-2 md:block md:text-right ${i.price > 0 || changed ? '' : 'max-md:hidden'}`}>
        {changed && (
          <button type="button" onClick={() => save({ qty: { [i.key]: null } })} className="inline-flex min-h-[28px] items-center gap-1 text-xs font-semibold text-amber-800 md:order-last" title="Kembali ke jumlah hitungan">
            <RotateCcw className="h-3 w-3" /> Hitungan {q2(i.calc)}
          </button>
        )}
        <div className="ml-auto text-sm font-bold tabular-nums text-slate-900" data-testid="buy-total">{i.price > 0 ? rp(i.total) : '–'}</div>
      </div>
      <div className="text-xs text-slate-500">{place ? <>{place}</> : <span className="max-md:hidden">–</span>}</div>
    </div>
  );
});

const Head = ({ first }: { first: string }) => (
  <div className={`hidden border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500 ${cols}`}>
    <span>No.</span>
    <span>{first}</span>
    <span className="text-right">Jumlah</span>
    <span className="text-right">Harga satuan</span>
    <span className="text-right">Jumlah Rp</span>
    <span>Lembar</span>
  </div>
);

export function BuyMenuPanel({ header, items, projectName }: { header: RabHeader; items: RabWorkItem[]; projectName: string }) {
  const { site } = header;
  if (!site?.rooms.length)
    return <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Belum ada denah. Isi Ruangan dan Ukuran dulu, lalu semua bahannya muncul di sini.</p>;
  return <Menu header={header} site={site} items={items} projectName={projectName} />;
}

function Menu({ header, site, items, projectName }: { header: RabHeader; site: RabSiteModel; items: RabWorkItem[]; projectName: string }) {
  const { snapshot, activeUser } = useAppData();
  const { rab, run } = useRabData();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('SEMUA');
  const [shut, setShut] = useState<Set<number>>(() => new Set());
  const [importing, setImporting] = useState(false);
  const q = normalizeWorkName(useDeferredValue(query));

  const menu = useMemo(() => buyMenu({ site, sheet: header.buy_sheet, items, breakdowns: rab?.rab_rap_breakdowns || [], snapshot }), [site, header.buy_sheet, items, rab?.rab_rap_breakdowns, snapshot]);
  const places = useMemo(() => buyPlaces(site), [site]);
  const checks = useMemo(() => menuChecks(site, menu), [site, menu]);
  const bad = checks.filter((c) => !c.ok);

  const save: Save = useCallback((p, msg) => void run(() => setBuySheet(activeUser, header.id, p), msg), [run, activeUser, header.id]);
  const see = (i: MenuItem) =>
    (filter === 'SEMUA' || (filter === 'KOSONG' ? i.price <= 0 : i.old)) && (!q || q.split(' ').every((t) => normalizeWorkName(`${i.no} ${i.name} ${i.from.join(' ')} ${places.get(i.no) || ''}`).includes(t)));
  const goods = menu.goods.filter(see);
  const jobs = menu.jobs.filter(see);
  const file = (s: string) => `${s} ${projectName}.xlsx`.replace(/[\\/:*?"<>|]/g, '-');
  const chip = (on: boolean) => `inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${on ? 'border-[#141414] bg-[#141414] text-[#fff]' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`;

  return (
    <div className="flex flex-col gap-4" data-testid="buy-menu">
      <section className="overflow-hidden rounded-card border border-white/15 bg-[#141414] text-[#fff] shadow-sm">
        <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-8">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[#a1a1aa]">Perkiraan bahan saja</div>
            <div className="mt-1 text-2xl font-bold tabular-nums sm:text-4xl" data-testid="buy-sum">{rp(menu.total)}</div>
            <p className="mt-1 text-sm text-[#d4d4d8]">
              {menu.goods.length} barang{menu.empty > 0 && `, ${menu.empty} belum ada harga`}
            </p>
            <p className="text-sm text-[#a1a1aa]">Belum termasuk upah, alat, dan ongkos kirim.</p>
          </div>
          <ol className="flex flex-col gap-2" aria-label="Lima tahap belanja">
            {STAGES.map((s, k) => {
              const pct = menu.total > 0 ? (menu.stage[k] / menu.total) * 100 : 0;
              return (
                <li key={s} className="text-sm" data-testid="buy-stage">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate">{k + 1}. {s}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{rp(menu.stage[k])}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#3f3f46]">
                    <div className={`h-full rounded-full ${STAGE_BG[k]}`} style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <details className="group rounded-card border border-slate-200 bg-white shadow-sm" data-testid="buy-checks">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 px-4 py-2 text-sm font-semibold text-slate-900">
          <span>
            Hal penting perlu dicek{' '}
            <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${bad.length ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}`}>{bad.length ? `${bad.length} perlu diperiksa` : 'semua cocok'}</span>
          </span>
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-slate-100 px-4 py-3 text-sm">
          <ul className="flex flex-col gap-1.5">
            {[...bad, ...checks.filter((c) => c.ok)].map((c) => (
              <li key={c.item} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="text-slate-700">{c.item}</span>
                <span className={`tabular-nums ${c.ok ? 'text-emerald-700' : 'font-semibold text-amber-800'}`}>{c.ok ? `Cocok · ${c.have}` : `Periksa · seharusnya ${c.need}, sekarang ${c.have}`}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">
            Jumlah beli = kebutuhan semua tahap + cadangan, dibagi isi kemasan, lalu dibulatkan ke atas sekali. Stok gudang dan batas beli ada di tab Jadwal &amp; Stok.
            {menu.left.length > 0 && ` Tidak dibeli sebagai barang: ${menu.left.join(', ')}.`}
          </p>
        </div>
      </details>

      <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari barang, nomor, atau pekerjaan…" aria-label="Cari barang" className={`${inputCls} pl-9 pr-10`} />
          {query && (
            <button type="button" aria-label="Hapus pencarian" onClick={() => setQuery('')} className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-100">
              <X className="h-4 w-4" />
            </button>
          )}
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip(filter === 'KOSONG')} aria-pressed={filter === 'KOSONG'} onClick={() => setFilter(filter === 'KOSONG' ? 'SEMUA' : 'KOSONG')}>
            Belum ada harga <span className="tabular-nums">{menu.empty + menu.jobs.filter((i) => i.price <= 0).length}</span>
          </button>
          {(menu.old > 0 || filter === 'LAMA') && (
            <button type="button" className={chip(filter === 'LAMA')} aria-pressed={filter === 'LAMA'} onClick={() => setFilter(filter === 'LAMA' ? 'SEMUA' : 'LAMA')}>
              Harga lama <span className="tabular-nums">{menu.old}</span>
            </button>
          )}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <button type="button" className={btnPrimary} onClick={() => setImporting(true)} data-testid="buy-import">
          <ClipboardList /> Masukkan daftar harga
        </button>
        <button type="button" className={btnSecondary} onClick={() => downloadBlob(shopXlsx(menu.goods, projectName), file('Permintaan Harga'))} title="Tanpa harga, untuk diisi toko">
          <Store /> Excel untuk toko
        </button>
        <button type="button" className={btnSecondary} onClick={() => downloadBlob(menuXlsx(menu, projectName, places), file('Menu Belanja'))}>
          <FileDown /> Unduh Excel
        </button>
      </div>

      {!goods.length && !jobs.length && <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">{filter === 'KOSONG' && !q ? 'Semua barang sudah ada harganya.' : 'Tidak ada barang yang cocok.'}</p>}

      {GROUPS.map((g, k) => {
        const list = goods.filter((i) => i.group === k);
        if (!list.length) return null;
        const open = !shut.has(k) || !!q || filter !== 'SEMUA';
        return (
          <section key={g} className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm" data-testid="buy-group">
            <button type="button" aria-expanded={open} onClick={() => setShut((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; })} className="flex min-h-[48px] w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-slate-50">
              <span className="min-w-0 text-sm font-bold text-slate-900">
                {g} <span className="font-normal text-slate-500">· {list.length} barang</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-sm font-bold tabular-nums text-slate-900">
                {rp(menu.group[k])} <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {open && (
              <div className="border-t border-slate-200">
                <Head first="Barang" />
                {list.map((i) => <Row key={i.key} i={i} place={places.get(i.no)} save={save} />)}
              </div>
            )}
          </section>
        );
      })}

      {jobs.length > 0 && (
        <section className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm" data-testid="buy-jobs">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Biaya menurut harga pekerjaan</h3>
              <p className="text-xs text-slate-500">Bahan dan upah dalam satu harga. Tidak ikut dijumlahkan ke perkiraan bahan di atas.</p>
            </div>
            <span className="text-sm font-bold tabular-nums text-slate-900">{rp(menu.jobTotal)}</span>
          </div>
          <div className="border-t border-slate-200">
            <Head first="Pekerjaan" />
            {jobs.map((i) => <Row key={i.key} i={i} place={places.get(i.no)} save={save} />)}
          </div>
        </section>
      )}

      {importing && <PriceImportModal menu={menu} projectName={projectName} onSave={(price, n) => { save({ price }, `${n} harga disimpan.`); setImporting(false); }} onClose={() => setImporting(false)} />}
    </div>
  );
}
