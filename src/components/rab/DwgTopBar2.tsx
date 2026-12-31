'use client';

/**
 * DWG Notulen 02 · Top bar 2 Editor DWG.
 * Satu baris tab: Edit Struktur, Mode & Layer, Dimensi, Overlay, Teks & Dots. Baris ini tidak pernah turun ke baris kedua;
 * bila tidak muat, tabnya digeser ke samping. Isi tab terbuka di bawahnya sebagai kartu yang bertumpuk.
 */
import React from 'react';
import {
  Armchair,
  Brush,
  ChevronDown,
  ChevronUp,
  Columns3,
  Grid2x2,
  LayoutGrid,
  Layers,
  MessageSquarePlus,
  Eye,
  PanelBottom,
  PanelTop,
  RectangleHorizontal,
  SquareDashed,
  Ruler,
  X,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  SquareDashedMousePointer,
} from 'lucide-react';
import type { BeamFilter } from '@/lib/rab/rabStructure';
import { MEMBER } from '@/lib/rab/rabStructPlan';
import { PDF_STROKE } from '@/lib/rab/rabPdf';
import { accHidden } from '@/lib/rab/rabHide';
import { latestPatch, seenPatch } from '@/lib/patchSeen';
import { btnSecondary } from './RabUi';
import { BEAM_COLOR, DAK_COLOR, ToolMenu, type ShowExtra, type StructTool, type ToolMenuItem } from './StructureTools';

