'use client';

/**
 * Update 22 Des (batch 8): Edit Struktur sebagai bar bawah mengambang ala Figma, untuk monitor 1920 px ke atas.
 * Tiap struktur = satu tombol ikon (fitur yang terakhir dipilih, bawaan: Tambah) + panah kecil yang membuka semua fiturnya.
 * Daftar menunya sama persis dengan card Edit Struktur di top bar 2 (structMenus), yang tetap dipakai di layar lebih kecil.
 */
import React from 'react';
import { ChevronDown, Pencil, Move, Trash2 } from 'lucide-react';
import type { StructMenu, StructMenuItem } from './DwgTopBar2';
import { autoMenuIcon } from './StructureTools';

/** true bila jendela selebar monitor 1920 px ke atas (piksel layar, jadi skala Windows 125% tetap terhitung). */
export function useWideMonitor(): boolean {
  const [wide, setWide] = React.useState(false);
  React.useEffect(() => {
    const on = () => setWide(window.innerWidth >= 1500 && window.innerWidth * (window.devicePixelRatio || 1) >= 1900);
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return wide;
}

const G = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
const solid = { fill: 'currentColor', fillOpacity: 0.28 };

/** Ikon tiap struktur (bukan tanda tambah): bagian yang dimaksud diarsir, sisanya garis konteks. */
export const STRUCT_GLYPH: Record<string, React.ReactNode> = {
  // Ruangan: kotak yang ditarik dari satu sudut ke sudut lain.
  ruangan: <G><rect x="4" y="4" width="14" height="14" rx="0.6" {...solid} /><path d="M18 14.5v7M14.5 18h7" /></G>,
  // Potong garis: kotak yang dibelah garis miring.
  potong: <G><path d="M4 5h9.5L9 19H4z" {...solid} /><path d="M17 5h3v14h-7.5" /><path d="M17.5 2L10.5 22" strokeDasharray="2.4 1.8" /></G>,
  dots: <G><path d="M6 6L18 8M18 8L16 18M6 6L5 17M5 17l11 1" /><circle cx="6" cy="6" r="2.4" {...solid} /><circle cx="18" cy="8" r="2.4" {...solid} /><circle cx="5" cy="17.5" r="1.8" fill="#fff" /><circle cx="16" cy="18" r="1.8" fill="#fff" /></G>,
  // Sloof: balok di bawah dinding, tepat di garis tanah.
  sloof: <G><path d="M8 4v8M16 4v8" /><rect x="3" y="12" width="18" height="4.5" rx="0.6" {...solid} /><path d="M4 20l1.5-2M9 20l1.5-2M14 20l1.5-2M19 20l1.5-2" /></G>,
  // Kolom: tiang di antara balok atas & lantai.
  kolom: <G><path d="M4 4h16M4 20h16" /><rect x="9" y="4" width="6" height="16" {...solid} /></G>,
  // Balok struktur lantai: dak tipis di atas balok induk, ditopang dua kolom.
  induk: <G><path d="M3 5h18" /><rect x="3" y="7.5" width="18" height="5.5" rx="0.6" {...solid} /><path d="M5.5 13v7M18.5 13v7" /></G>,
  // Balok anak: balok kecil di antara dua balok induk (dilihat dari atas).
  anak: <G><path d="M4.5 4v16M19.5 4v16" strokeWidth={2.4} /><rect x="4.5" y="10" width="15" height="4" {...solid} /></G>,
  // Balok di dinding: balok melintang di dalam pasangan bata.
  wallAnak: <G><path d="M3 4h18v16H3zM9 4v5M15 4v5M12 14.5V20M7 14.5V17M17 14.5V17" /><rect x="3" y="9" width="18" height="5.5" {...solid} /></G>,
  // Balok gantung: balok di atas bukaan pintu.
  wallGantung: <G><path d="M3 4h18v16h-4v-9H7v9H3z" /><rect x="5" y="7" width="14" height="4" {...solid} /></G>,
  // Lisplang: bibir beton di tepi dak, menutup balok.
  lisplang: <G><path d="M3 6h13M3 10h13M8 10v10M12 10v10" /><rect x="16" y="4.5" width="4.5" height="11" rx="0.6" {...solid} /></G>,
  // Plint: papan di kaki dinding.
  plint: <G><path d="M4 4v12M20 4v12M4 4h16" /><rect x="4" y="15.5" width="16" height="4.5" rx="0.6" {...solid} /></G>,
  // Ring balok atap: balok keliling di bawah atap.
  ring: <G><path d="M2.5 11L12 4l9.5 7" /><rect x="4" y="11" width="16" height="4" {...solid} /><path d="M6 15v5M18 15v5" /></G>,
  // Cakar ayam: tapak pondasi di bawah kolom.
  cakar: <G><path d="M10 3v9M14 3v9" /><path d="M10 12h4l6 5v3H4v-3z" {...solid} /></G>,
};

const BADGE = { edit: <Pencil />, del: <Trash2 />, move: <Move /> };

/** Ikon struktur + lencana kecil bila fiturnya bukan Tambah. */
function ToolIcon({ item, fallback }: { item: StructMenuItem; fallback: string }) {
  return (
    <span className="relative grid h-[22px] w-[22px] place-items-center [&>svg]:h-[22px] [&>svg]:w-[22px]">
      {STRUCT_GLYPH[item.glyph || fallback]}
      {item.act && item.act !== 'add' && (
        <span className="absolute -bottom-1.5 -right-1.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-slate-900 text-white ring-2 ring-white [&_svg]:h-2 [&_svg]:w-2" data-badge={item.act}>
          {BADGE[item.act]}
        </span>
      )}
    </span>
  );
}

/** Urutan tombol di bar. */
const ORDER = ['ruangan', 'sloof', 'kolom', 'induk', 'wallAnak', 'lisplang', 'plint', 'ring', 'cakar'];

export function StructBottomBar({ menus, panelRef }: { menus: StructMenu[]; /** Panel inspektor kiri bawah: bar bergeser ke kanan bila akan tertutup. */ panelRef: React.RefObject<HTMLDivElement | null> }) {
  const [open, setOpen] = React.useState<string | null>(null);
  /** Fitur terakhir per struktur (testId item); kosong = Tambah. */
  const [last, setLast] = React.useState<Record<string, string>>({});
  const ref = React.useRef<HTMLDivElement>(null);
  /** Fitur yang terakhir diklik: "Hapus balok" & "Hapus ring" memakai alat yang sama, hanya satu yang menyala. */
  const [recent, setRecent] = React.useState('');
  const isOn = (it: StructMenuItem) => it.on && (it.testId === 'tool-del-ring' ? recent === it.testId : it.testId === 'tool-del-beam' ? recent !== 'tool-del-ring' : true);
  const order = (m: StructMenu) => ORDER.indexOf(m.glyph);
  const [left, setLeft] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  // Posisi: tengah LAYAR (bukan tengah kanvas), jadi sama saat sidebar terbuka atau tertutup; bergeser hanya bila panel inspektor sampai ke sana.
  React.useLayoutEffect(() => {
    const el = ref.current;
    const host = el?.offsetParent as HTMLElement | null;
    if (!el || !host) return;
    const place = () => {
      const panel = panelRef.current;
      const box = host.getBoundingClientRect();
      // Skala UI: ukuran layar dikembalikan ke ukuran di dalam kanvas.
      const k = box.width > 0 && host.offsetWidth > 0 ? box.width / host.offsetWidth : 1;
      const mid = (window.innerWidth / 2 - box.left) / k - el.offsetWidth / 2;
      const edge = panel && panel.offsetHeight > 0 && panel.offsetWidth > 0 ? panel.offsetLeft + panel.offsetWidth + 12 : 0;
      setLeft(Math.round(Math.max(12, Math.min(Math.max(mid, edge), host.clientWidth - el.offsetWidth - 12))));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(host);
    ro.observe(el);
    if (panelRef.current) ro.observe(panelRef.current);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [panelRef]);

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Edit Struktur"
      data-testid="struct-bottom-bar"
      className="absolute bottom-3 z-20 flex cursor-default select-none items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
      style={{ left: left ?? 0, visibility: left == null ? 'hidden' : undefined }}
    >
      {[...menus].sort((a, b) => order(a) - order(b)).map((m) => {
        const main = m.items.find((x) => x.act && isOn(x)) || m.items.find((x) => x.testId === last[m.testId]) || m.items.find((x) => x.act)!;
        const isOpen = open === m.testId;
        const run = (it: StructMenuItem) => {
          if (it.act) setLast((v) => ({ ...v, [m.testId]: it.testId }));
          setRecent(it.testId);
          setOpen(null);
          // Alat hapus yang sama sudah aktif dari menu sebelah: cukup pindahkan penandanya, jangan dimatikan.
          if (it.on && !isOn(it)) return;
          it.onClick();
        };
        return (
          <div key={m.testId} className="relative flex items-center">
            <button
              type="button"
              className={`peer grid h-9 w-9 place-items-center rounded-lg transition-colors ${isOn(main) ? 'bg-primary text-slate-900' : 'text-slate-800 hover:bg-slate-100'}`}
              aria-pressed={isOn(main)}
              aria-label={main.label}
              data-testid={`${m.testId}-main`}
              data-tool={main.testId}
              onClick={() => run(main)}
            >
              <ToolIcon item={main} fallback={m.glyph} />
            </button>
            {!isOpen && (
              <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 mb-3 hidden -translate-x-1/2 whitespace-nowrap rounded-control bg-slate-900 px-2 py-1 text-[0.6875rem] font-semibold text-white shadow peer-hover:block peer-focus-visible:block">
                {main.label}
              </span>
            )}
            <button
              type="button"
              className={`grid h-9 w-[18px] place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 ${isOpen ? 'bg-slate-100 text-slate-900' : ''}`}
              aria-haspopup="menu"
              aria-expanded={isOpen}
              aria-label={`Semua fitur ${m.label}`}
              title={`Semua fitur ${m.label}`}
              data-testid={m.testId}
              onClick={() => setOpen(isOpen ? null : m.testId)}
            >
              <ChevronDown className={`h-3 w-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && (
              <div className="absolute bottom-full left-0 z-40 mb-3 w-max min-w-[20rem] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg" data-testid="struct-menu">
                <div className="flex items-center gap-2.5 border-b border-slate-200 bg-slate-50 px-3 py-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#fdf0c4] text-[#7a5b00] [&_svg]:h-5 [&_svg]:w-5">{STRUCT_GLYPH[m.glyph]}</span>
                  <span className="text-[0.8125rem] font-bold uppercase tracking-wide text-slate-900">{m.label}</span>
                </div>
                <ul role="menu" aria-label={m.label} className="p-2">
                  {m.items.map((it, i) => (
                    <React.Fragment key={it.testId}>
                      {i > 0 && !it.act && !!m.items[i - 1].act && <li role="separator" className="mx-2 my-1.5 h-px bg-slate-200" />}
                      <li role="none">
                        <button
                          type="button"
                          role="menuitem"
                          data-testid={it.testId}
                          onClick={() => run(it)}
                          className={`relative flex min-h-[36px] w-full items-center justify-between gap-8 overflow-hidden rounded-control pl-3 pr-2.5 text-left text-[0.8125rem] font-semibold text-slate-900 before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-primary hover:bg-primary/15 focus-visible:bg-primary/15 ${isOn(it) ? 'bg-primary/15' : 'before:opacity-0 hover:before:opacity-100 focus-visible:before:opacity-100'}`}
                        >
                          <span className="inline-flex items-center gap-2.5 whitespace-nowrap [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0">
                            {it.act === 'add' ? STRUCT_GLYPH[it.glyph || m.glyph] : autoMenuIcon(it.label)}
                            {it.label}
                          </span>
                          {it.hint && <span className={`whitespace-nowrap text-xs font-normal ${it.hint === 'Tab Struktur' ? 'rounded-control bg-slate-100 px-2 py-0.5 text-slate-600' : 'text-slate-500'}`}>{it.hint}</span>}
                        </button>
                      </li>
                    </React.Fragment>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
