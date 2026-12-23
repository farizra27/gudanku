import { tanggalLokal, tulisSalinan, type IsiBuku } from './hitung';

/** Kecilkan foto nota di HP (sisi terpanjang 1000 px, JPEG). Tanpa internet, tanpa library. */
export async function kecilkanFoto(berkas: File): Promise<string> {
  const url = URL.createObjectURL(berkas);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const skala = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
    const kanvas = document.createElement('canvas');
    kanvas.width = Math.max(1, Math.round(img.naturalWidth * skala));
    kanvas.height = Math.max(1, Math.round(img.naturalHeight * skala));
    const ctx = kanvas.getContext('2d');
    if (!ctx) throw new Error('kanvas tidak tersedia');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, kanvas.width, kanvas.height);
    ctx.drawImage(img, 0, 0, kanvas.width, kanvas.height);
    return kanvas.toDataURL('image/jpeg', 0.6);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function unduh(isi: Blob, nama: string): void {
  const url = URL.createObjectURL(isi);
  const a = document.createElement('a');
  a.href = url;
  a.download = nama;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Buka menu bagikan (WhatsApp dll.); bila tidak didukung, unduh. Akhiran .txt karena Android menolak membagikan .json. */
export async function kirimSalinan(isi: IsiBuku): Promise<'dibagikan' | 'diunduh' | 'batal'> {
  const nama = `kasku-${tanggalLokal()}.txt`;
  const berkas = new File([tulisSalinan(isi)], nama, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [berkas] })) {
    try {
      await navigator.share({ files: [berkas], title: 'Salinan buku kas' });
      return 'dibagikan';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'batal';
    }
  }
  unduh(berkas, nama);
  return 'diunduh';
}