/** true bila lebar jendela ≤ px (default 1920). */
export function useMaxWidth(px = 1920): boolean {
  const [m, setM] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${px}px)`);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [px]);
  return m;
}

/** Ukuran huruf denah (persen), disimpan per perangkat. */
export function useDwgFontScale(key: 'room' | 'dot' | 'ui'): [number, (v: number) => void] {
  const k = `rabku.dwg.font.${key}`;
  const [v, setV] = React.useState(100);
  React.useEffect(() => {
    const raw = Number(window.localStorage.getItem(k));
    if (raw >= 50 && raw <= 150) setV(raw);
  }, [k]);
  const set = (n: number) => {
    const c = Math.max(50, Math.min(150, Math.round(n)));
    setV(c);
    try {
      window.localStorage.setItem(k, String(c));
    } catch {
      /* abaikan */
    }
  };
  return [v, set];
}

const chip = (on: boolean) =>
  `inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold ${
    on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
  }`;

export function Switch({ on, label, onChange, testId, title, row }: { on: boolean; label: string; onChange: (v: boolean) => void; testId?: string; title?: string; /** Label di kiri, saklar di kanan, selebar wadahnya. */ row?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={testId} title={title} onClick={() => onChange(!on)} className={row ? 'flex min-h-[36px] w-full flex-row-reverse items-center justify-between gap-3 text-left text-[0.8125rem] font-semibold text-slate-900' : 'inline-flex min-h-[30px] items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-700'}>
      <span className={`relative inline-block h-4 w-7 shrink-0 rounded-full transition-colors ${on ? 'bg-primary' : 'bg-slate-300'}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all ${on ? 'left-3.5' : 'left-0.5'}`} />
      </span>
      {label}
    </button>
  );
}

/** Tombol lebar di dalam kartu; aktif = hitam. */
const modeBtn = (on: boolean) =>
  `inline-flex min-h-[36px] min-w-0 items-center justify-center gap-1.5 rounded-control border px-1.5 text-xs font-semibold leading-tight ${on ? 'border-[#141414] bg-[#141414] text-[#fff] dark:border-white/30' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'}`;

/** Kartu di dalam isi tab: judul, keterangan kanan, isi, lalu baris saklar di kakinya. */
function Card({ title, info, children, foot }: { title: string; info?: string; children?: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-card border border-slate-200 bg-white shadow-sm" aria-label={title}>
      <div className="flex flex-col gap-2 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <h4 className="text-[0.6875rem] font-bold uppercase tracking-wide text-slate-600">{title}</h4>
          {info && <span className="shrink-0 text-xs text-slate-500">{info}</span>}
        </div>
        {children}
      </div>
      {foot && <div className="mt-auto rounded-b-card border-t border-slate-100 bg-slate-50 px-3 py-0.5">{foot}</div>}
    </section>
  );
}

/** Isi kartu bertumpuk; saat semua tab terbuka berjajar ke samping selama kartunya cukup lebar. */
const ROW = 'flex flex-col gap-2 group-data-[flat=true]/bar:flex-row group-data-[flat=true]/bar:flex-wrap group-data-[flat=true]/bar:gap-x-5 group-data-[flat=true]/bar:[&>*]:min-w-0 group-data-[flat=true]/bar:[&>*]:flex-[1_1_15rem]';

interface BarTab {
  id: string;
  title: string;
  icon: React.ReactNode;
  body: React.ReactNode;
  /** Isi berisi menu yang membuka daftar sendiri, jadi panelnya tidak boleh memotong. */
  free?: boolean;
  /**
   * Semua tab terbuka berdampingan: lebar awal (rem), bagian dari sisa lebar layar, dan lebar terbesar (rem) — hanya untuk
   * kartu yang isinya habis di satu baris, supaya sisa lebarnya dipakai kartu lain.
   */
  basis?: number;
  grow?: number;
  max?: number;
}

const OPEN_KEY = 'rabku.dwg.bar2.open';

/** Baris tab + panel isinya; di monitor lebar semua isi tab terbuka berdampingan. */
function BarTabs({ tabs, shut, wide, children }: { tabs: BarTab[]; wide: boolean; /** Berubah jadi true = panel ditutup (alat yang butuh seluruh kanvas dinyalakan). */ shut: boolean; children?: React.ReactNode }) {
  const [open, setOpen] = React.useState<string | null>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const strip = React.useRef<HTMLDivElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const [left, setLeft] = React.useState(0);
  const cur = tabs.find((t) => t.id === open);
  // 26 Des: bisa diciutkan kembali jadi tab; pilihannya diingat per perangkat.
  const [flat, setFlat] = React.useState(true);
  React.useEffect(() => {
    if (window.localStorage.getItem(OPEN_KEY) === '0') setFlat(false);
  }, []);
  const putFlat = (v: boolean) => {
    setFlat(v);
    setOpen(null);
    try {
      window.localStorage.setItem(OPEN_KEY, v ? '1' : '0');
    } catch {
      /* abaikan */
    }
  };
  React.useEffect(() => {
    if (shut) setOpen(null);
  }, [shut]);
  // Revisi 11 Des: klik di mana pun di luar panel (kanvas, dsb.) menutupnya.
  React.useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener('pointerdown', h, true);
    return () => window.removeEventListener('pointerdown', h, true);
  }, [open]);
  // Panel tepat di bawah tabnya, tetapi tidak keluar dari layar.
  React.useLayoutEffect(() => {
    const [r, st, p] = [root.current, strip.current, panel.current];
    const b = open ? st?.querySelector<HTMLElement>(`[data-testid="${open}"]`) : null;
    if (!r || !st || !p || !b) return;
    b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    setLeft(Math.max(0, Math.min(st.offsetLeft + b.offsetLeft - st.scrollLeft, r.clientWidth - p.offsetWidth)));
  }, [open]);
  if (wide && flat)
    return (
      <div className="flex min-w-0 flex-1 items-start gap-2" data-testid="bar2-all">
        <div className="flex min-w-0 flex-1 items-stretch gap-2">
          {tabs.map((t) => (
            <section key={t.id} className={`group/bar flex min-w-0 items-stretch gap-2 [&>*]:min-w-0 [&>*]:flex-1 ${t.id === 'bar-mode' ? '[&>*:first-child]:!flex-[0_0_21rem]' : ''}`} data-flat="true" style={{ flex: `${t.grow ?? 1} 1 ${t.basis ?? 17}rem`, maxWidth: t.max ? `${t.max}rem` : undefined }} aria-label={t.title} data-testid={t.id}>
              {t.body}
            </section>
          ))}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <button type="button" className="grid h-8 w-8 place-items-center rounded-control border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900" aria-label="Ciutkan menu" title="Ciutkan menu" onClick={() => putFlat(false)} data-testid="bar2-fold">
            <ChevronUp className="h-4 w-4" />
          </button>
          {children}
        </div>
      </div>
    );
  return (
    <div ref={root} className="relative flex min-w-0 flex-1 items-center gap-1.5">
      <div ref={strip} className="no-scrollbar relative flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-full border border-slate-200 bg-white p-0.5" data-testid="bar2-tabs">
        {tabs.map((t) => {
          const on = t.id === open;
          return (
            <div key={t.id} className="shrink-0" data-testid={t.id}>
              <button
                type="button"
                className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-semibold transition-colors [&_svg]:h-3.5 [&_svg]:w-3.5 ${on ? 'bg-[#141414] text-[#fff]' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
                aria-expanded={on}
                aria-haspopup="dialog"
                onClick={() => setOpen(on ? null : t.id)}
                data-testid={`${t.id}-toggle`}
              >
                {on ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden /> : t.icon}
                {t.title}
                <ChevronDown className={`!h-3 !w-3 opacity-60 transition-transform ${on ? 'rotate-180' : ''}`} />
              </button>
            </div>
          );
        })}
      </div>
      {children}
      {wide && (
        <button type="button" className="ml-auto inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100" onClick={() => putFlat(true)} data-testid="bar2-unfold">
          Buka semua menu <ChevronDown className="h-3.5 w-3.5" />
        </button>
      )}
      {cur && (
        <div
          ref={panel}
          key={cur.id}
          className={`absolute top-full z-40 mt-2 flex w-full max-w-[25rem] flex-col gap-2 rounded-card border border-slate-200 bg-slate-50 p-2 pt-9 shadow-lg ${cur.free ? '' : 'max-h-[70vh] overflow-y-auto'}`}
          style={{ left }}
          role="dialog"
          aria-label={cur.title}
          data-testid="bar2-panel"
        >
          <span className="absolute left-3 top-2.5 text-[0.8125rem] font-bold text-slate-900">{cur.title}</span>
          <button type="button" aria-label={`Tutup ${cur.title}`} onClick={() => setOpen(null)} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-control text-slate-500 hover:bg-slate-200 hover:text-slate-800" data-testid={`${cur.id}-close`}>
            <X className="h-3.5 w-3.5" />
          </button>
          {cur.body}
        </div>
      )}
    </div>
  );
}

