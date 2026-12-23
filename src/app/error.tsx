'use client';

import React, { useEffect, useState } from 'react';

async function clearAppCaches() {
  if ('serviceWorker' in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
  }
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith('kasku-')).map((k) => caches.delete(k)));
  }
}

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    console.error('[GudanKu] Error halaman:', error);
  }, [error]);

  const detail = `${error?.name || 'Error'}: ${error?.message || '(tanpa pesan)'}\n${(error?.stack || '')
    .split('\n')
    .slice(0, 6)
    .join('\n')}`;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 rounded-card border border-red-200 bg-white p-5 shadow-sm">
      <div>
        <h1 className="text-lg font-bold text-red-700">Terjadi kesalahan saat memuat halaman</h1>
        <p className="mt-1 text-sm text-slate-600">
          Salin teks di bawah ini dan kirimkan ke developer. Coba juga tombol &quot;Bersihkan Cache&quot; terlebih dahulu.
        </p>
      </div>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-control bg-brand p-3 text-xs text-slate-100">
        {detail}
      </pre>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void navigator.clipboard?.writeText(detail)}
          className="min-h-[44px] rounded-control border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800"
        >
          Salin Pesan Error
        </button>
        <button
          type="button"
          onClick={() => reset()}
          className="min-h-[44px] rounded-control border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800"
        >
          Coba Lagi
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await clearAppCaches();
            window.location.reload();
          }}
          className="min-h-[44px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-60"
        >
          Bersihkan Cache &amp; Muat Ulang
        </button>
      </div>
      <p className="text-xs text-slate-500">
        &quot;Bersihkan Cache&quot; hanya menghapus cache tampilan (service worker). Data QA di database lokal tetap aman.
      </p>
    </div>
  );
}
