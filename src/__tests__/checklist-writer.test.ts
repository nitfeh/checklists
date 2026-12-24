import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  Category,
  type Checklist,
  type ChecklistFile,
  type ChecklistGroup,
  type ChecklistItem,
  Destination,
  Format,
  GrtKeyword,
  ItemType,
  Language,
  LossCode,
  type WriteOptions,
  WriteStatus,
  type WrittenChecklistFile,
  checklistMetadataSchema,
  findExportLosses,
  formatSchema,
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
    category: Category.Normal,
    checklists: [{ title, items }],
  });
}

async function write(
  file: ChecklistFile,
  formatId: Format,
  options?: WriteOptions,
) {
  const result = await writeChecklistFile(file, formatId, options);
  if (result.status !== WriteStatus.Written) {
    throw new Error(result.status);
  }
  expect(result.losses).toEqual(findExportLosses(file, formatId, options));
  return { ...result, text: new TextDecoder().decode(result.bytes) };
}

/** The lines written for the items of one checklist, without what stands in front of them. */
async function writeItems(
  items: ChecklistItem[],
  formatId: Format = Format.DynonSkyview,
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
  formatId: Format = Format.DynonSkyview,
  options?: WriteOptions,
) {
  return findExportLosses(file, formatId, options).map(({ code }) => code);
}

