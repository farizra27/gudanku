'use client';

import React, { useState } from 'react';
import { Archive, Hammer, Pencil, Plus, RotateCcw } from 'lucide-react';
import { Badge, Button, Input } from '@/components/ui';
import { useAppData } from '@/context/AppDataContext';
import { aturAktifTukang, bacaKeahlian, bacaTukang, tambahKeahlian, ubahKeahlian, type Keahlian } from '@/lib/upahku/data';
import { PesanMuat } from './Pesan';
import { useMuat } from './useMuat';

function useSimpan(muat: () => Promise<void>) {
  const { notify } = useAppData();
  const [sibuk, setSibuk] = useState(false);
  const simpan = async (kerja: () => Promise<unknown>, pesan: string) => {
    if (sibuk) return false;
    setSibuk(true);
    try {
      await kerja();
      notify(pesan, 'success');
      await muat();
      return true;
    } catch (e) {
      notify((e as Error).message, 'error');
      return false;
    } finally {
      setSibuk(false);
    }
  };
  return { sibuk, simpan };
}

/** Settings › Master Data saat UpahKu aktif: daftar keahlian tukang. */
export function MasterKeahlianPanel() {
  const { data, galat, muat } = useMuat(bacaKeahlian);
  const { sibuk, simpan } = useSimpan(muat);
  const [nama, setNama] = useState('');
  const [ubah, setUbah] = useState<Keahlian | null>(null);
  if (!data) return <PesanMuat galat={galat} ulang={() => void muat()} />;

  const batal = () => {
    setUbah(null);
    setNama('');
  };
  const kirim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim()) return;
    const ok = ubah ? await simpan(() => ubahKeahlian(ubah.id, { nama }), 'Keahlian diperbarui.') : await simpan(() => tambahKeahlian(nama), 'Keahlian ditambahkan.');
    if (ok) batal();
  };

  return (
    <section className="flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Hammer className="h-4 w-4 text-primary-ink" /> Keahlian Tukang
        </h2>
        <p className="mt-1 text-xs text-slate-500">Muncul sebagai pilihan saat mendaftarkan tukang. Keahlian yang disembunyikan tetap terbaca di data lama.</p>
      </div>
      <form onSubmit={(e) => void kirim(e)} className="flex flex-wrap gap-2">
        <Input aria-label="Nama keahlian" required maxLength={60} value={nama} onChange={(e) => setNama(e.target.value)} placeholder="contoh: Pasang keramik" className="w-auto min-w-0 flex-1" />
        <Button type="submit" variant="primary" disabled={sibuk}>
          {ubah ? 'Simpan' : <><Plus /> Tambah</>}
        </Button>
        {ubah && <Button onClick={batal}>Batal</Button>}
      </form>
      {data.length === 0 ? (
        <p className="text-sm text-slate-500">Belum ada keahlian.</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {data.map((k) => (
            <li key={k.id} className="flex min-h-[52px] items-center gap-2 py-1">
              <span className={`min-w-0 flex-1 text-sm font-semibold ${k.aktif ? 'text-slate-900' : 'text-slate-500'}`}>{k.nama}</span>
              {!k.aktif && <Badge>Disembunyikan</Badge>}
              <Button size="icon" variant="ghost" aria-label={`Ubah ${k.nama}`} onClick={() => { setUbah(k); setNama(k.nama); }}>
                <Pencil />
              </Button>
              <Button variant="ghost" disabled={sibuk} onClick={() => void simpan(() => ubahKeahlian(k.id, { aktif: !k.aktif }), k.aktif ? 'Keahlian disembunyikan.' : 'Keahlian ditampilkan lagi.')}>
                {k.aktif ? 'Sembunyikan' : 'Tampilkan'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Settings › Arsip saat UpahKu aktif. Tukang tidak bisa dihapus permanen, karena riwayat upahnya harus utuh. */
export function ArsipTukangPanel() {
  const { data, galat, muat } = useMuat(bacaTukang);
  const { sibuk, simpan } = useSimpan(muat);
  if (!data) return <PesanMuat galat={galat} ulang={() => void muat()} />;
  const arsip = data.filter((t) => !t.aktif);
  return (
    <section className="flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Archive className="h-4 w-4 text-primary-ink" /> Tukang yang Diarsipkan
        </h2>
        <p className="mt-1 text-xs text-slate-500">Tidak muncul di daftar absen, tetapi riwayat absen dan upahnya tetap tersimpan.</p>
      </div>
      {arsip.length === 0 ? (
        <p className="text-sm text-slate-500">Belum ada tukang yang diarsipkan.</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {arsip.map((t) => (
            <li key={t.id} className="flex min-h-[52px] items-center gap-2 py-1">
              <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{t.nama}</span>
              <Button disabled={sibuk} onClick={() => void simpan(() => aturAktifTukang(t.id, true), `${t.nama} dipulihkan.`)}>
                <RotateCcw /> Pulihkan
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
