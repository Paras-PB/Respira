import type {
  CheckInEntry,
  CoughBout,
  CoughEvent,
  DailyAirQuality,
  FlareRiskSummary,
  PatientProfile,
  PeriodReport,
  RedFlagAlert,
  TrackingSession,
  VitalsReading,
} from '../types';

export const BOUT_GAP_MS = 8_000;

/** Stale-data limits (P0): old readings must not drive today's score or alerts. */
export const VITALS_MAX_AGE_MS = 3 * 86_400_000;
export const CHECKIN_MAX_AGE_MS = 14 * 86_400_000;

export function latestAirQuality(airQualityHistory: DailyAirQuality[]): DailyAirQuality | undefined {
  return [...airQualityHistory].sort((a, b) => a.dateKey.localeCompare(b.dateKey)).at(-1);
}

/**
 * AQI is only "live" when it is a live snapshot dated today (local date).
 * A same-day 'history' entry is a partial-day average, so it must not
 * drive today's score or alerts as if it were a current reading.
 */
export function freshAirQuality(
  airQualityHistory: DailyAirQuality[],
  now = new Date()
): DailyAirQuality | undefined {
  return airQualityHistory.find(row => row.source === 'live' && row.dateKey === toLocalDateKey(now)
    && (!row.observedAt || row.observedAt <= +now));
}

export function freshCheckIn(checkIns: CheckInEntry[], now = new Date()): CheckInEntry | undefined {
  const latest = checkIns.filter(c => c.timestamp <= now.getTime()).sort((a, b) => b.timestamp - a.timestamp)[0];
  return latest && now.getTime() - latest.timestamp <= CHECKIN_MAX_AGE_MS && latest.timestamp <= now.getTime()
    ? latest
    : undefined;
}

export function freshVitals(vitals: VitalsReading[], now = new Date()): VitalsReading | undefined {
  const latest = vitals.filter(v => v.timestamp <= now.getTime()).sort((a, b) => b.timestamp - a.timestamp)[0];
  return latest && now.getTime() - latest.timestamp <= VITALS_MAX_AGE_MS && latest.timestamp <= now.getTime()
    ? latest
    : undefined;
}

export function toLocalDateKey(date: Date | number): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function startOfLocalDay(date: Date | number = new Date()): Date {
  const d = typeof date === 'number' ? new Date(date) : new Date(date.getTime());
  d.setHours(0, 0, 0, 0);
  return d;
}

export function isNighttimeTimestamp(
  timestamp: number,
  sleepStartHour = 22,
  sleepEndHour = 7
): boolean {
  const hour = new Date(timestamp).getHours();
  if (sleepStartHour > sleepEndHour) {
    return hour >= sleepStartHour || hour < sleepEndHour;
  }
  return hour >= sleepStartHour && hour < sleepEndHour;
}

export function onlyCoughs(events: CoughEvent[]): CoughEvent[] {
  return events.filter((e) => e.label === 'cough');
}

/**
 * Clusters individual cough events separated by <= gapMs into clinical cough bouts.
 */
export function clusterIntoBouts(
  events: CoughEvent[],
  sleepStartHour = 22,
  sleepEndHour = 7,
  gapMs = BOUT_GAP_MS
): CoughBout[] {
  const sorted = onlyCoughs(events).sort((a, b) => a.timestamp - b.timestamp);
  if (sorted.length === 0) return [];

  const bouts: CoughBout[] = [];
  let current: CoughEvent[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const prev = current[current.length - 1];
    if (sorted[i].timestamp - prev.timestamp <= gapMs) {
      current.push(sorted[i]);
    } else {
      bouts.push(buildBout(current, sleepStartHour, sleepEndHour));
      current = [sorted[i]];
    }
  }
  bouts.push(buildBout(current, sleepStartHour, sleepEndHour));
  return bouts;
}

