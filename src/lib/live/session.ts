/**
 * Live RaB.Ku — sesi bersama satu RAB (kursor, daftar hadir, edit bersamaan) lewat Supabase Realtime.
 *
 * Alur edit: tulisan ke Dexie di perangkat ini → selisihnya disiarkan → perangkat lain memasang selisih itu ke
 * Dexie-nya (tanpa outbox) → tampilan dimuat ulang. Penyimpanan ke cloud tetap tugas syncEngine di perangkat
 * pengirim, jadi bila Live putus aplikasi kembali ke sinkron biasa.
 *
 * Channel (privat, dijaga RLS): rab:<id>:live = hadir + kursor; rab:<id>:ops = perubahan data (khusus editor).
 */
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { db } from '@/lib/dexieDb';
import { getAuthClient } from '@/lib/supabaseClient';
import { SITE_VIEW_KEYS, markLiveTouched, onLocalWrite, onRemoteChange, runSyncCycle, writeAsRemote } from '@/lib/syncEngine';
import type { SyncOutboxEntry } from '@/types/database';
import { apply, diff, type Delta } from './delta';
import type { Level } from './access';

export type LiveCanvas = '2D' | '3D' | 'TAMPAK';
/** Posisi pandang: denah = titik tengah (m), lebar yang terlihat (m), putaran; 3D = kamera. */
export interface LiveView {
  page: string;
  dwg?: { floor: number; canvas: LiveCanvas; level3d: string; cx: number; cy: number; w: number; angle: number };
  cam?: [number, number, number, number, number];
}
/** Keadaan yang sering berubah. */
export interface LiveMotion {
  /** Kursor di denah (m) pada elevasi z (m), lantai f. null = di luar kanvas. */
  cur?: { x: number; y: number; z: number; f: number } | null;
  /** Garis tepi objek yang dipilih / sedang digeser. */
  sel?: { f: number; pts: [number, number][]; name: string } | null;
  /** Baris lembar RAB yang sedang diisi. */
  row?: string | null;
  view?: LiveView;
}
export interface LivePeer extends LiveMotion {
  cid: string;
  name: string;
  color: string;
  level: Level;
}
export type LiveStatus = 'off' | 'connecting' | 'on';

const COLORS = ['#e11d48', '#2563eb', '#059669', '#9333ea', '#ea580c', '#0891b2', '#c026d3', '#4d7c0f'];
const TABLES = ['rab_headers', 'rab_work_items', 'rab_rap_breakdowns', 'rab_addendums', 'rab_addendum_items'];
const MOTION_MS = 90;
const BATCH_MS = 40;
/** Batas aman satu pesan broadcast (paket gratis Supabase 256 KB). */
const MAX_BYTES = 180_000;

type Rec = Record<string, unknown>;
type Op = { t: string; id: string; d?: Delta; x?: 1 };
interface OpsMsg {
  cid: string;
  n: number;
  ops: Op[];
  /** Terlalu besar untuk disiarkan: penerima mengambil dari cloud. */
  pull?: 1;
}

const store = {
  status: 'off' as LiveStatus,
  me: null as { cid: string; name: string; color: string; level: Level } | null,
  peers: [] as LivePeer[],
  follow: null as string | null,
};
export type LiveState = typeof store;
let snap: LiveState = { ...store };
const subs = new Set<() => void>();
const motionSubs = new Set<() => void>();
const dataSubs = new Set<() => void>();
const siteSubs = new Set<(d: Delta) => void>();
const shareSubs = new Set<() => void>();
const emit = () => {
  snap = { ...store };
  subs.forEach((f) => f());
};
const on = <T,>(set: Set<T>) => (f: T) => {
  set.add(f);
  return () => void set.delete(f);
};
/** Daftar hadir, status & siapa yang diikuti. */
export const subscribeLive = on(subs);
export const liveSnapshot = () => snap;
/** Kursor/pandangan orang lain bergerak (sering; jangan dipakai untuk render besar). */
export const onLiveMotion = on(motionSubs);
/** Data RAB di Dexie berubah karena orang lain. */
export const onLiveData = on(dataSubs);
/** Selisih denah dari orang lain (untuk menyesuaikan riwayat Undo). */
export const onLiveSite = on(siteSubs);
/** Izin proyek ini diubah orang lain. */
export const onLiveShare = on(shareSubs);

