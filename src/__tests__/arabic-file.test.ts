import { describe, expect, it } from 'vitest';

import * as checklists from '@/checklists.js';
import {
  Category,
  type ChecklistFile,
  type ChecklistItem,
  ClashKind,
  Format,
  type GuidanceSettings,
  ItemType,
  Language,
  LibraryStatus,
  OwnFormat,
  type ReadOptions,
  TextCode,
  WriteStatus,
} from '@/checklists.js';
import { decryptAesCbc } from '@/formats/aes-cbc.js';
import { encodeGarminAce } from '@/formats/garmin-ace.js';
import { decompressGzip } from '@/formats/gzip.js';
import { findTarEntry } from '@/formats/tar.js';

type Exports = typeof checklists;
type FunctionName = {
  [Name in keyof Exports]: Exports[Name] extends (...args: never[]) => unknown
    ? Name
    : never;
}[keyof Exports];

const LATIN = /\p{Script=Latin}/u;

/** The keys whose values are codes, which an app turns into words. */
const codeKeys: ReadonlySet<string> = new Set([
  'category',
  'code',
  'field',
  'format',
  'groupType',
  'kind',
  'language',
  'metadataChanged',
  'section',
  'severity',
  'status',
  'titleCategory',
  'type',
]);

const text = `الاسم: قوائم النادي
الطائرة: طائرة تدريب
التسجيل: ن-١٢٣٤٥
الوصف: للتدريب
الصانع: مصنع الطائرات
حقوق النشر: النادي

# الحالات الطبيعية
## قبل الإقلاع
### المحرك
! الخليط .... غني
تسخين المكربن .... بارد
  ملاحظة: راجع اللوحة.
> السرعة ٦٠ - ٦٥
-> تنبيه: سطح ساخن. <-

إيجاز الإقلاع

# الكهرباء {غير اعتيادية}
## عطل المولد
المُوَلِّد .... مفحوص

# الطوارئ
## حريق كهربائي
تحذير: اهبط في أقرب وقت ممكن.
مفتاح البطارية .... مغلق
المولد .... مُغلق
`;
const { file, problems: textProblems } = checklists.parseChecklistText(text);

// Text with every problem a line can have.
const brokenText = `الطراز: ١٧٢
الاسم: قوائم النادي
الاسم: قوائم
## حريق
# الطوارئ {عاجل}
البطارية .... مغلق
## حريق
#### المحرك
-> ## المحرك <-
          المولد .... مغلق
 المضخة .... مغلق
تحذير:
`;

/** A file with problems for the checks to find. */
const brokenFile: ChecklistFile = {
  formatVersion: 1,
  metadata: {},
  groups: [
    { title: 'الطوارئ', category: Category.Normal, checklists: [] },
    {
      title: 'الطوارئ',
      category: Category.Emergency,
      checklists: [
        { title: 'حريق', items: [] },
        {
          title: 'حَريق',
          items: [{ type: ItemType.Challenge, challenge: '\u202Eالبطارية' }],
        },
      ],
    },
  ],
};

const readOptions: ReadOptions = {
  groupTitles: {
    normal: 'الحالات الطبيعية',
    abnormal: 'الحالات غير الاعتيادية',
    emergency: 'حالات الطوارئ',
    preflight: 'قبل الطيران',
    takeoffCruise: 'الإقلاع',
    landing: 'الهبوط',
    other: 'أخرى',
  },
};

const settings: GuidanceSettings = {
  statuslessResponses: checklists.statuslessResponsePreset.value,
  valueChallenges: checklists.valueChallengePreset.value,
  completionPhrases: checklists.completionPhrasePreset.value,
  phases: [{ id: '١', category: Category.Normal, titles: ['الصعود'] }],
  maxChecks: 1,
  maxMemoryItems: 0,
};

/** Gives up to nine ids with no letter in them. */
function countIds() {
  let count = 0;
  return {
    randomBytes: (length: number) => {
      count += 1;
      return new Uint8Array(length).fill(count);
    },
  };
}

