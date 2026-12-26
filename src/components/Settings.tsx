import { useRef, useState } from 'react';
import { Database, Download, Trash2, Upload } from 'lucide-react';
import { ProfileView } from './ProfileView';
import { downloadBackup, matchesRecoveryCopy, needsRecoveryCopy, readBackup, validateState, type RespiraState } from '../lib/storage';
import type { useRecords } from '../lib/useRecords';
import { install } from '../lib/install';

interface Props {
  state:RespiraState; pending:boolean; demo:boolean; advanced:boolean;
  setAdvanced:(value:boolean)=>void; update:ReturnType<typeof useRecords>['update'];
}

export function Settings({state,pending,demo,advanced,setAdvanced,update}:Props) {
  const input=useRef<HTMLInputElement>(null);
  const recoveryInput=useRef<HTMLInputElement>(null);
  const [verified,setVerified]=useState<RespiraState|null>(null);
  const [message,say]=useState('');
  const [preview,previewFile]=useState<ReturnType<typeof readBackup>>(null);
  const [reading,read]=useState(false);
  const [form,reset]=useState(0);
  const busy=pending||reading;
  const needsCopy=!!preview && needsRecoveryCopy(state);
  // A later profile edit invalidates the verified copy.
  const canRestore=!needsCopy || verified===state;
  const online=!!navigator.serviceWorker?.controller;
  async function inspect(file:File) {
    read(true);
    previewFile(null);
    setVerified(null);
    say('');
    try {
      if (file.size>12*1024*1024) throw Error();
      const result=readBackup(await file.text());
      if (!result) throw Error();
      previewFile(result);
    } catch {
      say('Unsupported or unreadable backup. Choose a Respira JSON file up to 12 MB.');
    } finally { read(false) }
  }
  async function verifyRecovery(file:File) {
    read(true);
    setVerified(null);
    say('');
    try {
      if (file.size>12*1024*1024 || !matchesRecoveryCopy(await file.text(),state)) {
        say('This file does not match the current records. Save a new recovery copy and select that file.');
        return;
      }
      setVerified(state);
    } catch {
      say('Could not read the recovery copy. Please select the saved JSON file again.');
    } finally { read(false) }
  }
  function replace(next:RespiraState,restore:boolean) {
    if (restore && (!preview || !canRestore)) return;
    if (busy || demo || !confirm(restore?'Replace all records and the profile with the reviewed backup?':'Erase all health records and air readings from this browser? Your profile will be kept.')) return;
    setVerified(null);
    previewFile(null);
    say('');
    void update(()=>next,true)?.then(()=>reset(n=>n+1));
  }
  return <div className="columns">
    <ProfileView key={form} profile={state.profile} onSaveProfile={profile=>update(s=>({...s,profile}))}/>
    <div className="stack">
      <section className="panel"><header><h2>Preferences</h2></header>
        <label><input type="checkbox" checked={advanced} onChange={e=>setAdvanced(e.target.checked)}/> Show experimental and technical details</label>
      </section>
      {!demo && <section className="panel">
        <header><h2><Database/>Data on this device</h2></header>
        <p>Only this browser stores your records. Clearing site data removes them. Backups contain sensitive information in plain text.</p>
        <div className="controls">
          <button className="pill" onClick={()=>downloadBackup(state)}><Download/>Export backup</button>
          <button className="pill" disabled={busy} onClick={()=>input.current?.click()}><Upload/>Import backup</button>
          <input ref={input} type="file" hidden accept=".json,application/json" onChange={e=>{
            const file=e.target.files?.[0];
            if (file) void inspect(file);
            e.target.value='';
          }}/>
        </div>
        <p role="status">{message}</p>
        {preview && <div className="restore"><strong>Review backup · {preview.state.profile.name||'Unnamed'}</strong>
          <p>{preview.state.events.length} events · {preview.state.sessions.length} sessions · {preview.state.checkIns.length} check-ins · {preview.state.vitals.length} scans · {preview.state.airQuality.length} air readings</p>
          <p>{preview.rejected} invalid records excluded.</p>
          {needsCopy && (canRestore ? <p role="status">Recovery copy verified.</p> : <>
            <p>Save your current records, then select the saved file to verify it before replacing them. Respira checks the file locally.</p>
            <div className="controls">
              <button className="pill" disabled={busy} onClick={()=>downloadBackup(state,'respira-recovery.json')}>Save recovery copy</button>
              <button className="pill" disabled={busy} onClick={()=>recoveryInput.current?.click()}>Verify saved copy</button>
              <input ref={recoveryInput} type="file" hidden aria-label="Recovery copy" accept=".json,application/json" onChange={e=>{
                const file=e.target.files?.[0];
                if (file) void verifyRecovery(file);
                e.target.value='';
              }}/>
            </div>
          </>)}
          <div className="controls"><button disabled={busy||!canRestore} className="pill" onClick={()=>replace(preview.state,true)}>Replace records</button>
            <button disabled={reading} onClick={()=>{previewFile(null);setVerified(null);say('')}}>Cancel</button></div></div>}
        <button className="danger" disabled={busy||!!preview} onClick={()=>replace(validateState({profile:state.profile}),false)}><Trash2/>Clear records</button>
      </section>}
      <section className="panel"><header><h2>Install Respira</h2></header>
        <p>Use your browser’s Install option, or Share → Add to Home Screen on iPhone. The dashboard and existing records work offline after caching. Live air data and the first model download require internet.</p>
        <div className="controls"><button className="pill" onClick={async()=>{if (!await install()) say('Use the browser menu to install if available.')}}>Install app</button>
          <span>{online?'Offline shell ready':'Offline setup pending or unavailable'}</span></div>
        <p>Build {import.meta.env.VITE_RESPIRA_BUILD}</p>
      </section>
    </div>
  </div>;
}
