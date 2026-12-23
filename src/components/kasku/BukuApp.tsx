'use client';

import React, { useContext, useEffect, useRef, useState } from 'react';
import { coretCatatan, idBaru, mulaiBuku, namaMaterial, pindahkanCatatan, simpanCatatan, simpanHitung, type IsianCatatan } from '@/lib/kasku/db';
import { kecilkanFoto, kirimSalinan } from '@/lib/kasku/berkas';
import {
  bertanda, cariMaterial, dampakLaci, geserBulan, geserHari, halamanBulan, namaBulan, rupiah, saldoLaci, saranKeterangan,
  sebutTanggal, tanggalLokal, tanggalPendek, tekanAngka, type Buku, type Catatan, type IsiBuku,
} from '@/lib/kasku/hitung';
import { KonteksAkses, useIsiBuku, useLayar, useServiceWorker } from './useKasKu';
import { Kop, PERISTIWA_AKSI } from './Kerangka';
import { BarisSinkron, FotoCatatan, PilihanBuku, useMenungguBuku, useSinkron } from './Sinkron';
import s from './kasku.module.css';

type Layar =
  | { n: 'buku' }
  | { n: 'berapa' } | { n: 'untukMana' } | { n: 'untukApa' } | { n: 'tulis' } | { n: 'tanggal' }
  | { n: 'baris'; id: string } | { n: 'coret'; id: string } | { n: 'pindah'; id: string }
  | { n: 'hitung' } | { n: 'hasil' };

interface Pesan {
  teks: string;
  batal?: string;
}

const cls = (...x: (string | false | undefined)[]) => x.filter(Boolean).join(' ');

/** Top bar selebar halaman, isi buku tetap satu kolom. */
function DenganKop({ children }: { children: React.ReactNode }) {
  return (
    <div className={s.denganKop}>
      <Kop />
      <main className={s.hp}>{children}</main>
    </div>
  );
}

export function BukuApp() {
  useServiceWorker();
  const { isi, gagal } = useIsiBuku();
  if (gagal) {
    return (
      <main className={s.hp}>
        <div className={s.isi}>
          <h1 className={s.judul}>Bukunya belum bisa dibuka</h1>
          <p>Coba tutup aplikasi lalu buka lagi. Jika masih begini, telepon Fariz.</p>
        </div>
      </main>
    );
  }
  if (!isi) return <main className={s.hp} aria-busy="true" />;
  if (!isi.buku) return <MulaiBuku />;
  return <BukuTerbuka isi={isi} buku={isi.buku} />;
}

function MulaiBuku() {
  const staff = useContext(KonteksAkses) === 'staff';
  const bersama = useSinkron().keadaan === 'siap';
  const menunggu = useMenungguBuku();
  const [nominal, setNominal] = useState(0);
  const [gagal, setGagal] = useState(false);
  if (menunggu) {
    return (
      <DenganKop>
        <div className={s.isi}>{menunggu}</div>
      </DenganKop>
    );
  }
  return (
    <DenganKop>
      <div className={s.isi}>
        <h1 className={s.judul}>Berapa uang di laci sekarang?</h1>
        <PapanAngka nilai={nominal} ubah={setNominal} />
        {bersama && <p className={s.redup}>Buku ini dipakai bersama oleh Owner, Admin, dan Staff KasKu.</p>}
        {gagal && <p role="alert">Belum tersimpan. Coba sekali lagi.</p>}
      </div>
      <div className={s.kaki}>
        <button type="button" className={cls(s.tombol, s.utama)} onClick={() => mulaiBuku(nominal, tanggalLokal(), bersama).catch(() => setGagal(true))}>
          Mulai buku kas
        </button>
        {bersama ? null : staff ? (
          <p>Ganti HP? Telepon Fariz dulu, jangan mulai buku baru.</p>
        ) : (
          <a className={cls(s.tombol, s.polos)} href="/kasku/pendamping">Pasang dari salinan lama</a>
        )}
      </div>
    </DenganKop>
  );
}

