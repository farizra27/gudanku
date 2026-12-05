/**
 * RaB.Ku — Dokumen Penawaran Klien (PDF & Excel) dengan ATURAN MUTLAK ANTI-BOCOR.
 *
 * Ekspor PDF dan Excel HANYA membaca objek `ClientOfferDoc` di bawah. Tipe ini sengaja tidak punya
 * tempat untuk Harga RAP, laci rincian Material/Alat/Upah, stok SISA_PROYEK, Contingency %, maupun
 * Profit/Margin. `buildClientOffer()` menyalin field yang diizinkan satu per satu (whitelist), lalu
 * `assertNoLeak()` memeriksa ulang sebelum file dibuat.
 */
import type { ProjectRecord } from '@/types/database';
import type { RabHeader, RabWorkItem } from '@/types/rab';
import type { PhaseRef, RabTotals } from './rabCalc';
import { buildXlsx, downloadBlob, type XRow } from './xlsxWriter';
import { rowTypeOf, sectionLetter } from './rabSheet';

export interface ClientOfferLine {
  /** Baris judul Sub-bagian (A.1) atau catatan: tanpa volume & harga. */
  kind?: 'SUB' | 'NOTE';
  no: string;
  work_name: string;
  volume: number;
  unit: string;
  unit_price: number;
  amount: number;
}

export interface ClientOfferSection {
  title: string;
  lines: ClientOfferLine[];
  subtotal: number;
}

export interface ClientOfferDoc {
  docTitle: string;
  rabCode: string;
  revisionLabel: string;
  dateLabel: string;
  project: { name: string; client: string; address: string; landArea: string };
  sections: ClientOfferSection[];
  recap: { label: string; amount: number; strong?: boolean }[];
  grandTotal: number;
  signer: { place: string; name: string; role: string };
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];

export function buildClientOffer(args: {
  header: RabHeader;
  project: ProjectRecord | undefined;
  phases: PhaseRef[];
  items: RabWorkItem[];
  totals: RabTotals;
  ownerName: string;
  /**
   * Baris lembar urut (termasuk judul Bagian / Sub-bagian / catatan). Bila diisi, penawaran
   * mengikuti susunan lembar persis seperti yang diketik user (bukan dikelompokkan per fase).
   */
  sheetRows?: RabWorkItem[];
}): ClientOfferDoc {
  const { header, project, phases, items, totals, ownerName } = args;
  const phaseName = new Map(phases.map((p) => [p.id, p.name]));
  const order = [...phases.map((p) => p.id), ''];
  const sections: ClientOfferSection[] = args.sheetRows ? sheetSections(args.sheetRows, totals) : [];
  for (const pid of args.sheetRows ? [] : order) {
    const list = items
      .filter((i) => (i.progress_master_id || '') === pid && Number(i.volume) > 0)
      .sort((a, b) => a.sort_order - b.sort_order);
    if (list.length === 0) continue;
    const lines: ClientOfferLine[] = list.map((it, idx) => {
      const c = totals.byId.get(it.id);
      const unitPrice = c ? c.unitPriceRab : Number(it.unit_price_rab);
      return {
        no: String(idx + 1),
        work_name: it.work_name,
        volume: Number(it.volume),
        unit: it.unit,
        unit_price: Math.round(unitPrice),
        amount: Math.round(unitPrice * Number(it.volume)),
      };
    });
    sections.push({
      title: `${ROMAN[sections.length] || sections.length + 1}. ${pid ? phaseName.get(pid) || 'Pekerjaan' : 'Pekerjaan Lain-lain'}`,
      lines,
      subtotal: lines.reduce((s, l) => s + l.amount, 0),
    });
  }
  const subtotal = sections.reduce((s, x) => s + x.subtotal, 0);
  const recap: ClientOfferDoc['recap'] = sections.map((s) => ({ label: s.title, amount: s.subtotal }));
  recap.push({ label: 'Jumlah', amount: subtotal, strong: true });
  // Dihitung ulang dari angka yang tercetak agar penjumlahan di dokumen klien selalu pas.
  const potongan = Math.min(subtotal, Math.round(totals.discountB));
  const net = subtotal - potongan;
  const fee = header.enable_management_fee ? Math.round((net * Number(header.management_fee_pct)) / 100) : 0;
  const ppn = header.enable_ppn ? Math.round(((net + fee) * Number(header.ppn_pct)) / 100) : 0;
  if (potongan > 0) recap.push({ label: 'Potongan Harga Khusus', amount: -potongan });
  if (fee > 0) recap.push({ label: `Jasa Kontraktor / Management Fee (${header.management_fee_pct}%)`, amount: fee });
  if (ppn > 0) recap.push({ label: `PPN (${header.ppn_pct}%)`, amount: ppn });
  const grandTotal = net + fee + ppn;
  const doc: ClientOfferDoc = {
    docTitle: 'RENCANA ANGGARAN BIAYA (PENAWARAN)',
    rabCode: header.rab_code,
    revisionLabel: header.revision_label || `Revisi ${header.revision_no}`,
    dateLabel: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }),
    project: {
      name: project?.project_name || header.project_id,
      client: project?.owner_name || '-',
      address: project?.address || '-',
      landArea: project?.land_area_m2 ? `${Number(project.land_area_m2).toLocaleString('id-ID')} m²` : '-',
    },
    sections,
    recap,
    grandTotal,
    signer: { place: (project?.address || '').split(',').slice(-1)[0]?.trim() || '', name: ownerName, role: 'Kontraktor / Owner' },
  };
  assertNoLeak(doc);
  return doc;
}

