import { Button } from '@/components/ui/button';
import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CloudFog, LocateFixed, RefreshCw, Sparkles } from 'lucide-react';
import {
  formatTrackedDuration,
  getDailySeries,
  getHourlySeriesToday,
  getTrackingStats,
  pm25BoutCorrelation,
} from '../lib/analytics';
import type { CoughEvent, DailyAirQuality, PatientProfile, TrackingSession } from '../types';
import type { CityChoice } from '../lib/aqi';
import { CityChoiceList } from './CityChoiceList';
import { ExperimentalTag } from './ExperimentalTag';
import type { Theme } from '../lib/preferences';
import { formatSleepWindow } from '../lib/seedData';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

interface TrendsViewProps {
  events: CoughEvent[];
  airQuality: DailyAirQuality[];
  sessions: TrackingSession[];
  profile: PatientProfile;
  isFetchingAqi: boolean;
  aqiError: string | null;
  cityChoices: CityChoice[];
  onSelectCity: (choice: CityChoice) => void;
  onDismissCityChoices: () => void;
  onRefreshAqi: (city: string) => void;
  onUseLiveLocation: () => void;
  onCityChange: (city: string) => void;
  advanced: boolean;
  theme: Theme;
}

export function TrendsView({
  events,
  airQuality,
  sessions,
  profile,
  isFetchingAqi,
  aqiError,
  cityChoices,
  onSelectCity,
  onDismissCityChoices,
  onRefreshAqi,
  onUseLiveLocation,
  onCityChange,
  advanced,
  theme,
}: TrendsViewProps) {
  const [cityInput, setCityInput] = useState(profile.city);

  useEffect(() => {
    if (profile.city) setCityInput(profile.city);
  }, [profile.city]);
  // Memoized: chart series scan every event and must not rebuild per render.
  const hourly = useMemo(() => getHourlySeriesToday(events), [events]);
  const weekly = useMemo(() => {
    const aqiMap = new Map(airQuality.map((a) => [a.dateKey, a]));
    return getDailySeries(events, aqiMap, 7, profile);
  }, [events, airQuality, profile]);
  const monthly = useMemo(() => {
    const aqiMap = new Map(airQuality.map((a) => [a.dateKey, a]));
    return getDailySeries(events, aqiMap, 30, profile);
  }, [events, airQuality, profile]);
  const tracking = useMemo(() => getTrackingStats(events, sessions), [events, sessions]);

  const { correlation, pairedDays } = pm25BoutCorrelation(monthly);
  const paired = { length: pairedDays };

  const rSuffix = advanced && correlation !== null ? ` (r = ${correlation})` : '';
  const corrLabel =
    correlation === null
      ? `Not enough paired data yet (${paired.length} of 10 days needed)`
      : correlation >= 0.6
      ? `Strong link${rSuffix}`
      : correlation >= 0.3
      ? `Moderate link${rSuffix}`
      : correlation <= -0.3
      ? `Inverse trend${rSuffix}`
      : `Weak or no link${rSuffix}`;

  // Recharts takes literal colours, so pick them per theme.
  const chart =
    theme === 'light'
      ? { grid: '#e4e4e7', tick: '#52525b', tooltipBg: '#ffffff', tooltipBorder: '#d4d4d8' }
      : { grid: '#262626', tick: '#a8a8ad', tooltipBg: '#1c1c1e', tooltipBorder: '#2e2e30' };

  const applyCity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cityInput.trim();
    if (!cleaned) return;
    onCityChange(cleaned);
    onRefreshAqi(cleaned);
  };

  const monthlyBouts = monthly.reduce((sum, d) => sum + d.bouts, 0);
  const monthlyPmDays = monthly.filter((d) => d.pm25 !== null).length;
  const peakHour = hourly.reduce(
    (best, h) => (h.coughs > best.coughs ? h : best),
    hourly[0] ?? { label: '--', coughs: 0 }
  );
  const weeklyCoughs = weekly.reduce((sum, d) => sum + d.coughs, 0);
  const weeklyNight = weekly.reduce((sum, d) => sum + d.nighttimeCoughs, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Trends & Environmental Correlation
          </h2>
          <p className="text-sm text-slate-400 mt-0.5">
            {advanced
              ? 'Exact hourly bucketing, bout clustering, and PM2.5 air quality overlay'
              : 'Your cough patterns by hour, day and air quality'}
          </p>
        </div>

        <form onSubmit={applyCity} className="flex flex-wrap items-center gap-2">
          <Button variant="outline"
            type="button"
            onClick={onUseLiveLocation}
            disabled={isFetchingAqi}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm font-semibold hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Use Live Location
          </Button>
          <Input
            type="text"
            aria-label="City name for air quality"
            value={cityInput}
            onChange={(e) => setCityInput(e.target.value)}
            placeholder="Or enter city name..."
            className="w-44 sm:w-52 min-h-10 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-lime-300"
          />
          <Button variant="outline"
            type="submit"
            disabled={isFetchingAqi}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-cyan-300 text-sm font-semibold hover:bg-slate-700 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetchingAqi ? 'animate-spin' : ''}`} />
            Update AQI
          </Button>
        </form>
      </div>

      <p className="text-sm text-slate-500">
        GPS is used only when you tap "Use Live Location". Your location is sent to Open-Meteo and BigDataCloud to get air quality. Audio never leaves your phone.
      </p>

      {aqiError && (
        <div role="alert" className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm">
          {aqiError}
        </div>
      )}

      <CityChoiceList choices={cityChoices} onSelect={onSelectCity} onDismiss={onDismissCityChoices} />

      {/* Tracking coverage */}
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-400 shrink-0">
          Tracking Coverage
        </span>
        {tracking.totalDurationSec > 0 ? (
          <p className="text-sm text-slate-300">
            <strong className="text-white">{formatTrackedDuration(tracking.totalDurationSec)}</strong>{' '}
            tracked across {tracking.sessionCount}{' '}
            {tracking.sessionCount === 1 ? 'session' : 'sessions'} ·{' '}
            {tracking.coughsDuringTracking} coughs while tracking ·{' '}
            <strong className="text-cyan-300">{tracking.coughsPerTrackedHour} coughs per tracked hour</strong>
          </p>
        ) : (
          <p className="text-sm text-slate-400">
            No tracking time recorded yet — daily cough counts are not rates until
            live tracking sessions are recorded.
          </p>
        )}
      </Card>

      {/* Insight Banner */}
      <div className="p-4 rounded-3xl bg-gradient-to-r from-cyan-500/10 to-indigo-500/10 border border-cyan-500/25 flex items-start gap-3">
        <Sparkles className="h-5 w-5 text-cyan-300 shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-white flex flex-wrap items-center gap-2">
            Cough bouts vs. air pollution (PM2.5): <span className="text-cyan-300">{corrLabel}</span>
            <ExperimentalTag />
          </p>
          <p className="text-sm text-slate-300 mt-0.5">
            Based on {paired.length} days that have both cough and air-quality data
            (minimum 10). It only shows whether worse air and more coughing happen on
            the same days — it does not prove pollution caused the coughs, and it has
            not been validated.
          </p>
        </div>
      </div>

      {/* 30-Day Bouts + PM2.5 Overlay */}
      <Card className="p-6 border border-slate-800">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
          <div className="flex items-center gap-2">
            <CloudFog className="h-4 w-4 text-cyan-400" />
            <h3 className="text-base font-semibold text-white">
              30-Day Cough Bouts vs. PM2.5 (µg/m³)
            </h3>
          </div>
          <span className="text-xs text-slate-400">
            Bars = Cough Bouts · Line = PM2.5 daily average (gaps = no data)
          </span>
        </div>
        <div
          className="h-72 w-full"
          role="img"
          aria-label={`Bar and line chart: cough bouts and PM2.5 for the last 30 days. ${monthlyBouts} bouts in total; air quality data on ${monthlyPmDays} of 30 days.`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={monthly} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
              <XAxis
                dataKey="label"
                tick={{ fill: chart.tick, fontSize: 12 }}
                interval={3}
              />
              <YAxis yAxisId="left" tick={{ fill: chart.tick, fontSize: 12 }} />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fill: '#b45309', fontSize: 12 }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: chart.tooltipBg,
                  borderColor: chart.tooltipBorder,
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Bar
                yAxisId="left"
                dataKey="bouts"
                name="Cough Bouts"
                fill="#22d3ee"
                radius={[6, 6, 0, 0]}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="pm25"
                name="PM2.5 (µg/m³)"
                stroke="#f59e0b"
                strokeWidth={2.5}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 text-sm text-slate-300">
          In the last 30 days: <strong className="text-white">{monthlyBouts} cough bouts</strong>{' '}
          recorded, with air-quality (PM2.5) data on {monthlyPmDays} of 30 days.
          Gaps in the orange line mean no air-quality data for that day.
        </p>
        <details className="mt-2">
          <summary className="text-sm font-semibold text-cyan-300 cursor-pointer py-2">
            See the 30-day data as a table
          </summary>
          <div className="overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-slate-800">
            <table className="w-full text-sm text-left">
              <caption className="sr-only">Daily cough bouts and PM2.5 for the last 30 days</caption>
              <thead>
                <tr className="bg-slate-800/70 text-slate-200">
                  <th scope="col" className="px-3 py-2 font-semibold">Date</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Coughs</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Bouts</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Night coughs</th>
                  <th scope="col" className="px-3 py-2 font-semibold">PM2.5 (µg/m³)</th>
                </tr>
              </thead>
              <tbody>
                {monthly.map((d) => (
                  <tr key={d.dateKey} className="border-t border-slate-800 text-slate-300">
                    <td className="px-3 py-1.5">{d.dateKey}</td>
                    <td className="px-3 py-1.5">{d.coughs}</td>
                    <td className="px-3 py-1.5">{d.bouts}</td>
                    <td className="px-3 py-1.5">{d.nighttimeCoughs}</td>
                    <td className="px-3 py-1.5">{d.pm25 !== null ? Math.round(d.pm25) : 'No data'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Card>

      {/* Hourly + Weekly Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-6 border border-slate-800">
          <h3 className="text-base font-semibold text-white mb-1">Hourly Coughs (Today)</h3>
          <p className="text-sm text-slate-400 mb-4">
            Coughs counted in each hour of today.
          </p>
          <div
            className="h-60 w-full"
            role="img"
            aria-label={`Bar chart of coughs by hour today. Peak hour ${peakHour.label} with ${peakHour.coughs} coughs.`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourly} margin={{ top: 5, right: 5, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: chart.tick, fontSize: 12 }}
                  interval={2}
                />
                <YAxis tick={{ fill: chart.tick, fontSize: 12 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: chart.tooltipBg,
                    borderColor: chart.tooltipBorder,
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="coughs" name="Coughs" fill="#a78bfa" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-sm text-slate-300">
            {peakHour.coughs > 0
              ? <>Busiest hour so far today: <strong className="text-white">{peakHour.label}</strong> with {peakHour.coughs} {peakHour.coughs === 1 ? 'cough' : 'coughs'}.</>
              : 'No coughs recorded yet today.'}
          </p>
        </Card>

        <Card className="p-6 border border-slate-800">
          <h3 className="text-base font-semibold text-white mb-1">
            Past 7 Days (Daytime vs. Nighttime)
          </h3>
          <p className="text-sm text-slate-400 mb-4">
            Night window: {formatSleepWindow(profile)}
          </p>
          <div
            className="h-60 w-full"
            role="img"
            aria-label={`Stacked bar chart of daytime and nighttime coughs for the past 7 days. ${weeklyCoughs} coughs in total, ${weeklyNight} at night.`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weekly.map((d) => ({
                  ...d,
                  daytimeCoughs: Math.max(0, d.coughs - d.nighttimeCoughs),
                }))}
                margin={{ top: 5, right: 5, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                <XAxis dataKey="label" tick={{ fill: chart.tick, fontSize: 12 }} />
                <YAxis tick={{ fill: chart.tick, fontSize: 12 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: chart.tooltipBg,
                    borderColor: chart.tooltipBorder,
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="daytimeCoughs"
                  stackId="a"
                  name="Daytime Coughs"
                  fill="#22d3ee"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="nighttimeCoughs"
                  stackId="a"
                  name="Nighttime Coughs"
                  fill="#a78bfa"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-sm text-slate-300">
            Past 7 days: <strong className="text-white">{weeklyCoughs} coughs</strong> in
            total, {weeklyNight} of them during your sleep window.
          </p>
        </Card>
      </div>
    </div>
  );
}
