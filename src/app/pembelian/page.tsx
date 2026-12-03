'use client';

import { isOwnerLike } from '@/lib/roles';
import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  FileText,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Send,
  ShoppingCart,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import {
  PAYMENT_LABEL,
  PO_STATUS_LABEL,
  PR_STATUS_LABEL,
  buildPoShareText,
  buildPoWhatsappUrl,
  createPurchaseOrder,
  createPurchaseRequest,
  deletePurchaseRequest,
  deleteSupplier,
  getPoDestinationName,
  getPoItemPendingQty,
  getPoItemRemaining,
  getPoItems,
  getSupplierName,
  reviewPurchaseRequest,
  saveSupplier,
  setPurchaseOrderStatus,
  type PoItemInput,
  type PrItemInput,
} from '@/lib/procurementEngine';
import { formatRupiah, formatShortDate, getProjectName, getUserName, getWarehouses, formatProjectWithOwner } from '@/lib/inventoryEngine';
import type { AppDatabaseSnapshot, PaymentType, ProcPurchaseOrder, ProcPurchaseRequest, ProcSupplier } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';

type Tab = 'pr' | 'po' | 'supplier';

const inputCls = 'min-h-[42px] rounded-control border border-slate-300 bg-white px-2.5 text-sm';
const labelCls = 'flex flex-col gap-1 text-xs font-bold text-slate-700';

function itemOptions(snapshot: AppDatabaseSnapshot) {
  return [
    ...snapshot.assets
      .filter((a) => !a.is_archived)
      .map((a) => ({ value: `A:${a.asset_id}`, label: `Aset · ${a.asset_name}${a.size ? ` ${a.size}` : ''}`, unit: 'Unit' })),
    ...snapshot.materials.filter((m) => !m.is_archived).map((m) => ({
      value: `M:${m.material_id}`,
      label: `Material · ${m.material_name}${m.size ? ` ${m.size}` : ''}`,
      unit: m.purchase_unit,
    })),
  ];
}

function statusCls(status: string): string {
  if (['SELESAI', 'DISETUJUI', 'JADI_PO'].includes(status)) return 'bg-emerald-100 text-emerald-800';
  if (['DITOLAK', 'DIBATALKAN'].includes(status)) return 'bg-red-100 text-red-800';
  if (['DIKIRIM', 'DITERIMA_SEBAGIAN'].includes(status)) return 'bg-sky-100 text-sky-800';
  return 'bg-amber-100 text-amber-900';
}

