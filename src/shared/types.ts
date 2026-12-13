export type Flow = 'Spotting' | 'Light' | 'Medium' | 'Heavy';

/** Everything logged for one calendar day. Missing fields mean "not logged". */
export interface DayEntry {
  flow?: Flow;
  spotColor?: string;
  sex?: 'Protected' | 'Unprotected';
  mood?: string[];
  symptoms?: string[];
  mucus?: string;
  energy?: 'Low' | 'Medium' | 'High';
  /** Basal temperature, always stored in °C. */
  temp?: number;
  /** Hours of sleep. */
  sleep?: number;
  notes?: string;
  /** Pregnancy symptoms and how bad each one was: 1 mild, 2 moderate, 3 severe. */
  pregSymptoms?: Record<string, Severity>;
}

export type Severity = 1 | 2 | 3;

/** Day entries keyed by local date, "YYYY-MM-DD". */
export type Logs = Record<string, DayEntry>;

export interface Settings {
  name: string;
  /** Fallback cycle length until two periods are logged. */
  cycleLength: number;
  /** Fallback period length until a period is logged. */
  periodLength: number;
  trackTemp: boolean;
  unit: 'C' | 'F';
  showFertile: boolean;
  showPredictions: boolean;
  remindPeriod: boolean;
  remindLog: boolean;
  remindPill: boolean;
  /** Local time for the pill reminder, "HH:MM". */
  pillTime: string;
  discreet: boolean;
  /** IANA time zone used for reminders, e.g. "Europe/London". */
  tz: string;
  /** First day of the last period before the pregnancy, "YYYY-MM-DD". Empty when not tracking a pregnancy. */
  pregStart: string;
  /** Day the pregnancy ended, "YYYY-MM-DD". Empty while the pregnancy is ongoing. */
  pregEnd: string;
  /** Optional outcome given when the pregnancy ended. */
  pregOutcome: '' | 'birth' | 'loss';
  /** Symptoms added by hand, offered alongside the preset list. */
  pregCustom: string[];
  remindPregWeek: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  cycleLength: 28,
  periodLength: 5,
  trackTemp: true,
  unit: 'C',
  showFertile: true,
  showPredictions: true,
  remindPeriod: false,
  remindLog: false,
  remindPill: false,
  pillTime: '08:00',
  discreet: true,
  tz: 'Europe/London',
  pregStart: '',
  pregEnd: '',
  pregOutcome: '',
  pregCustom: [],
  remindPregWeek: false,
};

/** When each field was last changed (client clock, ms). A cleared field keeps its stamp. */
export type Stamps = Record<string, number>;

/** A day row as it travels between device and server. */
export interface SyncDay {
  date: string;
  data: DayEntry;
  /** Newest field stamp, kept for quick comparisons. */
  updatedAt: number;
  /** Per-field edit times. Older clients may leave this out. */
  ts?: Stamps;
}

export interface SyncSettings {
  data: Settings;
  updatedAt: number;
  ts?: Stamps;
}

export interface SyncRequest {
  /** Highest server revision this device has seen. */
  since: number;
  days: SyncDay[];
  settings?: SyncSettings;
}

export interface SyncResponse {
  rev: number;
  days: SyncDay[];
  settings?: SyncSettings;
}
