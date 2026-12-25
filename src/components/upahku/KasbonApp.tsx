'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { batalCoretKasbon, bacaAbsen, bacaBayar, bacaKasbon, bacaKeahlian, bacaPencatat, bacaTambahan, bacaTarif, bacaTukang, catatKasbon, coretKasbon, type BarisKasbon } from '@/lib/upahku/data';
import { rupiah, teksPeriode, tgl, titik } from '@/lib/upahku/format';
import { hariIniWita, hitungUpah, periodeGajian, sisaKasbon, type Periode } from '@/lib/upahku/hitung';
import { bagiKasbon, bukuKasbon, catatanTerakhir, jumlahKasbon, type BagiKasbon, type BarisBuku, type PotonganKasbon } from '@/lib/upahku/kasbon';
import type { Pecahan } from '@/lib/upahku/uang';
import { Chip, Isian, IsianNominal, Layar, PanelRincian, PitaPorsi, TitikWarna, Tombol, UangKertas, angka, useKabar } from './desain';
import { PesanMuat } from './Pesan';
import { useMuat } from './useMuat';

const PECAHAN_CEPAT: Pecahan[] = [100_000, 50_000, 20_000, 10_000];
const CATATAN_TAMPIL = 8;

interface Orang extends BagiKasbon {
  id: string;
  nama: string;
  aktif: boolean;
  keahlian: string;
  upah: number;
  /** Ada sesi yang tarifnya belum diisi, jadi upahnya belum lengkap */
  tanpaTarif: boolean;
  sudahDibayar: boolean;
}

interface IsiForm {
  tukangId: string;
  nominal: number;
  keterangan: string;
}
const FORM_KOSONG: IsiForm = { tukangId: '', nominal: 0, keterangan: '' };

/** Tahun hanya ditulis bila bukan tahun ini */
const singkat = (teks: string, hariIni: string) => teks.replace(new RegExp(` ${hariIni.slice(0, 4)}$`), '');

async function ambil() {
  const hariIni = hariIniWita();
  const periode = periodeGajian(hariIni);
  const [tukang, keahlian, kasbon, bayar, pencatat, tarif, absen, tambahan] = await Promise.all([
    bacaTukang(), bacaKeahlian(), bacaKasbon(), bacaBayar(), bacaPencatat(), bacaTarif(), bacaAbsen(periode), bacaTambahan(periode),
  ]);
  const namaKeahlian = new Map(keahlian.map((k) => [k.id, k.nama]));
  const orang = tukang
    .map((t): Orang => {
      const h = hitungUpah({ tukangId: t.id, periode, absen, tarif, tambahan });
      const sudahDibayar = bayar.some((b) => b.tukang_id === t.id && b.periode.mulai === periode.mulai);
      return {
        id: t.id,
        nama: t.nama,
        aktif: t.aktif,
        keahlian: t.keahlian.map((k) => namaKeahlian.get(k)).filter(Boolean).join(', ') || 'Keahlian belum diisi',
        upah: h.upahPenuh,
        tanpaTarif: h.tanpaTarif.length > 0,
        sudahDibayar,
        ...bagiKasbon(sisaKasbon(t.id, kasbon, bayar), { upah: h.upahPenuh, sudahDibayar }),
      };
    })
    .sort((a, b) => b.sisa - a.sisa);
  return { hariIni, periode, orang, kasbon, bayar, pencatat };
}
type Data = Awaited<ReturnType<typeof ambil>>;

