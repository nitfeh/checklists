import { describe, expect, it } from 'vitest';

import { compressGzip, decompressGzip } from '@/formats/gzip.js';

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
});
