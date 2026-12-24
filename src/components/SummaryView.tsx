import { Button } from '@/components/ui/button';
import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock3,
  ClipboardCheck,
  CloudFog,
  HeartPulse,
  LocateFixed,
  Mic,
  Moon,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  buildPeriodReports,
  clusterIntoBouts,
  computeFlareRisk,
  detectRedFlags,
  formatTrackedDuration,
  getCalendarAverages,
  getTrackingStats,
  latestAirQuality,
  startOfLocalDay,
  toLocalDateKey,
} from '../lib/analytics';
import { formatSleepWindow, hasProfile } from '../lib/seedData';
import { describeAqi, type CityChoice } from '../lib/aqi';
import { CityChoiceList } from './CityChoiceList';
import { ExperimentalTag } from './ExperimentalTag';
import { downloadBackup, parseBackup, type RespiraState } from '../lib/storage';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type {
  CheckInEntry,
  CoughEvent,
  DailyAirQuality,
  NavTab,
  PatientProfile,
  TrackingSession,
  VitalsReading,
} from '../types';

interface SummaryViewProps {
  events: CoughEvent[];
  checkIns: CheckInEntry[];
  airQuality: DailyAirQuality[];
  vitals: VitalsReading[];
  sessions: TrackingSession[];
  profile: PatientProfile;
  isFetchingAqi: boolean;
  aqiError: string | null;
  cityChoices: CityChoice[];
  onSelectCity: (choice: CityChoice) => void;
  onDismissCityChoices: () => void;
  onRefreshAqi: (city: string) => void;
  onUseLiveLocation: () => void;
  onNavigate: (tab: NavTab) => void;
  onClearData: () => void;
  onDeleteBout: (startTime: number, endTime: number) => void;
  onImportBackup: (state: RespiraState) => void;
  advanced: boolean;
  showOnboarding: boolean;
  onDismissOnboarding: () => void;
}

