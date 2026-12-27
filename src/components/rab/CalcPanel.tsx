'use client';
/**
 * 27 Des: Kalkulator Editor DWG. Panel mengambang kecil: rumus bersatuan, angka dari denah, material cepat, sudut & segitiga,
 * riwayat. Hanya menghitung; denah dan RAB tidak berubah kecuali hasilnya diisikan ke sebuah isian.
 */
import React from 'react';
import { Calculator, Check, Copy, CornerDownLeft, Delete, MousePointerClick, Trash2, X } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { NumberInput } from '@/components/ui/number-input';
import { calcAlso, calcEval, calcNum, calcRaw, calcText, calcToken, solveTri, type CalcVal, type TriKey } from '@/lib/rab/rabCalcu';
import { PICK_HINT, PICK_LABEL, type PickMode } from '@/lib/rab/rabCalcuPick';
import { calc, fieldAlive, fillField, useCalc } from '@/lib/rab/rabCalcuStore';
import { quickMats, quickNeed, type QuickMat } from '@/lib/rab/rabCalcuMat';
import { toCssPx } from '@/lib/uiScale';

type Tab = 'keys' | 'mat' | 'ang' | 'past';
const TABS: { id: Tab; label: string }[] = [
  { id: 'keys', label: 'Angka' },
  { id: 'mat', label: 'Material' },
  { id: 'ang', label: 'Sudut' },
  { id: 'past', label: 'Riwayat' },
];
const KEYS = ['7', '8', '9', '÷', 'DEL', '4', '5', '6', '×', '(', '1', '2', '3', '-', ')', '0', ',', '%', '+', 'C', 'm', 'cm', 'm²', 'dari', '='];
/** Judul panel ringkas di HP, harus muat satu baris. */
const SLIM_HINT: Record<PickMode, string> = { LANTAI: 'Ketuk ruangan / tanah', KOTOR: 'Ketuk ruangan / tanah', KELILING: 'Ketuk ruangan / tanah', SISI: 'Ketuk satu sisi', BATA: 'Ketuk ruangan', CAT: 'Ketuk ruangan', SUDUT: 'Ketuk dua garis' };
const SAMPLES = ['3,5 m × 4 + 120 cm', '12% dari 293 m²', 'akar(3 m^2 + 4 m^2)'];
const TRI: { k: TriKey; label: string; unit: string }[] = [
  { k: 'a', label: 'Alas', unit: 'm' },
  { k: 't', label: 'Tinggi', unit: 'm' },
  { k: 'c', label: 'Sisi miring', unit: 'm' },
  { k: 's', label: 'Sudut', unit: '°' },
  { k: 'g', label: 'Kemiringan', unit: '%' },
];

const chip = (on: boolean) => `inline-flex min-h-[30px] items-center whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold ${on ? 'border-[#141414] bg-[#141414] text-[#fff]' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'}`;
const act = 'inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-control border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5';
const box = 'h-9 w-full min-w-0 rounded-control border border-slate-200 bg-white px-2 text-right text-sm font-semibold tabular-nums text-slate-900 focus:border-primary focus:outline-none';

/** Salin teks; cara lama dipakai bila browser menolak clipboard. */
async function copyText(t: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    const el = document.createElement('textarea');
    el.value = t;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  }
}

