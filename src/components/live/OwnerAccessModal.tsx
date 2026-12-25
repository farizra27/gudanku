'use client';

/** Access Permission per Pemilik Rumah: berlaku untuk semua proyek pemilik itu. Hanya Owner & Admin. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ownerCategories, type OwnerCategory } from '@/lib/projectFacets';
import { isOwnerLike } from '@/lib/roles';
import { LEVEL_LABEL, loadOwnerAccess, refreshAccess, refreshAccessMap, saveOwnerAccess, setOwnerMember, type Access, type OwnerMember } from '@/lib/live/access';
import { useAccessMap } from '@/lib/live/hooks';
import { announceShare } from '@/lib/live/session';
import { RabModal, btnPrimary, btnSecondary, inputCls } from '@/components/rab/RabUi';
import { AccessBadge, AccessPicker } from './AccessPicker';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const sel = 'h-11 shrink-0 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900 disabled:bg-slate-50';

export function OwnerAccessModal({ initial, onClose }: { initial?: string; onClose: () => void }) {
  const { snapshot } = useAppData();
  const map = useAccessMap();
  const owners = useMemo(() => ownerCategories(snapshot?.projects || []), [snapshot]);
  const [key, setKey] = useState(initial || '');
  const cur = owners.find((o) => o.key === key);
  return (
    <RabModal
      size="md"
      title={cur ? cur.name : 'Akses Pemilik Rumah'}
      subtitle={cur ? `Berlaku untuk ${cur.count} proyek pemilik ini.` : 'Pilih Pemilik Rumah untuk mengatur siapa yang bisa melihat proyeknya.'}
      onClose={onClose}
      footer={
        cur && (
          <button type="button" className={btnSecondary} onClick={() => setKey('')}>
            <ArrowLeft /> Semua Pemilik Rumah
          </button>
        )
      }
    >
      {cur ? (
        <OwnerForm key={cur.key} owner={cur} />
      ) : owners.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Belum ada Pemilik Rumah.</p>
      ) : (
        <ul className="divide-y divide-slate-100" data-testid="owner-access-list">
          {owners.map((o) => (
            <li key={o.key}>
              <button type="button" onClick={() => setKey(o.key)} data-testid="owner-access-row" className="flex min-h-[52px] w-full items-center gap-3 rounded-control px-2 text-left hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">{o.name}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {o.count} proyek · {o.projects.join(', ')}
                  </span>
                </span>
                <AccessBadge access={o.staffOnly ? 'PUBLIC' : map?.owners[o.key] ?? 'PUBLIC'} />
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </RabModal>
  );
}

function OwnerForm({ owner }: { owner: OwnerCategory }) {
  const { snapshot, notify } = useAppData();
  const [access, setAccess] = useState<Access>('PUBLIC');
  const [members, setMembers] = useState<OwnerMember[]>([]);
  const [state, setState] = useState<'load' | 'ok' | 'error'>('load');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [level, setLevel] = useState<1 | 2>(2);

  const load = useCallback(async () => {
    try {
      const r = await loadOwnerAccess(owner.key);
      setAccess(r.access);
      setMembers(r.members);
      setState('ok');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState('error');
    }
  }, [owner.key]);
  useEffect(() => void load(), [load]);

  const act = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      await load();
      await Promise.all([refreshAccess(), refreshAccessMap()]);
      announceShare();
      notify(ok, 'info');
      return true;
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const users = useMemo(() => (snapshot?.users || []).filter((u) => u.is_active), [snapshot]);
  const mail = email.trim().toLowerCase();
  const target = users.find((u) => u.email.trim().toLowerCase() === mail);
  const mailError = !target ? '' : isOwnerLike(target.role) ? 'Owner dan Admin sudah bisa membuka semua proyek.' : target.role !== 'STAFF_RAB' ? 'Akun ini bukan Staff RaB.Ku, jadi tidak bisa membuka RaB.Ku.' : '';

  if (state === 'load') return <p className="py-6 text-center text-sm text-slate-500">Memuat izin…</p>;
  if (state === 'error') return <p className="rounded-control border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">{error}</p>;
  return (
    <div className="flex flex-col gap-4" data-testid="owner-access-form">
      <AccessPicker
        value={owner.staffOnly ? 'PUBLIC' : access}
        disabled={busy}
        locked={owner.staffOnly ? 'Pemilik Rumah ini dibuat Staff RaB.Ku, jadi aksesnya selalu Public.' : undefined}
        onChange={(a) => void act(() => saveOwnerAccess(owner.key, a), `Akses ${owner.name} diubah.`)}
      />
      {!owner.staffOnly && access === 'LIMITED' && (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-slate-600">Email yang diundang</h3>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!EMAIL.test(mail) || mailError) return;
              void act(() => setOwnerMember(owner.key, mail, level), `${mail} diundang ke proyek ${owner.name}.`).then((ok) => ok && setEmail(''));
            }}
          >
            <input type="email" list="owner-emails" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Undang lewat email" aria-label="Email yang diundang" className={`${inputCls} min-w-[12rem] flex-1`} data-testid="owner-email" />
            <datalist id="owner-emails">
              {users.filter((u) => u.role === 'STAFF_RAB').map((u) => (
                <option key={u.user_id} value={u.email}>
                  {u.full_name}
                </option>
              ))}
            </datalist>
            <select value={level} onChange={(e) => setLevel(Number(e.target.value) as 1 | 2)} aria-label="Izin untuk undangan" className={sel}>
              {([2, 1] as const).map((l) => (
                <option key={l} value={l}>
                  {LEVEL_LABEL[l]}
                </option>
              ))}
            </select>
            <button type="submit" className={btnPrimary} disabled={busy || !EMAIL.test(mail) || !!mailError} data-testid="owner-invite">
              Undang
            </button>
          </form>
          {mailError && <p className="text-xs text-red-700">{mailError}</p>}
          {members.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada yang diundang, jadi baru Admin yang bisa melihatnya.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {members.map((m) => {
                const u = users.find((x) => x.email.trim().toLowerCase() === m.email);
                return (
                  <li key={m.email} className="flex flex-wrap items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-slate-900">{u?.full_name || m.email}</div>
                      <div className="text-xs text-slate-500">{u ? m.email : 'Belum punya akun. Minta Admin membuat akun Staff RaB.Ku dengan email ini.'}</div>
                    </div>
                    <select className={sel} disabled={busy} value={m.level} aria-label={`Izin ${m.email}`} onChange={(e) => void act(() => setOwnerMember(owner.key, m.email, Number(e.target.value) as 1 | 2), 'Izin diperbarui.')}>
                      {([2, 1] as const).map((l) => (
                        <option key={l} value={l}>
                          {LEVEL_LABEL[l]}
                        </option>
                      ))}
                    </select>
                    <button type="button" disabled={busy} aria-label={`Hapus undangan ${m.email}`} onClick={() => void act(() => setOwnerMember(owner.key, m.email, null), 'Undangan dihapus.')} className="grid h-11 w-11 place-items-center rounded-control text-slate-500 hover:bg-red-50 hover:text-red-700">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      {!owner.staffOnly && access !== 'PUBLIC' && <p className="text-xs text-slate-500">Proyek buatan Staff RaB.Ku untuk pemilik ini tetap Public.</p>}
    </div>
  );
}
