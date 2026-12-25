'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ownerCategories } from '@/lib/projectFacets';
import { ORIGIN_LABEL, projectOrigin } from '@/lib/projectShare';
import { tgl } from '@/lib/upahku/format';
import { hariIniWita } from '@/lib/upahku/hitung';
import { isianProyek, periksaProyek, type GalatProyek, type IsianProyek } from '@/lib/upahku/proyek';
import { GalatIsianProyek, dariUpahku, hapusProyek, namaTerpakai, periksaHapus, simpanProyek } from '@/lib/upahku/simpanProyek';
import type { ProjectRecord } from '@/types/database';
import { Chip, Dialog, Isian, Layar, PanelRincian, PilihanSegmen, Tombol, useKabar } from './desain';
import { PesanMuat } from './Pesan';

const STATUS: Record<ProjectRecord['status'], { teks: string; nada: 'harian' | 'kasbon' | 'batal'; urut: number }> = {
  BERJALAN: { teks: 'Berjalan', nada: 'harian', urut: 0 },
  TERJADWAL: { teks: 'Terjadwal', nada: 'kasbon', urut: 1 },
  SELESAI: { teks: 'Selesai', nada: 'batal', urut: 2 },
};
const ChipStatus = ({ p }: { p: ProjectRecord }) => <Chip nada={STATUS[p.status].nada}>{STATUS[p.status].teks}</Chip>;
const asal = (p: ProjectRecord) => ORIGIN_LABEL[projectOrigin(p)];
const BELUM_TERKIRIM = ' di perangkat ini, dan dikirim otomatis saat tersambung';

/** Proyek dari semua aplikasi. Yang bisa diubah dan dihapus di sini hanya yang dibuat di UpahKu. */
export function ProyekApp() {
  const { snapshot, reload } = useAppData();
  const { kabar, beri } = useKabar();
  const param = useSearchParams();
  const [cari, setCari] = useState('');
  const [saring, setSaring] = useState<'semua' | 'upahku'>('semua');
  const [pilihan, setPilihan] = useState<string | null>(() => param.get('id'));
  const [form, setForm] = useState<'baru' | 'ubah' | null>(() => (param.get('baru') ? 'baru' : null));

  if (!snapshot)
    return (
      <Layar judul="Proyek">
        <PesanMuat galat={null} ulang={() => void reload()} />
      </Layar>
    );

  const kata = cari.trim().toLowerCase();
  const tampil = snapshot.projects
    .filter((p) => (saring === 'semua' || dariUpahku(p)) && [p.project_name, p.owner_name, p.address].some((v) => (v || '').toLowerCase().includes(kata)))
    .sort((a, b) => STATUS[a.status].urut - STATUS[b.status].urut || a.project_name.localeCompare(b.project_name, 'id'));
  const terpilih = snapshot.projects.find((p) => p.project_id === pilihan) ?? null;
  // Di ultrawide daftar tetap bisa diketuk selagi formulir terbuka
  const buka = (id: string) => {
    setForm(null);
    setPilihan(id);
  };
  const tutup = () => {
    setForm(null);
    setPilihan(null);
  };

  return (
    <Layar judul="Proyek" buka={form !== null || terpilih !== null}>
      <div className="alat">
        <PilihanSegmen
          label="Asal proyek"
          pilihan={[
            { id: 'semua', teks: 'Semua' },
            { id: 'upahku', teks: 'Dibuat di UpahKu' },
          ]}
          nilai={saring}
          pilih={setSaring}
        />
        <Tombol utama className="lebarsaja" onClick={() => setForm('baru')}>
          <Plus size={18} aria-hidden="true" /> Buat proyek
        </Tombol>
      </div>
      <input type="search" className="isian" aria-label="Cari proyek" placeholder="Cari nama, pemilik, atau alamat" value={cari} onChange={(e) => setCari(e.target.value)} />

      {tampil.length === 0 ? (
        <p className="kartu">
          {kata ? 'Tidak ada proyek yang cocok.' : saring === 'upahku' && snapshot.projects.length > 0 ? 'Belum ada proyek yang dibuat di UpahKu.' : 'Belum ada proyek. Tekan "Buat proyek" untuk menambahkan yang pertama.'}
        </p>
      ) : (
        <div className="pry p4">
          {tampil.map((p) => (
            <article key={p.project_id} className="pr">
              <div style={{ display: 'grid', gap: 6 }}>
                <div className="ujung">
                  <button type="button" className="nama" style={{ fontSize: '1.125rem', overflowWrap: 'anywhere' }} onClick={() => buka(p.project_id)}>
                    {p.project_name}
                  </button>
                  <span style={{ flex: 'none' }}>
                    <ChipStatus p={p} />
                  </span>
                </div>
                <p>{p.owner_name || 'Pemilik belum diisi'}</p>
                {p.address && <p className="rd">{p.address}</p>}
              </div>
              <p className="kc rd">Dibuat di {asal(p)}</p>
            </article>
          ))}
        </div>
      )}

      <div className="lengket sempitsaja">
        <Tombol utama onClick={() => setForm('baru')}>
          <Plus size={18} aria-hidden="true" /> Buat proyek
        </Tombol>
      </div>

      {form === 'baru' && (
        <FormProyek
          key="baru"
          lama={null}
          tutup={() => setForm(null)}
          tersimpan={(id, terkirim) => {
            setForm(null);
            setPilihan(id);
            beri(`Proyek tersimpan${terkirim ? '' : BELUM_TERKIRIM}`);
          }}
        />
      )}
      {form === 'ubah' && terpilih && (
        <FormProyek
          key={terpilih.project_id}
          lama={terpilih}
          tutup={() => setForm(null)}
          tersimpan={(_, terkirim) => {
            setForm(null);
            beri(`Perubahan tersimpan${terkirim ? '' : BELUM_TERKIRIM}`);
          }}
        />
      )}
      {form === null && terpilih && (
        <Rincian
          key={terpilih.project_id}
          p={terpilih}
          tutup={tutup}
          ubah={() => setForm('ubah')}
          terhapus={(terkirim) => {
            tutup();
            beri(`Proyek ${terpilih.project_name} dihapus${terkirim ? '' : BELUM_TERKIRIM}`);
          }}
        />
      )}
      {kabar}
    </Layar>
  );
}

