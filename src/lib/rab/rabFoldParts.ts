/** Hitungan kecil atas rincian baris (RabItemPart); dipisah dari rabFold.ts supaya rabRooms bisa memakainya tanpa impor melingkar. */
import type { RabItemPart } from '@/types/rab';

const f = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** Tambahan volume dari rincian (kuda-kuda, parapet) di atas hitungan utama barisnya. */
export const partsVolume = (parts: RabItemPart[] | null | undefined) => (parts || []).reduce((a, p) => a + (p.add ? Number(p.volume) || 0 : 0), 0);
export const partsText = (parts: RabItemPart[] | null | undefined) => (parts || []).filter((p) => p.add).map((p) => ` + ${partLabel(p.name)} ${f(p.volume)}`).join('');
export const partLabel = (n: string) => n.replace(/\s*\(.*?\)/g, '').replace(/^(Pasangan bata|Plester & acian|Beton ring balok|Beton kolom praktis|Bekisting|Cat)\s+/i, '').toLowerCase();

