const BLOCK_LENGTH = 512;
/** An archive's length is a multiple of 20 blocks, two of them empty at its end. */
const RECORD_LENGTH = 20 * BLOCK_LENGTH;

/** Packs one file into a ustar archive. Its time is 0, so the same contents give the same bytes. */
export function packTarEntry(
  name: string,
  contents: Uint8Array,
): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(BLOCK_LENGTH);
  const put = (text: string, offset: number) => {
    header.set(new TextEncoder().encode(text), offset);
  };
  const formatOctal = (value: number, digits: number) =>
    value.toString(8).padStart(digits, '0');

  put(name, 0);
  put('0000644\0', 100); // mode
  put('0000000\0', 108); // owner
  put('0000000\0', 116); // group
  put(`${formatOctal(contents.length, 11)}\0`, 124);
  put(`${formatOctal(0, 11)}\0`, 136); // time
  put('        ', 148); // the checksum counts as spaces
  put('0', 156); // a file
  put('ustar\x0000', 257);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  put(`${formatOctal(checksum, 6)}\0 `, 148);

  const end = BLOCK_LENGTH + roundUp(contents.length, BLOCK_LENGTH);
  const archive = new Uint8Array(
    roundUp(end + 2 * BLOCK_LENGTH, RECORD_LENGTH),
  );
  archive.set(header);
  archive.set(contents, BLOCK_LENGTH);
  return archive;
}

/** Returns the contents of the file with this name in a tar archive. Undefined when there is none, or the archive is cut short of it. */
export function findTarEntry(
  archive: Uint8Array,
  name: string,
): Uint8Array | undefined {
  const decoder = new TextDecoder();
  let offset = 0;
  while (offset + BLOCK_LENGTH <= archive.length) {
    const header = archive.subarray(offset, offset + BLOCK_LENGTH);
    const readField = (start: number, length: number) =>
      decoder.decode(header.subarray(start, start + length)).split('\0')[0] ??
      '';
    const size = /^ *([0-7]+) *$/.exec(readField(124, 12))?.[1];
    if (size === undefined) {
      return undefined;
    }
    const start = offset + BLOCK_LENGTH;
    const end = start + parseInt(size, 8);
    const isFile = ['', '0'].includes(readField(156, 1));
    if (isFile && readField(0, 100).replace(/^\.\//, '') === name) {
      return end <= archive.length ? archive.subarray(start, end) : undefined;
    }
    offset = start + roundUp(end - start, BLOCK_LENGTH);
  }
  return undefined;
}

function roundUp(value: number, multiple: number): number {
  return Math.ceil(value / multiple) * multiple;
}
