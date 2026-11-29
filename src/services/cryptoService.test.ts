import { describe, expect, it } from 'vitest';
import {
  PBKDF2_ITERATIONS,
  createPassphraseDigest,
  maskPassphrase,
  timingSafeEqualHex,
  verifyPassphraseDigest,
} from './cryptoService.ts';

describe('cryptoService', () => {
  it('generates salted PBKDF2-SHA256 digests that verify matching passphrases and reject mismatches', async () => {
    const digestA = await createPassphraseDigest('gizli-oturum-2026', {
      isPreset: false,
    });
    const digestB = await createPassphraseDigest('gizli-oturum-2026', {
      isPreset: false,
    });

    expect(digestA.algorithm).toBe('PBKDF2-SHA256');
    expect(digestA.iterations).toBe(PBKDF2_ITERATIONS);
    expect(digestA.saltHex).not.toBe(digestB.saltHex);
    expect(digestA.hashHex).not.toBe(digestB.hashHex);

    expect(await verifyPassphraseDigest('gizli-oturum-2026', digestA)).toBe(true);
    expect(await verifyPassphraseDigest('yanlis-sifre-2026', digestA)).toBe(false);
    expect(await verifyPassphraseDigest('', digestA)).toBe(false);
  });

  it('compares hex hashes in constant time length-safely', () => {
    expect(timingSafeEqualHex('a1b2c3d4', 'A1B2C3D4')).toBe(true);
    expect(timingSafeEqualHex('a1b2c3d4', 'a1b2c3d5')).toBe(false);
    expect(timingSafeEqualHex('a1b2', 'a1b2c3')).toBe(false);
    expect(timingSafeEqualHex('', '')).toBe(false);
  });

  it('masks custom passphrases without exposing middle characters', () => {
    const masked = maskPassphrase('gizliParola2026', false);
    expect(masked).not.toContain('Parola');
    expect(masked.startsWith('g')).toBe(true);
    expect(masked).toContain('15 karakter');

    expect(maskPassphrase('sistem guvenligi 2026', true)).toBe(
      'sistem guvenligi 2026'
    );
  });
});