function buildBout(
  group: CoughEvent[],
  sleepStartHour: number,
  sleepEndHour: number
): CoughBout {
  const startTime = group[0].timestamp;
  const endTime = group[group.length - 1].timestamp;
  return {
    id: `bout-${startTime}`,
    startTime,
    endTime,
    eventCount: group.length,
    peakConfidence: Math.max(...group.map((e) => e.confidence)),
    isNighttime: isNighttimeTimestamp(startTime, sleepStartHour, sleepEndHour),
  };
}

/** Midnight-safe 2-hour block formatting (fixes the 24:00 overflow bug). */
export function formatHour12(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const suffix = normalized >= 12 ? 'PM' : 'AM';
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${h12}:00 ${suffix}`;
}

export function formatTwoHourBlock(hour: number): string {
  const startHour = Math.floor((((hour % 24) + 24) % 24) / 2) * 2;
  const endHour = (startHour + 2) % 24;
  return `${formatHour12(startHour)} – ${formatHour12(endHour)}`;
}

export function findPeakWindow(
  events: CoughEvent[],
  mode: 'daily' | 'weekly' | 'monthly'
): string {
  const coughs = onlyCoughs(events);
  if (coughs.length === 0) return 'No data yet';

  const buckets = new Map<string, number>();
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  for (const ev of coughs) {
    const d = new Date(ev.timestamp);
    const block = formatTwoHourBlock(d.getHours());
    let key = block;
    if (mode === 'weekly') {
      key = `${dayNames[d.getDay()]} ${block}`;
    } else if (mode === 'monthly') {
      key = `${monthNames[d.getMonth()]} ${d.getDate()} · ${block}`;
    }
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }

  let bestKey = 'No data yet';
  let bestVal = -1;
  for (const [k, v] of buckets.entries()) {
    if (v > bestVal) {
      bestVal = v;
      bestKey = k;
    }
  }
  return bestKey;
}

export function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Exact hourly bucketing for today with zeroed minutes/seconds/milliseconds. */
export function getHourlySeriesToday(
  events: CoughEvent[],
  now = new Date()
): Array<{ hour: number; label: string; coughs: number; bouts: number }> {
  const todayStart = startOfLocalDay(now).getTime();
  const tomorrowStart = +dayStart(now, 1);
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: formatHour12(hour).replace(':00 ', ''),
    coughs: 0,
    bouts: 0,
  }));

  const todaysEvents = onlyCoughs(events).filter(
    (e) => e.timestamp >= todayStart && e.timestamp < tomorrowStart && e.timestamp <= +now
  );
  for (const ev of todaysEvents) {
    const h = new Date(ev.timestamp).getHours();
    buckets[h].coughs += 1;
  }

  const todaysBouts = clusterIntoBouts(events.filter(e=>e.timestamp<=+now)).filter(b => b.startTime >= todayStart && b.startTime < tomorrowStart);
  for (const b of todaysBouts) {
    const h = new Date(b.startTime).getHours();
    buckets[h].bouts += 1;
  }

  return buckets;
}

export function dayStart(now: Date, offset: number) {
  const result = startOfLocalDay(now);
  result.setDate(result.getDate() + offset);
  return result;
}

function combinedIntervals(sessions: TrackingSession[], from = 0, to = Infinity) {
  const spans: Array<{start: number; end: number}> = [];
  for (const s of [...sessions].sort((a,b) => a.startedAt - b.startedAt)) {
    const start = Math.max(from, s.startedAt), end = Math.min(to, s.endedAt);
    if (end <= start) continue;
    const last = spans.at(-1);
    if (last && last.end >= start) last.end = Math.max(last.end, end);
    else spans.push({ start, end });
  }
  return spans;
}

export function getDailySeries(events: CoughEvent[], aqiByDate: Map<string, DailyAirQuality>,
  days: number, profile: PatientProfile, now = new Date(), sessions: TrackingSession[] = []) {
  const result = Array.from({ length: days }, (_, i) => {
    const day = dayStart(now, i + 1 - days), dateKey = toLocalDateKey(day);
    const air = aqiByDate.get(dateKey);
    const spans = combinedIntervals(sessions, +day, Math.min(+dayStart(day, 1), +now));
    return {
      dateKey, label: day.toLocaleDateString('en-US', days <= 7 ? {weekday:'short'} : {month:'short',day:'numeric'}),
      coughs: 0, bouts: 0, nighttimeCoughs: 0, trackedCoughs: 0, trackedBouts: 0, trackedNight: 0,
      trackedSec: Math.round(spans.reduce((n,s) => n + s.end - s.start, 0) / 1000),
      pm25: air?.pm25 ?? null, usAqi: air?.usAqi ?? null, source: air?.source,
      city: air?.cityLabel, spans
    };
  });
  const index = new Map(result.map(d => [d.dateKey,d]));
  const tracked: CoughEvent[] = [];
  const coughs = onlyCoughs(events).filter(e => e.timestamp <= +now);
  for (const e of coughs) {
    const d = index.get(toLocalDateKey(e.timestamp));
    if (!d) continue;
    const night = isNighttimeTimestamp(e.timestamp, profile.sleepStartHour, profile.sleepEndHour);
    d.coughs++;
    if (night) d.nighttimeCoughs++;
    if (e.source !== 'manual' && d.spans.some(s => e.timestamp >= s.start && e.timestamp <= s.end)) {
      tracked.push(e);
      d.trackedCoughs++;
      if (night) d.trackedNight++;
    }
  }
  for (const b of clusterIntoBouts(coughs)) {
    const d = index.get(toLocalDateKey(b.startTime));
    if (d) d.bouts++;
  }
  for (const b of clusterIntoBouts(tracked)) {
    const d = index.get(toLocalDateKey(b.startTime));
    if (d) d.trackedBouts++;
  }
  return result;
}

export type Day = ReturnType<typeof getDailySeries>[number];

export function buildPeriodReports(events: CoughEvent[], profile: PatientProfile, now = new Date(), sessions: TrackingSession[] = []) {
  const rows = getDailySeries(events, new Map(), 60, profile, now, sessions);
  function report(days: number, title: string, mode: 'daily'|'weekly'|'monthly'): PeriodReport {
    const current = rows.slice(-days), prev = rows.slice(-days*2, -days);
    const inRange = events.filter(e => e.timestamp >= +dayStart(now,1-days) && e.timestamp <= +now);
    const currentCount = current.reduce((n,d)=>n+d.coughs,0);
    const previousCount = prev.reduce((n,d)=>n+d.coughs,0);
    const coveredSec = current.reduce((n,d)=>n+d.trackedSec,0);
    const previousCoveredSec = prev.reduce((n,d)=>n+d.trackedSec,0);
    return {title,currentCount,previousCount,coveredSec,previousCoveredSec,
      currentBouts: current.reduce((n,d)=>n+d.bouts,0),
      percentageChange: coveredSec && previousCoveredSec ? pctChange(currentCount,previousCount) : null,
      peakWindow: findPeakWindow(inRange,mode),
      nighttimeSharePct: currentCount ? Math.round(100 * current.reduce((n,d)=>n+d.nighttimeCoughs,0)/currentCount) : 0};
  }
  return {daily:report(1,'Today','daily'), weekly:report(7,'Last 7 days','weekly'),monthly:report(30,'Last 30 days','monthly')};
}

export function computePearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length < 3 || xs.length !== ys.length) return null;
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  if (denom === 0) return null;
  return Math.round((num / denom) * 100) / 100;
}

// Product thresholds for withholding estimates, not a validated clinical standard.
export const MIN_DAILY_SEC = 1800;
function comparison(events: CoughEvent[], sessions: TrackingSession[], profile: PatientProfile, now: Date) {
  const days = getDailySeries(events, new Map(), 14, profile, now, sessions);
  const usable = (d: Day) => d.trackedSec >= MIN_DAILY_SEC;
  const recent = days.slice(-3), prior = days.slice(0,-3).filter(usable);
  if (!recent.every(usable) || prior.length < 3) return null;
  const rate = (rows: Day[]) => 3600 * rows.reduce((s,d)=>s+d.trackedBouts,0) / rows.reduce((s,d)=>s+d.trackedSec,0);
  const baseline = rate(prior);
  if (!baseline) return null;
  const count = recent.reduce((n,d)=>n+d.trackedCoughs,0);
  return {ratio:rate(recent)/baseline,nightShare:count ? recent.reduce((n,d)=>n+d.trackedNight,0)/count : 0};
}

export function computeFlareRisk(events: CoughEvent[], airQualityHistory: DailyAirQuality[], checkIns: CheckInEntry[],
  profile: PatientProfile, now = new Date(), _vitals: VitalsReading[] = [], sessions: TrackingSession[] = []): FlareRiskSummary {
  const stats = comparison(events, sessions, profile, now);
  if (!stats) return {score:0,level:'Low',hasEnoughData:false,reasons:[
    'A comparison needs 30 tracked minutes on each of the last three days and on at least three earlier days in the past two weeks, with a nonzero baseline.'
  ]};
  const {ratio,nightShare} = stats;
  const latestAqi = freshAirQuality(airQualityHistory, now);
  const latestCheckIn = freshCheckIn(checkIns, now);

  let score = 15;
  const reasons: string[] = [];

  if (ratio >= 1.5) {
    score += 34;
    reasons.push(`Tracked bouts per hour over 3 days are up ${Math.round((ratio - 1) * 100)}% vs baseline.`);
  } else if (ratio >= 1.2) {
    score += 20;
    reasons.push(`Tracked bouts per hour over 3 days are trending up ${Math.round((ratio - 1) * 100)}%.`);
  } else {
    reasons.push('The tracked bout rate is below the 20% increase threshold.');
  }

  if (nightShare >= 0.45) {
    score += 20;
    reasons.push(`${Math.round(nightShare * 100)}% of recent coughs occurred during sleep hours.`);
  } else if (nightShare >= 0.25) {
    score += 10;
    reasons.push(`${Math.round(nightShare * 100)}% of recent coughs occurred overnight.`);
  }

  if (latestAqi && latestAqi.pm25 !== null && latestAqi.pm25 >= 55) {
    score += 20;
    reasons.push(`Elevated PM2.5 (${Math.round(latestAqi.pm25)} µg/m³) recorded today.`);
  } else if (latestAqi && latestAqi.pm25 !== null && latestAqi.pm25 >= 35) {
    score += 12;
    reasons.push(`Moderate-high PM2.5 (${Math.round(latestAqi.pm25)} µg/m³) detected today.`);
  }

  if (latestCheckIn && latestCheckIn.sleepDisruptionScore <= 2) {
    score += 14;
    reasons.push('Latest check-in reports frequent sleep disruption from coughing.');
  } else if (latestCheckIn && latestCheckIn.dailyTaskImpactScore <= 2) {
    score += 8;
    reasons.push('Latest check-in notes daily task interference.');
  }

  score = Math.min(100, Math.max(0, Math.round(score)));
  const level: FlareRiskSummary['level'] =
    score >= 75 ? 'High' : score >= 50 ? 'Elevated' : score >= 30 ? 'Moderate' : 'Low';

  return { score, level, reasons, hasEnoughData: true };
}

export function detectRedFlags(
  events: CoughEvent[],
  airQualityHistory: DailyAirQuality[],
  checkIns: CheckInEntry[],
  profile: PatientProfile,
  now = new Date(),
  _vitals: VitalsReading[] = [],
  sessions: TrackingSession[] = []
): RedFlagAlert[] {
  const alerts: RedFlagAlert[] = [];
  const stats = comparison(events,sessions,profile,now);
  if (stats && stats.ratio >= 1.4) {
    const pct = Math.round((stats.ratio-1)*100);
    alerts.push({id:'spike-3day', severity:'warning', title:'Tracked bout rate increased',
      detail:'Bouts per tracked hour rose '+pct+'% over three days compared with earlier tracked days.',
      recommendation:'Review session coverage and any changes in symptoms.'});
  }
  const [today] = getDailySeries(events,new Map(),1,profile,now,sessions);
  if (today.trackedCoughs >= 8 && today.trackedNight/today.trackedCoughs >= .45) {
    alerts.push({id:'night-burden',severity:'warning',title:'Coughs during sleep hours',
      detail:today.trackedNight+' of '+today.trackedCoughs+' tracked coughs occurred during your sleep window.',
      recommendation:'Check the timing in your session history.'});
  }

  const latestAqi = freshAirQuality(airQualityHistory, now);
  if (latestAqi && latestAqi.usAqi !== null && latestAqi.usAqi >= 100) {
    alerts.push({
      id: 'aqi-trigger',
      severity: latestAqi.usAqi >= 150 ? 'critical' : 'warning',
      title: `Poor air quality alert (AQI ${Math.round(latestAqi.usAqi)})`,
      detail:
        latestAqi.pm25 !== null
          ? `PM2.5 is currently ${Math.round(latestAqi.pm25)} µg/m³ in ${latestAqi.cityLabel}.`
          : `Air quality is poor in ${latestAqi.cityLabel} (PM2.5 value unavailable).`,
      recommendation: 'Check local air quality guidance and the time of this reading.',
    });
  }

  const latestCheckIn = freshCheckIn(checkIns, now);
  if (latestCheckIn && latestCheckIn.sleepDisruptionScore <= 2) {
    alerts.push({
      id: 'sleep-impact',
      severity: 'warning',
      title: 'Sleep disruption reported',
      detail: 'Your latest check-in recorded frequent sleep disruption.',
      recommendation: 'Review your sleep window and recent check-ins.',
    });
  }

  return alerts.sort((a,b) => Number(b.severity === 'critical') - Number(a.severity === 'critical'));
}

export interface TrackingStats {
  sessionCount: number;
  totalDurationSec: number;
  /** Coughs whose timestamp falls inside a recorded tracking session. */
  coughsDuringTracking: number;
  /** Null when no tracking time is recorded — a rate would be invented. */
  coughsPerTrackedHour: number | null;
}

/**
 * Tracking coverage: the denominator cough counts were missing.
 * Only coughs recorded while the mic was actually on count toward the
 * per-hour rate; manually added coughs outside a session do not.
 */
export function getTrackingStats(
  events: CoughEvent[],
  sessions: TrackingSession[]
): TrackingStats {
  const valid = sessions.filter((s) => s.endedAt > s.startedAt);
  const intervals = combinedIntervals(valid);
  const totalDurationSec = Math.round(intervals.reduce((n,s)=> n+s.end-s.start,0)/1000);
  const coughsDuringTracking = onlyCoughs(events).filter(e =>
    e.source !== 'manual' && intervals.some(s=>e.timestamp >= s.start && e.timestamp <= s.end)
  ).length;
  return {
    sessionCount: valid.length,
    totalDurationSec,
    coughsDuringTracking,
    coughsPerTrackedHour:
      totalDurationSec > 0
        ? Math.round((coughsDuringTracking / (totalDurationSec / 3600)) * 10) / 10
        : null,
  };
}

/** "2h 15m", "45m", "30s". Zero stays "0m" so callers can show their own empty text. */
export function formatTrackedDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec < 60) return `${sec}s`;
  const totalMinutes = Math.round(sec / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

/** Minimum paired days before a PM2.5 correlation is shown at all. */
export const MIN_CORRELATION_PAIRED_DAYS = 10;

/** Use daily averages only. Untracked dates and live snapshots cannot form pairs. */
export function pm25BoutCorrelation(daily: Pick<Day,'pm25'|'trackedSec'|'trackedBouts'|'source'>[]) {
  const paired = daily.filter(d => d.source === 'history' && d.pm25 !== null && d.trackedSec >= MIN_DAILY_SEC);
  return {pairedDays:paired.length,correlation:paired.length < MIN_CORRELATION_PAIRED_DAYS ? null :
    computePearsonCorrelation(paired.map(d => d.pm25!),paired.map(d => 3600*d.trackedBouts/d.trackedSec))};
}
