import { clean } from '../shared/cycle';
import { merge, stampsOf, type Stamped } from '../shared/merge';
import type { DayEntry, Logs, Settings, SyncRequest, SyncResponse } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/types';

/*
 * Local-first store. Every change is saved on this device straight away and
 * queued; the queue is sent to the server whenever there is a connection.
 * Each field of a day (and of the settings) carries the time it was last
 * edited, so edits to different fields on different devices are all kept,
 * and only a field changed on two devices is decided by the newer edit.
 */

type Rec = Stamped<DayEntry>;
export type AuthState = 'checking' | 'signed-in' | 'signed-out' | 'not-configured';

interface Persisted {
  days: Record<string, Rec>;
  settings: Stamped<Settings>;
  pendingDays: string[];
  pendingSettings: boolean;
  rev: number;
  lastSync: number | null;
}

const KEY = 'bloom:v1';
/** Matches the server's limit on days per request. */
const CHUNK = 25;

function load(): Persisted {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Persisted;
      p.settings.data = { ...DEFAULT_SETTINGS, ...p.settings.data };
      return p;
    }
  } catch { /* fall through to a fresh store */ }
  return fresh();
}

function fresh(): Persisted {
  let tz = DEFAULT_SETTINGS.tz;
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch { /* keep default */ }
  // No stamps yet, so anything already on the server wins over these defaults.
  return { days: {}, settings: { data: { ...DEFAULT_SETTINGS, tz }, updatedAt: 0, ts: {} }, pendingDays: [], pendingSettings: false, rev: 0, lastSync: null };
}

let P = load();
let logsCache: Logs | null = null;
let auth: AuthState = 'checking';
let syncing = false;
let offline = typeof navigator !== 'undefined' && !navigator.onLine;
let version = 0;
const listeners = new Set<() => void>();

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* storage full or blocked */ }
}
function emit() {
  version++;
  listeners.forEach(l => l());
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function getVersion() { return version; }

export function getLogs(): Logs {
  if (!logsCache) {
    logsCache = {};
    for (const [k, r] of Object.entries(P.days)) if (Object.keys(r.data).length) logsCache[k] = r.data;
  }
  return logsCache;
}
export function getSettings(): Settings { return P.settings.data; }
export function getAuth(): AuthState { return auth; }
export function getSyncInfo() {
  return { syncing, offline, lastSync: P.lastSync, pending: P.pendingDays.length + (P.pendingSettings ? 1 : 0) };
}

/** New record with a fresh stamp on every field whose value changed. */
function restamp<T extends object>(prev: Stamped<T> | undefined, next: T, now: number): Stamped<T> {
  const ts = { ...(prev ? stampsOf(prev) : {}) };
  const before = (prev?.data || {}) as Record<string, unknown>;
  const after = next as Record<string, unknown>;
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) ts[k] = now;
  }
  const all = Object.values(ts);
  return { data: next, ts, updatedAt: all.length ? Math.max(...all) : now };
}

function changed() {
  logsCache = null;
  persist();
  emit();
  scheduleSync();
}

export function updateDay(date: string, patch: Partial<Record<keyof DayEntry, unknown>>) {
  const prev = P.days[date];
  P.days[date] = restamp(prev, clean({ ...(prev?.data || {}), ...patch } as DayEntry), Date.now());
  if (!P.pendingDays.includes(date)) P.pendingDays.push(date);
  changed();
}

export function setDays(dates: string[], make: (cur: DayEntry) => DayEntry) {
  const now = Date.now();
  for (const date of dates) {
    const prev = P.days[date];
    P.days[date] = restamp(prev, clean(make(prev?.data || {})), now);
    if (!P.pendingDays.includes(date)) P.pendingDays.push(date);
  }
  changed();
}

export function updateSettings(patch: Partial<Settings>) {
  P.settings = restamp(P.settings, { ...P.settings.data, ...patch }, Date.now());
  P.pendingSettings = true;
  changed();
}

// ---------- server ----------