export interface TopBar2Props {
  readOnly: boolean;
  floor: number;
  /** Lantai paling bawah (sloof, cakar ayam). */
  lowest: boolean;
  /** Filter balok yang ada di lantai ini (SLOOF/BALOK/RING). */
  filters: BeamFilter[];
  beamView: BeamFilter[];
  onBeamView: (v: BeamFilter[]) => void;
  extraShow: ShowExtra[];
  onExtraShow: (v: ShowExtra[]) => void;
  viewRoom: boolean;
  onViewRoom: (v: boolean) => void;
  /** 26 Des: semua elemen struktur disembunyikan (2D & 3D). */
  structHidden: boolean;
  onStructHidden: (v: boolean) => void;
  tool: StructTool;
  onTool: (t: StructTool) => void;
  /** Revisi 14 Des: tumpuan balok struktur lantai baru. */
  beamAttach?: 'SAME' | 'BELOW' | 'FREE';
  onBeamAttach?: (v: 'SAME' | 'BELOW' | 'FREE') => void;
  /** Buka tab Struktur di sidebar (ubah ukuran). */
  onEditSizes: () => void;
  /** Petunjuk klik di denah (mis. "Klik kolom di denah"). */
  onHint: (s: string) => void;
  placingNote: boolean;
  onNote: () => void;
  onRelayout: () => void;
  overlay: React.ReactNode;
  /** Overlay lantai lain sedang menyala (kartunya butuh tempat lebih lebar). */
  overlayOn?: boolean;
  /** Notulen 02 revisi: kontrol Dimensi (dipindah dari top bar 1). */
  dims: React.ReactNode;
  /** Dimensi sedang tampil (pilihannya terbuka, jadi kartunya perlu lebih lebar). */
  dimsOn?: boolean;
  fontRoom: number;
  onFontRoom: (v: number) => void;
  fontDot: number;
  onFontDot: (v: number) => void;
  /** Update 10 Des: tampilan mobile (ikon saja, bisa digulung, slider Skala UI). */
  mobile?: boolean;
  /** Edit Struktur tampil sebagai bar bawah mengambang (monitor lebar), jadi card-nya tidak ditampilkan di sini. */
  structBelow?: boolean;
  uiScale?: number;
  onUiScale?: (v: number) => void;
  /** Buka riwayat pembaruan aplikasi. */
  onPatchNote: () => void;
  style?: React.CSSProperties;
}

export interface StructMenuItem extends ToolMenuItem {
  testId: string;
  /** Fitur yang bisa menjadi ikon tombol di bar bawah; kosong = pengaturan (ukuran, tumpuan). */
  act?: 'add' | 'edit' | 'del' | 'move';
  /** Ikon bar bawah bila berbeda dari ikon menunya. */
  glyph?: string;
}

export interface StructMenu {
  label: string;
  icon: React.ReactNode;
  glyph: string;
  active: boolean;
  testId: string;
  items: StructMenuItem[];
}

export type StructMenuProps = Pick<TopBar2Props, 'lowest' | 'filters' | 'beamView' | 'extraShow' | 'tool' | 'onTool' | 'beamAttach' | 'onBeamAttach' | 'onEditSizes' | 'onHint'>;

