import type { DailyAirQuality } from '../types';
import { toLocalDateKey } from './analytics';

const FETCH_TIMEOUT_MS = 10_000;

/** fetch with a hard timeout so a hung network cannot spin the UI forever. */
async function fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * API numbers pass through (rounded to 1 decimal); null / missing / NaN
 * stay null. Missing must never become 0 — 0 PM2.5 reads as clean air.
 */
export function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value * 10) / 10
    : null;
}

export interface CityChoice {
  name: string;
  /** State/region, when the geocoder provides one */
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  /** "Name, Region, Country" — what gets stored as the profile city */
  label: string;
}

interface GeoResult {
  latitude: number;
  longitude: number;
  name: string;
  admin1?: string;
  country?: string;
}

interface ReverseGeoResponse {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
  countryName?: string;
}

export function getCurrentCoordinates(timeoutMs = 8000): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => reject(err),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 300_000 }
    );
  });
}

async function resolvePlaceName(lat: number, lon: number): Promise<string> {
  try {
    const res = await fetchWithTimeout(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`
    );
    if (!res.ok) return `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    const data = (await res.json()) as ReverseGeoResponse;
    const primary = data.city || data.locality || data.principalSubdivision;
    if (primary && data.countryName) return `${primary}, ${data.countryName}`;
    if (primary) return primary;
    return `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
  } catch {
    return `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
  }
}

/**
 * Search places by city name. Returns up to 5 matches so the user can
 * pick the right one when a name is ambiguous (e.g. Cambridge UK vs US).
 */
export async function searchCities(city: string): Promise<CityChoice[]> {
  try {
    if (!city.trim()) return [];
    const geoRes = await fetchWithTimeout(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city.trim())}&count=5&language=en&format=json`
    );
    if (!geoRes.ok) return [];
    const geoData = (await geoRes.json()) as { results?: GeoResult[] };
    if (!Array.isArray(geoData.results)) return [];
    return geoData.results
      .filter(
        (r) =>
          typeof r?.name === 'string' &&
          typeof r?.latitude === 'number' &&
          typeof r?.longitude === 'number'
      )
      .map((r) => ({
        name: r.name,
        admin1: r.admin1,
        country: r.country,
        latitude: r.latitude,
        longitude: r.longitude,
        label: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
      }));
  } catch {
    return [];
  }
}

/**
 * Fetches live Air Quality + Weather from Open-Meteo for exact GPS coordinates (free, no API key).
 * Values the API does not return stay null; a failed weather call no longer
 * discards a good air-quality reading.
 */
export async function fetchLiveAirQualityByCoords(
  lat: number,
  lon: number,
  knownCityLabel?: string
): Promise<DailyAirQuality | null> {
  try {
    const [aqiRes, weatherRes, cityLabel] = await Promise.all([
      fetchWithTimeout(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm10,pm2_5,us_aqi`
      ),
      fetchWithTimeout(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m`
      ).catch(() => null),
      knownCityLabel ? Promise.resolve(knownCityLabel) : resolvePlaceName(lat, lon),
    ]);

    if (!aqiRes.ok) return null;

    const aqiJson = (await aqiRes.json()) as {
      current?: { pm2_5?: number | null; pm10?: number | null; us_aqi?: number | null };
    };
    const weatherJson =
      weatherRes && weatherRes.ok
        ? ((await weatherRes.json()) as {
            current?: { temperature_2m?: number | null; relative_humidity_2m?: number | null };
          })
        : null;

    const usAqi = numberOrNull(aqiJson.current?.us_aqi);
    const humidity = numberOrNull(weatherJson?.current?.relative_humidity_2m);
    return {
      dateKey: toLocalDateKey(new Date()),
      observedAt: Date.now(),
      pm25: numberOrNull(aqiJson.current?.pm2_5),
      pm10: numberOrNull(aqiJson.current?.pm10),
      usAqi: usAqi === null ? null : Math.round(usAqi),
      humidity: humidity === null ? null : Math.round(humidity),
      temperatureC: numberOrNull(weatherJson?.current?.temperature_2m),
      source: 'live',
      cityLabel,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches live Air Quality + Weather by city name (first geocoding match).
 * Kept for compatibility; the UI uses searchCities so ambiguous names
 * are chosen by the user instead of silently taking the first match.
 */
export async function fetchLiveAirQuality(city: string): Promise<DailyAirQuality | null> {
  const choices = await searchCities(city);
  const hit = choices[0];
  if (!hit) return null;
  return fetchLiveAirQualityByCoords(hit.latitude, hit.longitude, hit.label);
}

/* ------------------------------------------------------------------ */
/* Hourly history -> daily averages                                    */
/* ------------------------------------------------------------------ */

interface HourlyAirQuality {
  time?: unknown;
  pm2_5?: unknown;
  pm10?: unknown;
  us_aqi?: unknown;
}

function averageOf(values: Array<number | null>): { avg: number | null; count: number } {
  const present = values.filter((v): v is number => v !== null);
  if (present.length === 0) return { avg: null, count: 0 };
  const avg = present.reduce((a, b) => a + b, 0) / present.length;
  return { avg: Math.round(avg * 10) / 10, count: present.length };
}

/**
 * Turn an Open-Meteo hourly response into one daily-average entry per
 * date. Parsed defensively: parallel arrays may be missing, shorter
 * than the time array, or full of nulls — those hours simply do not
 * count toward the average, and a day with no valid hours for a field
 * keeps that field null.
 *
 * Times are requested with timezone=auto, so each timestamp's date part
 * is the local date at the measured place.
 */
export function dailyAveragesFromHourly(
  hourly: HourlyAirQuality | null | undefined,
  cityLabel: string
): DailyAirQuality[] {
  if (!hourly || !Array.isArray(hourly.time)) return [];
  const pm25Series = Array.isArray(hourly.pm2_5) ? hourly.pm2_5 : [];
  const pm10Series = Array.isArray(hourly.pm10) ? hourly.pm10 : [];
  const usAqiSeries = Array.isArray(hourly.us_aqi) ? hourly.us_aqi : [];

  const byDate = new Map<
    string,
    { pm25: Array<number | null>; pm10: Array<number | null>; usAqi: Array<number | null> }
  >();
  hourly.time.forEach((rawTime, i) => {
    if (typeof rawTime !== 'string' || rawTime.length < 10) return;
    const dateKey = rawTime.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    const bucket = byDate.get(dateKey) ?? { pm25: [], pm10: [], usAqi: [] };
    bucket.pm25.push(numberOrNull(pm25Series[i]));
    bucket.pm10.push(numberOrNull(pm10Series[i]));
    bucket.usAqi.push(numberOrNull(usAqiSeries[i]));
    byDate.set(dateKey, bucket);
  });

  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, bucket]) => {
      const pm25 = averageOf(bucket.pm25);
      const pm10 = averageOf(bucket.pm10);
      const usAqi = averageOf(bucket.usAqi);
      return {
        dateKey,
        pm25: pm25.avg,
        pm10: pm10.avg,
        // The air-quality API has no humidity/temperature history here.
        humidity: null,
        temperatureC: null,
        usAqi: usAqi.avg === null ? null : Math.round(usAqi.avg),
        source: 'history' as const,
        cityLabel,
        sampleCount: Math.max(pm25.count, pm10.count, usAqi.count),
      };
    });
}

/**
 * Fetch up to 30 past days of hourly air quality and reduce to daily
 * averages. Returns [] on any failure — history is best-effort and must
 * never block or break the live reading.
 */
export async function fetchAirQualityHistoryByCoords(
  lat: number,
  lon: number,
  cityLabel: string,
  pastDays = 30
): Promise<DailyAirQuality[]> {
  try {
    const days = Math.min(30, Math.max(1, Math.round(pastDays)));
    const res = await fetchWithTimeout(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=pm10,pm2_5,us_aqi&past_days=${days}&forecast_days=1&timezone=auto`
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { hourly?: HourlyAirQuality };
    return dailyAveragesFromHourly(json.hourly, cityLabel);
  } catch {
    return [];
  }
}

