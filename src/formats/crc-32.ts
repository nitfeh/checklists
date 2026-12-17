/** The reflected polynomial of the standard CRC-32. */
const POLYNOMIAL = 0xedb88320;

/** Computes the standard CRC-32 of bytes, as an unsigned number. */
export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? POLYNOMIAL : 0);
    }
  }
  return ~crc >>> 0;
}
