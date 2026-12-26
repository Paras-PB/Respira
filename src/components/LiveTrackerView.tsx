import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Loader2,
  Mic,
  MicOff,
  ShieldCheck,
  Sliders,
  Volume2,
} from 'lucide-react';
import { RespiraAudioEngine } from '../lib/audioEngine';
import { BOUT_GAP_MS, clusterIntoBouts } from '../lib/analytics';
import type {
  AudioEngineStatus,
  CoughEvent,
  LiveClassification,
  SoundLabel,
  TrackingSession,
} from '../types';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Card } from '@/components/ui/card';

interface LiveTrackerViewProps {
  onRecordEvent: (event: CoughEvent) => void;
  onDeleteEvent: (eventId: string) => void;
  onSessionEnd: (session: TrackingSession) => void;
  onListeningChange?: (listening: boolean) => void;
  advanced: boolean;
}

const LABEL_META: Record<SoundLabel, { text: string; bar: string; badge: string }> = {
  cough: {
    text: 'Cough',
    bar: 'bg-rose-500',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  },
  throat_clear: {
    text: 'Throat Clear',
    bar: 'bg-amber-400',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  sneeze: {
    text: 'Sneeze / Sniff',
    bar: 'bg-orange-400',
    badge: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
  },
  wheeze: {
    text: 'Wheeze / Gasp',
    bar: 'bg-purple-400',
    badge: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  },
  speech: {
    text: 'Speech / Ambient',
    bar: 'bg-sky-400',
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  },
  silence: {
    text: 'Idle / Quiet',
    bar: 'bg-slate-600',
    badge: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
  },
};

export function LiveTrackerView({ onRecordEvent, onDeleteEvent, onSessionEnd, onListeningChange, advanced }: LiveTrackerViewProps) {
  const engineRef = useRef<RespiraAudioEngine | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastCoughTriggerRef = useRef<number>(0);
  const lastSecondaryLogRef = useRef<number>(0);
  // When the mic actually turned on (null while off/loading). Tracking
  // time is only recorded for real listening, never for model loading.
  const sessionStartedAtRef = useRef<number | null>(null);
  const onSessionEndRef = useRef(onSessionEnd);
  onSessionEndRef.current = onSessionEnd;
  const lastUiUpdateRef = useRef<number>(0);

  /** Record the finished session (if any) exactly once. */
  const finishSession = () => {
    const startedAt = sessionStartedAtRef.current;
    sessionStartedAtRef.current = null;
    if (startedAt === null) return;
    const endedAt = Date.now();
    // Ignore sub-second accidental taps; they carry no useful denominator.
    if (endedAt - startedAt < 1000) return;
    onSessionEndRef.current({
      id: `session-${startedAt}-${Math.random().toString(36).slice(2, 6)}`,
      startedAt,
      endedAt,
      durationSec: Math.round((endedAt - startedAt) / 1000),
    });
  };

  const [isListening, setIsListening] = useState(false);
  const [engineStatus, setEngineStatus] = useState<AudioEngineStatus>('idle');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Lower default (25%) matches real laptop/phone room-mic YAMNet scores much better
  const [threshold, setThreshold] = useState(0.25);
  const [micGain, setMicGain] = useState(2.0);
  const [cooldownMs, setCooldownMs] = useState(1400);
  // Off by default so the sensitivity slider is honest: burst assist may log below threshold.
  const [burstAssist, setBurstAssist] = useState(false);
  const [undoEventId, setUndoEventId] = useState<string | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const sessionEvents = useRef<CoughEvent[]>([]);
  const run = useRef(0);
  const lastPrediction = useRef(-1);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [sessionCoughs, setSessionCoughs] = useState(0);
  const [sessionBouts, setSessionBouts] = useState(0);
  const [flashHit, setFlashHit] = useState(false);
  const lastCoughTimeRef = useRef<number>(0);
  const [liveLog, setLiveLog] = useState<
    Array<{
      id: string;
      time: string;
      label: string;
      confidence: number;
      engine: 'YAMNet' | 'Fallback' | 'Manual';
    }>
  >([]);
  const [classification, setClassification] = useState<LiveClassification>({
    label: 'silence',
    confidence: 0,
    probabilities: { cough: 0, throat_clear: 0, sneeze: 0, wheeze: 0, speech: 0, silence: 0 },
    rmsEnergy: 0,
    inputLevel: 0,
    snr: 1,
    centroidHz: 0,
    engineMode: 'yamnet',
    burstConfirmed: false,
    topRawClasses: [],
    timestamp: Date.now(),
  });

  const thresholdRef = useRef(threshold);
  const cooldownRef = useRef(cooldownMs);
  const burstAssistRef = useRef(burstAssist);
  thresholdRef.current = threshold;
  cooldownRef.current = cooldownMs;
  burstAssistRef.current = burstAssist;

  useEffect(() => {
    engineRef.current?.setMicGain(micGain);
  }, [micGain]);

  useEffect(() => {
    if (!isListening) return;
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isListening]);

  useEffect(() => {
    onListeningChange?.(isListening);
  }, [isListening, onListeningChange]);

  useEffect(() => {
    return () => {
      run.current++;
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      finishSession();
      engineRef.current?.stop();
      onListeningChange?.(false);
    };
    // finishSession reads only refs, so it is stable across renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onListeningChange]);

  const drawWaveform = (samples: Float32Array, isCough: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvas;
    ctx.fillStyle = isCough ? '#1f0d16' : '#050505';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    ctx.strokeStyle = isCough ? '#fb7185' : '#22d3ee';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    const slice = width / samples.length;
    for (let i = 0; i < samples.length; i++) {
      const x = i * slice;
      const y = height / 2 + samples[i] * height * 2.3;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  const pushLog = (
    label: string,
    confidence: number,
    engineMode: 'yamnet' | 'heuristic'
  ) => {
    const now = Date.now();
    setLiveLog((prev) => [
      {
        id: `${now}-${Math.random().toString(36).slice(2, 5)}`,
        time: new Date(now).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        label,
        confidence: Math.round(confidence * 100),
        engine: label.startsWith('Cough added manually') ? 'Manual' : engineMode === 'yamnet' ? 'YAMNet' : 'Fallback',
      },
      ...prev.slice(0, 14),
    ]);
  };

  const registerCough = (
    confidence: number,
    engineMode: 'yamnet' | 'heuristic',
    viaBurst: boolean,
    manual = false
  ) => {
    const now = Date.now();
    const isNewBout = now - lastCoughTimeRef.current > BOUT_GAP_MS;
    lastCoughTimeRef.current = now;

    setSessionCoughs((c) => c + 1);
    if (isNewBout) setSessionBouts((b) => b + 1);

    setFlashHit(true);
    window.setTimeout(() => setFlashHit(false), 500);

    const eventId = `${manual ? 'manual' : 'live'}-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const record: CoughEvent = {
      id: eventId,
      timestamp: now,
      confidence,
      source: manual ? 'manual' : engineMode,
      label: 'cough',
    };
    sessionEvents.current.push(record);
    onRecordEvent(record);

    // Undo window: wrong detections must be removable right away.
    setUndoEventId(eventId);
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => setUndoEventId(null), 10_000);

    const tag = manual ? 'Cough added manually' : viaBurst ? 'Cough (burst+ML)' : 'Cough logged';
    pushLog(isNewBout ? `${tag} · new bout` : `${tag} · same bout`, confidence, engineMode);
  };

  const undoLastCough = () => {
    if (!undoEventId) return;
    onDeleteEvent(undoEventId);
    const remaining = sessionEvents.current.filter(event => event.id !== undoEventId);
    sessionEvents.current = remaining;
    lastCoughTimeRef.current = remaining.at(-1)?.timestamp ?? 0;
    setSessionCoughs(remaining.length);
    setSessionBouts(clusterIntoBouts(remaining).length);
    setUndoEventId(null);
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    pushLog('Last cough removed (undo)', 1, 'heuristic');
  };

  const toggleMic = async () => {
    const attempt = ++run.current;
    setError(null);
    setStatusNote(null);

    if (isListening || engineStatus === 'loading') {
      finishSession();
      engineRef.current?.stop();
      setIsListening(false);
      setEngineStatus('idle');
      return;
    }

    try {
      const engine = engineRef.current ?? new RespiraAudioEngine();
      engine.setMicGain(micGain);
      engineRef.current = engine;
      setElapsedSec(0);
      setSessionCoughs(0);
      setSessionBouts(0);
      setLiveLog([]);
      setUndoEventId(null);
      sessionEvents.current = [];
      lastCoughTriggerRef.current = lastCoughTimeRef.current = lastSecondaryLogRef.current = 0;
      lastPrediction.current = -1;
      const started = await engine.start(
        (waveform, cls) => {
          // Detection runs on every audio frame; React state (bars,
          // meter, labels) updates at ~10fps so the UI does not
          // re-render 60 times a second. The canvas waveform below
          // still draws every frame and stays smooth.
          const frameNow = Date.now();
          if (frameNow - lastUiUpdateRef.current >= 100) {
            lastUiUpdateRef.current = frameNow;
            setClassification(cls);
          }
          const coughScore = cls.probabilities.cough;
          const isCoughHit =
            coughScore >= thresholdRef.current ||
            (burstAssistRef.current && cls.burstConfirmed);
          drawWaveform(waveform, isCoughHit);

          if (attempt !== run.current || cls.timestamp === lastPrediction.current) return;
          lastPrediction.current = cls.timestamp;
          const now = Date.now();
          if (isCoughHit && now - lastCoughTriggerRef.current >= cooldownRef.current) {
            lastCoughTriggerRef.current = now;
            registerCough(
              coughScore,
              cls.engineMode,
              cls.burstConfirmed && coughScore < thresholdRef.current
            );
          } else if (
            now - lastSecondaryLogRef.current >= 2200 &&
            (cls.probabilities.wheeze >= 0.35 ||
              cls.probabilities.sneeze >= 0.35 ||
              cls.probabilities.throat_clear >= 0.35)
          ) {
            lastSecondaryLogRef.current = now;
            if (cls.probabilities.wheeze >= 0.35) {
              pushLog('Wheeze / gasp noted', cls.probabilities.wheeze, cls.engineMode);
            } else if (cls.probabilities.sneeze >= 0.35) {
              pushLog('Sneeze / sniff noted', cls.probabilities.sneeze, cls.engineMode);
            } else {
              pushLog('Throat clear (ignored)', cls.probabilities.throat_clear, cls.engineMode);
            }
          }
        },
        (status, note) => {
          setEngineStatus(status);
          setStatusNote(note ?? null);
        }
      );
      // False means the user cancelled during loading: mic stays off.
      if (attempt !== run.current) return;
      setIsListening(started);
      if (started) {
        sessionStartedAtRef.current = Date.now();
      } else {
        setEngineStatus('idle');
      }
    } catch (err) {
      if (attempt !== run.current) return;
      setError(
        err instanceof Error
          ? `Microphone unavailable: ${err.message}`
          : 'Could not access microphone.'
      );
      setIsListening(false);
      setEngineStatus('idle');
    }
  };

  useEffect(() => {
    function interrupt() {
      if (!document.hidden) return;
      run.current++;
      engineRef.current?.stop();
      finishSession();
      setIsListening(false);
      setEngineStatus('idle');
      setStatusNote('Tracking stopped while this page was hidden.');
    }
    document.addEventListener('visibilitychange', interrupt);
    return () => document.removeEventListener('visibilitychange', interrupt);
  }, []);

  const formatTimer = (sec: number) => {
    const h = String(Math.floor(sec / 3600)).padStart(2, '0');
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  };

  const activeMeta = LABEL_META[classification.label];
  const levelPct = Math.round(classification.inputLevel * 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Live tracker</h2>
          <p className="text-sm text-slate-400 mt-0.5">
            {advanced ? (
              <>16 kHz normalized <strong>MediaPipe YAMNet</strong> ML + overlapping-hop peak pooling & burst fusion</>
            ) : (
              'Listens for coughs on this phone and counts them. Audio never leaves your device.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          {engineStatus === 'yamnet' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary/15 border border-primary/35 text-primary text-xs font-semibold">
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              {advanced ? 'YAMNet ML Active' : 'Ready to listen'}
            </span>
          )}
          {engineStatus === 'loading' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-500/15 border border-indigo-500/35 text-indigo-200 text-xs font-semibold">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {advanced ? 'Loading YAMNet…' : 'Loading…'}
            </span>
          )}
          {engineStatus === 'heuristic' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs font-semibold">
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              {advanced ? 'Offline Fallback' : 'Basic mode'}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-medium">
            <ShieldCheck className="h-3.5 w-3.5" />
            Audio processed on your phone
          </span>
        </div>
      </div>

      {statusNote && (
        <div role="status" className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 text-slate-300 text-sm">
          {statusNote}
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main Waveform & ML Panel */}
        <Card
     className={`lg:col-span-2 p-6 border transition-colors duration-200 space-y-5 ${
      flashHit ? 'border-rose-500 shadow-lg shadow-rose-500/20' : 'border-slate-800'
     }`}
    >
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <span className={`px-3 py-1 rounded-full text-sm font-semibold border ${activeMeta.badge}`}>
                {isListening
                  ? advanced
                    ? `${activeMeta.text} · ${Math.round(classification.confidence * 100)}%`
                    : classification.label === 'cough'
                    ? 'Listening — cough heard'
                    : 'Listening…'
                  : engineStatus === 'loading'
                  ? 'Starting…'
                  : 'Microphone Off'}
              </span>
              {advanced && (
                <span className="text-xs font-mono text-slate-400">
                  SNR: {classification.snr}× · centroid {classification.centroidHz} Hz
                </span>
              )}
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-400 font-mono">
              <span>{formatTimer(elapsedSec)}</span>
              <span aria-live="polite">
                Session: <strong className="text-white">{sessionCoughs}</strong> coughs /{' '}
                <strong className="text-cyan-300">{sessionBouts}</strong> bouts
              </span>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Live microphone waveform"
            width={760}
            height={170}
            className="w-full h-56 rounded-xl border border-slate-800 bg-[#050505]"
          />

          {/* Live Mic Volume Meter */}
          <div className="flex items-center gap-3 text-xs">
            <Volume2 className="h-4 w-4 text-cyan-400 shrink-0" />
            <span className="text-slate-400 w-16 shrink-0">Mic Level</span>
            <Progress
              value={levelPct}
              aria-label="Microphone level"
              className="flex-1 h-2"
              indicatorClassName={`transition-all duration-75 ${levelPct > 75 ? 'bg-rose-400' : levelPct > 35 ? 'bg-emerald-400' : 'bg-cyan-400'}`}
            />
            <span className="font-mono text-slate-400 w-10 text-right">{levelPct}%</span>
          </div>

          {/* Controls */}
          <div className="flex flex-col gap-4 pt-1">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <Button variant="outline"
                onClick={toggleMic}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl font-semibold text-sm transition cursor-pointer shadow-lg ${
                  isListening
                    ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-500/25'
                    : 'bg-primary text-primary-foreground font-semibold hover:bg-primary/85 '
                }`}
              >
                {engineStatus === 'loading' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isListening ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
                {engineStatus === 'loading'
                  ? 'Cancel startup'
                  : isListening
                  ? 'Stop Listening'
                  : 'Start Microphone'}
              </Button>
              <span className="text-sm text-slate-500">
                Tip: If coughing barely moves the meter above, raise <strong>Mic Boost</strong>.
              </span>
            </div>

            {advanced && <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="text-sm text-slate-400">
                <span className="flex items-center justify-between mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Sliders className="h-3 w-3" /> Sensitivity (Threshold)
                  </span>
                  <span className="text-cyan-300 font-mono">{Math.round(threshold * 100)}%</span>
                </span>
                <Slider aria-label="Sensitivity threshold" min={0.1} max={0.8} step={0.05} value={[threshold]} onValueChange={([v]) => setThreshold(v)} className="w-full" />
              </label>

              <label className="text-sm text-slate-400">
                <span className="flex items-center justify-between mb-1">
                  <span>Mic Boost</span>
                  <span className="text-cyan-300 font-mono">{micGain.toFixed(1)}×</span>
                </span>
                <Slider aria-label="Microphone boost" min={1} max={4} step={0.5} value={[micGain]} onValueChange={([v]) => setMicGain(v)} className="w-full" />
              </label>

              <label className="text-sm text-slate-400">
                <span className="flex items-center justify-between mb-1">
                  <span>Cooldown</span>
                  <span className="text-cyan-300 font-mono">{(cooldownMs / 1000).toFixed(1)}s</span>
                </span>
                <Slider aria-label="Cooldown between coughs" min={500} max={3000} step={250} value={[cooldownMs]} onValueChange={([v]) => setCooldownMs(v)} className="w-full" />
              </label>
            </div>}

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline"
                type="button"
                onClick={() => registerCough(0, 'heuristic', false, true)}
                className="px-4 py-2 rounded-xl bg-slate-800 border border-slate-600 text-slate-100 text-sm font-semibold hover:bg-slate-700 cursor-pointer"
              >
                Add cough manually
              </Button>
              <Button variant="outline"
                type="button"
                onClick={undoLastCough}
                disabled={!undoEventId}
                className="px-4 py-2 rounded-xl bg-slate-800 border border-slate-600 text-slate-100 text-sm font-semibold hover:bg-slate-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Undo last cough
              </Button>
              {advanced && <div
                title="When on, a sharp burst plus a moderate ML score can log a cough below your sensitivity threshold."
                className={`inline-flex min-h-10 items-center gap-2.5 px-4 py-2 rounded-xl border text-sm font-semibold ${
                  burstAssist
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-slate-800 border-slate-600 text-slate-300'
                }`}
              >
                <Switch id="burst-assist" checked={burstAssist} onCheckedChange={setBurstAssist} />
                <Label htmlFor="burst-assist" className="cursor-pointer text-sm font-semibold">
                  Burst assist {burstAssist ? 'on' : 'off'} (may log below threshold)
                </Label>
              </div>}
            </div>
          </div>

          {/* Respiratory Group Probability Bars */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5" aria-hidden="true" /> {advanced ? 'Respiratory Sound Confidence' : 'What the phone hears'}
            </h4>
            {(Object.keys(LABEL_META) as SoundLabel[]).map((key) => {
              const pct = Math.round(classification.probabilities[key] * 100);
              return (
                <div key={key} className="grid grid-cols-12 items-center gap-3 text-sm">
                  <span className="col-span-4 sm:col-span-3 text-slate-300">{LABEL_META[key].text}</span>
                  <div className="col-span-6 sm:col-span-7 h-2.5 overflow-hidden rounded-full bg-secondary relative">
                    <div
                      className={`h-full rounded-full transition-all duration-150 ${LABEL_META[key].bar}`}
                      style={{ width: `${pct}%` }}
                    />
                    {key === 'cough' && (
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-white/80"
                        style={{ left: `${Math.round(threshold * 100)}%` }}
                        title={`Trigger threshold: ${Math.round(threshold * 100)}%`}
                      />
                    )}
                  </div>
                  <span className="col-span-2 text-right font-mono text-slate-400">
                    {advanced ? `${pct}%` : ''}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Raw YAMNet Top Predictions */}
          {advanced && classification.engineMode === 'yamnet' && classification.topRawClasses.length > 0 && (
            <div className="pt-3 border-t border-slate-800">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Live Raw YAMNet AudioSet Output
              </h4>
              <div className="flex flex-wrap gap-2">
                {classification.topRawClasses.map((pred, idx) => (
                  <span
                    key={`${pred.categoryName}-${idx}`}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-mono ${
                      pred.categoryName.toLowerCase().includes('cough')
                        ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                        : 'bg-slate-800/80 border-slate-700 text-slate-200'
                    }`}
                  >
                    {pred.categoryName}:{' '}
                    <span className="text-cyan-300">{Math.round(pred.score * 100)}%</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Live Detection Feed */}
        <Card className="p-5 flex flex-col">
          <h3 className="text-sm font-semibold text-white mb-3">Live Detection Log</h3>
          <div className="space-y-2 max-h-[30rem] overflow-y-auto pr-1 flex-1">
            {liveLog.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center leading-relaxed">
                Tap <strong>Start Microphone</strong> and cough near the phone.
                {advanced ? ' Watch the white marker line on the Cough bar and the raw AudioSet tags update live.' : ' Coughs you make will appear here.'}
              </p>
            ) : (
              liveLog.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between text-sm px-3 py-2 rounded-lg bg-slate-800/50 border border-slate-800"
                >
                  <div>
                    <span className="text-slate-200 font-medium">{item.label}</span>
                    <span className="block text-xs text-slate-500 font-mono">
                      {item.time}{advanced ? ` · ${item.engine}` : ''}
                    </span>
                  </div>
                  {advanced && item.engine !== 'Manual' && <span className="font-mono text-cyan-300">{item.confidence}%</span>}
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <p className="text-sm text-slate-500 leading-relaxed">
        {advanced ? (
          <>*Privacy & prototype note:* Audio is captured with echo cancellation disabled (so short cough bursts aren't suppressed), resampled to 16 kHz, normalized locally, and classified in WebAssembly with Google’s <strong>YAMNet</strong> model. Zero raw audio leaves your device.</>
        ) : (
          'Privacy: audio is analyzed on this phone only and is never recorded or uploaded. Cough counting has not been validated against hand-counted coughs yet.'
        )}
      </p>
    </div>
  );
}
