import type {
  BiometricProfile,
  CaptureMode,
  CharDeviation,
  PassphraseDigest,
  RawKeyEvent,
  RhythmSample,
  StatVector,
  VerificationResult,
} from '../types.ts';

export const MIN_PHRASE_LENGTH = 8;
export const MAX_PHRASE_LENGTH = 48;
export const REQUIRED_ENROLL_SAMPLES = 3;
export const DEFAULT_THRESHOLD = 72;

const MIN_DWELL_STD_MS = 18;
const MIN_DD_STD_MS = 28;
const MIN_FLIGHT_STD_MS = 32;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function stdDev(values: number[], avg?: number): number {
  if (values.length < 2) return 0;
  const m = avg ?? mean(values);
  const variance =
    values.reduce((sum, v) => sum + (v - m) * (v - m), 0) / values.length;
  return Math.sqrt(variance);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function extractRhythmSample(events: RawKeyEvent[]): RhythmSample {
  if (events.length < 2) {
    throw new Error('Ritim örneği çıkarmak için en az 2 tuş olayı gerekir.');
  }

  const chars = events.map((e) => e.key);
  const dwellMs = events.map((e) =>
    round1(clamp(e.upMs - e.downMs, 0, 1200))
  );

  const ddMs: number[] = [];
  const flightMs: number[] = [];

  for (let i = 0; i < events.length - 1; i++) {
    const curr = events[i];
    const next = events[i + 1];
    ddMs.push(round1(clamp(next.downMs - curr.downMs, 0, 2200)));
    flightMs.push(round1(clamp(next.downMs - curr.upMs, -250, 2000)));
  }

  const firstDown = events[0].downMs;
  const lastUp = Math.max(
    events[events.length - 1].upMs,
    events[events.length - 1].downMs + 10
  );
  const totalDurationMs = round1(Math.max(80, lastUp - firstDown));

  const zeroDwellCount = dwellMs.filter((d) => d < 4).length;
  const captureMode: CaptureMode =
    zeroDwellCount / dwellMs.length >= 0.6 ? 'flight-only' : 'full';

  const rolloverCount = flightMs.filter((f) => f < 0).length;
  const minutes = totalDurationMs / 60_000;
  const wpm = Math.round((chars.length / 5) / Math.max(minutes, 0.005));

  return {
    chars,
    dwellMs,
    flightMs,
    ddMs,
    totalDurationMs,
    wpm,
    avgDwellMs: round1(mean(dwellMs)),
    avgFlightMs: round1(mean(flightMs)),
    rolloverCount,
    captureMode,
    createdAt: new Date().toISOString(),
  };
}

export function detectBotBehavior(sample: RhythmSample): boolean {
  if (sample.ddMs.length < 4) {
    return false;
  }

  const ddMed = median(sample.ddMs);
  const ddStd = stdDev(sample.ddMs);
  const dwellStd = stdDev(sample.dwellMs);

  // Robotic near-instant cadence (<12ms median DD or physically implausible speed)
  if (ddMed < 12) {
    return true;
  }
  if (sample.totalDurationMs < sample.chars.length * 14) {
    return true;
  }

  // Constant metronome-like timings across both DD and dwell (when dwell is captured)
  if (sample.captureMode === 'full') {
    if (ddStd < 1.8 && dwellStd < 1.8) {
      return true;
    }
  } else if (ddStd < 1.2) {
    return true;
  }

  return false;
}

function buildStatVector(rows: number[][]): StatVector {
  const len = rows[0]?.length ?? 0;
  const meanOut: number[] = [];
  const stdOut: number[] = [];

  for (let i = 0; i < len; i++) {
    const col = rows.map((r) => r[i]);
    const avg = mean(col);
    meanOut.push(round1(avg));
    stdOut.push(round1(stdDev(col, avg)));
  }

  return { mean: meanOut, stdDev: stdOut };
}

export function buildBiometricProfile(
  samples: RhythmSample[],
  digest: PassphraseDigest,
  displayMask: string
): BiometricProfile {
  if (samples.length < 2) {
    throw new Error('Biyometrik profil oluşturmak için en az 2 örnek gerekir.');
  }

  const expectedLen = digest.phraseLength;
  for (const sample of samples) {
    if (
      sample.dwellMs.length !== expectedLen ||
      sample.ddMs.length !== expectedLen - 1 ||
      sample.flightMs.length !== expectedLen - 1
    ) {
      throw new Error('Kayıt örneklerinin uzunluğu parola uzunluğuyla uyuşmuyor.');
    }
  }

  const dwell = buildStatVector(samples.map((s) => s.dwellMs));
  const dd = buildStatVector(samples.map((s) => s.ddMs));
  const flight = buildStatVector(samples.map((s) => s.flightMs));

  const durations = samples.map((s) => s.totalDurationMs);
  const meanDurationMs = round1(mean(durations));
  const meanWpm = Math.round(mean(samples.map((s) => s.wpm)));
  const meanRollover = round1(mean(samples.map((s) => s.rolloverCount)));

  const relDispersion =
    mean(
      dd.stdDev.map((sd, idx) => sd / Math.max(45, dd.mean[idx]))
    );
  const consistencyScore = Math.round(
    clamp(100 - relDispersion * 120, 45, 99)
  );

  const captureMode: CaptureMode = samples.some(
    (s) => s.captureMode === 'flight-only'
  )
    ? 'flight-only'
    : 'full';

  return {
    version: 1,
    id: globalThis.crypto.randomUUID
      ? globalThis.crypto.randomUUID()
      : `gt-${Date.now()}`,
    createdAt: new Date().toISOString(),
    sampleCount: samples.length,
    captureMode,
    consistencyScore,
    digest,
    dwell,
    flight,
    dd,
    meanDurationMs,
    meanWpm,
    meanRollover,
    displayMask,
  };
}

export function verifyRhythmSample(
  profile: BiometricProfile,
  sample: RhythmSample,
  options: {
    passphraseMatched: boolean;
    threshold: number;
    sourceLabel: string;
  }
): VerificationResult {
  const threshold = clamp(Math.round(options.threshold), 50, 95);
  const modeUsed: CaptureMode =
    profile.captureMode === 'flight-only' || sample.captureMode === 'flight-only'
      ? 'flight-only'
      : 'full';

  const makePerCharLabels = (): string[] =>
    Array.from({ length: sample.dwellMs.length }, (_, idx) => `#${idx + 1}`);

  // 1. Wrong passphrase or length mismatch fails immediately
  if (
    !options.passphraseMatched ||
    sample.dwellMs.length !== profile.digest.phraseLength
  ) {
    return {
      id: `vr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      sourceLabel: options.sourceLabel,
      verdict: 'wrong-passphrase',
      passphraseMatched: false,
      botSuspected: false,
      similarity: 0,
      threshold,
      distance: 10,
      sample,
      perChar: makePerCharLabels().map((label, index) => ({
        index,
        label,
        dwellZ: 0,
        ddZ: 0,
        flightZ: 0,
        combinedZ: 0,
        status: 'anomaly',
      })),
      summary:
        'Parola özeti eşleşmediği için biyometrik kıyaslamaya geçilmeden erişim reddedildi.',
      modeUsed,
    };
  }

  // Compute per-character normalized Z-scores against enrolled distribution
  const perChar: CharDeviation[] = [];
  let sumCharZ = 0;

  for (let i = 0; i < sample.dwellMs.length; i++) {
    const dwellSd = Math.max(MIN_DWELL_STD_MS, profile.dwell.stdDev[i] * 1.1);
    const dwellZ = clamp(
      Math.abs(sample.dwellMs[i] - profile.dwell.mean[i]) / dwellSd,
      0,
      5.5
    );

    let ddZ = 0;
    let flightZ = 0;
    if (i < sample.ddMs.length) {
      const ddSd = Math.max(MIN_DD_STD_MS, profile.dd.stdDev[i] * 1.15);
      const flightSd = Math.max(
        MIN_FLIGHT_STD_MS,
        profile.flight.stdDev[i] * 1.15
      );
      ddZ = clamp(Math.abs(sample.ddMs[i] - profile.dd.mean[i]) / ddSd, 0, 5.5);
      flightZ = clamp(
        Math.abs(sample.flightMs[i] - profile.flight.mean[i]) / flightSd,
        0,
        5.5
      );
    }

    const hasTransition = i < sample.ddMs.length;
    let combinedZ: number;
    if (modeUsed === 'flight-only') {
      combinedZ = hasTransition ? 0.65 * ddZ + 0.35 * flightZ : dwellZ * 0.2;
    } else {
      combinedZ = hasTransition
        ? 0.38 * dwellZ + 0.40 * ddZ + 0.22 * flightZ
        : dwellZ;
    }

    sumCharZ += combinedZ;

    const status =
      combinedZ <= 1.25 ? 'match' : combinedZ <= 2.2 ? 'drift' : 'anomaly';

    perChar.push({
      index: i,
      label: `#${i + 1}`,
      dwellZ: round1(dwellZ),
      ddZ: round1(ddZ),
      flightZ: round1(flightZ),
      combinedZ: round1(combinedZ),
      status,
    });
  }

  // 2. Bot / Auto-typer guard
  const isBot = detectBotBehavior(sample);
  if (isBot) {
    return {
      id: `vr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      sourceLabel: options.sourceLabel,
      verdict: 'rejected-bot',
      passphraseMatched: true,
      botSuspected: true,
      similarity: Math.min(8, Math.round(mean(perChar.map((p) => p.combinedZ)))),
      threshold,
      distance: 9.5,
      sample,
      perChar: perChar.map((p) => ({ ...p, status: 'anomaly' })),
      summary:
        'Parola DOĞRU olsa da insan-dışı sabit/robotik tuş aralığı nedeniyle otomasyon/bot olarak engellendi.',
      modeUsed,
    };
  }

  // 3. Aggregate rhythm distance + overall pace shift ratio
  const meanCharZ = sumCharZ / perChar.length;
  const pacePenalty =
    Math.abs(
      Math.log(
        Math.max(80, sample.totalDurationMs) /
          Math.max(80, profile.meanDurationMs)
      )
    ) * 1.35;

  const distance = round1(meanCharZ + pacePenalty);
  const similarity = Math.round(
    clamp(100 * Math.exp(-0.34 * Math.max(0, distance - 0.35)), 1, 99)
  );
  const verdict = similarity >= threshold ? 'verified' : 'imposter-detected';

  const anomalyCount = perChar.filter((p) => p.status === 'anomaly').length;

  const summary =
    verdict === 'verified'
      ? `Parola ve klavye ritim parmak izi doğrulandı (%${similarity} benzerlik >= %${threshold} eşiği).`
      : `Parola DOĞRU fakat yazım ritmi profilinle uyuşmadı (%${similarity} < %${threshold}, ${anomalyCount} tuşta belirgin sapma).`;

  return {
    id: `vr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    sourceLabel: options.sourceLabel,
    verdict,
    passphraseMatched: true,
    botSuspected: false,
    similarity,
    threshold,
    distance,
    sample,
    perChar,
    summary,
    modeUsed,
  };
}

function isFiniteNumberArray(
  arr: unknown,
  expectedLen: number
): arr is number[] {
  return (
    Array.isArray(arr) &&
    arr.length === expectedLen &&
    arr.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= -500 && v <= 5000)
  );
}

