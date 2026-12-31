// Aturan: setiap dropdown / menu / panel mengambang tertutup saat area lain diklik (src/components/useClickAway.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : e.name.endsWith('.tsx') ? [path.join(d, e.name)] : []));
const src = files('src').map((f) => [f, fs.readFileSync(f, 'utf8')]);
/** Menu yang punya cara tutup sendiri: penutup layar penuh berwarna, atau pendengar klik yang sama. */
const OWN = /(SheetTable|DwgTopBar2|StructBottomBar)\.tsx$/;

test('tombol pembuka menu memakai useClickAway', () => {
  const bad = src.filter(([f, s]) => /aria-haspopup=/.test(s) && !/useClickAway[<(]/.test(s) && !OWN.test(f)).map(([f]) => f);
  assert.deepEqual(bad, []);
});
test('tidak ada lapisan penutup tembus pandang (tidak bekerja di dalam backdrop-blur)', () => {
  const bad = src.flatMap(([f, s]) => [...s.matchAll(/className="fixed inset-0 z-\d+( cursor-default)?"/g)].map((m) => `${f}: ${m[0]}`));
  assert.deepEqual(bad, []);
});
test('daftar saran di bawah isian tertutup saat isiannya ditinggalkan', () => {
  const bad = src.filter(([, s]) => /className="absolute [^"]*top-full[^"]*overflow-y-auto/.test(s) && !/onBlur=/.test(s) && !/useClickAway[<(]/.test(s)).map(([f]) => f);
  assert.deepEqual(bad, []);
});
