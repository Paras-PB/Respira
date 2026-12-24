import { describe, expect, it } from 'vitest';
import {
  clusterIntoBouts,
  computeFlareRisk,
  computePearsonCorrelation,
  detectRedFlags,
  formatTrackedDuration,
  freshAirQuality,
  getTrackingStats,
  pm25BoutCorrelation,
  toLocalDateKey,
} from './analytics';
import type {
  CheckInEntry,
  CoughEvent,
  DailyAirQuality,
  PatientProfile,
  TrackingSession,
  VitalsReading,
} from '../types';

const profile: PatientProfile = {
  name: 'Test',
  age: 30,
  condition: '',
  sleepStartHour: 22,
  sleepEndHour: 7,
  city: '',
};

// Fixed "now": 15 June 2026, local noon.
const now = new Date(2026, 5, 15, 12, 0, 0);
const dayMs = 86_400_000;

function cough(timestamp: number, id = `c-${timestamp}`): CoughEvent {
  return { id, timestamp, confidence: 0.9, source: 'live', label: 'cough' };
}

function aqi(dateKey: string, overrides: Partial<DailyAirQuality> = {}): DailyAirQuality {
  return {
    dateKey,
    pm25: 20,
    pm10: 30,
    humidity: 50,
    temperatureC: 25,
    usAqi: 60,
    source: 'live',
    cityLabel: 'Test City',
    ...overrides,
  };
}

describe('bout clustering', () => {
  it('groups coughs within the 8s gap into one bout', () => {
    const t = now.getTime();
    const bouts = clusterIntoBouts([cough(t), cough(t + 3000), cough(t + 8000)]);
    expect(bouts).toHaveLength(1);
    expect(bouts[0].eventCount).toBe(3);
  });

  it('starts a new bout after a gap longer than 8s', () => {
    const t = now.getTime();
    const bouts = clusterIntoBouts([cough(t), cough(t + 8001), cough(t + 9000)]);
    expect(bouts).toHaveLength(2);
    expect(bouts[1].eventCount).toBe(2);
  });

  it('sorts unsorted events and ignores throat clears', () => {
    const t = now.getTime();
    const throat: CoughEvent = { ...cough(t + 1000), label: 'throat_clear' };
    const bouts = clusterIntoBouts([cough(t + 2000), throat, cough(t)]);
    expect(bouts).toHaveLength(1);
    expect(bouts[0].eventCount).toBe(2);
    expect(bouts[0].startTime).toBe(t);
  });

  it('returns no bouts for no coughs', () => {
    expect(clusterIntoBouts([])).toEqual([]);
  });
});

