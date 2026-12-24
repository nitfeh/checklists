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
  Section,
  Severity,
  type WriteOptions,
  WriteStatus,
  checklistFileSchema,
  findExportLosses,
  parseChecklistText,
  readGarminPilotFile,
  writeChecklistFile,
  writeOptionsSchema,
} from '@/checklists.js';
import { encodeGarminPilot } from '@/formats/garmin-pilot.js';
import {
  MAX_UNPACKED_LENGTH,
  compressGzip,
  decompressGzip,
} from '@/formats/gzip.js';
import { findTarEntry, packTarEntry } from '@/formats/tar.js';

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

/** The id made from bytes that are all `count`. */
function buildId(count: number): string {
  const byte = count.toString(16).padStart(2, '0');
  const digit = byte.slice(1);
  return `${byte.repeat(4)}-${byte.repeat(2)}-4${digit}${byte}-8${digit}${byte}-${byte.repeat(6)}`;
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

interface Content {
  name: string;
  objects: {
    checklists: {
      name: string;
      type: number;
      subtype: number;
      completionItem: number;
    }[];
    binders: { name: string }[];
    checklistItems: { title: string; action: string; itemType: number }[];
  }[];
}

async function write(file: ChecklistFile, writeOptions?: WriteOptions) {
  const result = await writeChecklistFile(file, Format.GarminPilot, {
    ...countIds(),
    ...writeOptions,
  });
  if (result.status !== WriteStatus.Written) {
    throw new Error(result.status);
  }
  expect(result.losses).toEqual(findExportLosses(file, Format.GarminPilot));
  const entry = findTarEntry(
    await decompressGzip(result.bytes),
    'content.json',
  );
  const content = JSON.parse(new TextDecoder().decode(entry)) as Content;
  return { ...result, content, object: content.objects[0] };
}

/** What the items of one checklist are written as, and what is lost. */
async function writeItems(items: ChecklistItem[]) {
  const { object, losses } = await write(
    buildFile([buildGroup('Other', Category.Normal, items)]),
  );
  return {
    written: object?.checklistItems.map(({ itemType, title, action }) => [
      itemType,
      title,
      action,
    ]),
    losses,
  };
}

interface Item {
  uuid?: string;
  itemType?: number;
  title?: string | null;
  action?: string | null;
}

/** A binder of one checklist, with parts of it replaced. */
function buildContent(
  items: Item[],
  checklist: object = {},
  { object = {}, ...content }: { object?: object; [key: string]: unknown } = {},
) {
  const checklistItems = items.map((item, index) => ({
    uuid: `item-${index}`,
    itemType: 0,
    title: '',
    action: '',
    checked: false,
    ...item,
  }));
  return {
    dataModelVersion: 1,
    packageTypeVersion: 1,
    name: 'Trainer',
    type: 'checklistBinder',
    objects: [
      {
        checklists: [
          {
            uuid: 'list',
            name: 'List',
            checklistItems: checklistItems.map(({ uuid }) => uuid),
            type: 0,
            subtype: 3,
            completionItem: 1,
            ...checklist,
          },
        ],
        binders: [
          {
            uuid: 'binder',
            name: 'Trainer',
            sortOrder: 0,
            sourceTemplateUUID: null,
            checklists: ['list'],
          },
        ],
        checklistItems,
        version: null,
        ...object,
      },
    ],
    ...content,
  };
}

const read = async (content: unknown) =>
  readGarminPilotFile(
    await encodeGarminPilot(JSON.stringify(content)),
    options,
  );

/** The items one checklist is read as, and the codes of the problems. */
async function readItems(...items: Item[]) {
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

describe('writing garminPilot', () => {
  it('writes the sample as one binder', async () => {
    const { content, fileName, losses } = await write(sample);
    const buildItem = (
      count: number,
      itemType: number,
      title: string,
      action: string,
    ) => ({ uuid: buildId(count), checked: false, itemType, title, action });
    expect(content).toEqual({
      dataModelVersion: 1,
      packageTypeVersion: 1,
      name: 'Trainer',
      type: 'checklistBinder',
      objects: [
        {
          checklists: [
            {
              uuid: buildId(5),
              name: 'Before takeoff',
              checklistItems: [1, 2, 3, 4].map(buildId),
              type: 0,
              subtype: 3,
              completionItem: 1,
            },
            {
              uuid: buildId(9),
              name: 'Electrical fire',
              checklistItems: [6, 7, 8].map(buildId),
              type: 2,
              subtype: 4,
              completionItem: 0,
            },
          ],
          binders: [
            {
              uuid: buildId(10),
              name: 'Trainer',
              sortOrder: 0,
              sourceTemplateUUID: null,
              checklists: [buildId(5), buildId(9)],
            },
          ],
          checklistItems: [
            buildItem(1, 0, 'Mixture', 'RICH'),
            buildItem(2, 0, 'Carburetor Heat', 'COLD'),
            buildItem(3, 11, '', 'Check the placard.'),
            buildItem(4, 0, 'Takeoff briefing', ''),
            buildItem(6, 11, '', 'WARNING: Land as soon as possible.'),
            buildItem(7, 0, 'Battery Switch', 'OFF'),
            buildItem(8, 0, 'Generator', 'OFF'),
          ],
          version: null,
        },
      ],
    });
    expect(fileName).toBe('checklists.gplt');
    const normal = { groupIndex: 0, checklistIndex: 0 };
    expect(losses).toEqual([
      { code: LossCode.MissingName, field: 'makeAndModel' },
      { code: LossCode.MetadataLeftOut, field: 'registration' },
      {
        code: LossCode.GroupTitleReplaced,
        groupIndex: 0,
        section: Section.Other,
      },
      { code: LossCode.IndentLeftOut, ...normal, itemIndex: 2, indent: 1 },
      { code: LossCode.BlankLeftOut, ...normal, itemIndex: 3 },
      {
        code: LossCode.ItemTypeSpelledOut,
        groupIndex: 1,
        checklistIndex: 0,
        itemIndex: 0,
        type: ItemType.Warning,
      },
    ]);
  });

  it('gives every part its own id when no random source is given', async () => {
    const result = await writeChecklistFile(sample, Format.GarminPilot);
    const bytes =
      result.status === WriteStatus.Written ? result.bytes : undefined;
    const entry =
      bytes && findTarEntry(await decompressGzip(bytes), 'content.json');
    const ids = new TextDecoder()
      .decode(entry)
      .match(/"uuid":"[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}"/g);
    expect(new Set(ids).size).toBe(10);
  });

  it('takes a function as the random source', () => {
    expect(writeOptionsSchema.safeParse(countIds()).success).toBe(true);
    expect(writeOptionsSchema.safeParse({ randomBytes: 16 }).success).toBe(
      false,
    );
  });

  it('puts a group in the section its title names', async () => {
    const cases: [string, Category, number[], string | undefined][] = [
      ['Preflight', Category.Normal, [0, 0], undefined],
      ['Pre-flight', Category.Normal, [0, 0], undefined],
      ['Preflight inspection', Category.Normal, [0, 0], Section.Preflight],
      ['Pré-flight checks', Category.Normal, [0, 0], Section.Preflight],
      ['Takeoff/Cruise', Category.Normal, [0, 1], undefined],
      ['Before take-off', Category.Normal, [0, 1], Section.TakeoffCruise],
      ['Cruise', Category.Normal, [0, 1], Section.TakeoffCruise],
      ['Takeoff and cruise', Category.Normal, [0, 1], Section.TakeoffCruise],
      ['landing', Category.Normal, [0, 2], undefined],
      ['Before landing', Category.Normal, [0, 2], Section.Landing],
      ['Other', Category.Normal, [0, 3], undefined],
      ['Normal', Category.Normal, [0, 3], Section.Other],
      ['Takeoff and landing', Category.Normal, [0, 3], Section.Other],
      ['قبل الطيران', Category.Normal, [0, 0], Section.Preflight],
      ['قبل الإقلاع', Category.Normal, [0, 1], Section.TakeoffCruise],
      ['الطيران المستوي', Category.Normal, [0, 1], Section.TakeoffCruise],
      ['قبل الطيران المستقيم', Category.Normal, [0, 1], Section.TakeoffCruise],
      ['بعد الهبوط', Category.Normal, [0, 2], Section.Landing],
      ['الإقلاع والهبوط', Category.Normal, [0, 3], Section.Other],
      ['Abnormal', Category.Abnormal, [1, 4], undefined],
      ['Landing gear', Category.Abnormal, [1, 4], Section.Abnormal],
      ['EMERGENCY', Category.Emergency, [2, 4], undefined],
      ['Engine fires', Category.Emergency, [2, 4], Section.Emergency],
    ];
    for (const [title, category, place, section] of cases) {
      const { object, losses } = await write(
        buildFile([buildGroup(title, category)]),
      );
      const list = object?.checklists[0];
      expect([title, list?.type, list?.subtype]).toEqual([title, ...place]);
      expect(losses).toEqual(
        section
          ? [{ code: LossCode.GroupTitleReplaced, groupIndex: 0, section }]
          : [],
      );
    }
  });

  it('never looks at the title of the checklist for the section', async () => {
    const group = buildGroup('Other');
    const { object } = await write(
      buildFile([
        { ...group, checklists: [{ title: 'Before landing', items: [check] }] },
      ]),
    );
    expect(object?.checklists[0]?.subtype).toBe(3);
  });

  it('spells out a note that starts with an Arabic keyword', async () => {
    const { written } = await writeItems([
      { type: ItemType.Note, text: 'تَحذير: حريق' },
      { type: ItemType.Note, text: 'إنذار: حريق' },
    ]);
    expect(written).toEqual([
      [11, '', 'ملاحظة: تَحذير: حريق'],
      [11, '', 'إنذار: حريق'],
    ]);
  });

  it('spells out a type in the language of the file, or the one given', async () => {
    const file = buildFile(
      [
        buildGroup('أخرى', Category.Normal, [
          { type: ItemType.Caution, text: 'سطح ساخن' },
          { type: ItemType.Warning, text: 'Prop wash' },
        ]),
      ],
      { name: 'قوائم النادي' },
    );
    const { object, bytes } = await write(file);
    expect(object?.checklistItems.map(({ action }) => action)).toEqual([
      'تنبيه: سطح ساخن',
      'تحذير: Prop wash',
    ]);
    const { items } = file.groups[0]?.checklists[0] ?? {};
    const readItems = async (written: Uint8Array) =>
      (await readGarminPilotFile(written, options)).file.groups[0]
        ?.checklists[0]?.items;
    expect(await readItems(bytes)).toEqual(items);

    const english = await write(file, { language: Language.English });
    expect(english.object?.checklistItems.map(({ action }) => action)).toEqual([
      'CAUTION: سطح ساخن',
      'WARNING: Prop wash',
    ]);
    expect(await readItems(english.bytes)).toEqual(items);
  });

  it('goes on to the next checklist after a normal one only', async () => {
    const { object } = await write(
      buildFile([
        buildGroup('Other'),
        buildGroup('Abnormal', Category.Abnormal),
        buildGroup('Emergency', Category.Emergency),
      ]),
    );
    expect(
      object?.checklists.map(({ completionItem }) => completionItem),
    ).toEqual([1, 0, 0]);
  });

  it('writes each type of item', async () => {
    const location = { groupIndex: 0, checklistIndex: 0 };
    const { written, losses } = await writeItems([
      { type: ItemType.Challenge, challenge: 'A', response: 'B' },
      { type: ItemType.Challenge, challenge: 'A' },
      { type: ItemType.Title, text: 'A' },
      { type: ItemType.Note, text: 'A' },
      { type: ItemType.Caution, text: 'A' },
      { type: ItemType.Warning, text: 'A' },
      { type: ItemType.Text, text: 'A' },
      { type: ItemType.Blank },
      { type: ItemType.Note, text: 'A', indent: 2 },
      { type: ItemType.Note, text: 'A', centered: true },
      { type: ItemType.Note, text: 'Caution: A' },
    ]);
    expect(written).toEqual([
      [0, 'A', 'B'],
      [0, 'A', ''],
      [11, 'A', ''],
      [11, '', 'A'],
      [11, '', 'CAUTION: A'],
      [11, '', 'WARNING: A'],
      [11, '', 'A'],
      [11, '', 'A'],
      [11, '', 'A'],
      [11, '', 'NOTE: Caution: A'],
    ]);
    expect(losses).toEqual([
      {
        code: LossCode.ItemTypeSpelledOut,
        ...location,
        itemIndex: 4,
        type: ItemType.Caution,
      },
      {
        code: LossCode.ItemTypeSpelledOut,
        ...location,
        itemIndex: 5,
        type: ItemType.Warning,
      },
      {
        code: LossCode.ItemTypeLeftOut,
        ...location,
        itemIndex: 6,
        type: ItemType.Text,
      },
      { code: LossCode.BlankLeftOut, ...location, itemIndex: 7 },
      { code: LossCode.IndentLeftOut, ...location, itemIndex: 8, indent: 2 },
      { code: LossCode.CenteringLeftOut, ...location, itemIndex: 9 },
      {
        code: LossCode.ItemTypeSpelledOut,
        ...location,
        itemIndex: 10,
        type: ItemType.Note,
      },
    ]);
  });

  it('writes any character as it is', async () => {
    const text = 'خليط ½ – “3,000” ~ | ✈️';
    const { written, losses } = await writeItems([
      { type: ItemType.Note, text },
    ]);
    expect(written).toEqual([[11, '', text]]);
    expect(losses).toEqual([]);
  });

  it('names the binder after the aircraft when the file has no name', async () => {
    const groups = [buildGroup('Other')];
    const cases: [ChecklistMetadata, string, object[]][] = [
      [{ name: 'Club' }, 'Club', []],
      [
        { name: 'Club', makeAndModel: 'Trainer' },
        'Club',
        [{ code: LossCode.MetadataLeftOut, field: 'makeAndModel' }],
      ],
      [
        { makeAndModel: 'Trainer' },
        'Trainer',
        [{ code: LossCode.MissingName, field: 'makeAndModel' }],
      ],
      [
        { registration: 'N12345', copyright: 'Club' },
        'N12345',
        [
          { code: LossCode.MissingName, field: 'registration' },
          { code: LossCode.MetadataLeftOut, field: 'copyright' },
        ],
      ],
      [{}, '', [{ code: LossCode.MissingName }]],
    ];
    for (const [metadata, name, expected] of cases) {
      const { content, object, losses } = await write(
        buildFile(groups, metadata),
      );
      expect([content.name, object?.binders[0]?.name]).toEqual([name, name]);
      expect(losses).toEqual(expected);
    }
  });

  it('keeps an empty checklist, and leaves out an empty group', async () => {
    const { object, losses } = await write(
      buildFile([
        { title: 'Landing', category: Category.Normal, checklists: [] },
        buildGroup('Other', Category.Normal, []),
      ]),
    );
    expect(object?.checklists.length).toBe(1);
    expect(object?.checklistItems).toEqual([]);
    expect(losses).toEqual([
      { code: LossCode.EmptyGroupLeftOut, groupIndex: 0 },
    ]);
  });

  it('makes no file when there is no checklist', async () => {
    expect(await writeChecklistFile(buildFile([]), Format.GarminPilot)).toEqual(
      {
        status: WriteStatus.NothingToWrite,
        losses: [],
      },
    );
  });
});

describe('readGarminPilotFile', () => {
  it('reads the sample back, as far as the format carries it', async () => {
    const { bytes } = await write(sample);
    expect(await readGarminPilotFile(bytes, options)).toEqual({
      file: {
        formatVersion: 1,
        metadata: { name: 'Trainer' },
        groups: [
          {
            title: 'Other',
            category: Category.Normal,
            checklists: [
              {
                title: 'Before takeoff',
                items: [
                  {
                    type: ItemType.Challenge,
                    challenge: 'Mixture',
                    response: 'RICH',
                  },
                  {
                    type: ItemType.Challenge,
                    challenge: 'Carburetor Heat',
                    response: 'COLD',
                  },
                  { type: ItemType.Note, text: 'Check the placard.' },
                  { type: ItemType.Challenge, challenge: 'Takeoff briefing' },
                ],
              },
            ],
          },
          { ...sample.groups[1], title: 'Emergency procedures' },
        ],
      },
      problems: [],
      hasErrors: false,
    });
  });

  it('gathers the checklists of a section, in the order of the binder', async () => {
    const places: [string, number, number][] = [
      ['A', 0, 2],
      ['B', 2, 4],
      ['C', 0, 2],
      ['D', 1, 4],
      ['E', 0, 0],
      ['F', 0, 1],
    ];
    const { file, problems } = await read(
      buildContent(
        [],
        {},
        {
          object: {
            checklists: places
              .map(([name, type, subtype]) => ({
                uuid: name,
                name,
                type,
                subtype,
                checklistItems: [],
              }))
              .reverse(),
            binders: [
              {
                uuid: 'binder',
                name: 'Trainer',
                checklists: places.map(([name]) => name),
              },
            ],
          },
        },
      ),
    );
    expect(
      file.groups.map(({ title, category, checklists }) => [
        title,
        category,
        checklists.map((checklist) => checklist.title).join(''),
      ]),
    ).toEqual([
      ['Landing', Category.Normal, 'AC'],
      ['Emergency procedures', Category.Emergency, 'B'],
      ['Abnormal procedures', Category.Abnormal, 'D'],
      ['Preflight', Category.Normal, 'E'],
      ['Takeoff/Cruise', Category.Normal, 'F'],
    ]);
    expect(problems).toEqual([]);
  });

  it('reads live data as challenges, with a warning for each', async () => {
    const live = Array.from({ length: 10 }, (_, index) => ({
      itemType: index + 1,
      title: `Live ${index + 1} `,
    }));
    const { items, problems } = await readItems(...live);
    expect(items).toEqual(
      live.map(({ title }) => ({
        type: ItemType.Challenge,
        challenge: title.trim(),
      })),
    );
    expect(problems).toEqual(
      live.map((_, index) => [ReadCode.LiveDataLeftOut, index]),
    );
  });

  it('reads an item of an unknown type as a challenge', async () => {
    expect(await readItems({ itemType: 12, title: 'A', action: 'B' })).toEqual({
      items: [{ type: ItemType.Challenge, challenge: 'A', response: 'B' }],
      problems: [[ReadCode.UnknownType, 0]],
    });
  });

  it('reads a note as its title and a line for each of its body', async () => {
    expect(
      await readItems(
        { itemType: 11, title: 'Fuel', action: 'One\r\nTwo\n' },
        { itemType: 11, title: 'Fuel' },
        { itemType: 11, action: 'note: One' },
        { itemType: 11, title: 'Fuel', action: 'One' },
      ),
    ).toEqual({
      items: [
        { type: ItemType.Title, text: 'Fuel' },
        { type: ItemType.Note, text: 'One' },
        { type: ItemType.Note, text: 'Two' },
        { type: ItemType.Title, text: 'Fuel' },
        { type: ItemType.Note, text: 'One' },
        { type: ItemType.Title, text: 'Fuel' },
        { type: ItemType.Note, text: 'One' },
      ],
      problems: [[ReadCode.MultilineText, 0]],
    });
  });

  it('never reads the rest of a warning or a caution as a note', async () => {
    const readBody = async (action: string) =>
      (await readItems({ itemType: 11, action })).items?.map((item) => [
        item.type,
        'text' in item ? item.text : undefined,
      ]);
    expect(await readBody('A\nWARNING: Do not\nexceed\n\nB')).toEqual([
      [ItemType.Note, 'A'],
      [ItemType.Warning, 'Do not'],
      [ItemType.Warning, 'exceed'],
      [ItemType.Note, 'B'],
    ]);
    expect(await readBody('Caution: A\nB\nWarning: C\nNote: D\nE')).toEqual([
      [ItemType.Caution, 'A'],
      [ItemType.Caution, 'B'],
      [ItemType.Warning, 'C'],
      [ItemType.Note, 'D'],
      [ItemType.Note, 'E'],
    ]);
    expect(await readBody('WARNING:\nDo not\nexceed')).toEqual([
      [ItemType.Warning, 'Do not'],
      [ItemType.Warning, 'exceed'],
    ]);
    expect(await readBody('CAUTION:\nWARNING: A')).toEqual([
      [ItemType.Note, 'CAUTION:'],
      [ItemType.Warning, 'A'],
    ]);
    expect(await readBody('WARNING:')).toEqual([[ItemType.Note, 'WARNING:']]);
    expect(await readBody('WARNING:\n\nDo not')).toEqual([
      [ItemType.Warning, 'Do not'],
    ]);
    expect(await readBody('WARNING: A\nCAUTION:\n\nNOTE:')).toEqual([
      [ItemType.Warning, 'A'],
      [ItemType.Warning, 'CAUTION:'],
      [ItemType.Note, 'NOTE:'],
    ]);
    expect(await readBody('تحذير: حريق\nاهبط\n\nبعد')).toEqual([
      [ItemType.Warning, 'حريق'],
      [ItemType.Warning, 'اهبط'],
      [ItemType.Note, 'بعد'],
    ]);
    expect(await readBody('تَنبيه:\nسطح ساخن')).toEqual([
      [ItemType.Caution, 'سطح ساخن'],
    ]);
  });

  it('joins a check of several lines, so it stays one to check', async () => {
    expect(
      await readItems({ title: 'Fuel\nselector', action: 'BOTH\n' }),
    ).toEqual({
      items: [
        {
          type: ItemType.Challenge,
          challenge: 'Fuel selector',
          response: 'BOTH',
        },
      ],
      problems: [[ReadCode.MultilineText, 0]],
    });
  });

  it('reads an item with no text as a blank, and an action alone as a challenge', async () => {
    expect(
      await readItems(
        {},
        { title: null, action: '\n\n' },
        { itemType: 11, title: ' ' },
        { action: 'OFF' },
      ),
    ).toEqual({
      items: [
        { type: ItemType.Blank },
        { type: ItemType.Blank },
        { type: ItemType.Blank },
        { type: ItemType.Challenge, challenge: 'OFF' },
      ],
      problems: [0, 1, 2, 3].map((index) => [ReadCode.MissingText, index]),
    });
  });

  it('reads a text with nothing to show as none', async () => {
    const mark = '\u200F';
    expect(
      await readItems(
        { title: mark, action: mark },
        { itemType: 11, title: mark, action: `Note\n${mark}` },
        { title: mark, action: 'OFF' },
        { title: 'Fuel', action: mark },
      ),
    ).toEqual({
      items: [
        { type: ItemType.Blank },
        { type: ItemType.Note, text: 'Note' },
        { type: ItemType.Challenge, challenge: 'OFF' },
        { type: ItemType.Challenge, challenge: 'Fuel' },
      ],
      problems: [
        [ReadCode.MissingText, 0],
        [ReadCode.MissingText, 2],
      ],
    });

    const { file, problems } = await read(buildContent([], { name: mark }));
    expect(file.groups).toEqual([]);
    expect(problems.map(({ code }) => code)).toEqual([ReadCode.MissingText]);
  });

  it('reports what it does not know of a checklist', async () => {
    const location = { groupIndex: 0, checklistIndex: 0 };
    const cases: [object, string, string[]][] = [
      [{ type: 7 }, Category.Normal, [ReadCode.UnknownType]],
      [{ subtype: 7 }, Category.Normal, [ReadCode.UnknownType]],
      [{ subtype: null }, Category.Normal, [ReadCode.UnknownType]],
      [
        { type: 2, subtype: 0, completionItem: 0 },
        Category.Emergency,
        [ReadCode.UnknownType],
      ],
      [{ type: 1, subtype: 4, completionItem: 0 }, Category.Abnormal, []],
      [
        { type: 1, subtype: 4 },
        Category.Abnormal,
        [ReadCode.CompletionLeftOut],
      ],
      [{ completionItem: 5 }, Category.Normal, [ReadCode.CompletionLeftOut]],
      [{ completionItem: 0 }, Category.Normal, [ReadCode.CompletionLeftOut]],
      [{ completionItem: null }, Category.Normal, []],
      [{ name: 'One\nTwo' }, Category.Normal, [ReadCode.MultilineText]],
    ];
    for (const [checklist, category, codes] of cases) {
      const { file, problems, hasErrors } = await read(
        buildContent([], checklist),
      );
      expect(file.groups[0]?.category).toBe(category);
      expect(problems).toEqual(
        codes.map((code) => ({ code, severity: Severity.Warning, location })),
      );
      expect(hasErrors).toBe(false);
    }
  });

  it('leaves out a checklist with no name', async () => {
    expect(await read(buildContent([{ title: 'A' }], { name: ' ' }))).toEqual({
      file: { ...empty, metadata: { name: 'Trainer' } },
      problems: [{ code: ReadCode.MissingText, severity: Severity.Error }],
      hasErrors: true,
    });
  });

  it('reports what is referred to and not there, and the other way round', async () => {
    const location = { groupIndex: 0, checklistIndex: 0 };
    const { file, problems, hasErrors } = await read(
      buildContent([{ title: 'A' }, { title: 'B' }], {
        checklistItems: ['gone', 'item-1'],
      }),
    );
    expect(file.groups[0]?.checklists[0]?.items).toEqual([
      { type: ItemType.Challenge, challenge: 'B' },
    ]);
    expect(problems).toEqual([
      { code: ReadCode.MissingReference, severity: Severity.Error, location },
      { code: ReadCode.LineOutsideChecklist, severity: Severity.Error },
    ]);
    expect(hasErrors).toBe(true);

    const binder = { uuid: 'binder', name: 'Trainer', checklists: ['gone'] };
    const other = await read(
      buildContent([], {}, { object: { binders: [binder] } }),
    );
    expect(other.file.groups).toEqual([]);
    expect(other.problems.map(({ code }) => code)).toEqual([
      ReadCode.MissingReference,
      ReadCode.LineOutsideChecklist,
    ]);
  });

  it('reads the first binder only', async () => {
    const list = { type: 0, subtype: 3, checklistItems: [] };
    const { file, problems } = await read(
      buildContent(
        [],
        {},
        {
          object: {
            checklists: [
              { ...list, uuid: 'a', name: 'A' },
              { ...list, uuid: 'b', name: 'B' },
            ],
            binders: [
              { uuid: '1', name: 'First', checklists: ['a'] },
              { uuid: '2', name: 'Second', checklists: ['b'] },
            ],
          },
        },
      ),
    );
    expect(file.metadata).toEqual({ name: 'First' });
    expect(file.groups.flatMap(({ checklists }) => checklists)).toEqual([
      { title: 'A', items: [] },
    ]);
    expect(problems).toEqual([
      { code: ReadCode.OtherBinderLeftOut, severity: Severity.Error },
    ]);
  });

  it('reads the checklists of a file with no binder', async () => {
    const { file, problems } = await read(
      buildContent([{ title: 'A' }], {}, { object: { binders: [] } }),
    );
    expect(file.metadata).toEqual({ name: 'Trainer' });
    expect(file.groups[0]?.checklists.length).toBe(1);
    expect(problems).toEqual([]);
  });

  it('reads a later version, with a warning', async () => {
    const { file, problems } = await read(
      buildContent([{ title: 'A' }], {}, { dataModelVersion: 2, added: true }),
    );
    expect(file.groups.length).toBe(1);
    expect(problems).toEqual([
      { code: ReadCode.UnknownRevision, severity: Severity.Warning },
    ]);
  });

  it('reads nothing from a file that is something else', async () => {
    const encode = (text: string) => new TextEncoder().encode(text);
    const fail = (code: string) => ({
      file: empty,
      problems: [{ code, severity: Severity.Error }],
      hasErrors: true,
    });
    for (const bytes of [new Uint8Array(), encode('{}'), encode('\x1f')]) {
      expect(await readGarminPilotFile(bytes, options)).toEqual(
        fail(ReadCode.WrongSignature),
      );
    }
    const files = [
      await compressGzip(encode('not a tar')),
      await compressGzip(packTarEntry('other.json', encode('{}'))),
      await compressGzip(
        packTarEntry('content.json', Uint8Array.of(0x22, 0xff, 0x22)),
      ),
      await encodeGarminPilot('{'),
      await encodeGarminPilot('null'),
      await encodeGarminPilot(
        JSON.stringify({ ...buildContent([]), type: 'other' }),
      ),
      await encodeGarminPilot(
        JSON.stringify(buildContent([])) + ' '.repeat(MAX_UNPACKED_LENGTH),
      ),
    ];
    for (const bytes of files) {
      expect(await readGarminPilotFile(bytes, options)).toEqual(
        fail(ReadCode.UnreadableContents),
      );
    }
  });

  it('never rejects, wherever a file is cut or changed', async () => {
    const { bytes } = await write(sample);
    const whole = await readGarminPilotFile(bytes, options);
    for (let length = 0; length < bytes.length; length += 1) {
      const { file, hasErrors } = await readGarminPilotFile(
        bytes.subarray(0, length),
        options,
      );
      expect([length, hasErrors, file]).toEqual([length, true, empty]);
    }
    for (let offset = 0; offset < bytes.length; offset += 1) {
      const changed = Uint8Array.from(bytes);
      changed[offset] = (changed[offset] ?? 0) ^ 0x55;
      const result = await readGarminPilotFile(changed, options);
      // A change to the time in the gzip header, or to its flags, loses nothing.
      if (!result.hasErrors) {
        expect(offset).toBeLessThan(10);
        expect(result).toEqual(whole);
      }
    }
  });
});

describe('seeded garminPilot files', () => {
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

  const buildSeededFile = (types: Parameters<typeof buildItem>[0]) =>
    buildFile(
      (
        [
          ['Preflight', Category.Normal],
          ['Takeoff/Cruise', Category.Normal],
          ['Landing', Category.Normal],
          ['Other', Category.Normal],
          ['Abnormal procedures', Category.Abnormal],
          ['Emergency procedures', Category.Emergency],
        ] as const
      )
        .filter(() => random(2) > 0)
        .map(([title, category]) => ({
          title,
          category,
          checklists: Array.from({ length: 1 + random(3) }, () => ({
            title: buildLine(),
            items: Array.from({ length: random(6) }, () => buildItem(types)),
          })),
        })),
      { name: buildLine() },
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
      const result = await writeChecklistFile(file, Format.GarminPilot);
      if (result.status === WriteStatus.Written) {
        expect(await readGarminPilotFile(result.bytes, options)).toEqual({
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
        Format.GarminPilot,
      );
      if (result.status === WriteStatus.Written) {
        const { file, hasErrors } = await readGarminPilotFile(
          result.bytes,
          options,
        );
        expect(hasErrors).toBe(false);
        expect(checklistFileSchema.safeParse(file).success).toBe(true);
      }
    }
  });
});
