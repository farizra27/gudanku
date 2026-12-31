/** Tab di Finishing (DWG Editor). Dipisah dari panelnya supaya halaman RAB & Cari bisa membuka satu tab tanpa memuat editornya. */
export const FIN_TABS = [
  { id: 'light', label: 'Lighting' },
  { id: 'elec', label: 'Kelistrikan' },
  { id: 'pipe', label: 'Pemipaan' },
  { id: 'ceiling', label: 'Ceiling' },
  { id: 'tile', label: 'Keramik' },
  { id: 'paint', label: 'Pengecatan' },
  { id: 'railing', label: 'Tipe Railing' },
  { id: 'handle', label: 'Gagang/Handle Pintu' },
  { id: 'furn', label: 'Furniture' },
  { id: 'beton', label: 'Beton non-Struktur' },
] as const;
export type FinTab = (typeof FIN_TABS)[number]['id'];

/** Tab terakhir diingat selama halaman terbuka (panel dilepas saat pindah tab sidebar). */
let last: FinTab = 'light';
let apply: ((t: FinTab) => void) | null = null;
export const finTabNow = () => last;
/** Buka tab Finishing tertentu, baik panelnya sudah terpasang maupun belum. */
export function openFinTab(t: FinTab) {
  last = t;
  apply?.(t);
}
export function onFinTab(fn: (t: FinTab) => void) {
  apply = fn;
  return () => {
    if (apply === fn) apply = null;
  };
}
