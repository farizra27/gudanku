/** Pemipaan otomatis di RAB: gabungan pipa gambar manual + pipa otomatis, knee, T, dan ball valve. */
import type { MasterMaterialSpec, RabSiteModel } from '@/types/rab';
import { boxRows } from './rabPipeBox';
import { FIT_LABEL, netTotals, pipeNetOf } from './rabPipeNet';
import { hasPlumbing, INCH_LABEL, INCH_MM, PIPE_LABEL, plumbingRows, plumbingSummary, pipeRow, type PlumbRow, type PlumbSummary } from './rabPlumbing';

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Ringkasan pipa untuk RAB & Material bijian: jalur manual ditambah pipa otomatis (ukuran sama dijumlahkan). */
export function allPlumbing(site: RabSiteModel): PlumbSummary {
  const s = plumbingSummary(site);
  const { pipes, fits } = netTotals(pipeNetOf(site));
  if (!pipes.length) return s;
  const P = s.pipes.map((p) => ({ ...p }));
  for (const q of pipes) {
    const size = INCH_LABEL[q.inch] ?? `${q.inch}"`;
    const e = P.find((p) => p.kind === q.kind && p.size === size);
    if (e) e.m = r2(e.m + q.m);
    else P.push({ kind: q.kind, dia: INCH_MM[q.inch] ?? 0, inch: q.inch, size, m: q.m });
  }
  const K = s.knees.map((k) => ({ ...k }));
  for (const f of fits) {
    if (f.type !== 'KNEE') continue;
    const size = INCH_LABEL[f.inch] ?? `${f.inch}"`;
    const e = K.find((k) => k.kind === f.kind && k.size === size && k.deg === 90);
    if (e) e.n += f.n;
    else K.push({ kind: f.kind, size, deg: 90, n: f.n });
  }
  const pipeTotal = { ...s.pipeTotal };
  for (const q of pipes) pipeTotal[q.kind] = r2(pipeTotal[q.kind] + q.m);
  return {
    ...s,
    pipes: P.sort((a, b) => a.kind.localeCompare(b.kind) || a.dia - b.dia),
    pipeTotal,
    knees: K.sort((a, b) => a.kind.localeCompare(b.kind) || a.size.localeCompare(b.size) || a.deg - b.deg),
  };
}

/** T dan ball valve pipa otomatis. */
function fitRows(site: RabSiteModel): PlumbRow[] {
  const net = pipeNetOf(site);
  const rows: PlumbRow[] = [];
  for (const f of netTotals(net).fits) {
    if (f.type === 'KNEE') continue;
    const size = INCH_LABEL[f.inch] ?? `${f.inch}"`;
    const where = f.type === 'VALVE' ? net.fits.filter((x) => x.type === 'VALVE' && x.inch === f.inch && x.kind === f.kind).map((x) => x.why).filter(Boolean).join(', ') : `${f.n} pertigaan di pipa otomatis`;
    rows.push([`${f.type === 'TEE' ? 'T (tee)' : FIT_LABEL[f.type]} pipa ${PIPE_LABEL[f.kind].toLowerCase()} ${size}`, 'bh', f.n, where]);
  }
  return rows;
}

/** Semua baris RAB pemipaan dari gambar (titik, galian, tutup beton, pipa, knee, T, ball valve). */
export const allPlumbingRows = (site: RabSiteModel, specs?: MasterMaterialSpec[]): PlumbRow[] => (hasPlumbing(site) ? [...plumbingRows(site, specs, allPlumbing(site)), ...fitRows(site), ...boxRows(site)] : []);

/**
 * Belum ada titik pemipaan tergambar, tetapi pipa air bersih otomatis sudah tersambung dari tower air:
 * hanya pipa air bersihnya yang dihitung dari gambar, sisanya tetap taksiran.
 */
export function cleanPipeRows(site: RabSiteModel, specs?: MasterMaterialSpec[]): PlumbRow[] {
  if (hasPlumbing(site)) return [];
  const s = allPlumbing(site);
  if (!s.pipes.length) return [];
  return [...s.pipes.map((p) => pipeRow(site, p, specs)), ...s.knees.map((k): PlumbRow => [`Knee ${k.deg}° pipa ${PIPE_LABEL[k.kind].toLowerCase()} ${k.size}`, 'bh', k.n, `${k.n} belokan ${k.deg}° di jalur pipa`]), ...fitRows(site), ...boxRows(site)];
}
