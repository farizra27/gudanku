/** Dipakai browser (mode lokal) dan server: jawaban tidak membedakan huruf besar/kecil & spasi ganda. */
export function normalizeAnswer(a: string | null | undefined): string {
  return (a || '').trim().toLowerCase().replace(/\s+/g, ' ');
}
