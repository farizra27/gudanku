'use client';

import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Notulen 11: Search Bar standar dengan tombol silang (X) di sisi kanan dalam.
 * Tombol X muncul otomatis saat input berisi teks; klik → isi dikosongkan & fokus kembali ke input.
 * Tombol bawaan browser (iOS Safari / Chrome) disembunyikan lewat CSS `.gk-search` agar tidak dobel.
 */
export interface SearchInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string;
  onValueChange: (value: string) => void;
  /** Dipanggil setelah isi dikosongkan lewat tombol X. */
  onClear?: () => void;
  /** className pembungkus (misal flex-1 di baris flex). */
  wrapperClassName?: string;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { value, onValueChange, onClear, wrapperClassName, className, type = 'search', disabled, ...rest },
  ref
) {
  const inner = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inner.current as HTMLInputElement);
  const hasText = String(value ?? '').length > 0;
  return (
    <div className={cn('relative w-full min-w-0', wrapperClassName)}>
      <input
        {...rest}
        ref={inner}
        type={type}
        disabled={disabled}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        className={cn(className, 'gk-search', hasText && !disabled ? 'pr-11' : '')}
      />
      {hasText && !disabled && (
        <button
          type="button"
          aria-label="Hapus pencarian"
          title="Hapus pencarian"
          // cegah input kehilangan fokus (dropdown hasil cari tidak tertutup sebelum klik terproses)
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onValueChange('');
            onClear?.();
            inner.current?.focus();
          }}
          className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border-0 bg-transparent text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
});