function PapanAngka({ nilai, ubah }: { nilai: number; ubah: (f: (n: number) => number) => void }) {
  return (
    <>
      <output className={s.layarAngka} aria-label="Jumlah">{rupiah(nilai)}</output>
      <div className={s.papan}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'Hapus'].map((t) => (
          <button key={t} type="button" className={cls(s.tombol, t === 'Hapus' && s.hapus)} onClick={() => ubah((n) => tekanAngka(n, t))}>
            {t}
          </button>
        ))}
      </div>
    </>
  );
}

function Kepala({ kembali, judul }: { kembali: () => void; judul?: string }) {
  return (
    <header className={s.atas}>
      <button type="button" className={s.tombol} onClick={kembali}>‹ Kembali</button>
      {judul && <strong>{judul}</strong>}
    </header>
  );
}

function BukuTerbuka({ isi, buku }: { isi: IsiBuku; buku: Buku }) {
  const { catatan, proyek, hitung } = isi;
  const perPerangkat = !useSinkron().bersama;
  const hariIni = tanggalLokal();
  const saldo = saldoLaci(buku, catatan);
  const { layar, buka, kembali, keAwal } = useLayar<Layar>({ n: 'buku' });
  const [bulanDipilih, setBulan] = useState<string | null>(null);
  const [pesan, setPesan] = useState<Pesan | null>(null);
  const [draf, setDraf] = useState<IsianCatatan | null>(null);
  const [fisik, setFisik] = useState(0);
  const idHitung = useRef('');
  const sibuk = useRef(false);

  const namaProyek = (id: string | null) => (id ? proyek.find((p) => p.id === id)?.nama ?? 'Proyek' : 'Harian');
  const isiDraf = (x: Partial<IsianCatatan>) => setDraf((d) => (d ? { ...d, ...x } : d));

  /** Jalankan satu simpanan; ketukan kedua diabaikan sampai yang pertama selesai. */
  const kerjakan = async (kerja: () => Promise<void>, berhasil: Pesan | null) => {
    if (sibuk.current) return;
    sibuk.current = true;
    try {
      await kerja();
      setPesan(berhasil);
      keAwal();
    } catch {
      setPesan({ teks: 'Belum tersimpan. Coba sekali lagi. Jika masih gagal, telepon Fariz.' });
    } finally {
      sibuk.current = false;
    }
  };

  const mulaiCatat = (jenis: 'masuk' | 'keluar') => {
    setPesan(null);
    setBulan(null);
    setDraf({ id: idBaru(), tanggal: hariIni, jenis, nominal: 0, proyek_id: null, dari: 'laci', keterangan: '', foto: null });
    buka({ n: 'berapa' });
  };

  const mulaiHitung = () => {
    setPesan(null);
    setFisik(0);
    idHitung.current = idBaru();
    buka({ n: 'hitung' });
  };

  // Tombol menu saat buku terbuka. Catatan yang sedang diisi tidak pernah dibuang.
  const jalankanAksi = (aksi: string) => {
    if (draf && ['berapa', 'untukMana', 'untukApa', 'tulis', 'tanggal'].includes(layar.n)) {
      if (layar.n === 'berapa' && draf.nominal === 0 && aksi !== 'hitung') isiDraf({ jenis: aksi === 'masuk' ? 'masuk' : 'keluar' });
      return;
    }
    if (aksi === 'keluar') mulaiCatat('keluar');
    else if (aksi === 'masuk') mulaiCatat('masuk');
    else if (aksi === 'hitung' && layar.n !== 'hitung') mulaiHitung();
  };
  const aksiTerbaru = useRef(jalankanAksi);
  aksiTerbaru.current = jalankanAksi;
  useEffect(() => {
    const tangani = (e: Event) => {
      e.preventDefault();
      aksiTerbaru.current((e as CustomEvent<string>).detail);
    };
    window.addEventListener(PERISTIWA_AKSI, tangani);
    return () => window.removeEventListener(PERISTIWA_AKSI, tangani);
  }, []);

  // Dari halaman lain, tombol menu membuka /kasku?aksi=…; dijalankan sekali, lalu alamatnya dibersihkan
  const aksiAwal = useRef(false);
  useEffect(() => {
    if (aksiAwal.current) return;
    aksiAwal.current = true;
    const aksi = new URLSearchParams(window.location.search).get('aksi');
    if (!aksi) return;
    window.history.replaceState(window.history.state, '', window.location.pathname);
    jalankanAksi(aksi);
  });

  const kotakPesan = pesan && (
    <div className={s.pesan} role="status">
      <p>{pesan.teks}</p>
      {pesan.batal ? (
        <div className={s.dua}>
          <button type="button" className={s.tombol} onClick={() => kerjakan(() => coretCatatan(pesan.batal as string), { teks: 'Sudah dibatalkan. Barisnya dicoret.' })}>
            Batalkan
          </button>
          <button type="button" className={cls(s.tombol, s.utama)} onClick={() => setPesan(null)}>Benar</button>
        </div>
      ) : (
        <button type="button" className={s.tombol} onClick={() => setPesan(null)}>Tutup</button>
      )}
    </div>
  );

  // ---------- Mencatat ----------
  if (draf && layar.n === 'berapa') {
    return (
      <main className={s.hp}>
        <Kepala kembali={kembali} judul={draf.jenis === 'masuk' ? 'Uang masuk' : 'Uang keluar'} />
        <div className={s.isi}>
          <h1 className={s.judul}>Berapa?</h1>
          <PapanAngka nilai={draf.nominal} ubah={(f) => setDraf((d) => (d ? { ...d, nominal: f(d.nominal) } : d))} />
        </div>
        <div className={s.kaki}>
          <button type="button" className={cls(s.tombol, s.utama)} disabled={draf.nominal <= 0} onClick={() => buka({ n: draf.jenis === 'masuk' ? 'untukApa' : 'untukMana' })}>
            Lanjut
          </button>
        </div>
      </main>
    );
  }

  const berjalan = proyek.filter((p) => p.status === 'berjalan' && !p.hilang).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

  if (draf && layar.n === 'untukMana') {
    const pilih = (id: string | null) => {
      // Ganti tujuan = daftar keterangan ikut berganti, jadi pilihan lama dikosongkan
      isiDraf(id === draf.proyek_id ? {} : { proyek_id: id, keterangan: '' });
      buka({ n: 'untukApa' });
    };
    return (
      <main className={s.hp}>
        <Kepala kembali={kembali} />
        <div className={s.isi}>
          <h1 className={s.judul}>{rupiah(draf.nominal)} untuk:</h1>
          <button type="button" className={s.tombol} onClick={() => pilih(null)}>Harian</button>
          {berjalan.length > 0 ? (
            <>
              <p>atau proyek:</p>
              <div className={s.pilihan}>
                {berjalan.map((p) => (
                  <button key={p.id} type="button" className={s.tombol} onClick={() => pilih(p.id)}>{p.nama}</button>
                ))}
              </div>
            </>
          ) : (
            <p className={s.redup}>Nama proyek belum ada. Sambungkan internet lalu buka lagi, atau telepon Fariz.</p>
          )}
        </div>
      </main>
    );
  }

  if (draf && layar.n === 'untukApa') {
    const masuk = draf.jenis === 'masuk';
    const saran = saranKeterangan(catatan, masuk ? 'masuk' : 'keluar', draf.proyek_id);
    const tulisan = draf.keterangan && !saran.includes(draf.keterangan) ? draf.keterangan : null;
    const nanti = saldo + dampakLaci({ ...draf, dibuat: '', dicoret: null });
    return (
      <main className={s.hp}>
        <Kepala kembali={kembali} />
        <div className={s.isi}>
          <h1 className={s.judul}>
            {masuk ? 'Uang masuk' : namaProyek(draf.proyek_id)}, {rupiah(draf.nominal)}
          </h1>
          <div className={masuk ? undefined : s.dua}>
            {!masuk && (
              <button type="button" className={s.tombol} onClick={() => isiDraf({ dari: draf.dari === 'laci' ? 'bank' : 'laci' })}>
                {draf.dari === 'laci' ? 'Dari laci' : 'Dari bank'} · Ubah
              </button>
            )}
            <button type="button" className={s.tombol} onClick={() => buka({ n: 'tanggal' })}>
              {sebutTanggal(draf.tanggal, hariIni)} · Ubah
            </button>
          </div>
          <p>{masuk ? 'Dari mana?' : 'Untuk apa?'}</p>
          <div className={s.pilihan}>
            {[...(tulisan ? [tulisan] : []), ...saran].map((t) => (
              <button key={t} type="button" aria-pressed={t === draf.keterangan} className={cls(s.tombol, s.kiri, t === draf.keterangan && s.terpilih)} onClick={() => isiDraf({ keterangan: t })}>
                {t === draf.keterangan && <span aria-hidden="true">✓</span>}
                {t}
              </button>
            ))}
            <button type="button" className={cls(s.tombol, s.kiri)} onClick={() => buka({ n: 'tulis' })}>{draf.proyek_id ? 'Cari material atau tulis sendiri…' : 'Tulis sendiri…'}</button>
          </div>
          <FotoNota foto={draf.foto} ubah={(foto) => isiDraf({ foto })} />
        </div>
        <div className={s.kaki}>
          <p className={nanti < 0 ? s.minus : undefined}>
            {draf.dari === 'bank' ? 'Uang di laci tetap ' : 'Sisa jadi '}
            <strong>{rupiah(nanti)}</strong>
            {nanti < 0 && '. Cek lagi jumlahnya.'}
          </p>
          <button
            type="button"
            className={cls(s.tombol, s.utama)}
            disabled={!draf.keterangan}
            onClick={() =>
              kerjakan(() => simpanCatatan(draf), {
                teks: `Tersimpan: ${draf.keterangan}, ${rupiah(draf.nominal)}${masuk ? '' : `, ${namaProyek(draf.proyek_id)}`}.`,
                batal: draf.id,
              })
            }
          >
            {draf.keterangan ? 'Simpan' : masuk ? 'Pilih dulu dari mana' : 'Pilih dulu untuk apa'}
          </button>
          {pesan && kotakPesan}
        </div>
      </main>
    );
  }

  if (draf && layar.n === 'tulis') {
    return (
      <TulisSendiri
        awal={draf.keterangan}
        material={Boolean(draf.proyek_id)}
        judul={draf.jenis === 'masuk' ? 'Uang dari mana?' : 'Uang untuk apa?'}
        kembali={kembali}
        selesai={(keterangan) => {
          isiDraf({ keterangan });
          kembali();
        }}
      />
    );
  }

  if (draf && layar.n === 'tanggal') {
    const pilih = (tanggal: string) => {
      isiDraf({ tanggal });
      kembali();
    };
    const kemarin = geserHari(hariIni, -1);
    return (
      <main className={s.hp}>
        <Kepala kembali={kembali} />
        <div className={s.isi}>
          <h1 className={s.judul}>Tanggal berapa?</h1>
          <button type="button" className={cls(s.tombol, draf.tanggal === hariIni && s.terpilih)} onClick={() => pilih(hariIni)}>Hari ini</button>
          {kemarin >= buku.tanggal_mulai && (
            <button type="button" className={cls(s.tombol, draf.tanggal === kemarin && s.terpilih)} onClick={() => pilih(kemarin)}>Kemarin</button>
          )}
          <PilihTanggal awal={draf.tanggal} min={buku.tanggal_mulai} maks={hariIni} selesai={pilih} />
        </div>
      </main>
    );
  }

  // ---------- Satu baris ----------
  const terbuka = 'id' in layar ? catatan.find((c) => c.id === layar.id) : undefined;

  if (terbuka && layar.n === 'baris') {
    const c = terbuka;
    return (
      <main className={s.hp}>
        <Kepala kembali={kembali} />
        <div className={s.isi}>
          <h1 className={s.judul}>{c.keterangan}</h1>
          <dl className={s.rincian}>
            <dt>Jumlah</dt>
            <dd className={warna(c)}>{bertanda(c.jenis === 'keluar' ? -c.nominal : c.nominal)}</dd>
            <dt>Tanggal</dt>
            <dd>{sebutTanggal(c.tanggal, hariIni)}</dd>
            {c.jenis === 'keluar' && (
              <>
                <dt>Untuk</dt>
                <dd>{namaProyek(c.proyek_id)}</dd>
                <dt>Uangnya</dt>
                <dd>{c.dari === 'laci' ? 'Dari laci' : 'Dari bank'}</dd>
              </>
            )}
            {c.oleh && (
              <>
                <dt>Dicatat oleh</dt>
                <dd>{c.oleh}</dd>
              </>
            )}
          </dl>
          <FotoCatatan key={c.id} c={c} />
          {c.dicoret ? (
            <p>Baris ini sudah dicoret, jadi tidak dihitung.</p>
          ) : (
            <>
              {c.jenis === 'keluar' && (berjalan.length > 0 || c.proyek_id) && (
                <button type="button" className={s.tombol} onClick={() => buka({ n: 'pindah', id: c.id })}>Pindahkan ke yang lain</button>
              )}
              <button type="button" className={s.tombol} onClick={() => buka({ n: 'coret', id: c.id })}>Coret</button>
            </>
          )}
        </div>
      </main>
    );
  }

  if (terbuka && layar.n === 'coret') {
    return (
      <main className={s.hp}>
        <Kepala kembali={kembali} />
        <div className={s.isi}>
          <h1 className={s.judul}>Coret {terbuka.keterangan}, {rupiah(terbuka.nominal)}?</h1>
          <p>Barisnya tetap terlihat bergaris, tetapi tidak dihitung lagi.</p>
          <p>Sisa uang jadi <strong>{rupiah(saldo - dampakLaci(terbuka))}</strong></p>
          <button type="button" className={cls(s.tombol, s.keluar)} onClick={() => kerjakan(() => coretCatatan(terbuka.id), { teks: `${terbuka.keterangan} sudah dicoret.` })}>
            Ya, coret
          </button>
          <button type="button" className={s.tombol} onClick={kembali}>Tidak jadi</button>
          {kotakPesan}
        </div>
      </main>
    );
  }

  if (terbuka && layar.n === 'pindah') {
    const pindah = (id: string | null) =>
      kerjakan(() => pindahkanCatatan(terbuka.id, id), { teks: `${terbuka.keterangan} dipindahkan ke ${namaProyek(id)}.` });
    return (
      <main className={s.hp}>
        <Kepala kembali={kembali} />
        <div className={s.isi}>
          <h1 className={s.judul}>{terbuka.keterangan}, {rupiah(terbuka.nominal)} pindah ke:</h1>
          <div className={s.pilihan}>
            {terbuka.proyek_id && <button type="button" className={s.tombol} onClick={() => pindah(null)}>Harian</button>}
            {berjalan.filter((p) => p.id !== terbuka.proyek_id).map((p) => (
              <button key={p.id} type="button" className={s.tombol} onClick={() => pindah(p.id)}>{p.nama}</button>
            ))}
          </div>
          {kotakPesan}
        </div>
      </main>
    );
  }

  // ---------- Hitung uang di laci ----------
  if (layar.n === 'hitung') {
    return (
      <main className={s.hp}>
        <Kepala kembali={kembali} />
        <div className={s.isi}>
          <h1 className={s.judul}>Berapa uang di laci?</h1>
          <PapanAngka nilai={fisik} ubah={setFisik} />
        </div>
        <div className={s.kaki}>
          <button type="button" className={cls(s.tombol, s.utama)} onClick={() => buka({ n: 'hasil' })}>Cocokkan</button>
        </div>
      </main>
    );
  }

  if (layar.n === 'hasil') {
    const beda = fisik - saldo;
    const simpan = (p: Pesan) => kerjakan(() => simpanHitung(idHitung.current, hariIni, saldo, fisik), p);
    return (
      <main className={s.hp}>
        <Kepala kembali={kembali} />
        <div className={s.isi}>
          <h1 className={s.judul}>{beda === 0 ? 'Cocok' : `${beda < 0 ? 'Kurang' : 'Lebih'} ${rupiah(Math.abs(beda))} dari catatan`}</h1>
          <dl className={s.rincian}>
            <dt>Di laci</dt>
            <dd>{rupiah(fisik)}</dd>
            <dt>Di catatan</dt>
            <dd>{rupiah(saldo)}</dd>
          </dl>
          {beda === 0 ? (
            <button type="button" className={cls(s.tombol, s.utama)} onClick={() => simpan({ teks: '✓ Uang di laci cocok dengan catatan.' })}>Selesai</button>
          ) : (
            <>
              <p>Mungkin ada yang belum dicatat hari ini.</p>
              <button type="button" className={cls(s.tombol, s.utama)} onClick={keAwal}>Lihat catatan</button>
              <button type="button" className={s.tombol} onClick={kembali}>Hitung lagi</button>
              <button type="button" className={s.tombol} onClick={() => simpan({ teks: `${beda < 0 ? 'Kurang' : 'Lebih'} ${rupiah(Math.abs(beda))} sudah dicatat. Sisa uang ikut isi laci.` })}>
                Tidak ketemu, catat {beda < 0 ? 'kurangnya' : 'lebihnya'}
              </button>
            </>
          )}
          {kotakPesan}
        </div>
      </main>
    );
  }

  // ---------- Buku ----------
  const bulanIni = hariIni.slice(0, 7);
  const bulan = bulanDipilih ?? bulanIni;
  const hal = halamanBulan(buku, catatan, bulan);
  const adaSebelum = bulan > buku.tanggal_mulai.slice(0, 7);
  const sudahHitung = hitung.some((h) => h.tanggal === hariIni);
  const tampilSaldo = bulan === bulanIni ? saldo : hal.saldoAkhir;
  const singkat = (b: string) => tanggalPendek(`${b}-01`).slice(2);

  return (
    <DenganKop>
      <div className={s.isi}>
        <div className={s.bulan}>
          <button type="button" className={s.tombol} disabled={!adaSebelum} onClick={() => setBulan(geserBulan(bulan, -1))}>‹ {singkat(geserBulan(bulan, -1))}</button>
          <h1>{namaBulan(bulan)}</h1>
          <button type="button" className={s.tombol} disabled={bulan >= bulanIni} onClick={() => setBulan(geserBulan(bulan, 1))}>{singkat(geserBulan(bulan, 1))} ›</button>
        </div>
        <div className={s.sisa}>
          <span>{bulan === bulanIni ? 'Sisa uang' : `Sisa uang akhir ${namaBulan(bulan)}`}</span>
          <strong className={cls(s.saldo, tampilSaldo < 0 && s.minus)}>{rupiah(tampilSaldo)}</strong>
          <BarisSinkron />
        </div>
        <PilihanBuku isi={isi} />
        {kotakPesan}
        {bulan === bulanIni && (
          <button
            type="button"
            className={s.tombol}
            onClick={mulaiHitung}
          >
            Hitung uang di laci
          </button>
        )}
        {bulan === bulanIni && sudahHitung && <p>✓ Uang di laci sudah dihitung hari ini.</p>}
        <div className={s.halaman}>
          {hal.baris.length === 0 && <p className={s.kosong}>Belum ada catatan di bulan ini.</p>}
          {[...hal.baris].reverse().map(({ catatan: c }) => (
            <button key={c.id} type="button" className={cls(s.baris, Boolean(c.dicoret) && s.dicoret)} onClick={() => buka({ n: 'baris', id: c.id })}>
              <b>{c.keterangan}</b>
              <span className={cls(s.nominal, warna(c))}>{bertanda(c.jenis === 'keluar' ? -c.nominal : c.nominal)}</span>
              <small>
                {tanggalPendek(c.tanggal)}
                {c.jenis === 'keluar' && ` · ${namaProyek(c.proyek_id)}`}
                {c.dari === 'bank' && ' · dari bank'}
                {c.dicoret && ' · dicoret'}
              </small>
            </button>
          ))}
        </div>
        {perPerangkat && (
          <button
            type="button"
            className={cls(s.tombol, s.polos)}
            onClick={async () => {
              try {
                const h = await kirimSalinan(isi);
                if (h !== 'batal') setPesan({ teks: h === 'dibagikan' ? 'Salinan buku sudah dibagikan.' : 'Salinan buku tersimpan di folder Unduhan HP ini. Kirim berkasnya ke Fariz.' });
              } catch {
                setPesan({ teks: 'Salinan belum bisa dibuat. Coba sekali lagi.' });
              }
              window.scrollTo(0, 0);
            }}
          >
            Kirim salinan ke Fariz
          </button>
        )}
      </div>
      <div className={s.kaki}>
        <button type="button" className={cls(s.tombol, s.utama)} onClick={() => mulaiCatat('keluar')}>− Uang keluar</button>
        <button type="button" className={s.tombol} onClick={() => mulaiCatat('masuk')}>+ Uang masuk</button>
      </div>
    </DenganKop>
  );
}

