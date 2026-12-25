'use client';

import React, { useState } from 'react';
import { simpanBorongan, simpanTukang } from '@/lib/upahku/data';
import { periksaIsian, sedangBorongan, teksSetara, type Borongan, type GalatIsian, type IsianBorongan } from '@/lib/upahku/borongan';
import { hariIniWita } from '@/lib/upahku/hitung';
import type { DataBorongan } from './BoronganApp';
import { Isian, IsianNominal, PanelRincian, Tombol } from './desain';
import { useProyek } from './useProyek';

/** Membuat atau mengubah borongan. Yang diketuk pertama menjadi kepala tim. */
export function FormBorongan({ lama, data, nama, tutup, tersimpan, segarkan }: { lama: Borongan | null; data: DataBorongan; nama: (id: string) => string; tutup: () => void; tersimpan: (id: string) => void; segarkan: (teks?: string) => Promise<void> }) {
  const { proyek, namaProyek } = useProyek();
  // Tetap sama saat dikirim ulang, supaya tidak menjadi dua borongan
  const [id] = useState(() => lama?.id ?? crypto.randomUUID());
  const [f, setF] = useState<IsianBorongan>(() =>
    lama
      ? { nama: lama.nama, proyek_id: lama.proyek_id, nilai: lama.nilai, tgl_mulai: lama.tgl_mulai, tim: lama.anggota, alasan: '' }
      : { nama: '', proyek_id: '', nilai: 0, tgl_mulai: hariIniWita(), tim: [], alasan: '' }
  );
  const [salah, setSalah] = useState<GalatIsian>({});
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [orangBaru, setOrangBaru] = useState('');
  // Nilai saat panel dibuka: bila owner lain mengubahnya sementara itu, database menolak
  const [nilaiDilihat] = useState(lama?.nilai ?? null);

  const ubah = (u: Partial<IsianBorongan>) => {
    setF((x) => ({ ...x, ...u }));
    setSalah({});
    setGalat(null);
  };
  const sibukDi = !lama || lama.status === 'berjalan' ? sedangBorongan(data.borongan, lama?.id) : new Map<string, string>();
  const orang = data.tukang.filter((t) => t.aktif || f.tim.includes(t.id));
  const ketuk = (t: string) => ubah({ tim: f.tim.includes(t) ? f.tim.filter((x) => x !== t) : [...f.tim, t] });
  const pilihanProyek = proyek.filter((p) => !p.selesai || p.id === f.proyek_id);

  const jalankan = async (kerja: () => Promise<void>) => {
    setSibuk(true);
    setGalat(null);
    try {
      await kerja();
    } catch (e) {
      setGalat((e as Error).message);
    } finally {
      setSibuk(false);
    }
  };
  const daftarkan = () =>
    jalankan(async () => {
      const n = orangBaru.trim();
      const ada = data.tukang.find((t) => t.nama.toLowerCase() === n.toLowerCase());
      if (ada) {
        if (sibukDi.has(ada.id)) throw new Error(`${ada.nama} masih mengerjakan ${sibukDi.get(ada.id)}.`);
        if (!ada.aktif) throw new Error(`${ada.nama} ada di arsip. Aktifkan lagi di menu Tukang.`);
        if (!f.tim.includes(ada.id)) ketuk(ada.id);
      } else {
        const baru = await simpanTukang({ nama: n, keahlian: [], telepon: '' });
        await segarkan();
        ketuk(baru);
      }
      setOrangBaru('');
    });
  const simpan = (e: React.FormEvent) => {
    e.preventDefault();
    const g = periksaIsian(f, lama, data.borongan, nama);
    setSalah(g);
    if (Object.keys(g).length) return;
    void jalankan(async () => {
      await simpanBorongan(id, f, nilaiDilihat);
      await segarkan(lama ? undefined : `Borongan ${f.nama.trim()} tersimpan`);
      tersimpan(id);
    });
  };
  const isianId = `borongan-${id}`;

  return (
    <PanelRincian
      judul={lama ? 'Ubah borongan' : 'Borongan baru'}
      tutup={tutup}
      kaki={
        <>
          {galat && (
            <p className="err" role="alert">
              {galat}
            </p>
          )}
          <button type="submit" form={isianId} className="btn utama" disabled={sibuk}>
            {sibuk ? 'Menyimpan...' : 'Simpan borongan'}
          </button>
        </>
      }
    >
      <form id={isianId} noValidate onSubmit={simpan} style={{ display: 'grid', gap: 20 }}>
        <Isian label="Nama pekerjaan" salah={salah.nama}>
          <input className="isian" value={f.nama} maxLength={120} autoComplete="off" onChange={(e) => ubah({ nama: e.target.value })} />
        </Isian>
        <Isian label="Proyek" salah={salah.proyek}>
          <select className="isian" value={f.proyek_id} onChange={(e) => ubah({ proyek_id: e.target.value })}>
            <option value="" disabled>
              Pilih proyek
            </option>
            {pilihanProyek.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nama}
              </option>
            ))}
            {lama && !proyek.some((p) => p.id === lama.proyek_id) && <option value={lama.proyek_id}>{namaProyek(lama.proyek_id)}</option>}
          </select>
        </Isian>
        <Isian label="Nilai borongan (Rp)" salah={salah.nilai}>
          <IsianNominal nilai={f.nilai} ubah={(nilai) => ubah({ nilai })} />
        </Isian>
        {lama && f.nilai !== lama.nilai && (
          <Isian label="Alasan nilai berubah" salah={salah.alasan}>
            <input className="isian" value={f.alasan} maxLength={200} onChange={(e) => ubah({ alasan: e.target.value })} />
          </Isian>
        )}
        <Isian label="Mulai dikerjakan" salah={salah.mulai} bantu="Hadir di proyek ini sejak tanggal itu dihitung borongan, bukan harian.">
          <input type="date" className="isian" value={f.tgl_mulai} max={lama?.tgl_selesai ?? undefined} onChange={(e) => ubah({ tgl_mulai: e.target.value })} />
        </Isian>
        <div role="group" aria-label="Tim">
          <h3>Tim</h3>
          <p className="rd" style={{ margin: '2px 0 10px' }}>
            Ketuk kepala tim lebih dulu.
          </p>
          <div className="org">
            {orang.map((t) => {
              const ke = f.tim.indexOf(t.id);
              const di = ke < 0 ? sibukDi.get(t.id) : undefined;
              return (
                <Tombol key={t.id} utama={ke >= 0} aria-pressed={ke >= 0} disabled={di !== undefined} onClick={() => ketuk(t.id)} style={{ whiteSpace: 'normal', textAlign: 'left' }}>
                  {t.nama}
                  {ke === 0 && ', kepala tim'}
                  {di !== undefined && `, masih di ${di}`}
                </Tombol>
              );
            })}
          </div>
          {salah.tim && (
            <p className="err" role="alert" style={{ marginTop: 8 }}>
              {salah.tim}
            </p>
          )}
        </div>
        <div>
          <Isian label="Orang luar yang belum terdaftar (boleh kosong)">
            <input
              className="isian"
              value={orangBaru}
              maxLength={100}
              autoComplete="off"
              placeholder="Nama"
              onChange={(e) => setOrangBaru(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault(); // Enter di sini mendaftarkan orangnya, bukan menyimpan borongan
                if (orangBaru.trim() && !sibuk) void daftarkan();
              }}
            />
          </Isian>
          {orangBaru.trim() && (
            <Tombol style={{ marginTop: 8, whiteSpace: 'normal' }} disabled={sibuk} onClick={() => void daftarkan()}>
              Daftarkan {orangBaru.trim()} tanpa tarif harian
            </Tombol>
          )}
        </div>
        <p style={{ background: 'var(--kotak)', borderRadius: 'var(--sudut-kotak)', padding: '13px 15px' }}>{teksSetara(f.nilai, f.tim, data.tarif, f.tgl_mulai || hariIniWita())}</p>
      </form>
    </PanelRincian>
  );
}
