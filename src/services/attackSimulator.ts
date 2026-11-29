import type {
  AttackerPresetId,
  BiometricProfile,
  RawKeyEvent,
  RhythmSample,
} from '../types.ts';
import { createPassphraseDigest, maskPassphrase } from './cryptoService.ts';
import { buildBiometricProfile, extractRhythmSample } from './biometricsEngine.ts';

export const PRESET_PHRASES: readonly string[] = [
  'sistem guvenligi 2026',
  'gece yarisi kahve',
  'sifresiz ritim kilidi',
] as const;

/**
 * Deterministic LCG PRNG for reproducible tests and synthetic attacks.
 */
function makePrng(seed = 20261129): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function buildEventsFromIntervals(
  chars: string[],
  dwells: number[],
  dds: number[]
): RawKeyEvent[] {
  const events: RawKeyEvent[] = [];
  let cursor = 1000;

  for (let i = 0; i < chars.length; i++) {
    const downMs = cursor;
    const upMs = downMs + Math.max(6, dwells[i] ?? 90);
    events.push({
      key: chars[i],
      code: `Key${i}`,
      downMs,
      upMs,
    });
    if (i < dds.length) {
      cursor += Math.max(8, dds[i]);
    }
  }
  return events;
}

/**
 * Generates a realistic 3-sample human reference profile hashed with PBKDF2-SHA256
 * so visitors can explore the oscilloscope and attack lab with one click.
 */
export async function createDemoProfile(
  phrase = PRESET_PHRASES[0]
): Promise<BiometricProfile> {
  const chars = Array.from(phrase);
  const rand = makePrng(4242);

  // Assign natural human key-specific baseline dwell & transition intervals
  const baseDwells = chars.map((ch, i) => {
    if (ch === ' ') return 78;
    return 86 + ((i * 19 + ch.charCodeAt(0) * 7) % 36);
  });

  const baseDds = Array.from({ length: chars.length - 1 }, (_, i) => {
    const curr = chars[i];
    const next = chars[i + 1];
    if (curr === ' ' || next === ' ') return 195 + ((i * 13) % 35);
    if (/[0-9]/.test(next)) return 210 + ((i * 11) % 30);
    // Natural fast alternation vs slower reach
    return i % 3 === 0 ? 105 : 142 + ((i * 17) % 42);
  });

  const samples: RhythmSample[] = [0, 1, 2].map(() => {
    const dwells = baseDwells.map((d) => d + (rand() - 0.5) * 16);
    const dds = baseDds.map((dd) => dd + (rand() - 0.5) * 24);
    return extractRhythmSample(buildEventsFromIntervals(chars, dwells, dds));
  });

  const digest = await createPassphraseDigest(phrase, {
    isPreset: true,
    presetLabel: phrase,
  });

  return buildBiometricProfile(
    samples,
    digest,
    maskPassphrase(phrase, true)
  );
}

export interface SimulatedAttackOutput {
  sample: RhythmSample;
  label: string;
  description: string;
}

export const ATTACKER_META: Record<
  AttackerPresetId,
  { title: string; subtitle: string; badge: string }
> = {
  'bot-autotyper': {
    title: 'Şifre Çalan Bot (Auto-Typer)',
    subtitle: 'Doğru şifreyi 12ms sabit mekanik aralıkla girer',
    badge: 'Otomasyon',
  },
  'rushed-imposter': {
    title: 'Aceleci Saldırgan (0.52× Hız)',
    subtitle: 'Doğru şifreyi panikle yarı sürede ve kısa basışlarla yazar',
    badge: 'Hız Sapması',
  },
  'cautious-stranger': {
    title: 'Temkinli Yabancı (Tek Parmak)',
    subtitle: 'Doğru şifreyi duraksayarak ve 1.8× yavaş tempoda yazar',
    badge: 'Duraksama',
  },
  'pace-mimic': {
    title: 'Genel Hız Taklitçisi (WPM Eşit)',
    subtitle: 'Toplam yazma süreni tutturur ama tuş-arası ritmi tutturamaz',
    badge: 'İnce Test',
  },
};

export function simulateAttackerSample(
  profile: BiometricProfile,
  attacker: AttackerPresetId,
  seed = 777
): SimulatedAttackOutput {
  const rand = makePrng(seed);
  const len = profile.digest.phraseLength;
  const chars = Array.from({ length: len }, () => '*');
  const refDwell = profile.dwell.mean;
  const refDd = profile.dd.mean;

  let dwells: number[];
  let dds: number[];

  switch (attacker) {
    case 'bot-autotyper': {
      dwells = Array.from({ length: len }, () => 10);
      dds = Array.from({ length: len - 1 }, () => 12);
      break;
    }

    case 'rushed-imposter': {
      dwells = refDwell.map((d) => Math.max(24, d * 0.45 + (rand() - 0.5) * 8));
      dds = refDd.map((dd, i) =>
        Math.max(38, dd * (i % 2 === 0 ? 0.48 : 0.62) + (rand() - 0.5) * 14)
      );
      break;
    }

    case 'cautious-stranger': {
      dwells = refDwell.map((d) => d * 1.48 + 30 + rand() * 25);
      dds = refDd.map((dd, i) =>
        i % 4 === 2 ? dd * 2.1 + 150 : dd * 1.65 + 45 + rand() * 40
      );
      break;
    }

    case 'pace-mimic': {
      // Preserve total DD sum (same WPM!), but invert local digraph & dwell accent cadence
      const totalTargetDd = refDd.reduce((sum, v) => sum + v, 0);
      const inverted = refDd.map((dd, i) =>
        i % 2 === 0 ? dd * 1.68 + 45 : Math.max(48, dd * 0.42)
      );
      const invertedSum = inverted.reduce((sum, v) => sum + v, 0) || 1;
      const scale = totalTargetDd / invertedSum;
      dds = inverted.map((v) => v * scale);

      dwells = refDwell.map((d, i) =>
        i % 2 === 0 ? Math.max(30, d * 0.42) : d * 1.75 + 48
      );
      break;
    }
  }

  const events = buildEventsFromIntervals(chars, dwells, dds);
  const sample = extractRhythmSample(events);
  const meta = ATTACKER_META[attacker];

  return {
    sample,
    label: meta.title,
    description: meta.subtitle,
  };
}