function warna(c: Catatan): string | undefined {
  if (c.dicoret) return undefined;
  return c.jenis === 'keluar' || c.nominal < 0 ? s.minus : s.plus;
}

function TulisSendiri({ awal, judul, material, kembali, selesai }: { awal: string; judul: string; material: boolean; kembali: () => void; selesai: (t: string) => void }) {
  const [teks, setTeks] = useState(awal);
  const [daftar, setDaftar] = useState<string[]>([]);
  useEffect(() => {
    if (material) void namaMaterial().then(setDaftar, () => undefined);
  }, [material]);
  const bersih = teks.trim().replace(/\s+/g, ' ');
  const cocok = bersih ? cariMaterial(daftar, bersih).filter((n) => n !== bersih) : [];
  return (
    <main className={s.hp}>
      <Kepala kembali={kembali} />
      <form
        className={s.isi}
        onSubmit={(e) => {
          e.preventDefault();
          if (bersih) selesai(bersih);
        }}
      >
        <label className={s.isian}>
          <span className={s.judul}>{judul}</span>
          <input value={teks} onChange={(e) => setTeks(e.target.value)} maxLength={80} autoFocus autoComplete="off" enterKeyHint="done" />
        </label>
        <button type="submit" className={cls(s.tombol, s.utama)} disabled={!bersih}>Pakai tulisan ini</button>
        {cocok.length > 0 && (
          <>
            <p>atau pilih material:</p>
            <div className={s.pilihan}>
              {cocok.map((n) => (
                <button key={n} type="button" className={cls(s.tombol, s.kiri)} onClick={() => selesai(n.slice(0, 80))}>{n}</button>
              ))}
            </div>
          </>
        )}
      </form>
    </main>
  );
}

