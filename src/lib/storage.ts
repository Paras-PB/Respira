import type {
  CheckInEntry,
  CoughEvent,
  DailyAirQuality,
  PatientProfile,
  TrackingSession,
  TriggerTag,
  VitalsReading,
} from '../types';
import { DEFAULT_PROFILE, isLegacyFakeProfile } from './seedData';

const STORAGE_KEYS = {
  events: 'respira.v3.events',
  checkIns: 'respira.v3.checkIns',
  airQuality: 'respira.v3.airQuality',
  vitals: 'respira.v3.vitals',
  profile: 'respira.v3.profile',
  sessions: 'respira.v3.sessions',
} as const;

export interface RespiraState {
  events: CoughEvent[];
  checkIns: CheckInEntry[];
  airQuality: DailyAirQuality[];
  vitals: VitalsReading[];
  profile: PatientProfile;
  sessions: TrackingSession[];
}

/* ------------------------------------------------------------------ */
/* Shape validation                                                    */
/*                                                                     */
/* localStorage is user-editable and survives across app versions, so */
/* nothing loaded from it is trusted. Each validator drops entries    */
/* that do not match the expected shape and fills safe defaults for   */
/* optional fields. Broken JSON or a wrong top-level shape falls back */
/* to an empty collection — the app must open no matter what is       */
/* stored.                                                            */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function validateEvents(value: unknown): CoughEvent[] {
  if (!Array.isArray(value)) return [];
  const events: CoughEvent[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (!isNonEmptyString(item.id)) continue;
    if (!isFiniteNumber(item.timestamp) || item.timestamp <= 0) continue;
    if (!isFiniteNumber(item.confidence)) continue;
    if (item.label !== undefined && item.label !== 'cough' && item.label !== 'throat_clear') continue;
    events.push({
      id: item.id,
      timestamp: item.timestamp,
      confidence: clamp(item.confidence, 0, 1),
      source: 'live',
      label: item.label === 'throat_clear' ? 'throat_clear' : 'cough',
    });
  }
  return events;
}

const TRIGGER_TAGS: TriggerTag[] = [
  'Air pollution',
  'Cold weather',
  'Dust or allergens',
  'Exercise',
  'Pollen',
  'Smoke',
];

function validScore(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 1 && value <= 5;
}

