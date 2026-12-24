import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Crosshair, Search, Wind } from 'lucide-react';
import { Charts, History } from './SummaryView';
import { CityChoiceList } from './CityChoiceList';
import { computeFlareRisk, formatTrackedDuration as duration, freshAirQuality, getHourlySeriesToday, pm25BoutCorrelation, type Day } from '../lib/analytics';
import { fetchAirQualityHistoryByCoords, fetchLiveAirQualityByCoords, getCurrentCoordinates, searchCities, type CityChoice } from '../lib/aqi';
import type { RespiraState } from '../lib/storage';
import type { DailyAirQuality, NavTab } from '../types';

interface Props {
  data:RespiraState; days:Day[]; rows:Day[]; now:Date; demo:boolean; advanced:boolean;
  go:(tab:NavTab)=>void; remove:(start:number,end:number)=>void;
  apply:(live:DailyAirQuality, history:DailyAirQuality[])=>void;
}

function AirQuality({data,now,demo,apply}:Pick<Props,'data'|'now'|'demo'|'apply'>) {
  const [city,setCity] = useState(data.profile.city);
  const [choices,list] = useState<CityChoice[]>([]);
  const [message,say] = useState('');
  const [busy,setBusy] = useState(false);
  const version=useRef(0);
  useEffect(()=>()=>{version.current++},[]);
  const live=freshAirQuality(data.airQuality,now);
  async function refresh(action:'search'|'gps'|CityChoice) {
    if (demo) return;
    const ticket=++version.current;
    setBusy(true);
    list([]);
    say('');
    try {
      let location:{lat:number;lon:number;label?:string};
      if (action==='gps') location=await getCurrentCoordinates();
      else {
        let choice;
        if (action==='search') {
          const options=await searchCities(city.split(',')[0].trim());
          if (ticket!==version.current) return;
          choice=options.find(c=>c.label.toLowerCase()===city.trim().toLowerCase());
          if (!options.length) throw Error();
          if (!choice && options.length>1) return list(options);
          choice??=options[0];
        } else choice=action;
        location={lat:choice.latitude,lon:choice.longitude,label:choice.label};
      }
      if (ticket!==version.current) return;
      const {lat,lon}=location;
      const snapshot=await fetchLiveAirQualityByCoords(lat,lon,location.label);
      if (ticket!==version.current) return;
      if (!snapshot || (snapshot.pm25===null && snapshot.usAqi===null)) throw Error();
      const history=await fetchAirQualityHistoryByCoords(lat,lon,snapshot.cityLabel);
      if (ticket!==version.current) return;
      apply(snapshot,history);
      setCity(snapshot.cityLabel);
      say(history.length?'Updated readings.':'Snapshot only. Historical readings unavailable.');
    } catch {
      if (ticket===version.current) say('Could not load air quality. Check your connection, city or location permissions.');
    } finally {
      if (ticket===version.current) setBusy(false);
    }
  }
  return <section className="panel">
    <header><h2><Wind/>Air quality</h2><strong>US AQI　{live?.usAqi??'—'}</strong></header>
    <p>{data.profile.city||'Choose a city'} · {live?'Today’s snapshot'+(live.observedAt?' at '+new Date(live.observedAt).toLocaleTimeString():''):'No current reading'}</p>
    {live && <p>PM2.5 {live.pm25??'—'} µg/m³ · PM10 {live.pm10??'—'} µg/m³ · {live.temperatureC??'—'} °C · Humidity {live.humidity??'—'}%</p>}
    {!demo && <>
      <form className="controls" onSubmit={e=>{e.preventDefault();void refresh('search')}}>
        <input aria-label="City" value={city} placeholder="City name" onChange={e=>{setCity(e.target.value);list([])}} disabled={busy}/>
        <button className="pill" disabled={busy || !city.trim()}><Search/>{busy?'Updating…':'Refresh'}</button>
        <button type="button" className="circle" title="Use current location" aria-label="Use current location" disabled={busy} onClick={()=>refresh('gps')}><Crosshair/></button>
      </form>
      <CityChoiceList choices={choices} onSelect={refresh} onDismiss={()=>list([])}/>
      <p role="status">{message}</p>
      <p>Search sends the city to Open-Meteo. Location uses coordinates with Open-Meteo and BigDataCloud.</p>
    </>}
  </section>;
}

export function TrendsView(props:Props) {
  const {data,days,rows,now,advanced}=props;
  const result=pm25BoutCorrelation(days);
  const score=computeFlareRisk(data.events,data.airQuality,data.checkIns,data.profile,now,[],data.sessions);
  const [selected,choose]=useState('');
  const day=days.find(d=>d.dateKey===selected)??days.at(-1)!;
  const hourly=getHourlySeriesToday(data.events,now);
  const total=rows.reduce((n,r)=>n+r.coughs,0);
  const night=rows.reduce((n,r)=>n+r.nighttimeCoughs,0);
  return <div className="columns">
    <div className="stack">
      <AirQuality {...props}/>
      <section className="panel"><header><h2><CalendarDays/>Tracking calendar</h2><span>30 days</span></header>
        <div className="calendar">{days.map(r=><button key={r.dateKey} className={r.trackedSec?'covered':''}
          aria-label={r.dateKey+' '+duration(r.trackedSec)} aria-pressed={r===day} onClick={()=>choose(r.dateKey)}>{Number(r.dateKey.slice(-2))}</button>)}</div>
        <p>{day.label} · {day.trackedSec?duration(day.trackedSec)+' tracked':'Not tracked'} · {day.coughs} logged · {day.bouts} bouts</p>
      </section>
      <History {...props}/>
    </div>
    <div className="stack">
      <Charts rows={rows}/>
      <section className="panel"><header><h2>Patterns</h2></header>
        <p>Selected range · {total-night} outside sleep hours · {night} during sleep hours</p>
        <h3>Today by hour</h3>
        <p>{hourly.filter(h=>h.coughs).map(h=>h.label+' · '+h.coughs).join('   /   ')||'No coughs logged today.'}</p>
        <h3>PM2.5 and bouts per tracked hour</h3>
        <p>{result.correlation===null?'No estimate': 'Correlation '+result.correlation} · {result.pairedDays} paired days in the last 30. Requires 10 daily averages with at least 30 tracked minutes each and variation in both measures. Association alone cannot establish cause.</p>
        <h3>Three-day comparison</h3>
        {score.reasons.map(reason=><p key={reason}>{reason}</p>)}
        {advanced && score.hasEnoughData && <p>Experimental index {score.score}/100. This comparison has no clinical validation and cannot predict a flare.</p>}
      </section>
    </div>
  </div>;
}
