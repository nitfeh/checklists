import { describe, expect, it } from 'vitest';

import {
  type ChecklistFile,
  type ChecklistFormatId,
  type ChecklistItem,
  type ReadOptions,
  checklistFileSchema,
  checklistFormatIdSchema,
  findExportLosses,
  listFormats,
  parseChecklistText,
  readAfsFile,
  readChecklistFile,
  readDynonSkyviewFile,
  readForeflightFile,
  readGarminAceFile,
  readGarminPilotFile,
  readGrtFile,
  writeChecklistFile,
  writeNclFile,
} from '@/checklists.js';

const options: ReadOptions = {
  groupTitles: {
    normal: 'Normal',
    abnormal: 'Abnormal',
    emergency: 'Emergency',
    preflight: 'Preflight',
    takeoffCruise: 'Takeoff/Cruise',
    landing: 'Landing',
    other: 'Other',
  },
};

const readers = {
  dynonSkyview: readDynonSkyviewFile,
  afs: readAfsFile,
  grt: readGrtFile,
  garminAce: readGarminAceFile,
};

const encode = (lines: string[]) =>
  new TextEncoder().encode(lines.join('\r\n'));

const readDynon = (...lines: string[]) =>
  readDynonSkyviewFile(encode(lines), options);
const readGrt = (...lines: string[]) => readGrtFile(encode(lines), options);

/** Reads one shown line as an item. */
function readShown(shown: string) {
  const { file, problems } = readDynon(
    'CHKLST0.TITLE, List',
    `CHKLST0.LINE1, ${shown}`,
  );
  return {
    item: file.groups[0]?.checklists[0]?.items[0],
    codes: problems.map(({ code }) => code),
  };
}

describe('readDynonSkyviewFile', () => {
  it('reads titles, lines, comments and empty lines', () => {
    expect(
      readDynon(
        '﻿# a comment',
        'CHKLST0.TITLE, PRE-FLIGHT',
        'CHKLST0.LINE1',
        'CHKLST0.LINE2, Mixture - RICH',
        '',
        'CHKLST1.TITLE, REV 2',
      ),
    ).toEqual({
      file: {
        formatVersion: 1,
        metadata: {},
        groups: [
          {
            title: 'Normal',
            category: 'normal',
            checklists: [
              {
                title: 'PRE-FLIGHT',
                items: [
                  { type: 'blank' },
                  { type: 'challenge', challenge: 'Mixture', response: 'RICH' },
                ],
              },
              { title: 'REV 2', items: [] },
            ],
          },
        ],
      },
      problems: [],
      hasErrors: false,
    });
  });

  it('reports what it leaves out and reads the rest', () => {
    const { file, problems, hasErrors } = readDynon(
      'CHKLST0.LINE1, EARLY',
      'CHKLST0.TITLE, A',
      'CHKLST1.LINE1, OTHER',
      'not a line',
      'CHKLST1.TITLE,',
      'CHKLST1.LINE1,',
      'CHKLST1.LINE2, LOST',
    );
    expect(problems).toEqual([
      { code: 'lineOutsideChecklist', severity: 'error', line: 1 },
      { code: 'lineOutsideChecklist', severity: 'error', line: 3 },
      { code: 'unreadableLine', severity: 'error', line: 4 },
      { code: 'missingText', severity: 'error', line: 5 },
      { code: 'lineOutsideChecklist', severity: 'error', line: 7 },
    ]);
    expect(hasErrors).toBe(true);
    expect(file.groups[0]?.checklists).toEqual([{ title: 'A', items: [] }]);
  });

  it('reads numbers out of order as they come, with a warning', () => {
    const { file, problems, hasErrors } = readDynon(
      'CHKLST0.TITLE, A',
      'CHKLST0.LINE1, ONE',
      'CHKLST0.LINE1, TWO',
      'CHKLST0.LINE3, THREE',
      'CHKLST2.TITLE, B',
    );
    expect(problems).toEqual([
      { code: 'lineOutOfOrder', severity: 'warning', line: 3 },
      { code: 'lineOutOfOrder', severity: 'warning', line: 4 },
      { code: 'checklistOutOfOrder', severity: 'warning', line: 5 },
    ]);
    expect(hasErrors).toBe(false);
    expect(file.groups[0]?.checklists[0]?.items).toHaveLength(3);
  });

  it('reports the first line that is not UTF-8', () => {
    const bytes = Uint8Array.from([
      ...encode(['CHKLST0.TITLE, A', 'CHKLST0.LINE1, OAT 5']),
      0xb0,
    ]);
    const { file, problems } = readDynonSkyviewFile(bytes, options);
    expect(problems).toEqual([
      { code: 'notUtf8', severity: 'warning', line: 2 },
    ]);
    expect(file.groups[0]?.checklists[0]?.items).toEqual([
      { type: 'challenge', challenge: 'OAT 5°' },
    ]);
    expect(readAfsFile(bytes, options).problems).toEqual([]);
  });

  it('reads nothing as a file with no groups', () => {
    expect(readDynonSkyviewFile(new Uint8Array(), options)).toEqual({
      file: { formatVersion: 1, metadata: {}, groups: [] },
      problems: [],
      hasErrors: false,
    });
  });
});

