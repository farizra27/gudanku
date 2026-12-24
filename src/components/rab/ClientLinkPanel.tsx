'use client';

/**
 * Tautan 3D klien: satu permission untuk seluruh proyek (seperti Google Drive).
 *  Public = satu tautan utama untuk siapa pun; Limited = tautan per orang; Restricted = semuanya tertutup.
 * Isi yang dikirim diatur di rabClientLink.ts (salinan denah tanpa harga).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Eye, Globe, Link2, Lock, MessageCircle, RefreshCw, Smartphone, Timer, Trash2 } from 'lucide-react';
import { clientSnapshot, createPersonal, dropDevice, expired, linkUrl, LinkNotReady, listLinks, projectAccess, refreshLinks, revokeLink, setExpiry, setProjectAccess, type ClientLink, type LinkAccess } from '@/lib/rab/rabClientLink';
import type { RabSiteModel } from '@/types/rab';
import { btnGhostSm, btnPrimary, inputCls, RabModal, selectCls, Toggle } from './RabUi';

const ACCESS: Record<LinkAccess, { label: string; icon: React.ReactNode; note: string; tone: string }> = {
  PUBLIC: { label: 'Public', icon: <Globe />, note: 'Siapa pun yang memegang tautan proyek bisa membukanya.', tone: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  LIMITED: { label: 'Limited', icon: <Timer />, note: 'Hanya lewat tautan per orang. Tiap tautan punya batas waktu dan terkunci di perangkat pertama yang membukanya.', tone: 'border-amber-200 bg-amber-50 text-amber-900' },
  RESTRICTED: { label: 'Restricted', icon: <Lock />, note: 'Semua tautan proyek ini tertutup, termasuk tautan per orang. Halaman klien yang sedang terbuka ikut tertutup dalam sekitar 20 detik.', tone: 'border-red-200 bg-red-50 text-red-800' },
};
const HOURS: [string, string][] = [['1', '1 jam'], ['6', '6 jam'], ['12', '12 jam'], ['24', '24 jam'], ['72', '3 hari'], ['168', '7 hari'], ['720', '30 hari'], ['2160', '90 hari']];
interface Draft {
  /** Jam; '' = tanpa batas, 'KEEP' = batas yang sekarang, 'X' = atur sendiri. */
  timer: string;
  n: string;
  unit: 'JAM' | 'HARI';
}
const draft = (timer: string): Draft => ({ timer, n: '2', unit: 'HARI' });
const custom = (d: Draft) => Number(d.n.replace(',', '.')) * (d.unit === 'HARI' ? 24 : 1);
/** Pesan bila isian belum benar. */
const wrong = (d: Draft) => (d.timer !== 'X' || (custom(d) >= 0.1 && custom(d) <= 8760) ? '' : 'Isi waktu antara 0,1 jam dan 365 hari.');
const untilOf = (d: Draft) => new Date(Date.now() + (d.timer === 'X' ? custom(d) : Number(d.timer)) * 36e5).toISOString();
/** "23 jam 10 menit lagi" */
const leftOf = (iso: string) => {
  const m = Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 6e4));
  return m >= 2880 ? `${Math.floor(m / 1440)} hari lagi` : m >= 60 ? `${Math.floor(m / 60)} jam${m % 60 ? ` ${m % 60} menit` : ''} lagi` : `${m} menit lagi`;
};
const day = (s: string) => new Date(s).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Gagal. Coba lagi.');
const boxCls = 'flex flex-col gap-3 rounded-card border border-slate-200 bg-slate-50 p-3';

function TimerField({ label, d, onChange, keep, free }: { label: string; d: Draft; onChange: (d: Draft) => void; keep?: string | null; free?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[11rem] flex-1 flex-col gap-1 text-xs font-semibold text-slate-600">
          {label}
          <select className={selectCls} value={d.timer} onChange={(e) => onChange({ ...d, timer: e.target.value })} data-testid="perm-timer">
            {keep && <option value="KEEP">Sampai {day(keep)}</option>}
            {free && <option value="">Tanpa batas waktu</option>}
            {HOURS.map(([v, s]) => (
              <option key={v} value={v}>
                {s}
              </option>
            ))}
            <option value="X">Atur sendiri</option>
          </select>
        </label>
        {d.timer === 'X' && (
          <>
            <input className={`${inputCls} !w-20 text-right`} inputMode="decimal" value={d.n} onChange={(e) => onChange({ ...d, n: e.target.value.replace(/[^\d,.]/g, '') })} aria-label="Lama waktu" data-testid="perm-n" />
            <select className={`${selectCls} !w-24`} value={d.unit} onChange={(e) => onChange({ ...d, unit: e.target.value as Draft['unit'] })} aria-label="Satuan waktu" data-testid="perm-unit">
              <option value="JAM">jam</option>
              <option value="HARI">hari</option>
            </select>
          </>
        )}
      </div>
      {wrong(d) && <p className="text-xs font-semibold text-red-700">{wrong(d)}</p>}
    </div>
  );
}