const library = checklists.fillChecklistIds(file, countIds());
const at = { groupIndex: 0, checklistIndex: 0 };
const entryId = library.groups[0]?.checklists[0]?.id ?? '';
const taken = attach();

function attach(): ChecklistFile {
  const result = checklists.attachToLibrary(file, at, library, entryId);
  if (result.status !== LibraryStatus.Attached) {
    throw new Error(result.status);
  }
  return result.file;
}

/** The file with another response to its first challenge. */
function changeResponse(changed: ChecklistFile, response: string) {
  const change = (item: ChecklistItem): ChecklistItem =>
    item.type === ItemType.Challenge && item.challenge === 'الخليط'
      ? { ...item, response }
      : item;
  return {
    ...changed,
    groups: changed.groups.map((group) => ({
      ...group,
      checklists: group.checklists.map((checklist) => ({
        ...checklist,
        items: checklist.items.map(change),
      })),
    })),
  };
}

// Both sides change the same line, so an update clashes.
const changedFile = changeResponse(taken, 'فقير');
const changedLibrary = changeResponse(library, 'مقطوع');

const listItems = ({ groups }: ChecklistFile) =>
  groups[0]?.checklists[0]?.items ?? [];

function getFirst({ groups }: ChecklistFile) {
  const checklist = groups[0]?.checklists[0];
  if (checklist === undefined) {
    throw new Error('No checklist');
  }
  return checklist;
}

const encode = (...lines: string[]) =>
  new TextEncoder().encode(lines.join('\r\n'));

const chklstBytes = encode(
  'CHKLST0.TITLE, الطوارئ: حريق كهربائي',
  'CHKLST0.LINE1, تحذير: اهبط',
  'CHKLST0.LINE2, البطارية - مغلق',
  'CHKLST0.LINE4, السرعة ٦٠ - ٦٥',
  'سطر',
  'CHKLST1.TITLE, قبل الإقلاع',
  'CHKLST1.LINE1, الخليط - غني',
);
const grtBytes = encode(
  'سطر',
  'LIST حريق كهربائي',
  'ITEM تحذير: اهبط',
  'ITEM البطارية - مغلق',
);
const aceBytes = encodeGarminAce(
  [
    'قوائم النادي',
    'طائرة تدريب',
    'ن-١٢٣٤٥',
    'مصنع الطائرات',
    'النادي',
    '<0',
    '(0قبل الإقلاع',
    'r0الخليط~غني',
    'سطر',
    ')',
    '>',
    '<0الطوارئ',
    '(0حريق كهربائي',
    'w0اهبط',
    ')',
    '>',
    'END',
  ]
    .map((line) => `${line}\r\n`)
    .join(''),
);

const formats = checklists.formatSchema.options;

async function write(format: Format, options = {}) {
  const result = await checklists.writeChecklistFile(file, format, options);
  return result.status === WriteStatus.Written ? result.bytes : undefined;
}

const writeOrThrow = async (format: Format, options = {}) => {
  const bytes = await write(format, options);
  if (bytes === undefined) {
    throw new Error(`No ${format} file`);
  }
  return bytes;
};

const parseJson = (bytes: Uint8Array | undefined): unknown =>
  JSON.parse(new TextDecoder().decode(bytes));

/** What an app is given, which its reader would turn back into item types. */
const unpack: Partial<Record<Format, (bytes: Uint8Array) => Promise<unknown>>> =
  {
    [Format.GarminPilot]: async (bytes) =>
      parseJson(findTarEntry(await decompressGzip(bytes), 'content.json')),
    [Format.Foreflight]: async (bytes) =>
      parseJson(
        await decryptAesCbc(
          bytes.subarray(16),
          new TextEncoder().encode('81e06e41a93f3848'),
          bytes.subarray(0, 16),
        ),
      ),
  };

