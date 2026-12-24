import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  type Checklist,
  type ChecklistFile,
  type ChecklistFormatId,
  type ChecklistGroup,
  type ChecklistItem,
  type WriteOptions,
  type WrittenChecklistFile,
  checklistFormatIdSchema,
  checklistMetadataSchema,
  findExportLosses,
  listFormats,
  parseChecklistText,
  writeChecklistFile,
  writeOptionsSchema,
} from '@/checklists.js';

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

function buildFile(...groups: ChecklistGroup[]): ChecklistFile {
  return { formatVersion: 1, metadata: {}, groups };
}

/** A file with one normal checklist. */
function buildList(items: ChecklistItem[], title = 'List'): ChecklistFile {
  return buildFile({
    title: 'Normal',
    category: 'normal',
    checklists: [{ title, items }],
  });
}

async function write(
  file: ChecklistFile,
  formatId: ChecklistFormatId,
  options?: WriteOptions,
) {
  const result = await writeChecklistFile(file, formatId, options);
  if (result.status !== 'written') {
    throw new Error(result.status);
  }
  expect(result.losses).toEqual(findExportLosses(file, formatId, options));
  return { ...result, text: new TextDecoder().decode(result.bytes) };
}

/** The lines written for the items of one checklist, without what stands in front of them. */
async function writeItems(
  items: ChecklistItem[],
  formatId: ChecklistFormatId = 'dynonSkyview',
  options?: WriteOptions,
) {
  const { text } = await write(buildList(items), formatId, options);
  return text
    .split('\r\n')
    .slice(1, -1)
    .map((line) => line.replace(/^(?:CHKLST0\.LINE\d+, ?|ITEM )/, ''));
}

function findCodes(
  file: ChecklistFile,
  formatId: ChecklistFormatId = 'dynonSkyview',
  options?: WriteOptions,
) {
  return findExportLosses(file, formatId, options).map(({ code }) => code);
}

describe('listFormats', () => {
  it('lists every format once', () => {
    expect(listFormats().map(({ id }) => id)).toEqual(
      checklistFormatIdSchema.options,
    );
  });

  it('tells the apps on an electronic flight bag from the displays in the aircraft', () => {
    expect(
      listFormats()
        .filter(({ destination }) => destination === 'efb')
        .map(({ id }) => id),
    ).toEqual(['garminPilot', 'foreflight']);
  });

  it('has the file names and line lengths of the manuals', () => {
    expect(
      listFormats().map(({ fileName, widths }) => [fileName, widths]),
    ).toEqual([
      ['CHECKLIST.txt', [31, 40]],
      ['CHKLST.AFD', [96]],
      ['CHECKLIST.txt', []],
      ['chklist.ace', []],
      ['checklists.gplt', []],
      ['checklists.fmd', []],
    ]);
  });

  it('reports each metadata field a format does not carry, and no other', () => {
    const metadata = {
      name: 'Club checklist',
      makeAndModel: 'Trainer',
      registration: 'N12345',
      description: 'Revision 2',
      manufacturer: 'Maker',
      copyright: 'Club',
    };
    for (const { id, metadataFields } of listFormats()) {
      const leftOut = findExportLosses({ ...buildFile(), metadata }, id);
      expect(leftOut).toEqual(
        checklistMetadataSchema
          .keyof()
          .options.filter((field) => !metadataFields.includes(field))
          .map((field) => ({ code: 'metadataLeftOut', field })),
      );
    }
  });

  it('reports each memory item, since no format marks one', () => {
    const file = buildList([
      {
        type: 'challenge',
        challenge: 'Mixture',
        response: 'IDLE',
        memory: true,
      },
      { type: 'challenge', challenge: 'Fuel', response: 'OFF' },
    ]);
    for (const { id, carriesMemory } of listFormats()) {
      expect(carriesMemory).toBe(false);
      expect(
        findExportLosses(file, id).filter(
          ({ code }) => code === 'memoryLeftOut',
        ),
      ).toEqual([
        {
          code: 'memoryLeftOut',
          groupIndex: 0,
          checklistIndex: 0,
          itemIndex: 0,
        },
      ]);
    }
  });

  it('reports no id, version or origin, which no format carries', () => {
    const items: ChecklistItem[] = [
      { type: 'challenge', challenge: 'Mixture', response: 'RICH' },
    ];
    const plain = buildList(items);
    const shared: ChecklistFile = {
      ...plain,
      id: 'club',
      groups: plain.groups.map((group) => ({
        ...group,
        checklists: group.checklists.map((checklist) => ({
          ...checklist,
          id: 'list',
          version: 2,
          origin: {
            libraryId: 'base',
            entryId: 'list',
            version: 1,
            title: 'List',
            items: [],
          },
        })),
      })),
    };
    for (const { id } of listFormats()) {
      expect(findExportLosses(shared, id)).toEqual(findExportLosses(plain, id));
    }
  });

  it('gives each file name its extension', () => {
    for (const { fileName, extension } of listFormats()) {
      expect(fileName.endsWith(extension)).toBe(true);
    }
  });
});

