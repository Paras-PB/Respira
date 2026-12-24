import { Button } from '@/components/ui/button';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { CheckInView } from './components/CheckInView';
import { Sidebar } from './components/Sidebar';
import { SummaryView } from './components/SummaryView';
import { ProfileView } from './components/ProfileView';
import { detectRedFlags } from './lib/analytics';
import {
  fetchAirQualityHistoryByCoords,
  fetchLiveAirQualityByCoords,
  getCurrentCoordinates,
  mergeAirQualityHistory,
  searchCities,
  type CityChoice,
} from './lib/aqi';
import { clearAllLocalData, loadState, saveState, type RespiraState } from './lib/storage';
import { hasProfile } from './lib/seedData';
import {
  loadAdvanced,
  loadOnboardingDismissed,
  loadTheme,
  saveAdvanced,
  saveOnboardingDismissed,
  saveTheme,
  type Theme,
} from './lib/preferences';
import { pathForTab, tabFromPath } from './lib/routing';
import type {
  CheckInEntry,
  CoughEvent,
  DailyAirQuality,
  NavTab,
  PatientProfile,
  TrackingSession,
  VitalsReading,
} from './types';

// Heavy views load on demand so the Summary screen does not pay for
// Recharts (Trends), MediaPipe (Live Tracker) or the scan/report code.
const LiveTrackerView = lazy(() =>
  import('./components/LiveTrackerView').then((m) => ({ default: m.LiveTrackerView }))
);
const TrendsView = lazy(() =>
  import('./components/TrendsView').then((m) => ({ default: m.TrendsView }))
);
const ScgScanView = lazy(() =>
  import('./components/ScgScanView').then((m) => ({ default: m.ScgScanView }))
);
const ReportView = lazy(() =>
  import('./components/ReportView').then((m) => ({ default: m.ReportView }))
);

function ViewLoading() {
  return <p className="text-sm text-slate-400 py-10 text-center">Loading…</p>;
}

