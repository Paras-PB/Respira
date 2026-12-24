import { describe, expect, it } from 'vitest';
import {
  createBackup,
  parseBackup,
  validateAirQuality,
  validateCheckIns,
  validateEvents,
  validateProfile,
  validateSessions,
  validateState,
  validateVitals,
  type RespiraState,
} from './storage';

describe('storage validation', () => {
  it('drops malformed cough events and keeps valid ones', () => {
    const events = validateEvents([
      { id: 'a', timestamp: 1000, confidence: 0.5, source: 'live', label: 'cough' },
      { id: 'b', timestamp: 'soon', confidence: 0.5 },
      { timestamp: 1000, confidence: 0.5 },
      { id: 'c', timestamp: 1000, confidence: 'high' },
      'not an object',
      null,
      { id: 'd', timestamp: 2000, confidence: 2, label: 'throat_clear' },
    ]);
    expect(events.map((e) => e.id)).toEqual(['a', 'd']);
    expect(events[1].confidence).toBe(1); // clamped
  });

  it('falls back to empty for wrong top-level shapes', () => {
    expect(validateEvents({ not: 'an array' })).toEqual([]);
    expect(validateEvents('broken')).toEqual([]);
    expect(validateEvents(null)).toEqual([]);
    expect(validateCheckIns(42)).toEqual([]);
    expect(validateVitals(undefined)).toEqual([]);
    expect(validateSessions('nope')).toEqual([]);
    expect(validateAirQuality(null)).toEqual([]);
  });

  it('validates check-ins and filters unknown triggers', () => {
    const checkIns = validateCheckIns([
      {
        id: 'ci1',
        timestamp: 1000,
        frequencyScore: 3,
        sleepDisruptionScore: 3,
        dailyTaskImpactScore: 3,
        energyScore: 3,
        triggers: ['Smoke', 'Aliens', 42],
        tookMedication: true,
        notes: 'ok',
      },
      {
        id: 'ci2',
        timestamp: 1000,
        frequencyScore: 9, // out of 1-5 range
        sleepDisruptionScore: 3,
        dailyTaskImpactScore: 3,
        energyScore: 3,
      },
    ]);
    expect(checkIns).toHaveLength(1);
    expect(checkIns[0].triggers).toEqual(['Smoke']);
  });

  it('keeps missing AQI values null instead of inventing 0', () => {
    const aqi = validateAirQuality([
      { dateKey: '2026-06-14', pm25: null, usAqi: 'bad', source: 'history', cityLabel: 'X' },
      { dateKey: 'not-a-date', pm25: 10 },
      { dateKey: '2026-06-15', pm25: 42, pm10: 50, usAqi: 110, source: 'live', cityLabel: 'X' },
    ]);
    expect(aqi).toHaveLength(2);
    expect(aqi[0].pm25).toBeNull();
    expect(aqi[0].usAqi).toBeNull();
    expect(aqi[1].pm25).toBe(42);
  });

  it('derives session duration from timestamps and drops invalid sessions', () => {
    const sessions = validateSessions([
      { id: 's1', startedAt: 1000, endedAt: 61_000, durationSec: 99999 },
      { id: 's2', startedAt: 5000, endedAt: 4000 },
      { id: 's3', startedAt: 'x', endedAt: 4000 },
    ]);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].durationSec).toBe(60);
  });

  it('never resurrects the legacy fake profile', () => {
    const profile = validateProfile({
      name: 'Bitwizards',
      age: 28,
      condition: 'Respiratory Monitoring',
      sleepStartHour: 22,
      sleepEndHour: 7,
      city: 'Pune',
    });
    expect(profile.name).toBe('');
    expect(profile.city).toBe('Pune');
  });

  it('validateState survives completely broken input', () => {
    const state = validateState('garbage');
    expect(state.events).toEqual([]);
    expect(state.sessions).toEqual([]);
    expect(state.profile.name).toBe('');
  });
});

describe('backup export/import', () => {
  const state: RespiraState = {
    events: [{ id: 'e1', timestamp: 1000, confidence: 0.8, source: 'live', label: 'cough' }],
    checkIns: [],
    airQuality: [
      {
        dateKey: '2026-06-15',
        pm25: null,
        pm10: null,
        humidity: null,
        temperatureC: null,
        usAqi: null,
        source: 'history',
        cityLabel: 'X',
      },
    ],
    vitals: [],
    profile: {
      name: 'Paras',
      age: 20,
      condition: '',
      sleepStartHour: 22,
      sleepEndHour: 7,
      city: 'Bhopal',
    },
    sessions: [{ id: 's1', startedAt: 1000, endedAt: 61_000, durationSec: 60 }],
  };

  it('round-trips a full backup including sessions', () => {
    const parsed = parseBackup(JSON.stringify(createBackup(state)));
    expect(parsed).toEqual(state);
  });

  it('accepts the legacy flat export shape', () => {
    const legacy = JSON.stringify({
      exportedAt: '2026-01-01T00:00:00.000Z',
      profile: state.profile,
      events: state.events,
      checkIns: [],
      airQuality: [],
      vitals: [],
    });
    const parsed = parseBackup(legacy);
    expect(parsed?.events).toHaveLength(1);
    expect(parsed?.sessions).toEqual([]);
  });

  it('rejects broken JSON and unrelated JSON', () => {
    expect(parseBackup('{not json')).toBeNull();
    expect(parseBackup('{"hello":"world"}')).toBeNull();
    expect(parseBackup('[1,2,3]')).toBeNull();
    expect(parseBackup('"just a string"')).toBeNull();
  });

  it('validates collections inside a backup', () => {
    const dirty = JSON.stringify({
      app: 'respira',
      version: 1,
      exportedAt: 'x',
      state: { ...state, events: [{ bogus: true }, ...state.events] },
    });
    expect(parseBackup(dirty)?.events).toHaveLength(1);
  });
});
