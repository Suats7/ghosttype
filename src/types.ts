export interface RawKeyEvent {
  key: string;
  code: string;
  downMs: number;
  upMs: number;
}

export type CaptureMode = 'full' | 'flight-only';

export interface RhythmSample {
  chars: string[];
  dwellMs: number[];
  flightMs: number[];
  ddMs: number[];
  totalDurationMs: number;
  wpm: number;
  avgDwellMs: number;
  avgFlightMs: number;
  rolloverCount: number;
  captureMode: CaptureMode;
  createdAt: string;
}

export interface PassphraseDigest {
  algorithm: 'PBKDF2-SHA256';
  iterations: number;
  saltHex: string;
  hashHex: string;
  phraseLength: number;
  isPreset: boolean;
  presetLabel?: string;
}

export interface StatVector {
  mean: number[];
  stdDev: number[];
}

export interface BiometricProfile {
  version: 1;
  id: string;
  createdAt: string;
  sampleCount: number;
  captureMode: CaptureMode;
  consistencyScore: number;
  digest: PassphraseDigest;
  dwell: StatVector;
  flight: StatVector;
  dd: StatVector;
  meanDurationMs: number;
  meanWpm: number;
  meanRollover: number;
  displayMask: string;
}

export type VerificationVerdict =
  | 'verified'
  | 'imposter-detected'
  | 'rejected-bot'
  | 'wrong-passphrase';

export interface CharDeviation {
  index: number;
  label: string;
  dwellZ: number;
  ddZ: number;
  flightZ: number;
  combinedZ: number;
  status: 'match' | 'drift' | 'anomaly';
}

export interface VerificationResult {
  id: string;
  timestamp: string;
  sourceLabel: string;
  verdict: VerificationVerdict;
  passphraseMatched: boolean;
  botSuspected: boolean;
  similarity: number;
  threshold: number;
  distance: number;
  sample: RhythmSample;
  perChar: CharDeviation[];
  summary: string;
  modeUsed: CaptureMode;
}

export type AttackerPresetId =
  | 'bot-autotyper'
  | 'rushed-imposter'
  | 'cautious-stranger'
  | 'pace-mimic';

export type ColorSchemePreference = 'system' | 'light' | 'dark';