describe('writeOptionsSchema', () => {
  it('rejects a misspelled key and a width under 1', () => {
    expect(writeOptionsSchema.safeParse({ widht: 31 }).success).toBe(false);
    expect(writeOptionsSchema.safeParse({ width: 0 }).success).toBe(false);
    expect(writeOptionsSchema.safeParse({ width: 31 }).success).toBe(true);
  });
});

describe('writeChecklistFile', () => {
  it('writes the sample for dynonSkyview', async () => {
    const { text, fileName } = await write(sample, 'dynonSkyview');
    expect(fileName).toBe('CHECKLIST.txt');
    expect(text.split('\r\n')).toEqual([
      'CHKLST0.TITLE, Before takeoff',
      'CHKLST0.LINE1, Mixture - RICH',
      'CHKLST0.LINE2, Carburetor Heat - COLD',
      'CHKLST0.LINE3,   NOTE: Check the placard.',
      'CHKLST0.LINE4,',
      'CHKLST0.LINE5, Takeoff briefing',
      '',
      'CHKLST1.TITLE, Emergency: Electrical fire',
      'CHKLST1.LINE1, WARNING: Land as soon as',
      'CHKLST1.LINE2,   possible.',
      'CHKLST1.LINE3, Battery Switch - OFF',
      'CHKLST1.LINE4, Generator - OFF',
      '',
    ]);
  });

  it('writes the sample for afs', async () => {
    const { text, fileName } = await write(sample, 'afs');
    expect(fileName).toBe('CHKLST.AFD');
    expect(text).toContain(
      'CHKLST1.LINE1, WARNING: Land as soon as possible.\r\n',
    );
  });

  it('writes the sample for grt', async () => {
    const { text, fileName } = await write(sample, 'grt');
    expect(fileName).toBe('CHECKLIST.txt');
    expect(text.split('\r\n')).toEqual([
      'LIST Before takeoff',
      'ITEM Mixture - RICH',
      'ITEM Carburetor Heat - COLD',
      'ITEM   NOTE: Check the placard.',
      'ITEM Takeoff briefing',
      '',
      'LIST Emergency: Electrical fire',
      'ITEM WARNING: Land as soon as possible.',
      'ITEM Battery Switch - OFF',
      'ITEM Generator - OFF',
      '',
    ]);
  });

  it('starts a grt checklist with CHECKLIST when asked', async () => {
    const { text } = await write(sample, 'grt', { grtKeyword: 'CHECKLIST' });
    expect(text.startsWith('CHECKLIST Before takeoff\r\n')).toBe(true);
    expect(text).not.toMatch(/^LIST/m);
  });

  it('finds every loss of the sample, in order', () => {
    expect(findExportLosses(sample, 'dynonSkyview')).toEqual([
      { code: 'metadataLeftOut', field: 'makeAndModel' },
      { code: 'metadataLeftOut', field: 'registration' },
      { code: 'groupTitleLeftOut', groupIndex: 0, checklistIndexes: [0] },
      {
        code: 'itemTypeSpelledOut',
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 2,
        type: 'note',
      },
      {
        code: 'indentSpelledOut',
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 2,
        indent: 1,
      },
      { code: 'groupTitleJoined', groupIndex: 1, checklistIndexes: [0] },
      {
        code: 'itemTypeSpelledOut',
        groupIndex: 1,
        checklistIndex: 0,
        itemIndex: 0,
        type: 'warning',
      },
      {
        code: 'lineWrapped',
        groupIndex: 1,
        checklistIndex: 0,
        itemIndex: 0,
        lineCount: 2,
      },
    ]);
  });

  it('makes no file when there is nothing to show', async () => {
    for (const formatId of checklistFormatIdSchema.options) {
      await expect(writeChecklistFile(buildFile(), formatId)).resolves.toEqual({
        status: 'nothingToWrite',
        losses: [],
      });
    }
    expect((await writeChecklistFile(buildList([]), 'grt')).status).toBe(
      'nothingToWrite',
    );
  });

  it('gives bytes a file to download can be made from, in every format', async () => {
    expectTypeOf<WrittenChecklistFile['bytes']>().toEqualTypeOf<
      Uint8Array<ArrayBuffer>
    >();
    for (const formatId of checklistFormatIdSchema.options) {
      const written = await writeChecklistFile(sample, formatId);
      if (written.status !== 'written') {
        throw new Error(formatId);
      }
      const download = new Blob([written.bytes], {
        type: 'application/octet-stream',
      });
      expect(new Uint8Array(await download.arrayBuffer())).toEqual(
        written.bytes,
      );
    }
  });

  describe('items', () => {
    it('spells out each type', async () => {
      const items: ChecklistItem[] = [
        { type: 'title', text: 'Run-up' },
        { type: 'text', text: 'On the holding point' },
        { type: 'caution', text: 'Prop wash.' },
        { type: 'challenge', challenge: 'Briefing', centered: true },
      ];
      expect(await writeItems(items)).toEqual([
        '* Run-up *',
        'On the holding point',
        'CAUTION: Prop wash.',
        'Briefing',
      ]);
      expect(findCodes(buildList(items)).slice(1)).toEqual([
        'itemTypeSpelledOut',
        'itemTypeLeftOut',
        'itemTypeSpelledOut',
        'centeringLeftOut',
      ]);
    });

    it('puts a response that does not fit on a line of its own', async () => {
      expect(
        await writeItems([
          {
            type: 'challenge',
            challenge: 'Electric fuel boost pump',
            response: 'CHECK PRESSURE',
          },
        ]),
      ).toEqual(['Electric fuel boost pump -', '  CHECK PRESSURE']);
    });

    it('keeps the dash beside the last word of the challenge', async () => {
      expect(
        await writeItems([
          {
            type: 'challenge',
            challenge: 'Alternate static source knob to',
            response: 'OFF',
          },
        ]),
      ).toEqual(['Alternate static source knob', '  to -', '  OFF']);
    });

    it('wraps the deepest item no deeper', async () => {
      expect(
        await writeItems([
          { type: 'text', text: 'Advise passengers and crew', indent: 4 },
        ]),
      ).toEqual(['        Advise passengers and', '        crew']);
    });

    it('leaves a blank out of a grt file only', () => {
      const file = buildList([
        { type: 'challenge', challenge: 'A' },
        { type: 'blank' },
        { type: 'challenge', challenge: 'B' },
      ]);
      expect(findCodes(file)).not.toContain('blankLeftOut');
      expect(findCodes(file, 'afs')).not.toContain('blankLeftOut');
      expect(findCodes(file, 'grt')).toContain('blankLeftOut');
    });
  });

  describe('widths', () => {
    const buildChallenge = (length: number): ChecklistItem[] => [
      { type: 'challenge', challenge: 'x'.repeat(length) },
    ];

    it.each([
      [undefined, 31],
      [31, 31],
      [40, 40],
      [99, 40],
    ])('wraps dynonSkyview, given %s, over %i', async (width, limit) => {
      const options = width === undefined ? {} : { width };
      expect(
        await writeItems(buildChallenge(limit), 'dynonSkyview', options),
      ).toHaveLength(1);
      expect(
        await writeItems(buildChallenge(limit + 1), 'dynonSkyview', options),
      ).toHaveLength(2);
    });

    it('counts the whole line in the 96 characters of afs', async () => {
      const room = 96 - 'CHKLST0.LINE1, '.length;
      expect(await writeItems(buildChallenge(room), 'afs')).toHaveLength(1);
      expect(await writeItems(buildChallenge(room + 1), 'afs')).toHaveLength(2);
    });

    it('leaves room for a longer line number in afs', async () => {
      const items: ChecklistItem[] = [
        ...Array.from({ length: 8 }, (): ChecklistItem => ({ type: 'blank' })),
        ...buildChallenge(81 + 79),
      ];
      const { text } = await write(buildList(items), 'afs');
      for (const line of text.split('\r\n')) {
        expect(line.length).toBeLessThanOrEqual(96);
      }
    });

    it('wraps grt only to a width it is given', async () => {
      expect(await writeItems(buildChallenge(300), 'grt')).toHaveLength(1);
      expect(
        await writeItems(buildChallenge(50), 'grt', { width: 49 }),
      ).toHaveLength(2);
    });

    it('writes a title over the width whole and reports it', async () => {
      const file = buildList(buildChallenge(1), 'x'.repeat(32));
      const { text, losses } = await write(file, 'dynonSkyview');
      expect(text).toContain(`CHKLST0.TITLE, ${'x'.repeat(32)}\r\n`);
      expect(losses).toContainEqual({
        code: 'titleOverWidth',
        groupIndex: 0,
        checklistIndex: 0,
        length: 32,
        width: 31,
      });
      expect(findCodes(file, 'dynonSkyview', { width: 40 })).not.toContain(
        'titleOverWidth',
      );
    });
  });

  describe('characters', () => {
    it('keeps what dynonSkyview shows and replaces what it does not', async () => {
      expect(
        await writeItems([
          { type: 'challenge', challenge: 'OAT 5° ½ – “A”' },
          { type: 'challenge', challenge: 'L|R é µ' },
        ]),
      ).toEqual(['OAT 5° ½ – “A”', 'L/R e u']);
    });

    it('writes no comma in an afs text', async () => {
      const file = buildList(
        [{ type: 'challenge', challenge: 'Lights, belts', response: '3,000' }],
        'Taxi, run-up',
      );
      const { text, losses } = await write(file, 'afs');
      expect(text).toBe(
        'CHKLST0.TITLE, Taxi; run-up\r\nCHKLST0.LINE1, Lights; belts - 3 000\r\n',
      );
      expect(losses).toContainEqual({
        code: 'characterReplaced',
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 0,
        replacements: [
          { from: ',', to: ';' },
          { from: ',', to: ' ' },
        ],
      });
    });

    it('reports a character with no equivalent', async () => {
      const file = buildList([{ type: 'challenge', challenge: 'خ' }]);
      const { losses } = await write(file, 'grt');
      expect(losses).toContainEqual({
        code: 'characterLost',
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 0,
        characters: ['خ'],
      });
    });
  });

  describe('groups', () => {
    const item: ChecklistItem = { type: 'challenge', challenge: 'A' };
    const buildChecklists = (...titles: string[]): Checklist[] =>
      titles.map((title) => ({ title, items: [item] }));

    it('leaves the group out of a title that names its category', async () => {
      const file = buildFile({
        title: 'Emergency',
        category: 'emergency',
        checklists: buildChecklists('Emergency landing', 'Fire'),
      });
      const { text, losses } = await write(file, 'grt');
      expect(text.match(/^LIST .*(?=\r)/gm)).toEqual([
        'LIST Emergency landing',
        'LIST Emergency: Fire',
      ]);
      expect(losses).toEqual([
        { code: 'groupTitleLeftOut', groupIndex: 0, checklistIndexes: [0] },
        { code: 'groupTitleJoined', groupIndex: 0, checklistIndexes: [1] },
      ]);
    });

    it('reports a category no title names', () => {
      const file = buildFile({
        title: 'Systems',
        category: 'abnormal',
        checklists: buildChecklists('Flaps'),
      });
      expect(findExportLosses(file, 'grt')).toContainEqual({
        code: 'categoryLeftOut',
        groupIndex: 0,
        category: 'abnormal',
        checklistIndexes: [0],
      });
    });

    it('reports an empty group, and an empty checklist where it is left out', async () => {
      const file = buildFile(
        { title: 'Ground', category: 'normal', checklists: [] },
        {
          title: 'Normal',
          category: 'normal',
          checklists: [{ title: 'Rev. 2', items: [] }, ...buildChecklists('B')],
        },
      );
      expect(findExportLosses(file, 'grt')).toEqual([
        { code: 'emptyGroupLeftOut', groupIndex: 0 },
        { code: 'groupTitleLeftOut', groupIndex: 1, checklistIndexes: [0, 1] },
        { code: 'emptyChecklistLeftOut', groupIndex: 1, checklistIndex: 0 },
      ]);
      expect((await write(file, 'dynonSkyview')).text).toBe(
        'CHKLST0.TITLE, Rev. 2\r\n\r\nCHKLST1.TITLE, B\r\nCHKLST1.LINE1, A\r\n',
      );
      expect((await write(file, 'afs')).text).toBe(
        'CHKLST0.TITLE, Rev. 2\r\nCHKLST0.LINE1,\r\n\r\nCHKLST1.TITLE, B\r\nCHKLST1.LINE1, A\r\n',
      );
    });

    it('reports the sixth afs checklist when it is not an emergency one', () => {
      const normal: ChecklistGroup = {
        title: 'Normal',
        category: 'normal',
        checklists: buildChecklists('1', '2', '3', '4', '5'),
      };
      const emergency: ChecklistGroup = {
        title: 'Emergency',
        category: 'emergency',
        checklists: buildChecklists('Fire'),
      };
      const sixth = { ...normal, checklists: buildChecklists('6') };
      const findPageLoss = (
        file: ChecklistFile,
        formatId: ChecklistFormatId = 'afs',
      ) =>
        findExportLosses(file, formatId).filter(
          ({ code }) => code === 'emergencyNotOnPage6',
        );
      expect(findPageLoss(buildFile(normal, emergency))).toEqual([]);
      expect(findPageLoss(buildFile(normal, sixth, emergency))).toEqual([
        { code: 'emergencyNotOnPage6', groupIndex: 1, checklistIndex: 0 },
      ]);
      expect(findPageLoss(buildFile(normal))).toEqual([
        { code: 'emergencyNotOnPage6' },
      ]);
      expect(findPageLoss(buildFile(normal), 'grt')).toEqual([]);
    });
  });
});
