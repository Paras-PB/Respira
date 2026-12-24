export type SoundLabel =
  | 'cough'
  | 'throat_clear'
  | 'sneeze'
  | 'wheeze'
  | 'speech'
  | 'silence';

export type AudioEngineStatus = 'idle' | 'loading' | 'yamnet' | 'heuristic';

export interface CoughEvent {
  id: string;
  /** Epoch milliseconds */
  timestamp: number;
  /** Classifier confidence in [0, 1] */
  confidence: number;
  /** Source of the event */
  source: 'live' | 'manual' | 'yamnet' | 'heuristic';
  /** Acoustic label */
  label: 'cough' | 'throat_clear';
}

export interface CoughBout {
  id: string;
  startTime: number;
  endTime: number;
  eventCount: number;
  peakConfidence: number;
  isNighttime: boolean;
}

export type TriggerTag =
  | 'Air pollution'
  | 'Cold weather'
  | 'Dust or allergens'
  | 'Exercise'
  | 'Pollen'
  | 'Smoke';

export interface CheckInEntry {
  id: string;
  timestamp: number;
  /** 1 = all of the time (worst), 5 = none (best) */
  frequencyScore: number;
  /** 1 = all of the time (worst), 5 = none (best) */
  sleepDisruptionScore: number;
  /** 1 = all of the time (worst), 5 = none (best) */
  dailyTaskImpactScore: number;
  /** 1 = none of the time (worst), 5 = all of the time (best) */
  energyScore: number;
  triggers: TriggerTag[];
  tookMedication: boolean;
  notes: string;
}

export interface DailyAirQuality {
  /** Local YYYY-MM-DD key */
  dateKey: string;
  /**
   * Measured values, or null when the API did not provide them.
   * Missing must stay missing — never store 0 for "unknown" (0 reads as clean air).
   */
  pm25: number | null;
  pm10: number | null;
  humidity: number | null;
  temperatureC: number | null;
  usAqi: number | null;
  /**
   * 'live' = snapshot fetched today; 'history' = daily average of hourly
   * history (for today this is a partial-day average, NOT a live reading);
   * 'fallback' = legacy/unknown origin.
   */
  source: 'live' | 'fallback' | 'history';
  cityLabel: string;
  observedAt?: number;
  /** Number of hourly samples behind a daily average, when known. */
  sampleCount?: number;
}

/** One live microphone tracking session. Gives cough counts a denominator. */
export interface TrackingSession {
  id: string;
  /** Epoch milliseconds when the mic actually turned on */
  startedAt: number;
  /** Epoch milliseconds when tracking stopped */
  endedAt: number;
  /** Whole seconds between startedAt and endedAt */
  durationSec: number;
}

export interface RawAudioPrediction {
  categoryName: string;
  score: number;
}

export interface LiveClassification {
  label: SoundLabel;
  confidence: number;
  probabilities: Record<SoundLabel, number>;
  rmsEnergy: number;
  /** Normalized mic volume meter in [0, 1] */
  inputLevel: number;
  /** Ratio of current RMS vs ambient noise floor */
  snr: number;
  centroidHz: number;
  engineMode: 'yamnet' | 'heuristic';
  /** True when short cough impulse + YAMNet probability combined to confirm detection */
  burstConfirmed: boolean;
  topRawClasses: RawAudioPrediction[];
  timestamp: number;
}

export interface PatientProfile {
  name: string;
  age: number;
  condition: string;
  sleepStartHour: number;
  sleepEndHour: number;
  city: string;
}

export interface RedFlagAlert {
  id: string;
  severity: 'warning' | 'critical';
  title: string;
  detail: string;
  recommendation: string;
}

export interface FlareRiskSummary {
  score: number; // 0-100
  level: 'Low' | 'Moderate' | 'Elevated' | 'High';
  reasons: string[];
  /** False when coverage or baseline is insufficient — UI must show "Not enough data yet", not Low Risk. */
  hasEnoughData: boolean;
}

export interface PeriodReport {
  title: string;
  currentCount: number;
  previousCount: number;
  currentBouts: number;
  percentageChange: number | null;
  coveredSec: number;
  previousCoveredSec: number;
  peakWindow: string;
  nighttimeSharePct: number;
}

export interface VitalsReading {
  id: string;
  timestamp: number;
  /** Resting heart rate in beats per minute */
  heartRateBpm: number;
  /** Breathing / respiratory rate in breaths per minute */
  breathingRateRpm: number | null;
  /** Heart rate variability (RMSSD in milliseconds, absent if unavailable) */
  hrvRmssdMs?: number;
  /** Standard deviation of NN intervals (SDNN in ms) */
  sdnnMs?: number;
  /** Average cardiac cycle length (IBI in ms) */
  avgIbiMs?: number;
  /** Seconds represented by the beat count */
  analysisSec?: number;
  /** Total detected beats in the scan */
  beatCount?: number;
  /** Signal Quality Index in [0, 100] */
  signalQualityPct: number;
  /** Scan duration in seconds */
  durationSec: number;
  /** Actual measured accelerometer sampling rate (Hz) */
  sampleRateHz?: number;
  /** True when gyroscope (GCG) fused with accelerometer (SCG) */
  usedGyroscope?: boolean;
  /** Method identifier */
  method: 'scg' | 'scg-gcg';
}

export type NavTab = 'summary' | 'tracker' | 'vitals' | 'checkin' | 'trends' | 'report' | 'profile';
