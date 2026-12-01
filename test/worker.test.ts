import { describe, expect, it } from 'vitest';
import { dn, kd } from '../src/shared/cycle';
import type { Logs } from '../src/shared/types';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import { dueReminders, localNow } from '../src/worker/reminders';
import { b64urlDecode, b64urlEncode, encryptPayload } from '../src/worker/webpush';

const enc = new TextEncoder();

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, len * 8));
}

describe('web push encryption', () => {
  it('round-trips through the receiving side of RFC 8291', async () => {
    const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
    const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey) as ArrayBuffer);
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const body = await encryptPayload({ endpoint: 'https://push.example/x', p256dh: b64urlEncode(uaPublic), auth: b64urlEncode(auth) }, enc.encode('{"title":"hi"}'));

    const salt = body.slice(0, 16);
    const idlen = body[20];
    const asPublic = body.slice(21, 21 + idlen);
    const ct = body.slice(21 + idlen);
    const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey } as unknown as SubtleCryptoDeriveKeyAlgorithm, ua.privateKey, 256));
    const info = new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPublic, ...asPublic]);
    const ikm = await hkdf(auth, ecdh, info, 32);
    const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
    const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
    const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
    expect(plain[plain.length - 1]).toBe(2);
    expect(new TextDecoder().decode(plain.slice(0, -1))).toBe('{"title":"hi"}');
  });

  it('base64url round-trips', () => {
    const b = crypto.getRandomValues(new Uint8Array(65));
    expect(b64urlDecode(b64urlEncode(b))).toEqual(b);
  });
});

describe('reminders', () => {
  it('reads local time in London across the clock change', () => {
    expect(localNow('Europe/London', new Date('2026-07-01T19:30:00Z'))).toEqual({ date: '2026-07-01', minutes: 20 * 60 + 30 });
    expect(localNow('Europe/London', new Date('2026-12-01T20:05:00Z'))).toEqual({ date: '2026-12-01', minutes: 20 * 60 + 5 });
  });

  it('sends the period reminder two days before, at 9am', () => {
    const logs: Logs = {};
    for (const s of ['2026-10-03', '2026-10-31']) for (let i = 0; i < 5; i++) logs[kd(dn(s) + i)] = { flow: 'Medium' };
    // next period: 28 Nov, so remind on 26 Nov
    const S = { ...DEFAULT_SETTINGS, remindPeriod: true, discreet: false };
    expect(dueReminders(S, logs, new Date('2026-11-26T09:10:00Z')).map(r => r.key)).toEqual(['period:2026-11-26']);
    expect(dueReminders(S, logs, new Date('2026-11-26T08:50:00Z'))).toEqual([]);
    expect(dueReminders(S, logs, new Date('2026-11-25T09:10:00Z'))).toEqual([]);
  });

  it('skips the check-in when the day is already logged and hides details when discreet', () => {
    const S = { ...DEFAULT_SETTINGS, remindLog: true, discreet: true };
    const at = new Date('2026-12-01T20:00:00Z');
    const due = dueReminders(S, {}, at);
    expect(due.map(r => r.key)).toEqual(['log:2026-12-01']);
    expect(due[0].body).toBe('You have a reminder from Bloom.');
    expect(dueReminders(S, { '2026-12-01': { mood: ['Calm'] } }, at)).toEqual([]);
  });

  it('sends the pill reminder at the chosen time', () => {
    const S = { ...DEFAULT_SETTINGS, remindPill: true, pillTime: '07:30' };
    expect(dueReminders(S, {}, new Date('2026-12-01T07:30:00Z')).map(r => r.key)).toEqual(['pill:2026-12-01']);
    expect(dueReminders(S, {}, new Date('2026-12-01T07:15:00Z'))).toEqual([]);
  });
});