describe('date handling', () => {
  it('formats local date keys with zero padding', () => {
    expect(toLocalDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(toLocalDateKey(now)).toBe('2026-06-15');
  });

  it('treats only a live snapshot dated today as fresh AQI', () => {
    expect(freshAirQuality([aqi('2026-06-15')], now)?.dateKey).toBe('2026-06-15');
    expect(freshAirQuality([aqi('2026-06-14')], now)).toBeUndefined();
    // Same-day partial daily average is not a live reading.
    expect(
      freshAirQuality([aqi('2026-06-15', { source: 'history' })], now)
    ).toBeUndefined();
    expect(freshAirQuality([], now)).toBeUndefined();
  });
});

describe('flare score', () => {
  it('reports not-enough-data when nothing is recorded', () => {
    const risk = computeFlareRisk([], [], [], profile, now, []);
    expect(risk.hasEnoughData).toBe(false);
  });

  it('ignores stale AQI, vitals and check-ins', () => {
    const staleAqi = [aqi('2026-06-08', { pm25: 200, usAqi: 300 })];
    const staleVitals: VitalsReading[] = [
      {
        id: 'v1',
        timestamp: now.getTime() - 10 * dayMs,
        heartRateBpm: 130,
        breathingRateRpm: 30,
        signalQualityPct: 90,
        durationSec: 60,
        method: 'scg',
      },
    ];
    const staleCheckIn: CheckInEntry[] = [
      {
        id: 'ci1',
        timestamp: now.getTime() - 30 * dayMs,
        frequencyScore: 1,
        sleepDisruptionScore: 1,
        dailyTaskImpactScore: 1,
        energyScore: 1,
        triggers: [],
        tookMedication: false,
        notes: '',
      },
    ];
    // A single event is insufficient, regardless of other inputs.
    const risk = computeFlareRisk(
      [cough(now.getTime())],
      staleAqi,
      staleCheckIn,
      profile,
      now,
      staleVitals
    );
    expect(risk.hasEnoughData).toBe(false);
    expect(risk.reasons.join(' ')).not.toMatch(/PM2\.5|breathing rate|heart rate|sleep disruption/);
    expect(risk.score).toBeLessThan(50);
  });

  it('uses fresh high PM2.5', () => {
    const sessions = Array.from({length:6},(_,i)=>{
      const endedAt=+now-i*dayMs;
      return {id:String(i),startedAt:endedAt-3600000,endedAt,durationSec:3600};
    });
    const risk = computeFlareRisk(
      sessions.map(s=>cough(s.endedAt-60000)),
      [aqi('2026-06-15', { pm25: 90 })],
      [],
      profile,
      now,
      [],sessions
    );
    expect(risk.hasEnoughData).toBe(true);
    expect(risk.reasons.join(' ')).toMatch(/PM2\.5/);
  });

  it('does not alert on stale AQI but alerts on fresh AQI', () => {
    const events = [cough(now.getTime())];
    expect(
      detectRedFlags(events, [aqi('2026-06-08', { usAqi: 250 })], [], profile, now, [])
    ).toEqual([]);
    const fresh = detectRedFlags(
      events,
      [aqi('2026-06-15', { usAqi: 250 })],
      [],
      profile,
      now,
      []
    );
    expect(fresh.some((a) => a.id === 'aqi-trigger')).toBe(true);
  });

  it('does not alert when fresh AQI value is missing (null)', () => {
    const alerts = detectRedFlags(
      [cough(now.getTime())],
      [aqi('2026-06-15', { usAqi: null, pm25: null })],
      [],
      profile,
      now,
      []
    );
    expect(alerts).toEqual([]);
  });
});

describe('correlation', () => {
  it('computes a perfect positive correlation', () => {
    expect(computePearsonCorrelation([1, 2, 3, 4], [2, 4, 6, 8])).toBe(1);
  });

  it('hides correlation below 10 paired days and shows it at 10', () => {
    const rows = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ pm25: 10 + i * 5, source:"history" as const, trackedSec:3600,trackedBouts:i }));
    const nine = pm25BoutCorrelation([...rows(9), {...rows(1)[0],pm25:null}]);
    expect(nine.correlation).toBeNull();
    expect(nine.pairedDays).toBe(9);
    const ten = pm25BoutCorrelation(rows(10));
    expect(ten.pairedDays).toBe(10);
    expect(ten.correlation).toBe(1);
  });

  it('returns null for too few points or zero variance', () => {
    expect(computePearsonCorrelation([1, 2], [1, 2])).toBeNull();
    expect(computePearsonCorrelation([5, 5, 5], [1, 2, 3])).toBeNull();
    expect(computePearsonCorrelation([1, 2, 3], [1, 2])).toBeNull();
  });
});

describe('tracking stats', () => {
  const session: TrackingSession = {
    id: 's1',
    startedAt: now.getTime(),
    endedAt: now.getTime() + 3600_000, // 1 hour
    durationSec: 3600,
  };

  it('counts only coughs inside sessions toward the rate', () => {
    const events = [
      cough(now.getTime() + 60_000),
      cough(now.getTime() + 120_000),
      cough(now.getTime() - 60_000), // before tracking: excluded
    ];
    const stats = getTrackingStats(events, [session]);
    expect(stats.totalDurationSec).toBe(3600);
    expect(stats.coughsDuringTracking).toBe(2);
    expect(stats.coughsPerTrackedHour).toBe(2);
  });

  it('returns a null rate when no tracking time is recorded', () => {
    const stats = getTrackingStats([cough(now.getTime())], []);
    expect(stats.totalDurationSec).toBe(0);
    expect(stats.coughsPerTrackedHour).toBeNull();
  });

  it('formats durations for humans', () => {
    expect(formatTrackedDuration(30)).toBe('30s');
    expect(formatTrackedDuration(45 * 60)).toBe('45m');
    expect(formatTrackedDuration(2 * 3600 + 15 * 60)).toBe('2h 15m');
    expect(formatTrackedDuration(3600)).toBe('1h');
  });
});
