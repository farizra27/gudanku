'use client';

import * as React from 'react';

/**
 * Notulen 8: input angka dengan titik pemisah ribuan otomatis.
 * User mengetik "1500000" → tampil "1.500.000"; desimal memakai koma ("120,5").
 * onChange tetap menerima `e.target.value` berupa angka murni ("1500000" / "120.5"),
 * sehingga handler lama `Number(e.target.value)` tidak perlu diubah.
 */
export interface NumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max' | 'step'> {
  value: number | string | null | undefined;
  onChange?: (e: { target: { value: string } }) => void;
  /** Jumlah digit desimal yang boleh diketik (0 = bilangan bulat). */
  decimals?: number;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  /** Revisi 3D 17 Des: boleh angka minus (ketik "-" di depan), mis. elevasi jalan. */
  allowNegative?: boolean;
}

function groupThousands(intDigits: string): string {
  const clean = intDigits.replace(/^0+(?=\d)/, '');
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Angka murni ("1500000.5") → tampilan ("1.500.000,5"). */
export function formatNumberDisplay(raw: string | number | null | undefined, decimals = 0): string {
  if (raw === null || raw === undefined || raw === '') return '';
  const str = typeof raw === 'number' ? (Number.isFinite(raw) ? String(raw) : '') : String(raw);
  if (!str) return '';
  const neg = str.startsWith('-');
  const [intPart, decPart] = str.replace('-', '').split('.');
  let out = groupThousands(intPart || '0');
  if (decimals > 0 && decPart !== undefined) out += `,${decPart.slice(0, decimals)}`;
  return neg ? `-${out}` : out;
}

/** Tampilan yang diketik user ("1.500.000,5") → angka murni ("1500000.5"). */
export function parseNumberDisplay(display: string, decimals = 0): string {
  const cleaned = display.replace(/[^\d,]/g, '');
  if (decimals <= 0) return cleaned.replace(/,/g, '').replace(/^0+(?=\d)/, '');
  const [intPart, ...rest] = cleaned.split(',');
  const intClean = intPart.replace(/^0+(?=\d)/, '');
  if (rest.length === 0) return intClean;
  return `${intClean || '0'}.${rest.join('').slice(0, decimals)}`;
}

export const NumberInput = React.forwardRef<HTMLInputElement, NumberInputProps>(
  ({ value, onChange, decimals = 0, min, max, step: _step, onBlur, allowNegative, ...props }, ref) => {
    const external = value === null || value === undefined ? '' : String(value);
    const [display, setDisplay] = React.useState(() => formatNumberDisplay(external, decimals));
    const lastRaw = React.useRef(external);

    // Nilai diubah dari luar (reset form, isi otomatis): sinkronkan tampilan
    React.useEffect(() => {
      const current = lastRaw.current === '' ? '' : String(Number(lastRaw.current));
      const incoming = external === '' ? '' : String(Number(external));
      if (current !== incoming) {
        lastRaw.current = external;
        setDisplay(formatNumberDisplay(external, decimals));
      }
    }, [external, decimals]);

    return (
      <input
        ref={ref}
        type="text"
        inputMode={decimals > 0 ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={display}
        onChange={(e) => {
          const abs = parseNumberDisplay(e.target.value, decimals);
          const neg = !!allowNegative && /^\s*-/.test(e.target.value);
          const raw = neg ? `-${abs}` : abs;
          const endsWithComma = decimals > 0 && /,$/.test(e.target.value.replace(/[^\d,]/g, ''));
          lastRaw.current = raw;
          setDisplay((neg && !abs ? '-' : formatNumberDisplay(raw, decimals)) + (endsWithComma && !raw.includes('.') ? ',' : ''));
          onChange?.({ target: { value: raw } });
        }}
        onBlur={(e) => {
          // Batas min/max diterapkan saat kolom ditinggalkan
          const n = Number(lastRaw.current || 0);
          let clamped = n;
          if (min !== undefined && min !== '' && n < Number(min)) clamped = Number(min);
          if (max !== undefined && max !== '' && n > Number(max)) clamped = Number(max);
          if (clamped !== n && lastRaw.current !== '') {
            lastRaw.current = String(clamped);
            setDisplay(formatNumberDisplay(clamped, decimals));
            onChange?.({ target: { value: String(clamped) } });
          }
          onBlur?.(e);
        }}
        {...props}
      />
    );
  },
);
NumberInput.displayName = 'NumberInput';
