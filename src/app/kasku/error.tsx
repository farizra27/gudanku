'use client';

import s from '@/components/kasku/kasku.module.css';

export default function KasKuError() {
  return (
    <main className={s.hp}>
      <div className={s.isi}>
        <h1 className={s.judul}>Bukunya belum bisa dibuka</h1>
        <p>Catatan yang sudah disimpan tetap ada di HP ini.</p>
        <button type="button" className={`${s.tombol} ${s.utama}`} onClick={() => window.location.reload()}>
          Buka lagi
        </button>
      </div>
    </main>
  );
}
