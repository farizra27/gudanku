'use client';

/**
 * Foto / PDF denah → ruangan: 1. luruskan foto, 2. skala dari ukuran yang diketahui, 3. periksa dinding.
 * Pembacaannya di rabTrace.ts, seluruhnya di perangkat ini. Hasilnya masuk ke layar tinjau Import DXF.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Eraser, Hand, Maximize, Minus, PencilLine, Plus, RotateCw, Ruler, Trash2, Undo2, X } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DxfData } from '@/lib/rab/rabDxfImport';
import { centroidOf, pointInPoly, type Pt } from '@/lib/rab/rabGeom';
import { openPdf, pdfPage, scaleFromDims } from '@/lib/rab/rabPdfRead';
import { binarize, skewAngle, toGray, traceRooms, traceToDxf, wallMask, warp, type TraceFix, type WallStyle } from '@/lib/rab/rabTrace';
import { fmt } from '@/lib/rab/rabRooms';
import { btnGhostSm, btnPrimary, btnSecondary, inputCls, selectCls } from './RabUi';
import { usePanZoom } from './usePanZoom';

/** Latar layar tinjau: alamat gambar & ukurannya (m). */
export interface TracePhoto {
  url: string;
  w: number;
  h: number;
}
interface Img {
  canvas: HTMLCanvasElement;
  url: string;
  w: number;
  h: number;
}
interface Work extends Img {
  bin: Uint8Array;
  texts: { x: number; y: number; text: string; h: number }[];
}
type Step = 'FOTO' | 'SKALA' | 'DINDING';
const MAX = 1800;
const STYLES: { v: WallStyle; label: string }[] = [
  { v: 'AUTO', label: 'Otomatis' },
  { v: 'TEBAL', label: 'Dinding tebal / hitam' },
  { v: 'GANDA', label: 'Dinding dua garis' },
  { v: 'TUNGGAL', label: 'Dinding satu garis' },
];

const toUrl = (c: HTMLCanvasElement) => new Promise<string>((res, rej) => c.toBlob((b) => (b ? res(URL.createObjectURL(b)) : rej(new Error('Gambar terlalu besar untuk perangkat ini.'))), 'image/jpeg', 0.85));
const wait = () => new Promise((r) => setTimeout(r, 30));
const num = (s: string) => Number(s.replace(',', '.'));

