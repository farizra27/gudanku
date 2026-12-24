'use client';

/**
 * Tautan 3D klien: buat, salin, kirim lewat WhatsApp, perbarui, atur permission-nya, dan cabut.
 * Isi yang dikirim diatur di rabClientLink.ts (salinan denah tanpa harga).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Eye, Globe, Link2, Lock, MessageCircle, RefreshCw, Smartphone, Timer, Trash2 } from 'lucide-react';
import { accessNow, clientSnapshot, createLink, dropDevice, expired, linkUrl, LinkNotReady, listLinks, refreshLink, revokeLink, setPermission, type ClientLink, type LinkAccess, type LinkPermission } from '@/lib/rab/rabClientLink';
import type { RabSiteModel } from '@/types/rab';
import { btnGhostSm, btnPrimary, inputCls, RabModal, selectCls, Toggle } from './RabUi';

const ACCESS: Record<LinkAccess, { label: string; icon: React.ReactNode; note: string; tone: string }> = {
  PUBLIC: { label: 'Public', icon: <Globe />, note: 'Siapa pun yang memegang tautan bisa membukanya.', tone: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  LIMITED: { label: 'Limited', icon: <Timer />, note: 'Hanya perangkat pertama yang membukanya yang bisa membuka lagi, sampai waktunya habis. Disalin ke perangkat lain tidak bisa dibuka.', tone: 'border-amber-200 bg-amber-50 text-amber-900' },
  RESTRICTED: { label: 'Restricted', icon: <Lock />, note: 'Tautan tidak bisa dibuka siapa pun. Halaman klien yang sedang terbuka ikut tertutup dalam sekitar 20 detik.', tone: 'border-red-200 bg-red-50 text-red-800' },
};
const HOURS: [string, string][] = [['1', '1 jam'], ['6', '6 jam'], ['12', '12 jam'], ['24', '24 jam'], ['72', '3 hari'], ['168', '7 hari'], ['720', '30 hari'], ['2160', '90 hari']];
interface Draft {
  access: LinkAccess;
  /** Jam; '' = tanpa batas, 'KEEP' = batas yang sekarang, 'X' = atur sendiri. */
  timer: string;
  n: string;
  unit: 'JAM' | 'HARI';
}
const custom = (d: Draft) => Number(d.n.replace(',', '.')) * (d.unit === 'HARI' ? 24 : 1);
const hoursOf = (d: Draft) => (d.timer === 'X' ? custom(d) : Number(d.timer));
/** Pesan bila isian belum benar. */
const wrong = (d: Draft) => (d.access === 'RESTRICTED' || d.timer !== 'X' || (custom(d) >= 0.1 && custom(d) <= 8760) ? '' : 'Isi waktu antara 0,1 jam dan 365 hari.');
const permOf = (d: Draft, keep: string | null): LinkPermission => ({
  access: d.access,
  expires_at: d.access === 'RESTRICTED' || !d.timer ? null : d.timer === 'KEEP' ? keep : new Date(Date.now() + hoursOf(d) * 36e5).toISOString(),
});
/** "23 jam 10 menit lagi" */
const leftOf = (iso: string) => {
  const m = Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 6e4));
  return m >= 2880 ? `${Math.floor(m / 1440)} hari lagi` : m >= 60 ? `${Math.floor(m / 60)} jam${m % 60 ? ` ${m % 60} menit` : ''} lagi` : `${m} menit lagi`;
};
const day = (s: string) => new Date(s).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Gagal. Coba lagi.');