export function KasbonApp() {
  const { data, galat, muat } = useMuat(ambil);
  const { kabar, beri } = useKabar();
  const [form, setForm] = useState<IsiForm>(FORM_KOSONG);
  const [salah, setSalah] = useState<SalahForm>({});
  const [sibuk, setSibuk] = useState(false);
  const kirim = useRef(false);
  /** null = tertutup, 'form' = beri kasbon, selain itu id tukang yang dilihat */
  const [panel, setPanel] = useState<string | null>(null);

  if (!data) {
    return (
      <Layar judul="Kasbon">
        <PesanMuat galat={galat} ulang={() => void muat()} berkas="migration_upahku2.sql" />
      </Layar>
    );
  }

  const { orang, periode, hariIni } = data;
  const punya = orang.filter((o) => o.sisa > 0);
  const bebas = orang.filter((o) => o.sisa <= 0 && o.aktif);
  const jumlah = jumlahKasbon(orang);
  const dilihat = orang.find((o) => o.id === panel);
  const gajian = singkat(tgl(periode.selesai), hariIni);

  const ubah = (x: Partial<IsiForm>) => {
    setForm((f) => ({ ...f, ...x }));
    setSalah({});
  };
  const bukaForm = (tukangId: string) => {
    setForm((f) => (f.tukangId === tukangId ? f : { ...FORM_KOSONG, tukangId }));
    setSalah({});
    setPanel('form');
  };

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (kirim.current) return;
    const o = orang.find((x) => x.id === form.tukangId);
    if (!o || !form.nominal) return setSalah({ tukang: o ? undefined : 'Pilih tukangnya dulu.', nominal: form.nominal ? undefined : 'Isi nominalnya dulu.' });
    kirim.current = true;
    setSibuk(true);
    setSalah({});
    try {
      await catatKasbon({ tukang_id: o.id, tanggal: hariIniWita(), nominal: form.nominal, keterangan: form.keterangan.trim() }, o.sisa);
      setForm(FORM_KOSONG);
      setPanel((p) => (p === 'form' ? null : p));
      beri(`Kasbon ${rupiah(form.nominal)} untuk ${o.nama} tersimpan`);
    } catch (x) {
      setSalah({ umum: (x as Error).message });
    }
    // Juga sesudah gagal: isian tetap ada, tetapi sisanya bisa sudah berubah oleh owner lain
    await muat();
    kirim.current = false;
    setSibuk(false);
  };

  const formulir = { orang: orang.filter((o) => o.aktif), berjalan: hariIni <= periode.selesai, form, ubah, salah };

  return (
    <Layar judul="Kasbon" buka={panel !== null}>
      {galat && (
        <p className="err" role="alert">
          {galat.message} Angka di bawah mungkin bukan yang terbaru.
        </p>
      )}
      <div className="kas">
        <form className="kartu fk lebarsaja" aria-label="Beri kasbon" onSubmit={simpan} noValidate>
          <h2>Beri kasbon</h2>
          <IsiFormulir {...formulir} />
          <Tombol utama type="submit" disabled={sibuk} style={{ minHeight: 50 }}>
            {sibuk ? 'Menyimpan...' : 'Simpan kasbon'}
          </Tombol>
        </form>

        <section className="kartu sal tgh" aria-label="Ringkasan kasbon">
          {jumlah.orang > 0 ? (
            <>
              <p>Uang yang masih dipinjam {jumlah.orang} tukang</p>
              <p className="raja n" style={{ marginTop: 8 }}>{rupiah(jumlah.sisa)}</p>
              <PitaPorsi isi={[{ jenis: 'kasbon', nilai: jumlah.potong }, { jenis: 'masalah', nilai: jumlah.terbawa }]} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 28px' }}>
                {jumlah.potong > 0 && <Porsi jenis="kasbon" nilai={jumlah.potong} teks={`dipotong di gajian ${gajian}`} />}
                {jumlah.terbawa > 0 && <Porsi jenis="masalah" nilai={jumlah.terbawa} teks="terbawa ke gajian berikutnya" />}
              </div>
            </>
          ) : (
            <>
              <p>Uang yang masih dipinjam</p>
              <p className="raja n" style={{ marginTop: 8 }}>{rupiah(0)}</p>
              <p className="rd" style={{ marginTop: 10 }}>Tidak ada tukang yang punya kasbon.</p>
            </>
          )}
        </section>

        {punya.length > 0 && (
          // Kolom tengah menyempit saat menjadi tiga kolom, jadi banyaknya kartu sebaris mengikuti ruangnya
          <div className="utg tgh" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))' }}>
            {punya.map((o) => (
              <KartuKasbon key={o.id} orang={o} berjalan={formulir.berjalan} pilih={() => setPanel(o.id)} />
            ))}
          </div>
        )}

        {bebas.length > 0 && (
          <div className="tgh">
            <h3 style={{ marginBottom: 10 }}>Tidak punya kasbon</h3>
            <div className="bbs">
              {bebas.map((o) => (
                <Tombol key={o.id} onClick={() => setPanel(o.id)}>
                  {o.nama}
                </Tombol>
              ))}
            </div>
          </div>
        )}

        <CatatanTerakhir data={data} />
      </div>

      <div className="lengket sempitsaja">
        <Tombol utama onClick={() => bukaForm(form.tukangId)}>
          <Plus size={18} aria-hidden="true" /> Beri kasbon
        </Tombol>
      </div>

      {panel === 'form' && (
        <PanelRincian
          judul="Beri kasbon"
          tutup={() => setPanel(null)}
          kaki={
            <Tombol utama type="submit" form="form-kasbon" disabled={sibuk}>
              {sibuk ? 'Menyimpan...' : 'Simpan kasbon'}
            </Tombol>
          }
        >
          <form id="form-kasbon" className="fk" onSubmit={simpan} noValidate>
            <IsiFormulir {...formulir} />
          </form>
        </PanelRincian>
      )}
      {dilihat && (
        <PanelRincian judul={dilihat.nama} tutup={() => setPanel(null)} kaki={dilihat.aktif && <Tombol utama onClick={() => bukaForm(dilihat.id)}>Beri kasbon ke {dilihat.nama}</Tombol>}>
          <Rincian key={dilihat.id} orang={dilihat} data={data} muat={muat} beri={beri} />
        </PanelRincian>
      )}
      {kabar}
    </Layar>
  );
}

