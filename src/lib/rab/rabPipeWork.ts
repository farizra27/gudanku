'use client';
/**
 * Pipa otomatis & Cek Denah di belakang layar.
 *
 * Menyusun jalur pipa butuh ratusan milidetik (beberapa detik di perangkat pelan) dan dulu dikerjakan di tempat yang
 * sama dengan klik, jadi klik berikutnya tertahan. Sekarang Web Worker yang menghitung; hasilnya disimpan di cache
 * `pipeNetOf` / `checkSite`, jadi pemakai lain tetap mendapat angka yang sama persis. Bila Worker tidak tersedia
 * (browser lama, atau berkasnya belum terunduh saat offline), semuanya dihitung langsung seperti semula.
 */
import { useEffect, useRef, useState } from 'react';
import type { RabSiteModel } from '@/types/rab';
import { assetsVersion, finishAssetRows } from './rabAssetReg';
import { checkReady, checkSite, seedChecks, type CheckIssue } from './rabCheck';
import { netReady, seedNet } from './rabPipeNet';
import type { PipeJob, PipeJobDone } from './rabPipeJob';

type Want = PipeJob['want'];
type Job = { id: number; site: RabSiteModel; want: Want; subs: Set<() => void> };

let worker: Worker | null = null;
let dead = typeof Worker === 'undefined';
let sentAssets = -1;
let seq = 0;
let busy: Job | null = null;
const queue: Job[] = [];

function giveUp() {
  dead = true;
  worker?.terminate();
  worker = null;
  const all = [...(busy ? [busy] : []), ...queue.splice(0)];
  busy = null;
  for (const j of all) j.subs.forEach((f) => f());
}

function start(): Worker | null {
  if (worker || dead) return worker;
  try {
    worker = new Worker(new URL('./rabPipe.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    dead = true;
    return null;
  }
  worker.onerror = giveUp;
  worker.onmessageerror = giveUp;
  worker.onmessage = (e: MessageEvent<PipeJobDone>) => {
    const j = busy;
    if (!j || e.data.id !== j.id) return;
    if ('error' in e.data) return giveUp();
    busy = null;
    seedNet(j.site, e.data.key, e.data.net);
    if (e.data.checks) seedChecks(j.site, e.data.checks);
    j.subs.forEach((f) => f());
    pump();
  };
  return worker;
}

function pump() {
  if (busy) return;
  // Pipa didahulukan: itu yang terlihat di denah.
  const i = queue.findIndex((q) => q.want === 'NET');
  const j = queue.splice(Math.max(0, i), 1)[0];
  if (!j) return;
  const w = start();
  if (!w) return j.subs.forEach((f) => f());
  busy = j;
  const v = assetsVersion();
  const { dxf_imports: _skip, ...site } = j.site;
  w.postMessage({ id: j.id, site, want: j.want, assets: v !== sentAssets ? finishAssetRows() : undefined } satisfies PipeJob);
  sentAssets = v;
}

const ready = (site: RabSiteModel, want: Want) => (want === 'NET' ? netReady(site) : checkReady(site));

/** Minta hitungan untuk denah ini; `done` dipanggil sekali. Mengembalikan pembatal (yang belum mulai dibuang). */
function ask(site: RabSiteModel, want: Want, done: () => void): () => void {
  let j = [...(busy ? [busy] : []), ...queue].find((q) => q.site === site && q.want === want);
  if (!j) {
    j = { id: ++seq, site, want, subs: new Set() };
    queue.push(j);
  }
  const job = j;
  job.subs.add(done);
  pump();
  return () => {
    job.subs.delete(done);
    const i = queue.indexOf(job);
    if (!job.subs.size && i >= 0) queue.splice(i, 1);
  };
}

const sameHouse = (a: RabSiteModel, b: RabSiteModel) => {
  const ids = new Set(a.rooms.map((r) => r.id));
  return b.rooms.some((r) => ids.has(r.id));
};

/**
 * Denah untuk menggambar pipa. Selama jalur pipa denah terbaru masih dihitung, pipa denah sebelumnya tetap ditampilkan.
 * Ubahan pada pipanya sendiri dihitung langsung supaya hasil seretan tidak terlihat melompat balik.
 */
export function usePipeSite(site: RabSiteModel): RabSiteModel {
  const kept = useRef(site);
  const [, redraw] = useState(0);
  const old = kept.current;
  const wait = old !== site && !dead && old.pipe_edits === site.pipe_edits && old.pipe_boxes === site.pipe_boxes && old.plumbing === site.plumbing && sameHouse(old, site) && !netReady(site);
  const shown = wait ? old : site;
  kept.current = shown;
  useEffect(() => {
    if (wait) return ask(site, 'NET', () => redraw((n) => n + 1));
  }, [site, wait]);
  return shown;
}

/** Semua peringatan Cek Denah; daftar sebelumnya tetap tampil selama yang baru dihitung. `null` = belum ada. */
export function useChecks(site: RabSiteModel, delay = 0): CheckIssue[] | null {
  const kept = useRef<CheckIssue[] | null>(null);
  const [, redraw] = useState(0);
  const has = checkReady(site);
  if (has) kept.current = checkSite(site);
  useEffect(() => {
    if (has) return;
    let stop: (() => void) | undefined;
    const done = () => {
      if (!checkReady(site)) checkSite(site); // tanpa Worker
      redraw((n) => n + 1);
    };
    const t = window.setTimeout(() => (stop = dead ? (done(), undefined) : ask(site, 'CHECK', done)), delay);
    return () => {
      window.clearTimeout(t);
      stop?.();
    };
  }, [site, has, delay]);
  return kept.current;
}
