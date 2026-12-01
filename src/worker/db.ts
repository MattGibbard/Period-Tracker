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

let ready: Promise<unknown> | null = null;

/** Creates the tables on first use, so no migration step is needed when deploying. */
export function ensureSchema(db: D1Database): Promise<unknown> {
  if (!ready) ready = db.batch(SCHEMA.map(s => db.prepare(s))).catch(e => { ready = null; throw e; });
  return ready;
}

// Next revision across both tables. Each statement runs inside the batch's transaction, so revisions never collide.
const NEXT_REV = `(SELECT COALESCE(MAX(r), 0) + 1 FROM (SELECT MAX(rev) AS r FROM days UNION ALL SELECT MAX(rev) AS r FROM settings))`;

export async function sync(db: D1Database, req: SyncRequest): Promise<SyncResponse> {
  const stmts: D1PreparedStatement[] = [];
  for (const d of req.days) {
    stmts.push(db.prepare(
      `INSERT INTO days (date, data, updated_at, rev) VALUES (?1, ?2, ?3, ${NEXT_REV})
       ON CONFLICT(date) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, rev = excluded.rev
       WHERE excluded.updated_at > days.updated_at`,
    ).bind(d.date, JSON.stringify(d.data), d.updatedAt));
  }
  if (req.settings) {
    stmts.push(db.prepare(
      `INSERT INTO settings (id, data, updated_at, rev) VALUES (1, ?1, ?2, ${NEXT_REV})
       ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, rev = excluded.rev
       WHERE excluded.updated_at > settings.updated_at`,
    ).bind(JSON.stringify(req.settings.data), req.settings.updatedAt));
  }
  if (stmts.length) await db.batch(stmts);

  const since = req.since || 0;
  const [rows, set, max] = await db.batch([
    db.prepare(`SELECT date, data, updated_at FROM days WHERE rev > ?1`).bind(since),
    db.prepare(`SELECT data, updated_at FROM settings WHERE id = 1 AND rev > ?1`).bind(since),
    db.prepare(`SELECT COALESCE(MAX(r), 0) AS rev FROM (SELECT MAX(rev) AS r FROM days UNION ALL SELECT MAX(rev) AS r FROM settings)`),
  ]);
  const days: SyncDay[] = (rows.results as { date: string; data: string; updated_at: number }[])
    .map(r => ({ date: r.date, data: JSON.parse(r.data), updatedAt: r.updated_at }));
  const s = (set.results as { data: string; updated_at: number }[])[0];
  return {
    rev: (max.results as { rev: number }[])[0]?.rev ?? 0,
    days,
    settings: s ? { data: JSON.parse(s.data), updatedAt: s.updated_at } : undefined,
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
