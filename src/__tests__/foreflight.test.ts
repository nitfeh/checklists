import { describe, expect, it } from 'vitest';

import {
  Category,
  type ChecklistFile,
  type ChecklistGroup,
  type ChecklistItem,
  type ChecklistMetadata,
  Format,
  ItemType,
  Language,
  LossCode,
  ReadCode,
  type ReadOptions,
  Severity,
  type WriteOptions,
  WriteStatus,
  checklistFileSchema,
  findExportLosses,
  parseChecklistText,
  readForeflightFile,
  writeChecklistFile,
} from '@/checklists.js';
import { decryptAesCbc, encryptAesCbc } from '@/formats/aes-cbc.js';
import { encodeForeflight } from '@/formats/foreflight.js';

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

const options: ReadOptions = {
  groupTitles: {
    normal: 'Normal',
    abnormal: 'Abnormal procedures',
    emergency: 'Emergency procedures',
    preflight: 'Preflight',
    takeoffCruise: 'Takeoff/Cruise',
    landing: 'Landing',
    other: 'Other',
  },
};

const key = new TextEncoder().encode('81e06e41a93f3848');

/** Gives ids that count from 1. */
function countIds(): WriteOptions {
  let count = 0;
  return {
    randomBytes: (length) => {
      count += 1;
      return new Uint8Array(length).fill(count);
    },
  };
}

/** The id made from bytes that are all `count`, up to 15. */
function buildId(count: number): string {
  const byte = count.toString(16).padStart(2, '0');
  const digit = byte.slice(1);
  return `${byte.repeat(6)}4${digit}${byte}8${digit}${byte}${byte.repeat(6)}`;
}

const check: ChecklistItem = { type: ItemType.Challenge, challenge: 'A' };

function buildFile(
  groups: ChecklistGroup[],
  metadata: ChecklistMetadata = { name: 'Trainer' },
): ChecklistFile {
  return { formatVersion: 1, metadata, groups };
}

function buildGroup(
  title: string,
  category: Category = Category.Normal,
  items: ChecklistItem[] = [check],
): ChecklistGroup {
  return { title, category, checklists: [{ title: 'List', items }] };
}

interface Written {
  objectId: string;
  title?: string;
  groupType?: string;
  items?: Written[];
  [key: string]: unknown;
}

interface Content {
  type: string;
  payload: {
    objectId: string;
    schemaVersion: string;
    metadata: Record<string, string>;
    groups: Written[];
  };
}