describe('items', () => {
  it.each<[string, ChecklistItem]>([
    [
      'Mixture- LEAN',
      { type: 'challenge', challenge: 'Mixture', response: 'LEAN' },
    ],
    [
      'Master – Off',
      { type: 'challenge', challenge: 'Master', response: 'Off' },
    ],
    [
      'Throttle -- 1800',
      { type: 'challenge', challenge: 'Throttle', response: '1800' },
    ],
    ['PRE-TAXI', { type: 'challenge', challenge: 'PRE-TAXI' }],
    ['Rotate 60 - 65', { type: 'challenge', challenge: 'Rotate 60 - 65' }],
    ['Rotate 60 -- 65', { type: 'challenge', challenge: 'Rotate 60 -- 65' }],
    [
      'Climb 60 - 65 - SET',
      { type: 'challenge', challenge: 'Climb 60 - 65', response: 'SET' },
    ],
    ['Vx -', { type: 'challenge', challenge: 'Vx -' }],
    ['STARTOVER ----', { type: 'challenge', challenge: 'STARTOVER ----' }],
    ['note: Max drop', { type: 'note', text: 'Max drop' }],
    ['CAUTION:', { type: 'challenge', challenge: 'CAUTION:' }],
    ['تَحذير: حريق', { type: 'warning', text: 'حريق' }],
    ['تنبيه:', { type: 'challenge', challenge: 'تنبيه:' }],
    ['* Run-up *', { type: 'title', text: 'Run-up' }],
    [
      '    Oil - %25%',
      { type: 'challenge', challenge: 'Oil', response: '%25%', indent: 2 },
    ],
  ])('reads "%s"', (shown, item) => {
    expect(readShown(shown)).toEqual({ item, codes: [] });
  });

  it('reports an indent it cannot keep', () => {
    expect(readShown('   A')).toEqual({
      item: { type: 'challenge', challenge: 'A', indent: 1 },
      codes: ['unevenIndent'],
    });
    expect(readShown(`${' '.repeat(12)}A`)).toEqual({
      item: { type: 'challenge', challenge: 'A', indent: 4 },
      codes: ['indentTooDeep'],
    });
  });
});

describe('groups', () => {
  it('reads a group from a title that names an abnormal or emergency one', () => {
    const { file } = readGrt(
      'LIST Taxi',
      'LIST EMERGENCY: FIRE',
      'LIST EMERGENCY: GEAR',
      'LIST Emergency landing',
      'LIST POH: V-SPEEDS',
    );
    expect(
      file.groups.map(({ title, category, checklists }) => [
        title,
        category,
        checklists.map((checklist) => checklist.title),
      ]),
    ).toEqual([
      ['Normal', 'normal', ['Taxi']],
      ['EMERGENCY', 'emergency', ['FIRE', 'GEAR']],
      ['Emergency', 'emergency', ['Emergency landing']],
      ['Normal', 'normal', ['POH: V-SPEEDS']],
    ]);
  });
});

