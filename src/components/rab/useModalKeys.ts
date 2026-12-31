import { useEffect, useRef, type RefObject } from 'react';

/** Jumlah layar penuh yang terbuka. Pendengar tombol fase capture di editor memeriksa ini, karena stopPropagation tidak menahan sesama pendengar di window. */
export const modalKeys = { open: 0 };

/** Layar penuh di atas editor: tombol pintas editor (panah, X, K, Esc) tidak ikut jalan, Esc menutup, Tab tetap di dalam, fokus kembali saat ditutup. */
export function useModalKeys(box: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>('button, input, summary')];
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      if (document.activeElement === edge || !box.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? all[all.length - 1] : all[0])?.focus();
      }
    };
    modalKeys.open++;
    window.addEventListener('keydown', key, true);
    return () => {
      modalKeys.open--;
      window.removeEventListener('keydown', key, true);
      back?.focus?.();
    };
  }, [box]);
}
