import { describe, expect, it } from 'vitest';

import {
  type ChecklistFile,
  type ChecklistGroup,
  type ChecklistItem,
  type ChecklistMetadata,
  type ReadOptions,
  checklistFileSchema,
  findExportLosses,
  parseChecklistText,
  readGarminAceFile,
  writeChecklistFile,
} from '@/checklists.js';
import { encodeGarminAce } from '@/formats/garmin-ace.js';

// The four challenges and their responses are the examples of GAMA Specification No. 1,
// §3.5 and §4.5. Everything else is ours.
const sample = parseChecklistText(`Aircraft: Trainer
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
`).file;

const start = [0xf0, 0xf0, 0xf0, 0xf0, 0x00, 0x01, 0x00, 0x00, 0x0d, 0x0a];
const header = [' ', ' ', ' ', ' ', ' '];

const options: ReadOptions = {
  groupTitles: {
    normal: 'Normal procedures',
    abnormal: 'Abnormal procedures',
    emergency: 'Emergency procedures',
    preflight: 'Preflight',
    takeoffCruise: 'Takeoff/Cruise',
    landing: 'Landing',
    other: 'Other',
  },
};

const check: ChecklistItem = { type: 'challenge', challenge: 'A' };

function buildFile(
  groups: ChecklistGroup[],
  metadata: ChecklistMetadata = {},
): ChecklistFile {
  return { formatVersion: 1, metadata, groups };
}

/** A file with one normal checklist. */
function buildList(items: ChecklistItem[], title = 'List'): ChecklistFile {
  return buildFile([
    { title: 'Normal', category: 'normal', checklists: [{ title, items }] },
  ]);
}

async function write(file: ChecklistFile) {
  const result = await writeChecklistFile(file, 'garminAce');
  if (result.status !== 'written') {
    throw new Error(result.status);
  }
  expect(result.losses).toEqual(findExportLosses(file, 'garminAce'));
  const lines = new TextDecoder()
    .decode(result.bytes.subarray(start.length, -4))
    .split('\r\n');
  return { ...result, lines };
}

/** The lines written for the items of one checklist. */
async function writeItems(items: ChecklistItem[]) {
  const { lines } = await write(buildList([check, ...items]));
  return lines.slice(8, -4);
}

/** Encodes lines with the first ten bytes and a checksum. */
const encode = (...lines: string[]) =>
  encodeGarminAce(lines.map((line) => `${line}\r\n`).join(''));

/** Reads the lines after the header of a file with a valid checksum. */
const read = (...lines: string[]) =>
  readGarminAceFile(encode(...header, ...lines, 'END'), options);

const readItems = (...items: string[]) => {
  const { file, problems, hasErrors } = read(
    '<0Normal',
    '(0List',
    ...items,
    ')',
    '>',
  );
  return {
    items: file.groups[0]?.checklists[0]?.items,
    problems,
    hasErrors,
  };
};

/** A copy of the bytes with some of them changed. */
function change(bytes: Uint8Array, offset: number, ...values: number[]) {
  const copy = Uint8Array.from(bytes);
  copy.set(values, offset);
  return copy;
}