export function PlanTraceModal({ file, onClose, onDone }: { file: File; onClose: () => void; onDone: (data: DxfData, photo: TracePhoto) => void }) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const [step, setStep] = useState<Step>(isPdf ? 'SKALA' : 'FOTO');
  const [busy, setBusy] = useState('Membuka file…');
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState<Img | null>(null);
  const [quad, setQuad] = useState<Pt[]>([]);
  const [work, setWork] = useState<Work | null>(null);
  const doc = useRef<PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [ruler, setRuler] = useState<[Pt, Pt]>([[0, 0], [1, 0]]);
  const [real, setReal] = useState('');
  /** Foto: ukuran kedua (garis biru, tegak) supaya perbandingan lebar & tinggi ikut benar. */
  const [ruler2, setRuler2] = useState<[Pt, Pt]>([[0, 0], [0, 1]]);
  const [real2, setReal2] = useState('');
  /** Skala dari PDF: garis ukurnya, atau tulisan 1:n. */
  const [auto, setAuto] = useState<{ from: string; px: number } | null>(null);
  const [style, setStyle] = useState<WallStyle>('AUTO');
  const [round, setRound] = useState(0.05);
  const [fixes, setFixes] = useState<TraceFix[]>([]);
  const urls = useRef<string[]>([]);
  const keep = useRef('');
  useEffect(
    () => () => {
      urls.current.filter((u) => u !== keep.current).forEach((u) => URL.revokeObjectURL(u));
      void doc.current?.loadingTask.destroy();
    },
    []
  );

  const guard = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setErr('');
    await wait();
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal membaca gambar.');
    }
    setBusy('');
  };

  /** Pasang gambar kerja: hitam-putih + garis skala awal selebar isi gambar. */
  const install = async (canvas: HTMLCanvasElement, texts: Work['texts'], reset = true) => {
    const w = canvas.width;
    const h = canvas.height;
    const bin = binarize(toGray(canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data, w, h));
    const url = await toUrl(canvas);
    urls.current.push(url);
    setWork({ canvas, url, w, h, bin, texts });
    setFixes([]);
    if (!reset) return bin;
    setRuler([[w * 0.25, h * 0.45], [w * 0.75, h * 0.45]]);
    setRuler2([[w * 0.2, h * 0.25], [w * 0.2, h * 0.75]]);
    return bin;
  };

  const showPage = (n: number) =>
    guard(`Membaca halaman ${n}…`, async () => {
      const p = await pdfPage(doc.current!, n);
      setPage(n);
      const bin = await install(p.canvas, p.texts);
      const d = scaleFromDims(bin, p.canvas.width, p.canvas.height, p.texts);
      setAuto(d ? { from: `Skala terbaca dari ${d.n} garis ukur di PDF.`, px: d.px } : p.px ? { from: `Skala 1:${p.scale} tertulis di PDF.`, px: p.px } : null);
    });

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (isPdf) {
      void guard('Membuka PDF…', async () => {
        doc.current = await openPdf(file);
        setPages(doc.current.numPages);
      }).then(() => (doc.current ? showPage(1) : undefined));
      return;
    }
    void guard('Membuka foto…', async () => {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
        throw new Error('Foto tidak bisa dibaca. Pakai JPG atau PNG.');
      });
      const k = Math.min(1, 2600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
      const url = await toUrl(c);
      urls.current.push(url);
      setPhoto({ canvas: c, url, w: c.width, h: c.height });
      setQuad([[0, 0], [c.width, 0], [c.width, c.height], [0, c.height]]);
    });
  }, []);

  const straighten = () =>
    guard('Meluruskan foto…', async () => {
      const P = photo!;
      const D = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const W0 = (D(quad[0], quad[1]) + D(quad[3], quad[2])) / 2;
      const H0 = (D(quad[0], quad[3]) + D(quad[1], quad[2])) / 2;
      const k = Math.min(3, MAX / Math.max(W0, H0));
      const w = Math.round(W0 * k);
      const h = Math.round(H0 * k);
      const src = P.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, P.w, P.h).data;
      let out = warp(src, P.w, P.h, 4, quad, w, h);
      // Sisa kemiringan kecil diluruskan otomatis.
      const deg = skewAngle(binarize(toGray(out, w, h)), w, h);
      if (Math.abs(deg) >= 0.15) {
        const c = Math.cos((deg * Math.PI) / 180);
        const s = Math.sin((deg * Math.PI) / 180);
        const R = (x: number, y: number): Pt => [w / 2 + (x - w / 2) * c - (y - h / 2) * s, h / 2 + (x - w / 2) * s + (y - h / 2) * c];
        out = warp(out, w, h, 4, [R(0, 0), R(w, 0), R(w, h), R(0, h)], w, h);
      }
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      cv.getContext('2d', { willReadFrequently: true })!.putImageData(new ImageData(out as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
      await install(cv, []);
      setStep('SKALA');
    });

  const span = Math.hypot(ruler[1][0] - ruler[0][0], ruler[1][1] - ruler[0][1]);
  /** Perbesaran tegak yang membuat dua ukuran cocok; 1 = tidak dipakai, 0 = kedua ukuran bertentangan. */
  const stretch = useMemo(() => {
    const [L1, L2] = [num(real), num(real2)];
    if (isPdf || !(L1 > 0) || !(L2 > 0)) return 1;
    const q = ([a, b]: [Pt, Pt]) => [(a[0] - b[0]) ** 2, (a[1] - b[1]) ** 2];
    const [a, b] = q(ruler);
    const [c, d] = q(ruler2);
    // a·X + b·Y = L1², c·X + d·Y = L2² (X, Y = kuadrat meter per piksel mendatar & tegak)
    const D = a * d - b * c;
    if (Math.abs(D) < 0.05 * (a + b) * (c + d)) return 0;
    const X = (L1 * L1 * d - b * L2 * L2) / D;
    const Y = (a * L2 * L2 - L1 * L1 * c) / D;
    const k = X > 0 && Y > 0 ? Math.sqrt(Y / X) : 0;
    return k > 0.6 && k < 1.6 ? k : 0;
  }, [isPdf, real, real2, ruler, ruler2]);
  /** Lanjut dari skala: foto ditarik tegak dulu bila dua ukuran menunjukkan perbandingannya belum pas. */
  const toWalls = () =>
    guard('Mencari dinding…', async () => {
      if (work && Math.abs(stretch - 1) > 0.002) {
        const h = Math.round(work.h * stretch);
        const cv = document.createElement('canvas');
        cv.width = work.w;
        cv.height = h;
        cv.getContext('2d', { willReadFrequently: true })!.drawImage(work.canvas, 0, 0, work.w, h);
        await install(cv, [], false);
        const f = (r: [Pt, Pt]): [Pt, Pt] => [[r[0][0], (r[0][1] * h) / work.h], [r[1][0], (r[1][1] * h) / work.h]];
        setRuler(f(ruler));
        setRuler2(f(ruler2));
      }
      setStep('DINDING');
    });
  const typed = num(real) > 0 && span > 5 ? span / num(real) : 0;
  const px = typed || auto?.px || 0;
  const okScale = px > 0 && stretch > 0 && !!work && work.w / px >= 1.5 && work.w / px <= 400;

  // ---- Langkah 3 ----
  const mask = useMemo(() => (step === 'DINDING' && work && px ? wallMask(work.bin, work.w, work.h, px, style) : null), [step, work, px, style]);
  const res = useMemo(() => (mask && work ? traceRooms(mask, work.bin, px, fixes, round) : null), [mask, work, px, fixes, round]);

  const finish = () => {
    if (!work || !mask || !res) return;
    keep.current = work.url;
    onDone(traceToDxf({ ...res, thin: mask.thin, texts: work.texts, px }), { url: work.url, w: work.w / px, h: work.h / px });
  };

  const steps: { k: Step; label: string }[] = [...(isPdf ? [] : [{ k: 'FOTO' as const, label: 'Luruskan' }]), { k: 'SKALA', label: 'Skala' }, { k: 'DINDING', label: 'Periksa dinding' }];
  const at = steps.findIndex((s) => s.k === step);
  const img = step === 'FOTO' ? photo : work;

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/50 sm:p-4" role="dialog" aria-modal="true" aria-label="Baca foto atau PDF denah" data-testid="trace-modal">
      <div className="flex h-[100dvh] w-full max-w-6xl flex-col gap-3 overflow-hidden bg-white p-3 shadow-xl sm:h-[94dvh] sm:rounded-sheet sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-slate-900">Baca denah · {file.name}</h3>
            <ol className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
              {steps.map((s, i) => (
                <li key={s.k} className={`inline-flex items-center gap-1.5 ${i === at ? 'text-slate-900' : 'text-slate-500'}`} aria-current={i === at ? 'step' : undefined}>
                  <span className={`grid h-5 w-5 place-items-center rounded-full text-[0.6875rem] ${i <= at ? 'bg-primary text-slate-900' : 'bg-slate-200 text-slate-600'}`}>{i + 1}</span>
                  {s.label}
                </li>
              ))}
            </ol>
          </div>
          <button type="button" className={btnGhostSm} onClick={onClose} aria-label="Tutup">
            <X />
          </button>
        </div>

        {step === 'SKALA' && work && (
          <div className="flex flex-wrap items-end gap-3 rounded-card border border-slate-200 bg-slate-50 p-3">
            {pages > 1 && (
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Halaman
                <select className={selectCls} value={page} disabled={!!busy} onChange={(e) => void showPage(Number(e.target.value))} data-testid="trace-page">
                  {Array.from({ length: pages }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i + 1} dari {pages}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex w-40 flex-1 flex-col gap-1 sm:w-44 sm:flex-none text-xs font-semibold text-slate-600">
              Panjang garis merah (m)
              <input className={inputCls} inputMode="decimal" placeholder={auto ? fmt(span / auto.px) : 'mis. 3,5'} value={real} onChange={(e) => setReal(e.target.value.replace(/[^\d.,]/g, ''))} data-testid="trace-real" />
            </label>
            {!isPdf && (
              <label className="flex w-40 flex-1 flex-col gap-1 sm:w-44 sm:flex-none text-xs font-semibold text-slate-600">
                Panjang garis biru (m)
                <input className={inputCls} inputMode="decimal" placeholder="disarankan" value={real2} onChange={(e) => setReal2(e.target.value.replace(/[^\d.,]/g, ''))} data-testid="trace-real2" />
              </label>
            )}
            <p className="min-w-0 flex-1 basis-64 text-xs text-slate-600">
              {auto && !typed ? (
                <>
                  <b className="text-slate-900">{auto.from}</b> Cek dengan menaruh garis merah di ukuran yang Anda tahu: sekarang terbaca {fmt(span / auto.px)} m. Kalau tidak cocok, isi panjang sebenarnya.
                </>
              ) : (
                <>
                  Tarik dua ujung garis merah ke ukuran yang Anda tahu, misalnya lebar rumah, lalu isi panjangnya.
                  {!isPdf && ' Untuk foto, taruh juga garis biru di ukuran tegak (panjang rumah) supaya kedua arah sama teliti.'}
                </>
              )}
              {stretch === 0 && <b className="block text-red-700">Dua ukuran ini tidak cocok satu sama lain. Pastikan satu mendatar, satu tegak, dan angkanya dalam meter.</b>}
              {px > 0 && stretch > 0 && !okScale && <b className="block text-red-700">Panjangnya tidak masuk akal untuk gambar ini. Cek lagi angkanya (dalam meter).</b>}
            </p>
          </div>
        )}
        {step === 'FOTO' && photo && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <p className="min-w-0 flex-1 basis-64">Tarik empat sudut ke pojok kertas (atau pojok terluar denah) supaya foto yang diambil miring jadi lurus. Kalau foto sudah lurus, langsung lanjut.</p>
            <button type="button" className={btnGhostSm} onClick={() => setQuad((q) => [q[3], q[0], q[1], q[2]])} data-testid="trace-rotate">
              <RotateCw /> Putar 90°
            </button>
          </div>
        )}

        <div className="relative min-h-0 flex-1 overflow-hidden rounded-card border border-slate-200 bg-slate-100">
          {img && (
            <Canvas
              key={img.url}
              img={img}
              step={step}
              quad={quad}
              setQuad={setQuad}
              ruler={ruler}
              setRuler={setRuler}
              ruler2={isPdf ? null : ruler2}
              setRuler2={setRuler2}
              fixes={fixes}
              setFixes={setFixes}
              px={px}
              rooms={res?.rooms ?? []}
              openings={res?.openings ?? []}
            />
          )}
          {busy && <div className="absolute inset-0 grid place-items-center bg-white/70 text-sm font-semibold text-slate-700">{busy}</div>}
          {err && (
            <div className="absolute inset-x-4 top-4 rounded-control border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
              {err}
            </div>
          )}
        </div>

        {step === 'DINDING' && mask && res && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
              Gambar dinding
              <select className={selectCls} value={style} onChange={(e) => setStyle(e.target.value as WallStyle)} data-testid="trace-style">
                {STYLES.map((s) => (
                  <option key={s.v} value={s.v}>
                    {s.label}
                    {s.v === 'AUTO' ? ` (${STYLES.find((x) => x.v === mask.style)!.label.replace('Dinding ', '')})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
              Bulatkan ukuran
              <select className={selectCls} value={round} onChange={(e) => setRound(Number(e.target.value))} data-testid="trace-round">
                {[0.01, 0.05, 0.1].map((v) => (
                  <option key={v} value={v}>
                    {v * 100} cm
                  </option>
                ))}
              </select>
            </label>
            <p className="min-w-0 flex-1 basis-64 text-xs text-slate-600" data-testid="trace-count">
              <b className="text-slate-900">{res.rooms.length} ruangan</b>, {res.openings.filter((o) => o.kind === 'PINTU').length} pintu, {res.openings.filter((o) => o.kind === 'JENDELA').length} jendela terbaca. Ruangan yang belum berwarna berarti dindingnya belum tertutup: pilih <b>Tambah dinding</b> lalu tarik garis di celahnya.
            </p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={btnSecondary} disabled={!!busy} onClick={() => (at > 0 ? setStep(steps[at - 1].k) : onClose())}>
            {at > 0 ? (
              <>
                <ArrowLeft /> Kembali
              </>
            ) : (
              'Batal'
            )}
          </button>
          {step === 'FOTO' && (
            <button type="button" className={btnPrimary} disabled={!!busy || !photo} onClick={() => void straighten()} data-testid="trace-next">
              Lanjut <ArrowRight />
            </button>
          )}
          {step === 'SKALA' && (
            <button type="button" className={btnPrimary} disabled={!!busy || !okScale} onClick={() => void toWalls()} data-testid="trace-next">
              Lanjut <ArrowRight />
            </button>
          )}
          {step === 'DINDING' && (
            <button type="button" className={btnPrimary} disabled={!!busy || !res?.rooms.length} onClick={finish} data-testid="trace-next">
              Tinjau ruangan <ArrowRight />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Tempat tulisan: titik berat bila di dalam ruangan, kalau tidak titik terlebar di dalamnya (ruangan L). */
function labelAt(P: Pt[]): Pt {
  const c = centroidOf(P);
  if (pointInPoly(P, c[0], c[1])) return c;
  let best: Pt = c;
  let wide = 0;
  const ys = P.map((p) => p[1]);
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  for (let k = 1; k < 20; k++) {
    const y = y0 + ((y1 - y0) * k) / 20;
    const xs = P.flatMap((p, i) => {
      const q = P[(i + 1) % P.length];
      return p[1] > y !== q[1] > y ? [p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1])] : [];
    }).sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2)
      if (xs[i + 1] - xs[i] > wide) {
        wide = xs[i + 1] - xs[i];
        best = [(xs[i] + xs[i + 1]) / 2, y];
      }
  }
  return best;
}

type Tool = 'GESER' | 'TAMBAH' | 'HAPUS';
type Drag = { k: 'Q'; i: number } | { k: 'R'; i: 0 | 1 } | { k: 'S'; i: 0 | 1 } | { k: 'F'; id: string; end: 'a' | 'b' };

function Canvas({
  img,
  step,
  quad,
  setQuad,
  ruler,
  setRuler,
  ruler2,
  setRuler2,
  fixes,
  setFixes,
  px,
  rooms,
  openings,
}: {
  img: Img;
  step: Step;
  quad: Pt[];
  setQuad: (q: Pt[]) => void;
  ruler: [Pt, Pt];
  setRuler: (r: [Pt, Pt]) => void;
  ruler2: [Pt, Pt] | null;
  setRuler2: (r: [Pt, Pt]) => void;
  fixes: TraceFix[];
  setFixes: React.Dispatch<React.SetStateAction<TraceFix[]>>;
  px: number;
  rooms: Pt[][];
  openings: { a: Pt; b: Pt; kind: 'PINTU' | 'JENDELA' }[];
}) {
  const pad = Math.max(img.w, img.h) * 0.03;
  const home = useMemo(() => ({ x: -pad, y: -pad, w: img.w + 2 * pad, h: img.h + 2 * pad }), [img, pad]);
  const z = usePanZoom(home, img.w / 40);
  const [tool, setTool] = useState<Tool>('GESER');
  const [drag, setDrag] = useState<Drag | null>(null);
  const [size, setSize] = useState({ w: 800, h: 500 });
  const [loupe, setLoupe] = useState<Pt | null>(null);
  /** Garis yang sedang ditarik (belum dihitung ke ruangan sampai dilepas). */
  const [draft, setDraft] = useState<TraceFix | null>(null);
  const n = useRef(0);
  useEffect(() => {
    const el = z.ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** 1 piksel layar dalam satuan gambar. */
  const u = 1 / Math.min(size.w / z.vb.w, size.h / z.vb.h);
  const list = draft ? [...fixes.filter((f) => f.id !== draft.id), draft] : fixes;

  const handles: { d: Drag; p: Pt }[] =
    step === 'FOTO'
      ? quad.map((p, i) => ({ d: { k: 'Q', i }, p }))
      : step === 'SKALA'
        ? ([0, 1] as const).flatMap((i): { d: Drag; p: Pt }[] => [{ d: { k: 'R', i }, p: ruler[i] }, ...(ruler2 ? [{ d: { k: 'S' as const, i }, p: ruler2[i] }] : [])])
        : list.flatMap((f): { d: Drag; p: Pt }[] => [
            { d: { k: 'F', id: f.id, end: 'a' }, p: f.a },
            { d: { k: 'F', id: f.id, end: 'b' }, p: f.b },
          ]);
  /** Garis hampir mendatar / tegak dibuat lurus. */
  const ortho = (o: Pt, p: Pt): Pt => {
    const dx = Math.abs(p[0] - o[0]);
    const dy = Math.abs(p[1] - o[1]);
    return dy < dx * 0.15 ? [p[0], o[1]] : dx < dy * 0.15 ? [o[0], p[1]] : p;
  };
  const apply = (d: Drag, p: Pt) => {
    const c: Pt = [Math.max(0, Math.min(img.w, p[0])), Math.max(0, Math.min(img.h, p[1]))];
    if (d.k === 'Q') setQuad(quad.map((q, i) => (i === d.i ? c : q)));
    else if (d.k === 'R') {
      const r: [Pt, Pt] = [...ruler];
      r[d.i] = ortho(ruler[d.i ? 0 : 1], c);
      setRuler(r);
    } else if (d.k === 'S') {
      const r: [Pt, Pt] = [...ruler2!];
      r[d.i] = ortho(r[d.i ? 0 : 1], c);
      setRuler2(r);
    } else {
      const f = draft?.id === d.id ? draft : fixes.find((x) => x.id === d.id);
      if (f) setDraft({ ...f, [d.end]: ortho(f[d.end === 'a' ? 'b' : 'a'], c) });
    }
  };
  const down = (e: React.PointerEvent) => {
    z.down(e);
    if (z.fingers() > 1) {
      setDrag(null);
      setDraft(null);
      setLoupe(null);
      return;
    }
    const p = z.toWorld(e.clientX, e.clientY);
    const R = (e.pointerType === 'touch' ? 26 : 14) / z.k();
    const hit = handles.map((h) => ({ h, d: Math.hypot(h.p[0] - p[0], h.p[1] - p[1]) })).filter((q) => q.d <= R).sort((a, b) => a.d - b.d)[0];
    if (hit) setDrag(hit.h.d);
    else if (step === 'DINDING' && tool !== 'GESER') {
      const id = `f${Date.now()}${n.current++}`;
      setDraft({ id, kind: tool, a: p, b: p });
      setDrag({ k: 'F', id, end: 'b' });
    }
  };
  const move = (e: React.PointerEvent) => {
    if (z.move(e, !drag)) return;
    if (!drag || z.fingers() !== 1) return;
    const p = z.toWorld(e.clientX, e.clientY);
    apply(drag, p);
    if (e.pointerType === 'touch') setLoupe(p);
  };
  const up = (e: React.PointerEvent) => {
    z.up(e);
    if (draft && drag) {
      const long = Math.hypot(draft.a[0] - draft.b[0], draft.a[1] - draft.b[1]) > 6 / z.k();
      const d = draft;
      setFixes((l) => (long ? (l.some((f) => f.id === d.id) ? l.map((f) => (f.id === d.id ? d : f)) : [...l, d]) : l.filter((f) => f.id !== d.id)));
      setDraft(null);
    }
    setDrag(null);
    setLoupe(null);
  };
  const colOf = (f: TraceFix) => (f.kind === 'TAMBAH' ? '#0284c7' : '#dc2626');
  const tb = (on: boolean) => `inline-flex min-h-[40px] items-center gap-1.5 rounded-control border px-3 text-xs font-semibold shadow-sm [&_svg]:h-4 [&_svg]:w-4 ${on ? 'border-primary bg-[#fdf6c4] text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`;
  const ic = 'grid h-10 w-10 place-items-center rounded-control border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 [&_svg]:h-4 [&_svg]:w-4';

  const layer = (
    <>
      <image href={img.url} x={0} y={0} width={img.w} height={img.h} preserveAspectRatio="none" opacity={step === 'DINDING' ? 0.6 : 1} />
      {step === 'DINDING' && (
        <>
          {rooms.map((P, i) => {
            const [cx, cy] = labelAt(P);
            const xs = P.map((p) => p[0]);
            const ys = P.map((p) => p[1]);
            return (
              <g key={i} data-testid="trace-room">
                <polygon points={P.map((p) => p.join(',')).join(' ')} fill={`hsl(${(i * 67) % 360} 75% 55% / 0.3)`} stroke="#0f172a" strokeWidth={1.8 * u} />
                <text x={cx} y={cy} fontSize={12 * u} textAnchor="middle" dominantBaseline="middle" fontWeight={700} fill="#0f172a" stroke="#fff" strokeWidth={3 * u} paintOrder="stroke">
                  {fmt((Math.max(...xs) - Math.min(...xs)) / px)} × {fmt((Math.max(...ys) - Math.min(...ys)) / px)}
                </text>
              </g>
            );
          })}
          {openings.map((o, i) => (
            <line key={i} x1={o.a[0]} y1={o.a[1]} x2={o.b[0]} y2={o.b[1]} stroke={o.kind === 'PINTU' ? '#16a34a' : '#ca8a04'} strokeWidth={5 * u} />
          ))}
          {list.map((f) => (
            <line key={f.id} x1={f.a[0]} y1={f.a[1]} x2={f.b[0]} y2={f.b[1]} stroke={colOf(f)} strokeWidth={4 * u} strokeDasharray={f.kind === 'HAPUS' ? `${8 * u} ${5 * u}` : undefined} />
          ))}
        </>
      )}
      {step === 'FOTO' && quad.length === 4 && <polygon points={quad.map((p) => p.join(',')).join(' ')} fill="rgb(250 204 21 / 0.12)" stroke="#ca8a04" strokeWidth={2 * u} />}
      {step === 'FOTO' && quad.length === 4 && (
        <text x={(quad[0][0] + quad[1][0]) / 2} y={(quad[0][1] + quad[1][1]) / 2} fontSize={13 * u} fontWeight={700} textAnchor="middle" dominantBaseline="middle" fill="#0f172a" stroke="#fff" strokeWidth={4 * u} paintOrder="stroke">
          ATAS
        </text>
      )}
      {step === 'SKALA' && <line x1={ruler[0][0]} y1={ruler[0][1]} x2={ruler[1][0]} y2={ruler[1][1]} stroke="#dc2626" strokeWidth={3 * u} />}
      {step === 'SKALA' && ruler2 && <line x1={ruler2[0][0]} y1={ruler2[0][1]} x2={ruler2[1][0]} y2={ruler2[1][1]} stroke="#0284c7" strokeWidth={3 * u} />}
      {handles.map((h, i) => (
        <g key={i}>
          <circle cx={h.p[0]} cy={h.p[1]} r={9 * u} fill="#fff" fillOpacity={0.55} stroke={step === 'FOTO' ? '#ca8a04' : h.d.k === 'F' ? colOf(list.find((f) => f.id === (h.d as { id: string }).id)!) : h.d.k === 'S' ? '#0284c7' : '#dc2626'} strokeWidth={2.5 * u} />
          <circle cx={h.p[0]} cy={h.p[1]} r={1.6 * u} fill="#0f172a" />
        </g>
      ))}
    </>
  );

  return (
    <>
      <svg ref={z.ref} viewBox={`${z.vb.x} ${z.vb.y} ${z.vb.w} ${z.vb.h}`} className={`absolute inset-0 h-full w-full touch-none select-none ${tool !== 'GESER' && step === 'DINDING' ? 'cursor-crosshair' : 'cursor-grab'}`} role="img" aria-label="Gambar denah" data-testid="trace-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {layer}
      </svg>
      {loupe && (
        <svg viewBox={`${loupe[0] - 28 * u} ${loupe[1] - 28 * u} ${56 * u} ${56 * u}`} className="pointer-events-none absolute left-3 top-3 h-32 w-32 rounded-full border-2 border-slate-800 bg-white shadow-lg" aria-hidden="true">
          {layer}
        </svg>
      )}
      {step === 'DINDING' && !loupe && (
        <div className="absolute left-2 top-2 flex max-w-[calc(100%-1rem)] flex-wrap gap-1.5" role="toolbar" aria-label="Alat dinding">
          <button type="button" className={tb(tool === 'GESER')} aria-pressed={tool === 'GESER'} onClick={() => setTool('GESER')}>
            <Hand /> Geser
          </button>
          <button type="button" className={tb(tool === 'TAMBAH')} aria-pressed={tool === 'TAMBAH'} onClick={() => setTool('TAMBAH')} data-testid="trace-add">
            <PencilLine /> Tambah dinding
          </button>
          <button type="button" className={tb(tool === 'HAPUS')} aria-pressed={tool === 'HAPUS'} onClick={() => setTool('HAPUS')} data-testid="trace-del">
            <Eraser /> Hapus dinding
          </button>
          {fixes.length > 0 && (
            <>
              <button type="button" className={tb(false)} onClick={() => setFixes((l) => l.slice(0, -1))} data-testid="trace-undo">
                <Undo2 /> Batalkan
              </button>
              <button type="button" className={tb(false)} onClick={() => setFixes([])} aria-label="Hapus semua garis tambahan">
                <Trash2 />
              </button>
            </>
          )}
        </div>
      )}
      {step === 'SKALA' && (
        <span className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-700 shadow-sm">
          <Ruler className="h-3.5 w-3.5" /> Cubit atau putar roda untuk memperbesar
        </span>
      )}
      <div className="absolute bottom-2 right-2 flex flex-col gap-1.5">
        <button type="button" className={ic} onClick={() => z.zoom(1.5)} aria-label="Perbesar">
          <Plus />
        </button>
        <button type="button" className={ic} onClick={() => z.zoom(1 / 1.5)} aria-label="Perkecil">
          <Minus />
        </button>
        <button type="button" className={ic} onClick={() => z.setVb(home)} aria-label="Tampilkan seluruh gambar">
          <Maximize />
        </button>
      </div>
    </>
  );
}
