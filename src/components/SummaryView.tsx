import { useId, useMemo, useState } from 'react';
import { Activity, ArrowUpRight, AudioLines, ChartColumn, ChevronRight, ClipboardCheck, Clock3, Cloud, FileText, HeartPulse, ShieldAlert, TriangleAlert, Wind } from 'lucide-react';
import { clusterIntoBouts, dayStart, formatTrackedDuration as duration, toLocalDateKey, type Day } from '../lib/analytics';
import type { RespiraState } from '../lib/storage';
import type { NavTab, RedFlagAlert } from '../types';

type Go = (tab:NavTab)=>void;
export function Alerts({alerts,full=false,expand}:{alerts:RedFlagAlert[];full?:boolean;expand?:()=>void}) {
  return <section className="panel">
    <header><h2><ShieldAlert/>Priority alerts</h2>{expand && alerts.length>0 && <button onClick={expand}>See all ({alerts.length})</button>}</header>
    {!alerts.length && <div className="placeholder">No active alerts based on the available records. Coverage may be incomplete.</div>}
    {alerts.filter((a,i)=>full || a.severity==='critical' || i<3).map(a=>
      <details className={'notice '+a.severity} key={a.id} open={full || undefined}>
        <summary><TriangleAlert/><div><strong>{a.title}</strong><em>{a.severity}</em><p>{a.detail}</p></div><ChevronRight/></summary>
        <p>{a.recommendation}</p>
      </details>)}
  </section>;
}