/** Runs each function the package exports on the file, or on what another makes of it. */
const cases: Record<FunctionName, () => unknown> = {
  areItemListsEqual: () =>
    checklists.areItemListsEqual(listItems(file), listItems(changedFile)),
  areItemsEqual: () =>
    listItems(file).map((item) => checklists.areItemsEqual(item, item)),
  attachToLibrary: () => checklists.attachToLibrary(file, at, library, entryId),
  compareChecklistFiles: () =>
    checklists.compareChecklistFiles(brokenFile, changedFile),
  compareChecklists: () =>
    checklists.compareChecklists(getFirst(file), getFirst(changedFile)),
  compareItems: () =>
    checklists.compareItems(listItems(file), listItems(changedFile)),
  detectFormat: async () => ({
    format: await checklists.detectFormat(new TextEncoder().encode(text)),
  }),
  fillChecklistIds: () => checklists.fillChecklistIds(file, countIds()),
  findCategoryInTitle: () => ({
    category: checklists.findCategoryInTitle('الطوارئ'),
  }),
  findChecklistLanguage: () => ({
    language: checklists.findChecklistLanguage(file),
  }),
  findChecklistProblems: () => checklists.findChecklistProblems(brokenFile),
  findExportLosses: () =>
    formats.map((format) => checklists.findExportLosses(file, format)),
  findGuidanceCautions: () => checklists.findGuidanceCautions(file, settings),
  findLibraryStatus: () =>
    checklists.findLibraryStatus(changedFile, [changedLibrary]),
  foldText: () => checklists.foldText(text),
  formatChecklistText: () => checklists.formatChecklistText(taken),
  hasChecklistChanges: () =>
    checklists.hasChecklistChanges(
      checklists.compareChecklists(getFirst(file), getFirst(changedFile)),
    ),
  hasChecklistErrors: () =>
    checklists.hasChecklistErrors(checklists.findChecklistProblems(brokenFile)),
  // Takes no file: it says what each target is and carries.
  listFormats: () => checklists.listFormats().map(({ id }) => ({ format: id })),
  mergeChecklists: () =>
    checklists.mergeChecklists(
      getFirst(file),
      getFirst(changedFile),
      getFirst(changedLibrary),
    ),
  parseChecklistFile: () => checklists.parseChecklistFile(file),
  parseChecklistText: () => [
    checklists.parseChecklistText(text),
    checklists.parseChecklistText(brokenText),
  ],
  promoteToLibrary: () =>
    checklists.promoteToLibrary(changedFile, at, [changedLibrary], {
      newVersion: true,
    }),
  readAfsFile: () => checklists.readAfsFile(chklstBytes, readOptions),
  readChecklistFile: async () => [
    await checklists.readChecklistFile(
      new TextEncoder().encode(text),
      undefined,
      readOptions,
    ),
    await checklists.readChecklistFile(
      checklists.writeNclFile(file, 'قوائم').bytes,
      undefined,
      readOptions,
    ),
    await checklists.readChecklistFile(chklstBytes, undefined, readOptions),
  ],
  readDynonSkyviewFile: () =>
    checklists.readDynonSkyviewFile(chklstBytes, readOptions),
  readForeflightFile: async () =>
    checklists.readForeflightFile(
      await writeOrThrow(Format.Foreflight),
      readOptions,
    ),
  readGarminAceFile: () => checklists.readGarminAceFile(aceBytes, readOptions),
  readGarminPilotFile: async () =>
    checklists.readGarminPilotFile(
      await writeOrThrow(Format.GarminPilot),
      readOptions,
    ),
  readGrtFile: () => checklists.readGrtFile(grtBytes, readOptions),
  replaceCharacters: () =>
    checklists.replaceCharacters('البطارية، ٣٠٪', (character) =>
      /[ -~]/.test(character),
    ),
  takeLibraryUpdate: () =>
    checklists.takeLibraryUpdate(changedFile, at, [changedLibrary]),
  wrapLine: () => checklists.wrapLine('اهبط في أقرب وقت ممكن.', 10),
  writeChecklistFile: () =>
    Promise.all(
      formats.map(async (format) => {
        const { status, losses } = await checklists.writeChecklistFile(
          file,
          format,
        );
        // One id for every part: an id has no letter then, and nothing is read back.
        const bytes = await write(format, {
          randomBytes: (length: number) => new Uint8Array(length).fill(1),
        });
        const contents = bytes && (await unpack[format]?.(bytes));
        return { format, status, losses, contents };
      }),
    ),
  writeNclFile: () => {
    const { bytes, fileName } = checklists.writeNclFile(taken, 'قوائم النادي');
    return {
      stem: fileName.slice(0, -checklists.nclExtension.length),
      contents: parseJson(bytes),
    };
  },
};

