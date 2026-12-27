/**
 * Revisi 14 Des: sisi ruangan yang sedang diedit panjangnya (form Edit Ruangan) → disorot kuning di kanvas.
 * Komunikasi ringan lewat CustomEvent di window (form dan kanvas berada di komponen berbeda).
 */
import { useEffect, useState } from 'react';

export type SideFocus = { /** Id ruangan atau bidang tanah. */ roomId: string; side: number; /** Bidang tanah: titik yang akan bergeser. */ dot?: number } | null;
const EV = 'rabku:side-focus';

export function emitSideFocus(f: SideFocus): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<SideFocus>(EV, { detail: f }));
}

export function useSideFocus(): SideFocus {
  const [f, setF] = useState<SideFocus>(null);
  useEffect(() => {
    const on = (e: Event) => setF((e as CustomEvent<SideFocus>).detail ?? null);
    window.addEventListener(EV, on);
    return () => window.removeEventListener(EV, on);
  }, []);
  return f;
}