describe('groups in Arabic', () => {
  it('reads a group from a title that names an abnormal or emergency one', () => {
    const { file } = readDynon(
      'CHKLST0.TITLE, قبل الإقلاع',
      'CHKLST1.TITLE, الطوارئ: حريق',
      'CHKLST2.TITLE, الهبوط الاضطراري',
      'CHKLST3.TITLE, الحالات غير الاعتيادية: عطل المولد',
    );
    expect(
      file.groups.map(({ title, category, checklists }) => [
        title,
        category,
        checklists.map((checklist) => checklist.title),
      ]),
    ).toEqual([
      ['Normal', 'normal', ['قبل الإقلاع']],
      ['الطوارئ', 'emergency', ['حريق']],
      ['Emergency', 'emergency', ['الهبوط الاضطراري']],
      ['الحالات غير الاعتيادية', 'abnormal', ['عطل المولد']],
    ]);
  });
});

describe('readGrtFile', () => {
  it('reads both keywords in any case, and an item with no space', () => {
    const { file, problems } = readGrt(
      'list Taxi',
      'item Brakes - CHECK',
      'CHECKLIST Run-Up',
      'ITEM[Full power]',
      'ITEM',
    );
    expect(problems).toEqual([]);
    expect(file.groups[0]?.checklists).toEqual([
      {
        title: 'Taxi',
        items: [{ type: 'challenge', challenge: 'Brakes', response: 'CHECK' }],
      },
      {
        title: 'Run-Up',
        items: [
          { type: 'challenge', challenge: '[Full power]' },
          { type: 'blank' },
        ],
      },
    ]);
  });

  it('reports lines it leaves out', () => {
    const { problems } = readGrt('ITEM A', 'LIST', 'ITEM B', 'LISTEN', 'ITEMS');
    expect(problems.map(({ code, line }) => [code, line])).toEqual([
      ['lineOutsideChecklist', 1],
      ['missingText', 2],
      ['lineOutsideChecklist', 3],
      ['unreadableLine', 4],
      ['unreadableLine', 5],
    ]);
  });

  it('reads Windows-1252', () => {
    const bytes = Uint8Array.from([
      ...encode(['LIST A', 'ITEM Throttle ']),
      0xbd,
      0x20,
      0x96,
      ...encode([' SET']),
    ]);
    const { file, problems } = readGrtFile(bytes, options);
    expect(problems).toEqual([]);
    expect(file.groups[0]?.checklists[0]?.items).toEqual([
      { type: 'challenge', challenge: 'Throttle ½', response: 'SET' },
    ]);
  });

  it('reads every character Windows-1252 has at 0x80 to 0x9F', () => {
    const bytes = Uint8Array.from([
      ...encode(['LIST A', 'ITEM ']),
      ...[
        0x80, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x8b, 0x8c,
        0x8e, 0x91, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0x9b,
        0x9c, 0x9e, 0x9f,
      ],
    ]);
    expect(
      readGrtFile(bytes, options).file.groups[0]?.checklists[0]?.items,
    ).toEqual([
      { type: 'challenge', challenge: '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ' },
    ]);
  });
});

