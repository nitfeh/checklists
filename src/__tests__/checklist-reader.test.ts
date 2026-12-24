import { describe, expect, it } from 'vitest';

import {
  Category,
  type ChecklistFile,
  type ChecklistItem,
  Format,
  ItemType,
  LossCode,
  OwnFormat,
  ParseStatus,
  ReadCode,
  type ReadOptions,
  ReadStatus,
  Severity,
  TextCode,
  WriteStatus,
  checklistFileSchema,
  findExportLosses,
  formatSchema,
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
            category: Category.Normal,
            checklists: [
              {
                title: 'PRE-FLIGHT',
                items: [
                  { type: ItemType.Blank },
                  {
                    type: ItemType.Challenge,
                    challenge: 'Mixture',
                    response: 'RICH',
                  },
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
      {
        code: ReadCode.LineOutsideChecklist,
        severity: Severity.Error,
        line: 1,
      },
      {
        code: ReadCode.LineOutsideChecklist,
        severity: Severity.Error,
        line: 3,
      },
      { code: ReadCode.UnreadableLine, severity: Severity.Error, line: 4 },
      { code: ReadCode.MissingText, severity: Severity.Error, line: 5 },
      {
        code: ReadCode.LineOutsideChecklist,
        severity: Severity.Error,
        line: 7,
      },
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
      { code: ReadCode.LineOutOfOrder, severity: Severity.Warning, line: 3 },
      { code: ReadCode.LineOutOfOrder, severity: Severity.Warning, line: 4 },
      {
        code: ReadCode.ChecklistOutOfOrder,
        severity: Severity.Warning,
        line: 5,
      },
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
      { code: ReadCode.NotUtf8, severity: Severity.Warning, line: 2 },
    ]);
    expect(file.groups[0]?.checklists[0]?.items).toEqual([
      { type: ItemType.Challenge, challenge: 'OAT 5°' },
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
      { type: ItemType.Challenge, challenge: 'Mixture', response: 'LEAN' },
    ],
    [
      'Master – Off',
      { type: ItemType.Challenge, challenge: 'Master', response: 'Off' },
    ],
    [
      'Throttle -- 1800',
      { type: ItemType.Challenge, challenge: 'Throttle', response: '1800' },
    ],
    ['PRE-TAXI', { type: ItemType.Challenge, challenge: 'PRE-TAXI' }],
    [
      'Rotate 60 - 65',
      { type: ItemType.Challenge, challenge: 'Rotate 60 - 65' },
    ],
    [
      'Rotate 60 -- 65',
      { type: ItemType.Challenge, challenge: 'Rotate 60 -- 65' },
    ],
    [
      'Climb 60 - 65 - SET',
      { type: ItemType.Challenge, challenge: 'Climb 60 - 65', response: 'SET' },
    ],
    [
      'السرعة ٦٠ - ٦٥',
      { type: ItemType.Challenge, challenge: 'السرعة ٦٠ - ٦٥' },
    ],
    [
      'السرعة ۶۰ – 65',
      { type: ItemType.Challenge, challenge: 'السرعة ۶۰ – 65' },
    ],
    [
      'الصعود ٦٠ - ٦٥ - مضبوط',
      {
        type: ItemType.Challenge,
        challenge: 'الصعود ٦٠ - ٦٥',
        response: 'مضبوط',
      },
    ],
    [
      'الخانق - ١٨٠٠',
      { type: ItemType.Challenge, challenge: 'الخانق', response: '١٨٠٠' },
    ],
    ['Vx -', { type: ItemType.Challenge, challenge: 'Vx -' }],
    [
      'STARTOVER ----',
      { type: ItemType.Challenge, challenge: 'STARTOVER ----' },
    ],
    ['note: Max drop', { type: ItemType.Note, text: 'Max drop' }],
    ['CAUTION:', { type: ItemType.Challenge, challenge: 'CAUTION:' }],
    ['تَحذير: حريق', { type: ItemType.Warning, text: 'حريق' }],
    ['تنبيه:', { type: ItemType.Challenge, challenge: 'تنبيه:' }],
    ['* Run-up *', { type: ItemType.Title, text: 'Run-up' }],
    [
      '    Oil - %25%',
      {
        type: ItemType.Challenge,
        challenge: 'Oil',
        response: '%25%',
        indent: 2,
      },
    ],
  ])('reads "%s"', (shown, item) => {
    expect(readShown(shown)).toEqual({ item, codes: [] });
  });

  it('reports an indent it cannot keep', () => {
    expect(readShown('   A')).toEqual({
      item: { type: ItemType.Challenge, challenge: 'A', indent: 1 },
      codes: [ReadCode.UnevenIndent],
    });
    expect(readShown(`${' '.repeat(12)}A`)).toEqual({
      item: { type: ItemType.Challenge, challenge: 'A', indent: 4 },
      codes: [ReadCode.IndentTooDeep],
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
      ['Normal', Category.Normal, ['Taxi']],
      ['EMERGENCY', Category.Emergency, ['FIRE', 'GEAR']],
      ['Emergency', Category.Emergency, ['Emergency landing']],
      ['Normal', Category.Normal, ['POH: V-SPEEDS']],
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
      ['Normal', Category.Normal, ['قبل الإقلاع']],
      ['الطوارئ', Category.Emergency, ['حريق']],
      ['Emergency', Category.Emergency, ['الهبوط الاضطراري']],
      ['الحالات غير الاعتيادية', Category.Abnormal, ['عطل المولد']],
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
        items: [
          { type: ItemType.Challenge, challenge: 'Brakes', response: 'CHECK' },
        ],
      },
      {
        title: 'Run-Up',
        items: [
          { type: ItemType.Challenge, challenge: '[Full power]' },
          { type: ItemType.Blank },
        ],
      },
    ]);
  });

  it('reports lines it leaves out', () => {
    const { problems } = readGrt('ITEM A', 'LIST', 'ITEM B', 'LISTEN', 'ITEMS');
    expect(problems.map(({ code, line }) => [code, line])).toEqual([
      [ReadCode.LineOutsideChecklist, 1],
      [ReadCode.MissingText, 2],
      [ReadCode.LineOutsideChecklist, 3],
      [ReadCode.UnreadableLine, 4],
      [ReadCode.UnreadableLine, 5],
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
      { type: ItemType.Challenge, challenge: 'Throttle ½', response: 'SET' },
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
      { type: ItemType.Challenge, challenge: '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ' },
    ]);
  });
});

