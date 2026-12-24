'use client';

/**
 * Tautan 3D klien: buat, salin, kirim lewat WhatsApp, perbarui, dan cabut.
 * Isi yang dikirim diatur di rabClientLink.ts (salinan denah tanpa harga).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Eye, Link2, MessageCircle, RefreshCw, Trash2 } from 'lucide-react';
import { clientSnapshot, createLink, expired, linkUrl, LinkNotReady, listLinks, refreshLink, revokeLink, type ClientLink } from '@/lib/rab/rabClientLink';
import type { RabSiteModel } from '@/types/rab';
import { btnGhostSm, btnPrimary, inputCls, RabModal, selectCls, Toggle } from './RabUi';

const EXPIRY: { v: string; label: string; days: number | null }[] = [
  { v: '7', label: '7 hari', days: 7 },
  { v: '30', label: '30 hari', days: 30 },
  { v: '90', label: '90 hari', days: 90 },
  { v: '0', label: 'Tanpa batas', days: null },
];
const day = (s: string) => new Date(s).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Gagal. Coba lagi.');

export function ClientLinkPanel({ rabId, site, title, onClose }: { rabId: string; site: RabSiteModel; title: string; onClose: () => void }) {
  const [rows, setRows] = useState<ClientLink[] | null>(null);
  const [off, setOff] = useState('');
  const [err, setErr] = useState('');
  const [name, setName] = useState(title);
  const [exp, setExp] = useState('30');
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

  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    setErr('');
    try {
      await fn();
    } catch (e) {
      bad(e);
    } finally {
      setBusy('');
    }
  };
  const flash = (key: string) => {
    setDone(key);
    window.setTimeout(() => setDone((d) => (d === key ? '' : d)), 1800);
  };
  const create = () =>
    run('new', async () => {
      const days = EXPIRY.find((x) => x.v === exp)?.days ?? null;
      const l = await createLink(rabId, name, days, await clientSnapshot(site, { plan, dims: plan && dims }));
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
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Judul yang dilihat klien
                <input className={inputCls} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} data-testid="client-link-name" />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Berlaku
                <select className={selectCls} value={exp} onChange={(e) => setExp(e.target.value)} data-testid="client-link-exp">
                  {EXPIRY.map((x) => (
                    <option key={x.v} value={x.v}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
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
            <button type="button" className={`${btnPrimary} self-start max-sm:w-full`} disabled={!!busy || !name.trim() || !site.rooms.length} onClick={create} data-testid="client-link-create">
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
              const dead = expired(l);
              const url = linkUrl(l.token);
              return (
                <li key={l.id} className="rounded-card border border-slate-200 bg-white p-3" data-testid="client-link-row">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <b className="min-w-0 truncate text-sm text-slate-900">{l.title}</b>
                    <span className={`text-xs font-semibold ${dead ? 'text-red-700' : 'text-slate-600'}`}>{dead ? 'Kedaluwarsa' : l.expires_at ? `Berlaku sampai ${day(l.expires_at)}` : 'Tanpa batas waktu'}</span>
                  </div>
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
                        <a className={btnGhostSm} href={url} target="_blank" rel="noreferrer">
                          <ExternalLink /> Buka
                        </a>
                        <button
                          type="button"
                          className={btnGhostSm}
                          disabled={!!busy}
                          title="Ganti isi tautan ini dengan denah saat ini"
                          onClick={() =>
                            run(`up:${l.id}`, async () => {
                              const n = await refreshLink(l.id, await clientSnapshot(site, { plan, dims: plan && dims }));
                              setRows((r) => (r ?? []).map((x) => (x.id === n.id ? n : x)));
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
            Klien melihat salinan denah saat tautan dibuat. Perubahan Anda sesudahnya baru terlihat setelah <b>Perbarui isi</b>, yang juga memakai pilihan denah 2D dan ukuran di atas. Siapa pun yang memegang tautan bisa membukanya sampai dicabut atau habis masa berlakunya.
          </p>
        )}
      </div>
    </RabModal>
  );
}
