/**
 * Update 3 Des 2026 — Sumber Barang (Tambah Aset / Tambah Material).
 * Dipakai untuk memperjelas judul notifikasi & riwayat, misal "Barang Masuk dari Pembelian Baru".
 */
import type { EntrySource, SuratJalanBatch } from '@/types/database';

export const ENTRY_SOURCE_OPTIONS: { id: EntrySource; label: string; hint: string }[] = [
  { id: 'PEMBELIAN_BARU', label: 'Pembelian Baru', hint: 'Baru dibeli sendiri di toko' },
  { id: 'STOK_AWAL', label: 'Stok Awal', hint: 'Barang yang sudah dimiliki, baru didata ke GudanKu' },
  { id: 'SUPLIER', label: 'Suplier', hint: 'Dikirim oleh suplier' },
];

export const ENTRY_SOURCE_LABEL: Record<EntrySource, string> = {
  PEMBELIAN_BARU: 'Pembelian Baru',
  STOK_AWAL: 'Stok Awal',
  SUPLIER: 'Suplier',
};

/** Kolom nama toko/suplier hanya relevan untuk Pembelian Baru & Suplier. */
export function entrySourceNeedsStore(src: EntrySource): boolean {
  return src !== 'STOK_AWAL';
}

/** Nilai "Diserahkan oleh" / asal batch berdasarkan sumber. */
export function entrySourceOrigin(src: EntrySource | null | undefined, storeName: string | null | undefined): string {
  const store = storeName?.trim();
  if (src === 'STOK_AWAL') return 'Stok Awal';
  if (store) return store;
  return src === 'SUPLIER' ? 'Suplier' : 'Pembelian Baru';
}

/** Judul batch masuk ("Barang Masuk dari Pembelian Baru", "Stok Awal Didata", ...). */
export function inboundBatchTitle(b: Pick<SuratJalanBatch, 'batch_type' | 'entry_source'>): string {
  if (b.entry_source === 'STOK_AWAL') return 'Stok Awal Didata';
  if (b.entry_source === 'PEMBELIAN_BARU') return 'Barang Masuk dari Pembelian Baru';
  return 'Barang Masuk dari Suplier';
}