function PermissionFields({ d, onChange, keep }: { d: Draft; onChange: (d: Draft) => void; keep?: string | null }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Permission">
        {(Object.keys(ACCESS) as LinkAccess[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={d.access === k}
            onClick={() => onChange({ ...d, access: k, timer: k === 'LIMITED' && !d.timer ? '24' : d.timer })}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border px-2 text-xs font-semibold shadow-sm [&_svg]:h-4 [&_svg]:w-4 ${d.access === k ? 'border-primary bg-primary/20 text-slate-900' : 'border-slate-200 bg-white text-slate-600'}`}
            data-testid={`perm-${k}`}
          >
            {ACCESS[k].icon} {ACCESS[k].label}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-600">{ACCESS[d.access].note}</p>
      {d.access !== 'RESTRICTED' && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-[11rem] flex-1 flex-col gap-1 text-xs font-semibold text-slate-600">
            Menjadi Restricted otomatis setelah
            <select className={selectCls} value={d.timer} onChange={(e) => onChange({ ...d, timer: e.target.value })} data-testid="perm-timer">
              {keep && <option value="KEEP">Tetap sampai {day(keep)}</option>}
              {HOURS.map(([v, s]) => (
                <option key={v} value={v}>
                  {s}
                </option>
              ))}
              <option value="X">Atur sendiri</option>
              {d.access === 'PUBLIC' && <option value="">Tanpa batas waktu</option>}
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
      )}
      {wrong(d) && <p className="text-xs font-semibold text-red-700">{wrong(d)}</p>}
    </div>
  );
}

export function ClientLinkPanel({ rabId, site, title, onClose }: { rabId: string; site: RabSiteModel; title: string; onClose: () => void }) {
  const [rows, setRows] = useState<ClientLink[] | null>(null);
  const [off, setOff] = useState('');
  const [err, setErr] = useState('');
  const [name, setName] = useState(title);
  const [perm, setPerm] = useState<Draft>({ access: 'PUBLIC', timer: '720', n: '2', unit: 'HARI' });
  const [edit, setEdit] = useState<{ id: string; d: Draft } | null>(null);
  const [plan, setPlan] = useState(true);
  const [dims, setDims] = useState(true);
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');
  const [asking, setAsking] = useState('');

  const bad = (e: unknown) => (e instanceof LinkNotReady ? setOff(e.message) : setErr(msg(e)));
  const load = useCallback(() => {
    listLinks(rabId).then(setRows, (e) => {
      setRows([]);
      bad(e);
    });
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

  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    busyRef.current = true;
    setErr('');
    try {
      await fn();
    } catch (e) {
      bad(e);
    } finally {
      setBusy('');
      busyRef.current = false;
    }
  };
  const flash = (key: string) => {
    setDone(key);
    window.setTimeout(() => setDone((d) => (d === key ? '' : d)), 1800);
  };
  const create = () =>
    run('new', async () => {
      const l = await createLink(rabId, name, permOf(perm, null), await clientSnapshot(site, { plan, dims: plan && dims }));
      setRows((r) => [l, ...(r ?? [])]);
    });
  const copy = async (l: ClientLink) => {
    try {
      await navigator.clipboard.writeText(linkUrl(l.token));
      flash(`copy:${l.id}`);
    } catch {
      setErr('Tautan tidak bisa disalin otomatis. Tekan lama tautannya lalu salin.');
    }
  };

  return (
    <RabModal title="Tautan 3D klien" subtitle="Klien membuka rumah 3D di HP atau laptop tanpa login. Hanya bisa melihat, tanpa harga dan isi RAB." onClose={onClose}>
      <div className="flex flex-col gap-4" data-testid="client-link-panel">
        {off ? (
          <div className="rounded-card border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900" role="alert" data-testid="client-link-off">
            {off} Setelah SQL tautan klien dijalankan di Supabase, menu ini langsung bisa dipakai.
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-slate-50 p-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
              Judul yang dilihat klien
              <input className={inputCls} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} data-testid="client-link-name" />
            </label>
            <PermissionFields d={perm} onChange={setPerm} />
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Toggle checked={plan} onChange={setPlan} label="Sertakan denah 2D" /> Sertakan denah 2D
              </label>
              {plan && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Toggle checked={dims} onChange={setDims} label="Tulis ukuran di denah" /> Tulis ukuran di denah
                </label>
              )}
            </div>
            <button type="button" className={`${btnPrimary} self-start max-sm:w-full`} disabled={!!busy || !name.trim() || !site.rooms.length || !!wrong(perm)} onClick={create} data-testid="client-link-create">
              <Link2 /> {busy === 'new' ? 'Membuat…' : 'Buat tautan'}
            </button>
          </div>
        )}
        {err && (
          <div className="rounded-control border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
            {err}
          </div>
        )}
        {!off && rows === null && <p className="text-sm text-slate-500">Memuat tautan…</p>}
        {!off && rows?.length === 0 && !err && <p className="text-sm text-slate-500">Belum ada tautan untuk denah ini.</p>}
        {!!rows?.length && (
          <ul className="flex flex-col gap-2">
            {rows.map((l) => {
              const now = accessNow(l);
              const dead = now === 'RESTRICTED';
              const put = (n: ClientLink) => setRows((r) => (r ?? []).map((x) => (x.id === n.id ? n : x)));
              const url = linkUrl(l.token);
              return (
                <li key={l.id} className="rounded-card border border-slate-200 bg-white p-3" data-testid="client-link-row">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <b className="min-w-0 truncate text-sm text-slate-900">{l.title}</b>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600" data-testid="perm-now">
                    Permission saat ini:
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold [&_svg]:h-3.5 [&_svg]:w-3.5 ${ACCESS[now].tone}`}>
                      {ACCESS[now].icon} {ACCESS[now].label}
                    </span>
                    <span>{expired(l) ? `otomatis sejak ${day(l.expires_at!)}` : dead ? '' : l.expires_at ? `menjadi Restricted ${day(l.expires_at)} (${leftOf(l.expires_at)})` : 'tanpa batas waktu'}</span>
                    <button
                      type="button"
                      className={`${btnGhostSm} ml-auto`}
                      disabled={!!busy}
                      aria-expanded={edit?.id === l.id}
                      onClick={() => setEdit(edit?.id === l.id ? null : { id: l.id, d: { access: now, timer: dead ? '24' : l.expires_at ? 'KEEP' : '', n: '2', unit: 'HARI' } })}
                      data-testid="perm-edit"
                    >
                      Ubah permission
                    </button>
                  </div>
                  {edit?.id === l.id && (
                    <div className="mt-2 flex flex-col gap-2.5 rounded-control border border-slate-200 bg-slate-50 p-2.5">
                      <PermissionFields d={edit.d} keep={dead ? null : l.expires_at} onChange={(d) => setEdit({ id: l.id, d })} />
                      <div className="flex justify-end gap-2">
                        <button type="button" className={btnGhostSm} onClick={() => setEdit(null)}>
                          Batal
                        </button>
                        <button
                          type="button"
                          className={`${btnPrimary} !min-h-[36px] !text-xs`}
                          disabled={!!busy || !!wrong(edit.d)}
                          onClick={() =>
                            run(`perm:${l.id}`, async () => {
                              put(await setPermission(l.id, permOf(edit.d, l.expires_at)));
                              setEdit(null);
                            })
                          }
                          data-testid="perm-save"
                        >
                          {busy === `perm:${l.id}` ? 'Menyimpan…' : 'Simpan permission'}
                        </button>
                      </div>
                    </div>
                  )}
                  {now === 'LIMITED' && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-600" data-testid="perm-device">
                      <Smartphone className="h-3.5 w-3.5" />
                      {l.device_at ? `Terkunci di ${l.device_label || 'satu perangkat'} sejak ${day(l.device_at)}` : 'Belum dibuka. Perangkat pertama yang membuka menjadi pemegangnya, jadi jangan dibuka sendiri dulu.'}
                      {l.device_at && (
                        <button type="button" className={btnGhostSm} disabled={!!busy} title="Mis. klien ganti HP: perangkat berikutnya yang membuka menjadi pemegangnya" onClick={() => run(`dev:${l.id}`, async () => put(await dropDevice(l.id)))} data-testid="perm-drop">
                          Lepas perangkat
                        </button>
                      )}
                    </div>
                  )}
                  <div className="mt-1 select-all break-all rounded-control bg-slate-50 px-2 py-1.5 text-xs text-slate-700">{url}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                    <span>Isi denah per {day(l.updated_at)}</span>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" /> {l.view_count ? `Dibuka ${l.view_count}×, terakhir ${day(l.last_view_at!)}` : 'Belum dibuka'}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2">
                    {!dead && (
                      <>
                        <button type="button" className={btnGhostSm} onClick={() => void copy(l)} data-testid="client-link-copy">
                          {done === `copy:${l.id}` ? <Check /> : <Copy />} {done === `copy:${l.id}` ? 'Tersalin' : 'Salin'}
                        </button>
                        <a className={btnGhostSm} href={`https://wa.me/?text=${encodeURIComponent(`${l.title}\nLihat rumah 3D: ${url}`)}`} target="_blank" rel="noreferrer" data-testid="client-link-wa">
                          <MessageCircle /> WhatsApp
                        </a>
                        {now === 'PUBLIC' && (
                          <a className={btnGhostSm} href={url} target="_blank" rel="noreferrer">
                            <ExternalLink /> Buka
                          </a>
                        )}
                        <button
                          type="button"
                          className={btnGhostSm}
                          disabled={!!busy}
                          title="Ganti isi tautan ini dengan denah saat ini"
                          onClick={() =>
                            run(`up:${l.id}`, async () => {
                              const n = await refreshLink(l.id, await clientSnapshot(site, { plan, dims: plan && dims }));
                              put(n);
                              flash(`up:${l.id}`);
                            })
                          }
                          data-testid="client-link-refresh"
                        >
                          {done === `up:${l.id}` ? <Check /> : <RefreshCw />} {busy === `up:${l.id}` ? 'Mengirim…' : done === `up:${l.id}` ? 'Sudah terbaru' : 'Perbarui isi'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className={`${btnGhostSm} ml-auto !text-red-700`}
                      disabled={!!busy}
                      onClick={() =>
                        asking !== l.id
                          ? setAsking(l.id)
                          : void run(`rm:${l.id}`, async () => {
                              await revokeLink(l.id);
                              setRows((r) => (r ?? []).filter((x) => x.id !== l.id));
                            })
                      }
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
        )}
        {!off && (
          <p className="text-xs text-slate-500">
            Klien melihat salinan denah saat tautan dibuat. Perubahan Anda sesudahnya baru terlihat setelah <b>Perbarui isi</b>, yang juga memakai pilihan denah 2D dan ukuran di atas. <b>Cabut</b> menghapus tautan dan salinannya untuk selamanya; untuk menutup sementara, pilih Restricted.
          </p>
        )}
      </div>
    </RabModal>
  );
}
