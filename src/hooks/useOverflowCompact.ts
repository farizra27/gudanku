'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Notulen 7: true bila isi (toggle) lebih lebar dari container-nya, sehingga UI bisa beralih
 * otomatis ke dropdown. Lebar asli isi diukur dari scrollWidth (isi tetap dirender walau
 * disembunyikan), ditambah lebar label pendamping bila ada.
 */
export function useOverflowCompact<C extends HTMLElement, T extends HTMLElement, L extends HTMLElement = HTMLElement>() {
  const containerRef = useRef<C>(null);
  const contentRef = useRef<T>(null);
  const labelRef = useRef<L>(null);
  const [compact, setCompact] = useState(false);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;
    const measure = () => {
      const style = getComputedStyle(container);
      const inner = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      // Di bawah md label & toggle bertumpuk; di atasnya berdampingan (label + gap 12px + toggle)
      const sideBySide = window.matchMedia('(min-width: 768px)').matches;
      const needed = content.scrollWidth + (sideBySide && labelRef.current ? labelRef.current.offsetWidth + 12 : 0);
      setCompact(needed > inner + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    ro.observe(content);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  return { containerRef, contentRef, labelRef, compact };
}
