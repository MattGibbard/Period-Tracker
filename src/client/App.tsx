import { useEffect, useRef, useState } from 'preact/hooks';
import { derive, dn, todayKey, type Derived } from '../shared/cycle';
import type { Logs, Settings } from '../shared/types';
import { NavCal, NavLog, NavSet, NavToday } from './icons';
import { refreshPush } from './push';
import { Calendar } from './screens/Calendar';
import { Log } from './screens/Log';
import { Login } from './screens/Login';
import { PastPeriodSheet } from './screens/PastPeriodSheet';
import { PregnancySheet } from './screens/PregnancySheet';
import { SettingsScreen } from './screens/Settings';
import { Today } from './screens/Today';
import { checkSession, getAuth, getLogs, getSettings, getVersion, startBackgroundSync, subscribe } from './store';

export type Screen = 'today' | 'calendar' | 'log' | 'settings';

export interface Ctx {
  logs: Logs;
  S: Settings;
  D: Derived;
  tk: string;
  t: number;
  go: (s: Screen) => void;
  openLog: (date: string) => void;
  logKey: string;
  setLogKey: (k: string) => void;
  flash: (msg: string) => void;
  openPastPeriod: () => void;
  /** Opens the sheet that starts or ends pregnancy tracking. */
  openPregnancy: (kind: 'start' | 'end') => void;
}

function useStore() {
  const [, setV] = useState(getVersion());
  useEffect(() => subscribe(() => setV(getVersion())), []);
}

/** Re-render when the date changes (app left open overnight, or reopened the next day). */
function useToday(): string {
  const [tk, setTk] = useState(todayKey());
  useEffect(() => {
    const check = () => setTk(todayKey());
    const id = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', check); };
  }, []);
  return tk;
}

function initialScreen(): Screen {
  const s = new URLSearchParams(location.search).get('screen');
  return s === 'calendar' || s === 'log' || s === 'settings' ? s : 'today';
}

export function App() {
  useStore();
  const tk = useToday();
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [logKey, setLogKey] = useState(tk);
  const [toast, setToast] = useState('');
  const [sheet, setSheet] = useState(false);
  const [pregSheet, setPregSheet] = useState<'start' | 'end' | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    startBackgroundSync();
    void checkSession();
    void refreshPush();
    if (location.search) history.replaceState(null, '', '/');
  }, []);
  useEffect(() => { setLogKey(tk); }, [tk]);

  const auth = getAuth();
  if (auth === 'checking') return <div class="app" />;
  if (auth !== 'signed-in') delete document.documentElement.dataset.mode;
  if (auth !== 'signed-in') return <Login notConfigured={auth === 'not-configured'} />;

  const logs = getLogs();
  const S = getSettings();
  const D = derive(logs, S, tk);
  // Pregnancy mode swaps the rose accent for plum (see styles.css).
  if (D.preg === 'pregnant') document.documentElement.dataset.mode = 'pregnancy';
  else delete document.documentElement.dataset.mode;

  const go = (s: Screen) => {
    if (s === 'log') setLogKey(tk);
    setScreen(s);
    window.scrollTo(0, 0);
  };
  const flash = (msg: string) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(''), 1800);
  };
  const ctx: Ctx = {
    logs, S, D, tk, t: dn(tk), go, logKey, setLogKey, flash,
    openLog: (date: string) => { setLogKey(date); setScreen('log'); window.scrollTo(0, 0); },
    openPastPeriod: () => setSheet(true),
    openPregnancy: kind => setPregSheet(kind),
  };

  const navBtn = (s: Screen, label: string, Icon: () => preact.JSX.Element) => (
    <button aria-current={screen === s ? 'page' : undefined} onClick={() => go(s)}><Icon />{label}</button>
  );

  return (
    <div class="app">
      <main>
        {screen === 'today' && <Today ctx={ctx} />}
        {screen === 'calendar' && <Calendar ctx={ctx} />}
        {screen === 'log' && <Log ctx={ctx} />}
        {screen === 'settings' && <SettingsScreen ctx={ctx} />}
      </main>
      {toast && <div class="toast" role="status">{toast}</div>}
      {sheet && <PastPeriodSheet ctx={ctx} onClose={() => setSheet(false)} />}
      {pregSheet && <PregnancySheet ctx={ctx} kind={pregSheet} onClose={() => setPregSheet(null)} />}
      <nav class="nav" aria-label="Main">
        {navBtn('today', 'Today', NavToday)}
        {navBtn('calendar', 'Calendar', NavCal)}
        {navBtn('log', 'Log', NavLog)}
        {navBtn('settings', 'Settings', NavSet)}
      </nav>
    </div>
  );
}
