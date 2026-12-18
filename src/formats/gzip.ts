const GZIP_MAGIC = [0x1f, 0x8b];

/** The most a packed file is unpacked to: 16 MiB. A binder is far smaller, so a file that unpacks to more is taken as damaged, and one made to swell cannot fill the memory. */
export const MAX_UNPACKED_LENGTH = 16 * 1024 * 1024;

/** Whether the bytes start as gzip does. */
export function hasGzipSignature(bytes: Uint8Array): boolean {
  return GZIP_MAGIC.every((byte, index) => bytes[index] === byte);
}

export async function compressGzip(
  bytes: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = streamBytes(bytes).pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Rejects when the bytes are not gzip, are cut short, differ from what was compressed, or unpack to more than `maxLength` bytes. Stops unpacking as soon as they pass it. */
export async function decompressGzip(
  bytes: Uint8Array,
  maxLength = MAX_UNPACKED_LENGTH,
): Promise<Uint8Array> {
  const reader = streamBytes(bytes)
    .pipeThrough<Uint8Array>(new DecompressionStream('gzip'))
    .getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    length += value.length;
    if (length > maxLength) {
      await reader.cancel();
      throw new RangeError(`Unpacks to more than ${maxLength} bytes`);
    }
    chunks.push(value);
  }

  const unpacked = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    unpacked.set(chunk, offset);
    offset += chunk.length;
  }
  return unpacked;
}

function streamBytes(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new Blob([Uint8Array.from(bytes)]).stream();
}
