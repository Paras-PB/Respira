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
    if (!isFiniteNumber(item.timestamp) || item.timestamp <= 0 || item.timestamp > Date.now() + 60_000) continue;
    if (!isFiniteNumber(item.confidence)) continue;
    if (item.label !== undefined && item.label !== 'cough' && item.label !== 'throat_clear') continue;
    events.push({
      id: item.id,
      timestamp: item.timestamp,
      confidence: clamp(item.confidence, 0, 1),
      source: item.source === 'manual' || item.id.startsWith('manual-') ? 'manual' :
        item.source === 'yamnet' || item.source === 'heuristic' ? item.source : 'live',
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
    if (!isFiniteNumber(item.timestamp) || item.timestamp <= 0 || item.timestamp > Date.now() + 60_000) continue;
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
    byDate.set(String(item.cityLabel ?? '') + '|' + item.dateKey, {
      ...(isFiniteNumber(item.observedAt) ? {observedAt:item.observedAt} : {}),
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
    if (!isFiniteNumber(item.timestamp) || item.timestamp <= 0 || item.timestamp > Date.now() + 60_000) continue;
    if (
      !isFiniteNumber(item.heartRateBpm) ||
      (item.breathingRateRpm !== null && !isFiniteNumber(item.breathingRateRpm)) ||
      !isFiniteNumber(item.signalQualityPct) ||
      !isFiniteNumber(item.durationSec)
    ) {
      continue;
    }
    const reading: VitalsReading = {
      id: item.id,
      timestamp: item.timestamp,
      heartRateBpm: item.heartRateBpm,
      breathingRateRpm: item.breathingRateRpm || null,
      ...(isFiniteNumber(item.analysisSec) ? {analysisSec:item.analysisSec} : {}),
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

export const STATE_KEY = 'respira.v4.snapshot';
export interface Snapshot {revision: number; state: RespiraState}

export function loadSnapshot(): Snapshot {
  const raw = localStorage.getItem(STATE_KEY);
  if (raw !== null) {
    const data = JSON.parse(raw);
    if (!Number.isSafeInteger(data?.revision) || !isRecord(data.state)) throw Error('Unreadable snapshot');
    return {revision:data.revision,state:validateState(data.state)};
  }
  const legacy = Object.fromEntries(Object.entries(STORAGE_KEYS).map(([name,key]) =>
    [name, JSON.parse(localStorage.getItem(key) ?? 'null')]));
  return {revision:0,state:validateState(legacy)};
}

export function commitSnapshot(state: RespiraState, expected: number) {
  const raw = localStorage.getItem(STATE_KEY);
  const revision = raw === null ? 0 : JSON.parse(raw).revision;
  if (revision !== expected) throw Error('conflict');
  const next = {state,revision:expected+1};
  localStorage.setItem(STATE_KEY,JSON.stringify(next));
  if (expected === 0) for (const key of Object.values(STORAGE_KEYS)) localStorage.removeItem(key);
  return next;
}

export function saveSnapshot(state: RespiraState, expected: number) {
  if (!navigator.locks) return Promise.reject(Error('This browser lacks safe storage locking.'));
  return navigator.locks.request(STATE_KEY, () => commitSnapshot(state,expected));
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

export function needsRecoveryCopy(state: RespiraState): boolean {
  const { events, sessions, vitals, checkIns, airQuality, profile } = state;
  return [events, sessions, vitals, checkIns, airQuality].some(rows => rows.length > 0) ||
    (Object.keys(DEFAULT_PROFILE) as (keyof PatientProfile)[]).some(key => profile[key] !== DEFAULT_PROFILE[key]);
}

export function matchesRecoveryCopy(text: string, state: RespiraState): boolean {
  const copy = readBackup(text);
  // Normalize property order on both sides, including newly created records.
  return !!copy && copy.rejected === 0 &&
    JSON.stringify(copy.state) === JSON.stringify(validateState(state));
}

export function downloadBackup(state: RespiraState, filename = 'respira-backup.json'): void {
  const blob = new Blob([JSON.stringify(createBackup(state), null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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

  const wrapped = 'app' in parsed || 'version' in parsed || 'state' in parsed;
  const record = wrapped ? parsed.state : parsed;
  if (wrapped && (parsed.app !== 'respira' || parsed.version !== 1)) return null;
  if (!isRecord(record) || !isRecord(record.profile) || typeof record.profile.name !== 'string') return null;
  const keys = ['events','checkIns','airQuality','vitals','sessions'] as const;
  for (const key of keys) {
    if (!wrapped && key === 'sessions' && !(key in record)) continue;
    if (!Array.isArray(record[key])) return null;
  }
  return validateState(record);
}

export function readBackup(text: string) {
  const state = parseBackup(text);
  if (!state) return null;
  const raw = JSON.parse(text);
  const data = raw.state ?? raw;
  const rejected = (['events','checkIns','airQuality','vitals','sessions'] as const)
    .reduce((n,key)=>n+(data[key]?.length ?? 0)-state[key].length,0);
  return {state,rejected};
}