export function validateCheckIns(value: unknown): CheckInEntry[] {
  if (!Array.isArray(value)) return [];
  const checkIns: CheckInEntry[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (!isNonEmptyString(item.id)) continue;
    if (!isFiniteNumber(item.timestamp) || item.timestamp <= 0) continue;
    if (
      !validScore(item.frequencyScore) ||
      !validScore(item.sleepDisruptionScore) ||
      !validScore(item.dailyTaskImpactScore) ||
      !validScore(item.energyScore)
    ) {
      continue;
    }
    checkIns.push({
      id: item.id,
      timestamp: item.timestamp,
      frequencyScore: item.frequencyScore,
      sleepDisruptionScore: item.sleepDisruptionScore,
      dailyTaskImpactScore: item.dailyTaskImpactScore,
      energyScore: item.energyScore,
      triggers: Array.isArray(item.triggers)
        ? item.triggers.filter((t): t is TriggerTag => TRIGGER_TAGS.includes(t as TriggerTag))
        : [],
      tookMedication: item.tookMedication === true,
      notes: typeof item.notes === 'string' ? item.notes : '',
    });
  }
  return checkIns;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A stored measurement is a finite number or null (missing). Anything else is missing. */
function numberOrNull(value: unknown): number | null {
  return isFiniteNumber(value) ? value : null;
}

export function validateAirQuality(value: unknown): DailyAirQuality[] {
  if (!Array.isArray(value)) return [];
  const byDate = new Map<string, DailyAirQuality>();
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (typeof item.dateKey !== 'string' || !DATE_KEY_RE.test(item.dateKey)) continue;
    byDate.set(item.dateKey, {
      dateKey: item.dateKey,
      pm25: numberOrNull(item.pm25),
      pm10: numberOrNull(item.pm10),
      humidity: numberOrNull(item.humidity),
      temperatureC: numberOrNull(item.temperatureC),
      usAqi: numberOrNull(item.usAqi),
      source:
        item.source === 'live' || item.source === 'history' ? item.source : 'fallback',
      cityLabel: typeof item.cityLabel === 'string' ? item.cityLabel : '',
      ...(isFiniteNumber(item.sampleCount) ? { sampleCount: item.sampleCount } : {}),
    });
  }
  return [...byDate.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

export function validateVitals(value: unknown): VitalsReading[] {
  if (!Array.isArray(value)) return [];
  const vitals: VitalsReading[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (!isNonEmptyString(item.id)) continue;
    if (!isFiniteNumber(item.timestamp) || item.timestamp <= 0) continue;
    if (
      !isFiniteNumber(item.heartRateBpm) ||
      !isFiniteNumber(item.breathingRateRpm) ||
      !isFiniteNumber(item.signalQualityPct) ||
      !isFiniteNumber(item.durationSec)
    ) {
      continue;
    }
    const reading: VitalsReading = {
      id: item.id,
      timestamp: item.timestamp,
      heartRateBpm: item.heartRateBpm,
      breathingRateRpm: item.breathingRateRpm,
      signalQualityPct: clamp(item.signalQualityPct, 0, 100),
      durationSec: Math.max(0, item.durationSec),
      method: item.method === 'scg-gcg' ? 'scg-gcg' : 'scg',
    };
    if (isFiniteNumber(item.hrvRmssdMs)) reading.hrvRmssdMs = item.hrvRmssdMs;
    if (isFiniteNumber(item.sdnnMs)) reading.sdnnMs = item.sdnnMs;
    if (isFiniteNumber(item.avgIbiMs)) reading.avgIbiMs = item.avgIbiMs;
    if (isFiniteNumber(item.beatCount)) reading.beatCount = item.beatCount;
    if (isFiniteNumber(item.sampleRateHz)) reading.sampleRateHz = item.sampleRateHz;
    if (typeof item.usedGyroscope === 'boolean') reading.usedGyroscope = item.usedGyroscope;
    vitals.push(reading);
  }
  return vitals;
}

export function validateSessions(value: unknown): TrackingSession[] {
  if (!Array.isArray(value)) return [];
  const sessions: TrackingSession[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (!isNonEmptyString(item.id)) continue;
    if (!isFiniteNumber(item.startedAt) || !isFiniteNumber(item.endedAt)) continue;
    if (item.startedAt <= 0 || item.endedAt <= item.startedAt) continue;
    sessions.push({
      id: item.id,
      startedAt: item.startedAt,
      endedAt: item.endedAt,
      // Duration is derived from the timestamps, never trusted from storage.
      durationSec: Math.round((item.endedAt - item.startedAt) / 1000),
    });
  }
  return sessions.sort((a, b) => a.startedAt - b.startedAt);
}

export function validateProfile(value: unknown): PatientProfile {
  if (!isRecord(value)) return { ...DEFAULT_PROFILE };
  const hour = (v: unknown, fallback: number) =>
    isFiniteNumber(v) ? clamp(Math.round(v), 0, 23) : fallback;
  const profile: PatientProfile = {
    name: typeof value.name === 'string' ? value.name : '',
    age: isFiniteNumber(value.age) ? clamp(Math.round(value.age), 0, 130) : 0,
    condition: typeof value.condition === 'string' ? value.condition : '',
    sleepStartHour: hour(value.sleepStartHour, DEFAULT_PROFILE.sleepStartHour),
    sleepEndHour: hour(value.sleepEndHour, DEFAULT_PROFILE.sleepEndHour),
    city: typeof value.city === 'string' ? value.city : '',
  };
  // Never resurrect the hardcoded fake patient from older builds.
  if (isLegacyFakeProfile(profile)) {
    return { ...DEFAULT_PROFILE, city: profile.city };
  }
  return profile;
}

/** Validate an unknown value into a full state. Used by load and backup import. */
export function validateState(value: unknown): RespiraState {
  const record = isRecord(value) ? value : {};
  return {
    events: validateEvents(record.events),
    checkIns: validateCheckIns(record.checkIns),
    airQuality: validateAirQuality(record.airQuality),
    vitals: validateVitals(record.vitals),
    profile: validateProfile(record.profile),
    sessions: validateSessions(record.sessions),
  };
}

/* ------------------------------------------------------------------ */
/* Load / save                                                         */
/* ------------------------------------------------------------------ */

function safeParse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function loadState(): RespiraState {
  try {
    for (const v of ['v1', 'v2']) {
      localStorage.removeItem(`respira.${v}.events`);
      localStorage.removeItem(`respira.${v}.checkIns`);
      localStorage.removeItem(`respira.${v}.airQuality`);
      localStorage.removeItem(`respira.${v}.profile`);
    }
  } catch {
    // Ignore storage access errors
  }

  const initial = validateState({
    events: safeParse(safeGet(STORAGE_KEYS.events)),
    checkIns: safeParse(safeGet(STORAGE_KEYS.checkIns)),
    airQuality: safeParse(safeGet(STORAGE_KEYS.airQuality)),
    vitals: safeParse(safeGet(STORAGE_KEYS.vitals)),
    profile: safeParse(safeGet(STORAGE_KEYS.profile)),
    sessions: safeParse(safeGet(STORAGE_KEYS.sessions)),
  });
  saveState(initial);
  return initial;
}

/**
 * Persist state. Returns false when saving failed (quota exceeded or
 * private mode) so the UI can warn instead of silently losing data.
 */
export function saveState(state: RespiraState): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.events, JSON.stringify(state.events));
    localStorage.setItem(STORAGE_KEYS.checkIns, JSON.stringify(state.checkIns));
    localStorage.setItem(STORAGE_KEYS.airQuality, JSON.stringify(state.airQuality));
    localStorage.setItem(STORAGE_KEYS.vitals, JSON.stringify(state.vitals));
    localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(state.profile));
    localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(state.sessions));
    return true;
  } catch {
    return false;
  }
}

