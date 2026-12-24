/** Kolom area yang dihapus user (`RabAreaOpts.kolom_off`) disimpan per nomor titik sudut, supaya ikut saat area digeser, diputar, atau diubah ukurannya. */
import type { RabAreaOpts, RabRoom } from '@/types/rab';

/** Nomor sudut kotak: urutan ruangan (kiri bawah, kanan bawah, kanan atas, kiri atas) ↔ urutan area (kiri atas, kanan atas, kanan bawah, kiri bawah). */
export const boxCorner = (i: number) => 3 - i;

/** Ikuti perubahan nomor titik sudut. null = titiknya hilang. */
export function mapKolomOff<T extends RabAreaOpts | undefined>(o: T, to: (i: number) => number | null): T {
  if (!o?.kolom_off) return o;
  const off = o.kolom_off.map(to).filter((i): i is number => i != null).sort((a, b) => a - b);
  return { ...o, kolom_off: off.length ? off : undefined };
}

export const mapRoomKolomOff = (r: RabRoom, to: (i: number) => number | null): { area?: RabRoom['area'] } =>
  r.area?.opts?.kolom_off ? { area: { ...r.area, opts: mapKolomOff(r.area.opts, to) } } : {};