/** Lists the texts with a Latin letter in a value, each with its path. */
function findLatin(value: unknown, path: string): string[] {
  if (typeof value === 'string') {
    return LATIN.test(value) ? [`${path}: ${value}`] : [];
  }
  if (value instanceof Uint8Array) {
    throw new Error(`${path} holds bytes, which hide their texts`);
  }
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, part]: [string, unknown]) =>
    codeKeys.has(key) && [part].flat().every((code) => typeof code === 'string')
      ? []
      : findLatin(part, `${path}.${key}`),
  );
}

describe('a file with no Latin letter', () => {
  it('has every construct, and is read with no problem', () => {
    expect(text).not.toMatch(LATIN);
    expect(brokenText).not.toMatch(LATIN);
    expect(findLatin([file, brokenFile, readOptions], 'given')).toEqual([]);
    expect(textProblems).toEqual([]);
    expect(Object.keys(file.metadata)).toHaveLength(6);
    expect(file.groups.map(({ category }) => category)).toEqual([
      Category.Normal,
      Category.Abnormal,
      Category.Emergency,
    ]);
    const items = file.groups.flatMap((group) =>
      group.checklists.flatMap((checklist) => checklist.items),
    );
    expect(new Set(items.map(({ type }) => type))).toEqual(
      new Set(Object.values(ItemType)),
    );
    expect(items.some((item) => 'memory' in item)).toBe(true);
    expect(items.some((item) => 'indent' in item)).toBe(true);
    expect(items.some((item) => 'centered' in item)).toBe(true);
  });

  it('has a case for every function the package exports', () => {
    const functions = Object.entries(checklists)
      .filter(([, exported]) => typeof exported === 'function')
      .map(([name]) => name);
    expect(Object.keys(cases).sort()).toEqual(functions.sort());
  });

  it('gives the cases problems, a clash and codes to return', () => {
    const { problems } = checklists.parseChecklistText(brokenText);
    expect(new Set(problems.map(({ code }) => code))).toEqual(
      new Set(Object.values(TextCode)),
    );
    expect(
      checklists.takeLibraryUpdate(changedFile, at, [changedLibrary]),
    ).toMatchObject({
      status: LibraryStatus.Updated,
      clashes: [{ kind: ClashKind.Items }],
    });
    expect(cases.findChecklistLanguage()).toEqual({
      language: Language.Arabic,
    });
    expect(cases.findCategoryInTitle()).toEqual({
      category: Category.Emergency,
    });
  });

  it('is found to be checklist text', async () => {
    expect(await cases.detectFormat()).toEqual({
      format: OwnFormat.ChecklistText,
    });
  });

  it.each(Object.entries(cases))(
    'gets no English back from %s',
    async (name, run) => {
      const result = await run();
      expect([undefined, '', []]).not.toContainEqual(result);
      expect(findLatin(result, name)).toEqual([]);
    },
  );

  it('is written for the apps, and for no display', async () => {
    for (const { id, characters } of checklists.listFormats()) {
      const { status } = await checklists.writeChecklistFile(file, id);
      expect(status, id).toBe(
        characters ? WriteStatus.NotShown : WriteStatus.Written,
      );
    }
  });
});
