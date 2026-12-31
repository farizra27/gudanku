// Pustaka Editor DWG: id unik, rujukan hidup, dan setiap *nama tombol* benar-benar ada di layar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PUSTAKA, PUSTAKA_CATS, findPustaka } from '../src/lib/rab/rabPustaka.ts';

const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : /\.tsx?$/.test(e.name) && !/rabPustaka|patchNotes|HelpPanel|PustakaPanel/.test(e.name) && !/praktek/.test(d) ? [path.join(d, e.name)] : []));
const src = [...files('src/components/rab'), ...files('src/lib/rab')].map((f) => fs.readFileSync(f, 'utf8')).join('\n').replaceAll('&amp;', '&');
const texts = (p) => [p.sum, ...(p.how || []), ...(p.logic || []), ...(p.calc || []), ...(p.note || []), p.rab || ''];

test('id unik, kategori terisi, rujukan ada', () => {
  const ids = new Set(PUSTAKA.map((p) => p.id));
  assert.equal(ids.size, PUSTAKA.length);
  for (const c of PUSTAKA_CATS) assert.ok(PUSTAKA.some((p) => p.cat === c.id), c.id);
  for (const p of PUSTAKA) for (const r of p.rel || []) assert.ok(ids.has(r) && r !== p.id, `${p.id} -> ${r}`);
});
test('nama tombol dan tab ada di kode', () => {
  const miss = PUSTAKA.flatMap((p) => texts(p).flatMap((t) => [...t.matchAll(/\*([^*]+)\*/g)].map((m) => m[1])).filter((l) => !src.includes(l)).map((l) => `${p.id}: ${l}`));
  assert.deepEqual(miss, []);
});
test('tujuan tombol Buka ada di kode', () => {
  const miss = PUSTAKA.flatMap((p) => [p.go?.find, p.go?.bar].filter((x) => x && !src.includes(x)).map((x) => `${p.id}: ${x}`));
  assert.deepEqual(miss, []);
});
test('pencarian', () => {
  assert.equal(findPustaka('begel universal')[0].id, 'begel');
  assert.ok(findPustaka('kunci tidak bisa klik').some((p) => p.id === 'kunci'));
  assert.equal(findPustaka('zzzz').length, 0);
});
test('setiap topik punya praktek', () => {
  const dir = 'src/components/rab/praktek';
  const has = new Set(fs.readdirSync(dir).filter((f) => /^d\d+\.tsx$/.test(f)).flatMap((f) => [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/^  '?([a-z0-9-]+)'?: \{/gm)].map((m) => m[1])));
  assert.deepEqual(PUSTAKA.map((p) => p.id).filter((id) => !has.has(id)), []);
});
