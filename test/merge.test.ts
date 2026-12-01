import { describe, expect, it } from 'vitest';
import { merge, sameRecord } from '../src/shared/merge';
import type { DayEntry } from '../src/shared/types';

describe('field-level merge', () => {
  it('keeps different fields edited on two devices', () => {
    const phone = { data: { mood: ['Calm'] } as DayEntry, ts: { mood: 100 }, updatedAt: 100 };
    const laptop = { data: { temp: 36.6 } as DayEntry, ts: { temp: 90 }, updatedAt: 90 };
    const m = merge(phone, laptop);
    expect(m.data).toEqual({ mood: ['Calm'], temp: 36.6 });
    expect(m.updatedAt).toBe(100);
    expect(merge(laptop, phone).data).toEqual(m.data);
  });

  it('lets the newer edit win when both changed the same field', () => {
    const a = { data: { flow: 'Light' } as DayEntry, ts: { flow: 100 }, updatedAt: 100 };
    const b = { data: { flow: 'Heavy' } as DayEntry, ts: { flow: 200 }, updatedAt: 200 };
    expect(merge(a, b).data.flow).toBe('Heavy');
    expect(merge(b, a).data.flow).toBe('Heavy');
  });

  it('keeps a newer removal', () => {
    const had = { data: { temp: 36.5, mood: ['Sad'] } as DayEntry, ts: { temp: 100, mood: 100 }, updatedAt: 100 };
    const removed = { data: { mood: ['Sad'] } as DayEntry, ts: { temp: 150, mood: 100 }, updatedAt: 150 };
    expect(merge(had, removed).data).toEqual({ mood: ['Sad'] });
    expect(merge(removed, had).data).toEqual({ mood: ['Sad'] });
  });

  it('treats records without stamps as edited at their overall time', () => {
    const legacy = { data: { flow: 'Medium', notes: 'old' } as DayEntry, updatedAt: 100 };
    const fresh = { data: { notes: 'new' } as DayEntry, ts: { notes: 200 }, updatedAt: 200 };
    expect(merge(legacy, fresh).data).toEqual({ flow: 'Medium', notes: 'new' });
  });

  it('is unchanged by merging the same record again', () => {
    const a = { data: { flow: 'Light', mood: ['Calm'] } as DayEntry, ts: { flow: 1, mood: 2 }, updatedAt: 2 };
    expect(sameRecord(a, merge(a, a))).toBe(true);
  });
});