let timer: ReturnType<typeof setTimeout> | undefined;
export function scheduleSync(delay = 800) {
  clearTimeout(timer);
  timer = setTimeout(() => { void syncNow(); }, delay);
}

let inflight: Promise<void> | null = null;
export function syncNow(): Promise<void> {
  if (inflight) return inflight.then(() => syncNow());
  if (auth !== 'signed-in') return Promise.resolve();
  inflight = syncAll().finally(() => { inflight = null; });
  return inflight;
}

async function syncAll() {
  syncing = true;
  emit();
  try {
    // Send the queue in chunks; stop at the first failure and retry later.
    for (let i = 0; i < 200; i++) {
      const more = await syncChunk();
      if (!more) break;
    }
  } finally {
    syncing = false;
    emit();
  }
}

/** Sends one chunk of queued changes and merges in what the server has. Returns true if more is queued. */
async function syncChunk(): Promise<boolean> {
  const sentDays = P.pendingDays.slice(0, CHUNK).filter(d => P.days[d]);
  const sentAt: Record<string, number> = {};
  const body: SyncRequest = {
    since: P.rev,
    days: sentDays.map(d => { const r = P.days[d]; sentAt[d] = r.updatedAt; return { date: d, data: r.data, updatedAt: r.updatedAt, ts: stampsOf(r) }; }),
  };
  const settingsAt = P.settings.updatedAt;
  if (P.pendingSettings) body.settings = { ...P.settings, ts: stampsOf(P.settings) };

  try {
    const res = await fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
    if (res.status === 401) { auth = 'signed-out'; return false; }
    if (!res.ok) throw new Error('sync ' + res.status);
    const data = (await res.json()) as SyncResponse;
    offline = false;

    // Anything edited while the request was in flight stays queued.
    const sent = new Set(sentDays);
    P.pendingDays = P.pendingDays.filter(d => !sent.has(d) || P.days[d]?.updatedAt !== sentAt[d]);
    if (P.pendingSettings && P.settings.updatedAt === settingsAt) P.pendingSettings = false;

    for (const { date, ...rec } of data.days) P.days[date] = merge(P.days[date], rec);
    if (data.settings) {
      const m = merge(P.settings, data.settings);
      P.settings = { ...m, data: { ...DEFAULT_SETTINGS, ...m.data } };
    }
    P.rev = Math.max(P.rev, data.rev);
    P.lastSync = Date.now();
    logsCache = null;
    persist();
    emit();
    return P.pendingDays.length > 0 && sentDays.length > 0;
  } catch {
    offline = true;
    return false;
  }
}

export async function checkSession(): Promise<void> {
  try {
    const res = await fetch('/api/session', { credentials: 'same-origin' });
    if (res.ok) auth = 'signed-in';
    else if (res.status === 503) auth = 'not-configured';
    else if (res.status === 401) auth = 'signed-out';
    else throw new Error();
  } catch {
    // Offline: if this device has signed in before, carry on with local data.
    auth = P.lastSync ? 'signed-in' : 'signed-out';
    offline = true;
  }
  emit();
  if (auth === 'signed-in') void syncNow();
}

export async function signIn(passphrase: string): Promise<'ok' | 'wrong' | 'locked' | 'not-configured' | 'offline'> {
  try {
    const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passphrase }), credentials: 'same-origin' });
    if (res.ok) {
      auth = 'signed-in';
      emit();
      await syncNow();
      return 'ok';
    }
    if (res.status === 429) return 'locked';
    if (res.status === 503) return 'not-configured';
    return 'wrong';
  } catch {
    return 'offline';
  }
}

export async function signOut(): Promise<void> {
  await syncNow();
  try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }); } catch { /* clear locally anyway */ }
  P = fresh();
  logsCache = null;
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  auth = 'signed-out';
  emit();
}

export function startBackgroundSync() {
  window.addEventListener('online', () => { offline = false; emit(); void syncNow(); });
  window.addEventListener('offline', () => { offline = true; emit(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncNow(); });
  setInterval(() => { if (document.visibilityState === 'visible') void syncNow(); }, 60_000);
}
