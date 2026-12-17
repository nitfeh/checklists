import { describe, expect, it } from 'vitest';

import { computeCrc32 } from '@/formats/crc-32.js';

describe('computeCrc32', () => {
  it('gives the check value of the standard CRC-32', () => {
    expect(computeCrc32(new TextEncoder().encode('123456789'))).toBe(
      0xcbf43926,
    );
  });

  it('gives 0 for no bytes', () => {
    expect(computeCrc32(new Uint8Array())).toBe(0);
  });
});
