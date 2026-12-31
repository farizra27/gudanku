'use client';

/**
 * Lembar RAB ala Excel (Update 5 Des 2026 — tahap 1 desain ulang menu Buat RAB).
 *
 * Satu tabel untuk seluruh RAB, kolom sama seperti file XLS estimator:
 *   No | Uraian Pekerjaan | Volume | Satuan | Harga Satuan | Total
 * Jenis baris: Bagian (A), Sub-bagian (A.1), Item, Catatan; Sub.Total dihitung otomatis.
 * Sisip di atas / di bawah, ubah jenis baris, geser (tombol & seret), duplikat, hapus.
 *
 * Tampilan "Penawaran Klien" (default) vs "Modal Internal (RAP)" dipilih dari menu hamburger:
 * kolom tetap sama, nilainya berganti (RAP + margin + laci rincian + saran pendukung).
 * Fase Gudangku ditebak otomatis dari uraian; kolom Fase hanya tampil bila diaktifkan dari menu.
 */
import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  CopyPlus,
  GripVertical,
  Heading1,
  Heading2,
  Lightbulb,
  ListPlus,
  MoreVertical,
  PencilLine,
  RotateCcw,
  Plus,
  StickyNote,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import {
  addBreakdown,
  addWorkItem,
  deleteSection,
  deleteWorkItem,
  duplicateSection,
  duplicateWorkItem,
  moveWorkItem,
  moveWorkItemTo,
  setRapMode,
  setRowType,
  changeItemUnit,
  updateWorkItem,
  type ItemPatch,
} from '@/lib/rab/rabStore';
import { COST_CATEGORY_LABEL, HIGHLIGHT_CLASS, HIGHLIGHT_LABEL, RAB_UNITS, THIN_MARGIN_PCT } from '@/lib/rab/rabDefaults';
import { isEstimate } from '@/lib/rab/rabSheetStyle';
import { normalizeWorkName, type PhaseRef, type RabTotals } from '@/lib/rab/rabCalc';
import { buildSheet, guessPhase, headingContextFor, isItemRow, isVirtualRow, ROW_TYPE_LABEL, sectionBlock, type PhaseGuessContext, type SheetRow } from '@/lib/rab/rabSheet';
import { isBudgeted } from '@/lib/rab/gudangkuRead';
import { autoVolumeFor, fmt as fmtQty, isFarOff, volumeModeOf, type AutoVolume } from '@/lib/rab/rabRooms';
import type { HighlightStatus, RabCompanionRule, RabHeader, RabRapBreakdown, RabRowType, RabWorkItem, RabWorkMaster } from '@/types/rab';
import { BreakdownDrawer } from './BreakdownDrawer';
import { SaranPanel } from './SaranPanel';
import { PriceHistoryInput } from './PriceHistoryInput';
import type { PriceHistoryRow } from '@/lib/rab/rabPriceHistory';
import { WorkNameInput } from './WorkNameInput';
import { DraftNumber, DraftText, RabModal, btnDanger, btnSecondary, pct, rp } from './RabUi';
import { toCssPx, viewportCssSize } from '@/lib/uiScale';

export type SheetView = 'RAB' | 'RAP';

const NEXT_HL: Record<HighlightStatus, HighlightStatus> = { FIX: 'PERKIRAAN', PERKIRAAN: 'CEK_HARGA', CEK_HARGA: 'FIX' };

const cell =
  'h-9 w-full rounded-control border border-transparent bg-transparent px-2 text-sm tabular-nums text-slate-900 hover:border-slate-200 focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:hover:border-transparent';

/** Enter = turun ke baris item berikutnya di kolom yang sama (seperti Excel). */
function onGridKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'Enter' || e.shiftKey) return;
  const el = e.target as HTMLElement;
  const row = Number(el.dataset.row);
  const col = el.dataset.col;
  if (!col || Number.isNaN(row)) return;
  const next = e.currentTarget.querySelector<HTMLInputElement>(`[data-row="${row + 1}"][data-col="${col}"]`);
  if (next) {
    e.preventDefault();
    setTimeout(() => {
      next.focus();
      next.select?.();
    }, 0);
  }
}

function companionFor(item: RabWorkItem, bds: RabRapBreakdown[], allItems: RabWorkItem[], rules: RabCompanionRule[]): RabCompanionRule[] {
  const text = normalizeWorkName([item.work_name, ...bds.map((b) => b.item_name)].join(' '));
  if (!text) return [];
  const present = [...bds.map((b) => ({ work_name: b.item_name } as RabWorkItem)), ...allItems];
  const seen = new Set<string>();
  return rules.filter((r) => {
    const kw = normalizeWorkName(r.trigger_keyword);
    if (!kw || !text.includes(kw)) return false;
    const k = normalizeWorkName(r.suggested_item_name);
    if (seen.has(k)) return false;
    seen.add(k);
    return !isBudgeted(r.suggested_item_name, present);
  });
}

interface MenuAction {
  key: string;
  label: string;
  icon: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  run: () => void;
}

