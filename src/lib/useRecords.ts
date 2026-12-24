import { useCallback, useEffect, useRef, useState } from 'react';
import { loadSnapshot, saveSnapshot, STATE_KEY, validateState, type RespiraState } from './storage';
import { demoState } from './demo';

function initial(demo: boolean) {
  try {
    const data = demo ? {state:demoState(new Date()),revision:0} : loadSnapshot();
    return {...data, error:''};
  } catch {
    return {state:validateState({}),revision:0,error:'Could not open local records. Writes are paused to protect existing data.'};
  }
}

// Serialize edits in this tab. Web Locks and the persisted revision guard other tabs.
export function useRecords(demo: boolean) {
  const [start] = useState(() => initial(demo));
  const [state,show] = useState(start.state);
  const current = useRef(state);
  const revision = useRef(start.revision);
  const [error,setError] = useState(start.error);
  const stopped = useRef(!!start.error);
  const [pending,setPending] = useState(false);
  const queue = useRef(Promise.resolve());
  const [now,tick] = useState(() => new Date());

  useEffect(() => {
    const refresh = () => tick(new Date());
    const check = (e: StorageEvent) => {
      if (demo || (e.key !== STATE_KEY && e.key !== null)) return;
      stopped.current = true;
      setError('Records changed in another tab. Saving is paused. Reload to open the latest version.');
    };
    const interval = setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('storage',check);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('storage',check);
    };
  },[demo]);

  const update = useCallback((edit:(s:RespiraState)=>RespiraState, replace=false) => {
    if (stopped.current) return;
    const next = edit(current.current);
    const display = () => {
      current.current = next;
      show(next);
      tick(new Date());
    };
    if (!replace || demo) display();
    if (demo) return;
    setPending(true);
    const task:Promise<void> = queue.current.then(async () => {
      if (stopped.current) return;
      try {
        const saved = await saveSnapshot(next,revision.current);
        revision.current = saved.revision;
        if (replace) display();
      } catch (e) {
        stopped.current = true;
        setError(e instanceof Error && e.message === 'conflict'
          ? 'Another tab has newer records. Saving is paused. Reload to continue.'
          : 'Save failed. Existing records are unchanged. Export this view before reloading. Check browser storage and Web Locks support.');
      }
    }).finally(() => { if (queue.current === task) setPending(false); });
    queue.current = task;
    return task;
  },[demo]);
  useEffect(() => {
    if (!pending && !error) return;
    const warn = (e:BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload',warn);
    return () => window.removeEventListener('beforeunload',warn);
  },[pending,error]);
  return {state,now,error,pending,update};
}