type DataProps = {data:RespiraState; rows:Day[]; now:Date; go:Go};
type HistoryProps = DataProps & {remove?:(start:number,end:number)=>void};
export function History({data,rows,now,go,remove}: HistoryProps) {
  const [limit,show] = useState(20);
  const items = useMemo(()=>{
    const from = +dayStart(now,1-rows.length);
    const events = data.events.filter(e=>e.timestamp<=+now);
    const bouts = clusterIntoBouts(events,data.profile.sleepStartHour,data.profile.sleepEndHour);
    return [
      ...bouts.map(b=>({time:b.startTime,title:b.eventCount+' cough'+(b.eventCount===1?'':'s')+' in one bout',
        detail:b.isNighttime?'Sleep hours':'Awake hours',icon:AudioLines,tab:'trends' as const,end:b.endTime})),
      ...data.sessions.map(s=>({time:s.endedAt,title:'Tracking session',detail:duration(s.durationSec)+' tracked',icon:Clock3,tab:'trends' as const})),
      ...data.checkIns.map(c=>({time:c.timestamp,title:'Weekly check-in',detail:c.triggers.join(', ')||'Symptoms logged',icon:ClipboardCheck,tab:'checkin' as const})),
      ...data.vitals.map(v=>({time:v.timestamp,title:'Chest scan',detail:'Experimental · '+v.heartRateBpm+' bpm',icon:HeartPulse,tab:'vitals' as const})),
      ...data.airQuality.flatMap(a=>a.observedAt?[{time:a.observedAt,title:'Air quality updated',detail:a.cityLabel,icon:Wind,tab:'trends' as const}]:[]),
    ].filter(item=>item.time>=from && item.time<=+now).sort((a,b)=>b.time-a.time);
  },[data,rows.length,now]);
  return <section className="panel history">
    <header><h2><Activity/>{remove?'Session & activity history':'Recent activity'}</h2>
      {!remove && <button onClick={()=>go('trends')}>See history</button>}</header>
    {!items.length && <div className="placeholder">Sessions, cough bouts, scans and check-ins will appear here.</div>}
    {items.slice(0,remove?limit:4).map((item,i)=><div key={i}>
      {remove && (i===0 || toLocalDateKey(items[i-1].time)!==toLocalDateKey(item.time)) && <h3>{new Date(item.time).toLocaleDateString(undefined,{dateStyle:'medium'})}</h3>}
      <div className="entry"><item.icon/><div><strong>{item.title}</strong> <span>{item.detail}</span>
        <p>{new Date(item.time).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</p></div>
        {remove && 'end' in item && typeof item.end==='number' && <button onClick={()=>{if(confirm('Remove every cough in this bout?'))remove(item.time,Number(item.end))}}>Remove</button>}
        {(!remove || item.tab!=='trends') && <button aria-label={'Open '+item.title} onClick={()=>go(item.tab)}><ArrowUpRight/></button>}
      </div></div>)}
    {remove && items.length>limit && <button className="pill" onClick={()=>show(limit+20)}>Show more</button>}
  </section>;
}

function AirPlot({rows,ceiling}:{rows:Day[];ceiling:number}) {
  const id = useId();
  const groups:Array<Array<[number,number]>> = [];
  let line:Array<[number,number]> = [];
  rows.forEach((row,i)=>{
    if (row.pm25===null) {line=[];return}
    if (!line.length) groups.push(line);
    line.push([(i+.5)*600/rows.length,140-134*row.pm25/ceiling]);
  });
  return <svg className="area" viewBox="0 0 600 140" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
      <stop stopColor="#9b81ff" stopOpacity=".64"/><stop offset="1" stopColor="#7952ee" stopOpacity=".06"/>
    </linearGradient></defs>
    {groups.map((group,i)=>{
      const points = group.map(p=>p.join(',')).join(' ');
      return <g key={i}><polygon points={group[0][0]+',140 '+points+' '+group.at(-1)![0]+',140'} fill={'url(#'+id+')'}/>
        <polyline points={points} fill="none" stroke="#a08bff" vectorEffect="non-scaling-stroke" strokeWidth="2.5"/></g>
    })}
  </svg>;
}

export function Charts({rows,go}:{rows:Day[];go?:Go}) {
  const [key,pick] = useState('');
  const chosen=rows.find(r=>r.dateKey===key) ?? rows.at(-1)!;
  return <div className="stack charts">{(['coughs','pm25'] as const).map(field=>{
    const air=field==='pm25';
    const max=Math.max(...rows.map(r=>r[field]??0));
    const step=air?10:2;
    const ceiling=Math.max(step,Math.ceil(max/step)*step);
    const display=(row:Day)=>air ? row.pm25===null?'No reading':row.pm25.toFixed(1)+' µg/m³ · '+(row.source==='history'?'daily mean':'snapshot')
      : !row.trackedSec && !row.coughs?'Not tracked':row.coughs+' coughs · '+(row.trackedSec?duration(row.trackedSec)+' tracked':'no session');
    const hasData=rows.some(r=>air ? r.pm25!==null : r.trackedSec || r.coughs);
    return <section key={field} className={'panel plot '+field}>
      <header><h2>{air?<Cloud/>:<ChartColumn/>}{air?'PM2.5 exposure':'Cough activity'}</h2>
        {go && <button className="circle" aria-label={air?'Open air quality':'Open trends'} onClick={()=>go('trends')}><ArrowUpRight/></button>}</header>
      <p aria-live="polite"><b>{chosen.label}</b>　{display(chosen)}</p>
      {!hasData ? <div className="empty-graph">{air?<Wind/>:<AudioLines/>}
        <strong>{air?'No PM2.5 readings':'No cough data yet'}</strong>
        {air?(go?<button onClick={()=>go('trends')}>Choose a city</button>:'Search for a city to add readings.'):'Start a session or log a cough.'}</div>
      : <div className="graph">
        <div className="axis"><span>{ceiling}</span><span>{ceiling/2}</span><span>0</span></div>
        <div className="bars">{air && <AirPlot ceiling={ceiling} rows={rows}/>}
        {rows.map((r,i)=>{
          const label=rows.length>7 ? (i%Math.ceil(rows.length/5)===0?r.label:'') : r.label;
          const select=()=>pick(r.dateKey);
          return <button key={r.dateKey} onFocus={select} onPointerEnter={select} onClick={select}
            aria-label={r.dateKey+' '+display(r)} aria-pressed={chosen===r}>
            {air ? r.pm25!==null && <i style={{bottom:95.71*r.pm25/ceiling+'%'}}/> :
              r.trackedSec || r.coughs ? <i style={{height:Math.max(2,95*r.coughs/ceiling)+'%'}}/> : <span>–</span>}
            <small>{label}</small></button>})}</div>
      </div>}
      <footer>{air?'µg/m³ · Gaps indicate missing readings':'Total logged · Dashes indicate untracked days'}</footer>
    </section>
  })}</div>
}

type SummaryProps = DataProps & {alerts:RedFlagAlert[]; expand:()=>void; setup:boolean; dismiss:()=>void; explore:()=>void; demo:boolean};
export function SummaryView({alerts,expand,setup,dismiss,explore,demo,...props}:SummaryProps) {
  const {go}=props;
  return <>
    {setup && <div className="banner"><Wind/><div><strong>Set up your first session</strong>
      <p>Record a cough manually or start the microphone from Live tracker. Your records stay in this browser.</p></div>
      <button className="pill" onClick={explore}>Explore demo</button><button onClick={dismiss}>Dismiss</button></div>}
    <div className="columns overview">
      <div className="stack">
        <section className="panel"><header><h2><AudioLines/>Quick actions</h2></header>
          <div className="shortcuts">
            <button onClick={()=>go('checkin')}><ClipboardCheck/>Check-in</button>
            <button onClick={()=>go('vitals')}><HeartPulse/>Chest scan</button>
            <button onClick={()=>go('report')}><FileText/>Doctor Brief</button>
          </div>
        </section>
        <Alerts alerts={alerts} expand={expand}/>
        <History {...props}/>
        {!setup && !demo && <button className="quiet" onClick={explore}>Explore demo</button>}
      </div>
      <Charts rows={props.rows} go={go}/>
    </div></>
}