const Porsi = ({ jenis, nilai, teks }: { jenis: 'kasbon' | 'masalah'; nilai: number; teks: string }) => (
  <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
    <TitikWarna jenis={jenis} />
    <span>
      <b className="n">{rupiah(nilai)}</b> {teks}
    </span>
  </span>
);

function KartuKasbon({ orang: o, berjalan, pilih }: { orang: Orang; berjalan: boolean; pilih: () => void }) {
  return (
    <article className="ut">
      <div>
        <div className="ujung">
          <button type="button" className="nama" onClick={pilih}>
            {o.nama}
          </button>
          <b className="uang n">{angka(o.sisa)}</b>
        </div>
        <p className="rd kc">{o.keahlian}</p>
      </div>
      <div>
        <div className="ujung kc rd" style={{ marginBottom: 5 }}>
          <span>{berjalan ? 'Upah sampai hari ini' : 'Upah periode ini'}</span>
          <span className="n">{angka(o.upah)}</span>
        </div>
        <div className="wdh" aria-hidden="true">
          <i className="cK" style={{ width: o.potong > 0 ? `${(o.potong / o.upah) * 100}%` : 0 }} />
        </div>
      </div>
      <span>
        {o.tanpaTarif && !o.sudahDibayar ? (
          <Chip nada="masalah">Tarif belum lengkap</Chip>
        ) : o.terbawa > 0 ? (
          <Chip nada="masalah">{titik(o.terbawa)} terbawa</Chip>
        ) : (
          <Chip nada="harian">Lunas di gajian ini</Chip>
        )}
      </span>
    </article>
  );
}

interface SalahForm {
  tukang?: string;
  nominal?: string;
  umum?: string;
}

function teksNanti(o: Orang, nominal: number, berjalan: boolean): string {
  const upah = berjalan ? 'upah sampai hari ini' : 'upah periode ini';
  if (o.sudahDibayar) return `Gajian ${o.nama} periode ini sudah dibayar. Kasbon dipotong di gajian berikutnya.`;
  if (o.tanpaTarif) return `Tarif ${o.nama} belum lengkap, jadi potongannya belum bisa dihitung.`;
  const { terbawa } = bagiKasbon(o.sisa + nominal, o);
  return terbawa > 0 ? `Melebihi ${upah}, ${titik(Math.max(0, o.upah))}. ${titik(terbawa)} akan terbawa.` : `Masih tertutup ${upah}, ${titik(Math.max(0, o.upah))}.`;
}

/** Dipakai kartu di laptop dan panel di HP; isinya satu, jadi tidak hilang saat berpindah. */
function IsiFormulir({ orang, berjalan, form, ubah, salah }: { orang: Orang[]; berjalan: boolean; form: IsiForm; ubah: (x: Partial<IsiForm>) => void; salah: SalahForm }) {
  const o = orang.find((x) => x.id === form.tukangId);
  return (
    <>
      <Isian label="Untuk siapa" salah={salah.tukang}>
        <select className="isian" value={form.tukangId} aria-invalid={!!salah.tukang} onChange={(e) => ubah({ tukangId: e.target.value })}>
          <option value="">Pilih tukang</option>
          {[...orang]
            .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.nama}
              </option>
            ))}
        </select>
      </Isian>
      <Isian label="Nominal (Rp)" salah={salah.nominal}>
        <IsianNominal besar placeholder="0" nilai={form.nominal} aria-invalid={!!salah.nominal} ubah={(nominal) => ubah({ nominal })} />
      </Isian>
      <div>
        <div className="ujung tg">
          <p className="rd kc">Ketuk uang untuk menambah</p>
          <button type="button" className="taut kc" onClick={() => ubah({ nominal: 0 })}>
            Kosongkan
          </button>
        </div>
        <div className="tambahan">
          {PECAHAN_CEPAT.map((p) => (
            <UangKertas key={p} pecahan={p} onTambah={() => ubah({ nominal: form.nominal + p })} />
          ))}
        </div>
      </div>
      <Isian label="Keterangan, boleh kosong">
        <input className="isian" autoComplete="off" value={form.keterangan} onChange={(e) => ubah({ keterangan: e.target.value })} />
      </Isian>
      {o && (
        <div className="akan">
          <div className="ujung tg">
            <span>Sisa kasbon nanti</span>
            <b className="uang n" style={{ fontSize: '1.25rem' }}>{rupiah(o.sisa + form.nominal)}</b>
          </div>
          <p className="rd kc" style={{ marginTop: 4 }}>{teksNanti(o, form.nominal, berjalan)}</p>
        </div>
      )}
      {salah.umum && (
        <p className="err" role="alert">
          {salah.umum}
        </p>
      )}
    </>
  );
}