export function SheetTable({
  header,
  rows,
  totals,
  breakdowns,
  masters,
  rules,
  phases,
  guessCtx,
  view,
  showPhase,
  readOnly,
  tabId = 'main',
  query = '',
}: {
  header: RabHeader;
  /** Baris lembar urut (judul, item, catatan). */
  rows: RabWorkItem[];
  totals: RabTotals;
  breakdowns: RabRapBreakdown[];
  masters: RabWorkMaster[];
  rules: RabCompanionRule[];
  phases: PhaseRef[];
  guessCtx: PhaseGuessContext;
  view: SheetView;
  showPhase: boolean;
  readOnly: boolean;
  /** QA 11 Des 2026: tab lembar aktif; baris baru masuk ke tab ini. */
  tabId?: string;
  /** QA 11 Des 2026: kata kunci search bar (filter item & catatan). */
  query?: string;
}) {
  const { activeUser } = useAppData();
  const { run } = useRabData();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({});
  const [menuFor, setMenuForRaw] = useState<string | null>(null);
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);
  const setMenuFor = (id: string | null, rect?: DOMRect) => {
    setMenuForRaw(id);
    setMenuRect(id ? rect || null : null);
  };
  React.useEffect(() => {
    if (!menuFor) return;
    const close = () => setMenuFor(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const onScroll = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t && typeof t.closest === 'function' && t.closest('[data-row-card]')) return;
      close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [menuFor]);
  /** Baris yang sedang dibuka kartu menunya disorot. */
  const hl = (id: string) => (menuFor === id ? 'relative z-[1] bg-primary/10 outline outline-2 -outline-offset-2 outline-primary' : '');
  /** Judul Bagian yang akan dihapus beserta isinya (menunggu konfirmasi). */
  const [delHead, setDelHead] = useState<RabWorkItem | null>(null);
  const [saran, setSaran] = useState<Record<string, boolean>>({});
  const toggleSaran = (id: string) => setSaran((o) => ({ ...o, [id]: !o[id] }));
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; place: 'before' | 'after' } | null>(null);

  const sheet = useMemo(() => buildSheet(rows, totals), [rows, totals]);
  const itemRows = useMemo(() => rows.filter(isItemRow), [rows]);
  const bdByItem = useMemo(() => {
    const m = new Map<string, RabRapBreakdown[]>();
    breakdowns.forEach((b) => m.set(b.work_item_id, [...(m.get(b.work_item_id) || []), b]));
    return m;
  }, [breakdowns]);
  const phaseName = useMemo(() => new Map(phases.map((p) => [p.id, p.name])), [phases]);
  const isRap = view === 'RAP';
  /** Volume hitungan Ruangan & Ukuran per baris item (null = tidak dihitung otomatis). */
  const autoById = useMemo(() => {
    const m = new Map<string, AutoVolume>();
    if (!header.site) return m;
    for (const it of rows) {
      if (!isItemRow(it)) continue;
      const a = autoVolumeFor(it, headingContextFor(rows, it.id), header.site);
      if (a) m.set(it.id, a);
    }
    return m;
  }, [rows, header.site]);
  const rowIndex = (id: string) => rows.findIndex((r) => r.id === id);

  const patch = (id: string, p: ItemPatch) => void run(() => updateWorkItem(activeUser, id, p));

  /** Satuan diganti: volume & harga satuan ikut dikonversi. */
  const changeUnit = (item: RabWorkItem, unit: string) => void run(() => changeItemUnit(activeUser, item.id, unit), (msg) => msg);
  const pickPrice = (item: RabWorkItem, r: PriceHistoryRow) => {
    if (r.other) void run(() => changeItemUnit(activeUser, item.id, r.unit, { price: r.price, source: r.source }), (msg) => msg);
    else patch(item.id, { unit_price_rab: r.price, price_source: r.source });
  };
  /** Asal harga dari RAB lama, di bawah harganya. */
  const PriceSource = ({ item }: { item: RabWorkItem }) =>
    item.price_source ? (
      <div className="truncate px-1 text-right text-[0.6875rem] text-slate-500" title={`Harga dari RAB lama: ${item.price_source}`} data-testid="price-source">
        {item.price_source}
      </div>
    ) : null;

  /** Ketik volume = ✎ manual (terkunci), kecuali sama persis dengan hitungan ruangan. */
  const commitVolume = (item: RabWorkItem, v: number) => {
    const auto = autoById.get(item.id);
    patch(item.id, { volume: v, volume_mode: auto && Math.abs(auto.value - v) < 0.005 ? 'AUTO' : 'MANUAL' });
  };

  /** Sel volume dengan penanda ⚡ (otomatis dari ruangan) / ✎ (ditimpa manual). */
  const volumeCell = (item: RabWorkItem, cls: string, extra: Record<string, unknown> = {}) => {
    const auto = autoById.get(item.id);
    const mode = volumeModeOf(item);
    const far = !!auto && mode === 'MANUAL' && isFarOff(Number(item.volume), auto.value);
    const baseTitle = auto
      ? mode === 'AUTO'
        ? `⚡ Otomatis dari Ruangan & Ukuran. ${auto.explain}`
        : `✎ Ditimpa manual. Hitungan ruangan: ${fmtQty(auto.value)} (${auto.explain}). Kembalikan lewat menu baris.`
      : undefined;
    // DWG Notulen 01 T2: perbandingan volume lama → baru + rumus asal (audit trail).
    const updatedNote =
      item.is_volume_updated && item.previous_volume != null ? `Volume Diperbarui: ${fmtQty(Number(item.previous_volume))} ${item.unit} → ${fmtQty(Number(item.volume))} ${item.unit}` : null;
    const formula = item.volume_formula_text ? `Rumus: ${item.volume_formula_text}` : null;
    const title = [updatedNote, baseTitle, formula && !(baseTitle && baseTitle.includes(item.volume_formula_text || '')) ? formula : null].filter(Boolean).join('\n') || undefined;
    return (
      <div className={`relative ${far || item.is_volume_updated ? 'rounded-control bg-amber-100' : ''}`} title={title} data-volume-updated={item.is_volume_updated ? '1' : undefined}>
        {auto && (
          <span
            className={`pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 ${mode === 'AUTO' ? 'text-amber-500' : far ? 'text-amber-700' : 'text-slate-400'}`}
            aria-hidden
          >
            {mode === 'AUTO' ? <Zap className="h-3.5 w-3.5" /> : <PencilLine className="h-3.5 w-3.5" />}
          </span>
        )}
        <DraftNumber
          value={item.volume}
          decimals={2}
          disabled={readOnly}
          aria-label={auto ? `Volume (${mode === 'AUTO' ? 'otomatis' : 'manual'})` : 'Volume'}
          onCommit={(v) => commitVolume(item, v)}
          className={`${cls} text-right ${auto ? 'pl-6' : ''}`}
          {...extra}
        />
      </div>
    );
  };

  /** Simpan uraian + tebak fase Gudangku (kecuali fase sudah dipilih manual). */
  const commitName = (item: RabWorkItem, name: string, extra: ItemPatch = {}) => {
    const p: ItemPatch = { work_name: name, ...extra };
    if (isItemRow(item) && !item.phase_manual) {
      p.progress_master_id = guessPhase(name, headingContextFor(rows, item.id), guessCtx);
    }
    patch(item.id, p);
  };

  const insert = (opts: { anchor?: RabWorkItem; place?: 'above' | 'below'; rowType?: RabRowType }) =>
    void run(() =>
      addWorkItem(activeUser, {
        rabId: header.id,
        phaseId: null,
        rowType: opts.rowType || 'ITEM',
        afterItemId: opts.anchor && opts.place !== 'above' ? opts.anchor.id : null,
        beforeItemId: opts.anchor && opts.place === 'above' ? opts.anchor.id : null,
        values: { tab_id: tabId === 'main' ? null : tabId },
      })
    );

  const companionAdd = (item: RabWorkItem, r: RabCompanionRule) => {
    if (item.rap_mode === 'RINCI') {
      void run(
        () =>
          addBreakdown(activeUser, item.id, {
            cost_category: r.suggested_category,
            item_name: r.suggested_item_name,
            qty: r.suggested_unit === item.unit ? item.volume : 1,
            unit: r.suggested_unit || item.unit,
            unit_price_rap: 0,
          }),
        `Saran "${r.suggested_item_name}" ditambahkan ke rincian modal.`
      );
    } else {
      void run(async () => {
        await setRapMode(activeUser, item.id, 'RINCI');
        await addBreakdown(activeUser, item.id, {
          cost_category: r.suggested_category,
          item_name: r.suggested_item_name,
          qty: r.suggested_unit === item.unit ? item.volume : 1,
          unit: r.suggested_unit || item.unit,
          unit_price_rap: 0,
        });
      }, `Saran "${r.suggested_item_name}" ditambahkan ke rincian modal (Mode Rinci).`);
      setOpen((o) => ({ ...o, [item.id]: true }));
    }
  };

  const menuActions = (item: RabWorkItem): MenuAction[] => {
    const idx = rowIndex(item.id);
    const kind = item.row_type || 'ITEM';
    const heading = kind === 'BAGIAN' || kind === 'SUB';
    const acts: MenuAction[] = [
      { key: 'ia', label: 'Sisip baris di atas', icon: <ArrowUp />, run: () => insert({ anchor: item, place: 'above' }) },
      { key: 'ib', label: 'Sisip baris di bawah', icon: <ListPlus />, run: () => insert({ anchor: item, place: 'below' }) },
      { key: 'ba', label: 'Sisip Bagian di atas', icon: <Heading1 />, run: () => insert({ anchor: item, place: 'above', rowType: 'BAGIAN' }) },
      { key: 'sa', label: 'Sisip Sub-bagian di atas', icon: <Heading2 />, run: () => insert({ anchor: item, place: 'above', rowType: 'SUB' }) },
      { key: 'nb', label: 'Sisip Catatan di bawah', icon: <StickyNote />, run: () => insert({ anchor: item, place: 'below', rowType: 'CATATAN' }) },
    ];
    if (kind === 'ITEM') {
      acts.unshift({ key: 'sr', label: saran[item.id] ? 'Tutup saran material & upah' : 'Lihat saran material & upah', icon: <Lightbulb />, run: () => toggleSaran(item.id) });
    }
    const auto = autoById.get(item.id);
    if (kind === 'ITEM' && auto && volumeModeOf(item) === 'MANUAL') {
      acts.unshift({
        key: 'rv',
        label: `Kembalikan volume otomatis (${fmtQty(auto.value)})`,
        icon: <RotateCcw />,
        run: () => patch(item.id, { volume: auto.value, volume_mode: 'AUTO' }),
      });
    }
    (['ITEM', 'BAGIAN', 'SUB', 'CATATAN'] as RabRowType[])
      .filter((t) => t !== kind)
      .forEach((t) => acts.push({ key: `t-${t}`, label: `Jadikan ${ROW_TYPE_LABEL[t]}`, icon: <ChevronRight />, run: () => void run(() => setRowType(activeUser, item.id, t)) }));
    acts.push(
      { key: 'up', label: 'Geser ke atas', icon: <ArrowUp />, disabled: idx <= 0, run: () => void run(() => moveWorkItem(activeUser, item.id, -1)) },
      { key: 'dn', label: 'Geser ke bawah', icon: <ArrowDown />, disabled: idx >= rows.length - 1, run: () => void run(() => moveWorkItem(activeUser, item.id, 1)) },
      heading
        ? { key: 'dup', label: 'Duplikat beserta isinya', icon: <CopyPlus />, run: () => void run(() => duplicateSection(activeUser, item.id), 'Bagian diduplikat beserta isinya.') }
        : { key: 'dup', label: 'Duplikat baris', icon: <Copy />, run: () => void run(() => duplicateWorkItem(activeUser, item.id)) },
      ...(heading ? [{ key: 'dels', label: `Hapus ${ROW_TYPE_LABEL[kind]} beserta isinya`, icon: <Trash2 />, danger: true, run: () => setDelHead(item) }] : []),
      { key: 'del', label: heading ? 'Hapus judulnya saja' : 'Hapus baris', icon: <Trash2 />, danger: true, run: () => void run(() => deleteWorkItem(activeUser, item.id), 'Baris dihapus.') }
    );
    return acts;
  };

  const RowMenu = ({ item }: { item: RabWorkItem }) => {
    if (readOnly || isVirtualRow(item.id)) return null;
    const isOpen = menuFor === item.id;
    return (
      <div className="flex justify-end">
        <button
          type="button"
          aria-label="Menu baris"
          aria-expanded={isOpen}
          aria-haspopup="menu"
          className={`grid h-8 w-8 place-items-center rounded-control hover:bg-slate-100 hover:text-slate-800 ${isOpen ? 'bg-primary text-primary-fg' : 'text-slate-500'}`}
          onClick={(e) => (isOpen ? setMenuFor(null) : setMenuFor(item.id, e.currentTarget.getBoundingClientRect()))}
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </div>
    );
  };

  /** Kartu menu melayang (rich floating card) untuk baris yang dipilih. */
  const RowCard = () => {
    const item = menuFor ? rows.find((r) => r.id === menuFor) : null;
    if (!item || !menuRect) return null;
    // Skala UI: menuRect dalam piksel layar → piksel CSS
    const mr = { top: toCssPx(menuRect.top), bottom: toCssPx(menuRect.bottom), right: toCssPx(menuRect.right) };
    const sr = sheet.find((x) => x.item?.id === item.id);
    const kind = (item.row_type || 'ITEM') as RabRowType;
    const acts = new Map(menuActions(item).map((a) => [a.key, a]));
    const c = totals.byId.get(item.id);
    const W = 340;
    const { w: vw, h: vh } = viewportCssSize();
    const left = Math.max(8, Math.min(mr.right - W, vw - W - 8));
    const below = vh - mr.bottom > 420 || mr.top < 420;
    const style: React.CSSProperties = below ? { left, top: mr.bottom + 6, width: W } : { left, bottom: vh - mr.top + 6, width: W };
    const btn = (key: string, extra = '') => {
      const a = acts.get(key);
      if (!a) return null;
      return (
        <button
          key={a.key}
          type="button"
          role="menuitem"
          disabled={a.disabled}
          onClick={() => {
            setMenuFor(null);
            a.run();
          }}
          className={`flex min-h-[40px] w-full items-center gap-2 rounded-control px-2.5 text-left text-sm disabled:opacity-40 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 ${
            a.danger ? 'text-red-700 hover:bg-red-50' : 'text-slate-800 hover:bg-slate-100'
          } ${extra}`}
        >
          {a.icon}
          <span className="min-w-0">{a.label}</span>
        </button>
      );
    };
    const section = (title: string, body: React.ReactNode) => (
      <div className="flex flex-col gap-0.5 border-t border-slate-100 px-2 py-2">
        <div className="px-1 pb-0.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">{title}</div>
        {body}
      </div>
    );
    return (
      <>
        <button type="button" aria-label="Tutup menu" className="fixed inset-0 z-40 cursor-default bg-slate-900/5" onClick={() => setMenuFor(null)} />
        <div role="menu" data-row-card aria-label={`Menu baris ${sr?.no || ''}`} style={style} className="fixed z-50 flex max-h-[80vh] flex-col overflow-y-auto rounded-card border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-start gap-2 bg-slate-50 px-3 py-2.5">
            <span className="mt-0.5 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-fg">{sr?.no || '–'}</span>
            <div className="min-w-0 flex-1">
              <div className="text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">{ROW_TYPE_LABEL[kind]}</div>
              <div className="line-clamp-2 text-sm font-semibold text-slate-900">{item.work_name || <span className="text-slate-400">(belum diisi)</span>}</div>
              {kind === 'ITEM' && c && (
                <div className="mt-0.5 text-xs tabular-nums text-slate-600">
                  {fmtQty(Number(item.volume))} {item.unit} × {rp(isRap ? item.unit_price_rap : c.unitPriceRab)} = <b>{rp(isRap ? c.totalRap : c.totalRab)}</b>
                </div>
              )}
            </div>
            <button type="button" aria-label="Tutup" className="grid h-7 w-7 place-items-center rounded-control text-slate-500 hover:bg-slate-200" onClick={() => setMenuFor(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          {(acts.has('sr') || acts.has('rv')) &&
            section(
              'Baris ini',
              <>
                {btn('rv')}
                {btn('sr')}
              </>
            )}
          {section(
            'Sisipkan',
            <div className="grid grid-cols-2 gap-0.5">
              {btn('ia')}
              {btn('ib')}
              {btn('ba')}
              {btn('sa')}
              {btn('nb')}
            </div>
          )}
          {section(
            'Jenis baris',
            <div className="flex flex-wrap gap-1 px-1">
              {(['ITEM', 'BAGIAN', 'SUB', 'CATATAN'] as RabRowType[]).map((t) =>
                t === kind ? (
                  <span key={t} className="rounded-full border border-primary bg-primary/15 px-2.5 py-1 text-xs font-semibold text-slate-900">
                    {ROW_TYPE_LABEL[t]}
                  </span>
                ) : (
                  <button
                    key={t}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuFor(null);
                      acts.get(`t-${t}`)?.run();
                    }}
                    className="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Jadikan {ROW_TYPE_LABEL[t]}
                  </button>
                )
              )}
            </div>
          )}
          {section(
            'Posisi',
            <div className="grid grid-cols-2 gap-0.5">
              {btn('up')}
              {btn('dn')}
              {btn('dup', 'col-span-2')}
            </div>
          )}
          <div className="border-t border-slate-100 px-2 py-2">{btn('dels')}{btn('del')}</div>
        </div>
      </>
    );
  };

  const StabiloDot = ({ item }: { item: RabWorkItem }) => {
    const c = HIGHLIGHT_CLASS[item.highlight_status];
    return (
      <button
        type="button"
        disabled={readOnly}
        title={`Stabilo: ${HIGHLIGHT_LABEL[item.highlight_status]} (klik untuk ganti)`}
        aria-label={`Stabilo ${HIGHLIGHT_LABEL[item.highlight_status]}. Klik untuk mengganti.`}
        onClick={() => patch(item.id, { highlight_status: NEXT_HL[item.highlight_status] })}
        className="grid h-6 w-6 place-items-center rounded-full hover:bg-white"
      >
        <span className={`h-2.5 w-2.5 rounded-full ${c.dot}`} />
      </button>
    );
  };

  const Companion = ({ item }: { item: RabWorkItem }) => {
    if (readOnly || !isRap) return null;
    const hits = companionFor(item, bdByItem.get(item.id) || [], itemRows, rules).filter((r) => !dismissed[`${item.id}|${r.id}`]);
    if (hits.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 rounded-control border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
        <Lightbulb className="h-3.5 w-3.5 shrink-0" />
        <span className="font-semibold">Saran pendukung (modal):</span>
        {hits.slice(0, 6).map((r) => (
          <span key={r.id} className="inline-flex items-center overflow-hidden rounded-full border border-amber-200 bg-white">
            <button type="button" className="inline-flex min-h-[28px] items-center gap-1 px-2 font-medium text-slate-800 hover:bg-amber-50" onClick={() => companionAdd(item, r)}>
              <Plus className="h-3 w-3" /> {r.suggested_item_name}
              <span className="text-slate-500">· {COST_CATEGORY_LABEL[r.suggested_category]}</span>
            </button>
            <button type="button" aria-label="Abaikan saran" className="grid h-7 w-7 place-items-center text-slate-400 hover:text-slate-700" onClick={() => setDismissed((d) => ({ ...d, [`${item.id}|${r.id}`]: true }))}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
    );
  };

  const PhaseCell = ({ item }: { item: RabWorkItem }) => (
    <div className="flex flex-col">
      <select
        aria-label="Fase Gudangku"
        disabled={readOnly}
        value={item.progress_master_id || ''}
        onChange={(e) => patch(item.id, { progress_master_id: e.target.value || null, phase_manual: true })}
        className="h-9 w-full rounded-control border border-slate-200 bg-white px-1.5 text-xs text-slate-800 focus:border-primary focus:outline-none"
      >
        <option value="">Lain-lain</option>
        {phases.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.floorName ? ` · ${p.floorName}` : ''}
          </option>
        ))}
      </select>
      <span className="mt-0.5 text-[0.6875rem] text-slate-500">{item.phase_manual ? 'dipilih manual' : 'otomatis'}</span>
    </div>
  );

  const nameInput = (item: RabWorkItem, itemIndex: number, cls: string) => (
    <div className="flex items-center gap-1.5">
      <div className="min-w-0 flex-1">
    <WorkNameInput
      value={item.work_name}
      masters={masters}
      disabled={readOnly}
      data-row={itemIndex}
      data-col="name"
      aria-label="Uraian pekerjaan"
      onCommitName={(v) => commitName(item, v)}
      onPick={(s, price) =>
        commitName(item, s.name, {
          unit: s.unit,
          unit_price_rab: Math.round(price),
          highlight_status: 'PERKIRAAN',
        })
      }
      className={cls}
    />
      </div>
    {isEstimate(item) && (
      <span className="shrink-0 rounded-full bg-sky-50 px-2 text-[0.6875rem] font-semibold text-sky-800" title={item.volume_formula_text || undefined} data-testid="est-mark">
        taksiran
      </span>
    )}
    </div>
  );

  // ---------- Seret & lepas ----------
  const dragProps = (item: RabWorkItem) =>
    readOnly || isVirtualRow(item.id)
      ? {}
      : {
          onDragOver: (e: React.DragEvent<HTMLElement>) => {
            if (!dragId || dragId === item.id) return;
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            setDropAt({ id: item.id, place: e.clientY < r.top + r.height / 2 ? 'before' : 'after' });
          },
          onDrop: (e: React.DragEvent<HTMLElement>) => {
            e.preventDefault();
            if (dragId && dropAt && dragId !== dropAt.id) void run(() => moveWorkItemTo(activeUser, dragId, dropAt.id, dropAt.place));
            setDragId(null);
            setDropAt(null);
          },
        };
  const dropCls = (id: string) =>
    dropAt?.id === id ? (dropAt.place === 'before' ? '[box-shadow:inset_0_3px_0_0_#2563eb]' : '[box-shadow:inset_0_-3px_0_0_#2563eb]') : '';
  const Handle = ({ item }: { item: RabWorkItem }) =>
    readOnly || isVirtualRow(item.id) ? null : (
      <span
        draggable
        title="Seret untuk memindah baris"
        aria-label="Seret untuk memindah baris"
        onDragStart={(e) => {
          setDragId(item.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', item.id);
        }}
        onDragEnd={() => {
          setDragId(null);
          setDropAt(null);
        }}
        className="grid h-7 w-5 cursor-grab place-items-center text-slate-300 hover:text-slate-600 active:cursor-grabbing"
      >
        <GripVertical className="h-4 w-4" />
      </span>
    );

  const colCount = 7 + (isRap ? 1 : 0) + (showPhase ? 1 : 0);

  // ---------- Baris laptop ----------
  const renderDesktop = (r: SheetRow) => {
    if (r.kind === 'SUBTOTAL') {
      return (
        <tr key={r.key} className="border-b border-slate-200 bg-slate-50 text-sm font-semibold">
          <td />
          <td className="px-2 py-1.5 text-right text-slate-600" colSpan={4}>
            {r.label}
          </td>
          <td className="px-2 py-1.5 text-right tabular-nums text-slate-900">{rp(isRap ? r.rap : r.rab)}</td>
          {isRap && <td className="px-2 py-1.5 text-right tabular-nums text-emerald-700">{rp(r.rab - r.rap)}</td>}
          {showPhase && <td />}
          <td />
        </tr>
      );
    }
    const item = r.item!;
    if (r.kind === 'BAGIAN' || r.kind === 'SUB' || r.kind === 'CATATAN') {
      const big = r.kind === 'BAGIAN';
      const note = r.kind === 'CATATAN';
      return (
        <tr key={r.key} data-live-row={item.id} className={`border-b border-slate-100 ${big ? 'bg-slate-100/70' : ''} ${dropCls(item.id)} ${hl(item.id)}`} {...dragProps(item)}>
          <td className="px-1 py-1">
            <div className="flex items-center gap-0.5">
              {Handle({ item })}
              <span className={`min-w-[2.25rem] text-center text-xs ${big ? 'font-bold text-slate-900' : 'font-semibold text-slate-600'}`}>{r.no}</span>
            </div>
          </td>
          <td className="px-1 py-1" colSpan={5 + (isRap ? 1 : 0)}>
            <DraftText
              value={item.work_name}
              disabled={readOnly}
              placeholder={big ? 'Judul Bagian, mis. PEKERJAAN PERSIAPAN' : note ? 'Catatan, mis. (Kusen disediakan Pemilik)' : 'Judul Sub-bagian, mis. Pekerjaan Galian dan Pondasi'}
              aria-label={ROW_TYPE_LABEL[r.kind]}
              onCommit={(v) => patch(item.id, { work_name: v })}
              className={`${cell} ${big ? 'font-bold uppercase tracking-wide' : note ? 'italic text-slate-600' : 'font-semibold'}`}
            />
          </td>
          {showPhase && <td />}
          <td className="px-1 py-1">{RowMenu({ item })}</td>
        </tr>
      );
    }
    // ITEM
    const c = totals.byId.get(item.id);
    const bds = bdByItem.get(item.id) || [];
    const isOpen = isRap && item.rap_mode === 'RINCI' && open[item.id];
    const thin = c && c.totalRab > 0 && c.marginPct < THIN_MARGIN_PCT;
    const showSaran = !!saran[item.id] && !readOnly;
    const extra = showSaran || (isRap && (isOpen || companionFor(item, bds, itemRows, rules).length > 0));
    return (
      <React.Fragment key={r.key}>
        <tr data-live-row={item.id} className={`border-b border-slate-100 align-top ${HIGHLIGHT_CLASS[item.highlight_status].row} ${dropCls(item.id)} ${hl(item.id)}`} {...dragProps(item)}>
          <td className="px-1 py-1">
            <div className="flex items-center gap-0.5">
              {Handle({ item })}
              <span className="min-w-[1.5rem] text-center text-xs font-semibold text-slate-500">{r.no}</span>
              {StabiloDot({ item })}
            </div>
          </td>
          <td className="px-1 py-1">{nameInput(item, r.itemIndex, cell.replace('tabular-nums', ''))}</td>
          <td className="px-1 py-1">
            {volumeCell(item, cell, { 'data-row': r.itemIndex, 'data-col': 'vol' })}
          </td>
          <td className="px-1 py-1">
            <DraftText value={item.unit} disabled={readOnly} list="rab-units" data-row={r.itemIndex} data-col="unit" aria-label="Satuan" onCommit={(v) => changeUnit(item, v || 'ls')} className={cell} />
          </td>
          <td className="px-1 py-1">
            {!isRap ? (
              <>
                <PriceHistoryInput work={item.work_name} unit={item.unit} rabId={header.id} value={item.unit_price_rab} disabled={readOnly} data-row={r.itemIndex} data-col="price" aria-label="Harga Satuan" onCommit={(v) => patch(item.id, { unit_price_rab: v })} onPick={(r) => pickPrice(item, r)} source={item.price_source} className={`${cell} text-right`} />
                {PriceSource({ item })}
                {c?.discounted && <div className="text-right text-xs font-semibold text-sky-700">Cara A: {rp(c.unitPriceRab)}</div>}
              </>
            ) : (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={readOnly}
                  title={item.rap_mode === 'CEPAT' ? 'Mode Cepat: ketik harga modal langsung. Klik untuk Mode Rinci.' : 'Mode Rinci: harga dari laci rincian. Klik untuk Mode Cepat.'}
                  onClick={() => {
                    const m = item.rap_mode === 'CEPAT' ? 'RINCI' : 'CEPAT';
                    void run(() => setRapMode(activeUser, item.id, m));
                    if (m === 'RINCI') setOpen((o) => ({ ...o, [item.id]: true }));
                  }}
                  className="h-7 shrink-0 rounded-full border border-violet-200 bg-violet-50 px-2 text-[0.6875rem] font-semibold text-violet-800"
                >
                  {item.rap_mode === 'CEPAT' ? 'Cepat' : 'Rinci'}
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label="Lihat saran"
                    title="Lihat saran material, alat & upah"
                    aria-pressed={!!saran[item.id]}
                    onClick={() => toggleSaran(item.id)}
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border ${saran[item.id] ? 'border-amber-400 bg-amber-100 text-amber-800' : 'border-amber-200 bg-white text-amber-600 hover:bg-amber-50'}`}
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                  </button>
                )}
                {item.rap_mode === 'CEPAT' ? (
                  <DraftNumber value={item.unit_price_rap} disabled={readOnly} data-row={r.itemIndex} data-col="price" aria-label="Harga Satuan Modal" onCommit={(v) => patch(item.id, { unit_price_rap: v })} className={`${cell} text-right`} />
                ) : (
                  <button
                    type="button"
                    onClick={() => setOpen((o) => ({ ...o, [item.id]: !o[item.id] }))}
                    className="flex h-9 w-full items-center justify-between gap-1 rounded-control border border-violet-200 bg-white px-2 text-sm font-semibold tabular-nums text-violet-800"
                  >
                    {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    {rp(item.unit_price_rap)}
                  </button>
                )}
              </div>
            )}
          </td>
          <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-slate-900">{rp(isRap ? c?.totalRap || 0 : c?.totalRab || 0)}</td>
          {isRap && (
            <td className={`px-2 py-1.5 text-right tabular-nums ${c && c.margin < 0 ? 'text-red-700' : thin ? 'text-amber-700' : 'text-emerald-700'}`}>
              <div className="font-semibold">{rp(c?.margin || 0)}</div>
              <div className="text-xs">{pct(c?.marginPct || 0)}</div>
            </td>
          )}
          {showPhase && <td className="px-1 py-1">{PhaseCell({ item })}</td>}
          <td className="px-1 py-1">{RowMenu({ item })}</td>
        </tr>
        {extra && (
          <tr className="border-b border-slate-100">
            <td />
            <td colSpan={colCount - 1} className="px-2 pb-3 pt-1">
              <div className="flex flex-col gap-2">
                {Companion({ item })}
                {showSaran && <SaranPanel item={item} breakdowns={bds} readOnly={readOnly} onUsed={() => setOpen((o) => ({ ...o, [item.id]: true }))} onClose={() => toggleSaran(item.id)} />}
                {isOpen && <BreakdownDrawer item={item} breakdowns={bds} readOnly={readOnly} />}
              </div>
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  };

  // ---------- Kartu HP / tablet ----------
  const renderMobile = (r: SheetRow) => {
    if (r.kind === 'SUBTOTAL') {
      return (
        <div key={r.key} className="flex items-center justify-between rounded-control bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">
          <span>{r.label}</span>
          <span className="tabular-nums text-slate-900">{rp(isRap ? r.rap : r.rab)}</span>
        </div>
      );
    }
    const item = r.item!;
    if (r.kind !== 'ITEM') {
      const big = r.kind === 'BAGIAN';
      return (
        <div key={r.key} data-live-row={item.id} className={`flex items-center gap-2 rounded-control ${big ? 'mt-2 bg-slate-100 px-2 py-1' : 'px-1'} ${hl(item.id)}`}>
          <span className={`w-8 shrink-0 text-center text-xs ${big ? 'font-bold' : 'font-semibold text-slate-600'}`}>{r.no}</span>
          <DraftText
            value={item.work_name}
            disabled={readOnly}
            placeholder={ROW_TYPE_LABEL[r.kind]}
            aria-label={ROW_TYPE_LABEL[r.kind]}
            onCommit={(v) => patch(item.id, { work_name: v })}
            className={`${cell} h-11 ${big ? 'font-bold uppercase' : r.kind === 'CATATAN' ? 'italic text-slate-600' : 'font-semibold'}`}
          />
          {RowMenu({ item })}
        </div>
      );
    }
    const c = totals.byId.get(item.id);
    const bds = bdByItem.get(item.id) || [];
    const isOpen = isRap && item.rap_mode === 'RINCI' && open[item.id];
    const inputCls = 'h-11 w-full rounded-control border border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none';
    return (
      <div key={r.key} data-live-row={item.id} className={`flex flex-col gap-2 rounded-card border border-slate-200 p-3 shadow-sm ${HIGHLIGHT_CLASS[item.highlight_status].row} ${hl(item.id)}`}>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">{r.no}</span>
          {StabiloDot({ item })}
          <div className="min-w-0 flex-1">{nameInput(item, r.itemIndex, inputCls)}</div>
          {RowMenu({ item })}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            Volume
            {volumeCell(item, inputCls)}
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            Satuan
            <DraftText value={item.unit} disabled={readOnly} list="rab-units" onCommit={(v) => changeUnit(item, v || 'ls')} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            {isRap ? 'Harga Modal' : 'Harga Satuan'}
            {!isRap ? (
              <PriceHistoryInput work={item.work_name} unit={item.unit} rabId={header.id} value={item.unit_price_rab} disabled={readOnly} onCommit={(v) => patch(item.id, { unit_price_rab: v })} onPick={(r) => pickPrice(item, r)} source={item.price_source} className={`${inputCls} text-right`} />
            ) : item.rap_mode === 'CEPAT' ? (
              <DraftNumber
                value={item.unit_price_rap}
                disabled={readOnly}
                onCommit={(v) => patch(item.id, { unit_price_rap: v })}
                className={`${inputCls} text-right`}
              />
            ) : (
              <button type="button" onClick={() => setOpen((o) => ({ ...o, [item.id]: !o[item.id] }))} className="flex h-11 items-center justify-between rounded-control border border-violet-200 bg-white px-2 text-sm text-violet-800">
                {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />} {rp(item.unit_price_rap)}
              </button>
            )}
          </label>
        </div>
        {!isRap && PriceSource({ item })}
        <div className="flex items-center justify-between text-sm">
          <span className="text-xs font-semibold text-slate-600">Total</span>
          <span className="font-semibold tabular-nums text-slate-900">{rp(isRap ? c?.totalRap || 0 : c?.totalRab || 0)}</span>
        </div>
        {isRap && (
          <div className={`flex items-center justify-between text-sm ${c && c.margin < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            <span className="text-xs font-semibold text-slate-600">Margin</span>
            <span className="font-semibold tabular-nums">
              {rp(c?.margin || 0)} · {pct(c?.marginPct || 0)}
            </span>
          </div>
        )}
        {showPhase && PhaseCell({ item })}
        {Companion({ item })}
        {saran[item.id] && !readOnly && <SaranPanel item={item} breakdowns={bds} readOnly={readOnly} onUsed={() => setOpen((o) => ({ ...o, [item.id]: true }))} onClose={() => toggleSaran(item.id)} />}
        {isOpen && <BreakdownDrawer item={item} breakdowns={bds} readOnly={readOnly} />}
      </div>
    );
  };

  // QA 11 Des 2026: satu tabel per Bagian (H1). Baris sebelum Bagian pertama = tabel tanpa judul.
  const qTokens = normalizeWorkName(query).split(' ').filter(Boolean);
  const hit = (t: string) => {
    if (!qTokens.length) return true;
    const n = normalizeWorkName(t);
    return qTokens.every((x) => n.includes(x));
  };
  const groups = useMemo(() => {
    const out: { key: string; rows: SheetRow[] }[] = [];
    for (const r of sheet) {
      if (r.kind === 'BAGIAN' || out.length === 0) out.push({ key: r.kind === 'BAGIAN' ? r.key : 'lead', rows: [] });
      out[out.length - 1].rows.push(r);
    }
    if (!qTokens.length) return out;
    // Cari: tampilkan item/catatan yang cocok + judul Bagian/Sub di atasnya; Bagian yang judulnya cocok tampil utuh
    return out
      .map((g) => {
        const head = g.rows[0];
        if (head.kind === 'BAGIAN' && hit(head.item?.work_name || '')) return g;
        const keep: SheetRow[] = [];
        let pendingSub: SheetRow | null = null;
        for (const r of g.rows) {
          if (r.kind === 'BAGIAN') keep.push(r);
          else if (r.kind === 'SUB') pendingSub = hit(r.item?.work_name || '') ? (keep.push(r), null) : r;
          else if ((r.kind === 'ITEM' || r.kind === 'CATATAN') && hit(r.item?.work_name || '')) {
            if (pendingSub) keep.push(pendingSub);
            pendingSub = null;
            keep.push(r);
          }
        }
        return keep.some((r) => r.kind === 'ITEM' || r.kind === 'CATATAN' || r.kind === 'SUB') ? { ...g, rows: keep } : null;
      })
      .filter((g): g is { key: string; rows: SheetRow[] } => g !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, query]);
  const tabTotal = useMemo(
    () => itemRows.reduce((acc, it) => {
      const c = totals.byId.get(it.id);
      return { rab: acc.rab + (c?.totalRab || 0), rap: acc.rap + (c?.totalRap || 0) };
    }, { rab: 0, rap: 0 }),
    [itemRows, totals]
  );

  const ADD_KINDS: [RabRowType, string, React.ReactNode][] = [
    ['BAGIAN', 'Bagian Pekerjaan', <Heading1 key="b" className="h-4 w-4" />],
    ['ITEM', 'Item Pekerjaan', <Plus key="i" className="h-4 w-4" />],
    ['SUB', 'Sub-pekerjaan', <Heading2 key="s" className="h-4 w-4" />],
    ['CATATAN', 'Catatan', <StickyNote key="c" className="h-4 w-4" />],
  ];
  /** Tombol tambah per tabel: baris baru ditaruh di akhir tabel (Bagian baru = tabel baru di bawahnya). */
  const groupButtons = (g: { rows: SheetRow[] }) => {
    if (readOnly || qTokens.length) return null;
    const last = [...g.rows].reverse().find((r) => r.item && !isVirtualRow(r.item.id))?.item;
    return (
      <div className="flex flex-wrap gap-2 border-t border-slate-100 px-3 py-2.5" data-testid="group-buttons">
        {ADD_KINDS.map(([t, label, icon]) => (
          <button
            key={t}
            type="button"
            onClick={() => insert(last ? { anchor: last, place: 'below', rowType: t } : { rowType: t })}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-control border-[1.5px] border-dashed border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {t === 'CATATAN' ? icon : <Plus className="h-3.5 w-3.5" />} {t === 'CATATAN' ? label : label}
          </button>
        ))}
      </div>
    );
  };
  const addButtons = !readOnly && (
    <div className="flex flex-wrap gap-2">
      {ADD_KINDS.map(([t, label, icon]) => (
        <button
          key={t}
          type="button"
          onClick={() => insert({ rowType: t })}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-control border-[1.5px] border-dashed border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          {icon} {t === 'CATATAN' ? label : `+${label}`}
        </button>
      ))}
    </div>
  );

  const empty = rows.length === 0;
  const thead = (
    <thead className="text-xs font-semibold text-slate-600">
      <tr className={isRap ? 'bg-violet-50 text-violet-800' : 'bg-slate-50'}>
        <th className="w-24 border-b border-slate-200 px-2 py-2 text-left">No</th>
        <th className="min-w-[260px] border-b border-slate-200 px-2 py-2 text-left">Uraian Pekerjaan</th>
        <th className="w-28 border-b border-slate-200 px-2 py-2 text-right">Volume</th>
        <th className="w-20 border-b border-slate-200 px-2 py-2 text-left">Satuan</th>
        <th className="w-52 border-b border-slate-200 px-2 py-2 text-right">{isRap ? 'Harga Satuan Modal' : 'Harga Satuan'}</th>
        <th className="w-40 border-b border-slate-200 px-2 py-2 text-right">{isRap ? 'Total Modal' : 'Total'}</th>
        {isRap && <th className="w-32 border-b border-slate-200 px-2 py-2 text-right">Margin</th>}
        {showPhase && <th className="w-44 border-b border-slate-200 px-2 py-2 text-left">Fase Gudangku</th>}
        <th className="w-10 border-b border-slate-200" aria-label="Menu baris" />
      </tr>
    </thead>
  );

  return (
    <div className="flex flex-col gap-3" onKeyDown={onGridKeyDown}>
      {empty && (
        <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
          <span>
            Tab ini masih kosong. Mulai dengan <b>+Bagian Pekerjaan</b> (mis. PEKERJAAN PERSIAPAN), lalu <b>+Item Pekerjaan</b>.
          </span>
          {addButtons}
        </div>
      )}
      {!empty && qTokens.length > 0 && groups.length === 0 && (
        <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Tidak ada baris yang cocok dengan &quot;{query}&quot;.</p>
      )}

      {/* Laptop: satu tabel per Bagian */}
      {groups.map((g) => (
        <div key={g.key} data-testid="sheet-group" className="hidden overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm lg:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-sm">
              {thead}
              <tbody>{g.rows.filter((r) => !(qTokens.length && r.kind === 'SUBTOTAL')).map(renderDesktop)}</tbody>
            </table>
          </div>
          {groupButtons(g)}
        </div>
      ))}

      {/* HP / tablet: kartu per Bagian */}
      {groups.map((g) => (
        <div key={`m-${g.key}`} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-2 shadow-sm lg:hidden">
          {g.rows.filter((r) => !(qTokens.length && r.kind === 'SUBTOTAL')).map(renderMobile)}
          {groupButtons(g)}
        </div>
      ))}

      {!empty && !qTokens.length && (
        <div className="flex items-center justify-between rounded-card border-2 border-slate-300 bg-white px-4 py-2.5 text-sm font-bold">
          <span>Jumlah {isRap ? 'Modal' : ''}</span>
          <span className="tabular-nums">{rp(isRap ? tabTotal.rap : tabTotal.rab)}</span>
        </div>
      )}

      {RowCard()}

      {delHead && (() => {
        const block = sectionBlock(rows, delHead.id);
        const its = block.filter(isItemRow);
        const priced = its.filter((i) => Number(i.unit_price_rab) > 0 || Number(i.unit_price_rap) > 0).length;
        const sum = its.reduce((a, i) => a + Number(i.volume) * Number(i.unit_price_rab), 0);
        const what = ROW_TYPE_LABEL[delHead.row_type || 'BAGIAN'];
        return (
          <RabModal
            size="sm"
            title={`Hapus ${what} beserta isinya?`}
            subtitle={delHead.work_name}
            onClose={() => setDelHead(null)}
            footer={
              <>
                <button type="button" className={btnSecondary} onClick={() => setDelHead(null)}>
                  Batal
                </button>
                <button
                  type="button"
                  className={btnDanger}
                  data-testid="delete-section-ok"
                  onClick={() => {
                    setDelHead(null);
                    void run(() => deleteSection(activeUser, delHead.id), `${what} "${delHead.work_name}" dan ${its.length} pekerjaan dihapus.`);
                  }}
                >
                  <Trash2 /> Hapus {its.length} pekerjaan
                </button>
              </>
            }
          >
            <ul className="flex flex-col gap-1 text-sm text-slate-700">
              {its.map((i) => (
                <li key={i.id} className="flex justify-between gap-3">
                  <span className="min-w-0">{i.work_name}</span>
                  <span className="shrink-0 tabular-nums text-slate-500">
                    {fmtQty(Number(i.volume))} {i.unit}
                  </span>
                </li>
              ))}
            </ul>
            <p className={`mt-3 rounded-control border px-3 py-2 text-xs ${priced ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
              {priced ? `${priced} pekerjaan sudah ada harganya (${rp(sum)}). Harganya ikut terhapus.` : 'Belum ada harga di Bagian ini, jadi total RAB tidak berubah.'} Tidak bisa dibatalkan setelah dihapus.
            </p>
          </RabModal>
        );
      })()}

      <datalist id="rab-units">
        {RAB_UNITS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
      {/* nama fase dipakai pembaca layar pada kolom Fase */}
      <span className="sr-only">{phaseName.size} fase Gudangku tersedia</span>
    </div>
  );
}
