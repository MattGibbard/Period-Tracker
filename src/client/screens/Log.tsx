import { cToUnit, dn, DS, ENERGY, FLOWS, fmt, fmtLong, kd, MOODS, MUCUS, SEX, SPOT, SYMPTOMS, ymd } from '../../shared/cycle';
import type { DayEntry } from '../../shared/types';
import type { Ctx } from '../App';
import { IconDrop, IconThermo } from '../icons';
import { isPregLogDay } from '../../shared/pregnancy';
import { getLogs, updateDay } from '../store';
import { PregnancyLog } from './PregnancyLog';

export function Log({ ctx }: { ctx: Ctx }) {
  const { D, S, t, tk, logs, logKey: lk } = ctx;
  const e: DayEntry = logs[lk] || {};
  const ld = dn(lk);
  if (isPregLogDay(S, ld)) return <PregnancyLog ctx={ctx} ld={ld} />;
  const upd = (patch: Partial<Record<keyof DayEntry, unknown>>) => updateDay(lk, patch);
  const tgl = (f: 'mood' | 'symptoms', v: string) => {
    const a = (e[f] || []).slice();
    const i = a.indexOf(v);
    if (i >= 0) a.splice(i, 1); else a.push(v);
    upd({ [f]: a });
  };

  // Seven-day strip ending today, or around the chosen day when logging further back.
  const end = Math.min(t, ld + 3);
  const strip = Array.from({ length: 7 }, (_, i) => end - 6 + i);
  const cd = D.hasData ? D.cycleDayOf(ld) : null;

  const step = S.unit === 'F' ? 0.1 * 5 / 9 : 0.05;
  const lastTemp = (() => {
    const all = getLogs();
    const ks = Object.keys(all).filter(k => all[k].temp != null && k <= lk).sort();
    return ks.length ? all[ks[ks.length - 1]].temp! : 36.5;
  })();

  const title = lk === tk ? 'Today' : fmtLong(ld) + (ymd(ld).y !== ymd(t).y ? ' ' + ymd(ld).y : '');

  return (
    <div class="screen tight">
      <div>
        <p class="eyebrow" style={{ fontWeight: 700 }}>{cd != null ? 'Cycle day ' + cd : ' '}</p>
        <h1 class="h1" style={{ marginTop: '2px' }}>Log · {title}</h1>
      </div>
      <div class="days">
        {strip.map(d => {
          const k = kd(d);
          return (
            <button class={`day${k === lk ? ' on' : ''}`} aria-label={fmtLong(d)} aria-pressed={k === lk} onClick={() => ctx.setLogKey(k)}>
              <span class="dow">{DS[ymd(d).dow]}</span><span class="n">{ymd(d).d}</span>
            </button>
          );
        })}
      </div>

      <section class="card">
        <h2 class="h2">Period flow</h2>
        <div class="flows">
          {FLOWS.map((v, i) => {
            const on = (e.flow || 'None') === v;
            return (
              <button class={`flow${on ? ' on' : ''}`} aria-pressed={on}
                onClick={() => upd({ flow: v === 'None' ? null : v, spotColor: v === 'Spotting' ? e.spotColor : null })}>
                <span class="drops">{Array.from({ length: i }, () => <IconDrop w={11} h={14} />)}</span>{v}
              </button>
            );
          })}
        </div>
        {e.flow === 'Spotting' && (
          <>
            <h3 class="h3">Spotting colour</h3>
            <div class="chips" style={{ marginTop: '10px' }}>
              {SPOT.map(([label, hex]) => {
                const on = e.spotColor === label;
                return (
                  <button class={`chip with-swatch${on ? ' on' : ''}`} aria-pressed={on} onClick={() => upd({ spotColor: on ? null : label })}>
                    <span class="spot" style={{ background: hex }} />{label}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      <section class="card">
        <h2 class="h2">Sex</h2>
        <div class="chips">
          {SEX.map(v => {
            const on = (e.sex || 'None') === v;
            return <button class={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => upd({ sex: v === 'None' ? null : v })}>{v}</button>;
          })}
        </div>
      </section>

      <section class="card">
        <h2 class="h2">Mood</h2>
        <div class="chips">
          {MOODS.map(v => { const on = (e.mood || []).includes(v); return <button class={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => tgl('mood', v)}>{v}</button>; })}
        </div>
        <h2 class="h2" style={{ marginTop: '18px' }}>Symptoms</h2>
        <div class="chips">
          {SYMPTOMS.map(v => { const on = (e.symptoms || []).includes(v); return <button class={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => tgl('symptoms', v)}>{v}</button>; })}
        </div>
      </section>

      <section class="card">
        <h2 class="h2">Cervical mucus</h2>
        <div class="chips">
          {MUCUS.map(v => { const on = e.mucus === v; return <button class={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => upd({ mucus: on ? null : v })}>{v}</button>; })}
        </div>
      </section>

      {S.trackTemp && (
        <section class="card">
          <div class="row">
            <h2 class="h2">Temperature</h2>
            <span class="tag">Optional</span>
          </div>
          {e.temp == null ? (
            <button class="btn-outline" style={{ width: '100%', marginTop: '12px' }} onClick={() => upd({ temp: lastTemp })}><IconThermo />Add basal temperature</button>
          ) : (
            <>
              <div class="row" style={{ marginTop: '12px' }}>
                <button class="stepper-btn" aria-label="Lower temperature" onClick={() => upd({ temp: Math.round((e.temp! - step) * 1000) / 1000 })}>−</button>
                <span style={{ fontSize: '30px', fontWeight: 900 }} aria-live="polite">{cToUnit(e.temp, S.unit)}</span>
                <button class="stepper-btn" aria-label="Raise temperature" onClick={() => upd({ temp: Math.round((e.temp! + step) * 1000) / 1000 })}>+</button>
              </div>
              <button class="btn-link" style={{ marginTop: '8px' }} onClick={() => upd({ temp: null })}>Remove reading</button>
            </>
          )}
          <p class="small muted" style={{ marginTop: '8px' }}>Best taken at the same time each morning, before getting up.</p>
        </section>
      )}

      <section class="card">
        <h2 class="h2">Energy</h2>
        <div class="seg-wrap" style={{ marginTop: '12px' }}>
          {ENERGY.map(v => { const on = e.energy === v; return <button class={`seg${on ? ' on' : ''}`} aria-pressed={on} onClick={() => upd({ energy: on ? null : v })}>{v}</button>; })}
        </div>
        <div class="row" style={{ marginTop: '18px' }}>
          <h2 class="h2">Sleep</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <button class="stepper-btn" aria-label="Less sleep" onClick={() => upd({ sleep: e.sleep == null || e.sleep <= 0.5 ? null : e.sleep - 0.5 })}>−</button>
            <span style={{ fontSize: '18px', fontWeight: 900, minWidth: '52px', textAlign: 'center' }} aria-live="polite">{e.sleep != null ? e.sleep + ' h' : '—'}</span>
            <button class="stepper-btn" aria-label="More sleep" onClick={() => upd({ sleep: Math.min(14, (e.sleep != null ? e.sleep : 6.5) + 0.5) })}>+</button>
          </div>
        </div>
      </section>

      <section class="card">
        <label for="bloom-notes" class="label">Notes</label>
        <textarea id="bloom-notes" class="field" value={e.notes || ''} placeholder="Anything else worth remembering?"
          onInput={ev => upd({ notes: (ev.target as HTMLTextAreaElement).value || null })} />
      </section>

      <div>
        <button class="btn-primary" style={{ padding: '16px' }} aria-describedby="autosave-note"
          onClick={() => { ctx.go('today'); ctx.flash(lk === tk ? 'Today’s log saved' : 'Saved for ' + fmt(ld)); }}>Done</button>
        <p id="autosave-note" class="small muted" style={{ marginTop: '8px', textAlign: 'center' }}>Changes are always saved automatically.</p>
      </div>
    </div>
  );
}
