'use client';

/** Bagikan (ala Figma): Pemilik / Bisa edit / Hanya lihat per proyek, undang lewat email. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Copy, Mail, MessageCircle, Trash2, Users } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { isOwnerLike } from '@/lib/roles';
import { ACCESS_LABEL, LEVEL_LABEL, accessOf, loadShare, refreshAccess, refreshAccessMap, saveAccess, saveShare, setMember, type Level, type ShareMember, type ShareSettings } from '@/lib/live/access';
import { announceShare } from '@/lib/live/session';
import { useAccessMap, useProjectLevel } from '@/lib/live/hooks';
import { ownerKey } from '@/lib/projectFacets';
import { RabModal, btnPrimary, btnSecondary, inputCls } from '@/components/rab/RabUi';
import { ClientLinkPanel } from '@/components/rab/ClientLinkPanel';
import { db } from '@/lib/dexieDb';
import type { RabSiteModel } from '@/types/rab';
import { AccessPicker } from './AccessPicker';
import { initials } from './LiveBar';

const sel = 'h-10 shrink-0 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Person({ name, me, sub, children }: { name: string; me?: boolean; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-200 text-xs font-bold text-slate-700">{initials(name)}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-slate-900">
          {name}
          {me && ' (Anda)'}
        </div>
        {sub && <div className="text-xs text-slate-500">{sub}</div>}
      </div>
      {children}
    </li>
  );
}

export function ShareModal({ projectId, projectName, rabId, onClose }: { projectId: string; projectName: string; /** Kosong = proyek belum punya RAB. */ rabId?: string; onClose: () => void }) {
  const { snapshot, activeUser, notify } = useAppData();
  const level = useProjectLevel(projectId);
  const manage = level === 3;
  const map = useAccessMap();
  const [accessOn, setAccessOn] = useState(true);
  const [settings, setSettings] = useState<ShareSettings | null>(null);
  const [members, setMembers] = useState<ShareMember[]>([]);
  const [state, setState] = useState<'load' | 'ok' | 'error'>('load');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Level>(2);
  const [clientSite, setClientSite] = useState<RabSiteModel | null>(null);
  const [invited, setInvited] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await loadShare(projectId);
      setSettings(r.settings);
      setMembers(r.members);
      setAccessOn(r.accessOn);
      setState('ok');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState('error');
    }
  }, [projectId]);
  useEffect(() => void load(), [load]);

  const act = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      await load();
      await Promise.all([refreshAccess(), manage && refreshAccessMap()]);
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
  const byMail = useMemo(() => new Map(users.map((u) => [u.email.trim().toLowerCase(), u])), [users]);
  const owners = users.filter((u) => isOwnerLike(u.role));
  const project = snapshot?.projects.find((p) => p.project_id === projectId);
  const byStaff = project?.created_role === 'STAFF_RAB';
  const access = byStaff ? 'PUBLIC' : accessOf(settings);
  const group = byStaff ? 'PUBLIC' : map?.owners[ownerKey(project?.owner_name)] ?? 'PUBLIC';
  const url = `${typeof window === 'undefined' ? '' : window.location.origin}/rab${rabId ? `/${rabId}` : ''}`;
  const text = `Saya membagikan RAB "${projectName}" di RaB.Ku: ${url}`;
  const mail = email.trim().toLowerCase();
  const target = byMail.get(mail);
  const mailError = !mail || !EMAIL.test(mail) ? '' : target && isOwnerLike(target.role) ? 'Owner dan Admin sudah menjadi Pemilik semua proyek.' : target && target.role !== 'STAFF_RAB' ? 'Akun ini bukan Staff RaB.Ku, jadi tidak bisa membuka RaB.Ku.' : '';

  const copy = async (v: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(v);
      notify(ok, 'info');
    } catch {
      window.prompt('Salin tautan ini:', v);
    }
  };
  const invite = async () => {
    if (!EMAIL.test(mail) || mailError) return;
    if (await act(() => setMember(projectId, mail, role), `${mail} sekarang ${LEVEL_LABEL[role].toLowerCase()}.`)) {
      setInvited(mail);
      setEmail('');
    }
  };

  // Tautan klien (tanpa login) memakai salinan denah terakhir di perangkat ini.
  const openClient = async () => {
    if (!rabId) return;
    const site = (await db.rab_headers.get(rabId))?.site;
    if (site?.rooms?.length) setClientSite(site);
    else notify('Denah masih kosong. Isi ruangan dulu di Ruangan dan Ukuran.', 'info');
  };
  if (clientSite && rabId) return <ClientLinkPanel rabId={rabId} site={clientSite} title={projectName} onClose={() => setClientSite(null)} />;

  return (
    <RabModal
      size="md"
      title={`Bagikan "${projectName}"`}
      subtitle="Izin berlaku untuk semua versi RAB dan Editor DWG proyek ini."
      onClose={onClose}
      footer={
        <button type="button" className={btnSecondary} onClick={() => void copy(url, 'Tautan disalin.')} data-testid="share-copy">
          <Copy /> Salin tautan
        </button>
      }
    >
      {state === 'load' && <p className="py-6 text-center text-sm text-slate-500">Memuat izin…</p>}
      {state === 'error' && <p className="rounded-control border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">{error}</p>}
      {state === 'ok' && (
        <div className="flex flex-col gap-4">
          {manage && (
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-slate-600">Access Permission</h3>
              {accessOn ? (
                <AccessPicker
                  value={access}
                  disabled={busy}
                  locked={byStaff ? 'Proyek ini dibuat Staff RaB.Ku, jadi aksesnya selalu Public.' : undefined}
                  onChange={(a) => void act(() => saveAccess(projectId, a), `Akses proyek: ${ACCESS_LABEL[a]}.`)}
                />
              ) : (
                <p className="rounded-control border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Public, Limited, dan Restricted belum diaktifkan di database.</p>
              )}
              {group !== 'PUBLIC' && group !== access && access !== 'RESTRICTED' && (
                <p className="rounded-control border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900" data-testid="share-owner-note">
                  Pemilik Rumah {project?.owner_name} sedang {ACCESS_LABEL[group]}, jadi proyek ini ikut {ACCESS_LABEL[group]}.
                </p>
              )}
            </section>
          )}
          {manage && access !== 'RESTRICTED' && (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void invite();
              }}
            >
              <div className="flex flex-wrap gap-2">
                <input type="email" list="share-emails" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Undang lewat email" aria-label="Email yang diundang" className={`${inputCls} min-w-[12rem] flex-1`} data-testid="share-email" />
                <datalist id="share-emails">
                  {users.filter((u) => u.role === 'STAFF_RAB').map((u) => (
                    <option key={u.user_id} value={u.email}>
                      {u.full_name}
                    </option>
                  ))}
                </datalist>
                <select value={role} onChange={(e) => setRole(Number(e.target.value) as Level)} aria-label="Izin untuk undangan" className={sel} data-testid="share-role">
                  {([2, 1, 3] as Level[]).map((l) => (
                    <option key={l} value={l}>
                      {LEVEL_LABEL[l]}
                    </option>
                  ))}
                </select>
                <button type="submit" className={btnPrimary} disabled={busy || !EMAIL.test(mail) || !!mailError} data-testid="share-invite">
                  Undang
                </button>
              </div>
              {mailError && <p className="text-xs text-red-700">{mailError}</p>}
              {invited && (
                <div className="flex flex-wrap items-center gap-2 rounded-control bg-slate-50 p-2 text-xs text-slate-700">
                  <span className="min-w-0 flex-1">
                    Izin untuk <b>{invited}</b> tersimpan. Kabari orangnya:
                  </span>
                  <a className="inline-flex items-center gap-1 font-semibold underline" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
                    <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                  </a>
                  <a className="inline-flex items-center gap-1 font-semibold underline" href={`mailto:${invited}?subject=${encodeURIComponent(`RAB ${projectName}`)}&body=${encodeURIComponent(text)}`}>
                    <Mail className="h-3.5 w-3.5" /> Email
                  </a>
                </div>
              )}
            </form>
          )}
          <section>
            <h3 className="text-xs font-semibold text-slate-500">Siapa yang punya akses</h3>
            <ul className="divide-y divide-slate-100">
              {access === 'PUBLIC' && <li className="flex flex-wrap items-center gap-3 py-2">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-white">
                  <Users className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900">Semua Staff RaB.Ku</div>
                  <div className="text-xs text-slate-500">Yang tidak disebut satu per satu di bawah</div>
                </div>
                <select
                  className={sel}
                  aria-label="Izin semua Staff RaB.Ku"
                  disabled={!manage || busy}
                  value={settings?.team_access || (accessOn ? 2 : settings?.team_access ?? 2)}
                  onChange={(e) => {
                    const v = Number(e.target.value) as 0 | 1 | 2;
                    void act(() => saveShare(projectId, { team_access: v }), `Staff RaB.Ku: ${LEVEL_LABEL[v].toLowerCase()}.`);
                  }}
                  data-testid="share-team"
                >
                  {((accessOn ? [2, 1] : [2, 1, 0]) as Level[]).map((l) => (
                    <option key={l} value={l}>
                      {LEVEL_LABEL[l]}
                    </option>
                  ))}
                </select>
              </li>}
              {owners.map((u) => (
                <Person key={u.user_id} name={u.full_name} me={u.user_id === activeUser?.user_id} sub={u.email}>
                  <span className="px-2 text-sm text-slate-600">Pemilik</span>
                </Person>
              ))}
              {access !== 'RESTRICTED' && members.map((m) => {
                const u = byMail.get(m.email);
                const mine = u?.user_id === activeUser?.user_id;
                return (
                  <Person key={m.email} name={u?.full_name || m.email} me={mine} sub={u ? m.email : 'Belum punya akun. Minta Admin membuat akun Staff RaB.Ku dengan email ini.'}>
                    <select
                      className={sel}
                      aria-label={`Izin ${u?.full_name || m.email}`}
                      disabled={!manage || busy || mine}
                      value={m.level}
                      onChange={(e) => {
                        const v = Number(e.target.value) as Level;
                        void act(() => setMember(projectId, m.email, v), `${u?.full_name || m.email}: ${LEVEL_LABEL[v].toLowerCase()}.`);
                      }}
                      data-testid="share-member"
                    >
                      {([3, 2, 1, 0] as Level[]).map((l) => (
                        <option key={l} value={l}>
                          {LEVEL_LABEL[l]}
                        </option>
                      ))}
                    </select>
                    {manage && !mine && (
                      <button type="button" disabled={busy} onClick={() => void act(() => setMember(projectId, m.email, null), `${u?.full_name || m.email} kembali mengikuti izin Semua Staff.`)} aria-label={`Hapus izin khusus ${u?.full_name || m.email}`} title="Hapus izin khusus (kembali ke izin Semua Staff)" className="grid h-10 w-10 place-items-center rounded-control text-slate-500 hover:bg-red-50 hover:text-red-700">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </Person>
                );
              })}
            </ul>
          </section>
          {access === 'RESTRICTED' && members.length > 0 && <p className="text-xs text-slate-500">{members.length} undangan tersimpan dan berlaku lagi saat akses diubah ke Limited atau Public.</p>}
          {level >= 2 && rabId && (
            <section className="flex flex-wrap items-center gap-3 rounded-card border border-slate-200 bg-slate-50 p-3">
              <div className="min-w-0 flex-1 basis-48">
                <div className="text-sm font-semibold text-slate-900">Klien tanpa akun</div>
                <div className="text-xs text-slate-500">Lihat rumah 3D saja, tanpa login dan tanpa harga.</div>
              </div>
              <button type="button" className={btnSecondary} onClick={() => void openClient()} data-testid="share-client">
                <Box /> Tautan 3D klien
              </button>
            </section>
          )}
          {!manage && <p className="text-xs text-slate-500">Akses Anda: {LEVEL_LABEL[level]}. Hanya Pemilik yang bisa mengubah izin.</p>}
        </div>
      )}
    </RabModal>
  );
}
