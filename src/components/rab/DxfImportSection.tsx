'use client';

/**
 * Import DXF (15 Des 2026) di halaman Ruangan & Ukuran. 24 Des: foto / PDF denah (PlanTraceModal) masuk ke alur yang sama.
 * - Tiap file DXF jadi denah terpisah (RabDxfImport.site) yang diedit sendiri di Editor DWG + punya Saran RAB sendiri.
 * - "Masukkan ke Canvas Utama": konfirmasi proyek & lantai tujuan (26 Des), lalu Tambah (ruangan lama tetap) atau Timpa lantai; perubahan ukuran dilaporkan dulu.
 * - Setelah masuk = arsip. Arsip dihapus otomatis bila sudah ada 2 import lebih baru atau 14 hari tidak diedit.
 * - Saran RAB import baru bisa dipakai ke lembar RAB setelah denahnya masuk canvas utama.
 */
import React, { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Archive, ArrowRight, ClipboardList, FileUp, ImageUp, Layers, Maximize2, MoveRight, Trash2, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { RabFrozen, useRabData } from '@/context/RabDataContext';
import { appendDraftSections, rabUid } from '@/lib/rab/rabStore';
import { buildAutoRab, makePriceFinder, sectionTotal } from '@/lib/rab/autoRab';
import { floorList, floorName } from '@/lib/rab/rabFloors';
import { fmt } from '@/lib/rab/rabRooms';
import { formatRupiah } from '@/lib/inventoryEngine';
import {
  archiveDaysLeft,
  besideOffset,
  buildImportSite,
  compareForMerge,
  defaultWallLayers,
  detectPlan,
  guessUnit,
  mergeImport,
  parseDxfFile,
  pruneImports,
  unitFromHeader,
  type DxfData,
  type MergeReport,
} from '@/lib/rab/rabDxfImport';
import { polyArea, type Pt } from '@/lib/rab/rabGeom';
import type { RabDxfImport, RabHeader, RabSiteModel, RabWorkItem } from '@/types/rab';
import { FloorThumb } from './FloorThumb';
import { PlanTraceModal, type TracePhoto } from './PlanTraceModal';
import { PlanView } from './PlanView';
import { StepBar } from './StepBar';
import { btnBrand, btnDanger, btnGhostSm, btnPrimary, btnSecondary, inputCls, selectCls } from './RabUi';

const MAX_BYTES = 5 * 1024 * 1024;
const UNITS: { m: number; label: string }[] = [
  { m: 0.001, label: 'Milimeter (mm)' },
  { m: 0.01, label: 'Sentimeter (cm)' },
  { m: 1, label: 'Meter (m)' },
  { m: 0.0254, label: 'Inci' },
];
const nowIso = () => new Date().toISOString();
const areaOf = (s: Pick<RabSiteModel, 'rooms'>) =>
  s.rooms.reduce((a, r) => a + (r.poly && r.poly.length >= 3 ? polyArea(r.poly as Pt[]) : (Number(r.width) || 0) * (Number(r.length) || 0)), 0);

export function DxfImportSection({
  header,
  rows,
  site,
  base,
  save,
  readOnly,
  projectName,
  onFullscreen,
}: {
  onFullscreen?: (open: boolean) => void;
  header: RabHeader;
  rows: RabWorkItem[];
  site: RabSiteModel;
  base: () => RabSiteModel;
  save: (next: RabSiteModel) => void;
  readOnly: boolean;
  projectName?: string;
}) {
  const imports = site.dxf_imports || [];
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [review, setReview] = useState<{ file: string; data: DxfData; photo?: TracePhoto } | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  /** Foto / PDF denah yang sedang dibaca. */
  const [trace, setTrace] = useState<File | null>(null);
  const [mergeId, setMergeId] = useState<string | null>(null);
  const [pruned, setPruned] = useState<string[]>([]);

  // Hapus otomatis arsip lama (sekali saat halaman dibuka).
  const prunedOnce = useRef(false);
  useEffect(() => {
    if (readOnly || prunedOnce.current || !imports.length) return;
    prunedOnce.current = true;
    const { keep, removed } = pruneImports(imports);
    if (removed.length) {
      setPruned(removed.map((r) => r.name));
      save({ ...base(), dxf_imports: keep });
    }
  }, [readOnly, imports, base, save]);

  const setImp = (id: string, patch: Partial<RabDxfImport>) =>
    save({ ...base(), dxf_imports: (base().dxf_imports || []).map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const setFloor = (imp: RabDxfImport, floor: number) =>
    setImp(imp.id, {
      floor,
      updated_at: nowIso(),
      site: { ...imp.site, rooms: imp.site.rooms.map((r) => ({ ...r, floor })), stairs: imp.site.stairs?.map((s) => ({ ...s, floor })), furniture: imp.site.furniture?.map((s) => ({ ...s, floor })), notes: imp.site.notes?.map((s) => ({ ...s, floor })) },
    });
  const delImp = (id: string) => save({ ...base(), dxf_imports: (base().dxf_imports || []).filter((x) => x.id !== id) });

  const onFile = async (f: File | undefined) => {
    setErr(null);
    if (!f) return;
    const ext = f.name.split('.').pop()?.toLowerCase();
    if (ext === 'dwg') return setErr('File DWG tidak bisa dibaca langsung di browser. Buka di AutoCAD/LibreCAD lalu Save As → DXF, kemudian impor file DXF-nya.');
    if (ext !== 'dxf') return setErr('Pilih file berformat .dxf.');
    if (f.size > MAX_BYTES) return setErr(`Ukuran file ${(f.size / 1024 / 1024).toFixed(1)} MB. Maksimal 5 MB: hapus layer/gambar yang tidak perlu (kop, potongan, tampak) lalu simpan ulang.`);
    try {
      const data = parseDxfFile(await f.text());
      if (!data.segs.length) return setErr('Tidak ada garis yang terbaca di file ini. Pastikan file DXF berisi denah (bukan gambar raster).');
      setReview({ file: f.name, data });
    } catch (e) {
      setErr(`Gagal membaca DXF: ${(e as Error).message}`);
    }
  };

  const onPhoto = (f: File | undefined) => {
    setErr(null);
    if (!f) return;
    if (!f.type.startsWith('image/') && !/\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(f.name)) return setErr('Pilih foto (JPG, PNG) atau file PDF.');
    if (f.size > 40 * 1024 * 1024) return setErr('Ukuran file maksimal 40 MB.');
    setTrace(f);
  };

  const mergeImp = imports.find((x) => x.id === mergeId) || null;

  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm" data-testid="dxf-import-section">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileUp className="h-4 w-4 text-primary" /> Import DXF, PDF, atau foto denah
          </h3>
          <p className="text-xs text-slate-500">
            Tiap file jadi denah terpisah: rapikan di Editor DWG, cek Saran RAB-nya, lalu masukkan ke canvas utama bila sudah pas.
          </p>
        </div>
        {!readOnly && (
          <>
            <input ref={fileRef} type="file" accept=".dxf,.dwg" className="hidden" data-testid="dxf-import-file" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
            <input ref={photoRef} type="file" accept="image/*,application/pdf,.pdf" className="hidden" data-testid="photo-import-file" onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
            <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
              <button type="button" className={btnSecondary} onClick={() => photoRef.current?.click()} data-testid="photo-import-btn">
                <ImageUp /> Foto / PDF denah
              </button>
              <button type="button" className={btnPrimary} onClick={() => fileRef.current?.click()} data-testid="dxf-import-btn">
                <FileUp /> Import DXF
              </button>
            </div>
          </>
        )}
      </div>
      {err && (
        <p className="flex items-start gap-2 rounded-control bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {err}
        </p>
      )}
      {pruned.length > 0 && (
        <p className="rounded-control bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Arsip import dihapus otomatis (sudah ada 2 import lebih baru atau 14 hari tidak diedit): {pruned.join(', ')}.
        </p>
      )}
      {!imports.length && <p className="text-sm text-slate-500">Belum ada denah yang diimpor.</p>}
      <div className="flex flex-col gap-3">
        {imports
          .slice()
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((imp) => (
            <ImportCard
              onFullscreen={onFullscreen}
              key={imp.id}
              imp={imp}
              header={header}
              rows={rows}
              main={site}
              readOnly={readOnly}
              projectName={projectName}
              onSite={(next) => {
                const cur = (base().dxf_imports || []).find((x) => x.id === imp.id);
                if (!cur) return;
                // eslint-disable-next-line @typescript-eslint/no-unused-vars
                const { dxf_imports: _drop, ...clean } = next;
                setImp(imp.id, { site: clean, updated_at: nowIso() });
              }}
              onRename={(name) => setImp(imp.id, { name, updated_at: nowIso() })}
              onFloor={(floor) => setFloor(imp, floor)}
              onMerge={() => setMergeId(imp.id)}
              onDelete={() => delImp(imp.id)}
            />
          ))}
      </div>

      {trace && (
        <PlanTraceModal
          file={trace}
          onClose={() => setTrace(null)}
          onDone={(data, photo) => {
            setReview({ file: trace.name, data, photo });
            setTrace(null);
          }}
        />
      )}
      {review && (
        <ReviewModal
          photo={review.photo}
          file={review.file}
          data={review.data}
          main={site}
          onClose={() => setReview(null)}
          onSave={(imp) => {
            save({ ...base(), dxf_imports: [...(base().dxf_imports || []), imp] });
            setReview(null);
          }}
        />
      )}
      {mergeImp && (
        <MergeModal
          imp={mergeImp}
          main={site}
          header={header}
          rows={rows}
          projectName={projectName}
          onClose={() => setMergeId(null)}
          onFloor={(floor) => setFloor(mergeImp, floor)}
          onConfirm={(mode, dx, dy) => {
            const b = base();
            const cur = (b.dxf_imports || []).find((x) => x.id === mergeImp.id) || mergeImp;
            const merged = mergeImport(b, cur, mode, rabUid, dx, dy);
            const t = nowIso();
            save({
              ...merged,
              dxf_imports: (b.dxf_imports || []).map((x) => (x.id === cur.id ? { ...x, status: 'MASUK', merged_at: t, updated_at: t, merged_mode: mode } : x)),
            });
            setMergeId(null);
          }}
        />
      )}
    </section>
  );
}

/** Pilihan lantai tujuan: lantai yang ada + satu lantai baru di atasnya. */
function FloorOptions({ main, floor }: { main: RabSiteModel; floor: number }) {
  const floors = floorList(main);
  const top = Math.max(...floors, 0);
  return (
    <>
      {Array.from(new Set([...floors, floor])).sort((a, b) => a - b).map((f) => (
        <option key={f} value={f}>
          {floorName(main, f)}
        </option>
      ))}
      {!floors.includes(top + 1) && floor !== top + 1 && <option value={top + 1}>{floorName(main, top + 1)} (baru)</option>}
    </>
  );
}

// ---------- Kartu per import ----------

function ImportCard({
  imp,
  header,
  rows,
  main,
  readOnly,
  projectName,
  onSite,
  onRename,
  onFloor,
  onMerge,
  onDelete,
  onFullscreen,
}: {
  onFullscreen?: (open: boolean) => void;
  imp: RabDxfImport;
  header: RabHeader;
  rows: RabWorkItem[];
  main: RabSiteModel;
  readOnly: boolean;
  projectName?: string;
  onSite: (s: RabSiteModel) => void;
  onRename: (name: string) => void;
  onFloor: (f: number) => void;
  onMerge: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [openSig, setOpenSig] = useState(0);
  const [full, setFull] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const archived = imp.status === 'MASUK';
  const changedSince = archived && imp.merged_at && imp.updated_at > imp.merged_at;
  const area = areaOf(imp.site);
  const nOpen = imp.site.rooms.reduce((a, r) => a + (r.openings || []).reduce((b, o) => b + (Number(o.count) || 0), 0), 0);
  return (
    <div className={`rounded-card border p-3 ${archived ? 'border-slate-200 bg-slate-50' : 'border-primary/40 bg-white'}`} data-testid="dxf-import-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {readOnly ? (
              <span className="font-semibold text-slate-900">{imp.name}</span>
            ) : (
              <input
                className="h-9 min-w-[10rem] flex-1 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm font-semibold text-slate-900"
                defaultValue={imp.name}
                onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== imp.name && onRename(e.target.value.trim())}
                aria-label="Nama import"
              />
            )}
            {archived ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800" data-testid="dxf-status">
                <Archive className="h-3.5 w-3.5" /> Sudah masuk ({imp.merged_mode === 'TIMPA' ? 'timpa' : 'tambah'}) · arsip
              </span>
            ) : (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900" data-testid="dxf-status">
                Draft
              </span>
            )}
            {changedSince && <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-semibold text-sky-900">Diedit lagi setelah masuk</span>}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {imp.file_name} · {imp.site.rooms.length} ruangan · {fmt(area)} m² · {nOpen} pintu/jendela
            {archived && ` · dihapus otomatis dalam ${archiveDaysLeft(imp)} hari bila tidak diedit, atau setelah ada 2 import baru`}
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          Lantai tujuan
          <select className="h-9 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900" disabled={readOnly} value={imp.floor} onChange={(e) => onFloor(Number(e.target.value))} data-testid="dxf-floor">
            <FloorOptions main={main} floor={imp.floor} />
          </select>
        </label>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={btnSecondary}
          onClick={() => {
            setOpen(true);
            setOpenSig((n) => n + 1);
          }}
          data-testid="dxf-edit"
        >
          <Maximize2 /> Edit di Editor DWG
        </button>
        <button type="button" className={btnSecondary} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <Layers /> {open ? 'Tutup pratinjau & RAB' : 'Lihat pratinjau & RAB'}
        </button>
        {!readOnly && (
          <button type="button" className={btnPrimary} onClick={onMerge} disabled={!imp.site.rooms.length} data-testid="dxf-merge">
            <MoveRight /> {archived ? 'Masukkan ulang ke Canvas Utama' : 'Masukkan ke Canvas Utama'}
          </button>
        )}
        {!readOnly &&
          (confirmDel ? (
            <span className="inline-flex items-center gap-2">
              <button type="button" className={btnDanger} onClick={onDelete}>
                Ya, hapus
              </button>
              <button type="button" className={btnGhostSm} onClick={() => setConfirmDel(false)}>
                Batal
              </button>
            </span>
          ) : (
            <button type="button" className={btnGhostSm} onClick={() => setConfirmDel(true)} aria-label="Hapus import">
              <Trash2 /> Hapus
            </button>
          ))}
      </div>
      {/* PlanView selalu dipasang agar tombol Edit langsung membuka editor; pratinjau & RAB hanya saat dibuka. */}
      <div className={open ? 'mt-3 flex flex-col gap-3' : 'hidden'}>
        <PlanView
          site={imp.site}
          readOnly={readOnly}
          onChange={onSite}
          title={`Import ${imp.name}`}
          projectName={projectName}
          underlay={underlayOf(imp)}
          badge={`Import: ${imp.name} (terpisah dari denah utama)`}
          openSignal={openSig}
          onFullscreen={(on) => {
            startTransition(() => setFull(on));
            onFullscreen?.(on);
          }}
        />
        {open && (
          <RabFrozen on={full}>
            <ImportRab imp={imp} header={header} rows={rows} readOnly={readOnly} />
          </RabFrozen>
        )}
      </div>
    </div>
  );
}

