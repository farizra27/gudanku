'use client';

/** Batch 26: jendela "PDF Penawaran Klien" — kop surat, gambar 3D, termin pembayaran, lalu unduh satu PDF A4. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ImagePlus, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import type { RabHeader, RabOffer, RabOfferCompany, RabOfferTerm } from '@/types/rab';
import { formatRp, type ClientOfferDoc } from '@/lib/rab/clientOffer';
import { offerLetterPdf, offerTerms, TERM_PRESETS, termAmounts, termsTotal, VALID_DAYS, type OfferImage } from '@/lib/rab/offerLetter';
import { updateOffer } from '@/lib/rab/rabStore';
import { downloadBlob } from '@/lib/rab/xlsxWriter';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import type { ViewKey } from './dwg3dExport';
import { CheckNotice } from './CheckPanel';
import { btnPrimary, DraftNumber, RabModal } from './RabUi';

const field = 'h-10 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25';
const area = `${field} h-auto min-h-[72px] py-2`;
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const chip = (on: boolean) =>
  `inline-flex min-h-[36px] items-center rounded-full border px-3 text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;
const btn = 'inline-flex min-h-[36px] items-center gap-1.5 rounded-control border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

const VIEWS: { k: ViewKey; label: string }[] = [
  { k: 'DEPAN_KIRI', label: 'Depan dari kiri' },
  { k: 'DEPAN_KANAN', label: 'Depan dari kanan' },
  { k: 'ATAS', label: 'Dari atas' },
  { k: 'BELAKANG', label: 'Belakang' },
];
/** Gambar yang masuk PDF paling banyak. */
const MAX_IMG = 5;

interface Shot {
  id: string;
  url: string;
  label: string;
  on: boolean;
}

async function draw(url: string, max: number, white: boolean): Promise<HTMLCanvasElement> {
  const im = new Image();
  im.src = url;
  await im.decode();
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(im.naturalWidth * k));
  c.height = Math.max(1, Math.round(im.naturalHeight * k));
  const g = c.getContext('2d')!;
  if (white) {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
  }
  g.drawImage(im, 0, 0, c.width, c.height);
  return c;
}
/** JPEG siap pasang di PDF; bagian transparan menjadi putih. */
async function toJpeg(url: string, max: number, caption?: string): Promise<OfferImage> {
  const c = await draw(url, max, true);
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
  if (!b) throw new Error('Gambar tidak bisa diolah.');
  return { data: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height, caption };
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-2.5 border-t border-slate-200 pt-4 first:border-t-0 first:pt-0">
    <h4 className="text-sm font-bold text-slate-900">{title}</h4>
    {children}
  </section>
);