describe('writing garminAce', () => {
  it('writes the sample byte for byte', async () => {
    const { bytes, fileName, losses } = await write(sample);
    const lines = [
      ' ',
      'Trainer',
      'N12345',
      ' ',
      ' ',
      '<0Normal',
      '(0Before takeoff',
      'r0Mixture~RICH',
      'r0Carburetor Heat~COLD',
      'n1Check the placard.',
      '',
      'c0Takeoff briefing',
      ')',
      '>',
      '<0Emergency',
      '(0Electrical fire',
      'w0Land as soon as possible.',
      'r0Battery Switch~OFF',
      'r0Generator~OFF',
      ')',
      '>',
      'END',
    ];
    expect([...bytes]).toEqual([
      ...start,
      ...new TextEncoder().encode(lines.map((line) => `${line}\r\n`).join('')),
      // Computed with another CRC-32, Python's zlib.
      ...[0x24, 0x9d, 0x55, 0x13],
    ]);
    expect(fileName).toBe('chklist.ace');
    expect(losses).toEqual([]);
  });

  it('writes each type, indent and centering', async () => {
    expect(
      await writeItems([
        { type: 'challenge', challenge: 'A', response: 'B', indent: 1 },
        { type: 'title', text: 'C', centered: true },
        { type: 'text', text: 'D', indent: 2 },
        { type: 'note', text: 'E', indent: 3 },
        { type: 'caution', text: 'F', indent: 4 },
        { type: 'warning', text: 'G' },
        { type: 'blank' },
        { type: 'challenge', challenge: 'H', centered: true },
      ]),
    ).toEqual(['r1A~B', 'tcC', 'p2D', 'n3E', 'a4F', 'w0G', '', 'ccH']);
  });

  it('writes the metadata in the header and reports the description', async () => {
    const { lines, losses } = await write(
      buildFile(sample.groups, {
        name: 'Club checklist',
        makeAndModel: 'Trainer',
        registration: 'N12345',
        description: 'Revision 2',
        manufacturer: 'Maker',
        copyright: '© Club',
      }),
    );
    expect(lines.slice(0, 5)).toEqual([
      'Club checklist',
      'Trainer',
      'N12345',
      'Maker',
      '? Club',
    ]);
    expect(losses).toEqual([
      { code: 'metadataLeftOut', field: 'description' },
      { code: 'characterLost', field: 'copyright', characters: ['©'] },
    ]);
  });

  it('leaves out and reports what is empty', async () => {
    const file = buildFile([
      { title: 'Ground', category: 'normal', checklists: [] },
      {
        title: 'Spare',
        category: 'normal',
        checklists: [{ title: 'Blank', items: [{ type: 'blank' }] }],
      },
      {
        title: 'Normal',
        category: 'normal',
        checklists: [
          { title: 'Rev. 2', items: [] },
          { title: 'List', items: [check] },
        ],
      },
    ]);
    const { lines, losses } = await write(file);
    expect(lines).toEqual([
      ...header,
      '<0Normal',
      '(0List',
      'c0A',
      ')',
      '>',
      'END',
      '',
    ]);
    expect(losses).toEqual([
      { code: 'emptyGroupLeftOut', groupIndex: 0 },
      { code: 'emptyChecklistLeftOut', groupIndex: 1, checklistIndex: 0 },
      { code: 'emptyGroupLeftOut', groupIndex: 1 },
      { code: 'emptyChecklistLeftOut', groupIndex: 2, checklistIndex: 0 },
    ]);
  });

  it('makes no file when every checklist is empty', async () => {
    await expect(
      writeChecklistFile(buildList([]), 'garminAce'),
    ).resolves.toEqual({
      status: 'nothingToWrite',
      losses: [
        { code: 'emptyChecklistLeftOut', groupIndex: 0, checklistIndex: 0 },
        { code: 'emptyGroupLeftOut', groupIndex: 0 },
      ],
    });
  });

  it('reports a category the title of the group does not give', () => {
    const buildGroup = (
      title: string,
      category: ChecklistGroup['category'],
    ): ChecklistGroup => ({
      title,
      category,
      checklists: [{ title: 'List', items: [check] }],
    });
    expect(
      findExportLosses(
        buildFile([
          buildGroup('Preflight', 'normal'),
          buildGroup('Emergencies', 'emergency'),
          buildGroup('Systems', 'abnormal'),
          buildGroup('Emergency equipment', 'normal'),
        ]),
        'garminAce',
      ),
    ).toEqual([
      {
        code: 'categoryLeftOut',
        groupIndex: 2,
        category: 'abnormal',
        checklistIndexes: [0],
      },
      {
        code: 'categoryLeftOut',
        groupIndex: 3,
        category: 'normal',
        checklistIndexes: [0],
      },
    ]);
  });

  it('writes ASCII with no ~ but the one that parts a response', async () => {
    const { lines, losses } = await write(
      buildFile([
        {
          title: 'Décollage',
          category: 'normal',
          checklists: [
            {
              title: 'Nº 1',
              items: [
                { type: 'challenge', challenge: 'Oil ~5 qt', response: '½' },
                { type: 'challenge', challenge: 'A~B' },
              ],
            },
          ],
        },
      ]),
    );
    expect(lines.slice(5, 9)).toEqual([
      '<0Decollage',
      '(0No 1',
      'r0Oil ?5 qt~1/2',
      'c0A?B',
    ]);
    const location = { groupIndex: 0, checklistIndex: 0 };
    expect(losses).toEqual([
      {
        code: 'characterReplaced',
        groupIndex: 0,
        replacements: [{ from: 'é', to: 'e' }],
      },
      {
        code: 'characterReplaced',
        ...location,
        replacements: [{ from: 'º', to: 'o' }],
      },
      {
        code: 'characterReplaced',
        ...location,
        itemIndex: 0,
        replacements: [{ from: '½', to: '1/2' }],
      },
      {
        code: 'characterLost',
        ...location,
        itemIndex: 0,
        characters: ['~'],
      },
      {
        code: 'characterLost',
        ...location,
        itemIndex: 1,
        characters: ['~'],
      },
    ]);
  });

  describe('long runs', () => {
    const findRuns = (file: ChecklistFile) =>
      findExportLosses(file, 'garminAce').filter(
        ({ code }) => code === 'longRun',
      );

    it.each([
      [18, undefined],
      [19, ['g3000']],
      [40, ['g3000']],
      [41, ['g1000', 'g3000']],
    ])('finds the displays that blank on %i characters', (length, displays) => {
      const run = 'x'.repeat(length);
      expect(
        findRuns(buildList([{ type: 'text', text: `See ${run} now` }])),
      ).toEqual(
        displays
          ? [
              {
                code: 'longRun',
                groupIndex: 0,
                checklistIndex: 0,
                itemIndex: 0,
                length,
                displays,
              },
            ]
          : [],
      );
    });

    it('measures a challenge and its response apart', () => {
      const part = 'x'.repeat(18);
      expect(
        findRuns(
          buildList([{ type: 'challenge', challenge: part, response: part }]),
        ),
      ).toEqual([]);
    });

    it('measures titles, and writes the run as it is', async () => {
      const run = 'x'.repeat(19);
      const file = buildList([check], run);
      expect(findRuns(file)).toEqual([
        {
          code: 'longRun',
          groupIndex: 0,
          checklistIndex: 0,
          length: 19,
          displays: ['g3000'],
        },
      ]);
      expect((await write(file)).lines).toContain(`(0${run}`);
    });
  });

  it('never wraps a line', async () => {
    const text = 'very '.repeat(60).trim();
    const result = await writeChecklistFile(
      buildList([{ type: 'text', text }]),
      'garminAce',
      { width: 10 },
    );
    expect(result.losses).toEqual([]);
  });
});

