import type { PassphraseDigest } from '../types.ts';

export const PBKDF2_ITERATIONS = 120_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const buffer = new ArrayBuffer(hex.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < hex.length; i += 2) {
    out[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}

export function generateSaltHex(byteLength = 16): string {
  const buffer = new ArrayBuffer(byteLength);
  const bytes = new Uint8Array(buffer);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Constant-time hex string equality check (does not short-circuit on character mismatch).
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) {
    return false;
  }
  const aLower = a.toLowerCase();
  const bLower = b.toLowerCase();
  let diff = 0;
  for (let i = 0; i < aLower.length; i++) {
    diff |= aLower.charCodeAt(i) ^ bLower.charCodeAt(i);
  }
  return diff === 0;
}

export async function derivePassphraseHashHex(
  passphrase: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  const saltBytes = hexToBytes(saltHex);
  if (!saltBytes) {
    throw new Error('Geçersiz PBKDF2 salt biçimi.');
  }

  const encoder = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return bytesToHex(new Uint8Array(derivedBits));
}

export async function createPassphraseDigest(
  passphrase: string,
  options: { isPreset?: boolean; presetLabel?: string } = {}
): Promise<PassphraseDigest> {
  const saltHex = generateSaltHex(16);
  const hashHex = await derivePassphraseHashHex(passphrase, saltHex, PBKDF2_ITERATIONS);
  return {
    algorithm: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltHex,
    hashHex,
    phraseLength: Array.from(passphrase).length,
    isPreset: Boolean(options.isPreset),
    presetLabel: options.isPreset ? options.presetLabel ?? passphrase : undefined,
  };
}

export async function verifyPassphraseDigest(
  passphrase: string,
  digest: PassphraseDigest
): Promise<boolean> {
  if (
    digest.algorithm !== 'PBKDF2-SHA256' ||
    !Number.isFinite(digest.iterations) ||
    digest.iterations < 50_000
  ) {
    return false;
  }

  try {
    const candidateHex = await derivePassphraseHashHex(
      passphrase,
      digest.saltHex,
      digest.iterations
    );
    return timingSafeEqualHex(candidateHex, digest.hashHex);
  } catch {
    return false;
  }
}

/**
 * Produces a UI-safe display label so custom passphrases never exist in plaintext inside localStorage.
 */
export function maskPassphrase(passphrase: string, isPreset: boolean): string {
  if (isPreset) {
    return passphrase;
  }
  const chars = Array.from(passphrase);
  if (chars.length <= 2) {
    return `${chars.length} karakter`;
  }
  const visibleEnds = `${chars[0]}${'•'.repeat(Math.min(12, Math.max(4, chars.length - 2)))}${chars[chars.length - 1]}`;
  return `${visibleEnds} (${chars.length} karakter — düz metin gizli)`;
}