export function OfferPdfModal({ header, doc, onClose, onCheck }: { header: RabHeader; doc: ClientOfferDoc; onClose: () => void; onCheck: () => void }) {
  const { activeUser, notify } = useAppData();
  const { rab } = useRabData();
  // Kop perusahaan diingat: RAB ini dulu, lalu RAB lain yang terakhir memakainya.
  const [o, setO] = useState<RabOffer>(() => {
    const own = header.offer || {};
    if (own.company) return own;
    const last = (rab?.rab_headers || []).filter((h) => h.id !== header.id && h.offer?.company).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))[0]?.offer;
    const name = header.site?.work_sheet?.company;
    return { ...own, company: last?.company ?? (name ? { name } : undefined), bank: own.bank ?? last?.bank, signer: own.signer ?? last?.signer, signer_role: own.signer_role ?? last?.signer_role };
  });
  const set = (p: Partial<RabOffer>) => setO((v) => ({ ...v, ...p }));
  const setCo = (p: Partial<RabOfferCompany>) => setO((v) => ({ ...v, company: { ...v.company, ...p } }));
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy3d, setBusy3d] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const urls = useRef<string[]>([]);
  const live = useRef(true);
  const hasPlan = !!header.site?.rooms?.length;

  const render = React.useCallback(async () => {
    if (!header.site?.rooms?.length) return;
    setBusy3d(true);
    try {
      const { renderViews } = await import('./dwg3dExport');
      const got = await renderViews(header.site, VIEWS.map((v) => v.k));
      if (!live.current) return;
      setShots((old) => [
        ...VIEWS.flatMap((v, i): Shot[] => {
          const b = got.get(v.k);
          if (!b) return [];
          const url = URL.createObjectURL(b);
          urls.current.push(url);
          return [{ id: v.k, url, label: v.label, on: old.find((x) => x.id === v.k)?.on ?? i < 3 }];
        }),
        ...old.filter((x) => x.id.startsWith('own')),
      ]);
    } catch (e) {
      console.error('[Penawaran] gambar 3D gagal', e);
      if (live.current) setErr('Gambar 3D tidak bisa dibuat di perangkat ini. Anda tetap bisa menambahkan foto sendiri.');
    } finally {
      if (live.current) setBusy3d(false);
    }
  }, [header.site]);
  useEffect(() => {
    live.current = true;
    void render();
    const list = urls.current;
    return () => {
      live.current = false;
      list.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const terms = offerTerms(o);
  const sum = termsTotal(terms);
  const amounts = useMemo(() => termAmounts(terms, doc.grandTotal), [terms, doc.grandTotal]);
  const setTerm = (i: number, p: Partial<RabOfferTerm>) => set({ terms: terms.map((t, k) => (k === i ? { ...t, ...p } : t)) });
  const picked = shots.filter((s) => s.on);

  const addPhotos = async (files: FileList | null) => {
    setErr('');
    try {
      const next: Shot[] = [];
      for (const f of Array.from(files || [])) {
        const url = URL.createObjectURL(f);
        urls.current.push(url);
        await draw(url, 8, false);
        next.push({ id: `own${url}`, url, label: 'Foto sendiri', on: true });
      }
      // Foto sendiri (mis. hasil Render Foto) didahulukan sebagai gambar utama.
      setShots((s) => [...next, ...s]);
    } catch {
      setErr('Berkas itu bukan gambar yang bisa dibaca.');
    }
  };
  const setLogo = async (f: File | undefined) => {
    if (!f) return;
    setErr('');
    const url = URL.createObjectURL(f);
    try {
      setCo({ logo: (await draw(url, 360, false)).toDataURL('image/png') });
    } catch {
      setErr('Berkas logo tidak bisa dibaca. Pakai PNG atau JPG.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const save = async () => {
    // Isian kosong dibuang supaya bawaannya tetap berlaku.
    const tidy = <T extends object>(v: T): T => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== '')) as T;
    const co = o.company ? tidy(o.company) : undefined;
    const next = tidy({ ...o, company: co && Object.keys(co).length ? co : undefined });
    if (JSON.stringify(next) !== JSON.stringify(header.offer || {})) await updateOffer(activeUser, header.id, next);
    return next;
  };
  const run = async () => {
    setErr('');
    setBusy(true);
    try {
      const offer = await save();
      const views: OfferImage[] = [];
      for (const s of picked.slice(0, MAX_IMG)) views.push(await toJpeg(s.url, 1600, s.id.startsWith('own') ? undefined : s.label));
      const logo = offer.company?.logo ? await toJpeg(offer.company.logo, 360) : null;
      const bytes = await offerLetterPdf(doc, offer, { logo, views });
      downloadBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), `Penawaran ${doc.project.name}.pdf`.replace(/[\\/:*?"<>|]/g, '-'));
      notify('PDF penawaran terunduh.', 'success');
      onClose();
    } catch (e) {
      console.error('[Penawaran] gagal', e);
      if (live.current) setErr(e instanceof Error ? e.message : 'PDF gagal dibuat.');
    } finally {
      if (live.current) setBusy(false);
    }
  };

  return (
    <RabModal
      size="lg"
      title="PDF Penawaran Klien"
      subtitle={`${doc.project.name} · ${formatRp(doc.grandTotal)}`}
      onClose={onClose}
      footer={
        <button type="button" className={btnPrimary} disabled={busy || busy3d || sum !== 100} onClick={() => void run()} data-testid="offer-download">
          <Download /> {busy ? 'Membuat PDF…' : busy3d ? 'Menunggu gambar 3D…' : 'Unduh PDF'}
        </button>
      }
    >
      <div className="flex flex-col gap-4" data-testid="offer-modal">
        {err && (
          <p role="alert" className="rounded-control bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {err}
          </p>
        )}
        <CheckNotice site={header.site} onOpen={onCheck} />
        <Section title="Kop surat">
          <div className="flex flex-wrap items-center gap-3">
            {o.company?.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={o.company.logo} alt="Logo perusahaan" className="h-14 max-w-[9rem] rounded-control border border-slate-200 object-contain p-1" />
            )}
            <label className={`${btn} cursor-pointer`}>
              <ImagePlus className="h-4 w-4" /> {o.company?.logo ? 'Ganti logo' : 'Pilih logo'}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => void setLogo(e.target.files?.[0])} data-testid="offer-logo" />
            </label>
            {o.company?.logo && (
              <button type="button" className={btn} onClick={() => setCo({ logo: undefined })}>
                <X className="h-4 w-4" /> Hapus logo
              </button>
            )}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className={lbl}>
              Nama perusahaan
              <input className={field} value={o.company?.name || ''} onChange={(e) => setCo({ name: e.target.value })} data-testid="offer-company" />
            </label>
            <label className={lbl}>
              Telepon, email
              <input className={field} value={o.company?.contact || ''} onChange={(e) => setCo({ contact: e.target.value })} data-testid="offer-contact" />
            </label>
            <label className={`${lbl} sm:col-span-2`}>
              Alamat
              <input className={field} value={o.company?.address || ''} onChange={(e) => setCo({ address: e.target.value })} data-testid="offer-address" />
            </label>
          </div>
        </Section>
        <Section title="Surat">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className={lbl}>
              Kepada
              <input className={field} value={o.to || ''} placeholder={doc.project.client !== '-' ? doc.project.client : 'Bapak/Ibu Pemilik Proyek'} onChange={(e) => set({ to: e.target.value })} data-testid="offer-to" />
            </label>
            <label className={lbl}>
              Nomor surat
              <input className={field} value={o.number || ''} placeholder={doc.rabCode} onChange={(e) => set({ number: e.target.value })} data-testid="offer-number" />
            </label>
            <label className={`${lbl} sm:col-span-2`}>
              Perihal
              <input className={field} value={o.subject || ''} placeholder={`Penawaran pekerjaan ${doc.project.name}`} onChange={(e) => set({ subject: e.target.value })} />
            </label>
            <label className={lbl}>
              Berlaku (hari)
              <DraftNumber value={o.valid_days ?? VALID_DAYS} decimals={0} onCommit={(v) => set({ valid_days: v > 0 ? Math.round(v) : undefined })} className={field} aria-label="Masa berlaku penawaran (hari)" />
            </label>
            <label className={lbl}>
              Lama pekerjaan (hari, 0 = tidak ditulis)
              <DraftNumber value={o.work_days ?? 0} decimals={0} onCommit={(v) => set({ work_days: v > 0 ? Math.round(v) : undefined })} className={field} aria-label="Lama pekerjaan (hari)" />
            </label>
            <label className={lbl}>
              Penanda tangan
              <input className={field} value={o.signer || ''} placeholder={doc.signer.name} onChange={(e) => set({ signer: e.target.value })} />
            </label>
            <label className={lbl}>
              Jabatan
              <input className={field} value={o.signer_role || ''} placeholder="Kontraktor" onChange={(e) => set({ signer_role: e.target.value })} />
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Isi biaya">
            <button type="button" role="radio" aria-checked={o.detail !== 'LENGKAP'} className={chip(o.detail !== 'LENGKAP')} onClick={() => set({ detail: undefined })} data-testid="offer-short">
              Ringkas per Bagian
            </button>
            <button type="button" role="radio" aria-checked={o.detail === 'LENGKAP'} className={chip(o.detail === 'LENGKAP')} onClick={() => set({ detail: 'LENGKAP' })} data-testid="offer-full">
              Dengan lampiran rincian
            </button>
          </div>
        </Section>
        <Section title="Gambar 3D">
          <p className="text-xs text-slate-500">
            {hasPlan ? 'Dibuat dari denah versi ini dengan warna cat dan keramiknya. ' : 'Versi ini belum punya denah, jadi gambar 3D tidak dibuat otomatis. '}
            Foto sendiri tidak disimpan di RAB. Paling banyak {MAX_IMG} gambar; gambar pertama tampil besar di halaman depan.
          </p>
          <div className="flex flex-wrap gap-2">
            <label className={`${btn} cursor-pointer`}>
              <ImagePlus className="h-4 w-4" /> Tambah foto
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => void addPhotos(e.target.files)} data-testid="offer-photo" />
            </label>
            {hasPlan && !busy3d && !shots.some((s) => !s.id.startsWith('own')) && (
              <button type="button" className={btn} onClick={() => void render()}>
                <RefreshCw className="h-4 w-4" /> Buat gambar 3D
              </button>
            )}
          </div>
          {busy3d && (
            <p role="status" className="text-xs font-semibold text-slate-600">
              Membuat gambar 3D…
            </p>
          )}
          {shots.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="offer-shots">
              {shots.map((s) => (
                <label key={s.id} className={`flex cursor-pointer flex-col gap-1 rounded-control border-2 p-1 text-xs font-semibold ${s.on ? 'border-primary text-slate-900' : 'border-slate-200 text-slate-500'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.url} alt={s.label} className={`aspect-[7/4] w-full rounded object-cover ${s.on ? '' : 'opacity-60'}`} />
                  <span className="flex items-center gap-1.5 px-0.5">
                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={s.on} disabled={!s.on && picked.length >= MAX_IMG} onChange={(e) => setShots((l) => l.map((x) => (x.id === s.id ? { ...x, on: e.target.checked } : x)))} />
                    {s.label}
                  </span>
                </label>
              ))}
            </div>
          )}
        </Section>
        <Section title="Termin pembayaran">
          <div className="flex flex-wrap gap-1.5">
            {TERM_PRESETS.map((p) => (
              <button key={p.name} type="button" className={chip(JSON.stringify(p.terms) === JSON.stringify(terms))} onClick={() => set({ terms: p.terms })} data-testid={`offer-preset-${p.terms.length}`}>
                {p.name}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2" data-testid="offer-terms">
            {terms.map((t, i) => (
              <div key={i} className="grid grid-cols-[6rem_1fr_auto] items-center gap-2 max-sm:border-b max-sm:border-slate-100 max-sm:pb-2 sm:grid-cols-[1fr_5.5rem_9.5rem_auto]">
                <input className={`${field} max-sm:col-span-3`} value={t.label} onChange={(e) => setTerm(i, { label: e.target.value })} aria-label={`Keterangan termin ${i + 1}`} />
                <span className="flex items-center gap-1 text-sm text-slate-600">
                  <DraftNumber value={t.pct} decimals={2} onCommit={(v) => setTerm(i, { pct: Math.min(100, Math.max(0, v)) })} className={`${field} text-right tabular-nums`} aria-label={`Persen termin ${i + 1}`} data-testid={`offer-pct-${i}`} />%
                </span>
                <span className="text-right text-sm tabular-nums text-slate-900">{formatRp(amounts[i])}</span>
                <button type="button" className="grid h-10 w-10 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-red-600" aria-label={`Hapus termin ${i + 1}`} disabled={terms.length < 2} onClick={() => set({ terms: terms.filter((_, k) => k !== i) })}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={btn} onClick={() => set({ terms: [...terms, { label: '', pct: Math.max(0, Math.round((100 - sum) * 100) / 100) }] })} data-testid="offer-term-add">
              <Plus className="h-4 w-4" /> Tambah termin
            </button>
            <span className={`text-xs font-semibold tabular-nums ${sum === 100 ? 'text-slate-600' : 'text-red-700'}`} data-testid="offer-sum">
              Jumlah {sum.toLocaleString('id-ID')}%{sum === 100 ? '' : `, ${sum < 100 ? 'kurang' : 'lebih'} ${Math.abs(Math.round((100 - sum) * 100) / 100).toLocaleString('id-ID')}%`}
            </span>
          </div>
        </Section>
        <Section title="Rekening & ketentuan">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className={lbl}>
              Rekening pembayaran
              <textarea className={area} value={o.bank || ''} placeholder="Nama bank, nomor rekening, atas nama" onChange={(e) => set({ bank: e.target.value })} data-testid="offer-bank" />
            </label>
            <label className={lbl}>
              Ketentuan
              <textarea className={area} value={o.notes || ''} placeholder="Mis. harga belum termasuk perizinan" onChange={(e) => set({ notes: e.target.value })} data-testid="offer-notes" />
            </label>
          </div>
        </Section>
      </div>
    </RabModal>
  );
}
