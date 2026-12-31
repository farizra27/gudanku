// Pustaka RaB.Ku (di luar Editor DWG): id unik, rujukan hidup, dan setiap *nama tombol* benar-benar ada di layar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_CATS, APP_GUIDE } from '../src/lib/rab/rabPustakaApp.ts';
import { findPustaka, PUSTAKA } from '../src/lib/rab/rabPustaka.ts';

const find = (q) => findPustaka(q, APP_GUIDE);

const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : /\.tsx?$/.test(e.name) && !/rabPustaka|patchNotes|HelpPanel|PustakaPanel/.test(e.name) && !/praktek/.test(d) ? [path.join(d, e.name)] : []));
const src = [...files('src/components'), ...files('src/lib/rab'), ...files('src/app/rab')].map((f) => fs.readFileSync(f, 'utf8')).join('\n').replaceAll('&amp;', '&');
const texts = (p) => [p.sum, ...(p.how || []), ...(p.logic || []), ...(p.calc || []), ...(p.note || []), p.rab || ''];

test('id unik, kategori terisi, rujukan ada', () => {
  const ids = new Set(APP_GUIDE.map((p) => p.id));
  assert.ok(!PUSTAKA.some((p) => ids.has(p.id)), 'id sama dengan topik DWG');
  assert.equal(ids.size, APP_GUIDE.length);
  for (const c of APP_CATS) assert.ok(APP_GUIDE.some((p) => p.cat === c.id), c.id);
  for (const p of APP_GUIDE) for (const r of p.rel || []) assert.ok(ids.has(r) && r !== p.id, `${p.id} -> ${r}`);
});
test('nama tombol dan tab ada di kode', () => {
  const miss = APP_GUIDE.flatMap((p) => texts(p).flatMap((t) => [...t.matchAll(/\*([^*]+)\*/g)].map((m) => m[1])).filter((l) => !src.includes(l)).map((l) => `${p.id}: ${l}`));
  assert.deepEqual(miss, []);
});
test('pencarian', () => {
  assert.equal(find('mengganti satuan')[0].id, 'rab-satuan');
  assert.ok(find('ppn').some((p) => p.id === 'rab-rekap'));
  assert.equal(find('zzzz').length, 0);
});
test('setiap topik punya praktek', () => {
  const has = new Set([...fs.readFileSync('src/components/rab/praktek/d7.tsx', 'utf8').matchAll(/^  '(rab-[a-z0-9-]+)': \{/gm)].map((m) => m[1]));
  assert.deepEqual(APP_GUIDE.map((p) => p.id).filter((id) => !has.has(id)), []);
  assert.equal(has.size, APP_GUIDE.length);
});