export function setFollow(cid: string | null) {
  if (store.follow === cid) return;
  store.follow = cid;
  emit();
  motionSubs.forEach((f) => f());
}

// --- Sesi ------------------------------------------------------------------
interface Session {
  rabId: string;
  client: SupabaseClient;
  live: RealtimeChannel;
  ops: RealtimeChannel;
  motion: LiveMotion;
  off: (() => void)[];
  dead: boolean;
  shadow: Map<string, Rec>;
  pending: Map<string, SyncOutboxEntry>;
  /** Jumlah tulisan lokal sejak sesi dibuka. */
  writes: number;
  n: number;
  seen: Map<string, number>;
  chain: Promise<unknown>;
}
let ses: Session | null = null;
const cidOf = () => Math.random().toString(36).slice(2, 10);

let motionTimer: ReturnType<typeof setTimeout> | null = null;
let lastMotion = 0;
function flushMotion() {
  motionTimer = null;
  if (!ses || !store.me || store.status !== 'on' || !store.peers.length) return;
  lastMotion = Date.now();
  void ses.live.send({ type: 'broadcast', event: 'move', payload: { cid: store.me.cid, ...ses.motion } });
}
/** Kabarkan kursor / pilihan / pandangan saya. Dikirim paling sering ±11× per detik dan hanya bila ada orang lain. */
export function publishMotion(patch: LiveMotion) {
  if (!ses) return;
  Object.assign(ses.motion, patch);
  if (motionTimer || !store.peers.length) return;
  motionTimer = setTimeout(flushMotion, Math.max(0, MOTION_MS - (Date.now() - lastMotion)));
}

function syncPeers() {
  if (!ses || !store.me) return;
  const st = ses.live.presenceState() as unknown as Record<string, { cid: string; name: string; color: string; level: Level }[]>;
  const old = new Map(store.peers.map((p) => [p.cid, p]));
  const next: LivePeer[] = [];
  for (const list of Object.values(st)) {
    const p = list[list.length - 1];
    if (!p?.cid || p.cid === store.me.cid) continue;
    next.push({ ...old.get(p.cid), cid: p.cid, name: String(p.name || 'Tanpa nama').slice(0, 40), color: COLORS.includes(p.color) ? p.color : COLORS[0], level: p.level });
  }
  next.sort((a, b) => a.cid.localeCompare(b.cid));
  const joined = next.some((p) => !old.has(p.cid));
  store.peers = next;
  if (store.follow && !next.some((p) => p.cid === store.follow)) store.follow = null;
  emit();
  motionSubs.forEach((f) => f());
  if (joined) {
    // Orang baru belum tahu posisi saya, dan mungkin belum punya ubahan saya yang masih antre.
    publishMotion({});
    void runSyncCycle();
    if (!old.size) pullSoon(2500);
  }
}

/** Isi record tanpa pilihan tampilan per perangkat & tanpa nilai undefined. */
function clean(table: string, rec: Rec): Rec {
  const c = JSON.parse(JSON.stringify(rec)) as Rec;
  if (table === 'rab_headers' && c.site) for (const k of SITE_VIEW_KEYS) delete (c.site as Rec)[k];
  return c;
}

async function loadShadow(s: Session) {
  const start = s.writes;
  const m = new Map<string, Rec>();
  const put = (t: string, rows: unknown[]) => rows.forEach((r) => m.set(`${t}|${(r as { id: string }).id}`, clean(t, r as Rec)));
  const h = await db.rab_headers.get(s.rabId);
  if (h) put('rab_headers', [h]);
  const items = await db.rab_work_items.where('rab_id').equals(s.rabId).toArray();
  put('rab_work_items', items);
  put('rab_rap_breakdowns', await db.rab_rap_breakdowns.where('work_item_id').anyOf(items.map((i) => i.id)).toArray());
  const adds = await db.rab_addendums.where('rab_id').equals(s.rabId).toArray();
  put('rab_addendums', adds);
  put('rab_addendum_items', await db.rab_addendum_items.where('addendum_id').anyOf(adds.map((a) => a.id)).toArray());
  // Kabar "tulisan selesai" bisa datang sesaat setelah datanya terbaca di sini. Bila ada tulisan baru selama
  // memuat, acuan lama dipertahankan supaya tulisan itu tetap tersiar.
  await new Promise((r) => setTimeout(r, 80));
  if (s.writes === start || !s.shadow.size) s.shadow = m;
}