const teksBeri = (k: BarisKasbon, pencatat: Map<string, string>) => {
  const nama = k.created_by && pencatat.get(k.created_by);
  return `${nama ? `Diberi oleh ${nama}` : 'Diberi'}${k.keterangan ? `, ${k.keterangan}` : ''}`;
};
const teksCoret = (k: BarisKasbon, pencatat: Map<string, string>) => {
  const nama = k.dicoret_oleh && pencatat.get(k.dicoret_oleh);
  return `Dicoret${nama ? ` oleh ${nama}` : ''}: ${k.alasan_coret ?? '-'}`;
};
const teksPotong = (p: PotonganKasbon, hariIni: string) => `Dipotong dari upah ${singkat(teksPeriode(p.periode as Periode), hariIni)}`;

const Tanggal = ({ t, hariIni }: { t: string; hariIni: string }) => (
  <span className="rd n kc" style={{ display: 'inline-block', minWidth: 46 }}>
    {singkat(tgl(t), hariIni)}
  </span>
);

function CatatanTerakhir({ data: { kasbon, bayar, pencatat, orang, hariIni } }: { data: Data }) {
  const nama = new Map(orang.map((o) => [o.id, o.nama]));
  const catatan = catatanTerakhir(kasbon, bayar, CATATAN_TAMPIL);
  return (
    <section className="kartu cat">
      <h3 style={{ marginBottom: 6 }}>Catatan terakhir</h3>
      {catatan.length === 0 && <p className="rd">Belum ada kasbon yang dicatat.</p>}
      {catatan.map((c) => {
        const dicoret = c.jenis === 'beri' && c.kasbon.dicoret;
        return (
          <div key={c.id} className="ctt">
            <Tanggal t={c.tanggal} hariIni={hariIni} />
            <div>
              <b>{nama.get(c.tukang_id)}</b>
              <p className="rd kc">{c.jenis === 'potong' ? teksPotong(c.potongan, hariIni) : teksBeri(c.kasbon, pencatat)}</p>
              {dicoret && <p className="rd kc">{teksCoret(c.kasbon, pencatat)}</p>}
            </div>
            <b className={`n${dicoret ? ' coret' : ''}`}>{angka(c.jenis === 'beri' ? c.kasbon.nominal : -c.potongan.potongan_kasbon)}</b>
          </div>
        );
      })}
    </section>
  );
}

function teksGajian(o: Orang): string {
  if (o.sisa <= 0) return 'Tidak ada potongan di gajian ini.';
  if (o.sudahDibayar) return 'Gajian periode ini sudah dibayar. Sisanya dipotong di gajian berikutnya.';
  if (o.tanpaTarif) return 'Tarifnya belum lengkap, jadi potongannya belum bisa dihitung.';
  if (o.terbawa === 0) return 'Lunas dipotong di gajian ini.';
  return o.potong > 0 ? `${titik(o.potong)} dipotong di gajian ini, ${titik(o.terbawa)} terbawa ke periode berikutnya.` : 'Belum ada upah untuk dipotong, jadi semuanya terbawa ke periode berikutnya.';
}