export function clearAllLocalData(profile: PatientProfile): RespiraState {
  const next: RespiraState = {
    events: [],
    checkIns: [],
    airQuality: [],
    vitals: [],
    profile,
    sessions: [],
  };
  saveState(next);
  return next;
}

/* ------------------------------------------------------------------ */
/* Full backup export / import                                         */
/* ------------------------------------------------------------------ */

export interface RespiraBackup {
  app: 'respira';
  version: 1;
  exportedAt: string;
  state: RespiraState;
}

export function createBackup(state: RespiraState): RespiraBackup {
  return {
    app: 'respira',
    version: 1,
    exportedAt: new Date().toISOString(),
    state,
  };
}

export function downloadBackup(state: RespiraState): void {
  const blob = new Blob([JSON.stringify(createBackup(state), null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'respira-backup.json';
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Parse a backup file's text into a validated state, or null when the
 * file is not a Respira backup. Accepts the current {app, version, state}
 * shape and the older flat export ({profile, events, checkIns, ...})
 * from before sessions existed. Every collection is shape-validated, so
 * a hand-edited or corrupted backup cannot crash the app.
 */
export function parseBackup(text: string): RespiraState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;

  if (parsed.app === 'respira' && isRecord(parsed.state)) {
    return validateState(parsed.state);
  }

  // Legacy flat export: require at least one known collection to be present
  // so random JSON files are rejected instead of wiping current data.
  const knownKeys = ['events', 'checkIns', 'airQuality', 'vitals', 'profile', 'sessions'];
  if (knownKeys.some((key) => key in parsed)) {
    return validateState(parsed);
  }
  return null;
}
