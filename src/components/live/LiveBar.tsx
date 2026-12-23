'use client';

/** Live RaB.Ku: siapa yang sedang membuka RAB ini (klik = ikuti pandangannya) + tombol Bagikan. */
import React, { useState } from 'react';
import { Eye, UserPlus } from 'lucide-react';
import { setFollow, type LivePeer } from '@/lib/live/session';
import { useLive } from '@/lib/live/hooks';
import { useAppData } from '@/context/AppDataContext';
import { createPortal } from 'react-dom';
import { ShareModal } from './ShareModal';

const PAGE: Record<string, string> = { LEMBAR: 'Lembar RAB', RUANGAN: 'Ruangan & Ukuran', BELANJA: 'Daftar Belanja', REKAP: 'Rekap', BUDGET: 'Kontrol Budget', ADDENDUM: 'Addendum' };
export const initials = (n: string) =>
  n
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || '?';
export function whereIs(p: LivePeer): string {
  const d = p.view?.dwg;
  if (d) return `Editor DWG ${d.canvas === 'TAMPAK' ? 'Tampak' : d.canvas}`;
  return PAGE[p.view?.page || ''] || 'RAB ini';
}

export function LiveAvatars({ max = 4 }: { max?: number }) {
  const { peers, follow, me } = useLive();
  const [more, setMore] = useState(false);
  if (!me || !peers.length) return null;
  const shown = peers.length > max ? peers.slice(0, max - 1) : peers;
  const rest = peers.slice(shown.length);
  const tip = (p: LivePeer) => `${p.name} (${p.level < 2 ? 'melihat' : 'mengedit'}) · ${whereIs(p)}. ${follow === p.cid ? 'Klik untuk berhenti mengikuti' : 'Klik untuk mengikuti'}`;
  return (
    <div className="relative flex shrink-0 items-center -space-x-1.5" data-testid="live-avatars">
      {shown.map((p) => (
        <button
          key={p.cid}
          type="button"
          onClick={() => setFollow(follow === p.cid ? null : p.cid)}
          aria-pressed={follow === p.cid}
          aria-label={tip(p)}
          title={tip(p)}
          style={{ background: p.color, boxShadow: follow === p.cid ? `0 0 0 2px #fff, 0 0 0 4px ${p.color}` : undefined }}
          className={`relative grid h-8 w-8 place-items-center rounded-full border-2 border-white text-[0.6875rem] font-bold text-white ${follow === p.cid ? 'z-10' : ''}`}
          data-testid="live-avatar"
        >
          {initials(p.name)}
          {p.level < 2 && (
            <span className="absolute -bottom-1 -right-1 grid h-3.5 w-3.5 place-items-center rounded-full bg-white text-slate-700">
              <Eye className="h-2.5 w-2.5" />
            </span>
          )}
        </button>
      ))}
      {rest.length > 0 && (
        <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} aria-label={`${rest.length} orang lagi`} className="grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-slate-700 text-[0.6875rem] font-bold text-white">
          +{rest.length}
        </button>
      )}
      {more && rest.length > 0 && (
        <>
          <button type="button" aria-label="Tutup" tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setMore(false)} />
          <ul className="absolute right-0 top-10 z-50 w-60 rounded-card border border-slate-200 bg-white py-1 shadow-lg">
            {rest.map((p) => (
              <li key={p.cid}>
                <button type="button" onClick={() => (setFollow(p.cid), setMore(false))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{p.name}</span>
                  <span className="text-xs text-slate-500">{whereIs(p)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function ShareButton({ projectId, projectName, rabId, compact, className }: { projectId: string; projectName: string; rabId: string; compact?: boolean; className: string }) {
  const { onlineMode } = useAppData();
  const [open, setOpen] = useState(false);
  if (!onlineMode) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-label="Bagikan" title="Bagikan: atur siapa yang bisa melihat dan mengedit" data-testid="btn-share">
        <UserPlus />
        {!compact && <span>Bagikan</span>}
      </button>
      {/* Di luar bar atas: bar yang memakai efek blur membuat posisi "fixed" terpotong di HP. */}
      {open &&
        createPortal(
          <div className="relative z-[95]">
            <ShareModal projectId={projectId} projectName={projectName} rabId={rabId} onClose={() => setOpen(false)} />
          </div>,
          document.body
        )}
    </>
  );
}

/** Bingkai & keterangan saat mengikuti seseorang. */
export function FollowFrame() {
  const { peers, follow } = useLive();
  const p = peers.find((x) => x.cid === follow);
  if (!p) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[85]" style={{ boxShadow: `inset 0 0 0 4px ${p.color}` }} data-testid="follow-frame">
      <div className="pointer-events-auto absolute bottom-4 left-1/2 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-full py-1.5 pl-4 pr-1.5 text-xs font-semibold text-white shadow-lg" style={{ background: p.color }} role="status">
        <span className="truncate">Mengikuti {p.name}</span>
        <button type="button" onClick={() => setFollow(null)} className="rounded-full bg-white/25 px-3 py-1 hover:bg-white/40" data-testid="follow-stop">
          Berhenti
        </button>
      </div>
    </div>
  );
}
