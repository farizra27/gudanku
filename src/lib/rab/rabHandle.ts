/**
 * Gagang / handle pintu. Universal di `site.universal.handle`; tiap pintu bisa diputus (`placement.handle_free`) dan
 * memakai `placement.handle` sendiri. Universal mati = tiap pintu memakai miliknya (kosong = tidak digambar, seperti data lama).
 * Pintu garasi tidak ikut. Modul murni (ikut terbawa ke worker).
 */
import type { DoorHandleKind, RabDoorHandle, RabOpeningPlacement, RabOpeningType, RabSiteModel } from '@/types/rab';
import { isPlainDoor } from './rabGarage';

export const HANDLE_KINDS: DoorHandleKind[] = ['LEVER', 'KNOB', 'PULL', 'SMART'];
export const HANDLE_LABEL: Record<DoorHandleKind | 'NONE', string> = { LEVER: 'Lever handle', KNOB: 'Knob handle', PULL: 'Pull handle', SMART: 'Smart door lock', NONE: 'Tanpa gagang' };
export const HANDLE_DESC: Record<DoorHandleKind, string> = { LEVER: 'Tuas ditekan, plus lubang kunci', KNOB: 'Bulat diputar', PULL: 'Batang tarik, panjang bebas', SMART: 'Kunci digital' };
export const HANDLE_COLORS: { hex: string; label: string }[] = [
  { hex: '#1f2328', label: 'Hitam doff' },
  { hex: '#8d9299', label: 'Nikel satin' },
  { hex: '#d3d8de', label: 'Krom' },
  { hex: '#c39a45', label: 'Emas kuningan' },
  { hex: '#6b4a35', label: 'Perunggu' },
  { hex: '#f3f3f0', label: 'Putih' },
];
/** Tinggi tengah gagang bawaan (m); kebiasaan di Indonesia 105 sampai 110 cm. */
export const HANDLE_H = 1.05;
export const PULL_LEN = 0.6;
export const [PULL_MIN, PULL_MAX] = [0.2, 2.4];
/** Panjang yang umum dijual (cm). */
export const PULL_SIZES = [30, 45, 60, 80, 120, 150, 180];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const fin = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
export const handleColor = (h: Pick<RabDoorHandle, 'color'>) => (h.color && /^#[0-9a-f]{6}$/i.test(h.color) ? h.color.toLowerCase() : HANDLE_COLORS[0].hex);
export const handleH = (h: Pick<RabDoorHandle, 'h'>) => clamp(fin(h.h, HANDLE_H), 0.4, 1.8);
export const pullLen = (h: Pick<RabDoorHandle, 'len'>) => clamp(fin(h.len, PULL_LEN), PULL_MIN, PULL_MAX);
/** Panjang pull handle yang muat di daun setinggi H (sisa minimal 10 cm di atas & bawah). */
export const pullFit = (h: Pick<RabDoorHandle, 'len'>, H: number) => Math.min(pullLen(h), Math.max(PULL_MIN, H - 0.2));

const cm = (m: number) => (Math.round(m * 1000) / 10).toString().replace('.', ',');
export const handleText = (h?: RabDoorHandle) => (!h || h.kind === 'NONE' ? HANDLE_LABEL.NONE : `${HANDLE_LABEL[h.kind]}${h.kind === 'PULL' ? ` ${cm(pullLen(h))} cm` : ''}`);

type Uni = Pick<RabSiteModel, 'universal'>;
type Own = Pick<RabOpeningPlacement, 'handle' | 'handle_free'> | undefined;
/** Gagang universal yang berlaku untuk pintu ini; undefined = pintu memakai miliknya sendiri. */
export const parentHandle = (site: Uni, p: Own): RabDoorHandle | undefined => (p?.handle_free ? undefined : site.universal?.handle);
/** Gagang yang digambar & dihitung; undefined = tidak ada. */
export function handleOf(site: Uni, t: Pick<RabOpeningType, 'kind' | 'garage'>, p: Own): RabDoorHandle | undefined {
  if (!isPlainDoor(t)) return undefined;
  const h = parentHandle(site, p) ?? p?.handle;
  return h && h.kind !== 'NONE' ? h : undefined;
}

/** Teks tetap untuk membandingkan & menyimpan di setelan grup: `PULL|#1f2328|105|60|1`. */
export const handleKey = (h?: RabDoorHandle): string => (!h || h.kind === 'NONE' ? 'NONE' : [h.kind, handleColor(h), cm(handleH(h)), ...(h.kind === 'PULL' ? [cm(pullLen(h)), h.flat ? 1 : 0] : [])].join('|'));
export function handleFromKey(k: string): RabDoorHandle | null {
  const [kind, color, h, len, flat] = k.split('|');
  if (kind === 'NONE') return { kind };
  if (!HANDLE_KINDS.includes(kind as DoorHandleKind)) return null;
  const m = (v: string) => Math.round(Number(v.replace(',', '.')) * 10) / 1000;
  return { kind: kind as DoorHandleKind, color, h: m(h), ...(kind === 'PULL' ? { len: m(len), ...(flat === '1' ? { flat: true as const } : {}) } : {}) };
}

/** Jumlah set gagang satu pintu: dua daun = dua set, kecuali kunci digital (satu daun saja). */
export const handleSets = (t: Pick<RabOpeningType, 'door_variant'>, h: RabDoorHandle) => (h.kind !== 'SMART' && (t.door_variant === 'DOUBLE_SWING' || t.door_variant === 'BIFOLD') ? 2 : 1);
/** Lever, knob & kunci digital jarang dipakai di pintu geser. */
export const oddOnSlide = (t: Pick<RabOpeningType, 'door_variant'>, h?: RabDoorHandle) => !!h && h.kind !== 'NONE' && h.kind !== 'PULL' && (t.door_variant === 'SLIDING' || t.door_variant === 'BARN');
