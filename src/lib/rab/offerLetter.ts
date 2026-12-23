/**
 * Batch 26: PDF penawaran klien (A4) — kop surat, gambar 3D, ringkasan biaya, termin pembayaran & tanda tangan.
 * Angkanya hanya dibaca dari `ClientOfferDoc` (sudah disaring & diperiksa anti-bocor), tidak pernah dari baris RAB.
 */
import type { RabOffer, RabOfferTerm } from '@/types/rab';
import { assertNoLeak, formatRp, type ClientOfferDoc } from './clientOffer';
import { buildSheetPdf, textWidth, type Rgb, type SheetOp, type SheetPage } from './rabSheetPdf';

/** Termin awal; bebas diubah per RAB. */
export const TERM_PRESETS: { name: string; terms: RabOfferTerm[] }[] = [
  {
    name: '4 termin',
    terms: [
      { label: 'Uang muka saat kontrak ditandatangani', pct: 30 },
      { label: 'Progres pekerjaan 50%', pct: 35 },
      { label: 'Serah terima pertama, pekerjaan 100%', pct: 30 },
      { label: 'Retensi setelah masa pemeliharaan', pct: 5 },
    ],
  },
  {
    name: '3 termin',
    terms: [
      { label: 'Uang muka saat kontrak ditandatangani', pct: 30 },
      { label: 'Progres pekerjaan 50%', pct: 40 },
      { label: 'Serah terima pekerjaan 100%', pct: 30 },
    ],
  },
  {
    name: '5 termin',
    terms: [
      { label: 'Uang muka saat kontrak ditandatangani', pct: 20 },
      { label: 'Progres pekerjaan 25%', pct: 25 },
      { label: 'Progres pekerjaan 50%', pct: 25 },
      { label: 'Progres pekerjaan 75%', pct: 20 },
      { label: 'Serah terima pekerjaan 100%', pct: 10 },
    ],
  },
];
export const VALID_DAYS = 14;
export const offerTerms = (o: RabOffer | undefined): RabOfferTerm[] => o?.terms ?? TERM_PRESETS[0].terms;

/** Jumlah persen termin (dibulatkan 2 angka). */
export const termsTotal = (t: RabOfferTerm[]) => Math.round(t.reduce((a, x) => a + (Number(x.pct) || 0), 0) * 100) / 100;

/** Nilai tiap termin; pembulatan ditampung termin terakhir supaya jumlahnya tepat sama dengan total. */
export function termAmounts(t: RabOfferTerm[], total: number): number[] {
  let left = total;
  return t.map((x, i) => {
    const v = i === t.length - 1 ? left : Math.round((total * (Number(x.pct) || 0)) / 100);
    left -= v;
    return v;
  });
}

const ONES = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
function words(n: number): string {
  if (n < 12) return ONES[n];
  if (n < 20) return `${ONES[n - 10]} belas`;
  if (n < 100) return `${ONES[Math.floor(n / 10)]} puluh ${words(n % 10)}`;
  if (n < 200) return `seratus ${words(n - 100)}`;
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} ratus ${words(n % 100)}`;
  if (n < 2000) return `seribu ${words(n - 1000)}`;
  for (const [v, w] of [[1e12, 'triliun'], [1e9, 'miliar'], [1e6, 'juta'], [1e3, 'ribu']] as const) if (n >= v) return `${words(Math.floor(n / v))} ${w} ${words(n % v)}`;
  return '';
}
/** 1250000 → "Satu juta dua ratus lima puluh ribu rupiah". */
export function terbilang(v: number): string {
  const n = Math.round(Math.abs(v));
  const s = `${n ? words(n) : 'nol'} rupiah`.replace(/\s+/g, ' ').trim();
  return s[0].toUpperCase() + s.slice(1);
}

export interface OfferImage {
  data: Uint8Array;
  w: number;
  h: number;
  caption?: string;
}

const PW = 210;
const PH = 297;
const M = 18;
const W = PW - 2 * M;
const BOTTOM = PH - 20;
const INK: Rgb = [15, 23, 42];
const SOFT: Rgb = [71, 85, 105];
const RULE: Rgb = [203, 213, 225];
const PALE: Rgb = [241, 245, 249];
const BRAND: Rgb = [250, 208, 0];

/** Pecah teks menjadi baris selebar `max` mm (baris baru dipertahankan). */
export function wrapText(s: string, h: number, max: number, bold = false): string[] {
  return s.split('\n').flatMap((para) => {
    const out: string[] = [];
    let cur = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${w}` : w;
      if (cur && textWidth(next, h, bold) > max) {
        out.push(cur);
        cur = w;
      } else cur = next;
    }
    return [...out, cur];
  });
}