export function SummaryView({
  events,
  checkIns,
  airQuality,
  vitals,
  sessions,
  profile,
  isFetchingAqi,
  aqiError,
  cityChoices,
  onSelectCity,
  onDismissCityChoices,
  onRefreshAqi,
  onUseLiveLocation,
  onNavigate,
  onClearData,
  onDeleteBout,
  onImportBackup,
  advanced,
  showOnboarding,
  onDismissOnboarding,
}: SummaryViewProps) {
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [pendingImport, setPendingImport] = useState<RespiraState | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Analytics are memoized: they scan every event and must not rerun on
  // unrelated re-renders.
  const { todayCount, weekAvgPerDay, monthAvgPerDay } = useMemo(
    () => getCalendarAverages(events),
    [events]
  );
  const reports = useMemo(() => buildPeriodReports(events, profile), [events, profile]);
  const flareRisk = useMemo(
    () => computeFlareRisk(events, airQuality, checkIns, profile, new Date(), vitals),
    [events, airQuality, checkIns, profile, vitals]
  );
  const alerts = useMemo(
    () => detectRedFlags(events, airQuality, checkIns, profile, new Date(), vitals),
    [events, airQuality, checkIns, profile, vitals]
  );
  const tracking = useMemo(() => getTrackingStats(events, sessions), [events, sessions]);
  const todayBouts = useMemo(() => {
    const todayStart = startOfLocalDay().getTime();
    return clusterIntoBouts(
      events.filter((e) => e.timestamp >= todayStart),
      profile.sleepStartHour,
      profile.sleepEndHour
    );
  }, [events, profile.sleepStartHour, profile.sleepEndHour]);

  const latestAqi = latestAirQuality(airQuality);
  // Only a live snapshot dated today counts as live; a same-day daily
  // average (source 'history') is a partial average, not a live reading.
  const aqiIsLive =
    !!latestAqi && latestAqi.source === 'live' && latestAqi.dateKey === toLocalDateKey(new Date());
  const aqiMeta =
    latestAqi && latestAqi.usAqi !== null ? describeAqi(latestAqi.usAqi) : null;

  const riskColor =
    flareRisk.level === 'High'
      ? 'from-rose-500 to-orange-500 text-rose-300'
      : flareRisk.level === 'Elevated'
      ? 'from-amber-400 to-orange-500 text-amber-300'
      : flareRisk.level === 'Moderate'
      ? 'from-cyan-400 to-blue-500 text-cyan-300'
      : 'from-emerald-400 to-teal-500 text-emerald-300';

  const dailyDelta = reports.daily.percentageChange;

  const exportBackup = () => {
    // Full backup: every collection, including tracking sessions.
    downloadBackup({ events, checkIns, airQuality, vitals, profile, sessions });
  };

  const handleImportFile = async (file: File) => {
    setImportError(null);
    const parsed = parseBackup(await file.text());
    if (!parsed) {
      setImportError('That file is not a valid Respira backup. Nothing was changed.');
      return;
    }
    // Show what will replace current data and wait for confirmation.
    setPendingImport(parsed);
  };

  return (
    <div className="space-y-6">
      {/* Stat chips */}
      <div className="flex flex-wrap gap-2" aria-label="Key stats">
        {[
          { icon: Activity, label: 'Coughs today', value: String(todayCount) },
          { icon: BarChart3, label: '7-day avg', value: `${weekAvgPerDay}/day` },
          {
            icon: CloudFog,
            label: 'Air quality',
            value: latestAqi?.usAqi != null ? `AQI ${latestAqi.usAqi}` : 'No data',
          },
          {
            icon: Clock3,
            label: 'Tracked',
            value:
              tracking.totalDurationSec > 0
                ? formatTrackedDuration(tracking.totalDurationSec)
                : 'Not yet',
          },
        ].map(({ icon: Icon, label, value }) => (
          <span
            key={label}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-secondary/60 px-3.5 text-sm text-slate-400"
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
            <strong className="font-semibold text-white">{value}</strong>
          </span>
        ))}
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            {hasProfile(profile) ? `Good to see you, ${profile.name.split(' ')[0]}` : 'Welcome to Respira'}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {hasProfile(profile) ? (
              <>{profile.condition || 'Respiratory monitoring'} · Sleep window {formatSleepWindow(profile)}</>
            ) : (
              <>Profile not set yet. <button onClick={() => onNavigate('profile')} className="inline-link text-cyan-300 underline cursor-pointer">Add your profile</button> so the Doctor Brief shows your name.</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button variant="outline"
            onClick={() => onNavigate('tracker')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold  hover:bg-primary/85 transition cursor-pointer"
          >
            <Mic className="h-4 w-4" />
            Start Live Tracking
          </Button>
          <Button variant="outline"
            onClick={exportBackup}
            title="Download a full JSON backup of all data on this device"
            className="px-3 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-300 text-sm font-medium hover:bg-slate-700/80 transition cursor-pointer"
          >
            Export backup
          </Button>
          <Button variant="outline"
            onClick={() => importInputRef.current?.click()}
            title="Restore data from a Respira backup file"
            className="px-3 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-300 text-sm font-medium hover:bg-slate-700/80 transition cursor-pointer"
          >
            Import backup
          </Button>
          <input
            ref={importInputRef}
            type="file"
            aria-label="Choose a Respira backup file to import"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleImportFile(file);
            }}
          />
          <Button variant="outline"
            onClick={() => setShowClearConfirm(true)}
            title="Clear all locally stored readings"
            className="px-3 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-300 text-sm font-medium hover:bg-slate-700/80 transition cursor-pointer"
          >
            Clear Data
          </Button>
        </div>
      </div>

      {showOnboarding && (
        <section
          aria-label="Getting started"
          className="p-5 sm:p-6 rounded-3xl bg-cyan-500/10 border border-cyan-500/35 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold text-white">Welcome — set up in 3 steps</h3>
              <p className="text-sm text-slate-300 mt-1">
                Respira counts coughs and tracks heart and breathing from this phone.
                Your readings stay on this device.
              </p>
            </div>
            <Button variant="outline"
              type="button"
              onClick={onDismissOnboarding}
              className="shrink-0 px-3 rounded-xl border border-slate-600 text-sm font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              Skip setup
            </Button>
          </div>
          <ol className="space-y-3 text-sm text-slate-200">
            <li className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <span className="flex-1">
                <strong className="text-white">1. Add your profile.</strong>{' '}
                {hasProfile(profile)
                  ? `Done — hello, ${profile.name.split(' ')[0]}.`
                  : 'Your name and sleep hours make the Doctor Brief yours.'}
              </span>
              {!hasProfile(profile) && (
                <Button variant="outline"
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="shrink-0 px-4 rounded-xl bg-slate-800 border border-slate-600 text-sm font-semibold text-slate-100 hover:bg-slate-700 cursor-pointer"
                >
                  Add profile
                </Button>
              )}
            </li>
            <li>
              <strong className="text-white">2. Permissions, explained.</strong> The
              microphone is used only while you track, and audio is analyzed on this
              phone — it is never uploaded. Location is requested only when you tap
              GPS, and is sent to Open-Meteo and BigDataCloud to get air quality.
            </li>
            <li className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <span className="flex-1">
                <strong className="text-white">3. Run your first tracking session.</strong>{' '}
                Tap Start Microphone, allow access, and cough a few times near the phone.
              </span>
              <Button variant="outline"
                type="button"
                onClick={() => onNavigate('tracker')}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/85 cursor-pointer"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                Start tracking
              </Button>
            </li>
          </ol>
          <Button variant="outline"
            type="button"
            onClick={onDismissOnboarding}
            className="px-4 rounded-xl border border-slate-600 text-sm font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            Done — hide this guide
          </Button>
        </section>
      )}

      {showClearConfirm && (
        <div className="p-5 rounded-3xl bg-rose-500/10 border border-rose-500/40 space-y-3" role="alertdialog" aria-label="Confirm delete all data">
          <p className="text-sm font-semibold text-white">Delete all readings? This cannot be undone.</p>
          <p className="text-sm text-slate-300">
            All cough events, tracking sessions, check-ins, air-quality history and vitals scans on this device will be deleted. Your profile is kept.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline"
              onClick={exportBackup}
              className="px-4 py-2 rounded-xl bg-slate-800 border border-slate-600 text-slate-100 text-sm font-semibold hover:bg-slate-700 cursor-pointer"
            >
              Export backup first
            </Button>
            <Button variant="outline"
              onClick={() => setShowClearConfirm(false)}
              className="px-4 py-2 rounded-xl bg-slate-800 border border-slate-600 text-slate-100 text-sm font-semibold hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </Button>
            <Button variant="outline"
              onClick={() => { setShowClearConfirm(false); onClearData(); }}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-500 cursor-pointer"
            >
              Yes, delete all
            </Button>
          </div>
        </div>
      )}

      {importError && (
        <div role="alert" className="p-4 rounded-3xl bg-amber-500/10 border border-amber-500/30 text-sm text-amber-200">
          {importError}
        </div>
      )}

      {pendingImport && (
        <div className="p-5 rounded-3xl bg-cyan-500/10 border border-cyan-500/40 space-y-3" role="alertdialog" aria-label="Confirm import backup">
          <p className="text-sm font-semibold text-white">Replace current data with this backup?</p>
          <p className="text-sm text-slate-300">
            The backup contains {pendingImport.events.length} cough events,{' '}
            {pendingImport.sessions.length} tracking sessions, {pendingImport.checkIns.length}{' '}
            check-ins, {pendingImport.vitals.length} vitals scans and{' '}
            {pendingImport.airQuality.length} days of air quality
            {pendingImport.profile.name ? `, for profile "${pendingImport.profile.name}"` : ''}.
            Everything currently on this device will be replaced. This cannot be undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline"
              onClick={() => setPendingImport(null)}
              className="px-4 py-2 rounded-xl bg-slate-800 border border-slate-600 text-slate-100 text-sm font-semibold hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </Button>
            <Button variant="outline"
              onClick={() => { onImportBackup(pendingImport); setPendingImport(null); }}
              className="px-4 py-2 rounded-xl bg-cyan-600 text-white text-sm font-semibold hover:bg-cyan-500 cursor-pointer"
            >
              Yes, replace my data
            </Button>
          </div>
        </div>
      )}

      {/* Dashboard columns: actions/alerts/activity | stats/flare/coverage */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
      <div className="space-y-4 min-w-0">
        {/* Quick Actions */}
        <Card className="p-5 sm:p-6">
          <h3 className="flex items-center gap-2 text-base font-semibold text-white">
            <Zap className="h-5 w-5 text-lime-300" aria-hidden="true" />
            Quick Actions
          </h3>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <Button variant="outline"
              onClick={() => onNavigate('tracker')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/85 transition cursor-pointer"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              Start Tracking
            </Button>
            <Button variant="outline"
              onClick={() => onNavigate('checkin')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-secondary border border-border text-slate-100 text-sm font-semibold hover:bg-accent transition cursor-pointer"
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              Daily Check-in
            </Button>
            <Button variant="outline"
              onClick={() => onNavigate('vitals')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-secondary border border-border text-slate-100 text-sm font-semibold hover:bg-accent transition cursor-pointer"
            >
              <HeartPulse className="h-4 w-4" aria-hidden="true" />
              SCG Scan
            </Button>
          </div>
        </Card>

        {/* Alert Priority Queue */}
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-base font-semibold text-white">
              <AlertTriangle className="h-5 w-5 text-amber-400" aria-hidden="true" />
              Alert Priority Queue
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-slate-300">
                {alerts.length}
              </span>
            </h3>
            <Button variant="outline"
              onClick={() => onNavigate('report')}
              className="inline-link text-sm text-cyan-400 hover:text-cyan-300 cursor-pointer px-2 py-2"
            >
              Doctor Brief →
            </Button>
          </div>
          {alerts.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">
              No red-flag alerts right now. Keep tracking — alerts appear here if
              coughs, air quality, or symptoms need attention.
            </p>
          ) : (
            <div className="mt-4 grid gap-3">
              {alerts.slice(0, 2).map((alert) => (
                <div
                  key={alert.id}
                  role="alert"
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-3xl border border-l-4 ${
                    alert.severity === 'critical'
                      ? 'bg-rose-500/10 border-rose-500/35 border-l-rose-400'
                      : 'bg-amber-500/10 border-amber-500/30 border-l-amber-400'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle
                      className={`h-5 w-5 mt-0.5 shrink-0 ${
                        alert.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    />
                    <div>
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
                        {alert.title}
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            alert.severity === 'critical'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {alert.severity === 'critical' ? 'Critical' : 'Warning'}
                        </span>
                      </p>
                      <p className="text-sm text-slate-300 mt-0.5">{alert.detail}</p>
                      <p className="text-sm text-slate-400 mt-1">{alert.recommendation}</p>
                    </div>
                  </div>
                  <Button variant="outline"
                    onClick={() => onNavigate('report')}
                    className="shrink-0 inline-flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-700 text-slate-100 hover:bg-slate-800 cursor-pointer"
                  >
                    Doctor Brief
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Today's Bouts Timeline */}
        <Card className="p-6 flex flex-col">
          <div className="flex items-center justify-between">
            <div><h3 className="text-base font-semibold text-white">Recent Activity</h3><p className="text-sm text-slate-400">Today’s cough bouts</p></div>
            <Button variant="outline"
              onClick={() => onNavigate('trends')}
              className="inline-link text-sm text-cyan-400 hover:text-cyan-300 cursor-pointer px-2 py-2"
            >
              View trends →
            </Button>
          </div>
          <div className="mt-4 space-y-2.5 flex-1">
            {todayBouts.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">
                No cough bouts recorded today yet.
              </p>
            ) : (
              todayBouts
                .slice(-5)
                .reverse()
                .map((bout) => (
                  <div
                    key={bout.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/50"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">
                        {bout.eventCount} {bout.eventCount === 1 ? 'cough' : 'coughs'}
                        {bout.isNighttime && (
                          <span className="ml-2 text-xs font-semibold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                            Night
                          </span>
                        )}
                      </p>
                      <p className="text-sm text-slate-400">
                        {new Date(bout.startTime).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </p>
                    </div>
                    <span className="flex items-center gap-2">
                      {advanced && (
                        <span className="text-xs font-mono text-cyan-300">
                          {Math.round(bout.peakConfidence * 100)}% peak
                        </span>
                      )}
                      <Button variant="outline"
                        onClick={() => onDeleteBout(bout.startTime, bout.endTime)}
                        title="Delete this bout (wrong detection)"
                        className="text-xs px-2 py-1 rounded-lg bg-slate-900 border border-slate-600 text-slate-300 hover:text-rose-300 hover:border-rose-500/50 cursor-pointer"
                      >
                        Delete
                      </Button>
                    </span>
                  </div>
                ))
            )}
          </div>
        </Card>
      </div>
      <div className="space-y-4 min-w-0">
        {/* Top Metrics Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Today Coughs */}
          <Card className="p-5 hover:border-slate-700 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Today’s Coughs
              </span>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                  dailyDelta > 0
                    ? 'bg-orange-500/15 text-orange-300'
                    : 'bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {dailyDelta > 0 ? (
                  <TrendingUp className="h-3 w-3" />
                ) : (
                  <TrendingDown className="h-3 w-3" />
                )}
                {dailyDelta > 0 ? `+${dailyDelta}%` : `${dailyDelta}%`}
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-4xl font-bold text-white tabular-nums">{todayCount}</span>
              <span className="text-sm text-slate-400">coughs</span>
            </div>
            <p className="mt-2 text-sm text-slate-400">
              Clustered into <span className="text-cyan-300 font-semibold">{todayBouts.length}</span>{' '}
              distinct bouts today{advanced ? ' (8s gap rule)' : ''}
            </p>
          </Card>

          {/* 7-Day & 30-Day Averages */}
          <Card className="p-5 hover:border-slate-700 transition">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              7-Day Avg / Day
            </span>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-4xl font-bold text-white tabular-nums">{weekAvgPerDay}</span>
              <span className="text-sm text-slate-400">coughs/day</span>
            </div>
            <p className="mt-2 text-sm text-slate-400">
              30-day avg: <span className="text-slate-200 font-medium">{monthAvgPerDay}/day</span>{' '}
              (full calendar days)
            </p>
          </Card>

          {/* Nighttime Ratio */}
          <Card className="p-5 hover:border-slate-700 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Nocturnal Share
              </span>
              <Moon className="h-4 w-4 text-indigo-400" />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-4xl font-bold text-white tabular-nums">
                {reports.weekly.nighttimeSharePct}%
              </span>
              <span className="text-sm text-slate-400">overnight</span>
            </div>
            <p className="mt-2 text-sm text-slate-400 truncate">
              Peak: <span className="text-indigo-300 font-medium">{reports.daily.peakWindow}</span>
            </p>
          </Card>

          {/* Live AQI Card */}
          <Card className="p-5 hover:border-slate-700 transition">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                {aqiIsLive ? 'Live Air Quality' : 'Air Quality'}
              </span>
              <div className="flex items-center gap-2">
                <Button variant="outline"
                  onClick={onUseLiveLocation}
                  disabled={isFetchingAqi}
                  title="Detect my current GPS location"
                  aria-label="Use my GPS location for air quality"
                  className="inline-flex items-center gap-1 px-2.5 rounded-lg border border-emerald-500/30 text-sm font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer disabled:opacity-50"
                >
                  <LocateFixed className="h-4 w-4" aria-hidden="true" />
                  GPS
                </Button>
                <Button variant="outline"
                  onClick={() => (profile.city ? onRefreshAqi(profile.city) : onUseLiveLocation())}
                  disabled={isFetchingAqi}
                  aria-label="Refresh air quality"
                  className="inline-flex items-center gap-1 px-2.5 rounded-lg border border-cyan-500/30 text-sm font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${isFetchingAqi ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Refresh
                </Button>
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2.5">
              <span className={`text-4xl font-bold tabular-nums ${aqiMeta?.colorClass ?? 'text-white'}`}>
                {latestAqi && latestAqi.usAqi !== null ? Math.round(latestAqi.usAqi) : '--'}
              </span>
              <span className="text-xs text-slate-400" title="Standard 0–500 EPA Air Quality Index scale">
                AQI
              </span>
              {aqiMeta && (
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${aqiMeta.badgeClass}`}>
                  {aqiMeta.label}
                </span>
              )}
            </div>
            <p className="mt-2 text-sm text-slate-400 flex items-center gap-1.5">
              <CloudFog className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <span className="truncate">
                PM2.5: {latestAqi && latestAqi.pm25 !== null ? `${Math.round(latestAqi.pm25)} µg/m³` : '--'} ·{' '}
                {latestAqi?.cityLabel || profile.city || 'Tap GPS for live location'}
              </span>
            </p>
            {latestAqi && !aqiIsLive && (
              <p className="mt-1.5 text-sm text-amber-300">
                {latestAqi.source === 'history' && latestAqi.dateKey === toLocalDateKey(new Date())
                  ? `Daily average so far today (${latestAqi.dateKey}), not a live reading. Tap Refresh or GPS for live.`
                  : `Last updated: ${latestAqi.dateKey}. Tap Refresh or GPS for today.`}
              </p>
            )}
            {latestAqi && aqiIsLive && (
              <p className="mt-1.5 text-sm text-slate-500">Updated today ({latestAqi.dateKey})</p>
            )}
            <p className="mt-1.5 text-sm text-slate-500 leading-snug">
              GPS is used only when you tap it. Your location is sent to Open-Meteo and BigDataCloud to get air quality. Audio never leaves your phone.
            </p>
            {aqiError && (
              <p role="alert" className="mt-1.5 text-sm text-amber-300 leading-snug">{aqiError}</p>
            )}
            {cityChoices.length > 0 && (
              <div className="mt-2">
                <CityChoiceList choices={cityChoices} onSelect={onSelectCity} onDismiss={onDismissCityChoices} />
              </div>
            )}
          </Card>
        </div>

        {/* Flare Risk */}
        <Card className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-white flex flex-wrap items-center gap-2">
                Flare-Up Early Warning Score
                <ExperimentalTag />
              </h3>
              <p className="text-sm text-slate-400 mt-0.5">
                Blends 3-day bout acceleration, nocturnal ratio, PM2.5, and symptom burden.
                This score has not been tested against medical outcomes.
              </p>
            </div>
            <div className="text-right">
              {flareRisk.hasEnoughData ? (
                <>
                  <div className="text-3xl font-bold text-white tabular-nums">
                    {flareRisk.score}
                    <span className="text-base font-normal text-slate-500">/100</span>
                  </div>
                  <span className={`text-xs font-semibold ${riskColor.split(' ').pop()}`}>
                    {flareRisk.level} Risk
                  </span>
                </>
              ) : (
                <div className="text-base font-semibold text-slate-300">Not enough data yet</div>
              )}
            </div>
          </div>

          <Progress
            value={flareRisk.hasEnoughData ? flareRisk.score : 0}
            aria-label="Flare risk score"
            className="mt-4 h-3"
            indicatorClassName={`bg-gradient-to-r ${riskColor.split(' ').slice(0, 2).join(' ')} transition-all duration-700`}
          />

          <ul className="mt-5 space-y-2">
            {flareRisk.reasons.map((r, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-300">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0" />
                {r}
              </li>
            ))}
          </ul>
        </Card>


        {/* Tracking coverage: the denominator behind cough counts */}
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
              No tracking time recorded yet — cough counts have no rate until you run a
              live tracking session.
            </p>
          )}
        </Card>
      </div>
      </div>
    </div>
  );
}
