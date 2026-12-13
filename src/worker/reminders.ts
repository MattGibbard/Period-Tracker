import { derive, dn, isEmpty, todayKey } from '../shared/cycle';
import { isPregnant, pregDay } from '../shared/pregnancy';
import type { Settings } from '../shared/types';
import { getMeta, loadAll, setMeta, type Env } from './db';
import { generateVapidKeys, sendPush, type PushMessage, type VapidKeys } from './webpush';

export async function vapidKeys(env: Env): Promise<VapidKeys> {
  const saved = await getMeta(env.DB, 'vapid');
  if (saved) return JSON.parse(saved);
  const keys = await generateVapidKeys();
  // INSERT OR IGNORE then re-read, so two first requests at once agree on one key pair.
  await env.DB.prepare(`INSERT OR IGNORE INTO meta (key, value) VALUES ('vapid', ?1)`).bind(JSON.stringify(keys)).run();
  return JSON.parse((await getMeta(env.DB, 'vapid'))!);
}

/** Local date and minutes past midnight in the given zone. */
export function localNow(tz: string, now = new Date()): { date: string; minutes: number } {
  let zone = tz;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: zone }); } catch { zone = 'Europe/London'; }
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const h = Number(parts.find(p => p.type === 'hour')!.value);
  const m = Number(parts.find(p => p.type === 'minute')!.value);
  return { date: todayKey(zone, now), minutes: h * 60 + m };
}

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

const WINDOW = 120; // a reminder can still go out up to two hours after its time

/** Which reminders are due right now. Each has a key so it is only sent once. */
export function dueReminders(S: Settings, logs: Parameters<typeof derive>[0], now = new Date()): (PushMessage & { key: string })[] {
  const { date, minutes } = localNow(S.tz, now);
  const inWindow = (at: number) => minutes >= at && minutes < at + WINDOW;
  const out: (PushMessage & { key: string })[] = [];
  const generic = 'You have a reminder from Bloom.';

  if (S.remindPeriod && inWindow(9 * 60)) {
    const D = derive(logs, S, date);
    if (D.hasData && D.preg === 'none' && D.late === 0 && D.nextStart - dn(date) === 2) {
      out.push({ key: `period:${date}`, tag: 'period', title: 'Bloom', body: S.discreet ? generic : 'Your period is due in 2 days.' });
    }
  }
  if (S.remindPregWeek && isPregnant(S) && inWindow(9 * 60)) {
    const p = pregDay(S.pregStart, dn(date));
    if (p.days > 0 && p.day === 0 && p.week >= 4 && p.week <= 42) {
      out.push({ key: `preg:${date}`, tag: 'preg', title: 'Bloom', url: '/?screen=today',
        body: S.discreet ? generic : `You’re ${p.week} weeks pregnant today. See what’s new this week.` });
    }
  }
  if (S.remindLog && inWindow(20 * 60) && isEmpty(logs[date])) {
    out.push({ key: `log:${date}`, tag: 'log', title: 'Bloom', body: S.discreet ? generic : 'How are you feeling today? Tap to log.', url: '/?screen=log' });
  }
  if (S.remindPill && inWindow(minutesOf(S.pillTime || '08:00'))) {
    out.push({ key: `pill:${date}`, tag: 'pill', title: 'Bloom', body: S.discreet ? generic : 'Time for your pill or medication.' });
  }
  return out;
}

async function sendToAll(env: Env, msg: PushMessage): Promise<number> {
  const subs = (await env.DB.prepare(`SELECT endpoint, p256dh, auth FROM push_subs`).all<{ endpoint: string; p256dh: string; auth: string }>()).results;
  if (!subs.length) return 0;
  const keys = await vapidKeys(env);
  const subject = (await getMeta(env.DB, 'origin')) || 'mailto:bloom@localhost';
  let sent = 0;
  for (const s of subs) {
    try {
      const status = await sendPush(s, msg, keys, subject);
      if (status === 404 || status === 410) await env.DB.prepare(`DELETE FROM push_subs WHERE endpoint = ?1`).bind(s.endpoint).run();
      else if (status < 300) sent++;
      else console.warn('push failed', status, new URL(s.endpoint).host);
    } catch (e) {
      console.warn('push error', e);
    }
  }
  return sent;
}

export async function runReminders(env: Env, now = new Date()): Promise<void> {
  const { logs, settings } = await loadAll(env.DB);
  for (const r of dueReminders(settings, logs, now)) {
    // Claim the key first so overlapping runs can't double-send.
    const claim = await env.DB.prepare(`INSERT OR IGNORE INTO sent (key, at) VALUES (?1, ?2)`).bind(r.key, now.getTime()).run();
    if (!claim.meta.changes) continue;
    const { key: _key, ...msg } = r;
    await sendToAll(env, msg);
  }
  await env.DB.prepare(`DELETE FROM sent WHERE at < ?1`).bind(now.getTime() - 40 * 24 * 3600 * 1000).run();
}

export async function sendTest(env: Env): Promise<number> {
  return sendToAll(env, { title: 'Bloom', body: 'Reminders are working on this device.', tag: 'test' });
}

export async function saveSubscription(env: Env, req: Request, sub: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }): Promise<boolean> {
  if (!sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth || !/^https:\/\//.test(sub.endpoint)) return false;
  await env.DB.prepare(
    `INSERT INTO push_subs (endpoint, p256dh, auth, created_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`,
  ).bind(sub.endpoint, sub.keys.p256dh, sub.keys.auth, Date.now()).run();
  // Push services want a contact for the sender; the app's own address works.
  const origin = new URL(req.url).origin;
  if (origin.startsWith('https://')) await setMeta(env.DB, 'origin', origin);
  return true;
}
