import type { Config } from 'tailwindcss';
import defaultTheme from 'tailwindcss/defaultTheme';

// Design system GudanKu (lihat SPEC.md bagian 6). Warna brand & aksi dibaca dari
// CSS variable di globals.css, jadi ganti palet cukup di satu tempat.
const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', ...defaultTheme.fontFamily.sans],
      },
      // Hanya 3 ketebalan: 500 / 600 / 700. extrabold & black lama dipetakan ke 700.
      // Notulen 8: dasar html Normal = 16px, teks isi (text-xs) tetap 11px sesuai keputusan user
      fontSize: {
        xs: ['0.6875rem', { lineHeight: '1rem' }],
      },
      fontWeight: {
        extrabold: '700',
        black: '700',
      },
      colors: {
        brand: {
          DEFAULT: 'rgb(var(--gk-brand) / <alpha-value>)',
          fg: 'rgb(var(--gk-brand-fg) / <alpha-value>)',
          navy: 'rgb(var(--gk-brand) / <alpha-value>)',
          amber: 'rgb(var(--gk-primary) / <alpha-value>)',
          amberBright: '#f59e0b',
        },
        app: 'rgb(var(--gk-bg) / <alpha-value>)',
        primary: {
          DEFAULT: 'rgb(var(--gk-primary) / <alpha-value>)',
          hover: 'rgb(var(--gk-primary-hover) / <alpha-value>)',
          fg: 'rgb(var(--gk-primary-fg) / <alpha-value>)',
          soft: 'rgb(var(--gk-primary-soft) / <alpha-value>)',
          ink: 'rgb(var(--gk-primary-ink) / <alpha-value>)',
        },
      },
      borderRadius: {
        control: '6px',
        card: '9px',
        sheet: '16px',
      },
      minHeight: {
        touch: '44px',
        'touch-lg': '52px',
      },
    },
  },
  plugins: [],
};

export default config;
