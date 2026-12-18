import { describe, expect, it } from 'vitest';

import { findTarEntry, packTarEntry } from '@/formats/tar.js';

const contents = new TextEncoder().encode('{}\n');
const archive = packTarEntry('content.json', contents);
const readText = (start: number, end: number) =>
  new TextDecoder().decode(archive.subarray(start, end));

describe('packTarEntry', () => {
  it('writes the ustar header, its checksum, the contents and the empty end', () => {
    expect(readText(0, 100)).toBe('content.json'.padEnd(100, '\0'));
    expect(readText(100, 148)).toBe(
      '0000644\x000000000\x000000000\x0000000000003\x0000000000000\0',
    );
    // As another tar writer computes it for the same entry.
    expect(readText(148, 156)).toBe('010303\0 ');
    expect(readText(156, 157)).toBe('0');
    expect(readText(257, 265)).toBe('ustar\x0000');
    expect(readText(512, 515)).toBe('{}\n');
    expect(archive.subarray(515).every((byte) => byte === 0)).toBe(true);
  });

  it('is a multiple of 10,240 bytes, with two empty blocks at the end', () => {
    expect(archive.length).toBe(10240);
    const most = 10240 - 3 * 512;
    expect(packTarEntry('a', new Uint8Array(most)).length).toBe(10240);
    expect(packTarEntry('a', new Uint8Array(most + 1)).length).toBe(20480);
  });
});

describe('findTarEntry', () => {
  it('finds the contents', () => {
    expect(findTarEntry(archive, 'content.json')).toEqual(contents);
    expect(
      findTarEntry(packTarEntry('./content.json', contents), 'content.json'),
    ).toEqual(contents);
  });

  it('passes over other entries', () => {
    const other = packTarEntry('._content.json', new Uint8Array(600).fill(7));
    const both = new Uint8Array(3 * 512 + archive.length);
    both.set(other.subarray(0, 3 * 512));
    both.set(archive, 3 * 512);
    expect(findTarEntry(both, 'content.json')).toEqual(contents);
  });

  it('passes over a directory of the same name', () => {
    const directory = Uint8Array.from(archive);
    directory[156] = '5'.charCodeAt(0);
    expect(findTarEntry(directory, 'content.json')).toBeUndefined();
  });

  it('finds nothing in an archive that is cut, empty or something else', () => {
    expect(findTarEntry(archive, 'other.json')).toBeUndefined();
    expect(
      findTarEntry(archive.subarray(0, 514), 'content.json'),
    ).toBeUndefined();
    expect(findTarEntry(new Uint8Array(10240), 'content.json')).toBeUndefined();
    expect(
      findTarEntry(new Uint8Array(10240).fill(120), 'content.json'),
    ).toBeUndefined();
  });
});