const enqueue = (s: Session, job: () => Promise<void>) => {
  s.chain = s.chain.then(() => (s.dead ? undefined : job())).catch((e) => console.warn('[RaB.Ku Live]', e));
};

function belongs(s: Session, t: string, r: Rec): boolean {
  if (t === 'rab_headers') return r.id === s.rabId;
  if (t === 'rab_work_items' || t === 'rab_addendums') return r.rab_id === s.rabId;
  if (t === 'rab_rap_breakdowns') return s.shadow.has(`rab_work_items|${r.work_item_id}`);
  return s.shadow.has(`rab_addendums|${r.addendum_id}`);
}

async function sendLocal(s: Session) {
  const list = [...s.pending.values()].sort((a, b) => TABLES.indexOf(a.table_name) - TABLES.indexOf(b.table_name));
  s.pending.clear();
  const ops: Op[] = [];
  for (const e of list) {
    const key = `${e.table_name}|${e.row_id}`;
    const raw = (await db.table(e.table_name).get(e.row_id)) as Rec | undefined;
    const prev = s.shadow.get(key);
    if (!raw) {
      if (prev) ops.push({ t: e.table_name, id: e.row_id, x: 1 });
      s.shadow.delete(key);
      continue;
    }
    const rec = clean(e.table_name, raw);
    if (!belongs(s, e.table_name, rec)) continue;
    const d = prev ? diff(prev, rec) : e.table_name === 'rab_headers' ? undefined : { v: rec };
    s.shadow.set(key, rec);
    if (d) ops.push({ t: e.table_name, id: e.row_id, d });
  }
  if (!ops.length || !store.me || store.me.level < 2 || store.status !== 'on' || !store.peers.length) return;
  s.n += 1;
  let msg: OpsMsg = { cid: store.me.cid, n: s.n, ops };
  if (JSON.stringify(msg).length > MAX_BYTES) {
    // Impor besar dsb.: simpan ke cloud dulu, lalu minta yang lain mengambilnya.
    await runSyncCycle();
    msg = { cid: store.me.cid, n: s.n, ops: [], pull: 1 };
  }
  await s.ops.send({ type: 'broadcast', event: 'ops', payload: msg });
}

let pullTimer: ReturnType<typeof setTimeout> | null = null;
const pullSoon = (ms: number) => {
  if (pullTimer) clearTimeout(pullTimer);
  pullTimer = setTimeout(() => void runSyncCycle(), ms);
};

async function receive(s: Session, m: OpsMsg) {
  if (!m || typeof m.cid !== 'string' || !Array.isArray(m.ops)) return;
  const last = s.seen.get(m.cid);
  // Ada pesan yang terlewat: lengkapi dari cloud setelah pengirim sempat menyimpan.
  if (last !== undefined && m.n > last + 1) pullSoon(4000);
  s.seen.set(m.cid, m.n);
  if (m.pull) return pullSoon(200);
  const ops = m.ops.filter((o) => TABLES.includes(o.t) && typeof o.id === 'string');
  if (!ops.length) return;
  let siteDelta: Delta | undefined;
  const keys = ops.map((o) => `${o.t}|${o.id}`);
  // Sebelum dan sesudah menulis: pull yang sedang berjalan pun tahu isi di sini lebih baru.
  markLiveTouched(keys);
  await writeAsRemote(TABLES, async () => {
    for (const o of ops) {
      const key = `${o.t}|${o.id}`;
      const table = db.table(o.t);
      if (o.x) {
        // Header (seluruh RAB) tidak pernah dihapus lewat Live; penghapusan versi datang dari sinkron biasa.
        if (o.t === 'rab_headers' || !s.shadow.has(key)) continue;
        await table.delete(o.id);
        s.shadow.delete(key);
        continue;
      }
      if (o.t === 'rab_headers' && !(o.d && 'o' in o.d)) continue;
      const cur = (await table.get(o.id)) as Rec | undefined;
      // Ubahan sebagian untuk baris yang sudah dihapus di sini: abaikan.
      if (!cur && !(o.d && 'v' in o.d)) continue;
      const next = apply(cur, o.d) as Rec | undefined;
      if (!next || next.id !== o.id || !belongs(s, o.t, next)) continue;
      await table.put(next);
      s.shadow.set(key, clean(o.t, apply(s.shadow.get(key), o.d) as Rec));
      if (o.t === 'rab_headers' && o.d && 'o' in o.d) siteDelta = o.d.o.site;
    }
  });
  markLiveTouched(keys);
  if (siteDelta) siteSubs.forEach((f) => f(siteDelta!));
  dataSubs.forEach((f) => f());
}

