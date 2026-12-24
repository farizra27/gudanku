'use client';

/** Live di lembar RAB: baris yang sedang diisi orang lain diberi garis tepi & namanya. */
import React, { useEffect } from 'react';
import { publishMotion } from '@/lib/live/session';
import { useLive } from '@/lib/live/hooks';

export function LiveRows() {
  const { peers } = useLive();
  useEffect(() => {
    const at = (e: FocusEvent) => {
      const el = e.type === 'focusin' ? (e.target as Element | null)?.closest?.('[data-live-row]') : null;
      publishMotion({ row: el?.getAttribute('data-live-row') || null });
    };
    document.addEventListener('focusin', at);
    document.addEventListener('focusout', at);
    return () => {
      document.removeEventListener('focusin', at);
      document.removeEventListener('focusout', at);
      publishMotion({ row: null });
    };
  }, []);
  const css = peers
    .filter((p) => p.row && /^[\w-]+$/.test(p.row))
    .map((p) => {
      const s = `[data-live-row="${p.row}"]`;
      const name = p.name.replace(/[^\p{L}\p{N} .'-]/gu, '').replace(/'/g, "\\'");
      return `${s}{outline:2px solid ${p.color};outline-offset:-2px;position:relative}${s}>:first-child::before{content:'${name}';position:absolute;left:0;top:-1.05rem;z-index:5;padding:0 .4rem;border-radius:.25rem .25rem 0 0;background:${p.color};color:#fff;font-size:.6875rem;font-weight:600;line-height:1.05rem;white-space:nowrap}`;
    })
    .join('');
  return css ? <style data-testid="live-rows">{css}</style> : null;
}
