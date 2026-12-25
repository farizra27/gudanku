/** UpahKu — susunan layar Bayar Upah dari catatan mentah (fungsi murni, diuji di tests/upahku-bayar.test.mjs). */
import { SEMUA_SESI, hitungUpah, sesiBelumDiisi, sisaKasbon, tanggalDalam, tarifPada, type Absen, type HasilUpah, type Periode, type Sesi, type SesiKosong, type Tambahan, type Tarif } from './hitung.ts';

export type KeadaanSesi = 'harian' | 'borongan' | 'absen' | 'kosong' | 'libur';
export type Kolom = 'cek' | 'siap' | 'sudah';

export interface KelompokTarif {
  proyek_id: string;
  /** Rupiah per hari penuh; null = belum ada tarif */
  tarif: number | null;
  sesi: number;
  /** Upah harian kelompok ini. Jumlah semua kelompok satu proyek = upah harian proyek itu, setelah dibulatkan. */
  nilai: number;
}

export interface BayarTercatat {
  tukang_id: string;
  upah_penuh: number;
  potongan_kasbon: number;
  isi_amplop: number;
  periode: Periode;
}

export interface Amplop<B extends BayarTercatat = BayarTercatat> {
  tukangId: string;
  /** Terisi = sudah dibayar dan terkunci. Angkanya memakai salinan ini, bukan hitungan ulang. */
  bayar: B | null;
  hasil: HasilUpah;
  hari: { tanggal: string; pagi: KeadaanSesi; siang: KeadaanSesi }[];
  kelompok: KelompokTarif[];
  kosong: SesiKosong[];
  /** Kasbon yang belum lunas sebelum amplop ini dipotong; 0 bila sudah dibayar */
  sisaKasbon: number;
  potonganMaks: number;
  potongan: number;
  upahPenuh: number;
  isiAmplop: number;
  kolom: Kolom;
  masalah: 'tarif' | 'kosong' | 'minus' | null;
}

export function kelompokTarif(tukangId: string, periode: Periode, absen: Absen[], tarif: Tarif[]): KelompokTarif[] {
  const isi = new Map<string, KelompokTarif>();
  for (const a of absen) {
    if (a.tukang_id !== tukangId || a.status !== 'hadir' || a.jenis === 'borongan' || a.tanggal < periode.mulai || a.tanggal > periode.selesai) continue;
    const t = tarifPada(tarif, tukangId, a.tanggal);
    const kunci = `${a.proyek_id}|${t}`;
    const k = isi.get(kunci) ?? { proyek_id: a.proyek_id, tarif: t, sesi: 0, nilai: 0 };
    k.sesi += 1;
    isi.set(kunci, k);
  }
  const hasil = [...isi.values()].sort((a, b) => a.proyek_id.localeCompare(b.proyek_id) || (a.tarif ?? 0) - (b.tarif ?? 0));
  // Pembulatan sekali per proyek: setengah rupiah masuk ke kelompok terakhir, supaya barisnya tetap pas dijumlahkan
  const duaKali = new Map<string, number>();
  for (const k of hasil) {
    const sebelum = duaKali.get(k.proyek_id) ?? 0;
    const sesudah = sebelum + k.sesi * (k.tarif ?? 0);
    k.nilai = Math.round(sesudah / 2) - Math.round(sebelum / 2);
    duaKali.set(k.proyek_id, sesudah);
  }
  return hasil;
}

export function susunAmplop<B extends BayarTercatat>(masukan: {
  periode: Periode;
  tukang: { id: string; nama: string; aktif: boolean }[];
  absen: Absen[];
  tarif: Tarif[];
  tambahan: Tambahan[];
  kasbon: { tukang_id: string; nominal: number; dicoret?: string | null }[];
  bayar: B[];
  /** Potongan yang diketik owner, per tukang. Boleh melebihi batas; layar yang menolaknya. */
  potongan?: Record<string, number>;
}): Amplop<B>[] {
  const { periode, tukang, absen, tarif, tambahan, kasbon, bayar, potongan = {} } = masukan;
  const dalam = (t: string) => t >= periode.mulai && t <= periode.selesai;
  const catatan = new Map<string, Absen>();
  for (const a of absen) if (dalam(a.tanggal)) catatan.set(`${a.tukang_id}|${a.tanggal}|${a.sesi}`, a);
  const dibayar = new Map(bayar.filter((b) => b.periode.mulai === periode.mulai).map((b) => [b.tukang_id, b]));
  const punyaCatatan = new Set([...[...catatan.values()].map((a) => a.tukang_id), ...tambahan.filter((t) => !t.dicoret && dalam(t.tanggal)).map((t) => t.tukang_id), ...dibayar.keys()]);
  const ikut = tukang.filter((t) => punyaCatatan.has(t.id)).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  const { kosong } = sesiBelumDiisi(periode, ikut.filter((t) => t.aktif && !dibayar.has(t.id)).map((t) => t.id), absen, tarif);

  return ikut.map(({ id }) => {
    const b = dibayar.get(id) ?? null;
    const kosongku = kosong.filter((k) => k.tukang_id === id);
    const belumIsi = new Set(kosongku.map((k) => `${k.tanggal}|${k.sesi}`));
    const keadaan = (tanggal: string, sesi: Sesi): KeadaanSesi => {
      const a = catatan.get(`${id}|${tanggal}|${sesi}`);
      if (a) return a.status === 'absen' ? 'absen' : a.jenis ?? 'harian';
      return belumIsi.has(`${tanggal}|${sesi}`) ? 'kosong' : 'libur';
    };
    const sisa = b ? 0 : Math.max(0, sisaKasbon(id, kasbon, bayar));
    const hasil = hitungUpah({ tukangId: id, periode, absen, tarif, tambahan, sisaKasbon: sisa });
    const minta = potongan[id] ?? hasil.potongKasbon;
    const masalah = b ? null : hasil.tanpaTarif.length > 0 ? 'tarif' : hasil.upahPenuh < 0 ? 'minus' : kosongku.length > 0 ? 'kosong' : null;
    return {
      tukangId: id,
      bayar: b,
      hasil,
      hari: tanggalDalam(periode).map((tanggal) => ({ tanggal, pagi: keadaan(tanggal, SEMUA_SESI[0]), siang: keadaan(tanggal, SEMUA_SESI[1]) })),
      kelompok: kelompokTarif(id, periode, absen, tarif),
      kosong: kosongku,
      sisaKasbon: sisa,
      potonganMaks: hasil.potongKasbon,
      potongan: b ? b.potongan_kasbon : minta,
      upahPenuh: b ? b.upah_penuh : hasil.upahPenuh,
      isiAmplop: b ? b.isi_amplop : hasil.upahPenuh - Math.min(minta, hasil.potongKasbon),
      kolom: b ? 'sudah' : masalah ? 'cek' : 'siap',
      masalah,
    };
  });
}