function Rincian({ p, tutup, ubah, terhapus }: { p: ProjectRecord; tutup: () => void; ubah: () => void; terhapus: (terkirim: boolean) => void }) {
  const { reload } = useAppData();
  const [sibuk, setSibuk] = useState(false);
  const [yakin, setYakin] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const milik = dariUpahku(p);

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
  const mintaHapus = () =>
    jalankan(async () => {
      const alasan = await periksaHapus(p.project_id);
      if (alasan) setGalat(alasan);
      else setYakin(true);
    });
  const hapus = () =>
    jalankan(async () => {
      const terkirim = await hapusProyek(p.project_id);
      await reload();
      terhapus(terkirim);
    });

  const isi: [string, React.ReactNode][] = [
    ['Pemilik rumah', p.owner_name || '-'],
    ['Alamat', p.address || '-'],
    ['Luas tanah', p.land_area_m2 ? `${String(p.land_area_m2).replace('.', ',')} m²` : '-'],
    ['Mulai', p.start_date ? tgl(p.start_date) : '-'],
    ['Perkiraan selesai', p.estimated_end_date ? tgl(p.estimated_end_date) : '-'],
    ['Dibuat di', asal(p)],
  ];
  return (
    <PanelRincian
      judul={p.project_name}
      tutup={tutup}
      kaki={
        milik ? (
          <>
            {galat && !yakin && (
              <p className="err" role="alert">
                {galat}
              </p>
            )}
            <div className="dg">
              <Tombol disabled={sibuk} onClick={() => void mintaHapus()}>
                <Trash2 size={18} aria-hidden="true" /> {sibuk && !yakin ? 'Memeriksa...' : 'Hapus'}
              </Tombol>
              <Tombol utama disabled={sibuk} onClick={ubah}>
                <Pencil size={18} aria-hidden="true" /> Ubah
              </Tombol>
            </div>
          </>
        ) : (
          <p className="rd">Proyek ini dibuat di {asal(p)}, jadi di UpahKu hanya bisa dilihat. Ubah atau hapus dari {asal(p)}.</p>
        )
      }
    >
      <div>
        <ChipStatus p={p} />
      </div>
      <div>
        {isi.map(([nama, nilai]) => (
          <div key={nama} className="hit">
            <span className="rd" style={{ flex: 'none' }}>
              {nama}
            </span>
            <span style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{nilai}</span>
          </div>
        ))}
      </div>
      <div className="bbs">
        <Link href={`/upahku/absen?proyek=${encodeURIComponent(p.project_id)}`} className="btn">
          Isi absen
        </Link>
        {p.google_maps_link && /^https?:\/\//i.test(p.google_maps_link) && (
          <a href={p.google_maps_link} target="_blank" rel="noopener noreferrer" className="btn">
            <ExternalLink size={18} aria-hidden="true" /> Google Maps
          </a>
        )}
      </div>
      {yakin && (
        <Dialog judul={`Hapus proyek ${p.project_name}?`} ya="Hapus proyek" tidak="Batal" sibuk={sibuk} galat={galat} onYa={() => void hapus()} tutup={() => { setYakin(false); setGalat(null); }}>
          <p>Proyek ini juga hilang dari GudanKu, RaB.Ku, dan KasKu, dan tidak bisa dikembalikan.</p>
        </Dialog>
      )}
    </PanelRincian>
  );
}

