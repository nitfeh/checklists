/** Returns this many bytes from the platform's random source. */
export function createRandomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

/** Writes 16 random bytes as a version 4 UUID, with dashes. */
export function formatUuid(random: Uint8Array): string {
  const hex = Array.from(random, (byte, index) => {
    const value =
      index === 6
        ? (byte & 0x0f) | 0x40 // the version
        : index === 8
          ? (byte & 0x3f) | 0x80 // the variant
          : byte;
    return value.toString(16).padStart(2, '0');
  }).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}
