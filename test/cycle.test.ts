import { describe, expect, it } from 'vitest';
import { derive, dn, kd } from '../src/shared/cycle';
import type { Logs } from '../src/shared/types';
import { DEFAULT_SETTINGS } from '../src/shared/types';

function period(logs: Logs, start: string, days: number) {
  for (let i = 0; i < days; i++) logs[kd(dn(start) + i)] = { flow: 'Medium' };
}

describe('derive', () => {
  it('has no data with nothing logged', () => {
    const D = derive({}, DEFAULT_SETTINGS, '2026-12-01');
    expect(D.hasData).toBe(false);
    expect(D.periods).toEqual([]);
  });

  it('groups bleeding days into periods and averages cycles', () => {
    const logs: Logs = {};
    period(logs, '2026-09-01', 5);
    period(logs, '2026-09-29', 4); // 28-day cycle
    period(logs, '2026-10-29', 5); // 30-day cycle
    const D = derive(logs, DEFAULT_SETTINGS, '2026-11-10');
    expect(D.periods.map(p => [kd(p.start), p.len])).toEqual([['2026-09-01', 5], ['2026-09-29', 4], ['2026-10-29', 5]]);
    expect(D.cl).toEqual([28, 30]);
    expect(D.avgCycle).toBe(29);
    expect(D.cycleDay).toBe(13);
    expect(kd(D.nextStart)).toBe('2026-11-27');
    expect(kd(D.ov)).toBe('2026-11-13');
    expect(D.typeOf(dn('2026-11-13'))).toBe('ovulation');
    expect(D.typeOf(dn('2026-11-27'))).toBe('predicted');
  });

  it('treats a one-day gap as the same period', () => {
    const logs: Logs = { '2026-11-01': { flow: 'Heavy' }, '2026-11-03': { flow: 'Light' } };
    const D = derive(logs, DEFAULT_SETTINGS, '2026-11-05');
    expect(D.periods).toHaveLength(1);
    expect(D.periods[0].len).toBe(3);
  });

  it('does not count spotting as a period', () => {
    const logs: Logs = { '2026-11-01': { flow: 'Spotting' } };
    const D = derive(logs, DEFAULT_SETTINGS, '2026-11-05');
    expect(D.hasData).toBe(false);
    expect(D.typeOf(dn('2026-11-01'))).toBe('spotting');
  });

  it('reports a late period', () => {
    const logs: Logs = {};
    period(logs, '2026-10-01', 5);
    const D = derive(logs, DEFAULT_SETTINGS, '2026-11-01'); // day 32 of a 28-day cycle
    expect(D.late).toBe(4);
    expect(kd(D.nextStart)).toBe('2026-11-02');
  });

  it('works across daylight saving changes', () => {
    const logs: Logs = {};
    period(logs, '2026-03-01', 5);
    period(logs, '2026-03-29', 5); // clocks go forward in the UK on 29 March
    const D = derive(logs, DEFAULT_SETTINGS, '2026-04-02');
    expect(D.cl).toEqual([28]);
  });
});