function FormProyek({ lama, tutup, tersimpan }: { lama: ProjectRecord | null; tutup: () => void; tersimpan: (id: string, terkirim: boolean) => void }) {
  const { snapshot, reload } = useAppData();
  const [awal] = useState<IsianProyek>(() => isianProyek(lama, hariIniWita()));
  const [f, setF] = useState(awal);
  const [salah, setSalah] = useState<GalatProyek>({});
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const teks = (k: keyof IsianProyek) => ({
    className: 'isian',
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const nilai = e.target.value;
      setF((x) => ({ ...x, [k]: nilai }));
      setSalah((x) => ({ ...x, [k]: undefined }));
      setGalat(null);
    },
  });
  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sibuk || !snapshot) return;
    const g = periksaProyek(f, namaTerpakai(snapshot, lama?.project_id ?? null));
    setSalah(g);
    if (Object.keys(g).length) return;
    setSibuk(true);
    setGalat(null);
    try {
      const r = await simpanProyek(lama?.project_id ?? null, f, awal);
      await reload();
      tersimpan(r.id, r.terkirim);
    } catch (x) {
      if (x instanceof GalatIsianProyek) setSalah(x.salah);
      else setGalat((x as Error).message);
      setSibuk(false);
    }
  };

  return (
    <PanelRincian
      judul={lama ? 'Ubah proyek' : 'Proyek baru'}
      tutup={tutup}
      kaki={
        <>
          {galat && (
            <p className="err" role="alert">
              {galat}
            </p>
          )}
          <button type="submit" form="form-proyek" className="btn utama" disabled={sibuk}>
            {sibuk ? 'Menyimpan...' : 'Simpan proyek'}
          </button>
        </>
      }
    >
      <form id="form-proyek" noValidate onSubmit={(e) => void simpan(e)} style={{ display: 'grid', gap: 20 }}>
        <p className="rd">{lama ? 'Perubahan juga berlaku' : 'Proyek ini juga muncul'} di GudanKu, RaB.Ku, dan KasKu.</p>
        <Isian label="Nama proyek" salah={salah.nama}>
          <input {...teks('nama')} maxLength={120} autoComplete="off" />
        </Isian>
        <Isian label="Pemilik rumah" salah={salah.pemilik}>
          <input {...teks('pemilik')} maxLength={120} autoComplete="off" list="pemilik-proyek" />
          <datalist id="pemilik-proyek">
            {ownerCategories(snapshot?.projects ?? []).map((o) => (
              <option key={o.key} value={o.name} />
            ))}
          </datalist>
        </Isian>
        <Isian label="Alamat (boleh kosong)">
          <input {...teks('alamat')} maxLength={300} autoComplete="off" />
        </Isian>
        <Isian label="Tautan Google Maps (boleh kosong)" salah={salah.maps}>
          <input {...teks('maps')} type="url" inputMode="url" autoComplete="off" />
        </Isian>
        <Isian label="Luas tanah, m² (boleh kosong)" salah={salah.luas}>
          <input {...teks('luas')} inputMode="decimal" autoComplete="off" />
        </Isian>
        <Isian label="Mulai" salah={salah.mulai}>
          <input {...teks('mulai')} type="date" />
        </Isian>
        <Isian label="Perkiraan selesai (boleh kosong)" salah={salah.selesai}>
          <input {...teks('selesai')} type="date" min={f.mulai || undefined} />
        </Isian>
      </form>
    </PanelRincian>
  );
}
