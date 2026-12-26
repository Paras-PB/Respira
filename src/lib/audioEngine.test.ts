import { afterEach, expect, it, vi } from 'vitest';
import { RespiraAudioEngine } from './audioEngine';

vi.mock('@mediapipe/tasks-audio',()=>({
  AudioClassifier:{},FilesetResolver:{forAudioTasks:async()=>{throw Error('offline')}}
}));
afterEach(()=>{vi.unstubAllGlobals()});

function fakeDevice(resume:()=>Promise<void>) {
  const stop=vi.fn();
  const close=vi.fn(async()=>{});
  const getUserMedia=vi.fn(async()=>({getTracks:()=>[{stop}]}));
  vi.stubGlobal('navigator',{mediaDevices:{getUserMedia}});
  class Context {
    state='suspended';
    close=close;
    resume=resume;
    createMediaStreamSource(){throw Error('setup failed')}
  }
  vi.stubGlobal('window',{AudioContext:Context});
  return {stop,close,getUserMedia};
}

it('releases a pending microphone before resume resolves and ignores a late completion',async()=>{
  let resolve!:()=>void;
  const pending=new Promise<void>(done=>{resolve=done});
  const resume=vi.fn(()=>pending);
  const device=fakeDevice(resume);
  const engine=new RespiraAudioEngine();
  const start=engine.start(()=>{});
  await vi.waitFor(()=>expect(resume).toHaveBeenCalled());
  engine.stop();
  expect(device.stop).toHaveBeenCalledOnce();
  expect(device.close).toHaveBeenCalledOnce();
  resolve();
  expect(await start).toBe(false);
  expect(engine.isRunning).toBe(false);
});

it('cleans up a failed setup and allows a fresh retry',async()=>{
  const device=fakeDevice(async()=>{});
  const engine=new RespiraAudioEngine();
  for (let i=0;i<2;i++) await expect(engine.start(()=>{})).rejects.toThrow('setup failed');
  expect(device.stop).toHaveBeenCalledTimes(2);
  expect(device.close).toHaveBeenCalledTimes(2);
  expect(device.getUserMedia).toHaveBeenCalledTimes(2);
});
