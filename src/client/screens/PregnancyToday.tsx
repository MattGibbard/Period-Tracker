import { useState } from 'preact/hooks';
import { fmtLong, summary } from '../../shared/cycle';
import { fmtLength, fmtWeight, HEAD_TO_HEEL_FROM, PREG_DISCLAIMER, pregDay, TRIMESTER, weekGuide, weeksDays } from '../../shared/pregnancy';
import type { Ctx } from '../App';
import { IconChevron, IconPlus } from '../icons';

/** Today while pregnant: how far along, the due date, and this week's size and development. */
export function PregnancyToday({ ctx, header }: { ctx: Ctx; header: preact.JSX.Element }) {
  const { S, t, tk, logs } = ctx;
  const p = pregDay(S.pregStart, t);
  const [view, setView] = useState(Math.min(42, Math.max(4, p.week)));
  const g = weekGuide(view)!;
  const tooEarly = p.week < 4 && view === 4;

  const pct = Math.min(1, p.days / 280);
  const ringBg = `conic-gradient(var(--rose) 0deg ${(pct * 360).toFixed(1)}deg, var(--ring-low) ${(pct * 360).toFixed(1)}deg 360deg)`;
  const marker = `rotate(${(pct * 360).toFixed(1)}deg)`;

  const headline = p.daysToDue > 0 ? 'Baby due in ' + weeksDays(p.daysToDue)
    : p.daysToDue === 0 ? 'Your baby is due today' : weeksDays(-p.daysToDue) + ' past your due date';

  const items = summary(logs[tk], S.unit);

  return (
    <div class="screen">
      {header}

      <section class="card ring-card">
        <div class="ring" role="img" aria-label={`${weeksDays(p.days)} pregnant. ${TRIMESTER[p.trimester]}. Due ${fmtLong(p.due)}.`}>
          <div class="ring-bg" style={{ background: ringBg }} />
          <div class="ring-inner">
            <span class="ring-label">Week</span>
            <span class="ring-day">{p.week}</span>
            <span class="ring-of">{p.day ? '+ ' + (p.day === 1 ? '1 day' : p.day + ' days') : 'of 40'}</span>
            <span class="badge pregnancy" style={{ marginTop: '8px' }}>{TRIMESTER[p.trimester]}</span>
          </div>
          <div class="ring-marker" style={{ transform: marker }} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <p class="headline">{headline}</p>
          <p class="eyebrow" style={{ marginTop: '4px' }}>{weeksDays(p.days)} pregnant · due {fmtLong(p.due)}</p>
        </div>
      </section>

      <section class="card">
        <div class="week-nav">
          <button class="icon-btn" aria-label="Previous week" disabled={view <= 4} style={view <= 4 ? { opacity: 0.4 } : undefined}
            onClick={() => setView(Math.max(4, view - 1))}><IconChevron dir="left" /></button>
          <div style={{ textAlign: 'center' }} aria-live="polite">
            <h2 class="h2">Week {view}</h2>
            <p class="small muted" style={{ fontWeight: 700, marginTop: '2px' }}>
              {view === p.week ? 'This week' : view < p.week ? 'Earlier' : 'Coming up'}
            </p>
          </div>
          <button class="icon-btn" aria-label="Next week" disabled={view >= 42} style={view >= 42 ? { opacity: 0.4 } : undefined}
            onClick={() => setView(Math.min(42, view + 1))}><IconChevron dir="right" /></button>
        </div>

        {tooEarly && (
          <p class="muted" style={{ marginTop: '14px', fontSize: '15px', lineHeight: 1.45 }}>
            It’s too early to measure your baby yet. Weeks are counted from the first day of your last period, so conception happened around week 2. Here’s what week 4 looks like.
          </p>
        )}

        <p class="size-line">About the size of {g.size}</p>
        <div class="grid2" style={{ gap: '10px', marginTop: '12px' }}>
          <div class="tile rose"><p class="tile-label">Length</p><p class="tile-value">{fmtLength(g.cm)}</p></div>
          <div class="tile sky"><p class="tile-label">Weight</p><p class="tile-value">{fmtWeight(g.g)}</p></div>
        </div>
        <p class="small muted" style={{ marginTop: '8px' }}>
          {view < HEAD_TO_HEEL_FROM ? 'Length is measured from the top of the head to the bottom.' : 'Length is measured from head to heel.'}
        </p>

        <h3 class="h3">Your baby</h3>
        <ul class="points">{g.baby.map(x => <li>{x}</li>)}</ul>
        <h3 class="h3">You</h3>
        <ul class="points">{g.you.map(x => <li>{x}</li>)}</ul>
        {view !== Math.min(42, Math.max(4, p.week)) && (
          <button class="btn-link" style={{ marginTop: '10px' }} onClick={() => setView(Math.min(42, Math.max(4, p.week)))}>Back to this week</button>
        )}
        <p class="small muted" style={{ marginTop: '14px', lineHeight: 1.5 }}>{PREG_DISCLAIMER}</p>
      </section>

      <section class="card">
        <h2 class="h2">Today</h2>
        {!items.length && <p class="muted" style={{ margin: '10px 0 14px', fontSize: '15px' }}>Nothing logged yet. How are you feeling today?</p>}
        {!!items.length && <div class="pills" style={{ margin: '10px 0 14px' }}>{items.map(s => <span class="pill">{s}</span>)}</div>}
        <button class="btn-primary" onClick={() => ctx.go('log')}><IconPlus />Log symptoms &amp; notes</button>
      </section>
    </div>
  );
}
