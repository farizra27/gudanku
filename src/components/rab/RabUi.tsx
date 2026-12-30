'use client';

/**
 * RaB.Ku — komponen UI kecil yang dipakai bersama, mengikuti token Dsg.Sys-30.11.26
 * (rounded-control / rounded-card / rounded-sheet, primary gradasi, slate var, Mode Malam otomatis).
 */
import React from 'react';
import { CheckCircle2, CloudUpload, AlertCircle, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { NumberInput } from '@/components/ui/number-input';
import type { SaveState } from '@/context/RabDataContext';

export function rp(n: number): string {
  const v = Math.round(Number(n) || 0);
  const abs = new Intl.NumberFormat('id-ID').format(Math.abs(v));
  return v < 0 ? `-Rp. ${abs}` : `Rp. ${abs}`;
}

export function vol(n: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(n) || 0);
}

export function pct(n: number, digits = 1): string {
  const v = Number.isFinite(n) ? n : 0;
  return `${v.toLocaleString('id-ID', { maximumFractionDigits: digits })}%`;
}

/** Indikator auto-save "Tersimpan" (laptop-first: selalu terlihat di header lembar kerja). */
export function SaveIndicator({ state, at }: { state: SaveState; at: Date | null }) {
  if (state === 'saving')
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700" aria-live="polite">
        <CloudUpload className="h-3.5 w-3.5 animate-pulse" /> Menyimpan…
      </span>
    );
  if (state === 'error')
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700" aria-live="polite">
        <AlertCircle className="h-3.5 w-3.5" /> Gagal simpan
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700" aria-live="polite">
      <CheckCircle2 className="h-3.5 w-3.5" /> Tersimpan
      {at && <span className="font-medium text-emerald-700/80">{at.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>}
    </span>
  );
}

/** Sakelar ON/OFF. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50',
        checked ? 'border-transparent bg-primary' : 'border-slate-300 bg-slate-200'
      )}
    >
      <span
        className={cn(
          'absolute left-0.5 grid h-6 w-6 place-items-center rounded-full bg-white text-[0.5rem] font-bold shadow-sm transition-transform',
          checked ? 'translate-x-5 text-slate-900' : 'translate-x-0 text-slate-500'
        )}
      >
        {checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

/** Modal standar: overlay p-4 di keempat sisi (margin atas-bawah = kiri-kanan di HP), rounded-sheet. */
export function RabModal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const width = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' }[size];
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose} data-over-dwg="">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={cn('flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-sheet bg-white shadow-2xl', width)}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            {subtitle && <div className="mt-0.5 text-xs text-slate-500">{subtitle}</div>}
          </div>
          <button type="button" aria-label="Tutup" onClick={onClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-slate-200 px-4 py-3 sm:flex-row sm:justify-end sm:px-5">{footer}</div>}
      </div>
    </div>
  );
}

/** Input rupiah dengan awalan "Rp." + titik ribuan otomatis (NumberInput). */
export function MoneyInput({
  value,
  onCommit,
  className,
  disabled,
  ariaLabel,
  ...rest
}: {
  value: number;
  onCommit: (v: number) => void;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'min' | 'max' | 'step'>) {
  return (
    <div className={cn('flex h-11 min-h-[44px] items-center rounded-control border-[1.5px] border-slate-200 bg-white focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25', disabled && 'bg-slate-50', className)}>
      <span className="pl-2.5 pr-1 text-sm font-medium text-slate-500">Rp.</span>
      <DraftNumber value={value} onCommit={onCommit} disabled={disabled} aria-label={ariaLabel} className="h-full w-full min-w-0 bg-transparent pr-2.5 text-right outline-none" {...rest} />
    </div>
  );
}

/**
 * NumberInput yang menyimpan saat kolom ditinggalkan / Enter (bukan setiap ketukan),
 * agar auto-save ringan dan tidak melompat saat mengetik.
 */
export function DraftNumber({
  value,
  onCommit,
  decimals = 0,
  className,
  ...rest
}: {
  /** '' = kotak kosong (mis. nilainya berbeda-beda; pakai placeholder). */
  value: number | '';
  onCommit: (v: number) => void;
  decimals?: number;
  className?: string;
  /** Revisi 3D 17 Des: boleh minus. */
  allowNegative?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'min' | 'max' | 'step'>) {
  const [draft, setDraft] = React.useState<string>(String(value ?? 0));
  const committed = React.useRef(Number(value ?? 0));
  React.useEffect(() => {
    if (Number(value) !== committed.current) {
      committed.current = Number(value);
      setDraft(String(value ?? 0));
    }
  }, [value]);
  const commit = () => {
    const n = Number(draft || 0);
    if (!Number.isFinite(n) || n === committed.current) return;
    committed.current = n;
    onCommit(n);
  };
  const { onBlur, onKeyDown, ...inputRest } = rest;
  return (
    <NumberInput
      value={draft}
      decimals={decimals}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => {
        commit();
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        onKeyDown?.(e);
      }}
      className={className}
      {...inputRest}
    />
  );
}

/** Input teks yang menyimpan saat blur / Enter. */
export function DraftText({
  value,
  onCommit,
  className,
  ...rest
}: { value: string; onCommit: (v: string) => void; className?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = React.useState(value);
  const committed = React.useRef(value);
  React.useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setDraft(value);
    }
  }, [value]);
  const commit = () => {
    if (draft === committed.current) return;
    committed.current = draft;
    onCommit(draft);
  };
  const { onBlur, onKeyDown, ...inputRest } = rest;
  return (
    <input
      type="text"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => {
        commit();
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        onKeyDown?.(e);
      }}
      className={className}
      {...inputRest}
    />
  );
}

export function StatTile({ label, value, hint, tone = 'neutral' }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'neutral' | 'rab' | 'rap' | 'ok' | 'bad' }) {
  const toneCls = {
    neutral: 'border-slate-200 bg-white',
    rab: 'border-sky-200 bg-sky-50',
    rap: 'border-violet-200 bg-violet-50',
    ok: 'border-emerald-200 bg-emerald-50',
    bad: 'border-red-200 bg-red-50',
  }[tone];
  return (
    <div className={cn('min-w-0 rounded-card border p-3 shadow-sm', toneCls)}>
      <div className="text-xs font-semibold text-slate-600">{label}</div>
      <div className="mt-1 truncate text-lg font-bold text-slate-900">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export const inputCls =
  'h-11 min-h-[44px] w-full rounded-control border-[1.5px] border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
export const selectCls =
  'h-11 min-h-[44px] w-full rounded-control border-[1.5px] border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60';
export const btnPrimary =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg shadow-sm hover:bg-primary-hover disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4';
export const btnSecondary =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-control border-[1.5px] border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4';
export const btnBrand =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-control bg-brand px-4 text-sm font-semibold text-brand-fg hover:bg-brand/90 disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4';
export const btnDanger =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-control bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4';
export const btnGhostSm =
  'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-control px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5';

/** Kotak bagian di Edit Ruangan: judul kecil + isi. */
export function FormBox({ title, action, testId, children }: { title: string; action?: React.ReactNode; testId?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid={testId}>
      <div className="flex min-h-[1.25rem] items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Satuan di dalam kotak isian (kanan). */
export function WithUnit({ unit, children }: { unit: string; children: React.ReactNode }) {
  return (
    <span className="relative block">
      {children}
      <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs font-normal text-slate-500">{unit}</span>
    </span>
  );
}