export async function offerLetterPdf(doc: ClientOfferDoc, o: RabOffer, imgs: { logo?: OfferImage | null; views: OfferImage[] }, today = new Date()): Promise<Uint8Array> {
  assertNoLeak(doc);
  const terms = offerTerms(o);
  if (terms.length && termsTotal(terms) !== 100) throw new Error(`Jumlah termin ${termsTotal(terms).toLocaleString('id-ID')}%, harus 100%.`);
  const pages: SheetPage[] = [];
  let ops: SheetOp[] = [];
  let y = 0;
  const co = o.company || {};
  const text = (s: string, x: number, yy: number, h = 2.4, p: Partial<Extract<SheetOp, { t: 'text' }>> = {}) => ops.push({ t: 'text', x, y: yy, h, s, c: INK, ...p });
  const line = (yy: number, c: Rgb = RULE, w = 0.2) => ops.push({ t: 'line', x1: M, y1: yy, x2: PW - M, y2: yy, w, c });
  const box = (yy: number, h: number, fill: Rgb) => ops.push({ t: 'poly', pts: [[M, yy], [PW - M, yy], [PW - M, yy + h], [M, yy + h]], w: 0, c: fill, fill, closed: true });

  const letterhead = () => {
    let x = M;
    let hh = 0;
    if (imgs.logo) {
      const k = Math.min(20 / imgs.logo.h, 42 / imgs.logo.w);
      const [w, h] = [imgs.logo.w * k, imgs.logo.h * k];
      ops.push({ t: 'jpg', x: M, y: 12, w, h, pw: imgs.logo.w, ph: imgs.logo.h, data: imgs.logo.data });
      x += w + 5;
      hh = h;
    }
    let yy = 17;
    if (co.name) {
      text(co.name, x, yy, 4, { bold: true, max: PW - M - x });
      yy += 5.4;
    }
    for (const l of [...wrapText(co.address || '', 2.1, PW - M - x), ...wrapText(co.contact || '', 2.1, PW - M - x)].filter(Boolean)) {
      text(l, x, yy, 2.1, { c: SOFT });
      yy += 4;
    }
    y = Math.max(12 + hh, yy - 3) + 3;
    if (co.name || imgs.logo) {
      ops.push({ t: 'line', x1: M, y1: y, x2: PW - M, y2: y, w: 0.9, c: BRAND });
      y += 9;
    } else y = 20;
  };
  const newPage = (full = false) => {
    ops = [];
    pages.push({ w: PW, h: PH, ops });
    if (full) letterhead();
    else {
      text(co.name || doc.project.name, M, 14, 2.1, { bold: true, c: SOFT, max: W / 2 });
      text(o.number || doc.rabCode, PW - M, 14, 2.1, { align: 'R', c: SOFT, max: W / 2 });
      line(17);
      y = 26;
    }
  };
  const need = (h: number) => {
    if (y + h > BOTTOM) newPage();
  };
  const para = (s: string, h = 2.4, gap = 4.6, c: Rgb = INK) => {
    for (const l of wrapText(s, h, W)) {
      need(gap);
      text(l, M, y, h, { c });
      y += gap;
    }
  };
  const head = (s: string, keep = 22) => {
    need(keep);
    text(s, M, y, 3, { bold: true });
    y += 6;
  };
  const picture = (im: OfferImage, maxH: number) => {
    const k = Math.min(W / im.w, maxH / im.h);
    const [w, h] = [im.w * k, im.h * k];
    need(h + 8);
    ops.push({ t: 'jpg', x: M + (W - w) / 2, y, w, h, pw: im.w, ph: im.h, data: im.data });
    y += h + 4;
    if (im.caption) text(im.caption, PW / 2, y, 2.1, { align: 'C', c: SOFT });
    y += 6;
  };
  const date = (d: Date) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

  // Halaman 1: surat.
  newPage(true);
  const until = new Date(today.getTime() + (o.valid_days ?? VALID_DAYS) * 864e5);
  const meta: [string, string][] = [
    ['Nomor', o.number || doc.rabCode],
    ['Perihal', o.subject || `Penawaran pekerjaan ${doc.project.name}`],
    ['Berlaku sampai', date(until)],
  ];
  text([doc.signer.place, date(today)].filter(Boolean).join(', '), PW - M, y, 2.4, { align: 'R' });
  for (const [a, b] of meta) {
    const ls = wrapText(b, 2.4, W - 32 - (a === 'Nomor' ? 52 : 0));
    text(a, M, y, 2.4, { c: SOFT });
    ls.forEach((l, i) => text(l, M + 30, y + i * 4.6, 2.4, { bold: a === 'Perihal' }));
    y += 4.6 * ls.length + 0.6;
  }
  y += 4;
  text('Kepada Yth.', M, y, 2.4, { c: SOFT });
  y += 5;
  text(o.to || (doc.project.client !== '-' ? doc.project.client : 'Bapak/Ibu Pemilik Proyek'), M, y, 2.7, { bold: true, max: W });
  y += 5;
  if (doc.project.address !== '-') para(doc.project.address, 2.4, 4.6, SOFT);
  y += 4;
  para(`Dengan hormat, bersama surat ini kami mengajukan penawaran untuk pekerjaan ${doc.project.name}. Ringkasan biaya, termin pembayaran, dan ketentuannya kami sampaikan di bawah ini.`);
  y += 3;
  if (imgs.views[0]) picture(imgs.views[0], Math.min(98, BOTTOM - y - 44));
  const tb = wrapText(terbilang(doc.grandTotal), 2.2, W - 10);
  const bh = 17 + tb.length * 4.2;
  need(bh + 4);
  box(y, bh, PALE);
  text('Total penawaran', M + 5, y + 7.5, 2.4, { c: SOFT });
  text(formatRp(doc.grandTotal), PW - M - 5, y + 8.5, 4.2, { bold: true, align: 'R' });
  tb.forEach((l, i) => text(l, M + 5, y + 15.5 + i * 4.2, 2.2, { c: SOFT }));
  y += bh + 8;
  if (o.work_days) para(`Lama pekerjaan: ${o.work_days.toLocaleString('id-ID')} hari kalender sejak uang muka diterima dan lokasi siap dikerjakan.`);

  // Ringkasan biaya per Bagian.
  newPage();
  const money = (label: string, v: string, p: { bold?: boolean; fill?: Rgb; sub?: string } = {}) => {
    const ls = wrapText(label, 2.4, W - 62, p.bold);
    const h = ls.length * 4.6 + 2.6;
    need(h);
    if (p.fill) box(y - 4, h, p.fill);
    ls.forEach((l, i) => text(l, M + 2, y + i * 4.6, 2.4, { bold: p.bold }));
    if (p.sub) text(p.sub, PW - M - 46, y, 2.4, { align: 'R', c: SOFT });
    text(v, PW - M - 2, y, 2.4, { align: 'R', bold: p.bold });
    y += h;
    line(y - 4);
  };
  head('Ringkasan biaya');
  y += 1;
  // Tanpa potongan, jasa, atau PPN, baris "Jumlah" sama persis dengan total: cukup ditulis sekali.
  const last = doc.recap[doc.recap.length - 1];
  for (const r of last?.strong && last.amount === doc.grandTotal ? doc.recap.slice(0, -1) : doc.recap) money(r.label, formatRp(r.amount), { bold: r.strong });
  money('Total penawaran', formatRp(doc.grandTotal), { bold: true, fill: BRAND });
  y += 7;
  if (terms.length) {
    head('Termin pembayaran', 20 + terms.length * 7.2);
    y += 1;
    const am = termAmounts(terms, doc.grandTotal);
    terms.forEach((t, i) => money(`${i + 1}. ${t.label || 'Termin'}`, formatRp(am[i]), { sub: `${Number(t.pct).toLocaleString('id-ID')}%` }));
    y += 7;
  }
  if (o.bank?.trim()) {
    head('Pembayaran ditransfer ke');
    para(o.bank.trim());
    y += 5;
  }
  if (o.notes?.trim()) {
    head('Ketentuan');
    para(o.notes.trim());
    y += 5;
  }
  need(52);
  para('Demikian penawaran ini kami sampaikan. Atas perhatian dan kepercayaannya kami ucapkan terima kasih.');
  y += 7;
  const xr = PW / 2 + 12;
  text('Menyetujui,', M, y, 2.4);
  text('Hormat kami,', xr, y, 2.4);
  y += 5;
  if (co.name) text(co.name, xr, y, 2.4, { bold: true, max: PW - M - xr });
  y += 24;
  for (const [x, name, role] of [
    [M, o.to || (doc.project.client !== '-' ? doc.project.client : 'Pemilik proyek'), 'Pemilik proyek'],
    [xr, o.signer || doc.signer.name, o.signer_role || 'Kontraktor'],
  ] as const) {
    ops.push({ t: 'line', x1: x, y1: y - 4, x2: x + 62, y2: y - 4, w: 0.2, c: INK });
    text(name, x, y, 2.4, { bold: true, max: 62 });
    if (role !== name) text(role, x, y + 4.6, 2.2, { c: SOFT, max: 62 });
  }

  // Gambar lain: dua per halaman.
  if (imgs.views.length > 1) {
    newPage();
    head('Gambar rencana 3D');
    for (const im of imgs.views.slice(1)) picture(im, 108);
  }

  if (o.detail === 'LENGKAP') {
    newPage();
    head('Lampiran: rincian pekerjaan');
    const C = { vol: M + 104, unit: M + 107, price: M + 146, sum: PW - M - 2 };
    const cols = () => {
      box(y - 4, 6.6, INK);
      const p = { c: [255, 255, 255] as Rgb, bold: true };
      text('Uraian pekerjaan', M + 9, y, 2.1, p);
      text('Volume', C.vol, y, 2.1, { ...p, align: 'R' });
      text('Sat.', C.unit, y, 2.1, p);
      text('Harga satuan', C.price, y, 2.1, { ...p, align: 'R' });
      text('Jumlah', C.sum, y, 2.1, { ...p, align: 'R' });
      y += 7.4;
    };
    const room = (h: number) => {
      if (y + h <= BOTTOM) return;
      newPage();
      cols();
    };
    y += 1;
    cols();
    for (const s of doc.sections) {
      room(20);
      box(y - 4, 6.2, PALE);
      text(s.title, M + 2, y, 2.3, { bold: true, max: W - 4 });
      y += 6.8;
      for (const l of s.lines) {
        const ls = wrapText(l.work_name, 2.1, l.kind ? W - 12 : 82, l.kind === 'SUB');
        const h = ls.length * 4 + 1.6;
        room(h);
        text(l.no, M + 6.5, y, 2.1, { align: 'R', bold: l.kind === 'SUB', c: l.kind ? INK : SOFT });
        ls.forEach((t, i) => text(t, M + 9, y + i * 4, 2.1, { bold: l.kind === 'SUB', c: l.kind === 'NOTE' ? SOFT : INK }));
        if (!l.kind) {
          text(l.volume.toLocaleString('id-ID', { maximumFractionDigits: 2 }), C.vol, y, 2.1, { align: 'R' });
          text(l.unit, C.unit, y, 2.1, { max: 12 });
          text(formatRp(l.unit_price), C.price, y, 2.1, { align: 'R' });
          text(formatRp(l.amount), C.sum, y, 2.1, { align: 'R' });
        }
        y += h;
      }
      room(9);
      line(y - 3.4);
      text(`Jumlah ${s.title}`, M + 9, y + 0.6, 2.1, { bold: true, max: 126 });
      text(formatRp(s.subtotal), C.sum, y + 0.6, 2.1, { bold: true, align: 'R' });
      y += 9;
    }
  }
  pages.forEach((p, i) => {
    p.ops.push({ t: 'text', x: PW - M, y: PH - 10, h: 2, s: `Halaman ${i + 1} dari ${pages.length}`, c: SOFT, align: 'R' }, { t: 'text', x: M, y: PH - 10, h: 2, s: doc.project.name, c: SOFT, max: W * 0.7 });
  });
  return buildSheetPdf(pages, `Penawaran ${doc.project.name}`);
}
