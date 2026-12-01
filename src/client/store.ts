import { clean } from '../shared/cycle';
import type { DayEntry, Logs, Settings, SyncRequest, SyncResponse } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/types';

/*
 * Local-first store. Every change is saved on this device straight away and
 * queued; the queue is sent to the server whenever there is a connection.
 * Each day (and the settings) carries the time it was last edited, and the
 * newest edit wins when two devices changed the same thing.
 */

type Rec = { data: DayEntry; updatedAt: number };
export type AuthState = 'checking' | 'signed-in' | 'signed-out' | 'not-configured';

interface Persisted {
  days: Record<string, Rec>;
  settings: { data: Settings; updatedAt: number };
  pendingDays: string[];
  pendingSettings: boolean;
  rev: number;
  lastSync: number | null;
}

const KEY = 'bloom:v1';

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
  return { days: {}, settings: { data: { ...DEFAULT_SETTINGS, tz }, updatedAt: 0 }, pendingDays: [], pendingSettings: false, rev: 0, lastSync: null };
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

export function updateDay(date: string, patch: Partial<Record<keyof DayEntry, unknown>>) {
  const cur = P.days[date]?.data || {};
  P.days[date] = { data: clean({ ...cur, ...patch } as DayEntry), updatedAt: Date.now() };
  if (!P.pendingDays.includes(date)) P.pendingDays.push(date);
  logsCache = null;
  persist();
  emit();
  scheduleSync();
}

export function setDays(dates: string[], make: (cur: DayEntry) => DayEntry) {
  const now = Date.now();
  for (const date of dates) {
    P.days[date] = { data: clean(make(P.days[date]?.data || {})), updatedAt: now };
    if (!P.pendingDays.includes(date)) P.pendingDays.push(date);
  }
  logsCache = null;
  persist();
  emit();
  scheduleSync();
}

export function updateSettings(patch: Partial<Settings>) {
  P.settings = { data: { ...P.settings.data, ...patch }, updatedAt: Date.now() };
  P.pendingSettings = true;
  persist();
  emit();
  scheduleSync();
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
  inflight = doSync().finally(() => { inflight = null; });
  return inflight;
}

async function doSync() {
  const sentDays = P.pendingDays.slice();
  const sentAt: Record<string, number> = {};
  const body: SyncRequest = {
    since: P.rev,
    days: sentDays.filter(d => P.days[d]).map(d => { sentAt[d] = P.days[d].updatedAt; return { date: d, data: P.days[d].data, updatedAt: P.days[d].updatedAt }; }),
  };
  const settingsAt = P.settings.updatedAt;
  if (P.pendingSettings) body.settings = P.settings;

  syncing = true;
  emit();
  try {
    const res = await fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
    if (res.status === 401) { auth = 'signed-out'; return; }
    if (!res.ok) throw new Error('sync ' + res.status);
    const data = (await res.json()) as SyncResponse;
    offline = false;

    // Anything edited while the request was in flight stays queued.
    P.pendingDays = P.pendingDays.filter(d => !(d in sentAt) || P.days[d]?.updatedAt !== sentAt[d]);
    if (P.pendingSettings && P.settings.updatedAt === settingsAt) P.pendingSettings = false;

    for (const d of data.days) {
      const local = P.days[d.date];
      if (!local || d.updatedAt >= local.updatedAt) P.days[d.date] = { data: d.data, updatedAt: d.updatedAt };
    }
    if (data.settings && data.settings.updatedAt >= P.settings.updatedAt) {
      P.settings = { data: { ...DEFAULT_SETTINGS, ...data.settings.data }, updatedAt: data.settings.updatedAt };
    }
    P.rev = Math.max(P.rev, data.rev);
    P.lastSync = Date.now();
    logsCache = null;
    persist();
  } catch {
    offline = true;
  } finally {
    syncing = false;
    emit();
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
