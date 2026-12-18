import { describe, expect, it } from 'vitest';

import {
  MAX_UNPACKED_LENGTH,
  compressGzip,
  decompressGzip,
} from '@/formats/gzip.js';

const bytes = new TextEncoder().encode('Mixture RICH '.repeat(100));

describe('gzip', () => {
  it('comes back as it was, behind the gzip signature', async () => {
    const compressed = await compressGzip(bytes);
    expect([...compressed.subarray(0, 3)]).toEqual([0x1f, 0x8b, 8]);
    expect(compressed.length).toBeLessThan(bytes.length);
    expect(await decompressGzip(compressed)).toEqual(bytes);
  });

  it('rejects bytes that are cut, changed or not gzip', async () => {
    const compressed = await compressGzip(bytes);
    const changed = Uint8Array.from(compressed);
    changed.set([0, 0, 0, 0], changed.length - 8);
    await expect(decompressGzip(changed)).rejects.toThrow();
    await expect(decompressGzip(compressed.subarray(0, 20))).rejects.toThrow();
    await expect(decompressGzip(bytes)).rejects.toThrow();
  });

  it('rejects bytes that unpack to more than the most it takes', async () => {
    const compressed = await compressGzip(bytes);
    expect(await decompressGzip(compressed, bytes.length)).toEqual(bytes);
    await expect(decompressGzip(compressed, bytes.length - 1)).rejects.toThrow(
      RangeError,
    );
  });

  it('takes 16 MiB at most by default', async () => {
    expect(MAX_UNPACKED_LENGTH).toBe(16 * 1024 * 1024);
    const swollen = await compressGzip(new Uint8Array(MAX_UNPACKED_LENGTH + 1));
    expect(swollen.length).toBeLessThan(64 * 1024);
    await expect(decompressGzip(swollen)).rejects.toThrow(RangeError);
  });
});
