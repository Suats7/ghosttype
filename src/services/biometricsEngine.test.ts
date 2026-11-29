import { describe, expect, it } from 'vitest';
import type { PassphraseDigest, RawKeyEvent, RhythmSample } from '../types.ts';
import {
  buildBiometricProfile,
  detectBotBehavior,
  extractRhythmSample,
  validateImportedProfile,
  verifyRhythmSample,
} from './biometricsEngine.ts';
import { createDemoProfile } from './attackSimulator.ts';

function eventsFrom(
  chars: string,
  dwells: number[],
  dds: number[]
): RawKeyEvent[] {
  let t = 1000;
  return Array.from(chars).map((key, idx) => {
    const downMs = t;
    const upMs = downMs + dwells[idx];
    if (idx < dds.length) {
      t += dds[idx];
    }
    return { key, code: `Key${idx}`, downMs, upMs };
  });
}

const TEST_DIGEST: PassphraseDigest = {
  algorithm: 'PBKDF2-SHA256',
  iterations: 120_000,
  saltHex: '0123456789abcdef0123456789abcdef',
  hashHex:
    'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
  phraseLength: 10,
  isPreset: true,
  presetLabel: 'test phrase',
};

describe('biometricsEngine', () => {
  it('computes dwell, DD, negative rollover flight times, and WPM accurately', () => {
    const events = eventsFrom(
      'abcdefghij',
      [100, 90, 80, 95, 110, 85, 90, 100, 95, 90],
      // First transition is 70ms < dwell[0] 100ms -> negative rollover (-30ms)!
      [70, 140, 120, 150, 130, 160, 110, 140, 130]
    );
    const sample = extractRhythmSample(events);

    expect(sample.dwellMs[0]).toBe(100);
    expect(sample.ddMs[0]).toBe(70);
    expect(sample.flightMs[0]).toBe(-30);
    expect(sample.rolloverCount).toBe(1);
    expect(sample.captureMode).toBe('full');
    expect(sample.wpm).toBeGreaterThan(50);
  });

  it('auto-switches to flight-only mode when soft keyboard emits zero dwell', () => {
    const events = eventsFrom(
      'abcdefghij',
      Array.from({ length: 10 }, () => 0),
      [130, 145, 120, 160, 135, 140, 150, 125, 140]
    );
    const sample = extractRhythmSample(events);
    expect(sample.captureMode).toBe('flight-only');
  });

  it('verifies genuine user jitter cleanly and rejects wrong passphrases immediately', () => {
    const baseDwell = [92, 104, 88, 96, 110, 84, 98, 102, 90, 95];
    const baseDd = [140, 165, 120, 180, 135, 155, 145, 170, 130];

    const s1 = extractRhythmSample(eventsFrom('abcdefghij', baseDwell, baseDd));
    const s2 = extractRhythmSample(
      eventsFrom(
        'abcdefghij',
        baseDwell.map((v, i) => v + (i % 2 === 0 ? 6 : -5)),
        baseDd.map((v, i) => v + (i % 2 === 0 ? -8 : 7))
      )
    );
    const s3 = extractRhythmSample(
      eventsFrom(
        'abcdefghij',
        baseDwell.map((v) => v + 3),
        baseDd.map((v) => v - 4)
      )
    );

    const profile = buildBiometricProfile([s1, s2, s3], TEST_DIGEST, 'test');

    const genuineAttempt = extractRhythmSample(
      eventsFrom(
        'abcdefghij',
        baseDwell.map((v, i) => v + (i % 3 === 0 ? 9 : -6)),
        baseDd.map((v, i) => v + (i % 2 === 0 ? 11 : -9))
      )
    );

    const passRes = verifyRhythmSample(profile, genuineAttempt, {
      passphraseMatched: true,
      threshold: 72,
      sourceLabel: 'Genuine',
    });
    expect(passRes.verdict).toBe('verified');
    expect(passRes.similarity).toBeGreaterThanOrEqual(80);

    const wrongRes = verifyRhythmSample(profile, genuineAttempt, {
      passphraseMatched: false,
      threshold: 72,
      sourceLabel: 'Wrong',
    });
    expect(wrongRes.verdict).toBe('wrong-passphrase');
    expect(wrongRes.similarity).toBe(0);
  });

  it('detects synthetic bot metronome typing', () => {
    const botSample: RhythmSample = extractRhythmSample(
      eventsFrom(
        'abcdefghij',
        Array.from({ length: 10 }, () => 10),
        Array.from({ length: 9 }, () => 12)
      )
    );
    expect(detectBotBehavior(botSample)).toBe(true);
  });

  it('validates imported profile JSON strictly and rejects tampered objects', async () => {
    const valid = await createDemoProfile();
    const cloned = JSON.parse(JSON.stringify(valid)) as unknown;
    expect(validateImportedProfile(cloned)).not.toBeNull();

    const tampered = JSON.parse(JSON.stringify(valid)) as Record<string, unknown>;
    (tampered.digest as Record<string, unknown>).iterations = 100; // too weak
    expect(validateImportedProfile(tampered)).toBeNull();

    expect(validateImportedProfile({ version: 2 })).toBeNull();
    expect(validateImportedProfile(null)).toBeNull();
  });
});
