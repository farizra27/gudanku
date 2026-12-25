'use client';

import React, { useState } from 'react';
import { perbaruiAcuan } from '@/lib/kasku/acuan';
import { masukkanSalinan, simpanBuku, simpanNilaiProyek } from '@/lib/kasku/db';
import { kirimSalinan, unduh } from '@/lib/kasku/berkas';
import { buildXlsx, type XCell } from '@/lib/rab/xlsxWriter';
import {
  angka, bacaSalinan, geserBulan, halamanBulan, namaBulan, persen, rekapProyek, rupiah, tanggalLokal, tanggalPendek, titik, totalHarian,
  type Buku, type Catatan, type IsiBuku, type Proyek,
} from '@/lib/kasku/hitung';
import { useIsiBuku, useServiceWorker } from './useKasKu';
import { Kop } from './Kerangka';
import { BarisSinkron, FotoCatatan, PilihanBuku, useMenungguBuku, useSinkron } from './Sinkron';
import s from './kasku.module.css';

const cls = (...x: (string | false | undefined)[]) => x.filter(Boolean).join(' ');

/** Angka satu baris halaman buku per kolom. Selisih masuk ke kolom sesuai arahnya. */
function kolom(c: Catatan) {
  const n = Math.abs(c.nominal);
  return {
    masuk: c.jenis === 'masuk' || (c.jenis === 'selisih' && c.nominal > 0) ? n : 0,
    keluar: (c.jenis === 'keluar' && c.dari === 'laci') || (c.jenis === 'selisih' && c.nominal < 0) ? n : 0,
    bank: c.jenis === 'keluar' && c.dari === 'bank' ? n : 0,
  };
}

export function PendampingApp() {
  useServiceWorker();
  const { isi, gagal } = useIsiBuku();
  const { keadaan } = useSinkron();
  const menunggu = useMenungguBuku();
  const [kabar, setKabar] = useState('');
  const [bulan, setBulan] = useState(() => tanggalLokal().slice(0, 7));
  const [sunting, setSunting] = useState<Proyek | null>(null);

  if (gagal) return <main className={s.lebar}><p>Data di browser ini tidak bisa dibaca. Tutup tab lain, lalu muat ulang.</p></main>;
  if (!isi) return <main className={s.lebar} aria-busy="true" />;

  const masukkan = async (f: File) => {
    try {
      const n = await masukkanSalinan(bacaSalinan(await f.text()));
      void perbaruiAcuan(); // salinan bisa membawa nama proyek yang lama
      setKabar(`Salinan digabungkan. ${n} catatan baru.`);
    } catch (e) {
      setKabar(e instanceof Error ? e.message : 'Salinan tidak bisa dibaca.');
    }
  };

  return (
    <>
    <Kop />
    <main className={s.lebar}>
      <header className={cls(s.deret, s.antara, s.tanpaCetak)}>
        <div>
          <h1>Pendamping</h1>
          <BarisSinkron />
        </div>
        <div className={s.deret}>
          <label className={cls(s.tombol, s.utama)}>
            Masukkan salinan
            <input
              className={s.berkas}
              type="file"
              accept=".txt,.json,text/plain,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void masukkan(f);
              }}
            />
          </label>
          <button
            type="button"
            className={s.tombol}
            onClick={() =>
              kirimSalinan(isi)
                .then((h) => h !== 'batal' && setKabar(h === 'dibagikan' ? 'Salinan dibagikan.' : 'Salinan diunduh.'))
                .catch(() => setKabar('Salinan belum bisa dibuat.'))
            }
          >
            Kirim salinan
          </button>
        </div>
      </header>
      {kabar && <p className={cls(s.kabar, s.tanpaCetak)} role="status">{kabar}</p>}
      <PilihanBuku isi={isi} />

      <section className={s.tanpaCetak}>
        <div className={cls(s.deret, s.antara)}>
          <h2>Keuntungan per proyek</h2>
          <button
            type="button"
            className={s.tombol}
            onClick={async () => setKabar((await perbaruiAcuan()) ? 'Nama proyek dan material sudah yang terbaru.' : 'Nama proyek belum bisa diambil. Periksa internet dan login GudanKu, lalu coba lagi.')}
          >
            Perbarui nama
          </button>
        </div>
        <p>Nama proyek diambil dari GudanKu, RaB.Ku, dan UpahKu. Proyek baru dibuat di sana.</p>
        {sunting && (
          <FormProyek
            key={sunting.id}
            awal={sunting}
            tutup={() => setSunting(null)}
          />
        )}
        <TabelProyek isi={isi} sunting={setSunting} />
      </section>

      {isi.buku ? (
        <>
          <HalamanBuku isi={isi} buku={isi.buku} bulan={bulan} setBulan={setBulan} />
          <SelisihLaci isi={isi} />
          <PengaturanBuku key={isi.buku.diubah} buku={isi.buku} catatan={isi.catatan} selesai={setKabar} />
        </>
      ) : (
        <section>
          {menunggu ?? (
            <>
              <h2>{keadaan === 'siap' ? 'Buku kas bersama belum dimulai' : 'Buku kas di perangkat ini belum dimulai'}</h2>
              <p>Owner dan Admin bisa mencatat langsung, dengan fitur yang sama seperti Staff KasKu.</p>
              <div className={s.deret}>
                <a className={cls(s.tombol, s.utama)} href="/kasku">Mulai mencatat</a>
              </div>
              {keadaan !== 'siap' && <p>Ingin melihat catatan Staff KasKu? Jangan mulai buku baru. Minta salinannya, lalu tekan “Masukkan salinan”.</p>}
            </>
          )}
        </section>
      )}
    </main>
    </>
  );
}

