/**
 * Padanan nama pekerjaan (31 Des): uraian Saran RAB dan uraian RAB Excel lama yang artinya sama diberi kunci yang sama,
 * misalnya "Pondasi footplat 80x80" dan "Pondasi Tapak / Pondasi Beton bertulang". Dipakai saat mencari harga & riwayat harga.
 * Murni teks: harga dan nama proyek tetap di data (impor Excel), tidak pernah di kode.
 */

/** Ukuran pipa di uraian: `4"`, `1/2 "`, `½"`, `3 Inch`. */
export function pipeSize(name: string): string | null {
  const s = name.toLowerCase().replace(/½/g, '1/2').replace(/¾/g, '3/4').replace(/¼/g, '1/4');
  const m = s.match(/(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\s*(?:"|”|''|inch|inci)/);
  return m ? m[1].replace(/\s/g, '').replace(',', '.') : null;
}

/** Pekerjaan bongkaran, perbaikan, dan pembersihan sisa: tidak pernah menjadi harga pekerjaan baru. */
const REPAIR = /bongkar|perbaikan|\bganti\b|refinish|recoating|cat ulang|pasang kembali|bekas bobokan|bekas area|sisa pekerjaan|pembersihan (cat|keramik|kusen|daun|dack|lantai|sisa|ground)|penebalan|panel pvc/;

const cache = new Map<string, string | null>();
export function workKey(raw: string): string | null {
  const hit = cache.get(raw);
  if (hit !== undefined) return hit;
  if (cache.size > 6000) cache.clear();
  const k = keyOf(raw);
  cache.set(raw, k);
  return k;
}

function keyOf(raw: string): string | null {
  const s = ` ${raw.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9½¾¼"'/.,()+&-]+/g, ' ').replace(/\s+/g, ' ')} `;
  // Keterangan dalam kurung (ukuran besi, bahan dari pemilik) bukan jenis pekerjaannya.
  const n = s.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ');
  const has = (re: RegExp) => re.test(n);
  if (has(REPAIR)) return `lain:${n.trim()}`;

  // Kolam renang (RAB lama menaruhnya di sheet sendiri)
  if (/kolam ikan|pot tanaman|taman/.test(s) && !/lampu taman/.test(s)) return null;
  if (/kolam renang|kolam|pumproom/.test(s)) {
    if (/tembok pagar|struktur dan finin|instalasi pipa dan pompa/.test(s)) return `lain:${n.trim()}`;
    if (/galian(?!.*(sisa|angkut|buang))/.test(n) && !/(buang|angkut)/.test(n)) return 'kolam-galian';
    if (/buang|angkut/.test(n)) return 'kolam-buang';
    if (/urugan/.test(n)) return null;
    if (/rabat|lantai kerja/.test(n)) return 'kolam-rabat';
    if (/pembesian/.test(n)) return /balok/.test(n) ? 'kolam-besi-balok' : 'kolam-besi';
    if (/begesting|bekisting/.test(n)) return 'kolam-bekisting';
    if (/waterstop/.test(n)) return 'kolam-waterstop';
    if (/water ?proofing/.test(n)) return 'kolam-wp';
    if (/cor beton|beton kedap/.test(n)) return 'kolam-beton';
    if (/bata/.test(n) && !/batu/.test(n)) return null;
    if (/coping|bibir|batu candi/.test(n)) return 'kolam-coping';
    if (/keramik|mosaik/.test(n)) return 'kolam-keramik';
    if (/main ?drain/.test(n)) return 'kolam-maindrain';
    if (/skim+er/.test(n)) return 'kolam-skimmer';
    if (/inlet/.test(n)) return 'kolam-inlet';
    if (/pipa/.test(n)) return /sirkulasi/.test(n) ? 'kolam-pipa' : null;
    if (/^ ?(pekerjaan )?lampu kolam/.test(n)) return 'kolam-lampu';
    if (/pompa/.test(n) && !/panel|limpahan/.test(n)) return 'kolam-pompa';
    return null;
  }

  // Cat & kedap air sebelum beton, karena uraiannya bisa menyebut dak atau sloof
  if (has(/kedap air|water ?proof/)) return has(/\bcat\b/) ? 'cat-kedap' : 'kedap-air';
  if (has(/\bcat\b|pengecatan|pengamplasan|alkali/)) {
    if (has(/amplas|alkali/)) return null;
    if (has(/plafon/) && !has(/dinding|tembok/)) return 'cat-plafon';
    if (has(/anti karat|pintu|kusen|jendela|lis[t]?plan|railing|dac?k/)) return `lain:${n.trim()}`;
    return has(/dinding|tembok|parapet|tampak luar/) ? 'cat-dinding' : null;
  }
  if (has(/polytur/)) return `lain:${n.trim()}`;

  // Persiapan & penutup
  if (has(/bouwplank/)) return 'bouwplank';
  if (has(/survey/)) return 'survey';
  if (has(/\bimb\b|\bpbg\b/)) return 'imb';
  if (has(/gambar/)) return 'gambar';
  if (has(/gudang material|direksi|barak/)) return 'direksi-keet';
  if (has(/listrik/) && has(/\bkerja\b/) && !has(/panel|instalasi|kabel/)) return 'listrik-kerja';
  if (has(/pagar (seng|pengaman)/)) return 'pagar-proyek';
  if (has(/alat bantu|scafolding|perancah/)) return 'alat-bantu';
  if (has(/pembersihan (lahan|lokasi)/)) return 'bersih-lahan';
  if (has(/pembersihan akhir/)) return 'bersih-akhir';
  if (has(/benangan/)) return has(/kusen|listplank/) ? null : 'benangan';
  if (has(/sumur bor/)) return 'sumur-bor';
  if (has(/gr?ound tank|gorund/)) return 'ground-tank';

  // Tanah & pondasi
  if (has(/septic|peresapan|resapan/)) return has(/galian|tutup/) ? null : 'septictank';
  if (has(/galian/) && !has(/urugan/)) {
    if (has(/karang/)) return null;
    if (has(/tapak|setempat|footplat/)) return 'galian-tapak';
    return has(/cycloop|menerus|batu kali/) ? 'galian-menerus' : null;
  }
  if (has(/urugan/)) {
    if (has(/pasir|subur|lime/)) return null;
    if (has(/kembali/)) return 'urug-kembali';
    return has(/peninggian/) ? 'urug-peninggian' : null;
  }
  if (has(/pemadatan/)) return 'pemadatan';
  if (has(/perataan tanah/)) return 'rata-tanah';
  if (has(/rabat/)) return has(/alas/) ? null : 'rabat';
  if (has(/begesting|bekisting|pembesian/)) return null;
  if (has(/pondasi/) && !has(/tampak luar|\bgot\b|dudukan|plester|acian/)) {
    if (has(/footplat|tapak|cakar/)) return 'pondasi-tapak';
    return has(/cycloop|batu kali|batu karang/) ? 'pondasi-batu' : null;
  }

  // Dinding & plester
  if (has(/plester/)) return has(/\baci(an)?\b/) ? 'plester-aci' : 'plester';
  if (has(/\bacian\b/)) return 'acian';
  if (has(/ro+ster/)) return 'roster';

  // Beton bertulang (harga m3 termasuk besi)
  if (has(/lintel|balok gantung/)) return 'lintel';
  if (has(/topian/)) return 'topian';
  if (has(/meja/)) return has(/beton/) && !has(/keramik|granit/) ? 'meja-beton' : `lain:${n.trim()}`;
  if (has(/k[o]?lom/) && has(/prakti/)) return 'kolom-praktis';
  if (has(/baja|besi kotak/) && !has(/atap|ringan/)) return null;
  if (has(/keramik|granit|granito|parket|vinyl/)) {
    if (has(/plint/)) return has(/tangga/) ? null : 'plint';
    if (has(/tangga/)) return 'keramik-tangga';
    if (has(/trap/)) return 'keramik-tangga';
    if (has(/dinding/)) return 'keramik-dinding';
    if (has(/kamar mandi|\bkm\b/)) return 'keramik-lantai-km';
    return has(/teras|balkon/) ? 'keramik-teras' : 'keramik-lantai';
  }
  if (has(/plint/)) return 'plint';
  if (has(/^ (pekerjaan )?lantai balkon/)) return 'keramik-teras';
  if (has(/sloof/)) return 'sloof';
  if (has(/talang/) && has(/beton/)) return 'talang-beton';
  if (has(/balok/)) {
    if (has(/\bring\b/)) return 'ring-balok';
    return has(/anak|tepi void/) ? 'balok-anak' : has(/lantai|induk/) ? 'balok-lantai' : null;
  }
  if (has(/ring beton/)) return 'ring-balok';
  if (has(/kolom/)) return has(/beton|struktur|\d\s*[x/]\s*\d/) ? 'kolom' : null;
  if (has(/tangga/) && has(/beton/)) return 'tangga-beton';
  if (has(/lis[t]?plan[gk]?k?/)) return has(/beton/) ? 'lisplang-beton' : 'lisplang';
  if (has(/plat |dac?k /) && has(/beton/)) return 'plat-beton';
  if (has(/dinding/) && has(/bata|hebel|batako/) && !has(/casing|cashing/)) return 'dinding-bata';

  // Kusen, pintu, pagar
  if (has(/railing/)) return 'railing';
  if (has(/kunci/) && !has(/daun|garasi/)) return 'kunci';
  const tipe = n.match(/ tipe ([a-z]+)/)?.[1];
  if (has(/pagar/)) return has(/tembok|tombak|paras/) ? null : has(/besi|pintu pagar/) ? 'pagar' : null;
  if (tipe && has(/daun/)) {
    if (has(/garasi/)) return null;
    if (/^(j|bv)/.test(tipe)) return tipe.startsWith('bv') ? 'ventilasi' : 'jendela';
    if (tipe === 'pkm') return 'pintu-km';
    return /^(s|ps|pds)/.test(tipe) ? 'pintu-geser' : 'pintu';
  }
  if (has(/kusen/)) return has(/pintu|jendela|partisi/) ? 'kusen' : null;
  if (has(/sli?i?l?d+ing/) && has(/pintu/)) return 'pintu-geser';
  if (has(/daun jendela/)) return 'jendela';
  if (has(/pintu/)) {
    if (has(/angkul|harmonika|loket|besi/)) return null;
    return has(/kamar mandi/) ? 'pintu-km' : 'pintu';
  }

  // Atap & plafon
  if (has(/baja ringan/) && !has(/reng/)) return 'rangka-atap';
  if (has(/bubungan|\bnok\b/)) return has(/pvc/) ? 'bubungan-pvc' : 'bubungan';
  if (has(/genteng/)) return has(/metal/) ? 'genteng-metal' : has(/beton/) ? 'genteng-beton' : 'genteng';
  if (has(/list profil/)) return 'list-plafon';
  if (has(/plafon/)) return 'plafon';
  if (/pav+ing/.test(s)) return 'paving';

  // Pipa
  if (has(/ball ?valve/)) return `ballvalve-${pipeSize(n) || ''}`;
  if (has(/knee|\btee\b|alat sambung pipa/)) return null;
  if (has(/pipa|toren|instalasi air/) && !has(/sumur|perbaikan/)) {
    const d = pipeSize(n) || '';
    if (has(/hujan|talang/)) return `pipa-hujan-${d}`;
    if (has(/\bac\b/)) return `pipa-ac-${d}`;
    if (has(/toren|tandon|pipa tang/) && has(/pvc/)) return `pipa-toren-${d}`;
    if (has(/panas/)) return `pipa-panas-${d}`;
    if (has(/kotor|bekas|closet/)) return `pipa-buang-${d}`;
    if (has(/bersih/)) return `pipa-bersih-${d}`;
  }
  if (has(/talang/)) return has(/konsol/) ? null : 'talang';

  // Listrik: titik (termasuk kabel) dibedakan dari barangnya
  if (has(/instalasi|kabel tv/) && !has(/pipa/)) {
    if (has(/lampu/) && has(/stop ?kontak/)) return null;
    if (has(/lampu taman/)) return 'titik-lampu-taman';
    if (has(/lampu/)) return 'titik-lampu';
    if (has(/saklar/)) return 'titik-saklar';
    if (has(/power ac|stop ?kontak ac/)) return 'titik-ac';
    if (has(/\btv\b/)) return 'titik-tv';
    if (has(/exhaust/)) return 'titik-exhaust';
    if (has(/water ?heater|pemanas/)) return 'titik-wh';
    if (has(/pompa/)) return 'titik-pompa';
    if (has(/stop ?kontak/)) return 'titik-stopkontak';
    return null;
  }
  if (has(/exhaust/)) return 'exhaust';
  if (has(/panel/) && has(/mcb|sikring|listrik/) && !has(/rumah mcb|lift/)) return 'panel-mcb';
  if (/kwh/.test(s)) return 'kwh-meter';
  if (has(/^ (pekerjaan )?mcb/)) return 'mcb';
  if (has(/petir/)) return 'petir';
  if (has(/downlight/)) return 'downlight';
  if (has(/lampu (gantung|pendant)/)) return 'lampu-gantung';
  if (has(/lampu tl/)) return 'lampu-tl';
  if (has(/saklar/) && !has(/stop ?kontak/)) return has(/seri|ganda/) ? 'saklar-seri' : has(/tunggal/) ? 'saklar-tunggal' : null;
  if (has(/stop ?kontak/) && !has(/saklar|outbow/)) return has(/\bac\b/) ? 'stopkontak-ac' : has(/\btv\b/) ? 'stopkontak-tv' : has(/water ?heater/) ? 'stopkontak-wh' : 'stopkontak';

  // Sanitair
  if (has(/closet|kloset/)) return has(/jongkok/) ? 'kloset-jongkok' : 'kloset';
  if (has(/wastafel/)) return 'wastafel';
  if (has(/floor ?drain|floor drain/)) return 'floor-drain';
  if (has(/kran/)) return has(/shower/) ? 'kran-shower' : has(/dapur|piring|cuci/) ? 'kran-dapur' : null;
  if (has(/zink|bak cuci/)) return 'bak-cuci';
  if (has(/water ?h[a]?eater|pemanas air/)) return 'water-heater';
  if (/tangki air|toren/.test(s)) return 'tangki-air';
  if (has(/bak kontrol/)) return 'bak-kontrol';
  return null;
}

/** Harga ini hanya upah/ongkos pasang (bahannya dari pemilik)? */
export const isLaborOnly = (name: string) => /ongkos pasang|\bupah\b/i.test(name);
/** Barang/biaya yang ditanggung pemilik: tetap Rp. 0. */
export const isByOwner = (name: string) => /\((oleh pemilik|by owner)[^)]*\)/i.test(name);
