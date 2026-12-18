import { describe, expect, it } from 'vitest';

import { decryptAesCbc, encryptAesCbc } from '@/formats/aes-cbc.js';

const fromHex = (hex: string) =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

// NIST SP 800-38A, appendix F.2.1, CBC-AES128.Encrypt.
const key = fromHex('2b7e151628aed2a6abf7158809cf4f3c');
const iv = fromHex('000102030405060708090a0b0c0d0e0f');
const plaintext = fromHex(
  '6bc1bee22e409f96e93d7e117393172a' +
    'ae2d8a571e03ac9c9eb76fac45af8e51' +
    '30c81c46a35ce411e5fbc1191a0a52ef' +
    'f69f2445df4f9b17ad2b417be66c3710',
);
const ciphertext = fromHex(
  '7649abac8119b246cee98e9b12e9197d' +
    '5086cb9b507219ee95db113a917678b2' +
    '73bed6b8e3c1743b7116e69e22229516' +
    '3ff1caa1681fac09120eca307586e1a7',
);

describe('AES-128-CBC', () => {
  it("gives NIST's ciphertext, then a whole block of padding", async () => {
    const encrypted = await encryptAesCbc(plaintext, key, iv);
    expect(encrypted.length).toBe(80);
    expect(encrypted.subarray(0, 64)).toEqual(ciphertext);
  });

  it('comes back as it was, at any length', async () => {
    for (const length of [0, 15, 16, 17]) {
      const bytes = plaintext.subarray(0, length);
      const encrypted = await encryptAesCbc(bytes, key, iv);
      expect(encrypted.length).toBe((Math.floor(length / 16) + 1) * 16);
      expect(await decryptAesCbc(encrypted, key, iv)).toEqual(bytes);
    }
  });

  it('gives nothing for wrong padding or bytes that are not whole blocks', async () => {
    const encrypted = await encryptAesCbc(new Uint8Array(16), key, iv);
    // The first block alone ends in a zero byte, which is no padding.
    expect(await decryptAesCbc(encrypted.subarray(0, 16), key, iv)).toBe(
      undefined,
    );
    expect(await decryptAesCbc(encrypted.subarray(0, 20), key, iv)).toBe(
      undefined,
    );
    expect(await decryptAesCbc(new Uint8Array(), key, iv)).toBe(undefined);
  });
});