function PilihTanggal({ awal, min, maks, selesai }: { awal: string; min: string; maks: string; selesai: (t: string) => void }) {
  const [t, setT] = useState(awal);
  const boleh = t >= min && t <= maks;
  return (
    <>
      <label className={s.isian}>
        Tanggal lain
        <input type="date" value={t} min={min} max={maks} onChange={(e) => setT(e.target.value)} />
      </label>
      {t !== '' && !boleh && <p role="alert">Pilih tanggal antara {sebutTanggal(min, '')} dan hari ini.</p>}
      <button type="button" className={cls(s.tombol, s.utama)} disabled={!boleh} onClick={() => selesai(t)}>Pakai tanggal ini</button>
    </>
  );
}

function FotoNota({ foto, ubah }: { foto: string | null; ubah: (f: string | null) => void }) {
  const [gagal, setGagal] = useState(false);
  return (
    <>
      {foto && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={s.foto} src={foto} alt="Nota yang difoto" />
      )}
      <label className={cls(s.tombol, s.kiri)}>
        {foto ? 'Foto ulang nota' : 'Foto nota (boleh dilewati)'}
        <input
          className={s.berkas}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              ubah(await kecilkanFoto(f));
              setGagal(false);
            } catch {
              setGagal(true);
            }
          }}
        />
      </label>
      {gagal && <p role="alert">Fotonya tidak terbaca. Coba foto lagi, atau lewati saja.</p>}
    </>
  );
}