function TabelProyek({ isi, sunting }: { isi: IsiBuku; sunting: (p: Proyek) => void }) {
  const baris = [...isi.proyek]
    .sort((a, b) => a.status.localeCompare(b.status) || a.nama.localeCompare(b.nama, 'id'))
    .map((p) => ({ p, r: rekapProyek(p, isi.catatan) }))
    .filter(({ p, r }) => !p.hilang || r.biaya > 0 || p.nilai_kontrak > 0);
  const berkontrak = baris.filter((b) => b.p.nilai_kontrak > 0);
  const untung = berkontrak.reduce((t, b) => t + b.r.keuntungan, 0);
  const harian = totalHarian(isi.catatan);
  const tanpaKontrak = baris.length - berkontrak.length;
  if (baris.length === 0) return <p>Belum ada proyek di GudanKu atau RaB.Ku.</p>;
  return (
    <div className={s.gulir}>
      <table className={s.tabel}>
        <thead>
          <tr>
            <th>Proyek</th>
            <th className={s.kanan}>Nilai kontrak</th>
            <th className={s.kanan}>Biaya</th>
            <th className={s.kanan}>Keuntungan</th>
            <th className={s.kanan}>Margin</th>
            <th className={s.kanan}>Sudah diterima</th>
            <th className={s.kanan}>Belum diterima</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {baris.map(({ p, r }) => (
            <tr key={p.id}>
              <td>
                {p.nama} <span className={cls(s.label, p.status === 'berjalan' ? s.sementara : s.final)}>{p.status === 'berjalan' ? 'sementara' : 'final'}</span>
                {p.hilang && <> <span className={s.label}>tidak ada lagi di GudanKu</span></>}
              </td>
              <td className={s.kanan}>{r.margin === null ? 'Belum diisi' : rupiah(p.nilai_kontrak)}</td>
              <td className={s.kanan}>{rupiah(r.biaya)}</td>
              <td className={cls(s.kanan, r.margin !== null && r.keuntungan < 0 && s.minus)}>{r.margin === null ? '' : rupiah(r.keuntungan)}</td>
              <td className={cls(s.kanan, r.margin !== null && r.margin < 0 && s.minus)}>{r.margin === null ? '' : persen(r.margin)}</td>
              <td className={s.kanan}>{rupiah(p.diterima_klien)}</td>
              <td className={s.kanan}>{r.margin === null ? '' : rupiah(r.belumDiterima)}</td>
              <td className={s.kanan}>
                <button type="button" className={s.tombol} onClick={() => sunting(p)}>Ubah</button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>Keuntungan semua proyek{tanpaKontrak > 0 && ` (${tanpaKontrak} proyek tanpa nilai kontrak tidak dihitung)`}</td>
            <td className={s.kanan}>{rupiah(untung)}</td>
            <td colSpan={4} />
          </tr>
          <tr>
            <td colSpan={3}>Pengeluaran harian sejak buku dimulai</td>
            <td className={s.kanan}>{rupiah(-harian)}</td>
            <td colSpan={4} />
          </tr>
          <tr>
            <td colSpan={3}>Sisa keuntungan setelah harian</td>
            <td className={cls(s.kanan, untung - harian < 0 && s.minus)}>{rupiah(untung - harian)}</td>
            <td colSpan={4} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function IsianUang({ label, nilai, ubah }: { label: string; nilai: number; ubah: (n: number) => void }) {
  return (
    <label className={s.isian}>
      {label}
      <input inputMode="numeric" value={nilai ? titik(nilai) : ''} placeholder="0" onChange={(e) => ubah(angka(e.target.value))} />
    </label>
  );
}

function FormProyek({ awal, tutup }: { awal: Proyek; tutup: () => void }) {
  const [nilai, setNilai] = useState(awal.nilai_kontrak);
  const [terima, setTerima] = useState(awal.diterima_klien);
  const [status, setStatus] = useState<Proyek['status']>(awal.status);
  const [salah, setSalah] = useState('');
  return (
    <form
      className={s.formulir}
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await simpanNilaiProyek(awal.id, { nilai_kontrak: nilai, diterima_klien: terima, status });
          tutup();
        } catch {
          setSalah('Belum tersimpan. Coba lagi.');
        }
      }}
    >
      <strong>{awal.nama}</strong>
      <IsianUang label="Nilai kontrak (termasuk tambahan)" nilai={nilai} ubah={setNilai} />
      <IsianUang label="Sudah diterima dari klien" nilai={terima} ubah={setTerima} />
      <label className={s.isian}>
        Status
        <select value={status} onChange={(e) => setStatus(e.target.value as Proyek['status'])}>
          <option value="berjalan">Berjalan</option>
          <option value="ditutup">Ditutup</option>
        </select>
      </label>
      <div className={s.deret}>
        <button type="submit" className={cls(s.tombol, s.utama)}>Simpan proyek</button>
        <button type="button" className={s.tombol} onClick={tutup}>Batal</button>
      </div>
      {salah && <p role="alert" className={s.minus}>{salah}</p>}
    </form>
  );
}

function HalamanBuku({ isi, buku, bulan, setBulan }: { isi: IsiBuku; buku: Buku; bulan: string; setBulan: (b: string) => void }) {
  const h = halamanBulan(buku, isi.catatan, bulan);
  const nama = (c: Catatan) => (c.jenis !== 'keluar' ? '' : c.proyek_id ? isi.proyek.find((p) => p.id === c.proyek_id)?.nama ?? 'Proyek' : 'Harian');
  const jumlah = h.baris.reduce(
    (t, { catatan: c }) => {
      if (c.dicoret) return t;
      const k = kolom(c);
      return { masuk: t.masuk + k.masuk, keluar: t.keluar + k.keluar, bank: t.bank + k.bank };
    },
    { masuk: 0, keluar: 0, bank: 0 }
  );
  const uang = (n: number) => (n ? titik(n) : '');
  const sisa = (n: number) => (n < 0 ? `−${titik(n)}` : titik(n));

  const excel = () => {
    const u = (n: number, tebal = false): XCell => ({ v: n || null, s: tebal ? 'plainMoneyBold' : 'plainMoney' });
    const kepala = (x: string[]): XCell[] => x.map((v) => ({ v, s: 'header' }));
    const sheetBuku = [
      [{ v: `Buku kas ${namaBulan(bulan)}`, s: 'title' as const }],
      kepala(['Tanggal', 'Keterangan', 'Untuk', 'Masuk', 'Keluar', 'Dari bank', 'Sisa', 'Catatan']),
      [{ v: '' }, { v: 'Sisa bulan lalu' }, { v: '' }, { v: null }, { v: null }, { v: null }, { v: h.saldoAwal, s: 'plainMoney' as const }],
      ...h.baris.map(({ catatan: c, saldo }): XCell[] => {
        const k = kolom(c);
        return [{ v: c.tanggal }, { v: c.keterangan }, { v: nama(c) }, u(k.masuk), u(k.keluar), u(k.bank), { v: saldo, s: 'plainMoney' }, { v: c.dicoret ? 'Dicoret, tidak dihitung' : '' }];
      }),
      [{ v: '' }, { v: 'Jumlah', s: 'bold' as const }, { v: '' }, u(jumlah.masuk, true), u(jumlah.keluar, true), u(jumlah.bank, true), { v: h.saldoAkhir, s: 'plainMoneyBold' as const }],
    ];
    const sheetProyek = [
      kepala(['Proyek', 'Status', 'Nilai kontrak', 'Biaya', 'Keuntungan', 'Margin (%)', 'Sudah diterima', 'Belum diterima']),
      ...isi.proyek.map((p): XCell[] => {
        const r = rekapProyek(p, isi.catatan);
        const ada = r.margin !== null;
        return [
          { v: p.nama }, { v: p.status === 'berjalan' ? 'Sementara' : 'Final' }, { v: ada ? p.nilai_kontrak : null, s: 'plainMoney' }, { v: r.biaya, s: 'plainMoney' },
          { v: ada ? r.keuntungan : null, s: 'plainMoney' }, { v: r.margin === null ? null : Math.round(r.margin * 10) / 10, s: 'num' },
          { v: p.diterima_klien, s: 'plainMoney' }, { v: ada ? r.belumDiterima : null, s: 'plainMoney' },
        ];
      }),
    ];
    unduh(
      buildXlsx([
        { name: namaBulan(bulan), rows: sheetBuku, colWidths: [13, 32, 22, 15, 15, 15, 16, 24] },
        { name: 'Per proyek', rows: sheetProyek, colWidths: [28, 12, 18, 18, 18, 12, 18, 18] },
      ]),
      `buku-kas-${bulan}.xlsx`
    );
  };

  return (
    <section className={s.lembar}>
      <div className={cls(s.deret, s.antara, s.tanpaCetak)}>
        <div className={s.deret}>
          <button type="button" className={s.tombol} disabled={bulan <= buku.tanggal_mulai.slice(0, 7)} onClick={() => setBulan(geserBulan(bulan, -1))}>‹ Sebelumnya</button>
          <h2>{namaBulan(bulan)}</h2>
          <button type="button" className={s.tombol} disabled={bulan >= tanggalLokal().slice(0, 7)} onClick={() => setBulan(geserBulan(bulan, 1))}>Berikutnya ›</button>
        </div>
        <div className={s.deret}>
          <button type="button" className={s.tombol} onClick={() => window.print()}>Cetak atau simpan PDF</button>
          <button type="button" className={s.tombol} onClick={excel}>Unduh Excel</button>
        </div>
      </div>
      <h2 className={s.hanyaCetak}>Buku kas {namaBulan(bulan)}</h2>
      <div className={s.gulir}>
        <table className={s.tabel}>
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Keterangan</th>
              <th>Untuk</th>
              <th className={s.kanan}>Masuk</th>
              <th className={s.kanan}>Keluar</th>
              <th className={s.kanan}>Dari bank</th>
              <th className={s.kanan}>Sisa</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td />
              <td colSpan={5}>{bulan === buku.tanggal_mulai.slice(0, 7) ? 'Uang awal buku' : 'Sisa bulan lalu'}</td>
              <td className={s.kanan}>{sisa(h.saldoAwal)}</td>
            </tr>
            {h.baris.map(({ catatan: c, saldo }) => {
              const k = kolom(c);
              return (
                <tr key={c.id} className={c.dicoret ? s.coret : undefined}>
                  <td>{tanggalPendek(c.tanggal)}</td>
                  <td>
                    {c.keterangan}
                    {(c.foto || c.ada_foto) && <NotaTabel c={c} />}
                  </td>
                  <td>{nama(c)}</td>
                  <td className={s.kanan}>{uang(k.masuk)}</td>
                  <td className={s.kanan}>{uang(k.keluar)}</td>
                  <td className={s.kanan}>{uang(k.bank)}</td>
                  <td className={s.kanan}>{c.dicoret ? '' : sisa(saldo)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <td colSpan={2}>Jumlah</td>
              <td className={s.kanan}>{titik(jumlah.masuk)}</td>
              <td className={s.kanan}>{titik(jumlah.keluar)}</td>
              <td className={s.kanan}>{titik(jumlah.bank)}</td>
              <td className={s.kanan}>{sisa(h.saldoAkhir)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p>Pengeluaran harian bulan ini: {rupiah(totalHarian(isi.catatan, bulan))}. Baris bergaris sudah dicoret dan tidak dihitung.</p>
    </section>
  );
}

function SelisihLaci({ isi }: { isi: IsiBuku }) {
  const daftar = [...isi.hitung].sort((a, b) => b.dibuat.localeCompare(a.dibuat)).slice(0, 31);
  return (
    <section className={s.tanpaCetak}>
      <h2>Hitung uang di laci</h2>
      {daftar.length === 0 ? (
        <p>Uang di laci belum pernah dihitung lewat aplikasi.</p>
      ) : (
        <div className={s.gulir}>
          <table className={s.tabel}>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th className={s.kanan}>Di catatan</th>
                <th className={s.kanan}>Di laci</th>
                <th className={s.kanan}>Selisih</th>
              </tr>
            </thead>
            <tbody>
              {daftar.map((h) => (
                <tr key={h.id}>
                  <td>{tanggalPendek(h.tanggal)} {h.tanggal.slice(0, 4)}</td>
                  <td className={s.kanan}>{rupiah(h.saldo_buku)}</td>
                  <td className={s.kanan}>{rupiah(h.uang_fisik)}</td>
                  <td className={cls(s.kanan, h.selisih < 0 && s.minus)}>{h.selisih === 0 ? 'Cocok' : rupiah(h.selisih)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function PengaturanBuku({ buku, catatan, selesai }: { buku: Buku; catatan: Catatan[]; selesai: (t: string) => void }) {
  const [saldo, setSaldo] = useState(buku.saldo_awal);
  const [mulai, setMulai] = useState(buku.tanggal_mulai);
  const terlama = catatan.reduce((t, c) => (c.tanggal < t ? c.tanggal : t), tanggalLokal());
  const boleh = mulai !== '' && mulai <= terlama;
  return (
    <section className={s.tanpaCetak}>
      <h2>Awal buku</h2>
      <form
        className={s.formulir}
        onSubmit={(e) => {
          e.preventDefault();
          if (!boleh) return;
          simpanBuku({ ...buku, saldo_awal: saldo, tanggal_mulai: mulai }).then(
            () => selesai('Awal buku diubah. Sisa uang dihitung ulang.'),
            () => selesai('Belum tersimpan. Coba lagi.')
          );
        }}
      >
        <IsianUang label="Uang di laci saat buku dimulai" nilai={saldo} ubah={setSaldo} />
        <label className={s.isian}>
          Buku dimulai tanggal
          <input type="date" value={mulai} max={terlama} onChange={(e) => setMulai(e.target.value)} />
        </label>
        <button type="submit" className={s.tombol} disabled={!boleh || (saldo === buku.saldo_awal && mulai === buku.tanggal_mulai)}>Ubah awal buku</button>
      </form>
    </section>
  );
}

/** Foto baru diambil saat dibuka, supaya halaman sebulan tidak mengunduh semua nota. */
function NotaTabel({ c }: { c: Catatan }) {
  const [buka, setBuka] = useState(false);
  return (
    <details className={s.tanpaCetak} onToggle={(e) => setBuka(e.currentTarget.open)}>
      <summary>Lihat nota</summary>
      {buka && <FotoCatatan c={c} />}
    </details>
  );
}
