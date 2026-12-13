import { useEffect, useState } from 'preact/hooks';
import { dn, fmt, fmtLong, plural } from '../../shared/cycle';
import { dueDate, pregDay, weeksDays } from '../../shared/pregnancy';
import type { Settings } from '../../shared/types';
import type { Ctx } from '../App';
import { enablePush, sendTestPush } from '../push';
import { getTheme, setTheme, type ThemeChoice } from '../theme';
import { getSyncInfo, signOut, syncNow, updateSettings } from '../store';

type BoolKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

function Toggle({ label, sub, on, onToggle, children }: { label: string; sub: string; on: boolean; onToggle: () => void; children?: preact.ComponentChildren }) {
  return (
    <div class="toggle-row" style={children ? { flexWrap: 'wrap' } : undefined}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p class="toggle-title">{label}</p>
        <p class="small muted" style={{ marginTop: '1px' }}>{sub}</p>
      </div>
      <button role="switch" aria-checked={on} aria-label={label} class={`switch${on ? ' on' : ''}`} onClick={onToggle}><span /></button>
      {children}
    </div>
  );
}

function ago(ms: number | null): string {
  if (!ms) return 'not yet';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return plural(m, 'minute') + ' ago';
  const h = Math.round(m / 60);
  if (h < 24) return plural(h, 'hour') + ' ago';
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function SettingsScreen({ ctx }: { ctx: Ctx }) {
  const { D, S } = ctx;
  const [name, setName] = useState(S.name);
  const [busy, setBusy] = useState(false);
  const [theme, setThemeState] = useState<ThemeChoice>(getTheme());
  const sync = getSyncInfo();

  const tg = (key: BoolKey, label: string, sub: string) => (
    <Toggle label={label} sub={sub} on={!!S[key]} onToggle={() => updateSettings({ [key]: !S[key] })} />
  );

  // Turning a reminder on also sets up notifications on this device.
  const reminder = async (key: 'remindPeriod' | 'remindLog' | 'remindPill' | 'remindPregWeek') => {
    if (S[key]) { updateSettings({ [key]: false }); return; }
    setBusy(true);
    const r = await enablePush();
    setBusy(false);
    if (r === 'ok') { updateSettings({ [key]: true }); ctx.flash('Reminder on'); return; }
    // Still save the choice so other devices with notifications get it.
    if (r === 'needs-install') { updateSettings({ [key]: true }); ctx.flash('Add Bloom to your Home Screen to get reminders here'); return; }
    if (r === 'denied') { ctx.flash('Notifications are turned off for Bloom'); return; }
    if (r === 'unsupported') { updateSettings({ [key]: true }); ctx.flash('This browser can’t show reminders'); return; }
    ctx.flash('Couldn’t set up reminders. Try again online.');
  };

  const pregnant = D.preg === 'pregnant';
  const anyReminder = (S.remindPeriod && !pregnant) || S.remindLog || S.remindPill || (S.remindPregWeek && pregnant);
  const [pregDate, setPregDate] = useState(S.pregStart);
  useEffect(() => setPregDate(S.pregStart), [S.pregStart]);
  const pregDateOk = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && dn(v) <= ctx.t && ctx.t - dn(v) <= 44 * 7;

  const pregnancyCard = (
    <section class="card">
      <h2 class="h2">Pregnancy</h2>
      {pregnant ? (
        <>
          <p class="small muted" style={{ marginTop: '4px' }}>
            {weeksDays(pregDay(S.pregStart, ctx.t).days)} pregnant · due {fmtLong(dueDate(S.pregStart))}
          </p>
          <label for="preg-lmp" class="label" style={{ marginTop: '14px', fontSize: '15px' }}>First day of your last period</label>
          <input id="preg-lmp" class="field" type="date" value={pregDate} max={ctx.tk}
            onInput={ev => setPregDate((ev.target as HTMLInputElement).value)}
            onBlur={() => { if (pregDate !== S.pregStart && pregDateOk(pregDate)) { updateSettings({ pregStart: pregDate }); ctx.flash('Due date updated'); } else setPregDate(S.pregStart); }} />
          <p class="small muted" style={{ marginTop: '8px' }}>Your due date and weeks are worked out from this day.</p>
          <button class="btn-outline" style={{ width: '100%', marginTop: '14px' }} onClick={() => ctx.openPregnancy('end')}>End pregnancy tracking</button>
        </>
      ) : (
        <>
          <p class="small muted" style={{ marginTop: '4px' }}>Follow your baby’s size and development week by week, and log symptoms and notes.</p>
          <button class="btn-outline" style={{ width: '100%', marginTop: '14px' }} onClick={() => ctx.openPregnancy('start')}>Start pregnancy tracking</button>
          {D.preg === 'after' && (
            <p class="small muted" style={{ marginTop: '10px' }}>
              Pregnancy tracking ended {fmt(dn(S.pregEnd))}.{' '}
              <button class="btn-link" style={{ padding: 0, fontSize: '13px' }} onClick={() => { updateSettings({ pregEnd: '', pregOutcome: '' }); ctx.flash('Pregnancy tracking is back on'); }}>Undo</button>
            </p>
          )}
        </>
      )}
    </section>
  );

  return (
    <div class="screen tight">
      <h1 class="h1">Settings</h1>

      <section class="card">
        <label for="bloom-name" class="label">Your name</label>
        <input id="bloom-name" class="field" value={name} placeholder="Shown in your greeting" autocomplete="given-name"
          onInput={ev => setName((ev.target as HTMLInputElement).value)}
          onBlur={() => { if (name.trim() !== S.name) updateSettings({ name: name.trim() }); }} />
      </section>

      {pregnant && pregnancyCard}

      {!pregnant && <section class="card">
        <h2 class="h2">Your cycle</h2>
        <p class="small muted" style={{ marginTop: '4px' }}>Estimated automatically, nothing to set</p>
        <div class="grid2" style={{ gap: '10px', marginTop: '14px' }}>
          <div class="tile rose">
            <p class="tile-label">Cycle length</p>
            <p class="tile-value" style={{ fontSize: '22px' }}>{D.cycleLen} days</p>
            <p class="small muted" style={{ marginTop: '2px', fontSize: '12px', fontWeight: 700 }}>
              {D.cycMin != null ? (D.cycMin === D.cycMax ? 'Steady at ' + D.cycMin + ' days' : 'Ranged ' + D.cycMin + '–' + D.cycMax + ' days') : 'Needs two logged periods'}
            </p>
          </div>
          <div class="tile sky">
            <p class="tile-label">Period length</p>
            <p class="tile-value" style={{ fontSize: '22px' }}>{D.periodLen} days</p>
            <p class="small muted" style={{ marginTop: '2px', fontSize: '12px', fontWeight: 700 }}>
              {D.hasData ? 'Average of your last ' + plural(D.perCount, 'period') : 'Using a typical 5 days for now'}
            </p>
          </div>
        </div>
        <p class="small" style={{ marginTop: '12px', lineHeight: 1.45, color: 'var(--muted-2)' }}>
          {D.cycCount
            ? 'Worked out from your last ' + plural(D.cycCount, 'cycle') + ' and updated each time you log a new period.'
            : 'Log your next couple of periods and Bloom will start learning your rhythm. Until then it uses a typical 28-day cycle.'}
        </p>
      </section>}

      {!pregnant && <section class="card">
        <h2 class="h2">Tracking</h2>
        {tg('trackTemp', 'Track temperature', 'Optional basal body temperature')}
        {tg('showFertile', 'Show fertile window', 'Colour fertile days on the calendar')}
        {tg('showPredictions', 'Show predicted periods', 'Mark upcoming periods ahead of time')}
        <div class="row" style={{ paddingTop: '14px' }}>
          <p class="toggle-title">Temperature unit</p>
          <div class="seg-wrap" style={{ width: '130px' }}>
            <button class={`seg${S.unit === 'C' ? ' on' : ''}`} aria-pressed={S.unit === 'C'} onClick={() => updateSettings({ unit: 'C' })}>°C</button>
            <button class={`seg${S.unit === 'F' ? ' on' : ''}`} aria-pressed={S.unit === 'F'} onClick={() => updateSettings({ unit: 'F' })}>°F</button>
          </div>
        </div>
      </section>}

      {!pregnant && pregnancyCard}

      <section class="card">
        <h2 class="h2">Appearance</h2>
        <p class="small muted" style={{ marginTop: '4px' }}>Just for this device</p>
        <div class="seg-wrap" style={{ marginTop: '12px' }} role="group" aria-label="Appearance">
          {([['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']] as [ThemeChoice, string][]).map(([v, label]) => (
            <button class={`seg${theme === v ? ' on' : ''}`} aria-pressed={theme === v} onClick={() => { setTheme(v); setThemeState(v); }}>{label}</button>
          ))}
        </div>
      </section>

      <section class="card" aria-busy={busy}>
        <h2 class="h2">Reminders</h2>
        {pregnant
          ? <Toggle label="Weekly pregnancy update" sub="9:00 am on the first day of each new week" on={S.remindPregWeek} onToggle={() => reminder('remindPregWeek')} />
          : <Toggle label="Period due" sub="2 days before, 9:00 am" on={S.remindPeriod} onToggle={() => reminder('remindPeriod')} />}
        <Toggle label="Daily check-in" sub="8:00 pm, if you haven’t logged that day" on={S.remindLog} onToggle={() => reminder('remindLog')} />
        <Toggle label="Pill or medication" sub="Daily at a time you choose" on={S.remindPill} onToggle={() => reminder('remindPill')}>
          {S.remindPill && (
            <div class="row" style={{ width: '100%', marginTop: '10px' }}>
              <label for="pill-time" class="small" style={{ fontWeight: 800 }}>Remind me at</label>
              <input id="pill-time" type="time" class="time-input" value={S.pillTime} step={900}
                onChange={ev => { const v = (ev.target as HTMLInputElement).value; if (v) updateSettings({ pillTime: v }); }} />
            </div>
          )}
        </Toggle>
        {anyReminder && (
          <button class="btn-link" onClick={async () => {
            const n = await sendTestPush().catch(() => 0);
            ctx.flash(n ? 'Test sent to ' + plural(n, 'device') : 'No devices are set up for reminders yet');
          }}>Send a test notification</button>
        )}
      </section>

      <section class="card">
        <h2 class="h2">Privacy</h2>
        {tg('discreet', 'Discreet notifications', pregnant ? 'No pregnancy or cycle details on the lock screen' : 'No cycle details on the lock screen')}
      </section>

      <section class="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h2 class="h2">Your data</h2>
        <p class="small muted">
          <span class={`sync-dot${sync.pending || sync.offline ? ' wait' : ''}`} aria-hidden="true" />
          {plural(D.periods.length, 'period')} logged · {sync.offline ? 'offline, changes are saved on this device' : sync.pending ? 'syncing…' : 'synced ' + ago(sync.lastSync)}
        </p>
        <button class="btn-outline" onClick={() => { void syncNow(); }}>Sync now</button>
        <button class="btn-danger-text" onClick={() => { void signOut(); }}>Sign out of this device</button>
      </section>
      <p class="disclaimer">Bloom gives estimates, not medical advice, and shouldn't be used as contraception.</p>
    </div>
  );
}
