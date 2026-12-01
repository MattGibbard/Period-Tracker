import { merge, sameRecord, type Stamped } from '../shared/merge';
import type { DayEntry, Settings, SyncDay, SyncRequest, SyncResponse } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/types';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** The passphrase that unlocks the app. Set as a secret in Cloudflare. */
  BLOOM_PASSPHRASE?: string;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS days (date TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL, rev INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS days_rev ON days(rev)`,
  `CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL, updated_at INTEGER NOT NULL, rev INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sent (key TEXT PRIMARY KEY, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS login_failures (at INTEGER NOT NULL)`,
];

// Columns added after the first release. Adding one that already exists fails harmlessly.
const ADDED_COLUMNS = [
  `ALTER TABLE days ADD COLUMN ts TEXT`,
  `ALTER TABLE settings ADD COLUMN ts TEXT`,
];

let ready: Promise<unknown> | null = null;

/** Creates and updates the tables on first use, so no migration step is needed when deploying. */
export function ensureSchema(db: D1Database): Promise<unknown> {
  if (!ready) {
    ready = (async () => {
      await db.batch(SCHEMA.map(s => db.prepare(s)));
      for (const sql of ADDED_COLUMNS) {
        try { await db.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(String(e))) throw e; }
      }
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

// Next revision across both tables, worked out inside the same statement as the write.
const NEXT_REV = `(SELECT COALESCE(MAX(r), 0) + 1 FROM (SELECT MAX(rev) AS r FROM days UNION ALL SELECT MAX(rev) AS r FROM settings))`;

type Row = { data: string; ts: string | null; updated_at: number; rev: number };
const toRec = <T extends object>(r: Row): Stamped<T> => ({ data: JSON.parse(r.data), updatedAt: r.updated_at, ts: r.ts ? JSON.parse(r.ts) : undefined });

/** Most days one sync request may carry. Keeps each request well inside D1's per-request query limit. */
export const MAX_DAYS_PER_SYNC = 25;

/**
 * Merges incoming days with what the server holds, field by field. A write
 * only lands if the row hasn't changed since it was read (checked by
 * revision); any that lost a race are read again and merged again.
 */
async function syncDays(db: D1Database, incoming: SyncDay[]): Promise<void> {
  let todo = incoming;
  for (let round = 0; todo.length && round < 4; round++) {
    const res = await db.prepare(`SELECT date, data, ts, updated_at, rev FROM days WHERE date IN (SELECT value FROM json_each(?1))`)
      .bind(JSON.stringify(todo.map(d => d.date))).all<Row & { date: string }>();
    const have = new Map(res.results.map(r => [r.date, r]));
    const writes: { day: SyncDay; stmt: D1PreparedStatement }[] = [];
    for (const d of todo) {
      const row = have.get(d.date);
      const cur = row ? toRec<DayEntry>(row) : undefined;
      const m = merge(cur, d);
      if (cur && sameRecord(cur, m)) continue;
      const stmt = row
        ? db.prepare(`UPDATE days SET data = ?2, ts = ?3, updated_at = ?4, rev = ${NEXT_REV} WHERE date = ?1 AND rev = ?5`)
          .bind(d.date, JSON.stringify(m.data), JSON.stringify(m.ts), m.updatedAt, row.rev)
        : db.prepare(`INSERT INTO days (date, data, ts, updated_at, rev) VALUES (?1, ?2, ?3, ?4, ${NEXT_REV}) ON CONFLICT(date) DO NOTHING`)
          .bind(d.date, JSON.stringify(m.data), JSON.stringify(m.ts), m.updatedAt);
      writes.push({ day: d, stmt });
    }
    if (!writes.length) return;
    const results = await db.batch(writes.map(w => w.stmt));
    todo = writes.filter((_, i) => !results[i].meta.changes).map(w => w.day);
  }
  if (todo.length) throw new Error('sync: rows kept changing, gave up');
}

async function syncSettings(db: D1Database, incoming: Stamped<Settings>): Promise<void> {
  for (let round = 0; round < 4; round++) {
    const row = await db.prepare(`SELECT data, ts, updated_at, rev FROM settings WHERE id = 1`).first<Row>();
    const cur = row ? toRec<Settings>(row) : undefined;
    const m = merge(cur, incoming);
    if (cur && sameRecord(cur, m)) return;
    const res = await (row
      ? db.prepare(`UPDATE settings SET data = ?1, ts = ?2, updated_at = ?3, rev = ${NEXT_REV} WHERE id = 1 AND rev = ?4`)
        .bind(JSON.stringify(m.data), JSON.stringify(m.ts), m.updatedAt, row.rev)
      : db.prepare(`INSERT INTO settings (id, data, ts, updated_at, rev) VALUES (1, ?1, ?2, ?3, ${NEXT_REV}) ON CONFLICT(id) DO NOTHING`)
        .bind(JSON.stringify(m.data), JSON.stringify(m.ts), m.updatedAt)).run();
    if (res.meta.changes) return;
  }
  throw new Error('sync: settings kept changing, gave up');
}

export async function sync(db: D1Database, req: SyncRequest): Promise<SyncResponse> {
  if (req.days.length) await syncDays(db, req.days);
  if (req.settings) await syncSettings(db, req.settings);

  const since = req.since || 0;
  const [rows, set, max] = await db.batch([
    db.prepare(`SELECT date, data, ts, updated_at, rev FROM days WHERE rev > ?1`).bind(since),
    db.prepare(`SELECT data, ts, updated_at, rev FROM settings WHERE id = 1 AND rev > ?1`).bind(since),
    db.prepare(`SELECT COALESCE(MAX(r), 0) AS rev FROM (SELECT MAX(rev) AS r FROM days UNION ALL SELECT MAX(rev) AS r FROM settings)`),
  ]);
  const days: SyncDay[] = (rows.results as (Row & { date: string })[]).map(r => ({ date: r.date, ...toRec<DayEntry>(r) }));
  const s = (set.results as Row[])[0];
  return {
    rev: (max.results as { rev: number }[])[0]?.rev ?? 0,
    days,
    settings: s ? toRec<Settings>(s) : undefined,
  };
}

export async function loadAll(db: D1Database): Promise<{ logs: Record<string, DayEntry>; settings: Settings }> {
  const [rows, set] = await db.batch([
    db.prepare(`SELECT date, data FROM days`),
    db.prepare(`SELECT data FROM settings WHERE id = 1`),
  ]);
  const logs: Record<string, DayEntry> = {};
  for (const r of rows.results as { date: string; data: string }[]) logs[r.date] = JSON.parse(r.data);
  const s = (set.results as { data: string }[])[0];
  return { logs, settings: { ...DEFAULT_SETTINGS, ...(s ? JSON.parse(s.data) : {}) } };
}

export async function getMeta(db: D1Database, key: string): Promise<string | null> {
  const r = await db.prepare(`SELECT value FROM meta WHERE key = ?1`).bind(key).first<{ value: string }>();
  return r ? r.value : null;
}
export async function setMeta(db: D1Database, key: string, value: string): Promise<void> {
  await db.prepare(`INSERT INTO meta (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(key, value).run();
}
