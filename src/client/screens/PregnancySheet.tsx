import { useEffect, useRef, useState } from 'preact/hooks';
import { dn, fmt, fmtLong, kd } from '../../shared/cycle';
import { PREG_DISCLAIMER, pregDay, weeksDays } from '../../shared/pregnancy';
import type { Settings } from '../../shared/types';
import type { Ctx } from '../App';
import { updateSettings } from '../store';

/** Longest pregnancy the start date can describe: 44 weeks. */
const MAX_DAYS = 44 * 7;

/** Starts pregnancy tracking (from the first day of the last period) or ends it. */
export function PregnancySheet({ ctx, kind, onClose }: { ctx: Ctx; kind: 'start' | 'end'; onClose: () => void }) {
  const { D, S, t, tk } = ctx;
  const first = useRef<HTMLInputElement>(null);

  // Suggest the most recent logged period, if it's recent enough to be the one.
  const last = D.periods[D.periods.length - 1];
  const suggested = last && t - last.start <= MAX_DAYS ? kd(last.start) : '';
  const [date, setDate] = useState(kind === 'start' ? suggested : tk);
  const [outcome, setOutcome] = useState<Settings['pregOutcome']>('');

  useEffect(() => {
    first.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, []);

  const isDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const d = isDate ? dn(date) : NaN;
  const minStart = kd(t - MAX_DAYS);
  const startValid = isDate && d <= t && t - d <= MAX_DAYS;
  const endValid = isDate && d <= t && !!S.pregStart && d >= dn(S.pregStart);

  const backdrop = (body: preact.ComponentChildren) => (
    <div class="sheet-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="preg-title">{body}</div>
    </div>
  );

  if (kind === 'start') {
    const p = startValid ? pregDay(date, t) : null;
    const start = () => {
      updateSettings({ pregStart: date, pregEnd: '', pregOutcome: '' });
      ctx.flash('Pregnancy tracking is on');
      ctx.go('today');
      onClose();
    };
    return backdrop(
      <>
        <div class="row">
          <h2 id="preg-title" style={{ fontSize: '20px', fontWeight: 900 }}>Track a pregnancy</h2>
          <button class="btn-link" onClick={onClose}>Cancel</button>
        </div>
        <section class="card">
          <label for="preg-start" class="label">First day of your last period</label>
          <input id="preg-start" ref={first} class="field" type="date" value={date} min={minStart} max={tk}
            onInput={ev => setDate((ev.target as HTMLInputElement).value)} />
          {suggested && date === suggested && <p class="small muted" style={{ marginTop: '8px' }}>Filled in from the last period you logged.</p>}
          {isDate && !startValid && <p class="error" style={{ marginTop: '8px' }}>Pick a day in the last 44 weeks that isn’t in the future.</p>}
          {p && (
            <p style={{ marginTop: '12px', fontSize: '15px', fontWeight: 700, lineHeight: 1.45 }}>
              That makes you {weeksDays(p.days)} pregnant, with a due date of {fmtLong(p.due)}.
            </p>
          )}
        </section>
        <section class="card">
          <p class="small" style={{ lineHeight: 1.5, color: 'var(--muted-2)' }}>
            While you’re pregnant, Bloom pauses period predictions, the fertile window and period reminders, and shows your baby’s size and development each week. Your calendar and history stay as they are.
          </p>
          <p class="small muted" style={{ marginTop: '10px', lineHeight: 1.5 }}>{PREG_DISCLAIMER}</p>
        </section>
        <button class="btn-primary" disabled={!startValid} onClick={start}>Start pregnancy tracking</button>
      </>,
    );
  }

  const end = () => {
    updateSettings({ pregEnd: date, pregOutcome: outcome });
    ctx.flash(outcome === 'birth' ? 'Congratulations. Period tracking is back on.' : outcome === 'loss' ? 'We’re so sorry. Period tracking is back on.' : 'Pregnancy tracking has ended');
    ctx.go('today');
    onClose();
  };
  const choices: [Settings['pregOutcome'], string][] = [['birth', 'Baby born'], ['loss', 'Pregnancy loss']];
  return backdrop(
    <>
      <div class="row">
        <h2 id="preg-title" style={{ fontSize: '20px', fontWeight: 900 }}>End pregnancy tracking</h2>
        <button class="btn-link" onClick={onClose}>Cancel</button>
      </div>
      <section class="card">
        <label for="preg-end" class="label">Date</label>
        <input id="preg-end" ref={first} class="field" type="date" value={date} min={S.pregStart} max={tk}
          onInput={ev => setDate((ev.target as HTMLInputElement).value)} />
        {isDate && !endValid && <p class="error" style={{ marginTop: '8px' }}>Pick a day between {S.pregStart ? fmt(dn(S.pregStart)) : 'the start'} and today.</p>}
      </section>
      <section class="card">
        <h3 class="h2">What happened?</h3>
        <p class="small muted" style={{ marginTop: '4px' }}>Optional. You don’t have to say.</p>
        <div class="chips">
          {choices.map(([v, label]) => (
            <button class={`chip${outcome === v ? ' on' : ''}`} aria-pressed={outcome === v} onClick={() => setOutcome(outcome === v ? '' : v)}>{label}</button>
          ))}
        </div>
        <p class="small" style={{ marginTop: '14px', lineHeight: 1.5, color: 'var(--muted-2)' }}>
          Period tracking comes back on. Bloom will wait for your first period before predicting again, since it can take a while for periods to return. The symptoms and notes you logged stay in your calendar.
        </p>
      </section>
      <button class="btn-primary" disabled={!endValid} onClick={end}>End pregnancy tracking</button>
    </>,
  );
}
