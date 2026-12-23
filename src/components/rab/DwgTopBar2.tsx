'use client';

/**
 * DWG Notulen 02 · Top bar 2 Editor DWG.
 * Berisi card berjudul (ikon + judul) dari kiri: Edit Struktur, Mode Tampilan, Tampilan, Alat & Overlay, Settings.
 * Layar ≤ 1920 px: tiap card menjadi tombol dropdown yang membuka isinya (tampilan extended).
 */
import React from 'react';
import {
  Brush,
  ChevronDown,
  ChevronUp,
  Columns3,
  Filter,
  Grid2x2,
  LayoutGrid,
  Layers,
  MessageSquarePlus,
  Monitor,
  Eye,
  PanelBottom,
  PanelTop,
  RectangleHorizontal,
  SquareDashed,
  Ruler,
  X,
  Settings2,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react';
import type { BeamFilter } from '@/lib/rab/rabStructure';
import type { RabGroundSlope, RabRoad } from '@/types/rab';
import { PDF_STROKE } from '@/lib/rab/rabPdf';
import { DraftNumber, btnGhostSm, btnPrimary, btnSecondary } from './RabUi';
import { BEAM_COLOR, ToolMenu, type ShowExtra, type StructTool, type ToolMenuItem } from './StructureTools';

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

export function Switch({ on, label, onChange, testId, title }: { on: boolean; label: string; onChange: (v: boolean) => void; testId?: string; title?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={testId} title={title} onClick={() => onChange(!on)} className="inline-flex min-h-[30px] items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-700">
      <span className={`relative inline-block h-4 w-7 shrink-0 rounded-full transition-colors ${on ? 'bg-primary' : 'bg-slate-300'}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all ${on ? 'left-3.5' : 'left-0.5'}`} />
      </span>
      {label}
    </button>
  );
}

/** Satu card di top bar 2: judul ber-ikon + isi (responsif horizontal); di layar kecil menjadi dropdown. */
function BarCard({ icon, title, compact, mobile, testId, children }: { icon: React.ReactNode; title: string; compact: boolean; mobile?: boolean; testId: string; children: React.ReactNode }) {
  // Notulen 02 revisi: dropdown tetap terbuka (sticky) sampai ditutup lewat tombolnya atau ikon X.
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const [top, setTop] = React.useState(0);
  // Revisi 11 Des: klik di mana pun di luar dropdown (kanvas, dropdown lain, dsb.) menutupnya.
  React.useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', h, true);
    return () => window.removeEventListener('pointerdown', h, true);
  }, [open]);
  // Update 10 Des: ikon menu hitam (sama seperti tombol Unduh); di mobile hanya ikon.
  const head = (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[0.6875rem] font-bold uppercase tracking-wide text-slate-600 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-slate-900">
      {icon}
      {!mobile && title}
    </span>
  );
  if (compact) {
    return (
      <div className={mobile ? '' : 'relative'} ref={ref} data-testid={testId}>
        <button
          type="button"
          className={mobile ? `grid h-9 w-9 place-items-center rounded-control border-[1.5px] [&_svg]:!h-4 [&_svg]:!w-4 ${open ? 'border-primary bg-primary/15' : 'border-slate-200 bg-white'}` : `${btnSecondary} !min-h-[34px] !px-3 !text-xs`}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={title}
          title={title}
          onClick={() => {
            if (mobile && ref.current) {
              // Skala UI (CSS zoom) memengaruhi koordinat fixed: bagi dengan skala efektif.
              const r = ref.current.getBoundingClientRect();
              const z = ref.current.offsetHeight ? r.height / ref.current.offsetHeight : 1;
              setTop((r.bottom + 4) / (z || 1));
            }
            setOpen((o) => !o);
          }}
          data-testid={`${testId}-toggle`}
        >
          {head}
          {!mobile && <ChevronDown className={`transition-transform ${open ? 'rotate-180' : ''}`} />}
        </button>
        {open && (
          <div
            className={`${mobile ? 'fixed inset-x-2' : 'absolute left-0 top-full mt-1 w-max min-w-[16rem] max-w-[min(92vw,44rem)]'} z-40 flex flex-wrap items-center gap-2 rounded-card border border-slate-200 bg-white p-3 pr-9 shadow-lg`}
            style={mobile ? { top } : undefined}
            role="dialog"
            aria-label={title}
          >
            {mobile && <span className="w-full text-[0.6875rem] font-bold uppercase tracking-wide text-slate-600">{title}</span>}
            {children}
            <button type="button" aria-label={`Tutup ${title}`} onClick={() => setOpen(false)} className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-800" data-testid={`${testId}-close`}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <section className="flex min-w-0 flex-col gap-1.5 rounded-card border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm" data-testid={testId} aria-label={title}>
      {head}
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </section>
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
  /** Notulen 02 revisi: kontrol Dimensi (dipindah dari top bar 1). */
  dims: React.ReactNode;
  fontRoom: number;
  onFontRoom: (v: number) => void;
  fontDot: number;
  onFontDot: (v: number) => void;
  /** Revisi 17 Des: muka tanah — elevasi ±0,00 (cm, hanya info) & kelandaian tanah. */
  elev0Cm?: number;
  ground?: RabGroundSlope;
  onGround?: (g: RabGroundSlope | undefined) => void;
  /** Revisi 17 Des: jalan + kelandaian. */
  road?: RabRoad;
  onRoad?: (r: RabRoad | undefined) => void;
  /** Update 10 Des: tampilan mobile (ikon saja, bisa digulung, slider Skala UI). */
  mobile?: boolean;
  /** Edit Struktur tampil sebagai bar bawah mengambang (monitor lebar), jadi card-nya tidak ditampilkan di sini. */
  structBelow?: boolean;
  uiScale?: number;
  onUiScale?: (v: number) => void;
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
  const all: (StructMenu | false)[] = [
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
    !p.lowest && {
      label: 'Balok Struktur Lantai',
      icon: <RectangleHorizontal />,
      glyph: 'induk',
      active: tool === 'addBeamInduk' || tool === 'addBeamAnak' || tool === 'delBeam',
      testId: 'menu-balok',
      items: [
        { act: 'add', label: 'Tambah balok induk', hint: 'Klik 2 titik', on: tool === 'addBeamInduk', testId: 'tool-add-induk', onClick: () => toggleTool('addBeamInduk') },
        { act: 'add', glyph: 'anak', label: 'Tambah balok anak', hint: 'Klik 2 titik', on: tool === 'addBeamAnak', testId: 'tool-add-anak', onClick: () => toggleTool('addBeamAnak') },
        { act: 'edit', label: 'Edit balok', hint: p.beamView.includes('BALOK') ? 'Klik balok di denah' : 'Aktifkan filter dulu', on: false, testId: 'tool-edit-beam', onClick: hint(p.beamView.includes('BALOK') ? 'Klik balok di denah (asli maupun tambahan) untuk mengubah P × L × T, posisi, atau menghapus' : 'Aktifkan filter "Balok Struktur Lantai" di menu Tampilan dulu, lalu klik balok di denah') },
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
        { act: 'edit', label: 'Edit / hapus balok', hint: p.extraShow.includes('GANTUNG') ? 'Klik balok di denah' : 'Aktifkan filter dulu', on: false, testId: 'tool-edit-wall-beam', onClick: hint(p.extraShow.includes('GANTUNG') ? 'Klik balok di denah untuk mengubah P × L × T, elevasi, posisi, atau menghapus' : 'Aktifkan filter "Balok Gantung" di menu Tampilan dulu, lalu klik balok di denah') },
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
        { act: 'edit', label: 'Edit ring balok', hint: hasRing && p.beamView.includes('RING') ? 'Klik ring balok tambahan' : 'Aktifkan filter dulu', on: false, testId: 'tool-edit-ring', onClick: hint(p.beamView.includes('RING') ? 'Klik ring balok tambahan di denah untuk mengubah P × L × T' : 'Aktifkan filter "Ring Balok Atap" di menu Tampilan dulu, lalu klik ring balok tambahan di denah') },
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
  const compact = useMaxWidth(1920);
  const mobile = !!p.mobile;
  const [rolled, setRolled] = React.useState(false);
  const menuBtn = `${btnSecondary} !min-h-[32px] !px-2.5 !text-xs !font-semibold [&_svg]:!h-3.5 [&_svg]:!w-3.5`;
  const hasBalok = p.filters.includes('BALOK');
  const hasRing = p.filters.includes('RING');
  const toggleBeam = (f: BeamFilter) => p.onBeamView(p.beamView.includes(f) ? p.beamView.filter((x) => x !== f) : [...p.beamView, f]);
  const toggleExtra = (k: ShowExtra) => p.onExtraShow(p.extraShow.includes(k) ? p.extraShow.filter((x) => x !== k) : [...p.extraShow, k]);
  const bersih = p.extraShow.includes('BERSIH');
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

  return (
    <div className={`flex items-stretch gap-2 border-b border-slate-200 bg-slate-50/95 ${mobile ? 'flex-wrap px-2 py-1' : 'flex-wrap px-3 py-1.5'}`} style={p.style} data-testid="struct-toolbar">
      {!p.readOnly && !p.structBelow && (
        <BarCard icon={<Wrench />} title="Edit Struktur" compact={compact} mobile={mobile} testId="bar-edit-struktur">
          {structMenus(p).map((m) => (
            <ToolMenu key={m.testId} label={m.label} icon={m.icon} active={m.active} btnClass={menuBtn} testId={m.testId} items={m.items} />
          ))}
        </BarCard>
      )}

      <BarCard icon={<Monitor />} title="Mode Tampilan" compact={compact} mobile={mobile} testId="bar-mode">
        <button
          type="button"
          className={chip(normal)}
          aria-pressed={normal}
          data-testid="show-NORMAL"
          title="Denah standar lengkap dengan ketebalan dinding"
          onClick={setNormal}
        >
          <Eye className="h-3.5 w-3.5" /> Normal
        </button>
        <button type="button" className={chip(bersih)} aria-pressed={bersih} data-testid="show-BERSIH" title="Dinding 2 garis tanpa garis as" onClick={() => toggleExtra('BERSIH')}>
          <Brush className="h-3.5 w-3.5" /> Bersih
        </button>
        <Switch on={p.viewRoom} label="Hanya Tampilkan Ruangan" testId="view-room" onChange={p.onViewRoom} title="Sembunyikan elemen di atas ruangan, termasuk tangga" />
      </BarCard>

      <BarCard icon={<Filter />} title="Tampilan" compact={compact} mobile={mobile} testId="bar-tampilan">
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
        {hasRing && (
          <button type="button" className={chip(p.beamView.includes('RING'))} aria-pressed={p.beamView.includes('RING')} data-testid="beam-filter-RING" onClick={() => toggleBeam('RING')}>
            <Swatch c={BEAM_COLOR.RING} /> Ring Balok Atap
          </button>
        )}
        <button type="button" className={chip(!p.extraShow.includes('NO_PEIL'))} aria-pressed={!p.extraShow.includes('NO_PEIL')} data-testid="show-PEIL" title="Label peil, arsir penahan tanah & panah miring (juga di ekspor PDF)" onClick={() => toggleExtra('NO_PEIL')}>
          <Swatch c={PDF_STROKE.PEIL} /> Peil
        </button>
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
        <Switch on={p.extraShow.includes('NO_STAIR_IND')} label="Sembunyikan Indikator Tangga" testId="hide-stair-ind" onChange={() => toggleExtra('NO_STAIR_IND')} title="Tanda tangga lantai bawah yang tampil di lantai atas" />
      </BarCard>

      <BarCard icon={<Ruler />} title="Dimensi" compact={compact} mobile={mobile} testId="bar-dimensi">
        {p.dims}
      </BarCard>

      <BarCard icon={<SlidersHorizontal />} title="Alat & Overlay" compact={compact} mobile={mobile} testId="bar-alat">
        {!p.readOnly && (
          <button type="button" className={p.placingNote ? `${btnPrimary} !min-h-[32px] !px-2.5 !text-xs` : btnGhostSm} onClick={p.onNote} title="Klik lalu tap di kanvas untuk menaruh kotak catatan" data-testid="tool-note">
            <MessageSquarePlus /> {p.placingNote ? 'Klik di Denah…' : 'Tambah Catatan'}
          </button>
        )}
        {!p.readOnly && (
          <button type="button" className={btnGhostSm} onClick={p.onRelayout} title="Susun ulang ruangan lantai ini berjajar" data-testid="tool-relayout">
            <LayoutGrid /> Tata Otomatis
          </button>
        )}
        {p.overlay}
      </BarCard>

      <BarCard icon={<Settings2 />} title="Settings" compact={compact} mobile={mobile} testId="bar-settings">
        <FontSlider label="Font ruangan" value={p.fontRoom} onChange={p.onFontRoom} testId="font-room" />
        <FontSlider label="Font dots" value={p.fontDot} onChange={p.onFontDot} testId="font-dot" />
        {p.onGround && <GroundSlopeField elev0Cm={p.elev0Cm ?? 0} ground={p.ground} onChange={p.onGround} />}
        {p.onRoad && <RoadField road={p.road} onChange={p.onRoad} />}
        {mobile && p.onUiScale && <ScaleChoice label="Skala UI" value={p.uiScale ?? 100} onChange={p.onUiScale} testId="ui-scale" />}
      </BarCard>
      {mobile && (
        <button type="button" className="ml-auto grid h-9 w-7 place-items-center self-center rounded-control text-slate-700 hover:bg-slate-200" aria-label="Gulung top bar 2" title="Gulung" onClick={() => setRolled(true)} data-testid="bar2-roll">
          <ChevronUp className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** Revisi 10 Des malam: kotak warna yang sama di setiap filter Tampilan. */
function Swatch({ c }: { c: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px] border border-black/10" style={{ background: c }} aria-hidden />;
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

function FontSlider({ label, value, onChange, testId }: { label: string; value: number; onChange: (v: number) => void; testId: string }) {
  return (
    <label className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-700">
      {label}
      <input type="range" min={50} max={150} step={5} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-24 accent-primary" aria-label={label} data-testid={testId} />
      <span className="w-9 font-semibold tabular-nums text-slate-900">{value}%</span>
      {value !== 100 && (
        <button type="button" className="text-[0.6875rem] font-semibold text-primary underline" onClick={() => onChange(100)}>
          100%
        </button>
      )}
    </label>
  );
}

/** Revisi 17 Des: jalan di sisi bangunan — lebar, jarak, kelandaian memanjang & ujung yang naik. */
function RoadField({ road, onChange }: { road?: RabRoad; onChange: (r: RabRoad | undefined) => void }) {
  const on = !!road;
  const r: RabRoad = road || { side: 'DEPAN' };
  const set = (p: Partial<RabRoad>) => onChange({ ...r, ...p });
  const horiz = r.side === 'DEPAN' || r.side === 'BELAKANG';
  const num = 'h-8 w-14 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-bold tabular-nums';
  const sel = 'h-8 rounded-control border border-slate-200 bg-white px-1.5 text-xs';
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-700" data-testid="road-field" role="group" aria-label="Jalan">
      <label className="inline-flex items-center gap-1 whitespace-nowrap">
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked ? { side: 'DEPAN', width: 5, gap: 2 } : undefined)} className="h-4 w-4 accent-primary" data-testid="road-on" />
        Jalan
      </label>
      {on && (
        <>
          <select value={r.side} onChange={(e) => set({ side: e.target.value as RabRoad['side'] })} className={sel} aria-label="Sisi jalan" data-testid="road-side">
            {(Object.keys(GROUND_DIR_LABEL) as RabRoad['side'][]).map((k) => (
              <option key={k} value={k}>
                {GROUND_DIR_LABEL[k]}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1 whitespace-nowrap">
            lebar
            <DraftNumber value={Number(r.width ?? 5)} decimals={2} onCommit={(v) => v > 0 && set({ width: v })} className={num} aria-label="Lebar jalan (m)" data-testid="road-width" />m
          </label>
          <label className="inline-flex items-center gap-1 whitespace-nowrap">
            jarak
            <DraftNumber value={Number(r.gap ?? 2)} decimals={2} onCommit={(v) => v >= 0 && set({ gap: v })} className={num} aria-label="Jarak jalan ke bangunan (m)" data-testid="road-gap" />m
          </label>
          <label className="inline-flex items-center gap-1 whitespace-nowrap">
            Kelandaian
            <DraftNumber value={Number(r.slope_pct ?? 0)} decimals={1} onCommit={(v) => set({ slope_pct: Math.min(30, Math.max(0, v)) || undefined })} className={num} aria-label="Kelandaian jalan (%)" data-testid="road-slope" />%
          </label>
          <label className="inline-flex items-center gap-1 whitespace-nowrap">
            naik ke
            <select value={r.up || 'AKHIR'} onChange={(e) => set({ up: e.target.value as RabRoad['up'] })} className={sel} aria-label="Ujung jalan yang naik" data-testid="road-up">
              <option value="AWAL">{horiz ? 'Kiri' : 'Atas'}</option>
              <option value="AKHIR">{horiz ? 'Kanan' : 'Bawah'}</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1 whitespace-nowrap" title="Elevasi jalan di depan tengah bangunan terhadap tanah di tengah bangunan. Kosongkan = ikut kelandaian tanah.">
            EL
            <DraftNumber value={r.elev_cm ?? 0} decimals={0} onCommit={(v) => set({ elev_cm: v })} allowNegative className={num} aria-label="Elevasi jalan (cm), boleh minus" title="Elevasi muka jalan dari ±0,00 tanah (cm). Ketik minus bila jalan lebih rendah, mis. -20" data-testid="road-elev" />cm
          </label>
        </>
      )}
    </div>
  );
}

const GROUND_DIR_LABEL: Record<RabGroundSlope['dir'], string> = { DEPAN: 'Depan', KANAN: 'Kanan', BELAKANG: 'Belakang', KIRI: 'Kiri' };

/** Revisi 17 Des: kelandaian tanah (%) + arah turun; elevasi ±0,00 dari tanah ditampilkan sebagai info. */
function GroundSlopeField({ elev0Cm, ground, onChange }: { elev0Cm: number; ground?: RabGroundSlope; onChange: (g: RabGroundSlope | undefined) => void }) {
  const pct = Number(ground?.slope_pct) || 0;
  const dir = ground?.dir || 'DEPAN';
  const set = (p: number, d: RabGroundSlope['dir']) => onChange(p > 0 ? { slope_pct: Math.min(100, Math.round(p * 10) / 10), dir: d } : undefined);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-700" data-testid="ground-slope" role="group" aria-label="Tanah">
      <span className="whitespace-nowrap">Tanah</span>
      <span className="whitespace-nowrap font-normal text-slate-500" title="Elevasi lantai utama Lt. 1 dari muka tanah (atur di Edit Ruangan)">
        ±0,00 = +{elev0Cm} cm
      </span>
      <label className="inline-flex items-center gap-1 whitespace-nowrap">
        Kelandaian
        <DraftNumber value={pct} decimals={1} onCommit={(v) => set(Math.max(0, v), dir)} className="h-8 w-14 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-bold tabular-nums" aria-label="Kelandaian tanah (%)" data-testid="ground-slope-pct" />%
      </label>
      <label className="inline-flex items-center gap-1 whitespace-nowrap">
        turun ke
        <select value={dir} onChange={(e) => set(pct || 1, e.target.value as RabGroundSlope['dir'])} className="h-8 rounded-control border border-slate-200 bg-white px-1.5 text-xs" aria-label="Arah tanah turun" data-testid="ground-slope-dir">
          {(Object.keys(GROUND_DIR_LABEL) as RabGroundSlope['dir'][]).map((k) => (
            <option key={k} value={k}>
              {GROUND_DIR_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
