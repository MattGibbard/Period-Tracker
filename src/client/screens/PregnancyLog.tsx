import { useState } from 'preact/hooks';
import { DS, fmt, fmtLong, kd, ymd } from '../../shared/cycle';
import { PREG_SYMPTOMS, pregDay, SEVERITY, weeksDays } from '../../shared/pregnancy';
import type { DayEntry, Severity } from '../../shared/types';
import type { Ctx } from '../App';
import { IconPlus } from '../icons';
import { updateDay, updateSettings } from '../store';

/** Log for a day during a pregnancy: symptoms with how strong they were, and notes. */
export function PregnancyLog({ ctx, ld }: { ctx: Ctx; ld: number }) {
  const { S, t, tk, logs, logKey: lk } = ctx;
  const e: DayEntry = logs[lk] || {};
  const syms = e.pregSymptoms || {};
  const p = pregDay(S.pregStart, ld);
  const [custom, setCustom] = useState('');
  const [editing, setEditing] = useState(false);

  const setSyms = (next: Record<string, Severity>) => updateDay(lk, { pregSymptoms: Object.keys(next).length ? next : null });
  const toggle = (name: string) => {
    const next = { ...syms };
    if (next[name]) delete next[name]; else next[name] = 1;
    setSyms(next);
  };

  const all = [...PREG_SYMPTOMS, ...S.pregCustom];
  // Anything logged that's no longer in either list still shows, so it can be changed or cleared.
  const extra = Object.keys(syms).filter(k => !all.includes(k));
  const chosen = Object.keys(syms);

  const addCustom = () => {
    const name = custom.trim().replace(/\s+/g, ' ');
    if (!name) return;
    const existing = [...all, ...extra].find(x => x.toLowerCase() === name.toLowerCase());
    if (!existing) updateSettings({ pregCustom: [...S.pregCustom, name] });
    const key = existing || name;
    if (!syms[key]) setSyms({ ...syms, [key]: 1 });
    setCustom('');
  };

  const end = Math.min(t, ld + 3);
  const strip = Array.from({ length: 7 }, (_, i) => end - 6 + i);
  const title = lk === tk ? 'Today' : fmtLong(ld) + (ymd(ld).y !== ymd(t).y ? ' ' + ymd(ld).y : '');

  return (
    <div class="screen tight">
      <div>
        <p class="eyebrow" style={{ fontWeight: 700 }}>{weeksDays(p.days)} pregnant</p>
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
        <div class="row">
          <h2 class="h2">Symptoms</h2>
          {!!S.pregCustom.length && <button class="btn-link" style={{ padding: '4px 0' }} onClick={() => setEditing(!editing)}>{editing ? 'Done editing' : 'Edit my symptoms'}</button>}
        </div>
        <p class="small muted" style={{ marginTop: '4px' }}>
          {editing ? 'Tap one of your own symptoms to remove it from the list. Days you’ve already logged keep it.' : 'Tap what you’re feeling, then choose how strong it is.'}
        </p>
        <div class="chips">
          {editing
            ? S.pregCustom.map(v => (
              <button class="chip removable" aria-label={'Remove ' + v + ' from the list'}
                onClick={() => updateSettings({ pregCustom: S.pregCustom.filter(x => x !== v) })}>✕ {v}</button>
            ))
            : [...all, ...extra].map(v => {
              const on = !!syms[v];
              return <button class={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(v)}>{v}</button>;
            })}
        </div>
        {!editing && (
          <form class="add-row" onSubmit={ev => { ev.preventDefault(); addCustom(); }}>
            <label for="preg-custom" class="sr-only">Add your own symptom</label>
            <input id="preg-custom" class="field" value={custom} placeholder="Add your own" maxLength={40} autocomplete="off"
              onInput={ev => setCustom((ev.target as HTMLInputElement).value)} />
            <button type="submit" class="btn-outline" disabled={!custom.trim()} aria-label="Add symptom"><IconPlus size={18} />Add</button>
          </form>
        )}
      </section>

      {!!chosen.length && (
        <section class="card">
          <h2 class="h2">How strong?</h2>
          {chosen.map(name => (
            <div class="sev-row">
              <p class="toggle-title">{name}</p>
              <div class="seg-wrap" role="group" aria-label={'How strong was ' + name}>
                {([1, 2, 3] as Severity[]).map(v => (
                  <button class={`seg${syms[name] === v ? ' on' : ''}`} aria-pressed={syms[name] === v}
                    onClick={() => setSyms({ ...syms, [name]: v })}>{SEVERITY[v]}</button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      <section class="card">
        <label for="bloom-notes" class="label">Notes</label>
        <textarea id="bloom-notes" class="field" value={e.notes || ''} placeholder="Anything worth remembering today?"
          onInput={ev => updateDay(lk, { notes: (ev.target as HTMLTextAreaElement).value || null })} />
      </section>

      <div>
        <button class="btn-primary" style={{ padding: '16px' }} aria-describedby="autosave-note"
          onClick={() => { ctx.go('today'); ctx.flash(lk === tk ? 'Today’s log saved' : 'Saved for ' + fmt(ld)); }}>Done</button>
        <p id="autosave-note" class="small muted" style={{ marginTop: '8px', textAlign: 'center' }}>Changes are always saved automatically.</p>
      </div>
    </div>
  );
}
