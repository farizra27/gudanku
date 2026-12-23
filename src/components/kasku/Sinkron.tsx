'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { ambilFoto, dengarSinkron, gantiKeBukuBersama, sinkronkan, statusAwal, statusSinkron, type StatusSinkron } from '@/lib/kasku/sinkron';
import { jadikanBukuBersama } from '@/lib/kasku/db';
import { unduh } from '@/lib/kasku/berkas';
import { rupiah, saldoLaci, tanggalLokal, tulisSalinan, type Catatan, type IsiBuku } from '@/lib/kasku/hitung';
import s from './kasku.module.css';

const cls = (...x: (string | false | undefined)[]) => x.filter(Boolean).join(' ');

export function useSinkron(): StatusSinkron {
  return useSyncExternalStore(dengarSinkron, statusSinkron, statusAwal);
}

/** Satu baris keterangan: apakah catatan sudah sampai ke perangkat lain. */
export function BarisSinkron() {
  const { keadaan, tertunda, ditolak } = useSinkron();
  if (ditolak > 0) return <p className={s.ketSinkron} role="status">{ditolak} catatan belum bisa dikirim, tetapi tetap tersimpan di sini. Hubungi Fariz.</p>;
  if (keadaan === 'siap') return <p className={s.ketSinkron}>{tertunda > 0 ? 'Mengirim catatan…' : '✓ Semua catatan sudah terkirim'}</p>;
  if (keadaan === 'terputus') return <p className={s.ketSinkron}>{tertunda > 0 ? `${tertunda} catatan tersimpan di sini, nanti dikirim` : 'Tidak ada internet. Catatan tetap bisa ditulis.'}</p>;
  if (keadaan === 'login') return <p className={s.ketSinkron}>Catatan tersimpan di sini, belum terkirim. <a href="/">Masuk lagi</a></p>;
  return null;
}

/** Ditampilkan sebelum buku ada di perangkat ini. null = boleh memulai buku. */
export function useMenungguBuku(): React.ReactNode | null {
  const { keadaan } = useSinkron();
  if (keadaan === 'memeriksa') return <p className={s.kosong}>Mengambil buku kas…</p>;
  if (keadaan !== 'terputus' && keadaan !== 'login') return null;
  return (
    <>
      <h1 className={s.judul}>{keadaan === 'login' ? 'Masuk lagi untuk membuka buku kas' : 'Sambungkan internet dulu'}</h1>
      <p>Buku kas diambil sekali dari server. Setelah itu bisa dipakai tanpa internet.</p>
      {keadaan === 'login' ? (
        <a className={cls(s.tombol, s.utama)} href="/">Masuk</a>
      ) : (
        <button type="button" className={cls(s.tombol, s.utama)} onClick={() => void sinkronkan()}>Coba lagi</button>
      )}
    </>
  );
}

/** Perangkat ini sudah punya buku dari sebelum ada sinkron: pengguna yang memutuskan, tidak pernah otomatis. */
export function PilihanBuku({ isi }: { isi: IsiBuku }) {
  const { keadaan } = useSinkron();
  const [nanti, setNanti] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [gagal, setGagal] = useState(false);
  if (!isi.buku || (keadaan !== 'tawar' && keadaan !== 'beda') || (keadaan === 'tawar' && nanti)) return null;
  const isian = `${isi.catatan.length} catatan, sisa ${rupiah(saldoLaci(isi.buku, isi.catatan))}`;
  const kerjakan = async (kerja: () => Promise<void>) => {
    setSibuk(true);
    setGagal(false);
    try {
      await kerja();
    } catch {
      setGagal(true);
    } finally {
      setSibuk(false);
    }
  };
  return (
    <div className={cls(s.pesan, s.tanpaCetak)} role="status">
      {keadaan === 'tawar' ? (
        <>
          <p>Jadikan buku di perangkat ini buku bersama?</p>
          <span>Isinya {isian}. Owner, Admin, dan Staff KasKu akan memakai buku ini. Pilih hanya kalau ini buku yang benar.</span>
          <div className={s.dua}>
            <button type="button" className={s.tombol} disabled={sibuk} onClick={() => setNanti(true)}>Bukan ini</button>
            <button type="button" className={cls(s.tombol, s.utama)} disabled={sibuk} onClick={() => kerjakan(async () => { await jadikanBukuBersama(); await sinkronkan(); })}>Ya, pakai</button>
          </div>
        </>
      ) : (
        <>
          <p>Buku bersama sudah ada, dan bukan buku di perangkat ini.</p>
          <span>Buku di sini berisi {isian}, dan tidak ikut masuk ke buku bersama. Salinannya diunduh dulu sebelum diganti.</span>
          <button
            type="button"
            className={cls(s.tombol, s.utama)}
            disabled={sibuk}
            onClick={() => kerjakan(async () => {
              unduh(new Blob([tulisSalinan(isi)], { type: 'text/plain' }), `kasku-buku-lama-${tanggalLokal()}.txt`);
              await gantiKeBukuBersama();
            })}
          >
            Simpan salinan, pakai buku bersama
          </button>
        </>
      )}
      {gagal && <span role="alert">Belum berhasil. Periksa internet, lalu coba lagi.</span>}
    </div>
  );
}

/** Foto nota: dari perangkat ini bila ada, selain itu diambil dari server saat dilihat. */
export function FotoCatatan({ c }: { c: Catatan }) {
  const [foto, setFoto] = useState<string | null>(c.foto);
  const [gagal, setGagal] = useState(false);
  const dariServer = !c.foto && Boolean(c.ada_foto);
  useEffect(() => {
    if (!dariServer) return;
    let batal = false;
    ambilFoto(c.id).then((f) => { if (!batal) { setFoto(f); setGagal(!f); } }, () => { if (!batal) setGagal(true); });
    return () => { batal = true; };
  }, [c.id, dariServer]);
  if (!c.foto && !dariServer) return null;
  if (gagal) return <p>Foto nota belum bisa diambil. Periksa internet, lalu buka lagi.</p>;
  if (!foto) return <p>Mengambil foto nota…</p>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={s.foto} src={foto} alt={`Nota ${c.keterangan}`} />;
}