describe('listFormats', () => {
  it('lists every format once', () => {
    expect(listFormats().map(({ id }) => id)).toEqual(formatSchema.options);
  });

  it('tells the apps on an electronic flight bag from the displays in the aircraft', () => {
    expect(
      listFormats()
        .filter(({ destination }) => destination === Destination.Efb)
        .map(({ id }) => id),
    ).toEqual([Format.GarminPilot, Format.Foreflight]);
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
          .map((field) => ({ code: LossCode.MetadataLeftOut, field })),
      );
    }
  });

  it('reports each memory item, since no format marks one', () => {
    const file = buildList([
      {
        type: ItemType.Challenge,
        challenge: 'Mixture',
        response: 'IDLE',
        memory: true,
      },
      { type: ItemType.Challenge, challenge: 'Fuel', response: 'OFF' },
    ]);
    for (const { id, carriesMemory } of listFormats()) {
      expect(carriesMemory).toBe(false);
      expect(
        findExportLosses(file, id).filter(
          ({ code }) => code === LossCode.MemoryLeftOut,
        ),
      ).toEqual([
        {
          code: LossCode.MemoryLeftOut,
          groupIndex: 0,
          checklistIndex: 0,
          itemIndex: 0,
        },
      ]);
    }
  });

  it('reports no id, version or origin, which no format carries', () => {
    const items: ChecklistItem[] = [
      { type: ItemType.Challenge, challenge: 'Mixture', response: 'RICH' },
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

  it('takes a language the engine writes, and no other', () => {
    expect(
      writeOptionsSchema.safeParse({ language: Language.Arabic }).success,
    ).toBe(true);
    expect(writeOptionsSchema.safeParse({ language: 'fr' }).success).toBe(
      false,
    );
  });
});

describe('writeChecklistFile', () => {
  it('writes the sample for dynonSkyview', async () => {
    const { text, fileName } = await write(sample, Format.DynonSkyview);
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
    const { text, fileName } = await write(sample, Format.Afs);
    expect(fileName).toBe('CHKLST.AFD');
    expect(text).toContain(
      'CHKLST1.LINE1, WARNING: Land as soon as possible.\r\n',
    );
  });

  it('writes the sample for grt', async () => {
    const { text, fileName } = await write(sample, Format.Grt);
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
    const { text } = await write(sample, Format.Grt, {
      grtKeyword: GrtKeyword.Checklist,
    });
    expect(text.startsWith('CHECKLIST Before takeoff\r\n')).toBe(true);
    expect(text).not.toMatch(/^LIST/m);
  });

  it('finds every loss of the sample, in order', () => {
    expect(findExportLosses(sample, Format.DynonSkyview)).toEqual([
      { code: LossCode.MetadataLeftOut, field: 'makeAndModel' },
      { code: LossCode.MetadataLeftOut, field: 'registration' },
      {
        code: LossCode.GroupTitleLeftOut,
        groupIndex: 0,
        checklistIndexes: [0],
      },
      {
        code: LossCode.ItemTypeSpelledOut,
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 2,
        type: ItemType.Note,
      },
      {
        code: LossCode.IndentSpelledOut,
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 2,
        indent: 1,
      },
      { code: LossCode.GroupTitleJoined, groupIndex: 1, checklistIndexes: [0] },
      {
        code: LossCode.ItemTypeSpelledOut,
        groupIndex: 1,
        checklistIndex: 0,
        itemIndex: 0,
        type: ItemType.Warning,
      },
      {
        code: LossCode.LineWrapped,
        groupIndex: 1,
        checklistIndex: 0,
        itemIndex: 0,
        lineCount: 2,
      },
    ]);
  });

  it('makes no file when there is nothing to show', async () => {
    for (const formatId of formatSchema.options) {
      await expect(writeChecklistFile(buildFile(), formatId)).resolves.toEqual({
        status: WriteStatus.NothingToWrite,
        losses: [],
      });
    }
    expect((await writeChecklistFile(buildList([]), Format.Grt)).status).toBe(
      WriteStatus.NothingToWrite,
    );
  });

  it('gives bytes a file to download can be made from, in every format', async () => {
    expectTypeOf<WrittenChecklistFile['bytes']>().toEqualTypeOf<
      Uint8Array<ArrayBuffer>
    >();
    for (const formatId of formatSchema.options) {
      const written = await writeChecklistFile(sample, formatId);
      if (written.status !== WriteStatus.Written) {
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
        { type: ItemType.Title, text: 'Run-up' },
        { type: ItemType.Text, text: 'On the holding point' },
        { type: ItemType.Caution, text: 'Prop wash.' },
        { type: ItemType.Challenge, challenge: 'Briefing', centered: true },
      ];
      expect(await writeItems(items)).toEqual([
        '* Run-up *',
        'On the holding point',
        'CAUTION: Prop wash.',
        'Briefing',
      ]);
      expect(findCodes(buildList(items)).slice(1)).toEqual([
        LossCode.ItemTypeSpelledOut,
        LossCode.ItemTypeLeftOut,
        LossCode.ItemTypeSpelledOut,
        LossCode.CenteringLeftOut,
      ]);
    });

    it.each([Format.DynonSkyview, Format.Afs, Format.Grt])(
      'spells out a type for %s in the language of the file, or the one given',
      async (formatId) => {
        const warning: ChecklistItem = {
          type: ItemType.Warning,
          text: 'Prop wash.',
        };
        expect(await writeItems([warning], formatId)).toEqual([
          'WARNING: Prop wash.',
        ]);
        await expect(
          writeChecklistFile(buildList([warning]), formatId, {
            language: Language.Arabic,
          }),
        ).resolves.toMatchObject({ status: WriteStatus.NotShown });

        const file: ChecklistFile = {
          ...buildList([warning]),
          metadata: { description: 'قوائم النادي للتدريب على الطيران' },
        };
        expect(findExportLosses(file, formatId)).toContainEqual({
          code: LossCode.LettersNotShown,
          groupIndex: 0,
          checklistIndex: 0,
          itemIndex: 0,
        });
        expect(
          findCodes(file, formatId, { language: Language.English }),
        ).not.toContain(LossCode.LettersNotShown);
      },
    );

    it('puts a response that does not fit on a line of its own', async () => {
      expect(
        await writeItems([
          {
            type: ItemType.Challenge,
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
            type: ItemType.Challenge,
            challenge: 'Alternate static source knob to',
            response: 'OFF',
          },
        ]),
      ).toEqual(['Alternate static source knob', '  to -', '  OFF']);
    });

    it('wraps the deepest item no deeper', async () => {
      expect(
        await writeItems([
          {
            type: ItemType.Text,
            text: 'Advise passengers and crew',
            indent: 4,
          },
        ]),
      ).toEqual(['        Advise passengers and', '        crew']);
    });

    it('leaves a blank out of a grt file only', () => {
      const file = buildList([
        { type: ItemType.Challenge, challenge: 'A' },
        { type: ItemType.Blank },
        { type: ItemType.Challenge, challenge: 'B' },
      ]);
      expect(findCodes(file)).not.toContain(LossCode.BlankLeftOut);
      expect(findCodes(file, Format.Afs)).not.toContain(LossCode.BlankLeftOut);
      expect(findCodes(file, Format.Grt)).toContain(LossCode.BlankLeftOut);
    });
  });

  describe('widths', () => {
    const buildChallenge = (length: number): ChecklistItem[] => [
      { type: ItemType.Challenge, challenge: 'x'.repeat(length) },
    ];

    it.each([
      [undefined, 31],
      [31, 31],
      [40, 40],
      [99, 40],
    ])('wraps dynonSkyview, given %s, over %i', async (width, limit) => {
      const options = width === undefined ? {} : { width };
      expect(
        await writeItems(buildChallenge(limit), Format.DynonSkyview, options),
      ).toHaveLength(1);
      expect(
        await writeItems(
          buildChallenge(limit + 1),
          Format.DynonSkyview,
          options,
        ),
      ).toHaveLength(2);
    });

    it('counts the whole line in the 96 characters of afs', async () => {
      const room = 96 - 'CHKLST0.LINE1, '.length;
      expect(await writeItems(buildChallenge(room), Format.Afs)).toHaveLength(
        1,
      );
      expect(
        await writeItems(buildChallenge(room + 1), Format.Afs),
      ).toHaveLength(2);
    });

    it('leaves room for a longer line number in afs', async () => {
      const items: ChecklistItem[] = [
        ...Array.from({ length: 8 }, (): ChecklistItem => ({
          type: ItemType.Blank,
        })),
        ...buildChallenge(81 + 79),
      ];
      const { text } = await write(buildList(items), Format.Afs);
      for (const line of text.split('\r\n')) {
        expect(line.length).toBeLessThanOrEqual(96);
      }
    });

    it('wraps grt only to a width it is given', async () => {
      expect(await writeItems(buildChallenge(300), Format.Grt)).toHaveLength(1);
      expect(
        await writeItems(buildChallenge(50), Format.Grt, { width: 49 }),
      ).toHaveLength(2);
    });

    it('writes a title over the width whole and reports it', async () => {
      const file = buildList(buildChallenge(1), 'x'.repeat(32));
      const { text, losses } = await write(file, Format.DynonSkyview);
      expect(text).toContain(`CHKLST0.TITLE, ${'x'.repeat(32)}\r\n`);
      expect(losses).toContainEqual({
        code: LossCode.TitleOverWidth,
        groupIndex: 0,
        checklistIndex: 0,
        length: 32,
        width: 31,
      });
      expect(findCodes(file, Format.DynonSkyview, { width: 40 })).not.toContain(
        LossCode.TitleOverWidth,
      );
    });
  });

  describe('characters', () => {
    it('keeps what dynonSkyview shows and replaces what it does not', async () => {
      expect(
        await writeItems([
          { type: ItemType.Challenge, challenge: 'OAT 5° ½ – “A”' },
          { type: ItemType.Challenge, challenge: 'L|R é µ' },
        ]),
      ).toEqual(['OAT 5° ½ – “A”', 'L/R e u']);
    });

    it('writes no comma in an afs text', async () => {
      const file = buildList(
        [
          {
            type: ItemType.Challenge,
            challenge: 'Lights, belts',
            response: '3,000',
          },
        ],
        'Taxi, run-up',
      );
      const { text, losses } = await write(file, Format.Afs);
      expect(text).toBe(
        'CHKLST0.TITLE, Taxi; run-up\r\nCHKLST0.LINE1, Lights; belts - 3 000\r\n',
      );
      expect(losses).toContainEqual({
        code: LossCode.CharacterReplaced,
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 0,
        replacements: [
          { from: ',', to: ';' },
          { from: ',', to: ' ' },
        ],
      });
    });

    it.each([
      [Format.DynonSkyview, '3,000 - 2.5'],
      [Format.Afs, '3 000 - 2.5'],
      [Format.Grt, '3,000 - 2.5'],
    ])('writes Arabic numbers in ASCII for %s', async (formatId, line) => {
      const items: ChecklistItem[] = [
        { type: ItemType.Challenge, challenge: '٣٬٠٠٠', response: '٢٫٥' },
      ];
      expect(await writeItems(items, formatId)).toEqual([line]);
      expect(findCodes(buildList(items), formatId)).toContain(
        LossCode.CharacterReplaced,
      );
      expect(findCodes(buildList(items), formatId)).not.toContain(
        LossCode.CharacterLost,
      );
    });

    it('writes ? for a symbol with no equivalent and reports it', async () => {
      const file = buildList([{ type: ItemType.Challenge, challenge: 'A ✈' }]);
      const { text, losses } = await write(file, Format.Grt);
      expect(text).toBe('LIST List\r\nITEM A ?\r\n');
      expect(losses).toContainEqual({
        code: LossCode.CharacterLost,
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 0,
        characters: ['✈'],
      });
    });

    it('writes a direction mark as nothing, with no loss', async () => {
      const buildMarked = (mark: string) =>
        buildList([
          {
            type: ItemType.Challenge,
            challenge: `${mark}Fuel`,
            response: 'ON',
          },
        ]);
      const marked = await write(buildMarked('\u200F'), Format.DynonSkyview);
      const plain = await write(buildMarked(''), Format.DynonSkyview);
      expect(marked).toEqual(plain);
    });
  });

  describe('letters a display does not show', () => {
    const displays = [Format.DynonSkyview, Format.Afs, Format.Grt] as const;
    const apps = [Format.GarminPilot, Format.Foreflight] as const;
    const fuel: ChecklistItem = {
      type: ItemType.Challenge,
      challenge: 'Fuel',
      response: 'ON',
    };
    const battery: ChecklistItem = {
      type: ItemType.Challenge,
      challenge: 'البطارية، ✈',
      response: 'مغلق ٣٠',
    };
    const findLetterLosses = (file: ChecklistFile, formatId: Format) =>
      findExportLosses(file, formatId).filter(
        ({ code }) => code === LossCode.LettersNotShown,
      );

    it.each(displays)(
      'makes no %s file for one unreadable line, and reports the line once',
      async (formatId) => {
        const file = buildList([fuel, battery]);
        const result = await writeChecklistFile(file, formatId);
        const losses = findExportLosses(file, formatId);
        expect(result).toEqual({ status: WriteStatus.NotShown, losses });
        expect(
          losses.filter((loss) => 'itemIndex' in loss && loss.itemIndex === 1),
        ).toEqual([
          {
            code: LossCode.LettersNotShown,
            groupIndex: 0,
            checklistIndex: 0,
            itemIndex: 1,
          },
        ]);
      },
    );

    it.each(displays)(
      'makes no %s file for an unreadable title',
      async (formatId) => {
        const plain = buildList([fuel], 'قبل الإقلاع');
        const joined = buildFile({
          title: 'الطوارئ',
          category: Category.Emergency,
          checklists: [{ title: 'Fire', items: [fuel] }],
        });
        for (const file of [plain, joined]) {
          expect((await writeChecklistFile(file, formatId)).status).toBe(
            WriteStatus.NotShown,
          );
          expect(findLetterLosses(file, formatId)).toEqual([
            {
              code: LossCode.LettersNotShown,
              groupIndex: 0,
              checklistIndex: 0,
            },
          ]);
        }
      },
    );

    it.each(['خ', 'Δp', '开', '❶'])(
      'takes %s for letters or digits of any script',
      async (challenge) => {
        const file = buildList([{ type: ItemType.Challenge, challenge }]);
        expect((await writeChecklistFile(file, Format.Grt)).status).toBe(
          WriteStatus.NotShown,
        );
      },
    );

    it('writes a file whose unreadable texts are not in it', async () => {
      const file: ChecklistFile = {
        ...buildFile({
          title: 'عادي',
          category: Category.Normal,
          checklists: [
            { title: 'List', items: [fuel] },
            { title: 'فارغة', items: [] },
          ],
        }),
        metadata: { name: 'النادي' },
      };
      const { text } = await write(file, Format.Grt);
      expect(text).toBe('LIST List\r\nITEM Fuel - ON\r\n');
      expect(findLetterLosses(file, Format.Grt)).toEqual([]);
    });

    it('has nothing to write before it has letters not shown', async () => {
      const file = buildList([], 'فارغة');
      expect((await writeChecklistFile(file, Format.Grt)).status).toBe(
        WriteStatus.NothingToWrite,
      );
    });

    it.each(apps)('writes %s as it is', async (formatId) => {
      const file = buildList([battery], 'قبل الإقلاع');
      const { losses } = await write(file, formatId);
      expect(losses.map(({ code }) => code)).not.toContain(
        LossCode.LettersNotShown,
      );
    });
  });

  describe('groups', () => {
    const item: ChecklistItem = { type: ItemType.Challenge, challenge: 'A' };
    const buildChecklists = (...titles: string[]): Checklist[] =>
      titles.map((title) => ({ title, items: [item] }));

    it('leaves the group out of a title that names its category', async () => {
      const file = buildFile({
        title: 'Emergency',
        category: Category.Emergency,
        checklists: buildChecklists('Emergency landing', 'Fire'),
      });
      const { text, losses } = await write(file, Format.Grt);
      expect(text.match(/^LIST .*(?=\r)/gm)).toEqual([
        'LIST Emergency landing',
        'LIST Emergency: Fire',
      ]);
      expect(losses).toEqual([
        {
          code: LossCode.GroupTitleLeftOut,
          groupIndex: 0,
          checklistIndexes: [0],
        },
        {
          code: LossCode.GroupTitleJoined,
          groupIndex: 0,
          checklistIndexes: [1],
        },
      ]);
    });

    it('reports a category no title names', () => {
      const file = buildFile({
        title: 'Systems',
        category: Category.Abnormal,
        checklists: buildChecklists('Flaps'),
      });
      expect(findExportLosses(file, Format.Grt)).toContainEqual({
        code: LossCode.CategoryLeftOut,
        groupIndex: 0,
        category: Category.Abnormal,
        checklistIndexes: [0],
      });
    });

    it('reports an empty group, and an empty checklist where it is left out', async () => {
      const file = buildFile(
        { title: 'Ground', category: Category.Normal, checklists: [] },
        {
          title: 'Normal',
          category: Category.Normal,
          checklists: [{ title: 'Rev. 2', items: [] }, ...buildChecklists('B')],
        },
      );
      expect(findExportLosses(file, Format.Grt)).toEqual([
        { code: LossCode.EmptyGroupLeftOut, groupIndex: 0 },
        {
          code: LossCode.GroupTitleLeftOut,
          groupIndex: 1,
          checklistIndexes: [0, 1],
        },
        {
          code: LossCode.EmptyChecklistLeftOut,
          groupIndex: 1,
          checklistIndex: 0,
        },
      ]);
      expect((await write(file, Format.DynonSkyview)).text).toBe(
        'CHKLST0.TITLE, Rev. 2\r\n\r\nCHKLST1.TITLE, B\r\nCHKLST1.LINE1, A\r\n',
      );
      expect((await write(file, Format.Afs)).text).toBe(
        'CHKLST0.TITLE, Rev. 2\r\nCHKLST0.LINE1,\r\n\r\nCHKLST1.TITLE, B\r\nCHKLST1.LINE1, A\r\n',
      );
    });

    it('reports the sixth afs checklist when it is not an emergency one', () => {
      const normal: ChecklistGroup = {
        title: 'Normal',
        category: Category.Normal,
        checklists: buildChecklists('1', '2', '3', '4', '5'),
      };
      const emergency: ChecklistGroup = {
        title: 'Emergency',
        category: Category.Emergency,
        checklists: buildChecklists('Fire'),
      };
      const sixth = { ...normal, checklists: buildChecklists('6') };
      const findPageLoss = (
        file: ChecklistFile,
        formatId: Format = Format.Afs,
      ) =>
        findExportLosses(file, formatId).filter(
          ({ code }) => code === LossCode.EmergencyNotOnPage6,
        );
      expect(findPageLoss(buildFile(normal, emergency))).toEqual([]);
      expect(findPageLoss(buildFile(normal, sixth, emergency))).toEqual([
        {
          code: LossCode.EmergencyNotOnPage6,
          groupIndex: 1,
          checklistIndex: 0,
        },
      ]);
      expect(findPageLoss(buildFile(normal))).toEqual([
        { code: LossCode.EmergencyNotOnPage6 },
      ]);
      expect(findPageLoss(buildFile(normal), Format.Grt)).toEqual([]);
    });
  });
});
