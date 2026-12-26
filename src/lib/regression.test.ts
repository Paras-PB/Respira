import { afterEach, expect, it, vi } from 'vitest';
import { buildPeriodReports, dayStart, getDailySeries, getTrackingStats, pm25BoutCorrelation, toLocalDateKey } from './analytics';
import { mergeAirQualityHistory } from './aqi';
import { demoState } from './demo';
import { RespiraScgEngine } from './scgEngine';
import { DEFAULT_PROFILE } from './seedData';
import { commitSnapshot, createBackup, loadSnapshot, matchesRecoveryCopy, needsRecoveryCopy, readBackup, validateState } from './storage';

const now=new Date(2026,2,9,12);
const midnight=+dayStart(now,0);
const event=(timestamp:number)=>({id:String(timestamp),timestamp,source:'yamnet' as const,confidence:.9,label:'cough' as const});
const span={id:'one',startedAt:midnight-1800000,endedAt:midnight+1800000,durationSec:3600};

afterEach(()=>{vi.unstubAllGlobals()});

it('splits a midnight session, counts an overlapping interval once and assigns bouts by start',()=>{
  const events=[event(midnight-1000),event(midnight+1000)];
  const sessions=[span,{...span,id:'two'}];
  const days=getDailySeries(events,new Map(),2,DEFAULT_PROFILE,now,sessions);
  expect(days.map(d=>d.trackedSec)).toEqual([1800,1800]);
  expect(days.map(d=>d.bouts)).toEqual([1,0]);
  expect(buildPeriodReports(events,DEFAULT_PROFILE,now,sessions).daily.currentBouts).toBe(0);
  expect(getTrackingStats(events,sessions).totalDurationSec).toBe(3600);
});

it('keeps local dates and the actual elapsed time across clock changes',()=>{
  const before=dayStart(now,-1);
  const rows=getDailySeries([],new Map(),3,DEFAULT_PROFILE,now,[{...span,startedAt:+before,endedAt:midnight}]);
  expect(rows.map(r=>r.dateKey)).toEqual(['2026-03-07','2026-03-08','2026-03-09']);
  expect(rows[1].trackedSec).toBe(86400+(dayStart(now,0).getTimezoneOffset()-before.getTimezoneOffset())*60);
});

it('excludes manual notes and unobserved days from tracked rates and association',()=>{
  const {airQuality}=demoState(now);
  const rows=getDailySeries([{...event(midnight+10),source:'manual'}],new Map(airQuality.map(d=>[d.dateKey,d])),30,DEFAULT_PROFILE,now,[span]);
  expect(rows.at(-1)?.coughs).toBe(1);
  expect(rows.at(-1)?.trackedCoughs).toBe(0);
  expect(pm25BoutCorrelation(rows)).toEqual({pairedDays:1,correlation:null});
});

it('never fills city B from a reading for city A',()=>{
  const a=demoState(now).airQuality[0];
  const b={...a,cityLabel:'B',pm25:null,pm10:40};
  const merged=mergeAirQualityHistory([a],[b],toLocalDateKey(now));
  expect(merged).toHaveLength(2);
  expect(merged.find(d=>d.cityLabel==='B')?.pm25).toBeNull();
});

it('rejects unsupported backups and previews excluded rows',()=>{
  const backup=createBackup(validateState({}));
  expect(readBackup(JSON.stringify({...backup,version:999}))).toBeNull();
  expect(readBackup(JSON.stringify({...backup,state:{...backup.state,events:'string'}}))).toBeNull();
  expect(readBackup(JSON.stringify({...backup,state:{...backup.state,events:[{}]}}))?.rejected).toBe(1);
});

it('requires a verified current copy for records or a customized profile',()=>{
  const empty=validateState({});
  const profileOnly={...empty,profile:{...empty.profile,city:'Sample'}};
  const current={...empty,events:[event(1000)]};
  expect(needsRecoveryCopy(empty)).toBe(false);
  expect(needsRecoveryCopy(profileOnly)).toBe(true);
  expect(needsRecoveryCopy(current)).toBe(true);
  const json=JSON.stringify(createBackup(current));
  expect(matchesRecoveryCopy(json,current)).toBe(true);
  expect(matchesRecoveryCopy(json,{...current,profile:profileOnly.profile})).toBe(false);
  expect(matchesRecoveryCopy(json,{...current,events:[event(2000)]})).toBe(false);
  expect(matchesRecoveryCopy('broken',current)).toBe(false);
  const invalid={...createBackup(current),state:{...current,events:[...current.events,{}]}};
  expect(matchesRecoveryCopy(JSON.stringify(invalid),current)).toBe(false);
});

it('preserves originals on a failed write and prevents resurrection by a stale tab',()=>{
  const store=new Map<string,string>([['respira.v3.events',JSON.stringify([event(1000)])]]);
  const setItem=vi.fn((k:string,v:string)=>{store.set(k,v)});
  vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k)??null,setItem,removeItem:(k:string)=>store.delete(k)});
  const original=loadSnapshot();
  const empty=validateState({});
  setItem.mockImplementationOnce(()=>{throw Error('quota')});
  expect(()=>commitSnapshot(empty,0)).toThrow('quota');
  expect(loadSnapshot()).toEqual(original);
  commitSnapshot(empty,0);
  expect(()=>commitSnapshot(original.state,0)).toThrow('conflict');
  expect(loadSnapshot().state.events).toHaveLength(0);
  expect(store.has('respira.v3.events')).toBe(false);
});

it('withholds a reading from a regularly modulated desk vibration',()=>{
  const engine=new RespiraScgEngine();
  for (let i=0;i<1500;i++) {
    const t=i/50;
    const z=(.02+.01*Math.sin(2*Math.PI*1.2*t))*Math.cos(2*Math.PI*12*t);
    engine.pushSample({t,ax:0,ay:0,az:9.81+z,lz:z});
    if (i%12===0) engine.compute();
  }
  const result=engine.compute();
  expect(result.isReliableLock).toBe(false);
  expect(result.breathingRateRpm).toBeNull();
});
