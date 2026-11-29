import { describe, expect, it } from 'vitest';
import type { AttackerPresetId } from '../types.ts';
import { DEFAULT_THRESHOLD, verifyRhythmSample } from './biometricsEngine.ts';
import { verifyPassphraseDigest } from './cryptoService.ts';
import {
  PRESET_PHRASES,
  createDemoProfile,
  simulateAttackerSample,
} from './attackSimulator.ts';

describe('attackSimulator', () => {
  it('builds a valid high-consistency demo profile whose passphrase verifies via PBKDF2', async () => {
    const profile = await createDemoProfile(PRESET_PHRASES[0]);
    expect(profile.sampleCount).toBe(3);
    expect(profile.consistencyScore).toBeGreaterThanOrEqual(85);
    expect(await verifyPassphraseDigest(PRESET_PHRASES[0], profile.digest)).toBe(
      true
    );
  });

  it('catches all 4 imposter and bot simulation presets even with matched passphrases', async () => {
    const profile = await createDemoProfile(PRESET_PHRASES[0]);
    const attackers: AttackerPresetId[] = [
      'bot-autotyper',
      'rushed-imposter',
      'cautious-stranger',
      'pace-mimic',
    ];

    for (const attacker of attackers) {
      const sim = simulateAttackerSample(profile, attacker, 9001);
      const result = verifyRhythmSample(profile, sim.sample, {
        passphraseMatched: true,
        threshold: DEFAULT_THRESHOLD,
        sourceLabel: sim.label,
      });

      expect(result.verdict).not.toBe('verified');
      if (attacker === 'bot-autotyper') {
        expect(result.verdict).toBe('rejected-bot');
        expect(result.botSuspected).toBe(true);
      } else {
        expect(result.verdict).toBe('imposter-detected');
        expect(result.similarity).toBeLessThan(DEFAULT_THRESHOLD);
      }
    }
  });
});