describe('seeded files', () => {
  let seed = 1;
  const random = (count: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % count;
  };
  const pick = <T>(choices: readonly T[]): T =>
    choices[random(choices.length)] as T;

  const words = [
    'Mixture',
    'RICH',
    '3,000',
    'L|R',
    '1½',
    '10°',
    'PRE-TAXI',
    '%25%',
    '..',
    'NOTE:',
    '*',
    'Emergency',
    'abnormal',
    'x'.repeat(45),
    'خليط',
    '✈️',
    'é',
    'A:',
  ];
  const plainWords = [
    'Mixture',
    'RICH',
    'L/R',
    '60%',
    'PRE-TAXI',
    'Flaps',
    '%1%',
  ];
  const buildLine = (choices: readonly string[], most: number) =>
    Array.from({ length: 1 + random(most) }, () => pick(choices)).join(' ');

  function buildItem(choices: readonly string[], most: number): ChecklistItem {
    const type = pick([
      'challenge',
      'challenge',
      'title',
      'text',
      'note',
      'caution',
      'warning',
      'blank',
    ] as const);
    if (type === 'blank') {
      return { type };
    }
    const layout = pick([{}, {}, { indent: 1 + random(4) }]);
    return type === 'challenge'
      ? {
          type,
          challenge: buildLine(choices, most),
          ...(random(3) > 0 && { response: buildLine(choices, most) }),
          ...layout,
        }
      : { type, text: buildLine(choices, most), ...layout };
  }

  function buildSeededFile(
    choices: readonly string[],
    most: number,
  ): ChecklistFile {
    return {
      formatVersion: 1,
      metadata: {},
      groups: Array.from({ length: 1 + random(3) }, () => {
        const category = pick(['normal', 'abnormal', 'emergency'] as const);
        return {
          title: options.groupTitles[category],
          category,
          checklists: Array.from({ length: 1 + random(3) }, () => ({
            title: buildLine(choices, 2),
            items: Array.from({ length: 1 + random(6) }, () =>
              buildItem(choices, most),
            ),
          })),
        };
      }),
    };
  }

  async function writeText(file: ChecklistFile, formatId: ChecklistFormatId) {
    const result = await writeChecklistFile(file, formatId);
    return result.status === 'written' ? result.bytes : new Uint8Array();
  }

  it('writes what it read as the same bytes', async () => {
    for (let run = 0; run < 500; run += 1) {
      const file = buildSeededFile(words, 6);
      for (const formatId of checklistFormatIdSchema.options) {
        if (formatId === 'garminPilot' || formatId === 'foreflight') {
          continue; // Read asynchronously: see their own tests.
        }
        const bytes = await writeText(file, formatId);
        const read = readers[formatId](bytes, options);
        expect(read.hasErrors).toBe(false);
        expect(checklistFileSchema.safeParse(read.file).success).toBe(true);
        expect(
          new TextDecoder().decode(await writeText(read.file, formatId)),
        ).toBe(new TextDecoder().decode(bytes));
      }
    }
  });

  it('reads back every item that fits, but for plain text', async () => {
    for (let run = 0; run < 500; run += 1) {
      const file = buildSeededFile(plainWords, 2);
      const read = readAfsFile(await writeText(file, 'afs'), options).file;
      const expected = file.groups.flatMap(({ category, checklists }) =>
        checklists.map(({ title, items }) => ({
          category,
          title,
          items: items.map((item) => {
            if (item.type !== 'text') {
              return item;
            }
            const { text, ...rest } = item;
            return { ...rest, type: 'challenge', challenge: text };
          }),
        })),
      );
      expect(
        read.groups.flatMap(({ category, checklists }) =>
          checklists.map((checklist) => ({ category, ...checklist })),
        ),
      ).toEqual(expected);
    }
  });

  it('keeps every line in the width and the character set', async () => {
    for (let run = 0; run < 500; run += 1) {
      const file = buildSeededFile(words, 6);
      for (const { id, characters } of listFormats()) {
        if (id === 'garminAce' || !characters) {
          continue; // Not text files: see garmin-ace.test.ts and garmin-pilot.test.ts.
        }
        const losses = findExportLosses(file, id);
        const text = new TextDecoder().decode(await writeText(file, id));
        for (const line of text.split('\r\n')) {
          const isTitle = /^(?:CHKLST\d+\.TITLE|LIST)/.test(line);
          const shown = line.replace(/^(?:CHKLST\d+\.\w+,|ITEM|LIST) ?/, '');
          if (!isTitle && id === 'dynonSkyview') {
            expect(shown.length).toBeLessThanOrEqual(31);
          }
          if (!isTitle && id === 'afs') {
            expect(line.length).toBeLessThanOrEqual(96);
          }
          const strays = Array.from(shown).filter(
            (character) =>
              !characters.added.includes(character) &&
              (!/[ -~]/.test(character) ||
                characters.excluded.includes(character)),
          );
          expect(strays).toEqual([]);
        }
        expect(text.includes('?')).toBe(
          losses.some(({ code }) => code === 'characterLost'),
        );
      }
    }
  });
});