// ---------- Saran RAB per import ----------

function ImportRab({ imp, header, rows, readOnly }: { imp: RabDxfImport; header: RabHeader; rows: RabWorkItem[]; readOnly: boolean }) {
  const { activeUser } = useAppData();
  const { rab, run } = useRabData();
  const priceOf = useMemo(() => makePriceFinder(rab?.rab_work_masters || [], rab?.rab_work_items || [], header.id, rab?.rab_historical_imports || []), [rab, header.id]);
  const sections = useMemo(() => buildAutoRab(imp.site, priceOf), [imp.site, priceOf]);
  const [detail, setDetail] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const total = sections.reduce((a, s) => a + sectionTotal(s), 0);
  const items = sections.reduce((a, s) => a + s.rows.filter((r) => r.type === 'ITEM').length, 0);
  const canUse = imp.status === 'MASUK';
  const existing = rows.filter((r) => (r.row_type || 'ITEM') === 'ITEM' && r.work_name.trim()).length;
  const apply = () =>
    run(async () => {
      // Tanpa ref sinkron DWG agar tidak tertimpa "Update RAB" dari denah utama.
      const secs = sections.map((s) => ({ ...s, title: `${s.title} (Import ${imp.name})`, rows: s.rows.map((r) => ({ ...r, ref: undefined })) }));
      const n = await appendDraftSections(activeUser, header.id, secs);
      setDone(n);
    }, 'Saran RAB import ditambahkan ke lembar');
  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="dxf-import-rab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          <b className="text-slate-900">RAB denah import</b>
          <span className="text-slate-500">
            {' '}
            · {sections.length} bagian · {items} item · <b className="text-slate-800">{formatRupiah(total)}</b>
          </span>
        </div>
        <button type="button" className="text-sm font-semibold text-sky-700 underline-offset-2 hover:underline" onClick={() => setDetail((v) => !v)}>
          {detail ? 'Tutup rincian' : 'Lihat rincian'}
        </button>
      </div>
      {detail && (
        <div className="overflow-x-auto rounded-control border border-slate-200">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-2 py-1.5">Uraian</th>
                <th className="px-2 py-1.5 text-right">Volume</th>
                <th className="px-2 py-1.5">Satuan</th>
                <th className="px-2 py-1.5 text-right">Harga</th>
                <th className="px-2 py-1.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((s, si) => (
                <React.Fragment key={s.key}>
                  <tr className="border-t border-slate-200 bg-slate-100/70 font-bold">
                    <td className="px-2 py-1.5" colSpan={4}>
                      {String.fromCharCode(65 + si)}. {s.title}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{formatRupiah(sectionTotal(s))}</td>
                  </tr>
                  {s.rows.map((r, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="px-2 py-1">{r.name}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{r.type === 'ITEM' ? fmt(r.volume) : ''}</td>
                      <td className="px-2 py-1">{r.type === 'ITEM' ? r.unit : ''}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{r.type === 'ITEM' ? (r.price ? formatRupiah(r.price) : <span className="text-amber-700">isi nanti</span>) : ''}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{r.type === 'ITEM' && r.price ? formatRupiah(r.price * r.volume) : ''}</td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnSecondary} onClick={apply} disabled={!canUse || !sections.length} data-testid="dxf-rab-apply">
            <ClipboardList /> Pakai ke lembar RAB
          </button>
          <p className="min-w-0 flex-1 text-xs text-slate-500">
            {canUse
              ? `Ditambahkan sebagai bagian baru bertanda "(Import ${imp.name})"${existing ? `, di bawah ${existing} item yang sudah ada` : ''}.`
              : 'Bisa dipakai setelah denah ini dimasukkan ke canvas utama.'}
          </p>
        </div>
      )}
      {done != null && <p className="text-sm font-semibold text-emerald-700">{done} baris ditambahkan ke lembar RAB.</p>}
    </div>
  );
}

// ---------- Tinjau hasil baca DXF ----------

/**
 * 26 Des (Fariz): denah dari foto / PDF tidak punya jiplakan — garis dimensi, tulisan & perabot di gambar tidak bisa
 * dipisahkan dengan pasti dari garis lain. Berlaku juga untuk import foto lama yang jiplakannya terlanjur tersimpan.
 */
const underlayOf = (imp: RabDxfImport): number[] | undefined => (/\.dxf$/i.test(imp.file_name) ? imp.underlay : undefined);

function ReviewModal({ file, data, photo, main, onClose, onSave }: { file: string; data: DxfData; /** Hasil baca foto / PDF: gambarnya jadi latar. */ photo?: TracePhoto; main: RabSiteModel; onClose: () => void; onSave: (imp: RabDxfImport) => void }) {
  const hdrUnit = unitFromHeader(data.insunits);
  const [unit, setUnit] = useState(() => guessUnit(data));
  const [wallLayers, setWallLayers] = useState<string[]>(() => defaultWallLayers(data));
  const floors = floorList(main);
  const top = Math.max(...floors, 0);
  const [floor, setFloor] = useState<number>(floors.length === 1 && !main.rooms.length ? floors[0] : top + 1);
  const [height, setHeight] = useState(3);
  const [name, setName] = useState(file.replace(/\.(dxf|pdf|jpe?g|png|webp|heic|heif)$/i, ''));
  const det = useMemo(() => detectPlan(data, { unit, wallLayers }), [data, unit, wallLayers]);
  const [off, setOff] = useState<Set<string>>(() => new Set());
  const [names, setNames] = useState<Record<string, string>>({});
  const [ops, setOps] = useState<Record<string, { kind?: 'PINTU' | 'JENDELA' | 'SKIP'; width?: number }>>({});
  // Deteksi ulang → pilihan lama tidak berlaku.
  useEffect(() => {
    setOff(new Set());
    setNames({});
    setOps({});
  }, [det]);
  const usedLayers = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of data.segs) m.set(s.layer, (m.get(s.layer) || 0) + 1);
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [data]);

  const bb = useMemo(() => {
    const u = det.underlay;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const pts: number[] = [...u, ...det.rooms.flatMap((r) => r.poly.flat())];
    for (let i = 0; i + 1 < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]);
      x1 = Math.max(x1, pts[i]);
      y0 = Math.min(y0, pts[i + 1]);
      y1 = Math.max(y1, pts[i + 1]);
    }
    if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 10, h: 10 };
    const pad = Math.max(x1 - x0, y1 - y0) * 0.04 + 0.2;
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
  }, [det]);
  const ulPath = useMemo(() => {
    const u = det.underlay;
    const parts: string[] = [];
    for (let i = 0; i + 3 < u.length; i += 4) parts.push(`M${u[i]} ${u[i + 1]}L${u[i + 2]} ${u[i + 3]}`);
    return parts.join('');
  }, [det]);
  const fs = Math.max(bb.w, bb.h) / 60;

  const save = () => {
    const site = buildImportSite(main, det, { floor, height, rooms: new Set(det.rooms.filter((r) => !off.has(r.key)).map((r) => r.key)), names, openings: ops, uid: rabUid });
    const t = nowIso();
    onSave({ id: rabUid(), name: name.trim() || file, file_name: file, floor, unit_m: unit, status: 'DRAFT', created_at: t, updated_at: t, site, ...(photo ? {} : { underlay: det.underlay }) });
  };
  const roomCount = det.rooms.filter((r) => !off.has(r.key)).length;

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-2 sm:p-4" role="dialog" aria-modal="true" aria-label="Tinjau import" data-testid="dxf-review">
      <div className="flex max-h-[96vh] w-full max-w-6xl flex-col gap-3 overflow-hidden rounded-sheet bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">Tinjau hasil baca {photo ? 'denah' : 'DXF'} · {file}</h3>
          <button type="button" className={btnGhostSm} onClick={onClose} aria-label="Tutup">
            <X />
          </button>
        </div>
        <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex min-h-[320px] flex-col gap-2">
            <svg viewBox={`${bb.x} ${bb.y} ${bb.w} ${bb.h}`} className="h-[52vh] w-full rounded-card border border-slate-200 bg-slate-50" data-testid="dxf-review-preview">
              {photo ? (
                <image href={photo.url} x={-det.origin[0]} y={det.origin[1]} width={photo.w} height={photo.h} opacity={0.55} preserveAspectRatio="none" />
              ) : (
                <path d={ulPath} fill="none" stroke="#94a3b8" strokeWidth={Math.max(bb.w, bb.h) / 900} />
              )}
              {det.rooms.map((r, i) => {
                const on = !off.has(r.key);
                const c = r.poly.reduce((a, p) => [a[0] + p[0] / r.poly.length, a[1] + p[1] / r.poly.length], [0, 0]);
                return (
                  <g key={r.key} onClick={() => setOff((s) => { const n = new Set(s); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })} className="cursor-pointer">
                    <polygon points={r.poly.map((p) => p.join(',')).join(' ')} fill={on ? `hsl(${(i * 67) % 360} 70% 60% / 0.28)` : 'transparent'} stroke={on ? '#0f172a' : '#cbd5e1'} strokeWidth={Math.max(bb.w, bb.h) / 400} strokeDasharray={on ? undefined : `${fs / 2}`} />
                    <text x={c[0]} y={c[1]} fontSize={fs} textAnchor="middle" fill={on ? '#0f172a' : '#94a3b8'} fontWeight={700}>
                      {names[r.key] ?? r.name}
                    </text>
                  </g>
                );
              })}
              {det.openings.map((o) => {
                const k = ops[o.key]?.kind ?? o.kind;
                if (k === 'SKIP') return null;
                return <circle key={o.key} cx={o.cx} cy={o.cy} r={fs / 2.5} fill={k === 'PINTU' ? '#dc2626' : '#2563eb'} opacity={0.85} />;
              })}
            </svg>
            <p className="text-xs text-slate-500">
              Klik ruangan di gambar untuk memakai / tidak memakai. Titik merah = pintu, biru = jendela. {photo ? 'Gambarnya hanya latar di sini dan tidak ikut disimpan. Garis dimensi dan tulisan di gambar tidak masuk ke Editor DWG.' : 'Garis abu-abu = gambar DXF asli (jadi jiplakan di Editor DWG).'}
              {det.wallT > 0 && ` Dinding garis ganda terbaca ±${Math.round(det.wallT * 100)} cm; ukuran ruangan diambil di as dinding.`}
            </p>
            {det.warnings.map((w) => (
              <p key={w} className="flex items-start gap-2 rounded-control bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
              </p>
            ))}
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Nama import
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Lantai tujuan
                <select className={selectCls} value={floor} onChange={(e) => setFloor(Number(e.target.value))} data-testid="dxf-review-floor">
                  {floors.map((f) => (
                    <option key={f} value={f}>
                      {floorName(main, f)}
                    </option>
                  ))}
                  <option value={top + 1}>{floorName(main, top + 1)} (baru)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Tinggi dinding (m)
                <input className={inputCls} type="number" step={0.1} min={1} value={height} onChange={(e) => setHeight(Number(e.target.value) || 3)} />
              </label>
              {!photo && <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Satuan gambar DXF {hdrUnit ? '(terbaca dari file)' : '(tidak tertulis di file, ditebak dari ukuran gambar)'}
                <select className={selectCls} value={unit} onChange={(e) => setUnit(Number(e.target.value))} data-testid="dxf-review-unit">
                  {UNITS.map((u) => (
                    <option key={u.m} value={u.m}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </label>}
            </div>
            {!photo && <div>
              <div className="mb-1 text-xs font-semibold text-slate-600">Layer dinding (dipakai untuk mencari ruangan)</div>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                {usedLayers.map(([l, n]) => {
                  const on = wallLayers.includes(l);
                  return (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setWallLayers((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]))}
                      className={`min-h-[30px] rounded-full border px-2.5 text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-500'}`}
                    >
                      {l} <span className="font-normal text-slate-400">{n}</span>
                    </button>
                  );
                })}
              </div>
            </div>}
            <div>
              <div className="mb-1 text-xs font-semibold text-slate-600">
                Ruangan ({roomCount} dari {det.rooms.length}) · ukuran dalam meter
              </div>
              <div className="flex flex-col gap-1">
                {det.rooms.map((r) => {
                  const xs = r.poly.map((p) => p[0]);
                  const ys = r.poly.map((p) => p[1]);
                  const w = Math.max(...xs) - Math.min(...xs);
                  const l = Math.max(...ys) - Math.min(...ys);
                  const on = !off.has(r.key);
                  return (
                    <div key={r.key} className={`flex items-center gap-2 rounded-control border px-2 py-1 ${on ? 'border-slate-200' : 'border-dashed border-slate-200 opacity-60'}`}>
                      <input type="checkbox" checked={on} onChange={() => setOff((s) => { const n = new Set(s); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })} aria-label={`Pakai ${r.name}`} />
                      <input className="h-8 min-w-0 flex-1 rounded-control border border-slate-200 px-2 text-sm" value={names[r.key] ?? r.name} onChange={(e) => setNames((m) => ({ ...m, [r.key]: e.target.value }))} list={`dxf-names-${r.key}`} />
                      <datalist id={`dxf-names-${r.key}`}>
                        {r.texts.map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                      <span className="shrink-0 text-xs tabular-nums text-slate-600">
                        {fmt(w)} × {fmt(l)} m{r.poly.length !== 4 ? ` · ${r.poly.length} sisi` : ''} · {fmt(r.area)} m²
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold text-slate-600">Pintu & jendela ({det.openings.length}) · lebar dalam cm</div>
              <div className="flex flex-col gap-1">
                {det.openings.map((o) => {
                  const ov = ops[o.key] || {};
                  const kind = ov.kind ?? o.kind;
                  return (
                    <div key={o.key} className="flex items-center gap-2 rounded-control border border-slate-200 px-2 py-1 text-sm">
                      <select className="h-8 rounded-control border border-slate-200 px-1 text-sm" value={kind} onChange={(e) => setOps((m) => ({ ...m, [o.key]: { ...m[o.key], kind: e.target.value as 'PINTU' | 'JENDELA' | 'SKIP' } }))}>
                        <option value="PINTU">Pintu</option>
                        <option value="JENDELA">Jendela</option>
                        <option value="SKIP">Abaikan</option>
                      </select>
                      <input
                        className="h-8 w-20 rounded-control border border-slate-200 px-2 text-right text-sm tabular-nums"
                        type="number"
                        step={5}
                        min={30}
                        value={Math.round((ov.width ?? o.width) * 100)}
                        onChange={(e) => setOps((m) => ({ ...m, [o.key]: { ...m[o.key], width: (Number(e.target.value) || 0) / 100 } }))}
                        aria-label="Lebar (cm)"
                      />
                      <span className="text-xs text-slate-500">cm</span>
                      <span className="min-w-0 flex-1 truncate text-xs text-slate-600">
                        {o.code ? `${o.code} · ` : ''}
                        {names[det.rooms[o.room]?.key] ?? det.rooms[o.room]?.name}
                        {o.guess ? ' · ditebak dari busur pintu' : ''}
                      </span>
                    </div>
                  );
                })}
                {!det.openings.length && <p className="text-xs text-slate-500">Tidak ada pintu/jendela yang terbaca. Bisa ditambah di Editor DWG.</p>}
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <span className="mr-auto text-xs text-slate-500">Disimpan sebagai denah import terpisah (Draft). Denah utama belum berubah.</span>
          <button type="button" className={btnSecondary} onClick={onClose}>
            Batal
          </button>
          <button type="button" className={btnPrimary} onClick={save} disabled={!roomCount} data-testid="dxf-review-save">
            <FileUp /> Simpan import ({roomCount} ruangan)
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Masukkan ke canvas utama ----------

const sheetBody = 'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-4';
const sheetFoot = 'grid shrink-0 grid-cols-2 gap-3 border-t border-slate-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]';
const sheetLabel = 'block text-xs font-semibold uppercase tracking-wide text-slate-600';

/** Langkah 1: pastikan proyek & lantainya benar sebelum denah import menyentuh canvas utama. */
function MergeTarget({ imp, main, projectName, onFloor, onClose, onNext }: { imp: RabDxfImport; main: RabSiteModel; projectName: string; onFloor: (f: number) => void; onClose: () => void; onNext: () => void }) {
  const [sure, setSure] = useState(false);
  const old = useMemo(() => main.rooms.filter((r) => (r.floor ?? 1) === imp.floor), [main, imp.floor]);
  const fl = floorName(main, imp.floor);
  const others = floorList(main).filter((f) => f !== imp.floor && main.rooms.some((r) => (r.floor ?? 1) === f));
  const names = (rooms: RabSiteModel['rooms']) => rooms.map((r) => r.name.trim()).join(', ');
  return (
    <>
      <div className={sheetBody}>
        <div className="rounded-card border border-slate-200 bg-slate-50 p-3" data-testid="dxf-target-check">
          <span className={sheetLabel}>Proyek tujuan</span>
          <b className="mt-1 block break-words text-base leading-snug text-slate-900" data-testid="dxf-target-project">
            {projectName}
          </b>
          <label className="mt-3 flex flex-col gap-1.5 border-t border-slate-200 pt-3">
            <span className={sheetLabel}>Lantai tujuan</span>
            <select
              className={`${selectCls} font-semibold`}
              value={imp.floor}
              onChange={(e) => {
                setSure(false);
                onFloor(Number(e.target.value));
              }}
              data-testid="dxf-target-floor"
            >
              <FloorOptions main={main} floor={imp.floor} />
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[
            { title: `${fl} sekarang`, rooms: old },
            { title: 'Denah import', rooms: imp.site.rooms },
          ].map((c) => (
            <figure key={c.title} className="flex min-w-0 flex-col gap-2 rounded-card border border-slate-200 p-3">
              <b className="break-words text-sm font-semibold text-slate-900">{c.title}</b>
              <FloorThumb rooms={c.rooms} className="h-32 w-full" />
              <figcaption className="text-xs text-slate-600">
                <b className="block text-sm font-semibold text-slate-900">{c.rooms.length ? `${c.rooms.length} ruangan` : 'Belum ada ruangan'}</b>
                <span className="line-clamp-3">{names(c.rooms)}</span>
              </figcaption>
            </figure>
          ))}
        </div>
        {others.length > 0 && <p className="text-xs italic text-slate-600">Lantai lain ({others.map((f) => floorName(main, f)).join(', ')}) tidak berubah.</p>}
        <label className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-card border-[1.5px] px-3 py-2 text-sm font-semibold text-slate-900 ${sure ? 'border-primary bg-primary/20' : 'border-slate-200 bg-white'}`}>
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-primary" checked={sure} onChange={(e) => setSure(e.target.checked)} data-testid="dxf-target-sure" />
          <span className="min-w-0 break-words">
            Benar, masukkan ke {fl}, {projectName}
          </span>
        </label>
      </div>
      <div className={sheetFoot}>
        <button type="button" className={btnSecondary} onClick={onClose}>
          Batal
        </button>
        <button type="button" className={btnBrand} disabled={!sure} onClick={onNext} data-testid="dxf-target-next">
          Lanjut <ArrowRight className="text-brand-amber" />
        </button>
      </div>
    </>
  );
}

const MERGE_STEPS = ['Konfirmasi tujuan', 'Cara masuk'];

/** Tujuan dipastikan dulu; perbandingan RAB baru dihitung di langkah 2. */
function MergeModal(props: Omit<Parameters<typeof MergeOptions>[0], 'onBack'> & { onFloor: (floor: number) => void; onClose: () => void }) {
  const { imp, main, header, projectName, onClose, onFloor } = props;
  const [ok, setOk] = useState(false);
  const [pull, setPull] = useState(0);
  const from = useRef<number | null>(null);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Konfirmasi Import Denah" data-testid="dxf-merge-modal">
      <div
        className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-sheet bg-white shadow-xl sm:rounded-sheet"
        style={pull ? { transform: `translateY(${pull}px)` } : undefined}
        data-testid="dxf-merge-sheet"
      >
        {/* HP: tarik gagang ke bawah untuk menutup. */}
        <div
          className="flex h-6 shrink-0 touch-none items-center justify-center sm:hidden"
          onPointerDown={(e) => {
            from.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => from.current !== null && setPull(Math.max(0, e.clientY - from.current))}
          onPointerUp={() => {
            from.current = null;
            if (pull > 90) onClose();
            else setPull(0);
          }}
          onPointerCancel={() => {
            from.current = null;
            setPull(0);
          }}
          aria-hidden
          data-testid="dxf-merge-grip"
        >
          <span className="h-1 w-10 rounded-full bg-slate-300" />
        </div>
        <div className="flex shrink-0 flex-col gap-3 px-4 pb-3 sm:pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 break-words text-lg font-bold leading-snug text-slate-900">{ok ? `Masukkan "${imp.name}" ke canvas utama` : 'Konfirmasi Import Denah'}</h3>
            <button type="button" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-900 shadow-sm hover:bg-slate-50" onClick={onClose} aria-label="Tutup">
              <X className="h-5 w-5" />
            </button>
          </div>
          <StepBar steps={MERGE_STEPS} at={ok ? 1 : 0} />
        </div>
        {ok ? <MergeOptions {...props} onBack={() => setOk(false)} /> : <MergeTarget imp={imp} main={main} projectName={projectName || header.rab_code} onFloor={onFloor} onClose={onClose} onNext={() => setOk(true)} />}
      </div>
    </div>
  );
}

function MergeOptions({
  imp,
  main,
  header,
  rows,
  projectName,
  onBack,
  onConfirm,
}: {
  projectName?: string;
  imp: RabDxfImport;
  main: RabSiteModel;
  header: RabHeader;
  rows: RabWorkItem[];
  onBack: () => void;
  onConfirm: (mode: 'TAMBAH' | 'TIMPA', dx: number, dy: number) => void;
}) {
  void rows;
  const hasOld = main.rooms.some((r) => (r.floor ?? 1) === imp.floor);
  const [mode, setMode] = useState<'TAMBAH' | 'TIMPA'>(hasOld && imp.status === 'MASUK' ? 'TIMPA' : 'TAMBAH');
  const [dx, setDx] = useState(0);
  const [dy, setDy] = useState(0);
  const rep: MergeReport = useMemo(() => compareForMerge(main, imp, mode, dx, dy), [main, imp, mode, dx, dy]);
  const { rab } = useRabData();
  const priceOf = useMemo(() => makePriceFinder(rab?.rab_work_masters || [], rab?.rab_work_items || [], header.id, rab?.rab_historical_imports || []), [rab, header.id]);
  const rabBefore = useMemo(() => buildAutoRab(main, priceOf).reduce((a, s) => a + sectionTotal(s), 0), [main, priceOf]);
  const rabAfter = useMemo(() => buildAutoRab(mergeImport(main, imp, mode, () => Math.random().toString(36).slice(2), dx, dy), priceOf).reduce((a, s) => a + sectionTotal(s), 0), [main, imp, mode, dx, dy, priceOf]);
  const changed = rep.changes.filter((c) => c.kind === 'UBAH');
  const added = rep.changes.filter((c) => c.kind === 'BARU');
  const removed = rep.changes.filter((c) => c.kind === 'HAPUS');
  const fl = floorName(main, imp.floor);
  const sz = (d?: { w: number; l: number; area: number }) => (d ? `${fmt(d.w)} × ${fmt(d.l)} m (${fmt(d.area)} m²)` : '-');
  const dArea = rep.areaAfter - rep.areaBefore;
  return (
    <>
      <div className={sheetBody}>
        {/* 26 Des: proyek & lantai tujuan disebut jelas, supaya denah tidak masuk ke proyek yang salah. */}
        <div className="rounded-card border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900" data-testid="dxf-merge-target">
          <span className={`${sheetLabel} mb-1`}>Tujuan</span>
          <b>{projectName || header.rab_code}</b> · {fl}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {(['TAMBAH', 'TIMPA'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-card border-2 p-3 text-left ${mode === m ? 'border-primary bg-primary/10' : 'border-slate-200'}`}
              data-testid={`dxf-mode-${m}`}
            >
              <div className="text-sm font-bold text-slate-900">{m === 'TAMBAH' ? 'Tambah' : `Timpa ${fl}`}</div>
              <div className="text-xs text-slate-600">
                {m === 'TAMBAH' ? 'Ruangan import ditambahkan; ruangan lama di lantai ini tetap ada.' : 'Ruangan lama di lantai ini diganti dengan denah import. Ruangan bernama sama tetap memakai data lamanya (id).'}
              </div>
            </button>
          ))}
        </div>
        {mode === 'TAMBAH' && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
              Geser X (m)
              <input className="h-9 w-24 rounded-control border-[1.5px] border-slate-200 px-2 text-sm" type="number" step={0.1} value={dx} onChange={(e) => setDx(Number(e.target.value) || 0)} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
              Geser Y (m)
              <input className="h-9 w-24 rounded-control border-[1.5px] border-slate-200 px-2 text-sm" type="number" step={0.1} value={dy} onChange={(e) => setDy(Number(e.target.value) || 0)} />
            </label>
            {hasOld && (
              <button
                type="button"
                className={btnSecondary}
                onClick={() => {
                  const o = besideOffset(main, imp);
                  setDx(o.dx);
                  setDy(o.dy);
                }}
              >
                Taruh di samping bangunan
              </button>
            )}
          </div>
        )}

        <div className="rounded-card border border-slate-200 p-3 text-sm" data-testid="dxf-merge-report">
          <div className="mb-2 font-bold text-slate-900">Yang akan berubah</div>
          <ul className="list-disc space-y-1 pl-5 text-slate-700">
            <li>
              Luas ruangan {fl}: {fmt(rep.areaBefore)} m² → <b>{fmt(rep.areaAfter)} m²</b> ({dArea >= 0 ? '+' : ''}
              {fmt(dArea)} m²)
            </li>
            <li>
              Perkiraan Saran RAB lengkap: {formatRupiah(rabBefore)} → <b>{formatRupiah(rabAfter)}</b> ({rabAfter - rabBefore >= 0 ? '+' : '−'}
              {formatRupiah(Math.abs(rabAfter - rabBefore))})
            </li>
            {added.length > 0 && <li>{added.length} ruangan baru: {added.map((c) => `${c.name} ${sz(c.after)}`).join('; ')}</li>}
            {removed.length > 0 && (
              <li className="text-red-700">
                {removed.length} ruangan lama dihapus karena tidak ada di denah import: {removed.map((c) => `${c.name} ${sz(c.before)}`).join('; ')}
              </li>
            )}
          </ul>
          {changed.length > 0 && (
            <div className="mt-3">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-800">
                <AlertTriangle className="h-4 w-4" /> {changed.length} ruangan berubah ukuran
              </div>
              <table className="w-full text-xs">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="py-1">Ruangan</th>
                    <th className="py-1">Sebelum</th>
                    <th className="py-1">Sesudah</th>
                    <th className="py-1 text-right">Selisih luas</th>
                  </tr>
                </thead>
                <tbody>
                  {changed.map((c) => {
                    const d = (c.after?.area || 0) - (c.before?.area || 0);
                    return (
                      <tr key={c.name} className="border-t border-slate-100">
                        <td className="py-1 font-semibold">{c.name}</td>
                        <td className="py-1 tabular-nums">{sz(c.before)}</td>
                        <td className="py-1 tabular-nums">{sz(c.after)}</td>
                        <td className="py-1 text-right tabular-nums">
                          {d >= 0 ? '+' : ''}
                          {fmt(d)} m²
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-1 text-xs text-slate-500">
                Penjelasan: ukuran di denah import diambil dari gambar DXF (as dinding) lalu diedit di Editor DWG; ukuran lama adalah yang ada di canvas utama sekarang. Volume ⚡ di lembar RAB
                (lantai, plafon, bata, plester, keliling, dll.) ikut berubah sesuai selisih ini.
              </p>
            </div>
          )}
          {mode === 'TIMPA' && !changed.length && !removed.length && !added.length && <p className="mt-2 text-xs text-slate-500">Ukuran semua ruangan sama dengan canvas utama.</p>}
          {rep.overlaps.length > 0 && (
            <p className="mt-2 flex items-start gap-2 rounded-control bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Bertumpuk dengan ruangan lama: {rep.overlaps.join(', ')}. Geser posisinya, atau pilih Timpa bila ini gambar yang sama.
            </p>
          )}
        </div>
        {mode === 'TIMPA' && hasOld && <p className="text-xs text-slate-600">Isi {fl} yang sekarang disimpan 7 hari di bagian <b>Versi denah</b> dan bisa dipulihkan.</p>}
        <p className="text-xs text-slate-500">Setelah masuk, import ini jadi arsip (masih bisa diedit & dimasukkan ulang). Arsip dihapus otomatis bila sudah ada 2 import lebih baru atau 14 hari tidak diedit.</p>
      </div>
      <div className={sheetFoot}>
        <button type="button" className={btnSecondary} onClick={onBack} data-testid="dxf-merge-back">
          Kembali
        </button>
        <button type="button" className={mode === 'TIMPA' ? btnDanger : btnBrand} onClick={() => onConfirm(mode, dx, dy)} data-testid="dxf-merge-confirm">
          {mode === 'TIMPA' ? `Timpa ${fl}` : 'Tambahkan'} <ArrowRight className={mode === 'TIMPA' ? '' : 'text-brand-amber'} />
        </button>
      </div>
    </>
  );
}
