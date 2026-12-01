import type { Env } from './db';

const COOKIE = 'bloom_session';
const MAX_AGE = 400 * 24 * 3600; // the longest browsers allow
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

const enc = new TextEncoder();

function b64url(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Session tokens are signed with a key made from the passphrase, so changing the passphrase signs every device out. */
async function key(passphrase: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('bloom-session:' + passphrase));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function sign(passphrase: string, issued: string): Promise<string> {
  return b64url(await crypto.subtle.sign('HMAC', await key(passphrase), enc.encode(issued)));
}

function equal(a: string, b: string): boolean {
  const x = enc.encode(a), y = enc.encode(b);
  if (x.length !== y.length) return false;
  return crypto.subtle.timingSafeEqual(x, y);
}

function readCookie(req: Request, name: string): string | null {
  const h = req.headers.get('Cookie') || '';
  for (const part of h.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export async function isSignedIn(req: Request, env: Env): Promise<boolean> {
  if (!env.BLOOM_PASSPHRASE) return false;
  const c = readCookie(req, COOKIE);
  if (!c) return false;
  const [issued, sig] = c.split('.');
  if (!issued || !sig) return false;
  return equal(sig, await sign(env.BLOOM_PASSPHRASE, issued));
}

function cookie(value: string, maxAge: number, secure: boolean): string {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

export async function login(req: Request, env: Env): Promise<Response> {
  if (!env.BLOOM_PASSPHRASE) {
    return Response.json({ error: 'not_configured' }, { status: 503 });
  }
  const db = env.DB;
  const now = Date.now();
  const recent = await db.prepare(`SELECT COUNT(*) AS n FROM login_failures WHERE at > ?1`).bind(now - FAILURE_WINDOW_MS).first<{ n: number }>();
  if ((recent?.n ?? 0) >= MAX_FAILURES) {
    return Response.json({ error: 'too_many_attempts' }, { status: 429 });
  }
  let passphrase = '';
  try { passphrase = String(((await req.json()) as { passphrase?: unknown }).passphrase ?? ''); } catch { /* empty body */ }

  // Compare signatures rather than the raw strings so the check takes the same time whatever was typed.
  const probe = 'check';
  const ok = equal(await sign(passphrase.trim(), probe), await sign(env.BLOOM_PASSPHRASE.trim(), probe));
  if (!ok) {
    await db.batch([
      db.prepare(`INSERT INTO login_failures (at) VALUES (?1)`).bind(now),
      db.prepare(`DELETE FROM login_failures WHERE at < ?1`).bind(now - FAILURE_WINDOW_MS),
    ]);
    return Response.json({ error: 'wrong_passphrase' }, { status: 401 });
  }
  const issued = String(now);
  const secure = new URL(req.url).protocol === 'https:';
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json', 'Set-Cookie': cookie(`${issued}.${await sign(env.BLOOM_PASSPHRASE, issued)}`, MAX_AGE, secure) },
  });
}

export function logout(req: Request): Response {
  const secure = new URL(req.url).protocol === 'https:';
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json', 'Set-Cookie': cookie('', 0, secure) },
  });
}
