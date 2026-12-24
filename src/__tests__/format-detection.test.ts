import { describe, expect, it } from 'vitest';

import {
  Format,
  OwnFormat,
  WriteStatus,
  detectFormat,
  formatChecklistText,
  formatSchema,
  parseChecklistText,
  writeChecklistFile,
} from '@/checklists.js';

// The four challenges and their responses are the examples of GAMA Specification No. 1,
// §3.5 and §4.5. Everything else is ours.
const sampleText = `Aircraft: Trainer
Registration: N12345

# Normal
## Before takeoff
Mixture ............ RICH
Carburetor Heat .... COLD
  NOTE: Check the placard.

Takeoff briefing

# Emergency
## Electrical fire
WARNING: Land as soon as possible.
Battery Switch .... OFF
Generator ......... OFF
`;
const sample = parseChecklistText(sampleText).file;

const encode = (text: string) => new TextEncoder().encode(text);

async function writeBytes(format: Format): Promise<Uint8Array> {
  const written = await writeChecklistFile(sample, format, {
    randomBytes: (length) => new Uint8Array(length).fill(7),
  });
  if (written.status !== WriteStatus.Written) {
    throw new Error(`nothing written for ${format}`);
  }
  return written.bytes;
}

/** Bytes that are no format's: 0, 37, 74, … */
const noise = (length: number) =>
  Uint8Array.from({ length }, (_, index) => (index * 37) % 256);

describe('detectFormat with direction marks', () => {
  it('passes over a line that shows nothing', async () => {
    for (const [line, format] of [
      ['CHKLST0.TITLE, List', Format.DynonSkyview],
      ['LIST Taxi', Format.Grt],
    ] as const) {
      expect(await detectFormat(encode(`\u200F\r\n${line}\r\n`))).toBe(format);
    }
  });

  it('finds text whose heading comes after a mark', async () => {
    expect(await detectFormat(encode('\u200F# الطوارئ\n'))).toBe(
      OwnFormat.ChecklistText,
    );
  });
});

describe('detectFormat', () => {
  it.each(formatSchema.options.filter((id) => id !== Format.Afs))(
    'finds %s from its bytes alone',
    async (format) => {
      expect(await detectFormat(await writeBytes(format))).toBe(format);
    },
  );

  it.each(formatSchema.options)(
    'finds %s from its bytes and the name it is written with',
    async (format) => {
      const written = await writeChecklistFile(sample, format, {
        randomBytes: (length) => new Uint8Array(length).fill(7),
      });
      if (written.status !== WriteStatus.Written) {
        throw new Error(`nothing written for ${format}`);
      }
      expect(await detectFormat(written.bytes, written.fileName)).toBe(format);
    },
  );

  it('tells AFS from Dynon SkyView by the name alone', async () => {
    const bytes = await writeBytes(Format.Afs);
    expect(await detectFormat(bytes, 'CHKLST.AFD')).toBe(Format.Afs);
    expect(await detectFormat(bytes, 'chklst.afd')).toBe(Format.Afs);
    expect(await detectFormat(bytes, 'CHECKLIST.txt')).toBe(
      Format.DynonSkyview,
    );
    expect(await detectFormat(bytes)).toBe(Format.DynonSkyview);
  });

  it('passes over comments and empty lines before the first CHKLST line', async () => {
    const bytes = encode(
      '# Our checklists\r\n\r\n# Normal\r\nCHKLST0.TITLE, PRE-FLIGHT\r\n',
    );
    expect(await detectFormat(bytes)).toBe(Format.DynonSkyview);
  });

  it('finds GRT with either keyword, in any case, and in Windows-1252', async () => {
    expect(
      await detectFormat(encode('\r\nlist Preflight\r\nitem Fuel- ON')),
    ).toBe(Format.Grt);
    expect(
      await detectFormat(encode('CHECKLIST Preflight\r\nITEM Fuel- ON')),
    ).toBe(Format.Grt);
    const windows1252 = Uint8Array.from([
      ...encode('LIST Run-up\r\nITEM Oil temperature- 100'),
      0xb0,
    ]);
    expect(await detectFormat(windows1252, 'CHECKLIST.TXT')).toBe(Format.Grt);
  });

  it('finds a checklist file by its formatVersion, whatever its version', async () => {
    expect(await detectFormat(encode(JSON.stringify(sample)))).toBe(
      OwnFormat.ChecklistFile,
    );
    expect(
      await detectFormat(encode(JSON.stringify({ formatVersion: 99 }))),
    ).toBe(OwnFormat.ChecklistFile);
  });

  it('finds checklist text by a group or a metadata line', async () => {
    expect(await detectFormat(encode(sampleText))).toBe(
      OwnFormat.ChecklistText,
    );
    expect(await detectFormat(encode(formatChecklistText(sample).text))).toBe(
      OwnFormat.ChecklistText,
    );
    expect(await detectFormat(encode('Aircraft: Trainer\n'))).toBe(
      OwnFormat.ChecklistText,
    );
    expect(await detectFormat(encode('الطائرة: تدريب\n'))).toBe(
      OwnFormat.ChecklistText,
    );
  });

  it('believes the bytes over the name', async () => {
    expect(
      await detectFormat(await writeBytes(Format.GarminPilot), 'x.ace'),
    ).toBe(Format.GarminPilot);
    expect(
      await detectFormat(await writeBytes(Format.GarminAce), 'x.fmd'),
    ).toBe(Format.GarminAce);
  });

  it.each([
    ['chklist.ace', Format.GarminAce],
    ['Binder Checklists.gplt', Format.GarminPilot],
    ['checklists.FMD', Format.Foreflight],
    ['CHKLST.AFD', Format.Afs],
  ])(
    'takes damaged bytes named %s for %s, so its reader reports them',
    async (fileName, format) => {
      expect(await detectFormat(noise(48), fileName)).toBe(format);
    },
  );

  it.each([
    ['noise', noise(48), undefined],
    ['noise named .txt', noise(48), 'CHECKLIST.txt'],
    ['no bytes', new Uint8Array(), undefined],
    [
      'prose',
      encode('Remember to call home.\nNote to self: buy fuel.'),
      undefined,
    ],
    ['JSON without a formatVersion', encode('{"groups": []}'), undefined],
    ['a JSON array', encode('[{"formatVersion": 1}]'), undefined],
  ])('finds nothing in %s', async (_, bytes, fileName) => {
    expect(await detectFormat(bytes, fileName)).toBeUndefined();
  });
});