describe('readChecklistFile', () => {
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
  const allReaders = {
    ...readers,
    garminPilot: readGarminPilotFile,
    foreflight: readForeflightFile,
  };

  it.each(checklistFormatIdSchema.options)(
    'reads %s as its own reader does',
    async (format) => {
      const written = await writeChecklistFile(sample, format, {
        randomBytes: (length) => new Uint8Array(length).fill(7),
      });
      if (written.status !== 'written') {
        throw new Error(`nothing written for ${format}`);
      }
      expect(
        await readChecklistFile(written.bytes, written.fileName, options),
      ).toEqual({
        ...(await allReaders[format](written.bytes, options)),
        status: 'read',
        format,
      });
    },
  );

  it.each([
    ['chklist.ace', 'garminAce', 'wrongSignature'],
    ['checklists.gplt', 'garminPilot', 'wrongSignature'],
    ['checklists.fmd', 'foreflight', 'unreadableContents'],
  ])(
    'reports damaged bytes named %s as a damaged %s file',
    async (fileName, format, code) => {
      const bytes = Uint8Array.from({ length: 48 }, (_, index) => index);
      const result = await readChecklistFile(bytes, fileName, options);
      expect(result).toMatchObject({ status: 'read', format, hasErrors: true });
      expect('problems' in result && result.problems[0]?.code).toBe(code);
    },
  );

  it('reads checklist text with its problems at a line and column', async () => {
    const text = `${sampleText}#### Too deep\n`;
    const result = await readChecklistFile(
      new TextEncoder().encode(text),
      'checklists.txt',
      options,
    );
    expect(result).toEqual({
      ...parseChecklistText(text),
      status: 'read',
      format: 'checklistText',
    });
    expect('problems' in result && result.problems).toEqual([
      { code: 'headingTooDeep', severity: 'error', line: 17, column: 1 },
    ]);
  });

  it('reads memory items in checklist text with the marker it is given', async () => {
    const text = sampleText.replace('Battery Switch', 'MEMORY: Battery Switch');
    const result = await readChecklistFile(
      new TextEncoder().encode(text),
      'checklists.txt',
      { ...options, memoryMarker: 'MEMORY:' },
    );
    expect(result).toEqual({
      ...parseChecklistText(text, { memoryMarker: 'MEMORY:' }),
      status: 'read',
      format: 'checklistText',
    });
    expect(
      'file' in result && result.file.groups[1]?.checklists[0]?.items[1],
    ).toEqual({
      type: 'challenge',
      challenge: 'Battery Switch',
      response: 'OFF',
      memory: true,
    });
  });

  it('reads a checklist file with the three outcomes of parseChecklistFile', async () => {
    const encodeJson = (json: unknown) =>
      new TextEncoder().encode(JSON.stringify(json));
    expect(
      await readChecklistFile(encodeJson(sample), undefined, options),
    ).toEqual({
      status: 'parsed',
      file: sample,
      hasErrors: false,
      format: 'checklistFile',
    });
    expect(
      await readChecklistFile(
        encodeJson({ ...sample, formatVersion: 99 }),
        undefined,
        options,
      ),
    ).toEqual({
      status: 'unsupportedFormatVersion',
      formatVersion: 99,
      format: 'checklistFile',
    });
    expect(
      await readChecklistFile(
        encodeJson({ ...sample, extra: true }),
        undefined,
        options,
      ),
    ).toMatchObject({ status: 'invalid', format: 'checklistFile' });
  });

  it('reads a .ncl back, and calls a damaged one invalid', async () => {
    const { bytes, fileName } = writeNclFile(sample, 'Trainer');
    expect(await readChecklistFile(bytes, fileName, options)).toEqual({
      status: 'parsed',
      file: sample,
      hasErrors: false,
      format: 'checklistFile',
    });
    for (const damaged of [
      bytes.slice(0, bytes.length - 5),
      Uint8Array.of(...bytes.slice(0, 20), 0xff, ...bytes.slice(20)),
    ]) {
      expect(
        await readChecklistFile(damaged, 'TRAINER.NCL', options),
      ).toMatchObject({ status: 'invalid', format: 'checklistFile' });
      expect(await readChecklistFile(damaged, 'Trainer.json', options)).toEqual(
        { status: 'unknownFormat' },
      );
    }
  });

  it('reads nothing from a file whose format cannot be told', async () => {
    for (const [bytes, fileName] of [
      [new Uint8Array(), undefined],
      [new TextEncoder().encode('Remember to call home.'), 'notes.txt'],
      [Uint8Array.from({ length: 48 }, (_, index) => index), 'image.png'],
    ] as const) {
      expect(await readChecklistFile(bytes, fileName, options)).toEqual({
        status: 'unknownFormat',
      });
    }
  });
});
