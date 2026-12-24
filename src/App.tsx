import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AudioLines, Bell, Clock3, Play, Wind, X } from 'lucide-react';
import { CheckInView } from './components/CheckInView';
import { Sidebar } from './components/Sidebar';
import { Alerts, SummaryView } from './components/SummaryView';
import { Settings } from './components/Settings';
import { detectRedFlags, formatTrackedDuration, freshAirQuality, getDailySeries } from './lib/analytics';
import { mergeAirQualityHistory } from './lib/aqi';
import { downloadBackup } from './lib/storage';
import { useRecords } from './lib/useRecords';
import { hasProfile } from './lib/seedData';
import { loadAdvanced, loadOnboardingDismissed, loadTheme, saveAdvanced, saveOnboardingDismissed, saveTheme } from './lib/preferences';
import { pathForTab, tabFromPath } from './lib/routing';
import type { CoughEvent, NavTab, TrackingSession } from './types';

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


export default function App() {
  const [demo,switchMode] = useState(false);
  return <Workspace key={String(demo)} demo={demo} switchMode={switchMode}/>;
}

function Workspace({demo,switchMode}:{demo:boolean;switchMode:(demo:boolean)=>void}) {
  const {state,now,pending,error,update} = useRecords(demo);
  const [activeTab,setActiveTab] = useState<NavTab>(()=>tabFromPath(location.pathname)??'summary');
  const [isTrackingLive,setIsTrackingLive] = useState(false);
  const [isScanning,setIsScanning] = useState(false);
  const [theme,setTheme] = useState(()=>loadTheme(true));
  const [advanced,setAdvanced] = useState(loadAdvanced);
  const [range,setRange] = useState(7);
  const [setup,setSetup] = useState(()=>!demo && !loadOnboardingDismissed() && !hasProfile(state.profile));
  const dialog=useRef<HTMLDialogElement>(null);

  useEffect(()=>{
    document.documentElement.dataset.theme=theme;
    document.documentElement.style.colorScheme=theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#101011':'#fafafa');
    if (!demo) saveTheme(theme);
  },[theme,demo]);
  useEffect(()=>{ if (!demo) saveAdvanced(advanced); },[advanced,demo]);
  useEffect(()=>{window.scrollTo(0,0)},[activeTab]);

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


  const data=useMemo(()=>({...state,airQuality:state.airQuality.filter(a=>a.cityLabel===state.profile.city)}),[state]);
  const days=useMemo(()=>getDailySeries(data.events,new Map(data.airQuality.map(a=>[a.dateKey,a])),30,data.profile,now,data.sessions),[data,now]);
  const rows=useMemo(()=>days.slice(-range),[days,range]);
  const alerts=useMemo(()=>detectRedFlags(data.events,data.airQuality,data.checkIns,data.profile,now,[],data.sessions),[data,now]);
  const totals=rows.reduce((s,d)=>({c:s.c+d.coughs,b:s.b+d.bouts,t:s.t+d.trackedSec}),{c:0,b:0,t:0});
  const air=freshAirQuality(data.airQuality,now);
  const record=useCallback((event:CoughEvent)=>{update(s=>({...s,events:[...s.events,event]}))},[update]);
  const end=useCallback((session:TrackingSession)=>{update(s=>({...s,sessions:[...s.sessions,session]}))},[update]);
  const summary=activeTab==='summary';
  const trends=activeTab==='trends';
  const changeMode=()=>{
    if (pending || error) return;
    history.pushState(null,'','/summary');
    switchMode(!demo);
  };
  const expand=()=>dialog.current?.showModal();
  const initials=data.profile.name.trim().split(/\s+/).slice(0,2).map(w=>w.charAt(0)).join('').toUpperCase();
  const empty=!data.events.length && !data.checkIns.length && !data.sessions.length && !data.vitals.length;
  return <div className="workspace">
    <a className="skip" href="#main-content">Skip to main content</a>
    <Sidebar active={activeTab} go={navigate} dark={theme==='dark'} toggle={()=>setTheme(t=>t==='dark'?'light':'dark')}/>
    <main id="main-content">
      {demo && <div className="banner demo"><strong>Demo mode · Fictional records</strong><p>Changes disappear on exit.</p><button onClick={changeMode} className="pill">Exit demo</button></div>}
      {error && <div className="banner problem" role="alert">{error}
        <button className="pill" onClick={()=>downloadBackup(state)}>Export this view</button><button onClick={()=>location.reload()}>Reload</button></div>}
      <div className="topline">
        <div className="metrics" aria-label={'Last '+range+' days and current air quality'}>
          <span><AudioLines/>Coughs <b>{totals.t||totals.c?totals.c:'—'}</b></span>
          <span><Activity/>Bouts <b>{totals.t||totals.c?totals.b:'—'}</b></span>
          <span><Clock3/>Tracked <b>{totals.t?formatTrackedDuration(totals.t):'—'}</b></span>
          <button onClick={()=>navigate('trends')}><Wind/>US AQI <b>{air?.usAqi??'—'}</b></button>
        </div>
        <div className="account">
          <span className="status" role="status">{demo?'Demo':error?'Saving paused':pending?'Saving…':'On this device'}</span>
          <button aria-label={'Alerts, '+alerts.length} className="circle" onClick={expand}><Bell/>{alerts.length>0 && <sup>{alerts.length}</sup>}</button>
          <button className="user" onClick={()=>navigate('profile')} aria-label="Open profile"><b>{initials||'R'}</b><span>{data.profile.name||'Respira'}<small>Personal profile</small></span></button>
        </div>
      </div>
      <dialog ref={dialog} aria-label="All alerts" onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
        <button className="circle close" aria-label="Close alerts" onClick={()=>dialog.current?.close()}><X/></button>
        <Alerts alerts={alerts} full/>
      </dialog>
      {(summary || trends) && <div className="title">
        <div><h1>{summary?'Respiratory dashboard':'Trends & history'}</h1>
          <p>{now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'})} · {demo?'Sample data':data.profile.city||'Personal overview'}</p></div>
        <div className="controls">
          <select aria-label="Date range" value={range} onChange={e=>setRange(Number(e.target.value))}>
            {[1,7,14,30].map(n=><option key={n} value={n}>{n===1?'Today':'Last '+n+' days'}</option>)}
          </select>
          {summary && <button className="pill primary" onClick={()=>navigate('tracker')}><Play/>{demo?'View tracker':'Start tracking'}</button>}
        </div></div>}
      <fieldset disabled={!!error} className="content"><Suspense fallback={<p role="status">Loading…</p>}>
        {summary && <SummaryView data={data} rows={rows} now={now} go={navigate} alerts={alerts} expand={expand}
          demo={demo} explore={changeMode} setup={setup && empty} dismiss={()=>{saveOnboardingDismissed();setSetup(false)}}/>}
        {trends && <TrendsView {...{data,rows,days,now,demo,advanced}} go={navigate}
          apply={(live,history)=>update(s=>({...s,profile:{...s.profile,city:live.cityLabel},
            airQuality:[...mergeAirQualityHistory(s.airQuality,history,live.dateKey)
              .filter(a=>a.cityLabel!==live.cityLabel || a.dateKey!==live.dateKey),live]}))}
          remove={(a,b)=>update(s=>({...s,events:s.events.filter(e=>e.label!=='cough'||e.timestamp<a||e.timestamp>b)}))}/>}
        {demo && (activeTab==='tracker'||activeTab==='vitals') &&
          <section className="panel"><h2>Sensors are off in demo mode</h2><p>Exit demo to record a personal session or chest scan.</p>
            <button className="pill" onClick={()=>navigate('trends')}>Review sample sessions</button></section>}
        {!demo && !error && activeTab==='tracker' && <LiveTrackerView onRecordEvent={record} onSessionEnd={end} onListeningChange={setIsTrackingLive}
          onDeleteEvent={id=>update(s=>({...s,events:s.events.filter(e=>e.id!==id)}))} advanced={advanced}/>}
        {!demo && !error && activeTab==='vitals' && <ScgScanView vitals={data.vitals} onScanningChange={setIsScanning} advanced={advanced}
          onSaveReading={v=>update(s=>({...s,vitals:[...s.vitals,v]}))}
          onDeleteReading={id=>update(s=>({...s,vitals:s.vitals.filter(v=>v.id!==id)}))}/>}
        {activeTab==='checkin' && <CheckInView checkIns={data.checkIns} onAddCheckIn={c=>update(s=>({...s,checkIns:[...s.checkIns,c]}))}
          onDeleteCheckIn={id=>update(s=>({...s,checkIns:s.checkIns.filter(c=>c.id!==id)}))}/>}
        {activeTab==='report' && <ReportView {...{data,days,now,demo}}/>}
        {activeTab==='profile' && <Settings {...{state,update,advanced,setAdvanced,demo,pending}}/>}
      </Suspense></fieldset>
    </main>
  </div>;
}