async function decryptFile(bytes: Uint8Array): Promise<Content> {
  const plaintext = await decryptAesCbc(
    bytes.subarray(16),
    key,
    bytes.subarray(0, 16),
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as Content;
}

async function write(file: ChecklistFile, writeOptions = countIds()) {
  const result = await writeChecklistFile(
    file,
    Format.Foreflight,
    writeOptions,
  );
  if (result.status !== WriteStatus.Written) {
    throw new Error(result.status);
  }
  expect(result.losses).toEqual(findExportLosses(file, Format.Foreflight));
  return { ...result, content: await decryptFile(result.bytes) };
}

/** What the items of one checklist are written as, without their ids, and what is lost. */
async function writeItems(items: ChecklistItem[]) {
  const { content, losses } = await write(
    buildFile([buildGroup('Normal', Category.Normal, items)]),
  );
  const list = content.payload.groups[0]?.items?.[0]?.items?.[0];
  return {
    written: list?.items?.map(({ objectId, ...rest }) => {
      expect(objectId).toMatch(/^[0-9a-f]{32}$/);
      return rest;
    }),
    losses,
  };
}

/** A file of one checklist in a normal subgroup, with parts of it replaced. */
function buildContent(
  items: object[],
  { payload = {}, list = {} }: { payload?: object; list?: object } = {},
): object {
  return {
    type: 'checklist',
    payload: {
      objectId: 'file',
      schemaVersion: '1.0',
      metadata: { name: 'Trainer' },
      groups: [
        {
          objectId: 'normal',
          groupType: 'normal',
          items: [
            {
              objectId: 'subgroup',
              title: 'Normal',
              items: [{ objectId: 'list', title: 'List', items, ...list }],
            },
          ],
        },
        { objectId: 'abnormal', groupType: 'abnormal' },
        { objectId: 'emergency', groupType: 'emergency' },
      ],
      ...payload,
    },
  };
}

const read = async (content: unknown) =>
  readForeflightFile(
    await encodeForeflight(JSON.stringify(content), {}),
    options,
  );

/** The items one checklist is read as, and the codes of the problems. */
async function readItems(...items: object[]) {
  const { file, problems, hasErrors } = await read(buildContent(items));
  expect(hasErrors).toBe(false);
  return {
    items: file.groups[0]?.checklists[0]?.items,
    problems: problems.map(({ code, location }) => [
      code,
      location && 'itemIndex' in location ? location.itemIndex : undefined,
    ]),
  };
}

const empty: ChecklistFile = { formatVersion: 1, metadata: {}, groups: [] };

describe('writing foreflight', () => {
  it('writes the sample as one checklist', async () => {
    const { content, fileName, losses, bytes } = await write(sample);
    expect(fileName).toBe('checklists.fmd');
    expect(content).toEqual({
      type: 'checklist',
      payload: {
        objectId: buildId(1),
        schemaVersion: '1.0',
        metadata: { detail: 'Trainer', tailNumber: 'N12345' },
        groups: [
          {
            objectId: buildId(12),
            groupType: 'normal',
            items: [
              {
                objectId: buildId(6),
                title: 'Normal',
                items: [
                  {
                    objectId: buildId(2),
                    title: 'Before takeoff',
                    items: [
                      {
                        objectId: buildId(3),
                        title: 'Mixture',
                        detail: 'RICH',
                      },
                      {
                        objectId: buildId(4),
                        title: 'Carburetor Heat',
                        detail: 'COLD',
                        note: 'Check the placard.',
                      },
                      { objectId: buildId(5), title: 'Takeoff briefing' },
                    ],
                  },
                ],
              },
            ],
          },
          { objectId: buildId(13), groupType: 'abnormal' },
          {
            objectId: buildId(14),
            groupType: 'emergency',
            items: [
              {
                objectId: buildId(11),
                title: 'Emergency',
                items: [
                  {
                    objectId: buildId(7),
                    title: 'Electrical fire',
                    items: [
                      {
                        objectId: buildId(8),
                        type: 'comment',
                        detail: 'WARNING: Land as soon as possible.',
                      },
                      {
                        objectId: buildId(9),
                        title: 'Battery Switch',
                        detail: 'OFF',
                      },
                      {
                        objectId: buildId(10),
                        title: 'Generator',
                        detail: 'OFF',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    // The IV comes first, from the random source.
    expect(bytes.subarray(0, 16)).toEqual(new Uint8Array(16).fill(15));
    expect(losses).toEqual([
      {
        code: LossCode.IndentLeftOut,
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 2,
        indent: 1,
      },
      {
        code: LossCode.BlankLeftOut,
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 3,
      },
      {
        code: LossCode.ItemTypeSpelledOut,
        groupIndex: 1,
        checklistIndex: 0,
        itemIndex: 0,
        type: ItemType.Warning,
      },
    ]);
  });

  it('gives every part its own id and the file its own IV when no random source is given', async () => {
    const first = await write(sample, {});
    const second = await write(sample, {});
    expect(first.bytes.subarray(0, 16)).not.toEqual(
      second.bytes.subarray(0, 16),
    );
    const ids = JSON.stringify(first.content).match(/[0-9a-f]{32}/g) ?? [];
    expect(ids.length).toBe(14);
    expect(new Set(ids).size).toBe(14);
  });

  it('writes each type of item', async () => {
    expect(
      await writeItems([
        { type: ItemType.Challenge, challenge: 'Mixture', response: 'RICH' },
        { type: ItemType.Challenge, challenge: 'Takeoff briefing' },
        { type: ItemType.Title, text: 'Cabin' },
        { type: ItemType.Text, text: 'Plain' },
        { type: ItemType.Note, text: 'Note' },
        { type: ItemType.Caution, text: 'Hot' },
        { type: ItemType.Warning, text: 'Fire' },
        { type: ItemType.Note, text: 'Plain', centered: true },
      ]),
    ).toEqual({
      written: [
        { title: 'Mixture', detail: 'RICH' },
        { title: 'Takeoff briefing' },
        { type: 'comment', title: 'Cabin' },
        { type: 'comment', detail: 'Plain' },
        { type: 'comment', detail: 'Note' },
        { type: 'comment', detail: 'CAUTION: Hot' },
        { type: 'comment', detail: 'WARNING: Fire' },
        { type: 'comment', detail: 'Plain' },
      ],
      losses: [
        { code: LossCode.ItemTypeLeftOut, ...at(3), type: ItemType.Text },
        { code: LossCode.ItemTypeSpelledOut, ...at(5), type: ItemType.Caution },
        { code: LossCode.ItemTypeSpelledOut, ...at(6), type: ItemType.Warning },
        { code: LossCode.CenteringLeftOut, ...at(7) },
      ],
    });
  });

  it('puts the notes after a challenge into its note, and never a caution or a warning', async () => {
    expect(
      await writeItems([
        check,
        { type: ItemType.Note, text: 'One' },
        { type: ItemType.Note, text: 'Two', indent: 2 },
        { type: ItemType.Caution, text: 'Hot' },
        { type: ItemType.Note, text: 'After the caution' },
        check,
        { type: ItemType.Blank },
        { type: ItemType.Note, text: 'After the blank' },
        { type: ItemType.Title, text: 'Cabin' },
        { type: ItemType.Note, text: 'After the title' },
      ]),
    ).toEqual({
      written: [
        { title: 'A', note: 'One\nTwo' },
        { type: 'comment', detail: 'CAUTION: Hot' },
        { type: 'comment', detail: 'After the caution' },
        { title: 'A' },
        { type: 'comment', detail: 'After the blank' },
        { type: 'comment', title: 'Cabin' },
        { type: 'comment', detail: 'After the title' },
      ],
      losses: [
        { code: LossCode.IndentLeftOut, ...at(2), indent: 2 },
        { code: LossCode.ItemTypeSpelledOut, ...at(3), type: ItemType.Caution },
        { code: LossCode.BlankLeftOut, ...at(6) },
      ],
    });
  });

  it('spells out a note that starts with a keyword, even with nothing after it', async () => {
    expect(
      await writeItems([
        check,
        { type: ItemType.Note, text: 'Caution: A' },
        { type: ItemType.Note, text: 'warning:' },
        { type: ItemType.Note, text: 'NOTE : B' },
      ]),
    ).toEqual({
      written: [
        {
          title: 'A',
          note: 'NOTE: Caution: A\nNOTE: warning:\nNOTE: NOTE : B',
        },
      ],
      losses: [1, 2, 3].map((index) => ({
        code: LossCode.ItemTypeSpelledOut,
        ...at(index),
        type: ItemType.Note,
      })),
    });
  });

  it('spells out a note that starts with an Arabic keyword, even with nothing after it', async () => {
    const { written } = await writeItems([
      check,
      { type: ItemType.Note, text: 'تَحذير: حريق' },
      { type: ItemType.Note, text: 'تنبيه:' },
      { type: ItemType.Note, text: 'إنذار: حريق' },
    ]);
    expect(written).toEqual([
      {
        title: 'A',
        note: 'ملاحظة: تَحذير: حريق\nملاحظة: تنبيه:\nإنذار: حريق',
      },
    ]);
  });

  it('spells out a type in the language of the file, or the one given', async () => {
    const file = buildFile(
      [
        buildGroup('على الأرض', Category.Normal, [
          { type: ItemType.Caution, text: 'سطح ساخن' },
          { type: ItemType.Warning, text: 'Prop wash' },
        ]),
      ],
      { name: 'قوائم النادي' },
    );
    const findDetails = ({ payload }: Content) =>
      payload.groups[0]?.items?.[0]?.items?.[0]?.items?.map(
        ({ detail }) => detail,
      );
    const arabic = await write(file);
    expect(findDetails(arabic.content)).toEqual([
      'تنبيه: سطح ساخن',
      'تحذير: Prop wash',
    ]);
    expect((await readForeflightFile(arabic.bytes, options)).file).toEqual(
      file,
    );

    const english = await write(file, {
      ...countIds(),
      language: Language.English,
    });
    expect(findDetails(english.content)).toEqual([
      'CAUTION: سطح ساخن',
      'WARNING: Prop wash',
    ]);
    expect((await readForeflightFile(english.bytes, options)).file).toEqual(
      file,
    );
  });

  it('writes any character as it is', async () => {
    const { written, losses } = await writeItems([
      { type: ItemType.Challenge, challenge: 'خليط "½" \\', response: '✈️' },
    ]);
    expect(written).toEqual([{ title: 'خليط "½" \\', detail: '✈️' }]);
    expect(losses).toEqual([]);
  });

  it('carries the name, the aircraft and the registration, and nothing else', async () => {
    const { content, losses } = await write(
      buildFile([buildGroup('Normal')], {
        name: 'Club checklist',
        makeAndModel: 'Trainer',
        registration: 'N12345',
        description: 'Revision 2',
        manufacturer: 'Maker',
        copyright: 'Club',
      }),
    );
    expect(content.payload.metadata).toEqual({
      name: 'Club checklist',
      detail: 'Trainer',
      tailNumber: 'N12345',
    });
    expect(losses).toEqual([
      { code: LossCode.MetadataLeftOut, field: 'description' },
      { code: LossCode.MetadataLeftOut, field: 'manufacturer' },
      { code: LossCode.MetadataLeftOut, field: 'copyright' },
    ]);
    const unnamed = await write(buildFile([buildGroup('Normal')], {}));
    expect(unnamed.content.payload.metadata).toEqual({});
    expect(unnamed.losses).toEqual([]);
  });

  it('puts each group under its category, in the order of the file within each', async () => {
    const { content } = await write(
      buildFile([
        buildGroup('Emergency', Category.Emergency),
        buildGroup('Preflight'),
        buildGroup('Abnormal', Category.Abnormal),
        buildGroup('Cruise'),
      ]),
    );
    expect(
      content.payload.groups.map(({ groupType, items }) => [
        groupType,
        items?.map(({ title }) => title),
      ]),
    ).toEqual([
      ['normal', ['Preflight', 'Cruise']],
      ['abnormal', ['Abnormal']],
      ['emergency', ['Emergency']],
    ]);
  });

  it('keeps an empty group and an empty checklist', async () => {
    const { content, losses } = await write(
      buildFile([
        { title: 'Empty', category: Category.Normal, checklists: [] },
        buildGroup('Normal', Category.Normal, []),
      ]),
    );
    expect(
      content.payload.groups[0]?.items?.map(({ title, items }) => ({
        title,
        lists: items?.map(({ title, items: listItems }) => [title, listItems]),
      })),
    ).toEqual([
      { title: 'Empty', lists: undefined },
      { title: 'Normal', lists: [['List', undefined]] },
    ]);
    expect(losses).toEqual([]);
  });

  it('makes no file when there is no checklist', async () => {
    for (const file of [
      empty,
      buildFile([
        { title: 'Empty', category: Category.Normal, checklists: [] },
      ]),
    ]) {
      expect(await writeChecklistFile(file, Format.Foreflight)).toEqual({
        status: WriteStatus.NothingToWrite,
        losses: [],
      });
    }
  });
});

/** The location of an item in the one checklist `writeItems` writes. */
function at(itemIndex: number) {
  return { groupIndex: 0, checklistIndex: 0, itemIndex };
}

describe('readForeflightFile', () => {
  it('reads the sample back, as far as the format carries it', async () => {
    const { bytes } = await write(sample);
    const result = await readForeflightFile(bytes, options);
    expect(result).toEqual({
      file: {
        ...sample,
        groups: sample.groups.map((group) => ({
          ...group,
          checklists: group.checklists.map((checklist) => ({
            ...checklist,
            items: checklist.items
              .filter(({ type }) => type !== ItemType.Blank)
              .map((item) => {
                if (item.type === ItemType.Blank) {
                  return item;
                }
                const { indent: _indent, ...rest } = item;
                return rest;
              }),
          })),
        })),
      },
      problems: [],
      hasErrors: false,
    });
  });

  it('reads a check item and a line of its note for each', async () => {
    expect(
      await readItems({
        title: 'Battery Switch',
        detail: 'OFF',
        note: 'WARNING: Fire\nstill a warning\n\nNOTE: After\nplain',
      }),
    ).toEqual({
      items: [
        {
          type: ItemType.Challenge,
          challenge: 'Battery Switch',
          response: 'OFF',
        },
        { type: ItemType.Warning, text: 'Fire' },
        { type: ItemType.Warning, text: 'still a warning' },
        { type: ItemType.Note, text: 'After' },
        { type: ItemType.Note, text: 'plain' },
      ],
      problems: [],
    });
  });

  it('reads the Arabic keywords in a note', async () => {
    const { items } = await readItems({
      title: 'A',
      note: 'تحذير: حريق\nاهبط\n\nملاحظة: بعد\nتنبيه:\nسطح ساخن',
    });
    expect(items).toEqual([
      check,
      { type: ItemType.Warning, text: 'حريق' },
      { type: ItemType.Warning, text: 'اهبط' },
      { type: ItemType.Note, text: 'بعد' },
      { type: ItemType.Caution, text: 'سطح ساخن' },
    ]);
  });

  it('reads a detail item as its title and a line of its text for each', async () => {
    expect(
      await readItems(
        { type: 'comment', title: 'Cabin', detail: 'One\nCAUTION: Hot' },
        { type: 'comment', title: 'Exterior' },
        { type: 'comment', detail: 'Text alone' },
      ),
    ).toEqual({
      items: [
        { type: ItemType.Title, text: 'Cabin' },
        { type: ItemType.Note, text: 'One' },
        { type: ItemType.Caution, text: 'Hot' },
        { type: ItemType.Title, text: 'Exterior' },
        { type: ItemType.Note, text: 'Text alone' },
      ],
      problems: [],
    });
  });

  it.each([
    {
      fields: { title: 'Cabin', detail: 'Doors shut', note: 'Belts on' },
      items: [
        { type: ItemType.Title, text: 'Cabin' },
        { type: ItemType.Note, text: 'Doors shut' },
        { type: ItemType.Note, text: 'Belts on' },
      ],
    },
    {
      fields: { title: 'Cabin', detail: '', note: 'Belts on' },
      items: [
        { type: ItemType.Title, text: 'Cabin' },
        { type: ItemType.Note, text: 'Belts on' },
      ],
    },
    {
      fields: { title: '', detail: 'Doors shut', note: 'Belts on' },
      items: [
        { type: ItemType.Note, text: 'Doors shut' },
        { type: ItemType.Note, text: 'Belts on' },
      ],
    },
    {
      fields: { title: '', detail: '', note: 'If the door is open:' },
      items: [{ type: ItemType.Note, text: 'If the door is open:' }],
    },
    {
      fields: { title: null, detail: null, note: 'Belts on' },
      items: [{ type: ItemType.Note, text: 'Belts on' }],
    },
    {
      fields: { note: 'Belts on' },
      items: [{ type: ItemType.Note, text: 'Belts on' }],
    },
    {
      fields: { title: 'Cabin', detail: 'Doors shut', note: ' ' },
      items: [
        { type: ItemType.Title, text: 'Cabin' },
        { type: ItemType.Note, text: 'Doors shut' },
      ],
    },
    {
      fields: { title: 'Cabin', detail: '', note: '' },
      items: [{ type: ItemType.Title, text: 'Cabin' }],
    },
    {
      fields: { title: '', detail: 'Doors shut', note: '' },
      items: [{ type: ItemType.Note, text: 'Doors shut' }],
    },
  ])('keeps the note of a detail item: $fields', async ({ fields, items }) => {
    expect(await readItems({ type: 'comment', ...fields })).toEqual({
      items,
      problems: [],
    });
  });

  it('reads the lines and the keywords in the note of a detail item', async () => {
    expect(
      await readItems({
        type: 'comment',
        title: 'Cabin',
        detail: 'Doors shut',
        note: 'Belts on\nWARNING: Fire\nstill a warning\n\nNOTE: After\nCAUTION:\nHot',
      }),
    ).toEqual({
      items: [
        { type: ItemType.Title, text: 'Cabin' },
        { type: ItemType.Note, text: 'Doors shut' },
        { type: ItemType.Note, text: 'Belts on' },
        { type: ItemType.Warning, text: 'Fire' },
        { type: ItemType.Warning, text: 'still a warning' },
        { type: ItemType.Note, text: 'After' },
        { type: ItemType.Caution, text: 'Hot' },
      ],
      problems: [],
    });
  });

  it('holds a keyword in the detail of a detail item for its note, down to an empty line', async () => {
    expect(
      await readItems(
        { type: 'comment', detail: 'WARNING: Fire', note: 'Land now' },
        { type: 'comment', detail: 'CAUTION:', note: 'Hot' },
        { type: 'comment', detail: 'WARNING: Fire', note: 'CAUTION: Hot' },
        { type: 'comment', detail: 'WARNING: Fire\n', note: 'After' },
      ),
    ).toEqual({
      items: [
        { type: ItemType.Warning, text: 'Fire' },
        { type: ItemType.Warning, text: 'Land now' },
        { type: ItemType.Caution, text: 'Hot' },
        { type: ItemType.Warning, text: 'Fire' },
        { type: ItemType.Caution, text: 'Hot' },
        { type: ItemType.Warning, text: 'Fire' },
        { type: ItemType.Note, text: 'After' },
      ],
      problems: [],
    });
  });

  it('reads a detail item as a blank when its title, detail and note are all empty', async () => {
    expect(
      await readItems(
        { type: 'comment', title: '', detail: '', note: '' },
        { type: 'comment', title: null, detail: ' ', note: '\u200F\n' },
      ),
    ).toEqual({
      items: [{ type: ItemType.Blank }, { type: ItemType.Blank }],
      problems: [
        [ReadCode.MissingText, 0],
        [ReadCode.MissingText, 1],
      ],
    });
  });

  it('reads an item with no text as a blank, and a response alone as a challenge', async () => {
    expect(
      await readItems(
        { title: '' },
        { type: 'comment', title: null, detail: '  ' },
        { title: '', detail: 'CHECK' },
        { title: '', note: 'Only a note' },
      ),
    ).toEqual({
      items: [
        { type: ItemType.Blank },
        { type: ItemType.Blank },
        { type: ItemType.Challenge, challenge: 'CHECK' },
        { type: ItemType.Note, text: 'Only a note' },
      ],
      problems: [
        [ReadCode.MissingText, 0],
        [ReadCode.MissingText, 1],
        [ReadCode.MissingText, 2],
        [ReadCode.MissingText, 3],
      ],
    });
  });

  it('reads a text with nothing to show as none', async () => {
    const mark = '\u200F';
    expect(
      await readItems(
        { title: mark },
        { type: 'comment', title: mark, detail: mark },
        { title: mark, detail: 'CHECK' },
        { title: 'Fuel', detail: mark, note: `${mark}\nNote` },
      ),
    ).toEqual({
      items: [
        { type: ItemType.Blank },
        { type: ItemType.Blank },
        { type: ItemType.Challenge, challenge: 'CHECK' },
        { type: ItemType.Challenge, challenge: 'Fuel' },
        { type: ItemType.Note, text: 'Note' },
      ],
      problems: [
        [ReadCode.MissingText, 0],
        [ReadCode.MissingText, 1],
        [ReadCode.MissingText, 2],
      ],
    });

    const { file, problems } = await read(
      buildContent([], {
        payload: { metadata: { name: mark } },
        list: { title: mark },
      }),
    );
    expect(file.metadata).toEqual({});
    expect(file.groups[0]?.checklists).toEqual([]);
    expect(problems.map(({ code }) => code)).toEqual([ReadCode.MissingText]);
  });

  it('joins a check of several lines, so it stays one to check', async () => {
    expect(
      await readItems({ title: 'Battery\nSwitch', detail: 'OFF\n' }),
    ).toEqual({
      items: [
        {
          type: ItemType.Challenge,
          challenge: 'Battery Switch',
          response: 'OFF',
        },
      ],
      problems: [[ReadCode.MultilineText, 0]],
    });
  });

  it('reads an item of an unknown type as a check item, and reports actions', async () => {
    expect(
      await readItems(
        { type: 'other', title: 'A', detail: 'B' },
        { title: 'C', actions: [{ kind: 'x' }] },
        { title: 'D', actions: [] },
      ),
    ).toEqual({
      items: [
        { type: ItemType.Challenge, challenge: 'A', response: 'B' },
        { type: ItemType.Challenge, challenge: 'C' },
        { type: ItemType.Challenge, challenge: 'D' },
      ],
      problems: [
        [ReadCode.UnknownType, 0],
        [ReadCode.ActionsLeftOut, 1],
      ],
    });
  });

  it('reads each subgroup as a group of its category', async () => {
    const { file, problems } = await read(
      buildContent([], {
        payload: {
          groups: [
            {
              groupType: 'emergency',
              items: [
                { title: 'Fire', items: [{ title: 'Engine fire' }] },
                { title: '', items: [{ title: 'Smoke' }] },
              ],
            },
            {
              groupType: 'other',
              items: [{ title: 'Odd\nmore', items: [{ title: '' }] }],
            },
            { groupType: 'normal', items: [{ title: 'Empty' }] },
          ],
        },
      }),
    );
    expect(file.groups).toEqual([
      {
        title: 'Fire',
        category: Category.Emergency,
        checklists: [{ title: 'Engine fire', items: [] }],
      },
      {
        title: 'Emergency procedures',
        category: Category.Emergency,
        checklists: [{ title: 'Smoke', items: [] }],
      },
      { title: 'Odd more', category: Category.Normal, checklists: [] },
      { title: 'Empty', category: Category.Normal, checklists: [] },
    ]);
    expect(problems).toEqual([
      {
        code: ReadCode.MissingGroupTitle,
        severity: Severity.Warning,
        location: { groupIndex: 1 },
      },
      { code: ReadCode.UnknownType, severity: Severity.Warning },
      {
        code: ReadCode.MultilineText,
        severity: Severity.Warning,
        location: { groupIndex: 2 },
      },
      {
        code: ReadCode.MissingText,
        severity: Severity.Error,
        location: { groupIndex: 2 },
      },
    ]);
  });

  it('reads the metadata, with a warning for a text of several lines', async () => {
    const { file, problems } = await read(
      buildContent([], {
        payload: {
          metadata: {
            name: 'Club\nchecklist',
            detail: 'Trainer',
            tailNumber: '',
          },
        },
      }),
    );
    expect(file.metadata).toEqual({
      name: 'Club checklist',
      makeAndModel: 'Trainer',
    });
    expect(problems).toEqual([
      { code: ReadCode.MultilineText, severity: Severity.Warning },
    ]);
    const bare = await read(buildContent([], { payload: { metadata: null } }));
    expect(bare.file.metadata).toEqual({});
  });

  it('reads a later version, with a warning', async () => {
    const { file, problems } = await read(
      buildContent([{ title: 'A' }], { payload: { schemaVersion: '2.0' } }),
    );
    expect(file.groups.length).toBe(1);
    expect(problems).toEqual([
      { code: ReadCode.UnknownRevision, severity: Severity.Warning },
    ]);
  });

  it('reads nothing from a file that is something else', async () => {
    const files = [
      new Uint8Array(),
      new Uint8Array(31),
      new Uint8Array(33),
      new TextEncoder().encode(JSON.stringify(buildContent([]))),
      await encodeForeflight('{', {}),
      await encodeForeflight('null', {}),
      await encodeForeflight(
        JSON.stringify({ ...buildContent([]), type: 'other' }),
        {},
      ),
      Uint8Array.from([
        ...new Uint8Array(16),
        ...(await encryptAesCbc(
          Uint8Array.of(0x22, 0xff, 0x22),
          key,
          new Uint8Array(16),
        )),
      ]),
    ];
    for (const bytes of files) {
      expect(await readForeflightFile(bytes, options)).toEqual({
        file: empty,
        problems: [
          { code: ReadCode.UnreadableContents, severity: Severity.Error },
        ],
        hasErrors: true,
      });
    }
  });

  it('never rejects, wherever a file is cut or changed', async () => {
    const { bytes } = await write(sample);
    for (let length = 0; length < bytes.length; length += 1) {
      const { file, hasErrors } = await readForeflightFile(
        bytes.subarray(0, length),
        options,
      );
      expect([length, hasErrors, file]).toEqual([length, true, empty]);
    }
    for (let offset = 0; offset < bytes.length; offset += 1) {
      const changed = Uint8Array.from(bytes);
      changed[offset] = (changed[offset] ?? 0) ^ 0x55;
      const { file, hasErrors } = await readForeflightFile(changed, options);
      expect([offset, hasErrors, file]).toEqual([offset, true, empty]);
    }
  });

  it('never rejects, whatever is changed in the JSON', async () => {
    const json = JSON.stringify((await write(sample)).content);
    const replacements = ['"', '{', '}', '[', ':', '1', 'x', '\\'];
    for (let offset = 0; offset < json.length; offset += 1) {
      const changed =
        json.slice(0, offset) +
        String(replacements[offset % replacements.length]) +
        json.slice(offset + 1);
      const { file } = await readForeflightFile(
        await encodeForeflight(changed, {}),
        options,
      );
      expect(checklistFileSchema.safeParse(file).success).toBe(true);
    }
  });
});

describe('seeded foreflight files', () => {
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
    'NOTE:',
    'caution:',
    'WARNING:',
    'تحذير:',
    'مُلاحظة:',
    '"',
    '\\',
    '\\n',
    '{',
    '½',
    'خليط',
    'المُكَرْبِن',
    'مغـلق',
    'ﻣﻐﻠﻖ',
    'تنبيه:',
    'تَحـذير :',
    '\u200Fملاحظة:',
    '\u061Cغني',
    'الطوارئ',
    'و',
    '٦٠ - ٦٥',
    '٣٫٥',
    '،',
    '؟',
    '✈️',
    '-',
    '~',
  ];
  const buildLine = () =>
    Array.from({ length: 1 + random(4) }, () => pick(words)).join(' ');

  function buildItem(
    types: readonly Exclude<ChecklistItem['type'], ItemType.Blank>[],
  ): ChecklistItem {
    const type = pick(types);
    return type === ItemType.Challenge
      ? {
          type,
          challenge: buildLine(),
          ...(random(3) > 0 && { response: buildLine() }),
        }
      : { type, text: buildLine() };
  }

  // In the order of the categories, as a file read back has them.
  const buildSeededFile = (types: Parameters<typeof buildItem>[0]) =>
    buildFile(
      [
        Category.Normal,
        Category.Normal,
        Category.Abnormal,
        Category.Emergency,
        Category.Emergency,
      ]
        .filter(() => random(2) > 0)
        .map((category) => ({
          title: buildLine(),
          category,
          checklists: Array.from({ length: random(3) }, () => ({
            title: buildLine(),
            items: Array.from({ length: random(8) }, () => buildItem(types)),
          })),
        })),
      {
        ...(random(2) > 0 && { name: buildLine() }),
        ...(random(2) > 0 && { makeAndModel: buildLine() }),
        ...(random(2) > 0 && { registration: buildLine() }),
      },
    );

  it('come back equal, with no problem', async () => {
    for (let run = 0; run < 500; run += 1) {
      const file = buildSeededFile([
        ItemType.Challenge,
        ItemType.Title,
        ItemType.Note,
        ItemType.Caution,
        ItemType.Warning,
      ]);
      const result = await writeChecklistFile(file, Format.Foreflight);
      if (result.status === WriteStatus.Written) {
        expect(await readForeflightFile(result.bytes, options)).toEqual({
          file,
          problems: [],
          hasErrors: false,
        });
      }
    }
  });

  it('are valid when read, with plain text too', async () => {
    for (let run = 0; run < 200; run += 1) {
      const result = await writeChecklistFile(
        buildSeededFile([ItemType.Challenge, ItemType.Text]),
        Format.Foreflight,
      );
      if (result.status === WriteStatus.Written) {
        const { file, hasErrors } = await readForeflightFile(
          result.bytes,
          options,
        );
        expect(hasErrors).toBe(false);
        expect(checklistFileSchema.safeParse(file).success).toBe(true);
      }
    }
  });
});
