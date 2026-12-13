import { useState } from 'preact/hooks';
import { dn, dnFromYMD, fmt, fmtLong, kd, ML, summary, TYPE_LABEL, ymd, type DayType } from '../../shared/cycle';
import { inPregnancy, pregDay, weeksDays } from '../../shared/pregnancy';
import type { Ctx } from '../App';
import { IconChevron, IconHeart } from '../icons';

export function Calendar({ ctx }: { ctx: Ctx }) {
  const { D, S, t, tk, logs } = ctx;
  const now = ymd(t);
  const [ym, setYm] = useState({ y: now.y, m: now.m });
  const [sel, setSel] = useState(tk);

  const first = dnFromYMD(ym.y, ym.m, 1);
  const off = (ymd(first).dow + 6) % 7; // weeks start on Monday
  const dim = ymd(dnFromYMD(ym.y, ym.m + 1, 0)).d;
  const count = Math.ceil((off + dim) / 7) * 7;
  const g0 = first - off;

  const shift = (d: number) => {
    let m = ym.m + d, y = ym.y;
    if (m < 0) { m = 11; y--; }
    if (m > 11) { m = 0; y++; }
    setYm({ y, m });
  };

  const selD = dn(sel);
  const selE = logs[sel];
  const selType = D.typeOf(selD);
  const selFuture = selD > t;
  const selCd = D.hasData ? D.cycleDayOf(selD) : null;
  const selPreg = inPregnancy(S, selD) || selType === 'due' ? pregDay(S.pregStart, selD) : null;
  let selLabel = TYPE_LABEL[selType];
  if (selType === 'spotting') selLabel = 'Spotting' + (selE?.spotColor ? ' · ' + selE.spotColor.toLowerCase() : '');
  else if (selType === 'period' && selE?.flow) selLabel += ' · ' + selE.flow.toLowerCase() + ' flow';
  const selItems = summary(selE, S.unit).filter(x => !/flow$|^Spotting( · [^·]+)?$/.test(x));

  const pregnant = D.preg === 'pregnant';
  const legend: [DayType, string][] = ([
    ['period', 'Period'], ['spotting', 'Spotting'], ['predicted', 'Predicted'], ['fertile', 'Fertile'], ['ovulation', 'Ovulation'],
    ['pregnancy', 'Pregnancy'], ['due', 'Due date'], ['low', pregnant ? 'Other days' : 'Lower chance'],
  ] as [DayType, string][]).filter(([k]) => (S.showFertile || (k !== 'fertile' && k !== 'ovulation'))
    && (S.showPredictions || k !== 'predicted')
    && (!pregnant || (k !== 'predicted' && k !== 'fertile' && k !== 'ovulation'))
    && (k !== 'pregnancy' || !!S.pregStart) && (k !== 'due' || pregnant));

  return (
    <div class="screen">
      <div class="row">
        <h1 class="h1">Calendar</h1>
        <button class="btn-outline" onClick={() => { setYm({ y: now.y, m: now.m }); setSel(tk); }}>Today</button>
      </div>

      <section class="card" style={{ padding: '16px 14px 18px' }}>
        <div class="row" style={{ marginBottom: '12px' }}>
          <button class="icon-btn" aria-label="Previous month" onClick={() => shift(-1)}><IconChevron dir="left" /></button>
          <h2 style={{ fontSize: '18px', fontWeight: 900 }} aria-live="polite">{ML[ym.m]} {ym.y}</h2>
          <button class="icon-btn" aria-label="Next month" onClick={() => shift(1)}><IconChevron dir="right" /></button>
        </div>
        <div class="cal-head" aria-hidden="true"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div>
        <div class="cal-grid">
          {Array.from({ length: count }, (_, i) => {
            const d = g0 + i;
            const k = kd(d);
            const e = logs[k];
            const type = D.typeOf(d);
            const sex = !!e?.sex;
            const cls = ['cell', type, ymd(d).m !== ym.m && 'out', k === tk && 'today', k === sel && 'sel'].filter(Boolean).join(' ');
            return (
              <button class={cls} aria-pressed={k === sel} aria-label={`${fmtLong(d)}, ${TYPE_LABEL[type]}${sex ? ', sex logged' : ''}`} onClick={() => setSel(k)}>
                {ymd(d).d}
                {sex && <IconHeart className="heart" />}
              </button>
            );
          })}
        </div>
        <div class="legend">
          {legend.map(([k, label]) => <span><i class={`swatch ${k}`} />{label}</span>)}
          <span><svg width="11" height="11" viewBox="0 0 24 24" fill="#C23B5C" aria-hidden="true"><path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z" /></svg>Sex</span>
        </div>
      </section>

      <section class="card">
        <div class="row" style={{ alignItems: 'flex-start', gap: '10px' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 900 }}>{sel === tk ? 'Today · ' + fmt(selD) : fmtLong(selD) + (ymd(selD).y !== now.y ? ' ' + ymd(selD).y : '')}</h2>
            {selPreg ? <p class="small muted" style={{ marginTop: '2px', fontWeight: 700 }}>{weeksDays(selPreg.days)} pregnant</p>
              : selCd != null && <p class="small muted" style={{ marginTop: '2px', fontWeight: 700 }}>Cycle day {selCd}</p>}
          </div>
          <span class={`badge ${selType}`}>{selLabel}</span>
        </div>
        <div class="pills" style={{ margin: '12px 0 14px' }}>
          {selItems.map(s => <span class="pill">{s}</span>)}
          {!selItems.length && !selE?.flow && <span style={{ fontSize: '14px' }} class="muted">Nothing logged for this day.</span>}
        </div>
        {!selFuture && <button class="btn-primary" onClick={() => ctx.openLog(sel)}>Log this day</button>}
        {selFuture && <p class="muted" style={{ fontSize: '14px', fontWeight: 600 }}>{D.preg === 'none' ? 'This is a prediction. ' : ''}You can log once the day arrives.</p>}
      </section>
      <p class="disclaimer">{pregnant ? 'The due date is an estimate. Only a small share of babies arrive on it.' : 'Fertile days and predictions are estimates based on your logged cycles. They are not a reliable form of contraception.'}</p>
    </div>
  );
}