describe('readGarminAceFile', () => {
  it('reads the sample back', async () => {
    expect(readGarminAceFile((await write(sample)).bytes, options)).toEqual({
      file: sample,
      problems: [],
      hasErrors: false,
    });
  });

  it('reads every header line', () => {
    const { file } = readGarminAceFile(
      encode('Club checklist', 'Trainer', 'N12345', 'Maker', 'Club', 'END'),
      options,
    );
    expect(file.metadata).toEqual({
      name: 'Club checklist',
      makeAndModel: 'Trainer',
      registration: 'N12345',
      manufacturer: 'Maker',
      copyright: 'Club',
    });
  });

  it('reads every type at every indent, and centered', () => {
    const types = {
      c: { type: 'challenge', challenge: 'A' },
      r: { type: 'challenge', challenge: 'A', response: 'B~C' },
      p: { type: 'text', text: 'A' },
      n: { type: 'note', text: 'A' },
      t: { type: 'title', text: 'A' },
      w: { type: 'warning', text: 'A' },
      a: { type: 'caution', text: 'A' },
    };
    for (const [mark, item] of Object.entries(types)) {
      const text = mark === 'r' ? 'A~B~C' : 'A';
      expect(
        readItems(
          ...['0', '1', '2', '3', '4', 'c', 'C'].map(
            (layout) => mark + layout + text,
          ),
        ),
      ).toEqual({
        items: [
          item,
          { ...item, indent: 1 },
          { ...item, indent: 2 },
          { ...item, indent: 3 },
          { ...item, indent: 4 },
          { ...item, centered: true },
          { ...item, centered: true },
        ],
        problems: [],
        hasErrors: false,
      });
    }
  });

  it('reads the category from the title of the group', () => {
    const { file } = read(
      '<0Preflight',
      '>',
      '<0Non-normal',
      '>',
      '<0Emergency',
      '>',
    );
    expect(file.groups.map(({ category }) => category)).toEqual([
      'normal',
      'abnormal',
      'emergency',
    ]);
  });

  it('reads UTF-8 and Windows-1252', () => {
    expect(readItems('c0Température').items).toEqual([
      { type: 'challenge', challenge: 'Température' },
    ]);
    const utf8 = encode(
      ...header,
      '<0Normal',
      '(0List',
      'c0#',
      ')',
      '>',
      'END',
    );
    const bytes = change(utf8, utf8.indexOf(0x23), 0xb0);
    expect(
      readGarminAceFile(bytes, options).file.groups[0]?.checklists[0]?.items,
    ).toEqual([{ type: 'challenge', challenge: '°' }]);
  });

  it('reads nothing from a file that does not start as one', async () => {
    const { bytes } = await write(sample);
    for (const other of [
      new Uint8Array(),
      bytes.subarray(0, 9),
      change(bytes, 0, 0x50),
      new TextEncoder().encode('LIST Before takeoff\r\nITEM Mixture - RICH'),
    ]) {
      expect(readGarminAceFile(other, options)).toEqual({
        file: buildFile([]),
        problems: [{ code: 'wrongSignature', severity: 'error', line: 1 }],
        hasErrors: true,
      });
    }
  });

  it('reads an unknown revision, with a warning', async () => {
    const { bytes } = await write(sample);
    const { file, problems } = readGarminAceFile(change(bytes, 5, 2), options);
    expect(file).toEqual(sample);
    expect(problems).toContainEqual({
      code: 'unknownRevision',
      severity: 'warning',
      line: 1,
    });
  });

  it('reports a default checklist, even where its bytes are a line end', async () => {
    const { bytes } = await write(sample);
    const { file, problems } = readGarminAceFile(
      change(bytes, 6, 0x0d, 0x0a),
      options,
    );
    expect(file).toEqual(sample);
    expect(problems[0]).toEqual({
      code: 'defaultChecklistLeftOut',
      severity: 'warning',
      line: 1,
    });
  });

  it('reads a file whose checksum is wrong, cut or followed by more, as damaged', async () => {
    const { bytes } = await write(sample);
    const line = 24;
    for (const damaged of [
      change(bytes, bytes.length - 1, (bytes.at(-1) ?? 0) ^ 1),
      bytes.subarray(0, -1),
      bytes.subarray(0, -4),
      Uint8Array.from([...bytes, 0]),
    ]) {
      expect(readGarminAceFile(damaged, options)).toEqual({
        file: sample,
        problems: [{ code: 'checksumMismatch', severity: 'error', line }],
        hasErrors: true,
      });
    }
  });

  it('finds one changed character by the checksum', async () => {
    const { bytes } = await write(sample);
    const { problems } = readGarminAceFile(change(bytes, 60, 0x58), options);
    expect(problems.map(({ code }) => code)).toEqual(['checksumMismatch']);
  });

  it('reads what is there of a file with no end', () => {
    const bytes = encode(...header, '<0Normal', '(0List', 'c0A').subarray(
      0,
      -4,
    );
    expect(readGarminAceFile(bytes, options)).toEqual({
      file: buildList([check]),
      problems: [{ code: 'missingEnd', severity: 'error', line: 9 }],
      hasErrors: true,
    });
  });

  it('never throws, wherever a file is cut, and reports every cut', async () => {
    const { bytes } = await write(sample);
    for (let length = 0; length < bytes.length; length += 1) {
      const { file, hasErrors } = readGarminAceFile(
        bytes.subarray(0, length),
        options,
      );
      expect(hasErrors).toBe(true);
      expect(checklistFileSchema.safeParse(file).success).toBe(true);
    }
  });

  it('leaves out and reports a line that starts as no item does', () => {
    expect(readItems('c0A', 'x0B', 'cxC', 'c', 'END')).toEqual({
      items: [check],
      problems: [10, 11, 12, 13].map((line) => ({
        code: 'unreadableLine',
        severity: 'error',
        line,
      })),
      hasErrors: true,
    });
  });

  it('reads an indent over the deepest as the deepest', () => {
    expect(readItems('c5A')).toEqual({
      items: [{ ...check, indent: 4 }],
      problems: [{ code: 'indentTooDeep', severity: 'warning', line: 9 }],
      hasErrors: false,
    });
  });

  it('reads an item with no text as a blank, and a response alone as a challenge', () => {
    expect(readItems('n1', 'r0~', 'r0~RICH', 'r0Mixture~', 'r0Flaps')).toEqual({
      items: [
        { type: 'blank' },
        { type: 'blank' },
        { type: 'challenge', challenge: 'RICH' },
        { type: 'challenge', challenge: 'Mixture' },
        { type: 'challenge', challenge: 'Flaps' },
      ],
      problems: [9, 10, 11].map((line) => ({
        code: 'missingText',
        severity: 'warning',
        line,
      })),
      hasErrors: false,
    });
  });

  it('leaves out a checklist with no title, with its items', () => {
    const { file, problems } = read('<0Normal', '(0', 'c0A', '', ')', '>');
    expect(file.groups[0]?.checklists).toEqual([]);
    expect(problems).toEqual([
      { code: 'missingText', severity: 'error', line: 8 },
      { code: 'lineOutsideChecklist', severity: 'error', line: 9 },
    ]);
  });

  it('names a group with no title, and one for a checklist in no group', () => {
    const list = { title: 'List', items: [check] };
    const { file, problems, hasErrors } = read(
      '<0',
      '(0List',
      'c0A',
      ')',
      '>',
      '(0List',
      'c0A',
      ')',
    );
    expect(file.groups).toEqual([
      { title: 'Normal procedures', category: 'normal', checklists: [list] },
      { title: 'Normal procedures', category: 'normal', checklists: [list] },
    ]);
    expect(problems).toEqual([
      { code: 'missingGroupTitle', severity: 'warning', line: 7 },
      { code: 'missingGroupTitle', severity: 'warning', line: 12 },
    ]);
    expect(hasErrors).toBe(false);
  });
});

