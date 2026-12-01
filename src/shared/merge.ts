import type { Stamps } from './types';

/*
 * Field-level "newest edit wins". Each record carries a stamp per field, so
 * two devices that changed different fields of the same day both keep their
 * change, and only a field changed on both sides is decided by time.
 */

export interface Stamped<T> {
  data: T;
  updatedAt: number;
  ts?: Stamps;
}

/** Stamps for a record. Records saved before per-field stamps use their overall time for every field. */
export function stampsOf<T extends object>(r: Stamped<T>): Stamps {
  if (r.ts) return r.ts;
  const out: Stamps = {};
  for (const k of Object.keys(r.data)) out[k] = r.updatedAt;
  return out;
}

export function merge<T extends object>(a: Stamped<T> | undefined, b: Stamped<T> | undefined): Stamped<T> & { ts: Stamps } {
  if (!a && !b) throw new Error('merge needs a record');
  if (!a) return { ...b!, ts: stampsOf(b!) };
  if (!b) return { ...a, ts: stampsOf(a) };
  const ta = stampsOf(a), tb = stampsOf(b);
  const da = a.data as Record<string, unknown>, db = b.data as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  const ts: Stamps = {};
  for (const k of new Set([...Object.keys(ta), ...Object.keys(tb), ...Object.keys(da), ...Object.keys(db)])) {
    // No stamp means that side never set the field.
    const sa = ta[k] ?? 0, sb = tb[k] ?? 0;
    // On a tie, prefer b (the incoming side), so re-sending the same edit is harmless.
    const pick = sb >= sa ? db : da;
    ts[k] = Math.max(sa, sb);
    if (pick[k] !== undefined) data[k] = pick[k];
  }
  const all = Object.values(ts);
  return { data: data as T, ts, updatedAt: all.length ? Math.max(...all) : Math.max(a.updatedAt, b.updatedAt) };
}

/** Field-by-field equality, used to skip writes that change nothing. */
export function sameRecord<T extends object>(a: Stamped<T>, b: Stamped<T>): boolean {
  return JSON.stringify(sorted(a.data)) === JSON.stringify(sorted(b.data)) && JSON.stringify(sorted(stampsOf(a))) === JSON.stringify(sorted(stampsOf(b)));
}
function sorted(o: object): object {
  return Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));
}
