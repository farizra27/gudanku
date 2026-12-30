import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { RootProviders } from '@/components/RootProviders';
import { FONT_SCALE_INLINE_SCRIPT } from '@/lib/fontScale';
import { UI_SCALE_INLINE_SCRIPT } from '@/lib/uiScale';
import { CONTRAST_INLINE_SCRIPT } from '@/lib/contrast';
import { THEME_INLINE_SCRIPT } from '@/lib/themeMode';

// KasKu (/kasku) ikut tema, kontras & ukuran font GudanKu, tetapi punya service worker sendiri: skala UI dan pemulih chunk tidak dijalankan di sana.
// /lihat = halaman klien: ukurannya apa adanya (tanpa skala UI).
const kecualiKasku = (script: string) => `if(!/^\\/(kasku|lihat)(\\/|$)/.test(location.pathname)){${script}}`;

// Design system: Plus Jakarta Sans disimpan di dalam aplikasi (tetap tampil saat offline).
const jakarta = localFont({
  src: './fonts/PlusJakartaSans-latin.woff2',
  weight: '200 800',
  display: 'swap',
  variable: '--font-sans',
});

export const metadata: Metadata = {
  title: 'GudanKu Konstruksi — Pergudangan, Aset & Progres Proyek',
  description:
    'Aplikasi manajemen pergudangan, aset tetap, material sisa proyek & progres konstruksi berbasis Mobile-First PWA.',
  manifest: '/manifest.json',
  icons: {
    icon: '/icons/icon-192.svg',
    apple: '/icons/icon-192.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Notulen 8: cegah iOS Safari/Chrome zoom otomatis saat kolom isian disentuh (teks input = teks tombol).
  // iOS tetap mengizinkan pinch-zoom manual.
  maximumScale: 1,
  themeColor: '#141414',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={jakarta.variable} suppressHydrationWarning>
      <head>
        {/* Notulen 7: terapkan ukuran font tersimpan sebelum render pertama (tanpa flicker) */}
        <script dangerouslySetInnerHTML={{ __html: FONT_SCALE_INLINE_SCRIPT }} />
        {/* Notulen 8.1: pasang Mode Malam sebelum render pertama (tanpa kedip putih) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INLINE_SCRIPT }} />
        {/* QA 11 Des 2026: kontras per perangkat sebelum render pertama */}
        <script dangerouslySetInnerHTML={{ __html: CONTRAST_INLINE_SCRIPT }} />
        {/* 15 Des 2026: Skala UI (monitor < 1920x1080) sebelum render pertama */}
        <script dangerouslySetInnerHTML={{ __html: kecualiKasku(UI_SCALE_INLINE_SCRIPT) }} />
        {/* Pulihkan otomatis dari ChunkLoadError (file build lama setelah build ulang):
            hapus SW & cache lalu muat ulang sekali. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){if(/^\\/kasku(\\/|$)/.test(location.pathname))return;function f(m){m=String(m||'');if(navigator.onLine===false)return;if(!/ChunkLoadError|Loading chunk|Loading CSS chunk/i.test(m))return;try{if(sessionStorage.getItem('gk_chunk_reload'))return;sessionStorage.setItem('gk_chunk_reload','1');}catch(e){}var p=[];if('serviceWorker' in navigator){p.push(navigator.serviceWorker.getRegistrations().then(function(r){return Promise.all(r.map(function(x){return x.unregister();}));}));}if(window.caches){p.push(caches.keys().then(function(k){return Promise.all(k.map(function(x){return caches.delete(x);}));}));}Promise.all(p).catch(function(){}).then(function(){location.reload();});}window.addEventListener('error',function(e){var t=e&&e.target;if(t&&(t.tagName==='SCRIPT'||t.tagName==='LINK')){var u=t.src||t.href||'';if(u.indexOf('/_next/static/')>-1){f('ChunkLoadError '+u);}return;}f((e&&e.message)||(e&&e.error&&e.error.name));},true);window.addEventListener('unhandledrejection',function(e){var r=e&&e.reason;f(r&&(r.name+' '+r.message));});window.addEventListener('load',function(){setTimeout(function(){try{sessionStorage.removeItem('gk_chunk_reload');}catch(e){}},10000);});})();`,
          }}
        />
      </head>
      <body>
        <RootProviders>{children}</RootProviders>
      </body>
    </html>
  );
}