/** Semua fitur Edit Struktur di lantai ini; dipakai card top bar 2 dan bar bawah (StructBottomBar). */
export function structMenus(p: StructMenuProps): StructMenu[] {
  const tool = p.tool;
  const toggleTool = (t: StructTool) => p.onTool(tool === t ? null : t);
  const hint = (s: string) => () => {
    p.onTool(null);
    p.onHint(s);
  };
  const hasRing = p.filters.includes('RING');
  const balokOn = p.beamView.includes('BALOK') || p.extraShow.includes('INDUK');
  const all: (StructMenu | false)[] = [
    {
      label: 'Ruangan',
      icon: <SquareDashedMousePointer />,
      glyph: 'ruangan',
      active: tool === 'addRoom' || tool === 'cut' || tool === 'dots',
      testId: 'menu-ruangan',
      items: [
        { act: 'add', label: 'Tambah Ruangan', hint: 'Klik, tarik, lepas', on: tool === 'addRoom', testId: 'tool-add-room', onClick: () => toggleTool('addRoom') },
        { act: 'edit', label: 'Edit Ruangan', hint: 'Klik ruangan di denah', on: false, testId: 'tool-edit-room', onClick: hint('Klik ruangan di denah untuk mengubahnya') },
        { act: 'edit', glyph: 'potong', label: 'Potong Garis', hint: 'Tarik garis melewati ruangan', on: tool === 'cut', testId: 'tool-cut', onClick: () => toggleTool('cut') },
        { act: 'edit', glyph: 'dots', label: 'Pilih Dots', hint: 'Geser banyak dots bersama', on: tool === 'dots', testId: 'tool-dots', onClick: () => p.onTool('dots') },
      ],
    },
    p.lowest && {
      label: 'Cakar Ayam',
      icon: <Grid2x2 />,
      glyph: 'cakar',
      active: false,
      testId: 'menu-cakar',
      items: [
        { act: 'edit', label: 'Edit posisi cakar ayam', hint: 'Klik kolom induk', on: false, testId: 'tool-cakar-pos', onClick: hint('Klik kolom induk di denah, lalu pilih posisi cakar ayam (9 titik) di panel kolom') },
        { label: 'Edit ukuran cakar ayam', hint: 'Tab Struktur', on: false, testId: 'tool-cakar-size', onClick: p.onEditSizes },
      ],
    },
    {
      label: 'Kolom',
      icon: <Columns3 />,
      glyph: 'kolom',
      active: tool === 'addKP',
      testId: 'menu-kolom',
      items: [
        { act: 'add', label: 'Tambah kolom', hint: 'Klik di dinding', on: tool === 'addKP', testId: 'tool-add-kp', onClick: () => toggleTool('addKP') },
        { act: 'edit', label: 'Edit kolom', hint: 'Klik kolom di denah', on: false, testId: 'tool-edit-col', onClick: hint('Klik kolom di denah untuk mengubahnya') },
        { act: 'del', label: 'Hapus kolom', hint: 'Klik kolom di denah', on: false, testId: 'tool-del-col', onClick: hint('Klik kolom di denah, lalu pilih Hapus') },
        { act: 'move', label: 'Geser kolom', hint: 'Drag di sepanjang dinding', on: false, testId: 'tool-move-col', onClick: hint('Drag kolom di sepanjang dinding') },
        { label: 'Edit ukuran kolom induk', hint: 'Tab Struktur', on: false, testId: 'tool-k1-size', onClick: p.onEditSizes },
        { label: 'Edit ukuran kolom praktis', hint: 'Tab Struktur', on: false, testId: 'tool-kp-size', onClick: p.onEditSizes },
      ],
    },
    p.lowest && {
      label: 'Sloof',
      icon: <Layers />,
      glyph: 'sloof',
      active: tool === 'addSloof',
      testId: 'menu-sloof',
      items: [
        { act: 'add', label: 'Tambah sloof', hint: 'Klik 2 titik', on: tool === 'addSloof', testId: 'tool-add-sloof', onClick: () => toggleTool('addSloof') },
        { act: 'edit', label: 'Edit sloof', hint: 'Klik sloof di denah', on: false, testId: 'tool-edit-sloof', onClick: () => p.onTool('sloof') },
        { act: 'del', label: 'Hapus sloof', hint: 'Klik sloof, lalu Hapus', on: false, testId: 'tool-del-sloof', onClick: () => p.onTool('sloof') },
        { label: 'Edit ukuran sloof', hint: 'Tab Struktur', on: false, testId: 'tool-sloof-size', onClick: p.onEditSizes },
      ],
    },
    (!p.lowest || p.extraShow.includes('INDUK')) && {
      label: 'Balok Struktur Lantai',
      icon: <RectangleHorizontal />,
      glyph: 'induk',
      active: tool === 'addBeamInduk' || tool === 'addBeamAnak' || tool === 'delBeam',
      testId: 'menu-balok',
      items: [
        { act: 'add', label: 'Tambah balok induk', hint: 'Klik 2 titik', on: tool === 'addBeamInduk', testId: 'tool-add-induk', onClick: () => toggleTool('addBeamInduk') },
        { act: 'add', glyph: 'anak', label: 'Tambah balok anak', hint: 'Klik 2 titik', on: tool === 'addBeamAnak', testId: 'tool-add-anak', onClick: () => toggleTool('addBeamAnak') },
        { act: 'edit', label: 'Edit balok', hint: balokOn ? 'Klik balok di denah' : 'Aktifkan filter dulu', on: false, testId: 'tool-edit-beam', onClick: hint(balokOn ? 'Klik balok di denah (asli maupun tambahan) untuk mengubah jenis, P × L × T, posisi, atau menghapus' : 'Aktifkan filter "Balok Struktur Lantai" atau "Balok Induk & Anak" di tab Mode & Layer dulu, lalu klik balok di denah') },
        { act: 'del', label: 'Hapus balok', hint: 'Klik balok', on: tool === 'delBeam', testId: 'tool-del-beam', onClick: () => toggleTool('delBeam') },
        { label: 'Ujung balok di kolom lantai ini', hint: 'Tumpuan balok baru', on: (p.beamAttach || 'SAME') === 'SAME', testId: 'beam-attach-same', onClick: () => p.onBeamAttach?.('SAME') },
        { label: 'Ujung balok di kolom lantai bawah', hint: 'Tumpuan balok baru', on: p.beamAttach === 'BELOW', testId: 'beam-attach-below', onClick: () => p.onBeamAttach?.('BELOW') },
        { label: 'Buat secara bebas', hint: 'Hanya menempel ke sesama balok · Shift + klik kanan', on: p.beamAttach === 'FREE', testId: 'beam-attach-free', onClick: () => p.onBeamAttach?.('FREE') },
        { label: 'Edit ukuran balok induk', hint: 'Tab Struktur', on: false, testId: 'balok-edit-size', onClick: p.onEditSizes },
        { label: 'Edit ukuran balok anak', hint: 'Tab Struktur', on: false, testId: 'balok-anak-size', onClick: p.onEditSizes },
      ],
    },
    // Update 22 Des malam: balok anak/gantung manual di dinding (semua lantai).
    {
      label: 'Balok di Dinding',
      icon: <RectangleHorizontal />,
      glyph: 'wallAnak',
      active: tool === 'addWallAnak' || tool === 'addWallGantung',
      testId: 'menu-wall-beam',
      items: [
        { act: 'add', label: 'Tambah balok anak', hint: 'Klik 2 titik, minimal satu di dinding', on: tool === 'addWallAnak', testId: 'tool-add-wall-anak', onClick: () => toggleTool('addWallAnak') },
        { act: 'add', glyph: 'wallGantung', label: 'Tambah balok gantung', hint: 'Klik 2 titik, minimal satu di dinding', on: tool === 'addWallGantung', testId: 'tool-add-wall-gantung', onClick: () => toggleTool('addWallGantung') },
        { act: 'edit', label: 'Edit / hapus balok', hint: p.extraShow.includes('GANTUNG') ? 'Klik balok di denah' : 'Aktifkan filter dulu', on: false, testId: 'tool-edit-wall-beam', onClick: hint(p.extraShow.includes('GANTUNG') ? 'Klik balok di denah untuk mengubah P × L × T, elevasi, posisi, atau menghapus' : 'Aktifkan filter "Balok Gantung" di tab Mode & Layer dulu, lalu klik balok di denah') },
      ],
    },
    {
      label: 'Lisplang Beton',
      icon: <PanelTop />,
      glyph: 'lisplang',
      active: tool === 'lisplang',
      testId: 'menu-lisplang',
      items: [
        { act: 'add', label: 'Pasang lisplang beton', hint: 'Klik tepi dak atau seret dari panel', on: tool === 'lisplang', testId: 'tool-lisplang', onClick: () => toggleTool('lisplang') },
        { act: 'edit', label: 'Edit / hapus lisplang', hint: 'Klik lisplang di denah atau 3D', on: false, testId: 'tool-edit-lisplang', onClick: hint('Klik lisplang di tepi dak untuk mengubah, menyeret, atau menghapusnya') },
      ],
    },
    // Revisi 14 Des: CRUD plint (tambah 2 titik, edit/hapus/pulihkan segmen).
    {
      label: 'Plint',
      icon: <PanelBottom />,
      glyph: 'plint',
      active: tool === 'plint' || tool === 'addPlint',
      testId: 'menu-plint',
      items: [
        { act: 'add', label: 'Tambah plint', hint: 'Klik 2 titik', on: tool === 'addPlint', testId: 'tool-add-plint', onClick: () => toggleTool('addPlint') },
        { act: 'edit', label: 'Edit plint', hint: 'Klik garis plint', on: tool === 'plint', testId: 'tool-edit-plint', onClick: () => toggleTool('plint') },
        { act: 'del', label: 'Hapus plint', hint: 'Klik garis plint', on: false, testId: 'tool-del-plint', onClick: () => p.onTool('plint') },
      ],
    },
    {
      label: 'Ring Balok Atap',
      icon: <SquareDashed />,
      glyph: 'ring',
      active: false,
      testId: 'menu-ring',
      items: [
        { act: 'add', label: 'Tambah ring balok', hint: 'Klik 2 titik (lantai teratas)', on: tool === 'addRing', testId: 'tool-add-ring', onClick: () => toggleTool('addRing') },
        { act: 'edit', label: 'Edit ring balok', hint: hasRing && p.beamView.includes('RING') ? 'Klik ring balok tambahan' : 'Aktifkan filter dulu', on: false, testId: 'tool-edit-ring', onClick: hint(p.beamView.includes('RING') ? 'Klik ring balok tambahan di denah untuk mengubah P × L × T' : 'Aktifkan filter "Ring Balok Atap" di tab Mode & Layer dulu, lalu klik ring balok tambahan di denah') },
        { act: 'del', label: 'Hapus ring balok', hint: 'Klik ring balok tambahan', on: tool === 'delBeam', testId: 'tool-del-ring', onClick: () => toggleTool('delBeam') },
        { label: 'Ujung ring di kolom lantai ini', hint: 'Tumpuan ring baru', on: p.beamAttach !== 'FREE', testId: 'ring-attach-same', onClick: () => p.onBeamAttach?.('SAME') },
        { label: 'Buat secara bebas', hint: 'Hanya menempel ke sesama balok · Shift + klik kanan', on: p.beamAttach === 'FREE', testId: 'ring-attach-free', onClick: () => p.onBeamAttach?.('FREE') },
        { label: 'Edit ukuran ring balok', hint: 'Tab Struktur', on: false, testId: 'tool-ring-size', onClick: p.onEditSizes },
      ],
    },
  ];
  return all.filter((m): m is StructMenu => !!m);
}