export function CalcPanel({ site, mobile, pick, onPick, onClose }: { site: RabSiteModel; mobile: boolean; pick: PickMode | null; onPick: (m: PickMode | null) => void; onClose: () => void }) {
  const { expr, past, field, angle } = useCalc();
  const [tab, setTab] = React.useState<Tab>(mobile ? 'keys' : past.length ? 'past' : 'mat');
  const [cm, setCm] = React.useState(false);
  const [said, setSaid] = React.useState('');
  const [pos, setPos] = React.useState<{ x: number; y: number } | null>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const input = React.useRef<HTMLTextAreaElement>(null);
  const caret = React.useRef<number | null>(null);
  const grab = React.useRef<{ id: number; dx: number; dy: number } | null>(null);
  React.useEffect(() => {
    if (!mobile) input.current?.focus({ preventScroll: true });
  }, [mobile]);
  React.useEffect(() => {
    if (!said) return;
    const t = window.setTimeout(() => setSaid(''), 2200);
    return () => window.clearTimeout(t);
  }, [said]);
  React.useEffect(() => setSaid(''), [expr]);
  React.useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
    if (caret.current != null) {
      el.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    } else if (document.activeElement !== el) el.scrollTop = el.scrollHeight;
  }, [expr, pick, tab]);

  const out = React.useMemo(() => calcEval(expr), [expr]);
  const val = out?.ok ? out.val : null;
  const keep = () => val && expr.trim() && calc.keep({ src: expr.trim(), out: calcText(val), token: calcToken(val) });
  const copy = async (t: string, done?: () => void) => {
    const ok = await copyText(t);
    setSaid(ok ? `${t} disalin` : 'Browser menolak menyalin');
    if (ok) done?.();
  };
  const inUnit = (v: CalcVal, useCm: boolean) => (v.d === 1 && useCm ? v.v * 100 : v.v);
  const mine = val ? calcRaw(inUnit(val, cm)) : '';
  // Isian yang satuannya diketahui diisi dalam satuan itu.
  const target = val && fieldAlive(field) ? field : null;
  const toCm = target?.unit ? target.unit === 'cm' : cm;
  const send = target && val ? inUnit(val, toCm) : 0;
  const sendText = target ? calcNum(send, target.int ? 0 : 3) : '';
  const type = (k: string) => {
    const el = input.current;
    const [a, b] = el ? [el.selectionStart, el.selectionEnd] : [expr.length, expr.length];
    let left = expr.slice(0, a);
    if (k === 'C') return calc.set('');
    if (k === '=') return void keep();
    if (k === 'DEL') left = a !== b ? left : /\[[^\]]*\]$/.test(left) ? left.replace(/\s*\[[^\]]*\]$/, '') : left.replace(/( [-+×÷] | dari |.)$/, '');
    else left += /^[-+×÷]$/.test(k) || k === 'dari' ? `${/\s$/.test(left) || !left ? '' : ' '}${k} ` : /^(m|cm|m²)$/.test(k) ? `${/\d$/.test(left) ? ' ' : ''}${k}` : k;
    caret.current = left.length;
    calc.set(left + expr.slice(b));
  };
  const choose = (m: PickMode) => onPick(pick === m ? null : m);
  const slim = mobile && !!pick;

  return (
    <div
      ref={root}
      className={`absolute flex flex-col overflow-hidden rounded-card border border-slate-300 bg-white text-slate-900 shadow-xl ${mobile ? 'inset-x-2 bottom-2 z-[61] max-h-[80%]' : 'z-[45] w-[21rem]'}`}
      style={mobile ? undefined : pos ? { left: pos.x, top: pos.y, maxHeight: `calc(100% - ${pos.y + 8}px)` } : { right: '4.25rem', bottom: '4rem', maxHeight: 'calc(100% - 11rem)' }}
      role="dialog"
      aria-label="Kalkulator"
      data-calc=""
      data-sheet-keep=""
      data-testid="calc-panel"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        // Esc di sini hanya mengurus kalkulator, bukan menutup editornya.
        e.stopPropagation();
        if (pick) onPick(null);
        else onClose();
      }}
    >
      <header
        className={`flex shrink-0 items-center gap-2 bg-[#141414] pl-3 pr-1.5 text-[#fff] ${slim ? 'py-0.5' : 'py-1'} ${mobile ? '' : 'cursor-move touch-none select-none'}`}
        onPointerDown={(e) => {
          if (mobile || e.button !== 0 || (e.target as Element).closest('button')) return;
          const r = root.current!.getBoundingClientRect();
          grab.current = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const [g, el] = [grab.current, root.current];
          const host = el?.offsetParent;
          if (!g || g.id !== e.pointerId || !el || !host) return;
          const h = host.getBoundingClientRect();
          const lim = (v: number, max: number) => Math.max(8, Math.min(v, Math.max(8, max)));
          setPos({ x: lim(toCssPx(e.clientX - g.dx - h.left), host.clientWidth - el.offsetWidth - 8), y: lim(toCssPx(e.clientY - g.dy - h.top), host.clientHeight - 120) });
        }}
        onPointerUp={() => (grab.current = null)}
        onPointerCancel={() => (grab.current = null)}
        data-testid="calc-head"
      >
        <Calculator className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <h3 className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold">{slim ? SLIM_HINT[pick!] : 'Kalkulator'}</h3>
        {slim && (
          <button type="button" className="inline-flex min-h-[34px] shrink-0 items-center rounded-full bg-primary px-3 text-xs font-bold text-slate-900" onClick={() => onPick(null)} data-testid="calc-pick-done">
            Selesai
          </button>
        )}
        <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-control hover:bg-white/15" aria-label="Tutup kalkulator" onClick={onClose} data-testid="calc-close">
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className={`border-b border-slate-200 bg-slate-50 ${slim ? 'px-3 py-1.5' : 'px-3 pb-2.5 pt-2'}`}>
          <textarea
            ref={input}
            rows={1}
            value={expr}
            // HP: papan angka sendiri, supaya keyboard tidak menutupi denah.
            inputMode={mobile ? 'none' : 'text'}
            spellCheck={false}
            autoComplete="off"
            aria-label="Rumus"
            placeholder="3,5 m × 4 + 120 cm"
            className="block w-full resize-none overflow-y-auto bg-transparent text-sm leading-6 text-slate-800 outline-none placeholder:text-slate-400"
            onChange={(e) => calc.set(e.target.value.replace(/\n/g, ' '))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                keep();
              }
            }}
            data-testid="calc-expr"
          />
          <div className="flex min-h-[2rem] items-baseline justify-between gap-2" aria-live="polite">
            <span className="shrink-0 text-xs text-slate-500" data-testid="calc-also">{val ? calcAlso(val) : ''}</span>
            {out && !out.ok ? (
              <span className="text-right text-xs font-semibold text-red-700" data-testid="calc-error">{out.open ? '' : out.error}</span>
            ) : (
              <b className="min-w-0 break-all text-right text-2xl font-bold tabular-nums leading-8" data-testid="calc-result">{val ? calcText(val) : '0'}</b>
            )}
          </div>
          {out?.ok && !!out.notes.length && !slim && <p className="text-xs text-amber-800" data-testid="calc-note">{out.notes.join(' ')}</p>}
          {!slim && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <button type="button" className={act} disabled={!val} onClick={() => copy(mine, keep)} data-testid="calc-copy">
                {said.startsWith(mine) && said.endsWith('disalin') && mine ? <Check /> : <Copy />} Salin {mine && <span className="tabular-nums">{mine}</span>}
              </button>
              {val?.d === 1 && (
                <span className="inline-flex rounded-control border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label="Satuan salinan">
                  {[false, true].map((q) => (
                    <button key={String(q)} type="button" role="radio" aria-checked={cm === q} className={`min-h-[28px] min-w-[2.25rem] rounded-control px-2 text-xs font-semibold ${cm === q ? 'bg-[#141414] text-[#fff]' : 'text-slate-600 hover:bg-slate-100'}`} onClick={() => setCm(q)} data-testid={q ? 'calc-cm' : 'calc-m'}>
                      {q ? 'cm' : 'm'}
                    </button>
                  ))}
                </span>
              )}
              {target && (
                <button
                  type="button"
                  className={`${act} max-w-full !border-primary !bg-primary/20`}
                  title={`Isi ke ${target.label}`}
                  onClick={() => {
                    keep();
                    fillField(target, send, (t) => setSaid(`${target.label} diisi ${t}`));
                  }}
                  data-testid="calc-fill"
                >
                  <CornerDownLeft /> <span className="truncate">Isi {sendText} ke {target.label}</span>
                </button>
              )}
            </div>
          )}
          {said && !slim && <p className="mt-1 text-xs font-semibold text-emerald-700" role="status" data-testid="calc-said">{said}</p>}
        </div>

        <div className={`border-b border-slate-200 px-3 ${slim ? 'py-1.5' : 'py-2'}`}>
          {!slim && (
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <MousePointerClick className="h-3.5 w-3.5" aria-hidden /> {pick ? `Klik ${PICK_HINT[pick]}.${pick === 'SUDUT' ? '' : ' Klik lagi untuk membatalkan.'}` : 'Ambil angka dari denah'}
            </p>
          )}
          <div className={slim ? 'no-scrollbar flex gap-1.5 overflow-x-auto' : 'flex flex-wrap gap-1.5'} role="group" aria-label="Angka yang diambil dari denah">
            {(Object.keys(PICK_LABEL) as (keyof typeof PICK_LABEL)[]).map((m) => (
              <button key={m} type="button" className={`${chip(pick === m)} shrink-0`} aria-pressed={pick === m} onClick={() => choose(m)} data-testid={`calc-pick-${m}`}>
                {PICK_LABEL[m]}
              </button>
            ))}
          </div>
        </div>

        {(!slim || pick === 'SUDUT') && (
          <>
            {!slim && (
              <div className="flex gap-0.5 px-3 pt-2" role="tablist" aria-label="Alat hitung">
                {TABS.filter((t) => mobile || t.id !== 'keys').map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    className={`min-h-[34px] flex-1 rounded-control px-1 text-xs font-semibold ${tab === t.id ? 'bg-slate-200 text-slate-900' : 'text-slate-600 hover:bg-slate-100'}`}
                    onClick={() => {
                      setTab(t.id);
                      if (pick === 'SUDUT' && t.id !== 'ang') onPick(null);
                    }}
                    data-testid={`calc-tab-${t.id}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
            <div className="p-3 pt-2">
              {tab === 'keys' && !slim && (
                <div className="grid grid-cols-5 gap-1.5" data-testid="calc-keys">
                  {KEYS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-label={k === 'DEL' ? 'Hapus satu' : k === 'C' ? 'Kosongkan' : k === '=' ? 'Simpan ke riwayat' : k}
                      className={`grid h-11 place-items-center rounded-control text-base font-semibold active:bg-slate-300 ${/^\d$|^,$/.test(k) ? 'border border-slate-200 bg-white' : k === '=' ? 'bg-primary' : k === 'C' ? 'bg-slate-100 text-red-700' : 'bg-slate-100'}`}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => type(k)}
                      data-testid={`calc-key-${k}`}
                    >
                      {k === 'DEL' ? <Delete className="h-5 w-5" /> : k}
                    </button>
                  ))}
                </div>
              )}
              {tab === 'mat' && !slim && <MatCard site={site} val={val} onCopy={copy} />}
              {(tab === 'ang' || slim) && (
                <div className="flex flex-col gap-3">
                  <section aria-label="Sudut dari dua garis">
                    {!slim && (
                      <button type="button" className={`${act} w-full ${pick === 'SUDUT' ? '!border-[#141414] !bg-[#141414] !text-[#fff]' : ''}`} aria-pressed={pick === 'SUDUT'} onClick={() => choose('SUDUT')} data-testid="calc-pick-SUDUT">
                        <MousePointerClick /> {pick === 'SUDUT' ? 'Klik dua garis di denah' : 'Ambil sudut dari dua garis'}
                      </button>
                    )}
                    {angle && (
                      <div className="mt-2 flex items-center gap-2 rounded-control border border-slate-200 px-2.5 py-2" data-testid="calc-angle">
                        <span className="min-w-0 flex-1 text-xs text-slate-600">
                          <b className="block text-lg tabular-nums leading-6 text-slate-900">{calcNum(angle.deg, 1)}°</b>
                          <span className="block truncate">{angle.one.name} dan {angle.two.name}</span>
                          {!angle.at && angle.deg > 0 && <span className="block">Tidak bertemu; sudut tumpulnya {calcNum(180 - angle.deg, 1)}°</span>}
                          {!angle.at && angle.deg === 0 && <span className="block">Kedua garis sejajar</span>}
                        </span>
                        <button type="button" className={act} onClick={() => calc.add(calcToken({ v: angle.deg, d: 0, deg: true }))} data-testid="calc-angle-use">Pakai</button>
                        <button type="button" className={act} aria-label="Salin sudut" onClick={() => copy(calcRaw(angle.deg, 1), () => calc.keep({ src: `Sudut ${angle.one.name} dan ${angle.two.name}`, out: `${calcNum(angle.deg, 1)}°`, token: `${calcRaw(angle.deg, 1)}°` }))}><Copy /></button>
                      </div>
                    )}
                  </section>
                  {!slim && <TriCard onCopy={copy} />}
                </div>
              )}
              {tab === 'past' && !slim && (
                <div data-testid="calc-past">
                  {past.length ? (
                    <>
                      <ul className="flex flex-col divide-y divide-slate-100">
                        {past.map((q) => (
                          <li key={q.src + q.out} className="flex items-center gap-1">
                            <button type="button" className="min-h-[44px] min-w-0 flex-1 rounded-control px-1.5 py-1 text-left hover:bg-slate-100" title="Masukkan hasilnya ke rumus" onClick={() => calc.add(q.token)} data-testid="calc-past-row">
                              <span className="block truncate text-xs text-slate-600">{q.src}</span>
                              <b className="block text-sm tabular-nums">{q.out}</b>
                            </button>
                            <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-control text-slate-600 hover:bg-slate-100" aria-label={`Salin ${q.out}`} onClick={() => copy(/^-?[\d,]+/.exec(q.token)?.[0] ?? q.out)}>
                              <Copy className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                      <button type="button" className={`${act} mt-2`} onClick={calc.forget} data-testid="calc-forget"><Trash2 /> Hapus riwayat</button>
                    </>
                  ) : (
                    <>
                      <p className="mb-1.5 text-xs text-slate-600">Tekan {mobile ? '=' : 'Enter'} untuk menyimpan hitungan di sini. Contoh rumus:</p>
                      <div className="flex flex-col items-start gap-1.5">
                        {SAMPLES.map((s) => (
                          <button key={s} type="button" className={chip(false)} onClick={() => calc.set(s)}>{s}</button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600">
      {label}
      {children}
    </label>
  );
}

function MatCard({ site, val, onCopy }: { site: RabSiteModel; val: CalcVal | null; onCopy: (t: string, done?: () => void) => void }) {
  const mats = React.useMemo(() => quickMats(site), [site]);
  const [id, setId] = React.useState(mats[1].id);
  const [own, setOwn] = React.useState<Record<string, Partial<QuickMat>>>({});
  const m: QuickMat = { ...(mats.find((q) => q.id === id) ?? mats[0]), ...own[id] };
  const put = (p: Partial<QuickMat>) => setOwn((o) => ({ ...o, [id]: { ...o[id], ...p } }));
  const num = (k: 'per' | 'waste' | 'pack' | 'coats', label: string, decimals = 0) => (
    <Field label={label}>
      <NumberInput value={own[id]?.[k] ?? m[k] ?? 0} decimals={decimals} className={box} onChange={(e) => put({ [k]: Math.max(0, Number(e.target.value) || 0) })} data-testid={`calc-mat-${k}`} />
    </Field>
  );
  const free = id === 'LAIN';
  const area = val && !val.deg && (val.d === 2 || val.d === 0) && val.v > 0 ? val.v : 0;
  const r = area ? quickNeed(area, m) : null;
  const main = r && `${calcNum(r.qty, 2)} ${m.unit}`;
  const packs = r?.packs != null ? `${calcNum(r.packs, 0)} ${m.packUnit}` : '';
  return (
    <div className="flex flex-col gap-2" data-testid="calc-mat">
      <select value={id} aria-label="Material" className={`${box} !text-left`} onChange={(e) => setId(e.target.value)} data-testid="calc-mat-pick">
        {(['Lantai', 'Cat', 'Dinding', 'Lainnya'] as const).map((g) => (
          <optgroup key={g} label={g}>
            {mats.filter((q) => q.group === g).map((q) => (
              <option key={q.id} value={q.id}>{q.label}</option>
            ))}
          </optgroup>
        ))}
      </select>
      <div className="grid grid-cols-3 gap-2">
        {m.coats != null && num('coats', 'Lapis')}
        {(free || m.group === 'Cat') && num('per', m.coats != null ? 'kg/m² per lapis' : `${m.unit || 'buah'} per m²`, 3)}
        {free && (
          <Field label="Satuan">
            <input value={m.unit} maxLength={12} className={`${box} !text-left`} onChange={(e) => put({ unit: e.target.value })} data-testid="calc-mat-unit" />
          </Field>
        )}
        {m.coats == null && num('waste', 'Sisa potong %', 1)}
        {(m.pack > 0 || own[id]?.pack != null || free) && num('pack', m.group === 'Cat' ? 'Isi galon (kg)' : `Isi per ${m.packUnit}`, m.group === 'Cat' ? 1 : 0)}
      </div>
      {r ? (
        <div className="flex items-center gap-2 rounded-control border border-slate-200 bg-slate-50 px-2.5 py-2">
          <span className="min-w-0 flex-1" data-testid="calc-mat-out">
            <b className="block text-lg tabular-nums leading-6">{packs || main}</b>
            <span className="block text-xs text-slate-600">{packs ? `${main} untuk ` : 'untuk '}{calcNum(area, 2)} m²{m.note ? `, ${m.note}` : ''}</span>
          </span>
          <button type="button" className={act} onClick={() => onCopy(calcRaw(r.packs ?? r.qty, 2), () => calc.keep({ src: `${m.label} untuk ${calcNum(area, 2)} m²`, out: packs ? `${packs} (${main})` : main!, token: calcRaw(r.packs ?? r.qty, 2) }))} data-testid="calc-mat-copy">
            <Copy /> Salin
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-600" data-testid="calc-mat-need">{val && val.v > 0 ? 'Rumus di atas harus menghasilkan luas (m²).' : 'Isi luas di rumus, atau ambil dari denah.'}</p>
      )}
    </div>
  );
}

function TriCard({ onCopy }: { onCopy: (t: string, done?: () => void) => void }) {
  /** Isian yang diketik, urut dari yang terlama; paling banyak dua. */
  const [typed, setTyped] = React.useState<{ k: TriKey; t: string }[]>([]);
  const nums: Partial<Record<TriKey, number>> = {};
  let wrong = '';
  for (const { k, t } of typed) {
    const q = calcEval(t);
    if (!q) continue;
    if (!q.ok) wrong ||= q.open ? '' : q.error;
    else if (k === 'g') nums.g = q.val.pct ? q.val.v * 100 : q.val.v;
    else if (q.val.d === (k === 's' ? 0 : 1) || q.val.d === 0) nums[k] = q.val.v;
    else wrong ||= 'Isi dengan panjang, bukan luas';
  }
  const res = solveTri(nums);
  const out = res?.ok ? res.out : null;
  const set = (k: TriKey, t: string) => {
    // Sudut dan kemiringan adalah hal yang sama: mengisi yang satu mengganti yang lain.
    const rest = typed.filter((q) => q.k !== k && !((k === 's' && q.k === 'g') || (k === 'g' && q.k === 's')));
    const at = typed.findIndex((q) => q.k === k);
    if (!t) setTyped(rest);
    else if (at >= 0) setTyped(typed.map((q) => (q.k === k ? { k, t } : q)));
    else setTyped([...rest.slice(-1), { k, t }]);
  };
  const lone = nums.s != null ? Math.tan((nums.s * Math.PI) / 180) * 100 : nums.g != null ? (Math.atan(nums.g / 100) * 180) / Math.PI : null;
  const shown = (k: TriKey): number | null => {
    if (out) return out[k];
    // Sudut saja sudah cukup untuk kemiringannya, dan sebaliknya.
    if (!res && lone != null && nums.s != null && nums.s > 0 && nums.s < 90 && k === 'g') return lone;
    if (!res && lone != null && nums.g != null && nums.g > 0 && k === 's') return lone;
    return null;
  };
  const err = wrong || (res && !res.ok ? res.error : '');
  return (
    <section aria-label="Segitiga siku-siku dan kemiringan" data-testid="calc-tri">
      <div className="mb-1.5 flex items-center gap-2">
        <svg viewBox="0 0 64 34" className="h-9 w-16 shrink-0 text-slate-500" aria-hidden>
          <path d="M4 30H58V6Z" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
          <path d="M52 30v-6h6M18 30a14 14 0 0 0-1.6-6" fill="none" stroke="currentColor" strokeWidth={1.3} />
        </svg>
        <p className="min-w-0 flex-1 text-xs text-slate-600">Segitiga siku-siku dan kemiringan. Isi dua, sisanya dihitung.</p>
        {typed.length > 0 && <button type="button" className={act} onClick={() => setTyped([])} data-testid="calc-tri-clear">Kosongkan</button>}
      </div>
      <ul className="flex flex-col gap-1">
        {TRI.map(({ k, label, unit }) => {
          const mine = typed.find((q) => q.k === k);
          const v = mine ? null : shown(k);
          const full = v ?? nums[k];
          return (
            <li key={k} className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <span className="w-20 shrink-0">{label}</span>
                <input
                  value={mine ? mine.t : v != null ? calcRaw(v, k === 's' || k === 'g' ? 2 : 3) : ''}
                  inputMode="decimal"
                  autoComplete="off"
                  className={`${box} ${v != null ? '!bg-emerald-50 !text-emerald-900' : ''}`}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => set(k, e.target.value)}
                  data-testid={`calc-tri-${k}`}
                />
                <span className="w-4 shrink-0 text-slate-500">{unit}</span>
              </label>
              <button
                type="button"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-control text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                aria-label={`Salin ${label.toLowerCase()}`}
                disabled={full == null}
                onClick={() => {
                  const t = calcRaw(full!, k === 's' || k === 'g' ? 2 : 3);
                  onCopy(t, () => calc.keep({ src: `${label} segitiga${out ? ` (alas ${calcNum(out.a)} m, tinggi ${calcNum(out.t)} m)` : ''}`, out: unit === 'm' ? `${t} m` : t + unit, token: unit === 'm' ? `${t} m` : t + unit }));
                }}
              >
                <Copy className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
      {err && <p className="mt-1 text-xs font-semibold text-red-700" data-testid="calc-tri-err">{err}</p>}
    </section>
  );
}