export function ClientLinkPanel({ rabId, site, title, onClose }: { rabId: string; site: RabSiteModel; title: string; onClose: () => void }) {
  const [rows, setRows] = useState<ClientLink[] | null>(null);
  const [off, setOff] = useState('');
  const [err, setErr] = useState('');
  const [name, setName] = useState<string | null>(null);
  const [opts, setOpts] = useState<{ plan: boolean; dims: boolean } | null>(null);
  /** Timer Public yang sedang diatur sendiri; null = ikut yang tersimpan. */
  const [pub, setPub] = useState<Draft | null>(null);
  const [who, setWho] = useState('');
  const [fresh, setFresh] = useState<Draft>(draft('24'));
  const [edit, setEdit] = useState<{ id: string; d: Draft } | null>(null);
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');
  const [asking, setAsking] = useState('');

  const bad = (e: unknown) => (e instanceof LinkNotReady ? setOff(e.message) : setErr(msg(e)));
  const load = useCallback(() => {
    listLinks(rabId).then(setRows, bad);
  }, [rabId]);
  useEffect(load, [load]);
  // Selama panel terbuka: sisa waktu, jumlah dibuka & perangkat ikut terbaru.
  const busyRef = useRef(false);
  useEffect(() => {
    const t = window.setInterval(() => {
      if (busyRef.current || document.visibilityState !== 'visible') return;
      listLinks(rabId).then((r) => !busyRef.current && setRows(r), () => setRows((r) => r && [...r]));
    }, 20_000);
    return () => window.clearInterval(t);
  }, [rabId]);

  const main = rows?.find((l) => l.is_main);
  const people = rows?.filter((l) => !l.is_main) ?? [];
  const now = projectAccess(rows ?? []);
  // Judul & pilihan denah ikut yang sudah dikirim, sampai diganti di sini.
  const last = main ?? people[0];
  const judul = name ?? last?.title ?? title;
  const { plan, dims } = opts ?? { plan: last?.opts?.plan ?? true, dims: last?.opts?.dims ?? last?.opts?.plan ?? true };
  const snap = () => clientSnapshot(site, { plan, dims: plan && dims });

  /** Jalankan perubahan, lalu ambil lagi keadaan sebenarnya dari server. */
  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    busyRef.current = true;
    setErr('');
    try {
      await fn();
    } catch (e) {
      bad(e);
    }
    try {
      setRows(await listLinks(rabId));
    } catch (e) {
      bad(e);
    }
    setBusy('');
    busyRef.current = false;
  };
  const flash = (key: string) => {
    setDone(key);
    window.setTimeout(() => setDone((d) => (d === key ? '' : d)), 1800);
  };
  const setAccess = (access: LinkAccess, expires_at: string | null) =>
    run(`to:${access}`, async () => {
      await setProjectAccess(rabId, { access, expires_at }, judul, snap);
      setPub(null);
    });
  const copy = async (l: ClientLink) => {
    try {
      await navigator.clipboard.writeText(linkUrl(l.token));
      flash(`copy:${l.id}`);
    } catch {
      setErr('Tautan tidak bisa disalin otomatis. Tekan lama tautannya lalu salin.');
    }
  };
  const share = (l: ClientLink) => (
    <>
      <button type="button" className={btnGhostSm} onClick={() => void copy(l)} data-testid="client-link-copy">
        {done === `copy:${l.id}` ? <Check /> : <Copy />} {done === `copy:${l.id}` ? 'Tersalin' : 'Salin'}
      </button>
      <a className={btnGhostSm} href={`https://wa.me/?text=${encodeURIComponent(`${l.title}\nLihat rumah 3D: ${linkUrl(l.token)}`)}`} target="_blank" rel="noreferrer" data-testid="client-link-wa">
        <MessageCircle /> WhatsApp
      </a>
    </>
  );
  const urlBox = (l: ClientLink) => <div className="select-all break-all rounded-control border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700">{linkUrl(l.token)}</div>;
  const views = (l: ClientLink) => (
    <span className="inline-flex items-center gap-1">
      <Eye className="h-3.5 w-3.5" /> {l.view_count ? `Dibuka ${l.view_count}×, terakhir ${day(l.last_view_at!)}` : 'Belum dibuka'}
    </span>
  );
  const pubEnd = main?.access === 'PUBLIC' ? main.expires_at : null;

  return (
    <RabModal title="Tautan 3D klien" subtitle="Klien membuka rumah 3D di HP atau laptop tanpa login. Hanya bisa melihat, tanpa harga dan isi RAB." onClose={onClose}>
      <div className="flex flex-col gap-4" data-testid="client-link-panel">
        {off && (
          <div className="rounded-card border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900" role="alert" data-testid="client-link-off">
            {off} Setelah SQL tautan klien dijalankan di Supabase, menu ini langsung bisa dipakai.
          </div>
        )}
        {err && (
          <div className="rounded-control border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
            {err}
          </div>
        )}
        {!off && !rows && !err && <p className="text-sm text-slate-500">Memuat tautan…</p>}
        {!off && rows && (
          <>
            <section className={boxCls} data-testid="perm-project">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600" data-testid="perm-now">
                <b className="text-sm text-slate-900">Permission saat ini</b>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold [&_svg]:h-3.5 [&_svg]:w-3.5 ${ACCESS[now].tone}`}>
                  {ACCESS[now].icon} {ACCESS[now].label}
                </span>
                {busy.startsWith('to:') && <span>Menyimpan…</span>}
              </div>
              <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Permission proyek">
                {(Object.keys(ACCESS) as LinkAccess[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={now === k}
                    disabled={!!busy || !site.rooms.length}
                    onClick={() => (k !== now || (main && main.access !== k)) && void setAccess(k, k === 'PUBLIC' ? untilOf(draft('720')) : null)}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border px-2 text-xs font-semibold shadow-sm disabled:opacity-60 [&_svg]:h-4 [&_svg]:w-4 ${now === k ? 'border-primary bg-primary/20 text-slate-900' : 'border-slate-200 bg-white text-slate-600'}`}
                    data-testid={`perm-${k}`}
                  >
                    {ACCESS[k].icon} {ACCESS[k].label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-600">{ACCESS[now].note} Perubahan langsung berlaku.</p>
              {now !== 'PUBLIC' && pubEnd && <p className="text-xs font-semibold text-slate-700">Timer Public habis {day(pubEnd)}, tautan proyek tertutup otomatis.</p>}
              {now === 'PUBLIC' && main && (
                <>
                  <TimerField
                    label="Tautan proyek tertutup otomatis setelah"
                    free
                    keep={main.expires_at}
                    d={pub ?? draft(main.expires_at ? 'KEEP' : '')}
                    onChange={(d) => (d.timer === 'X' ? setPub(d) : d.timer === 'KEEP' ? setPub(null) : void setAccess('PUBLIC', d.timer ? untilOf(d) : null))}
                  />
                  {pub && (
                    <button type="button" className={`${btnPrimary} !min-h-[36px] self-end !text-xs`} disabled={!!busy || !!wrong(pub)} onClick={() => void setAccess('PUBLIC', untilOf(pub))} data-testid="perm-save">
                      Simpan waktu
                    </button>
                  )}
                  {urlBox(main)}
                  <div className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                    {main.expires_at && <span>{leftOf(main.expires_at)}</span>}
                    {views(main)}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {share(main)}
                    <a className={btnGhostSm} href={linkUrl(main.token)} target="_blank" rel="noreferrer">
                      <ExternalLink /> Buka
                    </a>
                  </div>
                </>
              )}
            </section>

            {(now === 'LIMITED' || people.length > 0) && (
              <section className="flex flex-col gap-2" data-testid="perm-people">
                <b className="text-sm text-slate-900">Tautan per orang</b>
                {now === 'LIMITED' && (
                  <div className={boxCls}>
                    <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                      Untuk siapa
                      <input className={inputCls} value={who} maxLength={80} placeholder="Mis. Pak Budi" onChange={(e) => setWho(e.target.value)} data-testid="client-link-who" />
                    </label>
                    <TimerField label="Berlaku selama" d={fresh} onChange={setFresh} />
                    <button
                      type="button"
                      className={`${btnPrimary} self-start max-sm:w-full`}
                      disabled={!!busy || !who.trim() || !judul.trim() || !site.rooms.length || !!wrong(fresh)}
                      onClick={() =>
                        void run('new', async () => {
                          await createPersonal(rabId, judul, who, untilOf(fresh), await snap());
                          setWho('');
                        })
                      }
                      data-testid="client-link-create"
                    >
                      <Link2 /> {busy === 'new' ? 'Membuat…' : 'Buat tautan'}
                    </button>
                  </div>
                )}
                <ul className="flex flex-col gap-2">
                  {people.map((l) => {
                    const over = expired(l);
                    const dead = over || now === 'RESTRICTED' || l.access === 'RESTRICTED';
                    return (
                      <li key={l.id} className="flex flex-col gap-1.5 rounded-card border border-slate-200 bg-white p-3" data-testid="client-link-row">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                          <b className="min-w-0 truncate text-sm text-slate-900">{l.recipient || 'Tanpa nama'}</b>
                          <span className={dead ? 'font-semibold text-red-700' : ''}>
                            {over ? `Waktu habis ${day(l.expires_at!)}` : dead ? 'Tertutup karena Restricted' : l.expires_at ? `Sampai ${day(l.expires_at)} (${leftOf(l.expires_at)})` : 'Tanpa batas waktu'}
                          </span>
                        </div>
                        {l.access === 'LIMITED' && (
                          <div className="flex items-start gap-1.5 text-xs text-slate-600" data-testid="perm-device">
                            <Smartphone className="mt-px h-3.5 w-3.5 shrink-0" />
                            {l.device_at ? `Terkunci di ${l.device_label || 'satu perangkat'} sejak ${day(l.device_at)}` : 'Belum dibuka. Jangan dibuka sendiri dulu, karena perangkat pertama menjadi pemegangnya.'}
                          </div>
                        )}
                        {!dead && urlBox(l)}
                        <div className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                          <span>Isi denah per {day(l.updated_at)}</span>
                          {views(l)}
                        </div>
                        {edit?.id === l.id && (
                          <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-2.5" data-testid="perm-time-edit">
                            <TimerField label="Berlaku selama, dihitung dari sekarang" d={edit.d} onChange={(d) => setEdit({ id: l.id, d })} />
                            <div className="flex justify-end gap-2">
                              <button type="button" className={btnGhostSm} onClick={() => setEdit(null)}>
                                Batal
                              </button>
                              <button
                                type="button"
                                className={`${btnPrimary} !min-h-[36px] !text-xs`}
                                disabled={!!busy || !!wrong(edit.d)}
                                onClick={() =>
                                  void run(`time:${l.id}`, async () => {
                                    await setExpiry(l.id, untilOf(edit.d));
                                    setEdit(null);
                                  })
                                }
                                data-testid="perm-time-save"
                              >
                                Simpan waktu
                              </button>
                            </div>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-1 border-t border-slate-100 pt-2">
                          {!dead && share(l)}
                          <button type="button" className={btnGhostSm} disabled={!!busy} aria-expanded={edit?.id === l.id} onClick={() => setEdit(edit?.id === l.id ? null : { id: l.id, d: draft('24') })} data-testid="perm-time">
                            <Timer /> Ubah waktu
                          </button>
                          {l.device_at && (
                            <button type="button" className={btnGhostSm} disabled={!!busy} title="Mis. klien ganti HP: perangkat berikutnya yang membuka menjadi pemegangnya" onClick={() => void run(`dev:${l.id}`, () => dropDevice(l.id))} data-testid="perm-drop">
                              <Smartphone /> Lepas perangkat
                            </button>
                          )}
                          <button
                            type="button"
                            className={`${btnGhostSm} ml-auto !text-red-700`}
                            disabled={!!busy}
                            onClick={() => (asking !== l.id ? setAsking(l.id) : void run(`rm:${l.id}`, () => revokeLink(l.id)))}
                            onBlur={() => setAsking('')}
                            data-testid="client-link-revoke"
                          >
                            <Trash2 /> {asking === l.id ? 'Ketuk lagi untuk mencabut' : 'Cabut'}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <section className={boxCls} data-testid="perm-content">
              <b className="text-sm text-slate-900">Isi yang dilihat klien</b>
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Judul
                <input className={inputCls} value={judul} maxLength={120} onChange={(e) => setName(e.target.value)} data-testid="client-link-name" />
              </label>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Toggle checked={plan} onChange={(v) => setOpts({ plan: v, dims })} label="Sertakan denah 2D" /> Sertakan denah 2D
                </label>
                {plan && (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <Toggle checked={dims} onChange={(v) => setOpts({ plan, dims: v })} label="Tulis ukuran di denah" /> Tulis ukuran di denah
                  </label>
                )}
              </div>
              {last && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 flex-1 text-xs text-slate-500">Klien melihat salinan denah{main ? ` per ${day(main.updated_at)}` : ''}. Perubahan Anda sesudahnya baru terlihat setelah Perbarui isi.</p>
                  <button
                    type="button"
                    className={btnGhostSm}
                    disabled={!!busy || !judul.trim() || !site.rooms.length}
                    title="Ganti isi semua tautan proyek ini dengan denah saat ini"
                    onClick={() =>
                      void run('up', async () => {
                        await refreshLinks(rabId, judul, await snap());
                        setName(null);
                        setOpts(null);
                        flash('up');
                      })
                    }
                    data-testid="client-link-refresh"
                  >
                    {done === 'up' ? <Check /> : <RefreshCw />} {busy === 'up' ? 'Mengirim…' : done === 'up' ? 'Sudah terbaru' : 'Perbarui isi'}
                  </button>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </RabModal>
  );
}
