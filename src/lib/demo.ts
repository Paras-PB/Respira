import { dayStart, toLocalDateKey } from './analytics';
import { DEFAULT_PROFILE } from './seedData';
import type { RespiraState } from './storage';

export function demoState(now: Date): RespiraState {
  const city = 'Sample City';
  const result: RespiraState = {
    profile: {...DEFAULT_PROFILE, name: 'Demo profile', city},
    events: [], airQuality: [], checkIns: [], sessions: [], vitals: [],
  };
  for (let i = 0; i < 30; i++) {
    const day = dayStart(now,-i);
    const endedAt = Math.min(+now, +day + (9 + i%6)*3600000);
    const startedAt = Math.max(+day, endedAt - (52 + i%4*11)*60000);
    const durationSec = Math.floor((endedAt-startedAt)/1000);
    if (durationSec >= 60) {
      result.sessions.push({id:'session'+i,startedAt,endedAt,durationSec});
      const n = [6,12,8,4,10,3,7,5,4,2][i%10];
      for (let k = 0; k < n; k++) {
        const ts = endedAt - (Math.floor(k/2)+1) * Math.floor(durationSec*1000/n) - (k%2)*1600;
        result.events.push({id:'sample'+i+'-'+k,timestamp:ts,source:'yamnet',label:'cough',confidence:.8});
      }
    }
    result.airQuality.push({dateKey:toLocalDateKey(day), cityLabel:city,source:i ? 'history' : 'live',
      observedAt:i ? undefined : +now,pm25:[39,24,31,12,21,16,28][i%7],usAqi:i ? 58+i%5*9 : 111,
      temperatureC:null,humidity:null,pm10:null});
    if (i%7 === 1) result.checkIns.push({id:'check'+i,timestamp:endedAt+1800000,frequencyScore:3,
      dailyTaskImpactScore:4,sleepDisruptionScore:2,energyScore:3,tookMedication:false,
      triggers:['Dust or allergens'],notes:'Sample entry for the weekly review.'});
  }
  return result;
}