/** Susun bagian penawaran dari lembar ala Excel: Bagian = section, Sub-bagian & catatan = baris judul. */
function sheetSections(rows: RabWorkItem[], totals: RabTotals): ClientOfferSection[] {
  const sections: ClientOfferSection[] = [];
  let cur: ClientOfferSection | null = null;
  let letterIdx = -1;
  let subIdx = 0;
  let itemNo = 0;
  const ensure = () => {
    if (!cur) {
      cur = { title: 'Pekerjaan', lines: [], subtotal: 0 };
      sections.push(cur);
    }
    return cur;
  };
  for (const r of rows) {
    const k = rowTypeOf(r);
    if (k === 'BAGIAN') {
      letterIdx += 1;
      subIdx = 0;
      itemNo = 0;
      cur = { title: `${sectionLetter(letterIdx)}. ${r.work_name.trim() || 'Pekerjaan'}`, lines: [], subtotal: 0 };
      sections.push(cur);
    } else if (k === 'SUB') {
      subIdx += 1;
      itemNo = 0;
      ensure().lines.push({ kind: 'SUB', no: letterIdx >= 0 ? `${sectionLetter(letterIdx)}.${subIdx}` : String(subIdx), work_name: r.work_name, volume: 0, unit: '', unit_price: 0, amount: 0 });
    } else if (k === 'CATATAN') {
      if (r.work_name.trim()) ensure().lines.push({ kind: 'NOTE', no: '', work_name: r.work_name, volume: 0, unit: '', unit_price: 0, amount: 0 });
    } else {
      if (!(Number(r.volume) > 0)) continue;
      itemNo += 1;
      const c = totals.byId.get(r.id);
      const unitPrice = c ? c.unitPriceRab : Number(r.unit_price_rab);
      const line: ClientOfferLine = {
        no: String(itemNo),
        work_name: r.work_name,
        volume: Number(r.volume),
        unit: r.unit,
        unit_price: Math.round(unitPrice),
        amount: Math.round(unitPrice * Number(r.volume)),
      };
      const sec = ensure();
      sec.lines.push(line);
      sec.subtotal += line.amount;
    }
  }
  return sections.filter((s) => s.lines.some((l) => !l.kind));
}

/** Pemeriksaan terakhir: tidak boleh ada kunci internal di dokumen klien. */
const FORBIDDEN_KEY = /(rap|contingency|margin|profit|breakdown|sisa|modal|internal|discountable|highlight)/i;
export function assertNoLeak(doc: ClientOfferDoc) {
  const walk = (v: unknown, path: string) => {
    if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (FORBIDDEN_KEY.test(k)) throw new Error(`Ekspor dibatalkan: field internal "${path}.${k}" terdeteksi di dokumen klien.`);
        walk(val, `${path}.${k}`);
      }
    }
  };
  walk(doc, 'doc');
}

