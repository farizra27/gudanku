import imageCompression from 'browser-image-compression';

export const MAX_PHOTO_BYTES = 300 * 1024; // 300 KB

export interface CompressedPhotoResult {
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  withinLimit: boolean;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca data gambar'));
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses camera/uploaded photo below 300 KB using `browser-image-compression`.
 */
export async function compressEvidenceFile(file: File): Promise<CompressedPhotoResult> {
  const originalBytes = file.size;
  const compressed = await imageCompression(file, {
    maxSizeMB: 0.28, // strictly < 300 KB
    maxWidthOrHeight: 1280,
    useWebWorker: true,
    initialQuality: 0.78,
  });

  const dataUrl = await fileToDataUrl(compressed);
  return {
    dataUrl,
    originalBytes,
    compressedBytes: compressed.size,
    withinLimit: compressed.size <= MAX_PHOTO_BYTES,
  };
}

/**
 * Creates a compact sample evidence photo for camera-less testing/desktop demo.
 */
export async function generateSamplePhoto(label = 'Bukti Muatan Gudang'): Promise<CompressedPhotoResult> {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 560;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia');

  const grad = ctx.createLinearGradient(0, 0, 960, 560);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#334155');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 560);

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(100, 180, 250, 190);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('MUATAN OK', 150, 285);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('GUDANKU FOTO BUKTI', 400, 230);
  ctx.font = '22px sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(label, 400, 280);
  ctx.fillText(new Date().toLocaleString('id-ID'), 400, 322);
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('TERKOMPRESI < 300 KB', 400, 372);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal membuat gambar'))), 'image/jpeg', 0.72);
  });

  const dataUrl = await fileToDataUrl(blob);
  return {
    dataUrl,
    originalBytes: 1420000,
    compressedBytes: blob.size,
    withinLimit: blob.size <= MAX_PHOTO_BYTES,
  };
}