describe('invisible text in a display’s file', () => {
  const mark = '\u200F';

  it('is empty in a Dynon SkyView file', () => {
    const { file, problems } = readDynon(
      mark,
      `CHKLST0.LINE1, ${mark}`,
      `CHKLST0.TITLE, ${mark}`,
      'CHKLST1.TITLE, List',
      `CHKLST1.LINE1, ${mark}`,
      'CHKLST1.LINE2, ON',
    );
    expect(file.groups[0]?.checklists).toEqual([
      {
        title: 'List',
        items: [
          { type: ItemType.Blank },
          { type: ItemType.Challenge, challenge: 'ON' },
        ],
      },
    ]);
    expect(problems.map(({ code, line }) => [code, line])).toEqual([
      [ReadCode.MissingText, 3],
    ]);
  });

  it('is empty in a GRT file', () => {
    const { file, problems } = readGrt(
      mark,
      `ITEM ${mark}`,
      `LIST ${mark}`,
      'LIST List',
      `ITEM ${mark}`,
      'ITEM ON',
    );
    expect(file.groups[0]?.checklists).toEqual([
      {
        title: 'List',
        items: [
          { type: ItemType.Blank },
          { type: ItemType.Challenge, challenge: 'ON' },
        ],
      },
    ]);
    expect(problems.map(({ code, line }) => [code, line])).toEqual([
      [ReadCode.MissingText, 3],
    ]);
  });

  it.each([
    `Mixture - ${mark}`,
    `${mark} - RICH`,
    `* ${mark} *`,
    `NOTE: ${mark}`,
  ])('never makes a part of a line of its own: %j', (shown) => {
    expect(readShown(shown)).toEqual({
      item: { type: ItemType.Challenge, challenge: shown },
      codes: [],
    });
  });

  it('never makes a title of its own', () => {
    const { file } = readDynon(`CHKLST0.TITLE, Emergency: ${mark}`);
    expect(file.groups).toEqual([
      {
        title: 'Emergency',
        category: Category.Emergency,
        checklists: [{ title: `Emergency: ${mark}`, items: [] }],
      },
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
    '٣٬٠٠٠',
    '٢٫٥',
    'PRE-TAXI',
    '%25%',
    '..',
    'NOTE:',
    '*',
    'Emergency',
    Category.Abnormal,
    'x'.repeat(45),
    '٥٠٪',
    '؛',
    '،',
    '۔',
    '٦٠ - ٦٥',
    '٣ـ٤',
    '۵',
    'ON\u061C',
    'ł',
    '\u200FON',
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
      ItemType.Challenge,
      ItemType.Challenge,
      ItemType.Title,
      ItemType.Text,
      ItemType.Note,
      ItemType.Caution,
      ItemType.Warning,
      ItemType.Blank,
    ] as const);
    if (type === ItemType.Blank) {
      return { type };
    }
    const layout = pick([{}, {}, { indent: 1 + random(4) }]);
    return type === ItemType.Challenge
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
        const category = pick([
          Category.Normal,
          Category.Abnormal,
          Category.Emergency,
        ]);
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

  async function writeText(file: ChecklistFile, formatId: Format) {
    const result = await writeChecklistFile(file, formatId);
    expect(result.status).not.toBe(WriteStatus.NotShown);
    return result.status === WriteStatus.Written
      ? result.bytes
      : new Uint8Array();
  }

  it('writes what it read as the same bytes', async () => {
    for (let run = 0; run < 500; run += 1) {
      const file = buildSeededFile(words, 6);
      for (const formatId of formatSchema.options) {
        if (formatId === Format.GarminPilot || formatId === Format.Foreflight) {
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

  it('makes no file exactly when a line has letters the display does not show', async () => {
    const counts = { [WriteStatus.Written]: 0, [WriteStatus.NotShown]: 0 };
    for (let run = 0; run < 500; run += 1) {
      const file = buildSeededFile([...plainWords, 'خليط'], 1);
      for (const { id: formatId, characters } of listFormats()) {
        if (!characters) {
          continue; // It shows any letter.
        }
        const { status } = await writeChecklistFile(file, formatId);
        if (status === WriteStatus.NothingToWrite) {
          continue;
        }
        expect(status === WriteStatus.NotShown).toBe(
          findExportLosses(file, formatId).some(
            ({ code }) => code === LossCode.LettersNotShown,
          ),
        );
        counts[status] += 1;
      }
    }
    expect(Math.min(...Object.values(counts))).toBeGreaterThan(100);
  });

  it('reads back every item that fits, but for plain text', async () => {
    for (let run = 0; run < 500; run += 1) {
      const file = buildSeededFile(plainWords, 2);
      const read = readAfsFile(await writeText(file, Format.Afs), options).file;
      const expected = file.groups.flatMap(({ category, checklists }) =>
        checklists.map(({ title, items }) => ({
          category,
          title,
          items: items.map((item) => {
            if (item.type !== ItemType.Text) {
              return item;
            }
            const { text, ...rest } = item;
            return { ...rest, type: ItemType.Challenge, challenge: text };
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
        if (id === Format.GarminAce || !characters) {
          continue; // Not text files: see garmin-ace.test.ts and garmin-pilot.test.ts.
        }
        const losses = findExportLosses(file, id);
        const text = new TextDecoder().decode(await writeText(file, id));
        for (const line of text.split('\r\n')) {
          const isTitle = /^(?:CHKLST\d+\.TITLE|LIST)/.test(line);
          const shown = line.replace(/^(?:CHKLST\d+\.\w+,|ITEM|LIST) ?/, '');
          if (!isTitle && id === Format.DynonSkyview) {
            expect(shown.length).toBeLessThanOrEqual(31);
          }
          if (!isTitle && id === Format.Afs) {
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
          losses.some(({ code }) => code === LossCode.CharacterLost),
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

  it.each(formatSchema.options)(
    'reads %s as its own reader does',
    async (format) => {
      const written = await writeChecklistFile(sample, format, {
        randomBytes: (length) => new Uint8Array(length).fill(7),
      });
      if (written.status !== WriteStatus.Written) {
        throw new Error(`nothing written for ${format}`);
      }
      expect(
        await readChecklistFile(written.bytes, written.fileName, options),
      ).toEqual({
        ...(await allReaders[format](written.bytes, options)),
        status: ReadStatus.Read,
        format,
      });
    },
  );

  it.each([
    ['chklist.ace', Format.GarminAce, ReadCode.WrongSignature],
    ['checklists.gplt', Format.GarminPilot, ReadCode.WrongSignature],
    ['checklists.fmd', Format.Foreflight, ReadCode.UnreadableContents],
  ])(
    'reports damaged bytes named %s as a damaged %s file',
    async (fileName, format, code) => {
      const bytes = Uint8Array.from({ length: 48 }, (_, index) => index);
      const result = await readChecklistFile(bytes, fileName, options);
      expect(result).toMatchObject({
        status: ReadStatus.Read,
        format,
        hasErrors: true,
      });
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
      status: ReadStatus.Read,
      format: OwnFormat.ChecklistText,
    });
    expect('problems' in result && result.problems).toEqual([
      {
        code: TextCode.HeadingTooDeep,
        severity: Severity.Error,
        line: 17,
        column: 1,
      },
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
      status: ReadStatus.Read,
      format: OwnFormat.ChecklistText,
    });
    expect(
      'file' in result && result.file.groups[1]?.checklists[0]?.items[1],
    ).toEqual({
      type: ItemType.Challenge,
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
      status: ParseStatus.Parsed,
      file: sample,
      hasErrors: false,
      format: OwnFormat.ChecklistFile,
    });
    expect(
      await readChecklistFile(
        encodeJson({ ...sample, formatVersion: 99 }),
        undefined,
        options,
      ),
    ).toEqual({
      status: ParseStatus.UnsupportedFormatVersion,
      formatVersion: 99,
      format: OwnFormat.ChecklistFile,
    });
    expect(
      await readChecklistFile(
        encodeJson({ ...sample, extra: true }),
        undefined,
        options,
      ),
    ).toMatchObject({
      status: ParseStatus.Invalid,
      format: OwnFormat.ChecklistFile,
    });
  });

  it('reads a .ncl back, and calls a damaged one invalid', async () => {
    const { bytes, fileName } = writeNclFile(sample, 'Trainer');
    expect(await readChecklistFile(bytes, fileName, options)).toEqual({
      status: ParseStatus.Parsed,
      file: sample,
      hasErrors: false,
      format: OwnFormat.ChecklistFile,
    });
    for (const damaged of [
      bytes.slice(0, bytes.length - 5),
      Uint8Array.of(...bytes.slice(0, 20), 0xff, ...bytes.slice(20)),
    ]) {
      expect(
        await readChecklistFile(damaged, 'TRAINER.NCL', options),
      ).toMatchObject({
        status: ParseStatus.Invalid,
        format: OwnFormat.ChecklistFile,
      });
      expect(await readChecklistFile(damaged, 'Trainer.json', options)).toEqual(
        { status: ReadStatus.UnknownFormat },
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
        status: ReadStatus.UnknownFormat,
      });
    }
  });
});
