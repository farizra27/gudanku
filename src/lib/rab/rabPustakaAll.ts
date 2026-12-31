/** Pustaka RaB.Ku lengkap: penjelasan RAB (rabPustakaApp.ts) dan Editor DWG (rabPustaka.ts). Dimuat belakangan lewat import(). */
import type { AppHit } from './rabAppSearch';
import { findPustaka, PUSTAKA, PUSTAKA_CATS } from './rabPustaka';
import { APP_CATS, APP_GUIDE } from './rabPustakaApp';

const LABEL = new Map<string, string>([...APP_CATS.map((c) => [c.id, `RAB: ${c.label}`] as const), ...PUSTAKA_CATS.map((c) => [c.id, `DWG Editor: ${c.label}`] as const)]);
const ALL = [...APP_GUIDE, ...PUSTAKA];

/** Topik yang cocok, dengan alamat halamannya. */
export const pustakaHits = (q: string): AppHit[] => findPustaka(q, ALL).map((p) => ({ id: `g:${p.id}`, title: p.title, sub: LABEL.get(p.cat), href: `/rab/pustaka?topik=${encodeURIComponent(p.id)}` }));
