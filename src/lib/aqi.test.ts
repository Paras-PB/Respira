import { describe, expect, it } from 'vitest';
import { dailyAveragesFromHourly, mergeAirQualityHistory, numberOrNull } from './aqi';
import type { DailyAirQuality } from '../types';

function entry(
  dateKey: string,
  overrides: Partial<DailyAirQuality> = {}
): DailyAirQuality {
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

describe('numberOrNull', () => {
  it('passes real numbers through and keeps missing values missing', () => {
    expect(numberOrNull(12.34)).toBe(12.3);
    expect(numberOrNull(0)).toBe(0);
    expect(numberOrNull(null)).toBeNull();
    expect(numberOrNull(undefined)).toBeNull();
    expect(numberOrNull(NaN)).toBeNull();
    expect(numberOrNull('12')).toBeNull();
  });
});

describe('dailyAveragesFromHourly', () => {
  it('averages hourly values per day, ignoring null hours', () => {
    const days = dailyAveragesFromHourly(
      {
        time: [
          '2026-06-13T00:00',
          '2026-06-13T01:00',
          '2026-06-13T02:00',
          '2026-06-14T00:00',
        ],
        pm2_5: [10, null, 20, null],
        pm10: [20, 40, null, null],
        us_aqi: [40, 60, 80, null],
      },
      'Test City'
    );
    expect(days).toHaveLength(2);
    expect(days[0].dateKey).toBe('2026-06-13');
    expect(days[0].pm25).toBe(15);
    expect(days[0].pm10).toBe(30);
    expect(days[0].usAqi).toBe(60);
    expect(days[0].source).toBe('history');
    // A day with no valid hours keeps nulls — never 0.
    expect(days[1].pm25).toBeNull();
    expect(days[1].usAqi).toBeNull();
  });

  it('survives missing or malformed hourly payloads', () => {
    expect(dailyAveragesFromHourly(null, 'X')).toEqual([]);
    expect(dailyAveragesFromHourly(undefined, 'X')).toEqual([]);
    expect(dailyAveragesFromHourly({ time: 'nope' }, 'X')).toEqual([]);
    expect(
      dailyAveragesFromHourly({ time: ['bad', 42, '2026-06-13T00:00'] }, 'X')
    ).toHaveLength(1);
  });
});

describe('mergeAirQualityHistory', () => {
  const today = '2026-06-15';

  it('never overwrites today live snapshot with a partial average', () => {
    const existing = [entry(today, { pm25: 80, source: 'live' })];
    const history = [entry(today, { pm25: 30, source: 'history' })];
    const merged = mergeAirQualityHistory(existing, history, today);
    expect(merged).toHaveLength(1);
    expect(merged[0].pm25).toBe(80);
    expect(merged[0].source).toBe('live');
  });

  it('stores today partial average as history when no live snapshot exists', () => {
    const merged = mergeAirQualityHistory(
      [],
      [entry(today, { pm25: 30, source: 'history' })],
      today
    );
    expect(merged[0].source).toBe('history');
    expect(merged[0].pm25).toBe(30);
  });

  it('replaces past-day snapshots with daily averages, keeping fields history lacks', () => {
    const existing = [entry('2026-06-14', { pm25: 99, humidity: 55 })];
    const history = [
      entry('2026-06-14', { pm25: 25, humidity: null, temperatureC: null, source: 'history' }),
    ];
    const merged = mergeAirQualityHistory(existing, history, today);
    expect(merged[0].pm25).toBe(25);
    expect(merged[0].humidity).toBe(55);
    expect(merged[0].source).toBe('history');
  });

  it('ignores history days with no data and keeps unrelated stored days', () => {
    const existing = [entry('2026-05-01', { pm25: 12 })];
    const history = [
      entry('2026-06-14', { pm25: null, pm10: null, usAqi: null, source: 'history' }),
    ];
    const merged = mergeAirQualityHistory(existing, history, today);
    expect(merged).toHaveLength(1);
    expect(merged[0].dateKey).toBe('2026-05-01');
  });
});
