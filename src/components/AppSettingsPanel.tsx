'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Type } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useFontScale } from '@/context/FontScaleContext';
import { FONT_SCALE_OPTIONS, type FontScale } from '@/lib/fontScale';

/** Notulen 7: Tab Pengaturan Aplikasi — Ukuran Font Aplikasi per user + Pratinjau Teks langsung. */
export function AppSettingsPanel() {
  const { activeUser, notify } = useAppData();
  const { fontScale, saveFontScale } = useFontScale();
  const [choice, setChoice] = useState<FontScale>(fontScale);
  const [busy, setBusy] = useState(false);

  useEffect(() => setChoice(fontScale), [fontScale]);

  const chosen = FONT_SCALE_OPTIONS.find((o) => o.value === choice) || FONT_SCALE_OPTIONS[0];
  const base = chosen.px; // ukuran dasar pratinjau (px), tidak bergantung ukuran yang sedang aktif
  const dirty = choice !== fontScale;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
            <Type className="h-4 w-4 text-amber-600" /> Ukuran Font Aplikasi
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Berlaku untuk seluruh halaman dan hanya untuk akun <strong>{activeUser?.full_name || '-'}</strong>. Akun lain tetap
            memakai pilihannya sendiri. Tersimpan di profil Anda sehingga ikut terbawa ke HP lain.
          </p>
        </div>

        <div role="radiogroup" aria-label="Pilih ukuran font" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {FONT_SCALE_OPTIONS.map((o) => {
            const active = choice === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setChoice(o.value)}
                className={`flex min-h-[44px] flex-col items-start gap-1 rounded-xl border-2 p-3 text-left transition ${
                  active ? 'border-amber-500 bg-amber-50' : 'border-slate-200 bg-white hover:border-amber-300'
                }`}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="font-extrabold text-slate-900" style={{ fontSize: `${(o.px * 0.875).toFixed(1)}px` }}>
                    {o.label}{o.value === 'NORMAL' ? ' (bawaan)' : ''}
                  </span>
                  {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-600" />}
                </span>
                <span className="text-xs text-slate-500">{o.hint}</span>
                <span className="text-[0.6875rem] font-semibold text-slate-400">Teks isi ±{o.bodyPx}px · judul ±{(o.px * 1.25).toFixed(0)}px</span>
                {fontScale === o.value && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[0.6875rem] font-bold text-slate-600">Sedang dipakai</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2 md:flex md:justify-end">
          <button
            type="button"
            disabled={!dirty || busy}
            onClick={() => setChoice(fontScale)}
            className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-xs font-bold text-slate-700 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!dirty || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await saveFontScale(choice);
                notify(`Ukuran font diubah ke ${chosen.label} (teks isi ±${chosen.bodyPx}px).`, 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal menyimpan ukuran font', 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="min-h-[44px] rounded-xl bg-amber-600 px-4 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {busy ? 'Menyimpan...' : 'Simpan Ukuran Font'}
          </button>
        </div>
      </section>

      <section aria-label="Pratinjau teks" className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-slate-900">Pratinjau Teks</h2>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
            {chosen.label} · teks isi {chosen.bodyPx}px
          </span>
        </div>
        {/* Ukuran px eksplisit agar pratinjau menunjukkan hasil pilihan, bukan ukuran yang aktif sekarang */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="font-bold uppercase tracking-wide text-slate-400" style={{ fontSize: `${base * 0.6875}px` }}>
            Fase 2: Struktur Bawah
          </div>
          <div className="font-extrabold text-slate-900" style={{ fontSize: `${base * 1.25}px`, lineHeight: 1.3 }}>
            Barang yang dibutuhkan
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-bold text-slate-700" style={{ fontSize: `${base * 0.75}px` }}>
              Total dibutuhkan
            </span>
            <span className="font-black text-slate-900" style={{ fontSize: `${base * 1.5}px` }}>
              128 item
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200 pt-2">
            <span className="text-slate-600" style={{ fontSize: `${base * 0.875}px` }}>
              Scaffolding Frame 1,7 m
            </span>
            <span className="font-extrabold text-emerald-700" style={{ fontSize: `${base}px` }}>
              Rp 1.250.000
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
