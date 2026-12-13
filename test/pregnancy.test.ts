import { describe, expect, it } from 'vitest';
import { derive, dn, kd } from '../src/shared/cycle';
import { dueDate, pregDay, weekGuide, WEEKS, weeksDays } from '../src/shared/pregnancy';
import type { Logs } from '../src/shared/types';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import { dueReminders } from '../src/worker/reminders';

function periods(...starts: string[]): Logs {
  const logs: Logs = {};
  for (const s of starts) for (let i = 0; i < 5; i++) logs[kd(dn(s) + i)] = { flow: 'Medium' };
  return logs;
}

describe('pregnancy dating', () => {
  it('counts weeks and days from the first day of the last period', () => {
    const p = pregDay('2026-06-01', dn('2026-11-19'));
    expect(p.days).toBe(171);
    expect(p.week).toBe(24);
    expect(p.day).toBe(3);
    expect(p.trimester).toBe(2);
    expect(kd(p.due)).toBe('2027-03-08');
    expect(kd(dueDate('2026-06-01'))).toBe('2027-03-08');
  });

  it('switches trimester at weeks 14 and 28', () => {
    expect(pregDay('2026-01-01', dn('2026-01-01') + 13 * 7 + 6).trimester).toBe(1);
    expect(pregDay('2026-01-01', dn('2026-01-01') + 14 * 7).trimester).toBe(2);
    expect(pregDay('2026-01-01', dn('2026-01-01') + 28 * 7).trimester).toBe(3);
  });

  it('writes weeks and days in words', () => {
    expect(weeksDays(171)).toBe('24 weeks 3 days');
    expect(weeksDays(7)).toBe('1 week');
    expect(weeksDays(1)).toBe('1 day');
  });

  it('has a guide for every week from 4 to 42 that keeps growing', () => {
    expect(WEEKS.map(w => w.week)).toEqual(Array.from({ length: 39 }, (_, i) => i + 4));
    expect(weekGuide(3)).toBeNull();
    expect(weekGuide(50)!.week).toBe(42);
    for (let i = 1; i < WEEKS.length; i++) expect(WEEKS[i].g).toBeGreaterThanOrEqual(WEEKS[i - 1].g);
    for (const w of WEEKS) expect(w.baby.length + w.you.length).toBeGreaterThanOrEqual(3);
  });
});

describe('cycle maths around a pregnancy', () => {
  const S = { ...DEFAULT_SETTINGS, pregStart: '2026-05-04' };

  it('pauses predictions and shades the pregnancy while pregnant', () => {
    const D = derive(periods('2026-04-06', '2026-05-04'), S, '2026-09-01');
    expect(D.preg).toBe('pregnant');
    expect(D.late).toBe(0);
    expect(D.inPeriod).toBe(false);
    expect(D.typeOf(dn('2026-08-01'))).toBe('pregnancy');
    expect(D.typeOf(dn('2026-05-05'))).toBe('period');
    expect(D.typeOf(dueDate('2026-05-04'))).toBe('due');
    expect(D.typeOf(dn('2026-10-01'))).toBe('low');
    expect(D.cycleDayOf(dn('2026-08-01'))).toBeNull();
    // The cycle before the pregnancy still shows its fertile window.
    expect(D.typeOf(dn('2026-04-20'))).toBe('ovulation');
  });

  it('waits for a first period after the pregnancy ends', () => {
    const D = derive(periods('2026-04-06', '2026-05-04'), { ...S, pregEnd: '2027-02-05' }, '2027-03-01');
    expect(D.preg).toBe('after');
    expect(D.late).toBe(0);
    expect(D.typeOf(dn('2027-03-10'))).toBe('low');
    expect(D.typeOf(dn('2026-12-01'))).toBe('pregnancy');
    expect(D.cycleDayOf(dn('2027-03-01'))).toBeNull();
  });

  it('resumes predictions and leaves the pregnancy out of the averages', () => {
    const D = derive(periods('2026-03-09', '2026-04-06', '2026-05-04', '2027-05-03', '2027-05-31'), { ...S, pregEnd: '2027-02-05' }, '2027-06-10');
    expect(D.preg).toBe('none');
    expect(D.cl).toEqual([28, 28, 28]);
    expect(D.avgCycle).toBe(28);
    expect(kd(D.nextStart)).toBe('2027-06-28');
    expect(D.cycleDayOf(dn('2027-06-10'))).toBe(11);
  });
});

describe('pregnancy reminders', () => {
  const S = { ...DEFAULT_SETTINGS, remindPregWeek: true, remindPeriod: true, discreet: false, pregStart: '2026-06-01' };

  it('sends a weekly update at 9am on the first day of each week', () => {
    const due = dueReminders(S, periods('2026-06-01'), new Date('2026-11-16T09:05:00Z'));
    expect(due.map(r => r.key)).toEqual(['preg:2026-11-16']);
    expect(due[0].body).toBe('You’re 24 weeks pregnant today. See what’s new this week.');
    expect(dueReminders(S, {}, new Date('2026-11-17T09:05:00Z'))).toEqual([]);
    expect(dueReminders({ ...S, discreet: true }, {}, new Date('2026-11-16T09:05:00Z'))[0].body).toBe('You have a reminder from Bloom.');
  });

  it('stops once the pregnancy has ended, and skips the period reminder until a new period', () => {
    expect(dueReminders({ ...S, pregEnd: '2026-11-01' }, periods('2026-06-01'), new Date('2026-11-16T09:05:00Z'))).toEqual([]);
  });
});