describe('seeded garminAce files', () => {
  let seed = 1;
  const random = (count: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % count;
  };
  const pick = <T>(choices: readonly T[]): T =>
    choices[random(choices.length)] as T;

  // Pieces that look like the parts of the file.
  const words = [
    'Mixture',
    'RICH',
    'END',
    '<0',
    '(0',
    ')',
    '>',
    'c0',
    'r4',
    '\\',
    '|',
    ',',
    '....',
    '-',
    '?',
  ];
  const buildLine = () =>
    Array.from({ length: 1 + random(4) }, () => pick(words)).join(' ');

  function buildItem(): ChecklistItem {
    const type = pick([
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
    const layout = pick([
      {},
      { indent: 1 + random(4) },
      { centered: true as const },
    ]);
    return type === 'challenge'
      ? {
          type,
          challenge: buildLine(),
          ...(random(3) > 0 && { response: buildLine() }),
          ...layout,
        }
      : { type, text: buildLine(), ...layout };
  }

  it('come back equal, with no loss and no problem', async () => {
    for (let run = 0; run < 1000; run += 1) {
      const file = buildFile(
        Array.from({ length: 1 + random(3) }, () => {
          const category = pick(['normal', 'abnormal', 'emergency'] as const);
          return {
            title:
              category === 'normal'
                ? buildLine()
                : `${buildLine()} ${category}`,
            category,
            checklists: Array.from({ length: 1 + random(3) }, () => ({
              title: buildLine(),
              items: [
                ...Array.from({ length: random(6) }, buildItem),
                check,
                ...Array.from({ length: random(3) }, buildItem),
              ],
            })),
          };
        }),
        {
          ...(random(2) > 0 && { name: buildLine() }),
          ...(random(2) > 0 && { makeAndModel: buildLine() }),
          ...(random(2) > 0 && { registration: buildLine() }),
          ...(random(2) > 0 && { manufacturer: buildLine() }),
          ...(random(2) > 0 && { copyright: buildLine() }),
        },
      );
      const { bytes, losses } = await write(file);
      expect(losses).toEqual([]);
      expect(readGarminAceFile(bytes, options)).toEqual({
        file,
        problems: [],
        hasErrors: false,
      });
    }
  });
});
