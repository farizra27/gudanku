'use client';

import { isOwnerLike } from '@/lib/roles';
import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { SecurityQuestionFields, type SecurityQuestionValue } from '@/components/SecurityQuestionFields';
import {
  changeOwnPassword,
  isSecurityQuestionsEnabled,
  saveSecurityQuestions,
  setSecurityQuestionsEnabled,
  verifySecurityAnswer,
} from '@/lib/inventoryEngine';

/**
 * Notulen 5 — Pengaturan Akun: password tersamar (ikon mata), lihat/ubah password
 * wajib menjawab salah satu Security Question, toggle global Security Question (OWNER).
 * Mode online: mengubah password / pertanyaan juga meminta password lama; semuanya diperiksa server.
 */
export function AccountSecurityPanel() {
  const { snapshot, activeUser, reload, notify, onlineMode } = useAppData();
  const [revealed, setRevealed] = useState(false);
  const [verifyFor, setVerifyFor] = useState<null | 'reveal' | 'change'>(null);
  const [answer, setAnswer] = useState('');
  const [verifiedQuestion, setVerifiedQuestion] = useState<1 | 2 | null>(null);
  const [verifiedAnswer, setVerifiedAnswer] = useState('');
  const [changing, setChanging] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [editQuestions, setEditQuestions] = useState(false);
  const [sq, setSq] = useState<SecurityQuestionValue>({ q1: '', a1: '', q2: '', a2: '' });
  // Pertanyaan yang diajukan dipilih acak (1 atau 2) setiap kali dialog verifikasi dibuka.
  const [askNo, setAskNo] = useState<1 | 2>(1);

  const enabled = snapshot ? isSecurityQuestionsEnabled(snapshot) : true;
  const needsVerification = Boolean(enabled && activeUser?.has_set_security_questions);
  // Mode online: password hanya ada di Supabase Auth (terenkripsi) dan tidak bisa ditampilkan.
  const password = onlineMode ? '' : activeUser?.password_display || activeUser?.password || '';

  const askedQuestion = useMemo(() => {
    if (!activeUser) return '';
    return (askNo === 1 ? activeUser.security_question_1 : activeUser.security_question_2) || '';
  }, [activeUser, askNo]);

  if (!snapshot || !activeUser) return null;
  const isOwner = isOwnerLike(activeUser.role);

  /** Mode online: siapkan isian kata sandi lama + satu pertanyaan acak. */
  const startProof = () => {
    setAskNo(Math.random() < 0.5 ? 1 : 2);
    setAnswer('');
    setOldPassword('');
  };
  const proof = { old_password: oldPassword, ...(needsVerification ? { question_no: askNo, answer } : {}) };
  const proofFields = (
    <>
      <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
        Kata Sandi Lama *
        <input
          type="password"
          autoComplete="current-password"
          required
          value={oldPassword}
          onChange={(e) => setOldPassword(e.target.value)}
          className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm font-medium"
        />
      </label>
      {needsVerification && (
        <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
          {askedQuestion} *
          <input
            type="text"
            autoComplete="off"
            required
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm font-medium"
          />
        </label>
      )}
      <p className="text-[0.6875rem] text-slate-500">
        Maksimal 5 percobaan per 15 menit. Lupa? Minta Admin mengatur ulang di Settings › Daftar Pengguna.
      </p>
    </>
  );

  const startVerify = (purpose: 'reveal' | 'change') => {
    if (onlineMode) {
      startProof();
      setNewPassword('');
      setEditQuestions(false);
      setChanging(true);
      return;
    }
    if (!needsVerification) {
      if (purpose === 'reveal') setRevealed(true);
      else setChanging(true);
      return;
    }
    if (verifiedQuestion) {
      if (purpose === 'reveal') setRevealed(true);
      else setChanging(true);
      return;
    }
    setAskNo(Math.random() < 0.5 ? 1 : 2);
    setAnswer('');
    setVerifyFor(purpose);
  };

  const submitVerify = () => {
    if (!verifySecurityAnswer(activeUser, askNo, answer)) {
      notify('Jawaban pertanyaan keamanan salah.', 'error');
      return;
    }
    setVerifiedQuestion(askNo);
    setVerifiedAnswer(answer);
    if (verifyFor === 'reveal') setRevealed(true);
    if (verifyFor === 'change') setChanging(true);
    setVerifyFor(null);
  };

  return (
    <div className="flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
        <KeyRound className="h-4 w-4 text-primary-ink" /> Kata Sandi & Keamanan
      </h2>

      {onlineMode && (
        <p className="text-xs text-slate-500">
          Kata sandi disimpan terenkripsi oleh server login dan tidak bisa ditampilkan. Anda bisa menggantinya kapan saja.
        </p>
      )}

      {/* Password tersamar (mode lokal) */}
      {!onlineMode && (
      <div className="flex flex-col gap-1 text-xs font-bold text-slate-700">
        Kata Sandi
        <div className="flex items-center gap-2">
          <div className="flex min-h-[42px] flex-1 items-center rounded-control border border-slate-300 bg-slate-50 px-3 font-mono text-sm font-medium text-slate-900">
            {password ? (revealed ? password : '•'.repeat(Math.max(6, password.length))) : (
              <span className="font-sans text-slate-400">Belum diatur</span>
            )}
          </div>
          {password && (
            <button
              type="button"
              aria-label={revealed ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              onClick={() => (revealed ? setRevealed(false) : startVerify('reveal'))}
              className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-control border border-slate-300 bg-white text-slate-700"
            >
              {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
      )}

      {!changing ? (
        <button
          type="button"
          onClick={() => startVerify('change')}
          className="min-h-[42px] rounded-control border border-slate-300 bg-white text-xs font-bold text-slate-800"
        >
          {password || onlineMode ? 'Ubah Kata Sandi' : 'Buat Kata Sandi'}
        </button>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await changeOwnPassword(snapshot, {
                new_password: newPassword,
                ...(onlineMode ? proof : { question_no: verifiedQuestion || undefined, answer: verifiedAnswer }),
              });
              setNewPassword('');
              setOldPassword('');
              setAnswer('');
              setChanging(false);
              notify('Kata sandi berhasil diperbarui.', 'success');
              await reload();
            } catch (err) {
              notify((err as Error).message, 'error');
            } finally {
              setBusy(false);
            }
          }}
          className="flex flex-col gap-2 rounded-control border border-amber-200 bg-amber-50 p-3"
        >
          {onlineMode && proofFields}
          <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
            Kata Sandi Baru *
            <input
              type={onlineMode ? 'password' : 'text'}
              autoComplete="new-password"
              required
              minLength={onlineMode ? 6 : 4}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm font-medium"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] flex-1 rounded-control bg-primary text-sm font-semibold text-primary-fg disabled:opacity-60"
            >
              Simpan Kata Sandi
            </button>
            <button
              type="button"
              onClick={() => setChanging(false)}
              className="min-h-[40px] rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Security Questions */}
      <div className="flex flex-col gap-2 border-t border-slate-200 pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <ShieldQuestion className="h-4 w-4 text-primary-ink" /> Pertanyaan Keamanan
          </div>
          {activeUser.has_set_security_questions ? (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Sudah diatur</span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">Belum diatur</span>
          )}
        </div>
        {activeUser.has_set_security_questions && !editQuestions && (
          <ul className="list-disc pl-5 text-xs text-slate-600">
            <li>{activeUser.security_question_1}</li>
            <li>{activeUser.security_question_2}</li>
          </ul>
        )}
        {!editQuestions ? (
          <button
            type="button"
            onClick={() => {
              setSq({
                q1: activeUser.security_question_1 || '',
                a1: '',
                q2: activeUser.security_question_2 || '',
                a2: '',
              });
              if (onlineMode) {
                startProof();
                setChanging(false);
              }
              setEditQuestions(true);
            }}
            className="min-h-[40px] rounded-control border border-slate-300 bg-white text-xs font-bold text-slate-800"
          >
            {activeUser.has_set_security_questions ? 'Ubah Pertanyaan Keamanan' : 'Atur Pertanyaan Keamanan'}
          </button>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await saveSecurityQuestions(snapshot, onlineMode && activeUser.has_set_security_questions ? { ...sq, ...proof } : sq);
                setEditQuestions(false);
                setOldPassword('');
                setAnswer('');
                setVerifiedQuestion(null);
                notify('Pertanyaan keamanan disimpan.', 'success');
                await reload();
              } catch (err) {
                notify((err as Error).message, 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-col gap-2"
          >
            {onlineMode && activeUser.has_set_security_questions && proofFields}
            <SecurityQuestionFields value={sq} onChange={setSq} />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] flex-1 rounded-control bg-primary text-sm font-semibold text-primary-fg disabled:opacity-60"
              >
                Simpan Pertanyaan
              </button>
              <button
                type="button"
                onClick={() => setEditQuestions(false)}
                className="min-h-[40px] rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
              >
                Batal
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Toggle global (OWNER) */}
      {isOwner && (
        <div className="flex items-center justify-between gap-3 rounded-control border border-slate-200 bg-slate-50 p-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-primary-ink" /> Security Question (semua pengguna)
            </div>
            <p className="text-[0.6875rem] text-slate-500">
              Bila ON, setiap pengguna wajib mengisi 2 pertanyaan keamanan saat login pertama, dan {onlineMode ? 'mengubah' : 'melihat/mengubah'} kata sandi
              butuh {onlineMode ? 'kata sandi lama dan ' : ''}jawaban yang benar.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Toggle Security Question"
            onClick={async () => {
              try {
                await setSecurityQuestionsEnabled(snapshot, !enabled);
                notify(`Security Question ${!enabled ? 'diaktifkan' : 'dinonaktifkan'}.`, 'success');
                await reload();
              } catch (err) {
                notify((err as Error).message, 'error');
              }
            }}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${enabled ? 'bg-emerald-500' : 'bg-slate-300'}`}
          >
            <span
              className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${enabled ? 'left-[22px]' : 'left-0.5'}`}
            />
          </button>
        </div>
      )}

      {/* Dialog verifikasi */}
      {verifyFor && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitVerify();
            }}
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto flex w-full max-w-sm flex-col gap-3 rounded-card bg-white p-5 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">Verifikasi Keamanan</h3>
            <p className="text-xs text-slate-500">
              Jawab pertanyaan berikut untuk {verifyFor === 'reveal' ? 'melihat' : 'mengubah'} kata sandi.
            </p>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              {askedQuestion}
              <input
                type="text"
                autoFocus
                required
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
              />
            </label>
            <div className="flex gap-2">
              <button type="submit" className="min-h-[42px] flex-1 rounded-control bg-primary text-sm font-bold text-primary-fg">
                Verifikasi
              </button>
              <button
                type="button"
                onClick={() => setVerifyFor(null)}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-bold text-slate-700"
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
