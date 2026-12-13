import { useState } from 'preact/hooks';
import { fmt, fmtLong, kd, ymd, plural, summary, TYPE_LABEL, type DayType } from '../../shared/cycle';
import type { Ctx } from '../App';
import { IconDrop, IconPlus, IconSliders, IconTarget } from '../icons';
import { PregnancyToday } from './PregnancyToday';

const RING: Record<DayType, string> = {
  spotting: 'var(--ring-low)', period: 'var(--rose)', predicted: 'var(--ring-pred)', fertile: 'var(--ring-fert)', ovulation: 'var(--sky)', low: 'var(--ring-low)',
  pregnancy: 'var(--ring-low)', due: 'var(--ring-low)',
};

function greeting(name: string) {
  const hr = new Date().getHours();
  return (hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + (name ? ', ' + name : '');
}

export function Today({ ctx }: { ctx: Ctx }) {
  const { D, S, t, tk, logs } = ctx;
  const [showAll, setShowAll] = useState(false);

  const header = (
    <div class="row" style={{ alignItems: 'flex-start' }}>
      <div>
        <p class="eyebrow">{fmtLong(t)}</p>
        <h1 class="h1" style={{ marginTop: '2px' }}>{greeting(S.name)}</h1>
      </div>
      <button class="icon-btn" aria-label="Settings" onClick={() => ctx.go('settings')}><IconSliders /></button>
    </div>
  );

  if (D.preg === 'pregnant') return <PregnancyToday ctx={ctx} header={header} />;

  // Phase and headline, as in the design.
  const tt = D.fertOf(t);
  const toOv = D.ov - t, toNext = D.nextStart - t;
  const headline = D.late > 0 ? 'Period ' + plural(D.late, 'day') + ' late'
    : toOv > 0 && S.showFertile ? 'Ovulation in ' + plural(toOv, 'day')
    : toOv === 0 && S.showFertile ? 'Ovulation expected today'
    : toNext > 0 ? 'Period in ' + plural(toNext, 'day') : 'Period expected today';
  let phase: string, ptype: DayType, fert: string;
  if (D.inPeriod) { phase = 'Period'; ptype = 'period'; fert = 'Low'; }
  else if (D.late > 0) { phase = 'Period expected'; ptype = 'predicted'; fert = 'Low'; }
  else if (tt === 'ovulation') { phase = 'Ovulation day'; ptype = 'ovulation'; fert = 'Peak'; }
  else if (tt === 'fertile') { phase = 'Fertile window'; ptype = 'fertile'; fert = 'High'; }
  else if (t < D.fS) { phase = 'Follicular phase'; ptype = 'low'; fert = 'Low'; }
  else { phase = 'Luteal phase'; ptype = 'low'; fert = 'Low'; }
  const todayItems = summary(logs[tk], S.unit);
  const todayCard = (
    <section class="card">
      <div class="row">
        <h2 class="h2">Today</h2>
        {D.hasData && <span class="small muted" style={{ fontWeight: 700 }}>Fertility: {fert}</span>}
      </div>
      {!todayItems.length && <p class="muted" style={{ margin: '10px 0 14px', fontSize: '15px' }}>Nothing logged yet. How are you feeling today?</p>}
      {!!todayItems.length && <div class="pills" style={{ margin: '10px 0 14px' }}>{todayItems.map(s => <span class="pill">{s}</span>)}</div>}
      <button class="btn-primary" onClick={() => ctx.go('log')}><IconPlus />Log period, mood &amp; more</button>
    </section>
  );

  if (!D.hasData || D.preg === 'after') {
    const after = D.preg === 'after';
    return (
      <div class="screen">
        {header}
        <section class="card ring-card" style={{ textAlign: 'center' }}>
          <div class="logo" style={{ color: '#FFFFFF' }}><IconDrop size={34} /></div>
          <div>
            <p class="headline">{after ? 'Period tracking is back on' : 'Welcome to Bloom'}</p>
            <p class="muted" style={{ marginTop: '6px', fontSize: '15px', lineHeight: 1.45 }}>
              {after
                ? 'Log your first period when it comes and Bloom will start predicting again. It can take a while for periods to return, so there’s no rush.'
                : 'Add your most recent period and Bloom will start predicting your cycle. You can add older periods too, and the more you add, the better the estimates get.'}
            </p>
          </div>
          <button class="btn-primary" onClick={ctx.openPastPeriod}><IconPlus />Add a period</button>
        </section>
        {todayCard}
      </div>
    );
  }

  const nextIn = toNext > 0 ? 'in ' + plural(toNext, 'day') : D.late > 0 ? plural(D.late, 'day') + ' late' : 'expected today';

  // Ring: one segment per cycle day, coloured by day type.
  const n = Math.max(D.cycleLen, D.cycleDay);
  const segs: { col: string; a: number; b: number }[] = [];
  let a = 0;
  for (let i = 1; i <= n; i++) {
    const col = RING[D.typeOf(D.start + i - 1)] || RING.low;
    const b = i / n * 360;
    if (segs.length && segs[segs.length - 1].col === col) segs[segs.length - 1].b = b;
    else segs.push({ col, a, b });
    a = b;
  }
  const ringBg = 'conic-gradient(' + segs.map(s => `${s.col} ${s.a.toFixed(1)}deg ${s.b.toFixed(1)}deg`).join(', ') + ')';
  const marker = `rotate(${((D.cycleDay - 0.5) / n * 360).toFixed(1)}deg)`;

  const history = D.periods.slice().reverse();
  const shown = showAll ? history : history.slice(0, 4);

  return (
    <div class="screen">
      {header}

      <section class="card ring-card">
        <div class="ring" role="img" aria-label={`Cycle day ${D.cycleDay} of ${D.cycleLen}. ${phase}. Today is: ${TYPE_LABEL[D.typeOf(t)]}.`}>
          <div class="ring-bg" style={{ background: ringBg }} />
          <div class="ring-inner">
            <span class="ring-label">Cycle day</span>
            <span class="ring-day">{D.cycleDay}</span>
            <span class="ring-of">of {D.cycleLen} days</span>
            <span class={`badge ${ptype}`} style={{ marginTop: '8px' }}>{phase}</span>
          </div>
          <div class="ring-marker" style={{ transform: marker }} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <p class="headline">{headline}</p>
          <p class="eyebrow" style={{ marginTop: '4px' }}>Next period expected {fmt(D.nextStart)}</p>
          {D.late > 0 && <button class="btn-link" onClick={() => ctx.openPregnancy('start')}>Pregnant? Start pregnancy tracking</button>}
        </div>
      </section>

      <div class="grid2">
        <div class="card" style={{ padding: '16px' }}>
          <div class="stat-label"><span style={{ color: 'var(--rose)', display: 'flex' }}><IconDrop /></span>Next period</div>
          <p class="stat-big">{fmt(D.nextStart)}</p>
          <p class="stat-sub">{nextIn}</p>
        </div>
        {S.showFertile && (
          <div class="card" style={{ padding: '16px' }}>
            <div class="stat-label"><span style={{ color: 'var(--sky)', display: 'flex' }}><IconTarget /></span>Fertile window</div>
            <p class="stat-big">{fmt(D.fS)} – {fmt(D.fE)}</p>
            <p class="stat-sub">Ovulation {fmt(D.ov)}</p>
          </div>
        )}
      </div>

      {todayCard}

      {S.showPredictions && (
        <section class="card">
          <h2 class="h2">Upcoming periods</h2>
          <div style={{ marginTop: '6px' }}>
            {D.pred.slice(0, 3).map(p => (
              <div class="list-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}><span class="dot pred" /><span style={{ fontSize: '15px', fontWeight: 700 }}>{fmtLong(p)}</span></div>
                <span class="small muted" style={{ fontWeight: 700 }}>in {plural(Math.max(0, p - t), 'day')}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section class="card">
        <div class="row">
          <h2 class="h2">Previous periods</h2>
          <button class="btn-link" style={{ padding: '4px 0' }} onClick={ctx.openPastPeriod}>Add a past period</button>
        </div>
        <div class="grid2" style={{ gap: '10px', margin: '12px 0 6px' }}>
          <div class="tile rose"><p class="tile-label">Average cycle</p><p class="tile-value">{D.avgCycle} days</p></div>
          <div class="tile sky"><p class="tile-label">Average period</p><p class="tile-value">{D.avgPeriod} days</p></div>
        </div>
        {shown.map(p => {
          const idx = D.periods.indexOf(p);
          const nx = D.periods[idx + 1];
          return (
            <button class="list-row" style={{ width: '100%', background: 'none', border: 'none', borderBottom: '1px solid var(--line)', cursor: 'pointer', textAlign: 'left', padding: '11px 0' }}
              onClick={() => ctx.openLog(kd(p.start))}
              aria-label={`Period ${fmt(p.start)} to ${fmt(p.end)}, ${plural(p.len, 'day')}. Open to edit.`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <span class="dot past" />
                <div>
                  <p style={{ fontSize: '15px', fontWeight: 800 }}>{fmt(p.start)} – {fmt(p.end)}{ymd(p.start).y !== ymd(t).y ? ' ' + ymd(p.start).y : ''}</p>
                  <p class="small muted" style={{ marginTop: '1px', fontWeight: 600 }}>{nx ? (nx.start - p.start) + '-day cycle' : 'Current cycle'}</p>
                </div>
              </div>
              <span style={{ fontSize: '14px', fontWeight: 800 }}>{plural(p.len, 'day')}</span>
            </button>
          );
        })}
        {history.length > 4 && (
          <button class="btn-link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${history.length} periods`}</button>
        )}
      </section>
    </div>
  );
}
