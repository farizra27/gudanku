import type { Config } from 'tailwindcss';
import defaultTheme from 'tailwindcss/defaultTheme';

// Design system GudanKu (lihat SPEC.md bagian 6). Warna brand & aksi dibaca dari
// CSS variable di globals.css, jadi ganti palet cukup di satu tempat.
// Notulen 8.1: Mode Malam memakai class `dark` di <html>. Skala slate dibaca dari CSS variable
// sehingga semua teks/latar/garis abu-abu otomatis berbalik di Mode Malam (lihat globals.css).
const slateVar = (step: number) => `rgb(var(--gk-slate-${step}) / <alpha-value>)`;

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    // Pop-up feedback CRUD & tema ada di src/context — tanpa ini class-nya (max-w, z, overlay) tidak ter-generate
    './src/context/**/*.{js,ts,jsx,tsx,mdx}',
    './src/hooks/**/*.{js,ts,jsx,tsx,mdx}',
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
        slate: {
          50: slateVar(50),
          100: slateVar(100),
          200: slateVar(200),
          300: slateVar(300),
          400: slateVar(400),
          500: slateVar(500),
          600: slateVar(600),
          700: slateVar(700),
          800: slateVar(800),
          900: slateVar(900),
          950: '#020617',
        },
        surface: {
          DEFAULT: 'rgb(var(--gk-surface) / <alpha-value>)',
          2: 'rgb(var(--gk-surface-2) / <alpha-value>)',
        },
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
      backgroundImage: {
        // Notulen 8.1 (Dsg.Sys-30.11.26): semantic "action" = Ambient "Gradasi 2"
        action: 'var(--gk-action-gradient)',
        'amb-senja': 'var(--gk-amb-senja)',
      },
      boxShadow: {
        sm: 'var(--gk-shadow-sm)',
        md: 'var(--gk-shadow-md)',
        lg: 'var(--gk-shadow-lg)',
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
