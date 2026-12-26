import { Download, Printer } from 'lucide-react';
import { buildPeriodReports, dayStart, formatTrackedDuration as duration, toLocalDateKey, type Day } from '../lib/analytics';
import type { RespiraState } from '../lib/storage';
import { formatSleepWindow } from '../lib/seedData';

function csvCell(value:unknown) {
  const s=String(value??'');
  return '"'+(/^[\s]*[=+@-]/.test(s) && typeof value==='string'?"'":'')+s.replaceAll('"','""')+'"';
}
export function ReportView({data,days,now,demo}:{data:RespiraState;days:Day[];now:Date;demo:boolean}) {
  const {profile,events,sessions,checkIns,vitals}=data;
  const reports=buildPeriodReports(events,profile,now,sessions);
  const from=+dayStart(now,-29);
  const recent=<T extends {timestamp:number},>(list:T[])=>list.filter(e=>e.timestamp>=from && e.timestamp<=+now).sort((a,b)=>b.timestamp-a.timestamp);
  const check=recent(checkIns)[0];
  const scans=recent(vitals);
  const scan=scans[0];
  const covered=days.filter(d=>d.trackedSec>0).length;
  const manual=recent(events).filter(e=>e.source==='manual' && e.label==='cough').length;
  function exportCsv() {
    const rows:unknown[][]=[['date','coughs_logged','bouts_started','manual','sleep_window_coughs','tracked_seconds','tracked_coughs','tracked_bouts','pm25_ug_m3','us_aqi','air_source','city','experimental_hr_bpm','breaths_min','rmssd_ms','sdnn_ms','analysis_seconds','quality_pct']];
    for (const d of days) {
      const v=scans.find(s=>toLocalDateKey(s.timestamp)===d.dateKey);
      const added=events.filter(e=>e.label==='cough' && e.source==='manual' && e.timestamp<=+now && toLocalDateKey(e.timestamp)===d.dateKey).length;
      rows.push([d.dateKey,d.coughs|| (d.trackedSec?0:null),d.bouts|| (d.trackedSec?0:null),added,d.nighttimeCoughs,d.trackedSec,
        d.trackedSec?d.trackedCoughs:null,d.trackedSec?d.trackedBouts:null,d.pm25,d.usAqi,d.source,d.city,
        v?.heartRateBpm,v?.breathingRateRpm,v?.hrvRmssdMs,v?.sdnnMs,v?.analysisSec,v?.signalQualityPct]);
    }
    const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv'}));
    const a=document.createElement('a');
    a.href=url;
    a.download='respira-30-days.csv';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <>
    <div className="controls screen-only">
      <button className="pill primary" onClick={()=>window.print()}><Printer/>Print / PDF</button>
      {!demo && <button className="pill" onClick={exportCsv}><Download/>Export CSV</button>}
    </div>
    <article className="sheet">
      <header><h2>Respira · Doctor Brief</h2><span>{now.toLocaleDateString()}</span></header>
      {demo && <strong>DEMO · FICTIONAL RECORDS</strong>}
      <p>{[profile.name||'Name unspecified',profile.age?profile.age+' years':'',profile.condition].filter(Boolean).join(' · ')}</p>
      <p>{days[0].dateKey} – {days.at(-1)!.dateKey} · Sleep window {formatSleepWindow(profile)} · Local time</p>
      <h3>Tracking coverage</h3>
      <p>{covered}/30 days tracked · {manual} manually logged coughs · {reports.monthly.currentCount} total logged</p>
      {Object.values(reports).map(r=><div className="period" key={r.title}>
        <strong>{r.title}</strong><div>{r.currentCount} logged · {r.currentBouts} bouts started · {duration(r.coveredSec)} tracked
          <p>Previous interval · {r.previousCount} logged · {duration(r.previousCoveredSec)} tracked</p>
          {r.currentCount>0 && <p>Sleep hours {r.nighttimeSharePct}% · Peak {r.peakWindow}</p>}</div></div>)}
      <p>Counts include manual entries and automated detections. A gap over 8 seconds starts a new bout. Different recording durations limit comparisons. Zero entries on untracked days do not establish absence of symptoms.</p>
      <h3>Latest check-in within 30 days</h3>
      {check ? <><p>{toLocalDateKey(check.timestamp)} · Frequency {check.frequencyScore}/5 · Sleep {check.sleepDisruptionScore}/5 · Tasks {check.dailyTaskImpactScore}/5 · Energy {check.energyScore}/5 (higher is better)</p>
        <p>Triggers · {check.triggers.join(', ')||'None selected'} · Medication logged · {check.tookMedication?'Yes':'No'}</p>
        {check.notes && <p>Notes · {check.notes.slice(0,350)}{check.notes.length>350?'… (excerpt)':''}</p>}</>:<p>None recorded.</p>}
      <h3>Air quality · {profile.city||'City unavailable'}</h3>
      <p>{days.filter(d=>d.source==='history' && d.pm25!==null).length} days with PM2.5 averages · Today’s US AQI snapshot {days.at(-1)?.source==='live'?days.at(-1)?.usAqi??'—':'—'}</p>
      <h3>Experimental chest scan</h3>
      {scan ? <p>{toLocalDateKey(scan.timestamp)} · {scan.heartRateBpm} bpm · {scan.breathingRateRpm??'—'} breaths/min · {scan.signalQualityPct}% signal quality · {scan.analysisSec??'—'} s analysed</p>:<p>No scan recorded in this period.</p>}
      <footer>Personal log for discussion. Automated detections can be wrong. Sensor estimates are unvalidated and unsuitable for diagnosis or treatment decisions.</footer>
    </article>
  </>;
}