export interface JoinInput {
  rabId: string;
  name: string;
  level: Level;
}

function setStatus(st: LiveStatus) {
  if (store.status === st) return;
  store.status = st;
  emit();
}

/** Masuk sesi Live satu RAB. Mengembalikan fungsi keluar. */
export function joinLive({ rabId, name, level }: JoinInput): () => void {
  const client = getAuthClient();
  if (!client || level < 1) return () => undefined;
  const cid = cidOf();
  store.me = { cid, name, color: COLORS[parseInt(cid.slice(-3), 36) % COLORS.length], level };
  const conf = { private: true, broadcast: { self: false }, presence: { key: cid } };
  const s: Session = {
    rabId,
    client,
    live: client.channel(`rab:${rabId}:live`, { config: conf }),
    ops: client.channel(`rab:${rabId}:ops`, { config: { private: true, broadcast: { self: false } } }),
    motion: {},
    off: [],
    dead: false,
    shadow: new Map(),
    pending: new Map(),
    writes: 0,
    n: 0,
    seen: new Map(),
    chain: Promise.resolve(),
  };
  ses = s;
  setStatus('connecting');
  enqueue(s, () => loadShadow(s));

  let batch: ReturnType<typeof setTimeout> | null = null;
  s.off.push(
    onLocalWrite((entries) => {
      let hit = false;
      for (const e of entries)
        if (TABLES.includes(e.table_name)) {
          s.pending.set(e.key, e);
          s.writes += 1;
          hit = true;
        }
      if (hit && !batch)
        batch = setTimeout(() => {
          batch = null;
          enqueue(s, () => sendLocal(s));
        }, BATCH_MS);
    }),
    // Setelah sinkron biasa: samakan acuan, kecuali yang belum disiarkan.
    onRemoteChange(() => {
      enqueue(s, async () => {
        if (!s.pending.size) await loadShadow(s);
      });
    }),
    () => batch && clearTimeout(batch)
  );

  let live = false;
  let ops = false;
  const both = () => {
    if (s.dead) return;
    if (live && ops) {
      setStatus('on');
      // Ubahan sebelum masuk / selama terputus.
      pullSoon(300);
      s.seen.clear();
    } else setStatus('connecting');
  };
  void (async () => {
    try {
      await client.realtime.setAuth();
    } catch {
      /* dipasang ulang oleh supabase-js saat token diperbarui */
    }
    if (s.dead) return;
    s.live
      .on('presence', { event: 'sync' }, syncPeers)
      .on('broadcast', { event: 'move' }, ({ payload }) => {
        const p = store.peers.find((x) => x.cid === payload?.cid);
        if (!p) return;
        const { cur, sel, row, view } = payload as LiveMotion;
        const redraw = p.row !== row || p.view?.page !== view?.page || p.view?.dwg?.canvas !== view?.dwg?.canvas || p.view?.dwg?.floor !== view?.dwg?.floor;
        Object.assign(p, { cur, sel, row, view });
        motionSubs.forEach((f) => f());
        if (redraw) emit();
      })
      .on('broadcast', { event: 'share' }, () => shareSubs.forEach((f) => f()))
      .subscribe((st) => {
        live = st === 'SUBSCRIBED';
        if (live && store.me) void s.live.track(store.me);
        both();
      });
    s.ops
      .on('broadcast', { event: 'ops' }, ({ payload }) => enqueue(s, () => receive(s, payload as OpsMsg)))
      .subscribe((st) => {
        ops = st === 'SUBSCRIBED';
        both();
      });
  })();

  return () => {
    s.dead = true;
    s.off.forEach((f) => f());
    void client.removeChannel(s.live);
    void client.removeChannel(s.ops);
    if (ses !== s) return;
    ses = null;
    Object.assign(store, { status: 'off', me: null, peers: [], follow: null });
    emit();
    motionSubs.forEach((f) => f());
  };
}

/** Beri tahu yang sedang membuka RAB ini bahwa izinnya berubah. */
export function announceShare() {
  if (ses && store.status === 'on') void ses.live.send({ type: 'broadcast', event: 'share', payload: {} });
}