export default function App() {
  const [state, setState] = useState<RespiraState>(() => loadState());
  // One URL per tab: the starting tab comes from the address bar so
  // refresh and shared links land on the right screen.
  const [activeTab, setActiveTab] = useState<NavTab>(
    () => tabFromPath(window.location.pathname) ?? 'summary'
  );
  const [isFetchingAqi, setIsFetchingAqi] = useState(false);
  const [aqiError, setAqiError] = useState<string | null>(null);
  const [cityChoices, setCityChoices] = useState<CityChoice[]>([]);
  const [isTrackingLive, setIsTrackingLive] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [theme, setTheme] = useState<Theme>(() =>
    loadTheme(
      state.events.length > 0 ||
        state.checkIns.length > 0 ||
        state.vitals.length > 0 ||
        state.sessions.length > 0 ||
        hasProfile(state.profile)
    )
  );
  const [advanced, setAdvanced] = useState<boolean>(() => loadAdvanced());
  // Onboarding eligibility is captured once at first open (empty profile
  // and no data, never dismissed) so completing step 1 does not make
  // the guide vanish before the tracking step. Returning users with
  // data never see it.
  const [showOnboarding, setShowOnboarding] = useState<boolean>(
    () =>
      !loadOnboardingDismissed() &&
      !hasProfile(state.profile) &&
      state.events.length === 0 &&
      state.checkIns.length === 0 &&
      state.vitals.length === 0 &&
      state.sessions.length === 0
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'light' ? '#f8fafc' : '#0f172a');
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveAdvanced(advanced);
  }, [advanced]);

  const dismissOnboarding = useCallback(() => {
    saveOnboardingDismissed();
    setShowOnboarding(false);
  }, []);

  /**
   * Leaving a running mic session or chest scan stops it (the session
   * is still recorded), so ask first instead of silently ending it.
   * Returns false when the user chooses to stay.
   */
  const confirmLeaveActiveSession = useCallback(
    (nextTab: NavTab): boolean => {
      if (nextTab === activeTab) return true;
      if (activeTab === 'tracker' && isTrackingLive) {
        return window.confirm(
          'Tracking is running. Leave and stop tracking? Your tracked time so far will be saved.'
        );
      }
      if (activeTab === 'vitals' && isScanning) {
        return window.confirm('A heart scan is running. Leave and stop the scan?');
      }
      return true;
    },
    [activeTab, isTrackingLive, isScanning]
  );

  const navigate = useCallback(
    (tab: NavTab) => {
      if (!confirmLeaveActiveSession(tab)) return;
      setActiveTab(tab);
      if (window.location.pathname !== pathForTab(tab)) {
        window.history.pushState(null, '', pathForTab(tab));
      }
    },
    [confirmLeaveActiveSession]
  );

  // Normalize unknown/root URLs and follow browser back/forward.
  useEffect(() => {
    if (tabFromPath(window.location.pathname) === null) {
      window.history.replaceState(null, '', pathForTab('summary'));
    }
    const onPopState = () => {
      const tab = tabFromPath(window.location.pathname) ?? 'summary';
      if (!confirmLeaveActiveSession(tab)) {
        // Stay: restore the current tab's URL.
        window.history.pushState(null, '', pathForTab(activeTab));
        return;
      }
      setActiveTab(tab);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeTab, confirmLeaveActiveSession]);

  // Warn before closing/reloading mid-session.
  useEffect(() => {
    if (!isTrackingLive && !isScanning) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isTrackingLive, isScanning]);

  useEffect(() => {
    // Surface storage failures (full / private mode) instead of losing
    // data silently. Dismissing hides it until the next failed save.
    setSaveFailed(!saveState(state));
  }, [state]);

  const alerts = useMemo(
    () =>
      detectRedFlags(
        state.events,
        state.airQuality,
        state.checkIns,
        state.profile,
        new Date(),
        state.vitals
      ),
    [state.events, state.airQuality, state.checkIns, state.profile, state.vitals]
  );

  const handleSaveVitals = useCallback((reading: VitalsReading) => {
    setState((prev) => ({
      ...prev,
      vitals: [...prev.vitals, reading],
    }));
  }, []);

  const handleRecordEvent = useCallback((event: CoughEvent) => {
    setState((prev) => ({
      ...prev,
      events: [...prev.events, event],
    }));
  }, []);

  const handleSessionEnd = useCallback((session: TrackingSession) => {
    setState((prev) => ({
      ...prev,
      sessions: [...prev.sessions, session],
    }));
  }, []);

  const handleAddCheckIn = useCallback((entry: CheckInEntry) => {
    setState((prev) => ({
      ...prev,
      checkIns: [...prev.checkIns, entry],
    }));
  }, []);

  const handleCityChange = useCallback((city: string) => {
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, city },
    }));
  }, []);

  /**
   * Store a fresh live snapshot plus daily-average history in one update.
   * History merges first (past days become daily averages); the live
   * snapshot then wins for today. See mergeAirQualityHistory for rules.
   */
  const applyAirQuality = useCallback(
    (live: DailyAirQuality, history: DailyAirQuality[]) => {
      setState((prev) => {
        const merged = mergeAirQualityHistory(prev.airQuality, history, live.dateKey);
        const existsIdx = merged.findIndex((a) => a.dateKey === live.dateKey);
        const updated =
          existsIdx >= 0
            ? merged.map((a, idx) => (idx === existsIdx ? live : a))
            : [...merged, live].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
        return {
          ...prev,
          profile: { ...prev.profile, city: live.cityLabel },
          airQuality: updated,
        };
      });
    },
    []
  );

  const fetchForCoords = useCallback(
    async (lat: number, lon: number, knownCityLabel?: string): Promise<boolean> => {
      const live = await fetchLiveAirQualityByCoords(lat, lon, knownCityLabel);
      if (!live) return false;
      // History is best-effort: a failure returns [] and changes nothing.
      const history = await fetchAirQualityHistoryByCoords(lat, lon, live.cityLabel);
      applyAirQuality(live, history);
      return true;
    },
    [applyAirQuality]
  );

  const handleSelectCity = useCallback(
    async (choice: CityChoice) => {
      setCityChoices([]);
      setAqiError(null);
      setIsFetchingAqi(true);
      const ok = await fetchForCoords(choice.latitude, choice.longitude, choice.label);
      setIsFetchingAqi(false);
      if (!ok) {
        setAqiError(`Could not fetch live air quality for "${choice.label}".`);
      }
    },
    [fetchForCoords]
  );

  const handleRefreshAqi = useCallback(
    async (city: string) => {
      if (!city.trim()) {
        setAqiError('Allow location access or enter a city name in Trends & AQI.');
        return;
      }
      setAqiError(null);
      setCityChoices([]);
      setIsFetchingAqi(true);
      // Profile city is stored as a label ("Cambridge, England, United
      // Kingdom"); search by the place name and prefer an exact label
      // match so Refresh does not ask again for a place already chosen.
      const query = city.split(',')[0].trim() || city.trim();
      const choices = await searchCities(query);
      if (choices.length === 0) {
        setIsFetchingAqi(false);
        setAqiError(`Could not find live air quality for "${city}".`);
        return;
      }
      const exact = choices.find(
        (c) => c.label.toLowerCase() === city.trim().toLowerCase()
      );
      if (exact || choices.length === 1) {
        const choice = exact ?? choices[0];
        const ok = await fetchForCoords(choice.latitude, choice.longitude, choice.label);
        setIsFetchingAqi(false);
        if (!ok) {
          setAqiError(`Could not fetch live air quality for "${choice.label}".`);
        }
        return;
      }
      setIsFetchingAqi(false);
      setCityChoices(choices);
    },
    [fetchForCoords]
  );

  const handleUseLiveLocation = useCallback(async () => {
    setAqiError(null);
    setCityChoices([]);
    setIsFetchingAqi(true);
    try {
      const coords = await getCurrentCoordinates();
      const ok = await fetchForCoords(coords.lat, coords.lon);
      if (!ok) {
        setAqiError('Location found, but could not fetch live air quality right now.');
      }
    } catch {
      setAqiError('Location permission denied. Allow GPS in your browser or enter your city in Trends & AQI.');
    } finally {
      setIsFetchingAqi(false);
    }
  }, [fetchForCoords]);

  const handleClearData = useCallback(() => {
    setState((prev) => clearAllLocalData(prev.profile));
  }, []);

  const handleImportBackup = useCallback((imported: RespiraState) => {
    setState(imported);
  }, []);

  const handleSaveProfile = useCallback((profile: PatientProfile) => {
    setState((prev) => ({ ...prev, profile }));
  }, []);

  const handleDeleteEvent = useCallback((eventId: string) => {
    setState((prev) => ({ ...prev, events: prev.events.filter((e) => e.id !== eventId) }));
  }, []);

  const handleDeleteBout = useCallback((startTime: number, endTime: number) => {
    setState((prev) => ({
      ...prev,
      events: prev.events.filter((e) => e.timestamp < startTime || e.timestamp > endTime),
    }));
  }, []);

  const handleDeleteCheckIn = useCallback((checkInId: string) => {
    setState((prev) => ({ ...prev, checkIns: prev.checkIns.filter((c) => c.id !== checkInId) }));
  }, []);

  const handleDeleteVitals = useCallback((vitalsId: string) => {
    setState((prev) => ({ ...prev, vitals: prev.vitals.filter((v) => v.id !== vitalsId) }));
  }, []);

  // Location is requested only when the user taps GPS or Refresh. No automatic GPS on startup.

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-3 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-cyan-600 focus:text-white text-sm font-semibold"
      >
        Skip to main content
      </a>
      <Sidebar
        activeTab={activeTab}
        onSelect={navigate}
        alertCount={alerts.length}
        isTrackingLive={isTrackingLive}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        advanced={advanced}
        onToggleAdvanced={() => setAdvanced((v) => !v)}
      />

      <main id="main-content" className="lg:pl-64 pb-24 lg:pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {saveFailed && (
            <div
              className="mb-4 flex items-start justify-between gap-3 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/40"
              role="alert"
            >
              <p className="text-sm text-rose-200 leading-relaxed">
                <strong>Could not save your data on this device.</strong> Storage may be
                full or this browser is in private mode. New readings may be lost when
                you close the app — export a backup from the Summary tab to keep them.
              </p>
              <Button variant="outline"
                onClick={() => setSaveFailed(false)}
                className="shrink-0 px-3 text-sm font-semibold text-rose-200 hover:text-white cursor-pointer"
              >
                Dismiss
              </Button>
            </div>
          )}

          {activeTab === 'summary' && (
            <SummaryView
              events={state.events}
              checkIns={state.checkIns}
              airQuality={state.airQuality}
              vitals={state.vitals}
              sessions={state.sessions}
              profile={state.profile}
              isFetchingAqi={isFetchingAqi}
              aqiError={aqiError}
              cityChoices={cityChoices}
              onSelectCity={handleSelectCity}
              onDismissCityChoices={() => setCityChoices([])}
              onRefreshAqi={handleRefreshAqi}
              onUseLiveLocation={handleUseLiveLocation}
              onNavigate={navigate}
              onClearData={handleClearData}
              onDeleteBout={handleDeleteBout}
              onImportBackup={handleImportBackup}
              advanced={advanced}
              showOnboarding={showOnboarding}
              onDismissOnboarding={dismissOnboarding}
            />
          )}

          {activeTab === 'tracker' && (
            <Suspense fallback={<ViewLoading />}>
              <LiveTrackerView
                onRecordEvent={handleRecordEvent}
                onDeleteEvent={handleDeleteEvent}
                onSessionEnd={handleSessionEnd}
                onListeningChange={setIsTrackingLive}
                advanced={advanced}
              />
            </Suspense>
          )}

          {activeTab === 'vitals' && (
            <Suspense fallback={<ViewLoading />}>
              <ScgScanView
                vitals={state.vitals}
                onSaveReading={handleSaveVitals}
                onDeleteReading={handleDeleteVitals}
                onScanningChange={setIsScanning}
                advanced={advanced}
              />
            </Suspense>
          )}

          {activeTab === 'checkin' && (
            <CheckInView
              checkIns={state.checkIns}
              onAddCheckIn={handleAddCheckIn}
              onDeleteCheckIn={handleDeleteCheckIn}
            />
          )}

          {activeTab === 'trends' && (
            <Suspense fallback={<ViewLoading />}>
              <TrendsView
                events={state.events}
                airQuality={state.airQuality}
                sessions={state.sessions}
                profile={state.profile}
                isFetchingAqi={isFetchingAqi}
                aqiError={aqiError}
                cityChoices={cityChoices}
                onSelectCity={handleSelectCity}
                onDismissCityChoices={() => setCityChoices([])}
                onRefreshAqi={handleRefreshAqi}
                onUseLiveLocation={handleUseLiveLocation}
                onCityChange={handleCityChange}
                advanced={advanced}
                theme={theme}
              />
            </Suspense>
          )}

          {activeTab === 'profile' && (
            <ProfileView profile={state.profile} onSaveProfile={handleSaveProfile} />
          )}

          {activeTab === 'report' && (
            <Suspense fallback={<ViewLoading />}>
              <ReportView
                events={state.events}
                checkIns={state.checkIns}
                airQuality={state.airQuality}
                vitals={state.vitals}
                sessions={state.sessions}
                profile={state.profile}
              />
            </Suspense>
          )}
        </div>
      </main>
    </div>
  );
}
