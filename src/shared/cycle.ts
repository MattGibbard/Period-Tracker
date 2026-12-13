import type { DayEntry, Logs, Settings } from './types';

/*
 * Cycle maths shared by the app and the reminder job.
 * Dates are handled as whole day numbers (days since 1970-01-01) so the
 * maths never trips over time zones or daylight saving.
 */

const DMS = 86400000;
export const MS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const ML = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function dn(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DMS);
}
export function kd(n: number): string {
  return new Date(n * DMS).toISOString().slice(0, 10);
}
export function ymd(n: number) {
  const d = new Date(n * DMS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay() };
}
export function dnFromYMD(y: number, m: number, d: number): number {
  return Math.round(Date.UTC(y, m, d) / DMS);
}
/** Today's date key in the given time zone (defaults to the device's zone). */
export function todayKey(tz?: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const g = (t: string) => parts.find(p => p.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

export function fmt(n: number): string { const x = ymd(n); return x.d + ' ' + MS[x.m]; }
export function fmtLong(n: number): string { const x = ymd(n); return DL[x.dow] + ' ' + x.d + ' ' + ML[x.m]; }
export function plural(n: number, w: string): string { return n + ' ' + w + (n === 1 ? '' : 's'); }

export const FLOWS = ['None', 'Spotting', 'Light', 'Medium', 'Heavy'] as const;
export const MOODS = ['Happy', 'Calm', 'Energetic', 'Sensitive', 'Irritable', 'Anxious', 'Sad', 'Tired'];
export const SYMPTOMS = ['Cramps', 'Headache', 'Bloating', 'Tender breasts', 'Acne', 'Back pain', 'Nausea', 'Cravings'];
export const MUCUS = ['Dry', 'Sticky', 'Creamy', 'Watery', 'Egg white'];
export const SEX = ['None', 'Protected', 'Unprotected'] as const;
export const ENERGY = ['Low', 'Medium', 'High'] as const;
export const SPOT: [string, string][] = [['Pink', '#F2A1B6'], ['Red', '#C8102E'], ['Brown', '#8B5A2B'], ['Dark brown', '#4A2C1A']];

export type DayType = 'period' | 'predicted' | 'fertile' | 'ovulation' | 'low' | 'spotting' | 'pregnancy' | 'due';
export const TYPE_LABEL: Record<DayType, string> = {
  period: 'Period', predicted: 'Predicted period', fertile: 'Fertile window',
  ovulation: 'Ovulation (estimated)', low: 'Lower chance of pregnancy', spotting: 'Spotting',
  pregnancy: 'Pregnancy', due: 'Due date',
};

export interface Period { start: number; end: number; len: number }

export interface Derived {
  t: number;
  hasData: boolean;
  periods: Period[];
  /** Cycle lengths between consecutive logged periods. */
  cl: number[];
  cycMin: number | null;
  cycMax: number | null;
  cycCount: number;
  perCount: number;
  avgCycle: number;
  avgPeriod: number;
  cycleLen: number;
  periodLen: number;
  start: number;
  cycleDay: number;
  late: number;
  nextStart: number;
  ov: number;
  fS: number;
  fE: number;
  pred: number[];
  inPeriod: boolean;
  /**
   * 'pregnant' while a pregnancy is tracked, 'after' once it has ended but no
   * period has been logged since, otherwise 'none'. Predictions are paused
   * unless this is 'none'.
   */
  preg: 'none' | 'pregnant' | 'after';
  typeOf: (d: number) => DayType;
  fertOf: (d: number) => DayType;
  cycleDayOf: (d: number) => number | null;
}

/**
 * Works out periods, averages and predictions from the logged days.
 * Bleeding days less than three days apart count as one period. Averages use
 * up to the last six cycles. Ovulation is estimated 14 days before the next
 * period, with a fertile window from five days before to one day after.
 */
export function derive(
  logs: Logs,
  S: Pick<Settings, 'cycleLength' | 'periodLength' | 'showFertile' | 'showPredictions'> & Partial<Pick<Settings, 'pregStart' | 'pregEnd'>>,
  today: string,
): Derived {
  const t = dn(today);
  // A tracked pregnancy, dated from the first day of the last period.
  const pS = S.pregStart ? dn(S.pregStart) : null;
  const pE = S.pregStart && S.pregEnd ? dn(S.pregEnd) : null;
  const keys = Object.keys(logs);
  const fk = keys.filter(k => logs[k]?.flow && logs[k].flow !== 'Spotting' && dn(k) <= t).map(dn).sort((a, b) => a - b);
  const sk = keys.filter(k => logs[k]?.flow === 'Spotting').map(dn);

  const periods: Period[] = [];
  let cur: Period | null = null;
  for (const d of fk) {
    if (cur && d - cur.end <= 2) cur.end = d;
    else { cur = { start: d, end: d, len: 1 }; periods.push(cur); }
  }
  periods.forEach(p => { p.len = p.end - p.start + 1; });

  const cl: number[] = [];
  // Leave out the gap that spans a pregnancy, so it doesn't skew the averages.
  const spansPreg = (a: number, b: number) => pS != null && a <= pS + 14 && b > pS + 14;
  for (let i = 1; i < periods.length; i++) {
    if (!spansPreg(periods[i - 1].start, periods[i].start)) cl.push(periods[i].start - periods[i - 1].start);
  }
  const avg = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
  const r = cl.slice(-6);
  const avgCycle = r.length ? avg(r) : S.cycleLength;
  // The latest period may still be going, so leave it out of the average once there are others.
  const done = periods.length > 1 ? periods.slice(0, -1).slice(-6) : periods;
  const avgPeriod = done.length ? avg(done.map(p => p.len)) : S.periodLength;
  const cycleLen = avgCycle;
  const periodLen = avgPeriod;
  const cycMin = r.length ? Math.min(...r) : null;
  const cycMax = r.length ? Math.max(...r) : null;

  const last = periods[periods.length - 1];
  const preg: Derived['preg'] = pS == null ? 'none'
    : pE == null ? 'pregnant'
    : last && last.start > pE ? 'none' : 'after';
  const paused = preg !== 'none';
  const start = last ? last.start : t;
  const cycleDay = t - start + 1;
  const late = last && !paused ? Math.max(0, cycleDay - cycleLen) : 0;
  const nextStart = late > 0 ? t + 1 : start + cycleLen;
  const ov = nextStart - 14, fS = ov - 5, fE = ov + 1;
  const pred: number[] = [];
  for (let i = 0; i < 14; i++) pred.push(nextStart + i * cycleLen);

  const all = periods.map(p => p.start).concat(last && !paused ? pred : []);
  const map = new Map<number, DayType>();
  if (last) {
    for (let i = 1; i < all.length; i++) {
      if (spansPreg(all[i - 1], all[i])) continue;
      const o = all[i] - 14;
      for (let j = -5; j <= 1; j++) map.set(o + j, j === 0 ? 'ovulation' : 'fertile');
    }
    if (!paused) {
      pred.forEach(p => { for (let j = 0; j < periodLen; j++) map.set(p + j, 'predicted'); });
      if (t - last.end <= 1 && last.len < periodLen) {
        for (let j = last.len; j < periodLen; j++) { const d = last.start + j; if (d > t) map.set(d, 'predicted'); }
      }
    }
  }
  if (pS != null) {
    const to = pE ?? t;
    for (let d = pS; d <= to; d++) map.set(d, 'pregnancy');
    if (pE == null) map.set(pS + 280, 'due');
  }
  const base = new Map(map);
  sk.forEach(d => { if (map.get(d) !== 'period') map.set(d, 'spotting'); });
  fk.forEach(d => map.set(d, 'period'));

  const typeOf = (d: number): DayType => {
    let ty = map.get(d) || 'low';
    if (!S.showFertile && (ty === 'fertile' || ty === 'ovulation')) ty = 'low';
    if (!S.showPredictions && ty === 'predicted') ty = 'low';
    return ty;
  };
  const fertOf = (d: number): DayType => {
    let ty = base.get(d) || 'low';
    if (!S.showFertile && (ty === 'fertile' || ty === 'ovulation')) ty = 'low';
    return ty;
  };
  const cycleDayOf = (d: number): number | null => {
    let s: number | null = null;
    for (const x of all) if (d >= x) s = x;
    // No cycle days during a pregnancy, or after one until the next period.
    if (s != null && pS != null && d >= pS && s <= pS + 14) return null;
    return s != null ? d - s + 1 : null;
  };
  const inPeriod = !paused && !!last && cycleDay <= Math.max(periodLen, last.len) && t - last.end <= 1;

  return {
    t, hasData: !!last, periods, cl, cycMin, cycMax, cycCount: r.length, perCount: done.length,
    avgCycle, avgPeriod, cycleLen, periodLen, start, cycleDay, late, nextStart, ov, fS, fE, pred,
    inPeriod, preg, typeOf, fertOf, cycleDayOf,
  };
}

export function cToUnit(c: number, u: 'C' | 'F'): string {
  return u === 'F' ? (c * 9 / 5 + 32).toFixed(1) + '°F' : c.toFixed(2) + '°C';
}

export function isEmpty(e: DayEntry | undefined): boolean {
  return !e || Object.keys(e).length === 0;
}

/** Drops empty fields so an entry only holds what was actually logged. */
export function clean(e: DayEntry): DayEntry {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e)) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    out[k] = v;
  }
  return out as DayEntry;
}

export function summary(e: DayEntry | undefined, u: 'C' | 'F'): string[] {
  const out: string[] = [];
  if (!e) return out;
  if (e.flow === 'Spotting') out.push('Spotting' + (e.spotColor ? ' · ' + e.spotColor.toLowerCase() : ''));
  else if (e.flow) out.push(e.flow + ' flow');
  if (e.sex) out.push('Sex · ' + e.sex.toLowerCase());
  if (e.temp != null) out.push(cToUnit(e.temp, u));
  (e.mood || []).forEach(m => out.push(m));
  (e.symptoms || []).forEach(m => out.push(m));
  for (const [k, v] of Object.entries(e.pregSymptoms || {})) out.push(k + ' · ' + (['', 'mild', 'moderate', 'severe'][v] || ''));
  if (e.mucus) out.push(e.mucus + ' mucus');
  if (e.energy) out.push(e.energy + ' energy');
  if (e.sleep != null) out.push(e.sleep + 'h sleep');
  if (e.notes) out.push('Note');
  return out;
}