/**
 * Strictly validates imported JSON / localStorage data without trusting prototype or unchecked lengths.
 */
export function validateImportedProfile(raw: unknown): BiometricProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) return null;
  if (typeof obj.id !== 'string' || typeof obj.createdAt !== 'string') return null;
  if (typeof obj.sampleCount !== 'number' || obj.sampleCount < 2 || obj.sampleCount > 20) {
    return null;
  }
  if (obj.captureMode !== 'full' && obj.captureMode !== 'flight-only') return null;
  if (typeof obj.consistencyScore !== 'number' || !Number.isFinite(obj.consistencyScore)) {
    return null;
  }
  if (
    typeof obj.meanDurationMs !== 'number' ||
    typeof obj.meanWpm !== 'number' ||
    typeof obj.meanRollover !== 'number' ||
    typeof obj.displayMask !== 'string'
  ) {
    return null;
  }

  const rawDigest = obj.digest as Record<string, unknown> | undefined;
  if (!rawDigest || typeof rawDigest !== 'object') return null;
  if (
    rawDigest.algorithm !== 'PBKDF2-SHA256' ||
    typeof rawDigest.iterations !== 'number' ||
    rawDigest.iterations < 50_000 ||
    typeof rawDigest.saltHex !== 'string' ||
    !/^[0-9a-f]{32}$/i.test(rawDigest.saltHex) ||
    typeof rawDigest.hashHex !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(rawDigest.hashHex) ||
    typeof rawDigest.phraseLength !== 'number' ||
    rawDigest.phraseLength < MIN_PHRASE_LENGTH ||
    rawDigest.phraseLength > MAX_PHRASE_LENGTH
  ) {
    return null;
  }

  const len = rawDigest.phraseLength;
  const rawDwell = obj.dwell as Record<string, unknown> | undefined;
  const rawDd = obj.dd as Record<string, unknown> | undefined;
  const rawFlight = obj.flight as Record<string, unknown> | undefined;

  if (
    !rawDwell ||
    !rawDd ||
    !rawFlight ||
    !isFiniteNumberArray(rawDwell.mean, len) ||
    !isFiniteNumberArray(rawDwell.stdDev, len) ||
    !isFiniteNumberArray(rawDd.mean, len - 1) ||
    !isFiniteNumberArray(rawDd.stdDev, len - 1) ||
    !isFiniteNumberArray(rawFlight.mean, len - 1) ||
    !isFiniteNumberArray(rawFlight.stdDev, len - 1)
  ) {
    return null;
  }

  return {
    version: 1,
    id: obj.id,
    createdAt: obj.createdAt,
    sampleCount: obj.sampleCount,
    captureMode: obj.captureMode,
    consistencyScore: obj.consistencyScore,
    digest: {
      algorithm: 'PBKDF2-SHA256',
      iterations: rawDigest.iterations,
      saltHex: rawDigest.saltHex,
      hashHex: rawDigest.hashHex,
      phraseLength: len,
      isPreset: Boolean(rawDigest.isPreset),
      presetLabel:
        typeof rawDigest.presetLabel === 'string'
          ? rawDigest.presetLabel
          : undefined,
    },
    dwell: { mean: [...rawDwell.mean], stdDev: [...rawDwell.stdDev] },
    dd: { mean: [...rawDd.mean], stdDev: [...rawDd.stdDev] },
    flight: { mean: [...rawFlight.mean], stdDev: [...rawFlight.stdDev] },
    meanDurationMs: obj.meanDurationMs,
    meanWpm: obj.meanWpm,
    meanRollover: obj.meanRollover,
    displayMask: obj.displayMask,
  };
}