export function DwgTopBar2(p: TopBar2Props) {
  const mobile = !!p.mobile;
  const [rolled, setRolled] = React.useState(false);
  const menuBtn = `${btnSecondary} !min-h-[32px] !px-2.5 !text-xs !font-semibold [&_svg]:!h-3.5 [&_svg]:!w-3.5`;
  const hasBalok = p.filters.includes('BALOK');
  const hasRing = p.filters.includes('RING');
  const toggleBeam = (f: BeamFilter) => p.onBeamView(p.beamView.includes(f) ? p.beamView.filter((x) => x !== f) : [...p.beamView, f]);
  const toggleExtra = (k: ShowExtra) => p.onExtraShow(p.extraShow.includes(k) ? p.extraShow.filter((x) => x !== k) : [...p.extraShow, k]);
  /** Balok Induk & Anak ikut menyala selama Balok Struktur Lantai lantai ini menyala; mematikannya mematikan keduanya. */
  const balokOn = hasBalok && p.beamView.includes('BALOK');
  const indukOn = balokOn || p.extraShow.includes('INDUK');
  const toggleInduk = () => {
    if (!indukOn || p.extraShow.includes('INDUK')) toggleExtra('INDUK');
    if (balokOn) toggleBeam('BALOK');
  };
  const bersih = p.extraShow.includes('BERSIH');
  const noFurn = accHidden(p.extraShow);
  const normal = !bersih && p.beamView.length === 0 && p.extraShow.length === 0 && !p.viewRoom;
  const setNormal = () => {
    p.onExtraShow([]);
    p.onBeamView([]);
    p.onViewRoom(false);
  };
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable))) return;
      if (e.key === 'n' || e.key === 'N') setNormal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (mobile && rolled) {
    return (
      <div className="flex justify-center border-b border-slate-200 bg-slate-50/95" style={p.style} data-testid="struct-toolbar">
        <button type="button" className="flex h-5 w-16 items-center justify-center rounded-b-control text-slate-700 hover:bg-slate-200" aria-label="Tampilkan top bar 2" onClick={() => setRolled(false)} data-testid="bar2-unroll">
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const layersOn = [p.lowest && p.extraShow.includes('CAKAR'), p.filters.includes('SLOOF') && p.beamView.includes('SLOOF'), hasBalok && p.beamView.includes('BALOK'), hasRing && p.beamView.includes('RING'), !p.extraShow.includes('NO_PEIL'), ...(['KOLOM', 'GANTUNG', 'PLINT', 'LISTRIK', 'PIPA', 'BESI', 'DAK'] as const).map((k) => p.extraShow.includes(k))].filter(Boolean).length;
  const tabs: BarTab[] = [
    ...(!p.readOnly && !p.structBelow
      ? [
          {
            id: 'bar-edit-struktur',
            title: 'Edit Struktur',
            icon: <Wrench />,
            free: true,
            body: (
              <div className="flex flex-wrap gap-1.5">
                {structMenus(p).map((m) => (
                  <ToolMenu key={m.testId} label={m.label} icon={m.icon} active={m.active} btnClass={menuBtn} testId={m.testId} items={m.items} />
                ))}
              </div>
            ),
          },
        ]
      : []),
    {
      id: 'bar-mode',
      basis: 55,
      grow: 4,
      max: 97,
      title: 'Mode & Layer',
      icon: <Layers />,
      body: (
        <>
          <Card title="Mode Tampilan" foot={<Switch row on={p.viewRoom} label="Hanya Tampilkan Ruangan" testId="view-room" onChange={p.onViewRoom} title="Sembunyikan elemen di atas ruangan, termasuk tangga" />}>
            <div className="grid grid-cols-3 gap-1.5 group-data-[flat=true]/bar:flex group-data-[flat=true]/bar:[&>*]:flex-auto group-data-[flat=true]/bar:[&>*]:whitespace-nowrap">
              <button
                type="button"
                className={modeBtn(normal)}
                aria-pressed={normal}
                data-testid="show-NORMAL"
                title="Denah standar lengkap dengan ketebalan dinding"
                onClick={setNormal}
              >
                <Eye className="h-3.5 w-3.5" /> Normal
              </button>
              <button type="button" className={modeBtn(bersih)} aria-pressed={bersih} data-testid="show-BERSIH" title="Dinding 2 garis tanpa garis as" onClick={() => toggleExtra('BERSIH')}>
                <Brush className="h-3.5 w-3.5" /> Bersih
              </button>
              <button
                type="button"
                className={`${modeBtn(noFurn)} disabled:opacity-70`}
                aria-pressed={noFurn}
                disabled={bersih}
                data-testid="show-NO_FURN"
                title={bersih ? 'Sudah termasuk di mode Bersih' : 'Sembunyikan furnitur, lampu, saklar, Rumah MCB, kran, dan alat sanitasi (2D & 3D)'}
                onClick={() => toggleExtra('NO_FURN')}
              >
                <Armchair className="h-3.5 w-3.5" /> Hide Furniture
              </button>
            </div>
          </Card>
          <Card title="Tampilan Elemen (Layer)" info={`${layersOn} layer aktif`} foot={
              <div className="divide-y divide-slate-200 group-data-[flat=true]/bar:grid group-data-[flat=true]/bar:grid-cols-2 group-data-[flat=true]/bar:gap-x-6 group-data-[flat=true]/bar:divide-y-0">
                <Switch row on={p.structHidden} label="Sembunyikan Tampilan Struktur" testId="hide-struct" onChange={p.onStructHidden} title="Kolom, cakar ayam, sloof, balok, dan besi tulangan (2D & 3D)" />
                <Switch row on={p.extraShow.includes('NO_STAIR_IND')} label="Sembunyikan Indikator Tangga" testId="hide-stair-ind" onChange={() => toggleExtra('NO_STAIR_IND')} title="Tanda tangga lantai bawah yang tampil di lantai atas" />
              </div>
            }>
            <div className="flex flex-wrap gap-1.5">
              {p.lowest && (
                <button type="button" className={chip(p.extraShow.includes('CAKAR'))} aria-pressed={p.extraShow.includes('CAKAR')} data-testid="show-CAKAR" onClick={() => toggleExtra('CAKAR')}>
                  <Swatch c={PDF_STROKE.PONDASI} /> Cakar Ayam
                </button>
              )}
              {p.filters.includes('SLOOF') && (
                <button type="button" className={chip(p.beamView.includes('SLOOF'))} aria-pressed={p.beamView.includes('SLOOF')} data-testid="beam-filter-SLOOF" onClick={() => toggleBeam('SLOOF')}>
                  <Swatch c={BEAM_COLOR.SLOOF} /> Sloof
                </button>
              )}
              <button type="button" className={chip(p.extraShow.includes('KOLOM'))} aria-pressed={p.extraShow.includes('KOLOM')} data-testid="show-KOLOM" onClick={() => toggleExtra('KOLOM')}>
                <Swatch c={PDF_STROKE.KOLOM} /> Kolom Induk / Praktis
              </button>
              <button type="button" className={chip(p.extraShow.includes('GANTUNG'))} aria-pressed={p.extraShow.includes('GANTUNG')} data-testid="show-GANTUNG" onClick={() => toggleExtra('GANTUNG')}>
                <Swatch c={PDF_STROKE.GANTUNG} /> Balok Gantung
              </button>
              {hasBalok && (
                <button type="button" className={chip(p.beamView.includes('BALOK'))} aria-pressed={p.beamView.includes('BALOK')} data-testid="beam-filter-BALOK" onClick={() => toggleBeam('BALOK')}>
                  <Swatch c={BEAM_COLOR.BALOK} /> Balok Struktur Lantai
                </button>
              )}
              <button type="button" className={chip(indukOn)} aria-pressed={indukOn} data-testid="show-INDUK" title="Balok induk dan balok anak dengan warna, kode, dan ukurannya. Lantai terbawah: balok di atasnya" onClick={toggleInduk}>
                <Swatch c={MEMBER.INDUK.color} />
                <Swatch c={MEMBER.ANAK.color} /> Balok Induk &amp; Anak
              </button>
              {hasRing && (
                <button type="button" className={chip(p.beamView.includes('RING'))} aria-pressed={p.beamView.includes('RING')} data-testid="beam-filter-RING" onClick={() => toggleBeam('RING')}>
                  <Swatch c={BEAM_COLOR.RING} /> Ring Balok Atap
                </button>
              )}
              <button type="button" className={chip(!p.extraShow.includes('NO_PEIL'))} aria-pressed={!p.extraShow.includes('NO_PEIL')} data-testid="show-PEIL" title="Label peil, arsir penahan tanah & panah miring (juga di ekspor PDF)" onClick={() => toggleExtra('NO_PEIL')}>
                <Swatch c={PDF_STROKE.PEIL} /> Peil
              </button>
              {(!p.lowest || p.extraShow.includes('DAK')) && (
                <button type="button" className={chip(p.extraShow.includes('DAK'))} aria-pressed={p.extraShow.includes('DAK')} data-testid="show-DAK" title="Garis luar dak lantai tiap ruangan; klik ruangan lalu geser dots dak-nya" onClick={() => toggleExtra('DAK')}>
                  <Swatch c={DAK_COLOR} /> Dak Lantai
                </button>
              )}
              <button type="button" className={chip(p.extraShow.includes('PLINT'))} aria-pressed={p.extraShow.includes('PLINT')} data-testid="show-PLINT" title="Garis plint (muka dalam dinding, parapet Sisi Terbuka, tangga)" onClick={() => toggleExtra('PLINT')}>
                <Swatch c={PDF_STROKE.PLINT} /> Plint
              </button>
              <button type="button" className={chip(p.extraShow.includes('LISTRIK'))} aria-pressed={p.extraShow.includes('LISTRIK')} data-testid="show-LISTRIK" title="Lampu, saklar, stopkontak, Rumah MCB & jalur kabel; hanya itu yang bisa diklik" onClick={() => toggleExtra('LISTRIK')}>
                <Swatch c={PDF_STROKE.LISTRIK} /> Kelistrikan
              </button>
              <button type="button" className={chip(p.extraShow.includes('PIPA'))} aria-pressed={p.extraShow.includes('PIPA')} data-testid="show-PIPA" title="Pipa air bersih, air kotor & air hujan otomatis, ball valve, dan alat sanitasi" onClick={() => toggleExtra('PIPA')}>
                <Swatch c={PDF_STROKE.PIPA} /> Pemipaan
              </button>
              <button type="button" className={chip(p.extraShow.includes('BESI'))} aria-pressed={p.extraShow.includes('BESI')} data-testid="show-BESI" title="Tulangan & begel di dalam kolom, balok & sloof (2D dan 3D)" onClick={() => toggleExtra('BESI')}>
                <Swatch c="#b91c1c" /> Besi Tulangan
              </button>
            </div>
          </Card>
        </>
      ),
    },
    { id: 'bar-dimensi', basis: p.dimsOn ? 28 : 14, grow: p.dimsOn ? 1.3 : 1, title: 'Dimensi', icon: <Ruler />, body: <Card title="Dimensi">{p.dims}</Card> },
    {
      id: 'bar-alat',
      basis: p.overlayOn ? 29 : 19,
      grow: p.overlayOn ? 1.2 : 1,
      title: 'Overlay',
      icon: <SlidersHorizontal />,
      body: (
        <Card title="Alat & Overlay">
          <div className="flex flex-col gap-2 group-data-[flat=true]/bar:flex-row group-data-[flat=true]/bar:flex-wrap group-data-[flat=true]/bar:items-start group-data-[flat=true]/bar:gap-x-3">
          {!p.readOnly && (
            <div className="grid grid-cols-2 gap-1.5 group-data-[flat=true]/bar:flex-[1_1_9.5rem] group-data-[flat=true]/bar:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] group-data-[flat=true]/bar:[&>*]:whitespace-nowrap">
              <button type="button" className={modeBtn(p.placingNote)} onClick={p.onNote} title="Klik lalu tap di kanvas untuk menaruh kotak catatan" data-testid="tool-note">
                <MessageSquarePlus className="h-3.5 w-3.5" /> {p.placingNote ? 'Klik di Denah…' : 'Tambah Catatan'}
              </button>
              <button type="button" className={modeBtn(false)} onClick={p.onRelayout} title="Susun ulang ruangan lantai ini berjajar" data-testid="tool-relayout">
                <LayoutGrid className="h-3.5 w-3.5" /> Tata Otomatis
              </button>
            </div>
          )}
          <div className="min-w-0 group-data-[flat=true]/bar:flex-[100_1_16.5rem]">{p.overlay}</div>
          </div>
        </Card>
      ),
    },
    {
      id: 'bar-settings',
      basis: 16,
      title: 'Teks & Dots',
      icon: <Settings2 />,
      body: (
        <Card title="Settings & Ukuran Teks">
          <div className={ROW}>
            <FontSlider label="Font ruangan" value={p.fontRoom} onChange={p.onFontRoom} testId="font-room" />
            <FontSlider label="Font dots" value={p.fontDot} onChange={p.onFontDot} testId="font-dot" />
          </div>
          {mobile && p.onUiScale && <ScaleChoice label="Skala UI" value={p.uiScale ?? 100} onChange={p.onUiScale} testId="ui-scale" />}
          <PatchNoteButton onClick={p.onPatchNote} />
        </Card>
      ),
    },
  ];

  return (
    <div className={`flex items-center gap-1 border-b border-slate-200 bg-slate-50/95 ${mobile ? 'px-2 py-1' : 'px-3 py-1.5'}`} style={p.style} data-testid="struct-toolbar">
      <BarTabs tabs={tabs} shut={p.tool === 'addRoom' || p.tool === 'cut' || p.tool === 'dots'} wide={!!p.structBelow} />
      {mobile && (
        <button type="button" className="grid h-9 w-7 shrink-0 place-items-center rounded-control text-slate-700 hover:bg-slate-200" aria-label="Gulung top bar 2" title="Gulung" onClick={() => setRolled(true)} data-testid="bar2-roll">
          <ChevronUp className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** Revisi 10 Des malam: kotak warna yang sama di setiap filter Tampilan. */
function Swatch({ c }: { c: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c }} aria-hidden />;
}

/** 16 Des 2026: Skala UI pakai tombol pilihan, bukan slider, agar tidak berubah karena geser tak sengaja. */
const UI_SCALE_CHOICES = [70, 80, 90, 100, 110, 120];

function ScaleChoice({ label, value, onChange, testId }: { label: string; value: number; onChange: (v: number) => void; testId: string }) {
  const opts = UI_SCALE_CHOICES.includes(value) ? UI_SCALE_CHOICES : [...UI_SCALE_CHOICES, value].sort((a, b) => a - b);
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-700" data-testid={testId}>
      <span className="whitespace-nowrap">{label}</span>
      {opts.map((v) => {
        const active = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={active}
            data-testid={`${testId}-${v}`}
            onClick={() => !active && onChange(v)}
            className={`min-h-[32px] min-w-[44px] rounded-control border-[1.5px] px-2 tabular-nums ${active ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:border-primary'}`}
          >
            {v}%
          </button>
        );
      })}
    </div>
  );
}

/** Patch Note: nomor versi sekarang, bertanda "Baru" selama pembaruan terakhir belum dibuka di perangkat ini. */
function PatchNoteButton({ onClick }: { onClick: () => void }) {
  const [now, setNow] = React.useState<{ version: string; fresh: boolean } | null>(null);
  React.useEffect(() => {
    let alive = true;
    void latestPatch().then((d) => {
      if (alive && d) setNow({ version: d.version, fresh: seenPatch() !== d.version });
    });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <button
      type="button"
      className="flex min-h-[36px] w-full items-center gap-2 rounded-control border border-slate-200 bg-white px-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50"
      onClick={() => {
        setNow((v) => v && { ...v, fresh: false });
        onClick();
      }}
      data-testid="dwg-patch-open"
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="flex-1">Patch Note</span>
      {now?.fresh && <span className="rounded-full bg-primary px-1.5 py-px text-[0.6875rem] font-bold text-primary-fg">Baru</span>}
      {now && <span className="tabular-nums text-slate-600">{now.version}</span>}
    </button>
  );
}

function FontSlider({ label, value, onChange, testId }: { label: string; value: number; onChange: (v: number) => void; testId: string }) {
  return (
    <label className="flex min-h-[28px] items-center gap-2 whitespace-nowrap text-xs font-semibold text-slate-700">
      <span className="w-[5.5rem] shrink-0 group-data-[flat=true]/bar:w-[4.75rem]">{label}</span>
      <input type="range" min={50} max={150} step={5} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-0 min-w-0 flex-1 accent-primary" aria-label={label} data-testid={testId} />
      <span className="w-9 shrink-0 text-right font-semibold tabular-nums text-slate-900">{value}%</span>
      {value !== 100 && (
        <button type="button" className="text-[0.6875rem] font-semibold text-primary underline" onClick={() => onChange(100)}>
          100%
        </button>
      )}
    </label>
  );
}
