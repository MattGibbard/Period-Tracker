import { useEffect, useRef, useState } from 'preact/hooks';
import { dn, fmt, kd, plural } from '../../shared/cycle';
import type { Flow } from '../../shared/types';
import type { Ctx } from '../App';
import { setDays } from '../store';

/** Quick way to back-fill a whole period: start date, length and a typical flow. */
export function PastPeriodSheet({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const [start, setStart] = useState(ctx.tk);
  const [len, setLen] = useState(ctx.D.hasData ? ctx.D.avgPeriod : 5);
  const [flow, setFlow] = useState<Flow>('Medium');
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, []);

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(start) && dn(start) <= ctx.t;
  const days = valid ? Array.from({ length: len }, (_, i) => dn(start) + i).filter(d => d <= ctx.t) : [];

  const save = () => {
    // Keep any flow already logged on those days; only fill the gaps.
    setDays(days.map(kd), cur => (cur.flow && cur.flow !== 'Spotting' ? cur : { ...cur, flow, spotColor: undefined }));
    ctx.flash('Period added for ' + fmt(days[0]) + ' – ' + fmt(days[days.length - 1]));
    onClose();
  };

  return (
    <div class="sheet-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="row">
          <h2 id="sheet-title" style={{ fontSize: '20px', fontWeight: 900 }}>Add a period</h2>
          <button class="btn-link" onClick={onClose}>Cancel</button>
        </div>
        <section class="card">
          <label for="pp-start" class="label">First day</label>
          <input id="pp-start" ref={first} class="field" type="date" value={start} max={ctx.tk}
            onInput={ev => setStart((ev.target as HTMLInputElement).value)} />
          {!valid && start && <p class="error" style={{ marginTop: '8px' }}>Pick a day that isn’t in the future.</p>}
        </section>
        <section class="card">
          <div class="row">
            <h3 class="h2">How many days</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <button class="stepper-btn" aria-label="Fewer days" onClick={() => setLen(Math.max(1, len - 1))}>−</button>
              <span style={{ fontSize: '18px', fontWeight: 900, minWidth: '52px', textAlign: 'center' }} aria-live="polite">{plural(len, 'day')}</span>
              <button class="stepper-btn" aria-label="More days" onClick={() => setLen(Math.min(14, len + 1))}>+</button>
            </div>
          </div>
          <h3 class="h3">Typical flow</h3>
          <div class="chips" style={{ marginTop: '10px' }}>
            {(['Light', 'Medium', 'Heavy'] as Flow[]).map(f => (
              <button class={`chip${flow === f ? ' on' : ''}`} aria-pressed={flow === f} onClick={() => setFlow(f)}>{f}</button>
            ))}
          </div>
          <p class="small muted" style={{ marginTop: '12px', lineHeight: 1.45 }}>You can change the flow for each day later from the calendar.</p>
        </section>
        <button class="btn-primary" disabled={!days.length} onClick={save}>
          {days.length ? `Add ${fmt(days[0])} – ${fmt(days[days.length - 1])}` : 'Add period'}
        </button>
      </div>
    </div>
  );
}