export function formatRp(n: number): string {
  const v = Math.round(Number(n) || 0);
  const abs = new Intl.NumberFormat('id-ID').format(Math.abs(v));
  return v < 0 ? `-Rp. ${abs}` : `Rp. ${abs}`;
}

const fmtVol = (n: number) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(n);

function escHtml(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** HTML cetak (PDF via dialog Print → "Simpan sebagai PDF"). */
export function clientOfferHtml(doc: ClientOfferDoc): string {
  const sections = doc.sections
    .map(
      (s) => `
      <tr class="sec"><td colspan="6">${escHtml(s.title)}</td></tr>
      ${s.lines
        .map((l) =>
          l.kind
            ? `<tr class="${l.kind === 'SUB' ? 'subh' : 'note'}"><td class="c">${escHtml(l.no)}</td><td colspan="5">${escHtml(l.work_name)}</td></tr>`
            : `<tr><td class="c">${escHtml(l.no)}</td><td>${escHtml(l.work_name)}</td><td class="r">${fmtVol(l.volume)}</td><td class="c">${escHtml(
            l.unit
          )}</td><td class="r">${formatRp(l.unit_price)}</td><td class="r">${formatRp(l.amount)}</td></tr>`
        )
        .join('')}
      <tr class="sub"><td></td><td colspan="4">Subtotal ${escHtml(s.title)}</td><td class="r">${formatRp(s.subtotal)}</td></tr>`
    )
    .join('');
  const recap = doc.recap
    .map((r) => `<tr${r.strong ? ' class="strong"' : ''}><td>${escHtml(r.label)}</td><td class="r">${formatRp(r.amount)}</td></tr>`)
    .join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escHtml(doc.rabCode)} — ${escHtml(doc.project.name)}</title>
<style>
  *{box-sizing:border-box} body{font-family:"Plus Jakarta Sans",Arial,sans-serif;color:#141414;margin:24px;font-size:11px}
  h1{font-size:16px;margin:0 0 2px;letter-spacing:.02em} .muted{color:#555}
  .bar{height:6px;background:linear-gradient(45deg,#f7b900,#fbff00);border-radius:3px;margin:8px 0 14px}
  .info{display:grid;grid-template-columns:140px 1fr 120px 1fr;gap:3px 10px;margin-bottom:14px}
  table{width:100%;border-collapse:collapse} th,td{border:1px solid #cfcfcf;padding:5px 6px;vertical-align:top}
  th{background:#FAD000;color:#111827;font-weight:700;text-align:center}
  .c{text-align:center}.r{text-align:right;white-space:nowrap}
  tr.sec td{background:#f0f0f2;font-weight:700} tr.sub td{font-weight:600;background:#fafafa}
  tr.subh td{font-weight:700} tr.note td{font-style:italic;color:#555}
  h2{font-size:13px;margin:18px 0 6px} .recap{width:60%;margin-left:auto} tr.strong td{font-weight:700}
  .grand td{font-weight:700;font-size:13px;background:#FFFBEB}
  .sign{display:flex;justify-content:flex-end;margin-top:36px} .sign div{text-align:center;width:240px}
  .sign .line{margin-top:64px;border-top:1px solid #141414;padding-top:4px;font-weight:700}
  @media print{body{margin:10mm} .noprint{display:none}}
</style></head><body>
<h1>${escHtml(doc.docTitle)}</h1>
<div class="muted">${escHtml(doc.rabCode)} · ${escHtml(doc.revisionLabel)} · ${escHtml(doc.dateLabel)}</div>
<div class="bar"></div>
<div class="info">
  <b>Nama Proyek</b><span>${escHtml(doc.project.name)}</span><b>Pemilik / Klien</b><span>${escHtml(doc.project.client)}</span>
  <b>Lokasi</b><span>${escHtml(doc.project.address)}</span><b>Luas Tanah</b><span>${escHtml(doc.project.landArea)}</span>
</div>
<table><thead><tr><th style="width:42px">No</th><th>Uraian Pekerjaan</th><th style="width:70px">Volume</th><th style="width:60px">Satuan</th><th style="width:120px">Harga Satuan</th><th style="width:130px">Jumlah Harga</th></tr></thead>
<tbody>${sections}</tbody></table>
<h2>Rekapitulasi</h2>
<table class="recap"><tbody>${recap}<tr class="grand"><td>GRAND TOTAL</td><td class="r">${formatRp(doc.grandTotal)}</td></tr></tbody></table>
<div class="sign"><div>${escHtml(doc.signer.place ? `${doc.signer.place}, ` : '')}${escHtml(doc.dateLabel)}<br/>Hormat kami,<div class="line">${escHtml(
    doc.signer.name
  )}</div><div class="muted">${escHtml(doc.signer.role)}</div></div></div>
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
</body></html>`;
}

export function printClientOffer(doc: ClientOfferDoc) {
  const w = window.open('', '_blank');
  if (!w) throw new Error('Pop-up diblokir browser. Izinkan pop-up untuk mencetak / menyimpan PDF.');
  w.document.open();
  w.document.write(clientOfferHtml(doc));
  w.document.close();
}

export function exportClientOfferXlsx(doc: ClientOfferDoc) {
  const rows: XRow[] = [
    [{ v: doc.docTitle, s: 'title' }],
    [{ v: `${doc.rabCode} · ${doc.revisionLabel} · ${doc.dateLabel}` }],
    [],
    [{ v: 'Nama Proyek', s: 'bold' }, { v: doc.project.name }, { v: '' }, { v: 'Pemilik / Klien', s: 'bold' }, { v: doc.project.client }],
    [{ v: 'Lokasi', s: 'bold' }, { v: doc.project.address }, { v: '' }, { v: 'Luas Tanah', s: 'bold' }, { v: doc.project.landArea }],
    [],
    ['No', 'Uraian Pekerjaan', 'Volume', 'Satuan', 'Harga Satuan', 'Jumlah Harga'].map((v) => ({ v, s: 'header' as const })),
  ];
  for (const s of doc.sections) {
    rows.push([{ v: '' }, { v: s.title, s: 'bold' }]);
    for (const l of s.lines) {
      if (l.kind) {
        rows.push([{ v: l.no }, { v: l.work_name, s: l.kind === 'SUB' ? 'bold' : 'text' }]);
        continue;
      }
      rows.push([{ v: l.no }, { v: l.work_name }, { v: l.volume, s: 'num' }, { v: l.unit }, { v: l.unit_price, s: 'money' }, { v: l.amount, s: 'money' }]);
    }
    rows.push([{ v: '' }, { v: `Subtotal ${s.title}`, s: 'bold' }, { v: '' }, { v: '' }, { v: '' }, { v: s.subtotal, s: 'moneyBold' }]);
  }
  rows.push([], [{ v: '' }, { v: 'REKAPITULASI', s: 'bold' }]);
  for (const r of doc.recap) rows.push([{ v: '' }, { v: r.label, s: r.strong ? 'bold' : 'text' }, { v: '' }, { v: '' }, { v: '' }, { v: r.amount, s: r.strong ? 'moneyBold' : 'money' }]);
  rows.push([{ v: '' }, { v: 'GRAND TOTAL', s: 'bold' }, { v: '' }, { v: '' }, { v: '' }, { v: doc.grandTotal, s: 'moneyBold' }]);
  rows.push([], [], [{ v: '' }, { v: '' }, { v: '' }, { v: '' }, { v: `${doc.signer.place ? `${doc.signer.place}, ` : ''}${doc.dateLabel}` }]);
  rows.push([{ v: '' }, { v: '' }, { v: '' }, { v: '' }, { v: 'Hormat kami,' }], [], [], []);
  rows.push([{ v: '' }, { v: '' }, { v: '' }, { v: '' }, { v: doc.signer.name, s: 'bold' }]);
  rows.push([{ v: '' }, { v: '' }, { v: '' }, { v: '' }, { v: doc.signer.role }]);
  const blob = buildXlsx([{ name: 'Penawaran', rows, colWidths: [6, 48, 10, 9, 18, 20], merges: ['A1:F1', 'A2:F2'] }]);
  const safe = `${doc.rabCode}-${doc.project.name}`.replace(/[^\w.-]+/g, '_');
  downloadBlob(blob, `Penawaran_${safe}.xlsx`);
}