/**
 * Merge daily-average history into stored air quality.
 *
 * Rules (deliberate, see checklist item 12):
 * - Past days: the daily average replaces a one-moment snapshot, because
 *   an average represents the day better in charts and correlation.
 *   Fields the history lacks (null) keep the stored value instead of
 *   erasing it, and a history day with no data at all changes nothing.
 * - Today: a live snapshot is NEVER overwritten by today's partial-day
 *   average. If there is no live snapshot for today, the partial average
 *   is stored with source 'history' so freshness rules do not treat it
 *   as a live reading.
 * - Days only in storage (older than the history window, or another
 *   city) are kept as-is.
 */
export function mergeAirQualityHistory(
  existing: DailyAirQuality[],
  history: DailyAirQuality[],
  todayKey: string = toLocalDateKey(new Date())
): DailyAirQuality[] {
  const byDate = new Map(existing.map((a) => [a.cityLabel+'|'+a.dateKey, a]));
  for (const day of history) {
    const key = day.cityLabel+'|'+day.dateKey;
    const current = byDate.get(key);
    const hasData = day.pm25 !== null || day.pm10 !== null || day.usAqi !== null;
    if (!hasData) continue;
    if (!current) {
      byDate.set(key, day);
      continue;
    }
    if (day.dateKey === todayKey && current.source === 'live') {
      continue;
    }
    byDate.set(key, {
      ...day,
      pm25: day.pm25 ?? (current.source === day.source ? current.pm25 : null),
      pm10: day.pm10 ?? current.pm10,
      usAqi: day.usAqi ?? (current.source === day.source ? current.usAqi : null),
      humidity: day.humidity ?? current.humidity,
      temperatureC: day.temperatureC ?? current.temperatureC,
    });
  }
  return [...byDate.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

export function describeAqi(aqi: number): { label: string; colorClass: string; badgeClass: string } {
  if (aqi <= 50) {
    return { label: 'Good', colorClass: 'text-emerald-400', badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
  }
  if (aqi <= 100) {
    return { label: 'Moderate', colorClass: 'text-amber-300', badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
  }
  if (aqi <= 150) {
    return { label: 'Sensitive Groups', colorClass: 'text-orange-400', badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30' };
  }
  return { label: 'Unhealthy', colorClass: 'text-rose-400', badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30' };
}