function Rincian({ orang: o, data, muat, beri }: { orang: Orang; data: Data; muat: () => Promise<void>; beri: (teks: string) => void }) {
  const buku = bukuKasbon(data.kasbon, data.bayar, o.id);
  return (
    <>
      <div>
        <p className="rd">Sisa kasbon</p>
        <p className="uang n" style={{ fontSize: '2.375rem', margin: '6px 0 12px' }}>{rupiah(o.sisa)}</p>
        {o.sisa > 0 && (
          <div style={{ marginBottom: 12 }}>
            <PitaPorsi isi={[{ jenis: 'kasbon', nilai: o.potong }, { jenis: 'masalah', nilai: o.terbawa }]} />
          </div>
        )}
        <p>{teksGajian(o)}</p>
      </div>
      <div>
        <h3>Buku kasbon</h3>
        {buku.length === 0 && (
          <p className="rd" style={{ padding: '10px 0' }}>
            {o.nama} belum pernah meminjam.
          </p>
        )}
        {buku.map((b) => (
          <BarisBukuKasbon key={b.jenis === 'beri' ? b.kasbon.id : b.potongan.periode.mulai} baris={b} nama={o.nama} data={data} muat={muat} beri={beri} />
        ))}
      </div>
    </>
  );
}

function BarisBukuKasbon({ baris: b, nama, data, muat, beri }: { baris: BarisBuku<BarisKasbon>; nama: string; data: Data; muat: () => Promise<void>; beri: (teks: string) => void }) {
  const [isiAlasan, setIsiAlasan] = useState(false);
  const [alasan, setAlasan] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const k = b.jenis === 'beri' ? b.kasbon : null;
  const formRef = useRef<HTMLFormElement>(null);
  // Di HP tombolnya bisa tertutup kaki panel
  useEffect(() => {
    if (isiAlasan) formRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isiAlasan, galat]);

  const jalankan = async (kerja: () => Promise<unknown>, pesan: string) => {
    setSibuk(true);
    setGalat(null);
    try {
      await kerja();
      setIsiAlasan(false);
      setAlasan('');
      beri(pesan);
    } catch (e) {
      setGalat((e as Error).message);
    }
    await muat();
    setSibuk(false);
  };
  const coret = (e: React.FormEvent) => {
    e.preventDefault();
    if (!k || sibuk) return;
    if (!alasan.trim()) return setGalat('Tulis alasannya dulu.');
    void jalankan(() => coretKasbon(k.id, alasan), `Kasbon ${nama} ${rupiah(k.nominal)} dicoret`);
  };

  return (
    <div className="ctt" style={{ alignItems: 'start' }}>
      <span style={{ paddingTop: 2 }}>
        <Tanggal t={b.tanggal} hariIni={data.hariIni} />
      </span>
      <div>
        <span className={k?.dicoret ? 'coret' : ''}>{b.jenis === 'potong' ? teksPotong(b.potongan, data.hariIni) : teksBeri(b.kasbon, data.pencatat)}</span>
        {k?.dicoret && <p className="rd kc">{teksCoret(k, data.pencatat)}</p>}
        {b.jenis === 'beri' && b.bisaDicoret && !isiAlasan && (
          <p>
            {b.kasbon.dicoret ? (
              <button type="button" className="taut kc" disabled={sibuk} onClick={() => void jalankan(() => batalCoretKasbon(b.kasbon.id), `Coretan kasbon ${nama} ${rupiah(b.kasbon.nominal)} dibatalkan`)}>
                Batalkan coretan
              </button>
            ) : (
              <button type="button" className="taut kc" aria-label={`Coret kasbon ${titik(b.kasbon.nominal)}`} onClick={() => setIsiAlasan(true)}>
                Coret
              </button>
            )}
          </p>
        )}
        {!isiAlasan && galat && (
          <p className="err kc" role="alert">
            {galat}
          </p>
        )}
      </div>
      <div style={{ textAlign: 'right' }}>
        <b className={`n${k?.dicoret ? ' coret' : ''}`}>{angka(b.jenis === 'beri' ? b.kasbon.nominal : -b.potongan.potongan_kasbon)}</b>
        <p className="kc rd n">{k?.dicoret ? 'Dicoret' : `Sisa ${angka(b.sisa)}`}</p>
      </div>
      {isiAlasan && (
        <form ref={formRef} onSubmit={coret} noValidate style={{ gridColumn: '1 / -1', display: 'grid', gap: 10, padding: '8px 0 6px' }}>
          <Isian label="Alasan mencoret" salah={galat}>
            <input
              className="isian"
              autoFocus
              autoComplete="off"
              value={alasan}
              onChange={(e) => {
                setAlasan(e.target.value);
                setGalat(null);
              }}
            />
          </Isian>
          <div className="dg">
            <Tombol
              disabled={sibuk}
              onClick={() => {
                setIsiAlasan(false);
                setGalat(null);
              }}
            >
              Batal
            </Tombol>
            <Tombol utama type="submit" disabled={sibuk}>
              {sibuk ? 'Menyimpan...' : 'Coret kasbon'}
            </Tombol>
          </div>
        </form>
      )}
    </div>
  );
}