function PembelianContent() {
  const params = useSearchParams();
  const { snapshot, activeUser } = useAppData();
  const [tab, setTab] = useState<Tab>('pr');
  const [poFromPr, setPoFromPr] = useState<ProcPurchaseRequest | null>(null);
  const [poFormOpen, setPoFormOpen] = useState(false);

  useEffect(() => {
    const t = params.get('tab');
    if (t === 'pr' || t === 'po' || t === 'supplier') setTab(t);
  }, [params]);

  if (!snapshot || !activeUser) return null;
  const isOwner = isOwnerLike(activeUser.role);
  const waitingPr = snapshot.proc_purchase_requests.filter((p) => p.status === 'MENUNGGU_OWNER').length;
  const activePo = snapshot.proc_purchase_orders.filter((p) => ['DRAFT', 'DIKIRIM', 'DITERIMA_SEBAGIAN'].includes(p.status)).length;

  const tabs: Array<{ id: Tab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }> = [
    { id: 'pr', label: 'Daftar PR', icon: ClipboardList, badge: waitingPr },
    { id: 'po', label: 'Purchase Order', icon: FileText, badge: activePo },
    { id: 'supplier', label: 'Direktori Supplier', icon: Building2 },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="inline-flex items-center gap-2 text-xl font-bold text-slate-900 sm:text-2xl">
          <ShoppingCart className="h-6 w-6 text-primary-ink" /> Pembelian
        </h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Purchase Request dari Urgent gudang / manual, Purchase Order ke supplier, dan direktori supplier. Barang tetap diterima lewat
          Mutasi Barang › Masuk Suplier (tautkan nomor PO) lalu Cross-Check Bongkar Muat.
        </p>
      </div>

      {/* Notulen 8: tab scroll horizontal di HP (seragam dengan Mutasi Barang) */}
      <div className="no-scrollbar -mx-3 flex items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-slate-200 px-3 pb-2 md:mx-0 md:px-0">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-control border px-3.5 text-xs font-bold ${
                tab === t.id ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" /> {t.label}
              {Boolean(t.badge) && (
                <span className="rounded-full bg-primary px-1.5 py-0.5 text-[0.6875rem] font-bold text-primary-fg">{t.badge}</span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'pr' && (
        <PrTab
          onMakePo={(pr) => {
            setPoFromPr(pr);
            setPoFormOpen(true);
            setTab('po');
          }}
        />
      )}
      {tab === 'po' && (
        <PoTab
          formOpen={poFormOpen}
          setFormOpen={(v) => {
            setPoFormOpen(v);
            if (!v) setPoFromPr(null);
          }}
          fromPr={poFromPr}
        />
      )}
      {tab === 'supplier' && <SupplierTab />}
      {!isOwner && tab === 'po' && (
        <p className="text-[0.6875rem] text-slate-500">Pembuatan PO, persetujuan harga & metode bayar khusus OWNER.</p>
      )}
    </div>
  );
}

// ============================================================================
// TAB: DAFTAR PR
// ============================================================================
function PrTab({ onMakePo }: { onMakePo: (pr: ProcPurchaseRequest) => void }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [formOpen, setFormOpen] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [neededDate, setNeededDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Array<{ key: string; custom: string; qty: number; unit: string }>>([]);
  const [pick, setPick] = useState('');
  const [custom, setCustom] = useState('');
  const [qty, setQty] = useState(1);
  const [unit, setUnit] = useState('Unit');
  const [filter, setFilter] = useState<'AKTIF' | 'SEMUA'>('AKTIF');
  const opts = useMemo(() => (snapshot ? itemOptions(snapshot) : []), [snapshot]);
  if (!snapshot || !activeUser) return null;
  const isOwner = isOwnerLike(activeUser.role);

  const list = snapshot.proc_purchase_requests.filter((p) => filter === 'SEMUA' || ['MENUNGGU_OWNER', 'DISETUJUI'].includes(p.status));

  const submit = async () => {
    try {
      const items: PrItemInput[] = lines.map((l) => {
        const [k, id] = l.key ? l.key.split(':') : ['C', ''];
        return {
          item_type: k === 'M' ? 'MATERIAL' : 'ASET',
          sku_id: k === 'A' ? id : null,
          material_id: k === 'M' ? id : null,
          custom_item_name: l.custom || null,
          qty_requested: l.qty,
          unit: l.unit,
        };
      });
      const pr = await createPurchaseRequest(snapshot, {
        project_id: projectId || null,
        source_type: 'MANUAL',
        needed_date: neededDate || null,
        notes,
        items,
      });
      notify(`${pr.pr_number} diajukan, menunggu persetujuan Owner.`, 'success');
      setLines([]);
      setNotes('');
      setFormOpen(false);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat PR', 'error');
    }
  };

  const act = async (fn: () => Promise<void>, msg: string) => {
    try {
      await fn();
      notify(msg, 'success');
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {(['AKTIF', 'SEMUA'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`min-h-[36px] rounded-lg border px-3 text-xs font-bold ${filter === f ? 'bg-brand text-white' : 'bg-white text-slate-700'}`}
            >
              {f === 'AKTIF' ? 'Perlu Tindakan' : 'Semua PR'}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
        >
          <Plus className="h-4 w-4" /> PR Manual
        </button>
      </div>

      {formOpen && (
        <div className="flex flex-col gap-3 rounded-card border border-amber-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Buat Purchase Request Manual</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelCls}>
              Untuk Proyek (opsional)
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={inputCls}>
                <option value="">Stok gudang (tanpa proyek)</option>
                {snapshot.projects
                  .filter((p) => p.status !== 'SELESAI')
                  .map((p) => (
                    <option key={p.project_id} value={p.project_id}>
                      {formatProjectWithOwner(p)}
                    </option>
                  ))}
              </select>
            </label>
            <label className={labelCls}>
              Dibutuhkan Tanggal (opsional)
              <input type="date" value={neededDate} onChange={(e) => setNeededDate(e.target.value)} className={inputCls} />
            </label>
          </div>
          <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
            <div className="grid gap-2 sm:grid-cols-[2fr_1fr_0.7fr_0.8fr_auto]">
              <select
                aria-label="Pilih barang"
                value={pick}
                onChange={(e) => {
                  setPick(e.target.value);
                  const o = opts.find((x) => x.value === e.target.value);
                  if (o) setUnit(o.unit);
                }}
                className={inputCls}
              >
                <option value="">Pilih dari Master Aset / Material...</option>
                {opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder="atau nama barang baru"
                className={inputCls}
              />
              <NumberInput decimals={2} min={0} value={qty} onChange={(e) => setQty(Number(e.target.value))} aria-label="Jumlah" className={inputCls} />
              <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Satuan" className={inputCls} />
              <button
                type="button"
                disabled={(!pick && !custom.trim()) || qty <= 0}
                onClick={() => {
                  setLines((p) => [...p, { key: pick, custom: pick ? '' : custom.trim(), qty, unit }]);
                  setPick('');
                  setCustom('');
                  setQty(1);
                }}
                className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-xs font-bold disabled:opacity-50"
              >
                Tambah
              </button>
            </div>
            {lines.map((l, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs">
                <span className="font-bold">
                  {l.key ? opts.find((o) => o.value === l.key)?.label : `Barang baru · ${l.custom}`} — {l.qty} {l.unit}
                </span>
                <button type="button" aria-label="Hapus baris" onClick={() => setLines((p) => p.filter((_, j) => j !== i))} className="p-1 text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <label className={labelCls}>
            Catatan
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="rounded-control border border-slate-300 p-2.5 text-sm" />
          </label>
          <button
            type="button"
            disabled={lines.length === 0}
            onClick={() => void submit()}
            className="min-h-[46px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-50"
          >
            Ajukan PR ({lines.length} barang)
          </button>
        </div>
      )}

      {list.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
          Belum ada PR{filter === 'AKTIF' ? ' yang perlu ditindaklanjuti' : ''}. PR dari gudang dibuat lewat Mutasi Barang › Urgent & Saran Retur ›
          Ajukan Pembelian (PR).
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {list.map((pr) => {
            const items = snapshot.proc_pr_items.filter((i) => i.pr_id === pr.pr_id);
            const po = snapshot.proc_purchase_orders.find((p) => p.pr_id === pr.pr_id && p.status !== 'DIBATALKAN');
            return (
              <article key={pr.pr_id} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-bold text-slate-500">{pr.pr_number}</div>
                    <div className="text-sm font-bold text-slate-900">
                      {pr.project_id ? getProjectName(snapshot, pr.project_id) : 'Stok Gudang'}
                    </div>
                    <div className="text-[0.6875rem] text-slate-500">
                      {pr.source_type === 'URGENT_GUDANG' ? 'Dari Urgent Gudang' : 'Manual'} · oleh {getUserName(snapshot, pr.requested_by)} ·{' '}
                      {formatShortDate(pr.created_at)}
                      {pr.needed_date ? ` · butuh ${formatShortDate(pr.needed_date)}` : ''}
                    </div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusCls(pr.status)}`}>{PR_STATUS_LABEL[pr.status]}</span>
                </div>
                <ul className="flex flex-col gap-1">
                  {items.map((it) => (
                    <li key={it.pr_item_id} className="flex justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                      <span className="font-semibold text-slate-800">
                        {it.custom_item_name || it.sku_id || it.material_id}
                        {!it.sku_id && !it.material_id && <span className="ml-1 text-[0.625rem] text-brand">(belum ada di master)</span>}
                      </span>
                      <span className="font-bold">
                        {it.qty_requested} {it.unit}
                      </span>
                    </li>
                  ))}
                </ul>
                {pr.notes && <p className="text-xs text-slate-500">{pr.notes}</p>}
                {po && <p className="text-xs font-bold text-emerald-700">PO: {po.po_number} ({PO_STATUS_LABEL[po.status]})</p>}
                <div className="flex flex-wrap gap-1.5">
                  {isOwner && pr.status === 'MENUNGGU_OWNER' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void act(() => reviewPurchaseRequest(snapshot, pr.pr_id, 'DISETUJUI'), `${pr.pr_number} disetujui.`)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-control bg-emerald-600 px-3 text-xs font-bold text-white"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Setujui
                      </button>
                      <button
                        type="button"
                        onClick={() => void act(() => reviewPurchaseRequest(snapshot, pr.pr_id, 'DITOLAK'), `${pr.pr_number} ditolak.`)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-red-300 bg-white px-3 text-xs font-bold text-red-700"
                      >
                        <XCircle className="h-4 w-4" /> Tolak
                      </button>
                    </>
                  )}
                  {isOwner && ['MENUNGGU_OWNER', 'DISETUJUI'].includes(pr.status) && (
                    <button
                      type="button"
                      onClick={() => onMakePo(pr)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-control bg-brand px-3 text-xs font-bold text-white"
                    >
                      <FileText className="h-4 w-4" /> Buat PO
                    </button>
                  )}
                  {((isOwner && pr.status !== 'JADI_PO') || (pr.requested_by === activeUser.user_id && pr.status === 'MENUNGGU_OWNER')) && (
                    <button
                      type="button"
                      aria-label={`Hapus ${pr.pr_number}`}
                      onClick={() => void act(() => deletePurchaseRequest(snapshot, pr.pr_id), `${pr.pr_number} dihapus.`)}
                      className="rounded-control bg-red-50 p-2 text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// TAB: PURCHASE ORDER
// ============================================================================
function PoTab({
  formOpen,
  setFormOpen,
  fromPr,
}: {
  formOpen: boolean;
  setFormOpen: (v: boolean) => void;
  fromPr: ProcPurchaseRequest | null;
}) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  if (!snapshot || !activeUser) return null;
  const isOwner = isOwnerLike(activeUser.role);

  const act = async (fn: () => Promise<void>, msg: string) => {
    try {
      await fn();
      notify(msg, 'success');
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal', 'error');
    }
  };

  const printPo = (po: ProcPurchaseOrder) => {
    const w = window.open('', '_blank');
    if (!w) {
      notify('Pop-up diblokir browser. Izinkan pop-up untuk mencetak.', 'error');
      return;
    }
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    w.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>${esc(po.po_number)}</title><style>body{font-family:system-ui,sans-serif;padding:24px;white-space:pre-wrap;font-size:14px;line-height:1.5}</style></head><body>${esc(
        buildPoShareText(snapshot, po).replace(/\*/g, '')
      )}</body></html>`
    );
    w.document.close();
    w.focus();
    w.print();
  };

  return (
    <div className="flex flex-col gap-4">
      {isOwner && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setFormOpen(!formOpen)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
          >
            <Plus className="h-4 w-4" /> Buat PO
          </button>
        </div>
      )}
      {isOwner && formOpen && <PoForm key={fromPr?.pr_id || 'manual'} fromPr={fromPr} onClose={() => setFormOpen(false)} />}

      {snapshot.proc_purchase_orders.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Belum ada Purchase Order.</div>
      ) : (
        <div className="flex flex-col gap-3">
          {snapshot.proc_purchase_orders.map((po) => {
            const items = getPoItems(snapshot, po.po_id);
            const links = snapshot.proc_po_receipt_links.filter((l) => l.po_id === po.po_id);
            const pr = po.pr_id ? snapshot.proc_purchase_requests.find((p) => p.pr_id === po.pr_id) : undefined;
            return (
              <article key={po.po_id} className="flex flex-col gap-2.5 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-slate-500">{po.po_number}</span>
                      {pr && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[0.625rem] font-bold">{pr.pr_number}</span>}
                    </div>
                    <div className="text-sm font-bold text-slate-900">{getSupplierName(snapshot, po.supplier_id)}</div>
                    <div className="text-[0.6875rem] text-slate-500">
                      Kirim ke {getPoDestinationName(snapshot, po)} · {PAYMENT_LABEL[po.payment_method]}
                      {po.payment_method === 'TEMPO' ? ` ${po.tempo_days} hari (jatuh tempo ${po.due_date ? formatShortDate(po.due_date) : '-'})` : ''} ·{' '}
                      {formatShortDate(po.created_at)}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`rounded-full px-2 py-0.5 text-[0.6875rem] font-bold ${statusCls(po.status)}`}>{PO_STATUS_LABEL[po.status]}</span>
                    <div className="mt-1 text-base font-bold text-slate-900">{formatRupiah(po.grand_total)}</div>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-xs">
                    <thead>
                      <tr className="text-left text-[0.6875rem] uppercase text-slate-400">
                        <th className="py-1">Barang</th>
                        <th className="py-1 text-right">Dipesan</th>
                        <th className="py-1 text-right">Diterima</th>
                        <th className="py-1 text-right">Di Jalan</th>
                        <th className="py-1 text-right">Sisa</th>
                        <th className="py-1 text-right">Harga Satuan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {items.map((it) => (
                        <tr key={it.po_item_id}>
                          <td className="py-1.5 font-semibold text-slate-800">{it.item_name}</td>
                          <td className="py-1.5 text-right">{it.qty_ordered}</td>
                          <td className="py-1.5 text-right font-bold text-emerald-700">{it.qty_received}</td>
                          <td className="py-1.5 text-right text-sky-700">{getPoItemPendingQty(snapshot, it) || '-'}</td>
                          <td className="py-1.5 text-right font-bold">{getPoItemRemaining(snapshot, it)}</td>
                          <td className="py-1.5 text-right">{formatRupiah(it.agreed_unit_price)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {links.length > 0 && (
                  <div className="rounded-control bg-slate-50 p-2.5 text-[0.6875rem]">
                    <div className="mb-1 font-bold text-slate-700">Penerimaan (3-Way Matching: PO ↔ Surat Jalan ↔ Fisik)</div>
                    {links.map((l) => (
                      <div key={l.link_id} className="flex flex-wrap justify-between gap-2">
                        <span>
                          {formatShortDate(l.created_at)} · {l.surat_jalan_code} ·{' '}
                          {items.find((i) => i.po_item_id === l.po_item_id)?.item_name} · {l.qty_received}
                          {l.invoice_number ? ` · Nota ${l.invoice_number}` : ''}
                        </span>
                        <span className={`font-bold ${l.matching_status === 'SESUAI' ? 'text-emerald-700' : 'text-red-700'}`}>{l.matching_status}</span>
                      </div>
                    ))}
                  </div>
                )}
                {isOwner && (
                  <div className="flex flex-wrap gap-1.5">
                    {po.status === 'DRAFT' && (
                      <button
                        type="button"
                        onClick={() =>
                          void act(async () => {
                            await setPurchaseOrderStatus(snapshot, po.po_id, 'DIKIRIM');
                            window.open(buildPoWhatsappUrl(snapshot, po), '_blank');
                          }, `${po.po_number} ditandai dikirim ke supplier.`)
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-control bg-emerald-600 px-3 text-xs font-bold text-white"
                      >
                        <Send className="h-4 w-4" /> Setujui & Kirim ke Supplier
                      </button>
                    )}
                    <a
                      href={buildPoWhatsappUrl(snapshot, po)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-800"
                    >
                      <MessageCircle className="h-4 w-4" /> Share WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => printPo(po)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
                    >
                      <Printer className="h-4 w-4" /> Cetak
                    </button>
                    {['DRAFT', 'DIKIRIM'].includes(po.status) && (
                      <button
                        type="button"
                        onClick={() => void act(() => setPurchaseOrderStatus(snapshot, po.po_id, 'DIBATALKAN'), `${po.po_number} dibatalkan.`)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-red-300 bg-white px-3 text-xs font-bold text-red-700"
                      >
                        <XCircle className="h-4 w-4" /> Batalkan
                      </button>
                    )}
                  </div>
                )}
                {['DIKIRIM', 'DITERIMA_SEBAGIAN'].includes(po.status) && (
                  <a
                    href="/mutasi-barang?tab=supplier"
                    className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 underline"
                  >
                    <Truck className="h-3.5 w-3.5" /> Terima kiriman lewat Masuk Suplier (tautkan {po.po_number})
                  </a>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PoForm({ fromPr, onClose }: { fromPr: ProcPurchaseRequest | null; onClose: () => void }) {
  const { snapshot, reload, notify } = useAppData();
  const opts = useMemo(() => (snapshot ? itemOptions(snapshot) : []), [snapshot]);
  const prItems = snapshot && fromPr ? snapshot.proc_pr_items.filter((i) => i.pr_id === fromPr.pr_id) : [];
  const [supplierId, setSupplierId] = useState('');
  const [destKind, setDestKind] = useState<'GUDANG' | 'PROYEK'>(fromPr?.project_id ? 'PROYEK' : 'GUDANG');
  const [projectId, setProjectId] = useState(fromPr?.project_id || '');
  const [warehouseId, setWarehouseId] = useState(snapshot ? getWarehouses(snapshot)[0]?.warehouse_id || '' : '');
  const [payment, setPayment] = useState<PaymentType>('TUNAI');
  const [tempo, setTempo] = useState(0);
  const [notes, setNotes] = useState(fromPr?.notes || '');
  const [lines, setLines] = useState<Array<{ key: string; name: string; qty: number; price: number; hint: string }>>(() =>
    prItems.map((it) => {
      const key = it.sku_id ? `A:${it.sku_id}` : it.material_id ? `M:${it.material_id}` : '';
      const mat = it.material_id ? snapshot?.materials.find((m) => m.material_id === it.material_id) : undefined;
      const sku = it.sku_id ? snapshot?.assets.find((a) => a.asset_id === it.sku_id) : undefined;
      return {
        key,
        name: it.custom_item_name || '',
        qty: it.qty_requested,
        price: mat?.harga_beli_terakhir || sku?.purchase_price || 0,
        hint: `PR: ${it.qty_requested} ${it.unit}${mat ? ` · Satuan PO: ${mat.purchase_unit}` : ''}`,
      };
    })
  );
  if (!snapshot) return null;
  const total = lines.reduce((s, l) => s + l.qty * l.price, 0);

  const submit = async () => {
    try {
      const items: PoItemInput[] = lines.map((l) => {
        const [k, id] = l.key ? l.key.split(':') : ['', ''];
        const label = opts.find((o) => o.value === l.key)?.label.replace(/^(Aset|Material) · /, '') || l.name;
        return {
          sku_id: k === 'A' ? id : null,
          material_id: k === 'M' ? id : null,
          item_name: label || l.name,
          qty_ordered: l.qty,
          agreed_unit_price: l.price,
        };
      });
      const po = await createPurchaseOrder(snapshot, {
        pr_id: fromPr?.pr_id || null,
        supplier_id: supplierId,
        project_id: destKind === 'PROYEK' ? projectId || null : null,
        delivery_warehouse_id: destKind === 'GUDANG' ? warehouseId || null : null,
        payment_method: payment,
        tempo_days: tempo,
        notes,
        items,
      });
      notify(`${po.po_number} dibuat (Draft). Klik "Setujui & Kirim ke Supplier" untuk share ke WhatsApp.`, 'success');
      onClose();
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat PO', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-card border border-amber-200 bg-white p-4 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">Buat Purchase Order{fromPr ? ` dari ${fromPr.pr_number}` : ''}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelCls}>
          Supplier *
          <select
            value={supplierId}
            onChange={(e) => {
              setSupplierId(e.target.value);
              const s = snapshot.proc_suppliers.find((x) => x.supplier_id === e.target.value);
              if (s) {
                setPayment(s.default_payment_type);
                setTempo(s.default_tempo_days);
              }
            }}
            className={inputCls}
          >
            <option value="">Pilih supplier...</option>
            {snapshot.proc_suppliers.map((s) => (
              <option key={s.supplier_id} value={s.supplier_id}>
                {s.supplier_name}
              </option>
            ))}
          </select>
          {snapshot.proc_suppliers.length === 0 && (
            <span className="text-[0.6875rem] font-medium text-brand">Tambahkan supplier dulu di tab Direktori Supplier.</span>
          )}
        </label>
        <div className={labelCls}>
          Tujuan Kirim *
          <div className="flex gap-1.5">
            <select value={destKind} onChange={(e) => setDestKind(e.target.value as 'GUDANG' | 'PROYEK')} className={inputCls}>
              <option value="GUDANG">Gudang</option>
              <option value="PROYEK">Proyek</option>
            </select>
            {destKind === 'GUDANG' ? (
              <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={`${inputCls} flex-1`}>
                {getWarehouses(snapshot).map((w) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_name}
                  </option>
                ))}
              </select>
            ) : (
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={`${inputCls} flex-1`}>
                <option value="">Pilih proyek...</option>
                {snapshot.projects
                  .filter((p) => p.status === 'BERJALAN')
                  .map((p) => (
                    <option key={p.project_id} value={p.project_id}>
                      {formatProjectWithOwner(p)}
                    </option>
                  ))}
              </select>
            )}
          </div>
        </div>
        <label className={labelCls}>
          Metode Bayar *
          <select value={payment} onChange={(e) => setPayment(e.target.value as PaymentType)} className={inputCls}>
            {(Object.keys(PAYMENT_LABEL) as PaymentType[]).map((p) => (
              <option key={p} value={p}>
                {PAYMENT_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        {payment === 'TEMPO' && (
          <label className={labelCls}>
            Tempo (hari)
            <NumberInput min={0} value={tempo} onChange={(e) => setTempo(Number(e.target.value))} className={inputCls} />
          </label>
        )}
      </div>

      <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
        <div className="text-xs font-bold text-slate-700">Barang & Harga Sepakat</div>
        {lines.map((l, i) => (
          <div key={i} className="grid gap-2 rounded-lg bg-white p-2 sm:grid-cols-[2fr_0.7fr_1fr_auto]">
            <div className="flex flex-col gap-0.5">
              <select
                aria-label="Barang master"
                value={l.key}
                onChange={(e) => setLines((p) => p.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))}
                className={inputCls}
              >
                <option value="">{l.name ? `⚠ ${l.name} — pilih master` : 'Pilih barang...'}</option>
                {opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {l.hint && <span className="text-[0.625rem] text-slate-500">{l.hint}</span>}
            </div>
            <NumberInput decimals={2}
              min={0}
              aria-label="Jumlah"
              value={l.qty}
              onChange={(e) => setLines((p) => p.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))}
              className={inputCls}
            />
            <NumberInput
              min={0}
              aria-label="Harga satuan sepakat"
              value={l.price}
              onChange={(e) => setLines((p) => p.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x)))}
              className={inputCls}
            />
            <button type="button" aria-label="Hapus baris" onClick={() => setLines((p) => p.filter((_, j) => j !== i))} className="p-2 text-red-600">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setLines((p) => [...p, { key: '', name: '', qty: 1, price: 0, hint: '' }])}
          className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-control border border-dashed border-slate-400 bg-white text-xs font-bold text-slate-700"
        >
          <Plus className="h-4 w-4" /> Tambah Baris
        </button>
        <div className="flex justify-between rounded-control bg-brand px-3 py-2 text-xs font-bold text-white">
          <span>{lines.length} barang</span>
          <span>Total {formatRupiah(total)}</span>
        </div>
        <p className="text-[0.6875rem] text-slate-500">
          Jumlah material dalam Satuan Beli (Box/Sak/Pickup) sesuai Master Material; aset dalam Unit.
        </p>
      </div>
      <label className={labelCls}>
        Catatan untuk Supplier
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="rounded-control border border-slate-300 p-2.5 text-sm" />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="min-h-[44px] rounded-control border border-slate-300 px-4 text-xs font-bold">
          Batal
        </button>
        <button type="button" onClick={() => void submit()} className="min-h-[44px] rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg">
          Simpan PO (Draft)
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// TAB: DIREKTORI SUPPLIER
// ============================================================================
function SupplierTab() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [editing, setEditing] = useState<ProcSupplier | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    supplier_name: '',
    pic_name: '',
    whatsapp_phone: '',
    default_payment_type: 'TUNAI' as PaymentType,
    default_tempo_days: 0,
    bank_info: '',
    address: '',
  });
  if (!snapshot || !activeUser) return null;
  const canEdit = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);
  const isOwner = isOwnerLike(activeUser.role);

  const startEdit = (s: ProcSupplier | null) => {
    setEditing(s);
    setForm({
      supplier_name: s?.supplier_name || '',
      pic_name: s?.pic_name || '',
      whatsapp_phone: s?.whatsapp_phone || '',
      default_payment_type: s?.default_payment_type || 'TUNAI',
      default_tempo_days: s?.default_tempo_days || 0,
      bank_info: s?.bank_info || '',
      address: s?.address || '',
    });
    setOpen(true);
  };

  return (
    <div className="flex flex-col gap-4">
      {canEdit && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => startEdit(null)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg"
          >
            <Plus className="h-4 w-4" /> Tambah Supplier
          </button>
        </div>
      )}
      {open && (
        <div className="flex flex-col gap-3 rounded-card border border-amber-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">{editing ? 'Edit Supplier' : 'Tambah Supplier'}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelCls}>
              Nama Supplier *
              <input value={form.supplier_name} onChange={(e) => setForm({ ...form, supplier_name: e.target.value })} className={inputCls} />
            </label>
            <label className={labelCls}>
              Nama PIC
              <input value={form.pic_name} onChange={(e) => setForm({ ...form, pic_name: e.target.value })} className={inputCls} />
            </label>
            <label className={labelCls}>
              No. WhatsApp
              <input
                type="tel"
                value={form.whatsapp_phone}
                onChange={(e) => setForm({ ...form, whatsapp_phone: e.target.value })}
                placeholder="08xxxxxxxxxx"
                className={inputCls}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className={labelCls}>
                Pembayaran Default
                <select
                  value={form.default_payment_type}
                  onChange={(e) => setForm({ ...form, default_payment_type: e.target.value as PaymentType })}
                  className={inputCls}
                >
                  {(Object.keys(PAYMENT_LABEL) as PaymentType[]).map((p) => (
                    <option key={p} value={p}>
                      {PAYMENT_LABEL[p]}
                    </option>
                  ))}
                </select>
              </label>
              {form.default_payment_type === 'TEMPO' && (
                <label className={labelCls}>
                  Tempo (hari)
                  <NumberInput
                    min={0}
                    value={form.default_tempo_days}
                    onChange={(e) => setForm({ ...form, default_tempo_days: Number(e.target.value) })}
                    className={inputCls}
                  />
                </label>
              )}
            </div>
            <label className={labelCls}>
              Info Bank / Rekening
              <input value={form.bank_info} onChange={(e) => setForm({ ...form, bank_info: e.target.value })} className={inputCls} />
            </label>
            <label className={labelCls}>
              Alamat
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="min-h-[44px] rounded-control border border-slate-300 px-4 text-xs font-bold">
              Batal
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await saveSupplier(snapshot, { ...form, supplier_id: editing?.supplier_id });
                  notify('Supplier tersimpan.', 'success');
                  setOpen(false);
                  await reload();
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Gagal menyimpan', 'error');
                }
              }}
              className="min-h-[44px] rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg"
            >
              Simpan
            </button>
          </div>
        </div>
      )}
      {snapshot.proc_suppliers.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Belum ada supplier.</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {snapshot.proc_suppliers.map((s) => (
            <article key={s.supplier_id} className="flex flex-col gap-1.5 rounded-card border border-slate-200 bg-white p-4 text-xs shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{s.supplier_name}</h3>
                <div className="flex gap-1">
                  {canEdit && (
                    <button type="button" aria-label={`Edit ${s.supplier_name}`} onClick={() => startEdit(s)} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100">
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                  {isOwner && (
                    <button
                      type="button"
                      aria-label={`Hapus ${s.supplier_name}`}
                      onClick={async () => {
                        try {
                          await deleteSupplier(snapshot, s.supplier_id);
                          notify('Supplier dihapus.', 'success');
                          await reload();
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
                        }
                      }}
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              {s.pic_name && <div className="text-slate-600">PIC: {s.pic_name}</div>}
              {s.whatsapp_phone && <div className="text-slate-600">WA: {s.whatsapp_phone}</div>}
              <div className="text-slate-600">
                Bayar: {PAYMENT_LABEL[s.default_payment_type]}
                {s.default_payment_type === 'TEMPO' ? ` ${s.default_tempo_days} hari` : ''}
              </div>
              {s.bank_info && <div className="text-slate-600">Bank: {s.bank_info}</div>}
              {s.address && <div className="text-slate-500">{s.address}</div>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PembelianPage() {
  return (
    <Suspense fallback={null}>
      <PembelianContent />
    </Suspense>
  );
}
