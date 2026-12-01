import type { SyncRequest } from '../shared/types';
import { isSignedIn, login, logout } from './auth';
import { ensureSchema, MAX_DAYS_PER_SYNC, sync, type Env } from './db';
import { runReminders, saveSubscription, sendTest, vapidKeys } from './reminders';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function api(req: Request, env: Env, path: string): Promise<Response> {
  await ensureSchema(env.DB);

  if (path === '/api/login' && req.method === 'POST') return login(req, env);
  if (path === '/api/logout' && req.method === 'POST') return logout(req);
  if (path === '/api/session') {
    if (!env.BLOOM_PASSPHRASE) return json({ error: 'not_configured' }, 503);
    return (await isSignedIn(req, env)) ? json({ ok: true }) : json({ error: 'signed_out' }, 401);
  }

  if (!(await isSignedIn(req, env))) return json({ error: 'signed_out' }, 401);

  if (path === '/api/sync' && req.method === 'POST') {
    const body = (await req.json()) as SyncRequest;
    if (!Array.isArray(body.days) || body.days.length > MAX_DAYS_PER_SYNC) return json({ error: 'bad_request' }, 400);
    for (const d of body.days) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || typeof d.updatedAt !== 'number' || typeof d.data !== 'object' || (d.ts != null && typeof d.ts !== 'object')) return json({ error: 'bad_request' }, 400);
    }
    return json(await sync(env.DB, body));
  }
  if (path === '/api/push/key') return json({ publicKey: (await vapidKeys(env)).publicKey });
  if (path === '/api/push/subscribe' && req.method === 'POST') {
    return (await saveSubscription(env, req, await req.json())) ? json({ ok: true }) : json({ error: 'bad_request' }, 400);
  }
  if (path === '/api/push/unsubscribe' && req.method === 'POST') {
    const { endpoint } = (await req.json()) as { endpoint?: string };
    if (endpoint) await env.DB.prepare(`DELETE FROM push_subs WHERE endpoint = ?1`).bind(endpoint).run();
    return json({ ok: true });
  }
  if (path === '/api/push/test' && req.method === 'POST') return json({ sent: await sendTest(env) });

  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      // Cookies are SameSite=Strict, and this blocks cross-site form posts too.
      const origin = req.headers.get('Origin');
      if (req.method !== 'GET' && origin && origin !== url.origin) return json({ error: 'forbidden' }, 403);
      try {
        return await api(req, env, url.pathname);
      } catch (e) {
        console.error(e);
        return json({ error: 'server_error' }, 500);
      }
    }
    return env.ASSETS.fetch(req);
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(ensureSchema(env.DB).then(() => runReminders(env)));
  },
} satisfies ExportedHandler<Env>;
