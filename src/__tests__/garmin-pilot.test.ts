import { describe, expect, it } from 'vitest';

import {
  type ChecklistCategory,
  type ChecklistFile,
  type ChecklistGroup,
  type ChecklistItem,
  type ChecklistMetadata,
  type ReadOptions,
  type WriteOptions,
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

const check: ChecklistItem = { type: 'challenge', challenge: 'A' };

function buildFile(
  groups: ChecklistGroup[],
  metadata: ChecklistMetadata = { name: 'Trainer' },
): ChecklistFile {
  return { formatVersion: 1, metadata, groups };
}

function buildGroup(
  title: string,
  category: ChecklistCategory = 'normal',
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

async function write(file: ChecklistFile) {
  const result = await writeChecklistFile(file, 'garminPilot', countIds());
  if (result.status !== 'written') {
    throw new Error(result.status);
  }
  expect(result.losses).toEqual(findExportLosses(file, 'garminPilot'));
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
    buildFile([buildGroup('Other', 'normal', items)]),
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
      { code: 'missingName', field: 'makeAndModel' },
      { code: 'metadataLeftOut', field: 'registration' },
      { code: 'groupTitleReplaced', groupIndex: 0, section: 'other' },
      { code: 'indentLeftOut', ...normal, itemIndex: 2, indent: 1 },
      { code: 'blankLeftOut', ...normal, itemIndex: 3 },
      {
        code: 'itemTypeSpelledOut',
        groupIndex: 1,
        checklistIndex: 0,
        itemIndex: 0,
        type: 'warning',
      },
    ]);
  });

  it('gives every part its own id when no random source is given', async () => {
    const result = await writeChecklistFile(sample, 'garminPilot');
    const bytes = result.status === 'written' ? result.bytes : undefined;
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
    const cases: [string, ChecklistCategory, number[], string | undefined][] = [
      ['Preflight', 'normal', [0, 0], undefined],
      ['Pre-flight', 'normal', [0, 0], undefined],
      ['Preflight inspection', 'normal', [0, 0], 'preflight'],
      ['Pré-flight checks', 'normal', [0, 0], 'preflight'],
      ['Takeoff/Cruise', 'normal', [0, 1], undefined],
      ['Before take-off', 'normal', [0, 1], 'takeoffCruise'],
      ['Cruise', 'normal', [0, 1], 'takeoffCruise'],
      ['Takeoff and cruise', 'normal', [0, 1], 'takeoffCruise'],
      ['landing', 'normal', [0, 2], undefined],
      ['Before landing', 'normal', [0, 2], 'landing'],
      ['Other', 'normal', [0, 3], undefined],
      ['Normal', 'normal', [0, 3], 'other'],
      ['Takeoff and landing', 'normal', [0, 3], 'other'],
      ['قبل الطيران', 'normal', [0, 0], 'preflight'],
      ['قبل الإقلاع', 'normal', [0, 1], 'takeoffCruise'],
      ['الطيران المستوي', 'normal', [0, 1], 'takeoffCruise'],
      ['قبل الطيران المستقيم', 'normal', [0, 1], 'takeoffCruise'],
      ['بعد الهبوط', 'normal', [0, 2], 'landing'],
      ['الإقلاع والهبوط', 'normal', [0, 3], 'other'],
      ['Abnormal', 'abnormal', [1, 4], undefined],
      ['Landing gear', 'abnormal', [1, 4], 'abnormal'],
      ['EMERGENCY', 'emergency', [2, 4], undefined],
      ['Engine fires', 'emergency', [2, 4], 'emergency'],
    ];
    for (const [title, category, place, section] of cases) {
      const { object, losses } = await write(
        buildFile([buildGroup(title, category)]),
      );
      const list = object?.checklists[0];
      expect([title, list?.type, list?.subtype]).toEqual([title, ...place]);
      expect(losses).toEqual(
        section ? [{ code: 'groupTitleReplaced', groupIndex: 0, section }] : [],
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
      { type: 'note', text: 'تَحذير: حريق' },
      { type: 'note', text: 'إنذار: حريق' },
    ]);
    expect(written).toEqual([
      [11, '', 'NOTE: تَحذير: حريق'],
      [11, '', 'إنذار: حريق'],
    ]);
  });

  it('goes on to the next checklist after a normal one only', async () => {
    const { object } = await write(
      buildFile([
        buildGroup('Other'),
        buildGroup('Abnormal', 'abnormal'),
        buildGroup('Emergency', 'emergency'),
      ]),
    );
    expect(
      object?.checklists.map(({ completionItem }) => completionItem),
    ).toEqual([1, 0, 0]);
  });

  it('writes each type of item', async () => {
    const location = { groupIndex: 0, checklistIndex: 0 };
    const { written, losses } = await writeItems([
      { type: 'challenge', challenge: 'A', response: 'B' },
      { type: 'challenge', challenge: 'A' },
      { type: 'title', text: 'A' },
      { type: 'note', text: 'A' },
      { type: 'caution', text: 'A' },
      { type: 'warning', text: 'A' },
      { type: 'text', text: 'A' },
      { type: 'blank' },
      { type: 'note', text: 'A', indent: 2 },
      { type: 'note', text: 'A', centered: true },
      { type: 'note', text: 'Caution: A' },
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
        code: 'itemTypeSpelledOut',
        ...location,
        itemIndex: 4,
        type: 'caution',
      },
      {
        code: 'itemTypeSpelledOut',
        ...location,
        itemIndex: 5,
        type: 'warning',
      },
      { code: 'itemTypeLeftOut', ...location, itemIndex: 6, type: 'text' },
      { code: 'blankLeftOut', ...location, itemIndex: 7 },
      { code: 'indentLeftOut', ...location, itemIndex: 8, indent: 2 },
      { code: 'centeringLeftOut', ...location, itemIndex: 9 },
      { code: 'itemTypeSpelledOut', ...location, itemIndex: 10, type: 'note' },
    ]);
  });

  it('writes any character as it is', async () => {
    const text = 'خليط ½ – “3,000” ~ | ✈️';
    const { written, losses } = await writeItems([{ type: 'note', text }]);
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
        [{ code: 'metadataLeftOut', field: 'makeAndModel' }],
      ],
      [
        { makeAndModel: 'Trainer' },
        'Trainer',
        [{ code: 'missingName', field: 'makeAndModel' }],
      ],
      [
        { registration: 'N12345', copyright: 'Club' },
        'N12345',
        [
          { code: 'missingName', field: 'registration' },
          { code: 'metadataLeftOut', field: 'copyright' },
        ],
      ],
      [{}, '', [{ code: 'missingName' }]],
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
        { title: 'Landing', category: 'normal', checklists: [] },
        buildGroup('Other', 'normal', []),
      ]),
    );
    expect(object?.checklists.length).toBe(1);
    expect(object?.checklistItems).toEqual([]);
    expect(losses).toEqual([{ code: 'emptyGroupLeftOut', groupIndex: 0 }]);
  });

  it('makes no file when there is no checklist', async () => {
    expect(await writeChecklistFile(buildFile([]), 'garminPilot')).toEqual({
      status: 'nothingToWrite',
      losses: [],
    });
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
            category: 'normal',
            checklists: [
              {
                title: 'Before takeoff',
                items: [
                  { type: 'challenge', challenge: 'Mixture', response: 'RICH' },
                  {
                    type: 'challenge',
                    challenge: 'Carburetor Heat',
                    response: 'COLD',
                  },
                  { type: 'note', text: 'Check the placard.' },
                  { type: 'challenge', challenge: 'Takeoff briefing' },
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
      ['Landing', 'normal', 'AC'],
      ['Emergency procedures', 'emergency', 'B'],
      ['Abnormal procedures', 'abnormal', 'D'],
      ['Preflight', 'normal', 'E'],
      ['Takeoff/Cruise', 'normal', 'F'],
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
      live.map(({ title }) => ({ type: 'challenge', challenge: title.trim() })),
    );
    expect(problems).toEqual(
      live.map((_, index) => ['liveDataLeftOut', index]),
    );
  });

  it('reads an item of an unknown type as a challenge', async () => {
    expect(await readItems({ itemType: 12, title: 'A', action: 'B' })).toEqual({
      items: [{ type: 'challenge', challenge: 'A', response: 'B' }],
      problems: [['unknownType', 0]],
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
        { type: 'title', text: 'Fuel' },
        { type: 'note', text: 'One' },
        { type: 'note', text: 'Two' },
        { type: 'title', text: 'Fuel' },
        { type: 'note', text: 'One' },
        { type: 'title', text: 'Fuel' },
        { type: 'note', text: 'One' },
      ],
      problems: [['multilineText', 0]],
    });
  });

  it('never reads the rest of a warning or a caution as a note', async () => {
    const readBody = async (action: string) =>
      (await readItems({ itemType: 11, action })).items?.map((item) => [
        item.type,
        'text' in item ? item.text : undefined,
      ]);
    expect(await readBody('A\nWARNING: Do not\nexceed\n\nB')).toEqual([
      ['note', 'A'],
      ['warning', 'Do not'],
      ['warning', 'exceed'],
      ['note', 'B'],
    ]);
    expect(await readBody('Caution: A\nB\nWarning: C\nNote: D\nE')).toEqual([
      ['caution', 'A'],
      ['caution', 'B'],
      ['warning', 'C'],
      ['note', 'D'],
      ['note', 'E'],
    ]);
    expect(await readBody('WARNING:\nDo not\nexceed')).toEqual([
      ['warning', 'Do not'],
      ['warning', 'exceed'],
    ]);
    expect(await readBody('CAUTION:\nWARNING: A')).toEqual([
      ['note', 'CAUTION:'],
      ['warning', 'A'],
    ]);
    expect(await readBody('WARNING:')).toEqual([['note', 'WARNING:']]);
    expect(await readBody('WARNING:\n\nDo not')).toEqual([
      ['warning', 'Do not'],
    ]);
    expect(await readBody('WARNING: A\nCAUTION:\n\nNOTE:')).toEqual([
      ['warning', 'A'],
      ['warning', 'CAUTION:'],
      ['note', 'NOTE:'],
    ]);
    expect(await readBody('تحذير: حريق\nاهبط\n\nبعد')).toEqual([
      ['warning', 'حريق'],
      ['warning', 'اهبط'],
      ['note', 'بعد'],
    ]);
    expect(await readBody('تَنبيه:\nسطح ساخن')).toEqual([
      ['caution', 'سطح ساخن'],
    ]);
  });

  it('joins a check of several lines, so it stays one to check', async () => {
    expect(
      await readItems({ title: 'Fuel\nselector', action: 'BOTH\n' }),
    ).toEqual({
      items: [
        { type: 'challenge', challenge: 'Fuel selector', response: 'BOTH' },
      ],
      problems: [['multilineText', 0]],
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
        { type: 'blank' },
        { type: 'blank' },
        { type: 'blank' },
        { type: 'challenge', challenge: 'OFF' },
      ],
      problems: [0, 1, 2, 3].map((index) => ['missingText', index]),
    });
  });

  it('reports what it does not know of a checklist', async () => {
    const location = { groupIndex: 0, checklistIndex: 0 };
    const cases: [object, string, string[]][] = [
      [{ type: 7 }, 'normal', ['unknownType']],
      [{ subtype: 7 }, 'normal', ['unknownType']],
      [{ subtype: null }, 'normal', ['unknownType']],
      [
        { type: 2, subtype: 0, completionItem: 0 },
        'emergency',
        ['unknownType'],
      ],
      [{ type: 1, subtype: 4, completionItem: 0 }, 'abnormal', []],
      [{ type: 1, subtype: 4 }, 'abnormal', ['completionLeftOut']],
      [{ completionItem: 5 }, 'normal', ['completionLeftOut']],
      [{ completionItem: 0 }, 'normal', ['completionLeftOut']],
      [{ completionItem: null }, 'normal', []],
      [{ name: 'One\nTwo' }, 'normal', ['multilineText']],
    ];
    for (const [checklist, category, codes] of cases) {
      const { file, problems, hasErrors } = await read(
        buildContent([], checklist),
      );
      expect(file.groups[0]?.category).toBe(category);
      expect(problems).toEqual(
        codes.map((code) => ({ code, severity: 'warning', location })),
      );
      expect(hasErrors).toBe(false);
    }
  });

  it('leaves out a checklist with no name', async () => {
    expect(await read(buildContent([{ title: 'A' }], { name: ' ' }))).toEqual({
      file: { ...empty, metadata: { name: 'Trainer' } },
      problems: [{ code: 'missingText', severity: 'error' }],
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
      { type: 'challenge', challenge: 'B' },
    ]);
    expect(problems).toEqual([
      { code: 'missingReference', severity: 'error', location },
      { code: 'lineOutsideChecklist', severity: 'error' },
    ]);
    expect(hasErrors).toBe(true);

    const binder = { uuid: 'binder', name: 'Trainer', checklists: ['gone'] };
    const other = await read(
      buildContent([], {}, { object: { binders: [binder] } }),
    );
    expect(other.file.groups).toEqual([]);
    expect(other.problems.map(({ code }) => code)).toEqual([
      'missingReference',
      'lineOutsideChecklist',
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
      { code: 'otherBinderLeftOut', severity: 'error' },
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
      { code: 'unknownRevision', severity: 'warning' },
    ]);
  });

  it('reads nothing from a file that is something else', async () => {
    const encode = (text: string) => new TextEncoder().encode(text);
    const fail = (code: string) => ({
      file: empty,
      problems: [{ code, severity: 'error' }],
      hasErrors: true,
    });
    for (const bytes of [new Uint8Array(), encode('{}'), encode('\x1f')]) {
      expect(await readGarminPilotFile(bytes, options)).toEqual(
        fail('wrongSignature'),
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
        fail('unreadableContents'),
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
    '✈️',
    '-',
    '~',
  ];
  const buildLine = () =>
    Array.from({ length: 1 + random(4) }, () => pick(words)).join(' ');

  function buildItem(
    types: readonly Exclude<ChecklistItem['type'], 'blank'>[],
  ): ChecklistItem {
    const type = pick(types);
    return type === 'challenge'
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
          ['Preflight', 'normal'],
          ['Takeoff/Cruise', 'normal'],
          ['Landing', 'normal'],
          ['Other', 'normal'],
          ['Abnormal procedures', 'abnormal'],
          ['Emergency procedures', 'emergency'],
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
        'challenge',
        'title',
        'note',
        'caution',
        'warning',
      ]);
      const result = await writeChecklistFile(file, 'garminPilot');
      if (result.status === 'written') {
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
        buildSeededFile(['challenge', 'text']),
        'garminPilot',
      );
      if (result.status === 'written') {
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
