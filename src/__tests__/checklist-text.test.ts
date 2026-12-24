import { describe, expect, it } from 'vitest';

import {
  Category,
  type ChecklistFile,
  type ChecklistItem,
  type ChecklistTextOptions,
  ItemType,
  Language,
  LossCode,
  Severity,
  TextCode,
  checklistFileSchema,
  checklistTextOptionsSchema,
  formatChecklistText,
  lineSchema,
  memoryMarkerSchema,
  parseChecklistText,
} from '@/checklists.js';

// The four challenges and their responses are the examples of GAMA Specification No. 1,
// §3.5 and §4.5. Everything else is ours.
const sample = `Aircraft: Trainer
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

const sampleFile: ChecklistFile = {
  formatVersion: 1,
  metadata: { makeAndModel: 'Trainer', registration: 'N12345' },
  groups: [
    {
      title: 'Normal',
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
            { type: ItemType.Note, text: 'Check the placard.', indent: 1 },
            { type: ItemType.Challenge, challenge: 'Takeoff briefing' },
          ],
        },
      ],
    },
    {
      title: 'Emergency',
      category: Category.Emergency,
      checklists: [
        {
          title: 'Electrical fire',
          items: [
            { type: ItemType.Warning, text: 'Land as soon as possible.' },
            {
              type: ItemType.Challenge,
              challenge: 'Battery Switch',
              response: 'OFF',
            },
            {
              type: ItemType.Challenge,
              challenge: 'Generator',
              response: 'OFF',
            },
          ],
        },
      ],
    },
  ],
};

// The same sample in Arabic, with no Latin letter in it. The words are ours.
const arabicSample = `الطائرة: طائرة تدريب
التسجيل: ن-١٢٣٤٥

# الحالات الطبيعية
## قبل الإقلاع
الخليط ........... غني
تسخين المكربن .... بارد
  ملاحظة: راجع اللوحة.
إيجاز الإقلاع

# الطوارئ
## حريق كهربائي
تحذير: اهبط في أقرب وقت ممكن.
مفتاح البطارية .... مغلق
المولد ............ مغلق
`;

const arabicSampleFile: ChecklistFile = {
  formatVersion: 1,
  metadata: { makeAndModel: 'طائرة تدريب', registration: 'ن-١٢٣٤٥' },
  groups: [
    {
      title: 'الحالات الطبيعية',
      category: Category.Normal,
      checklists: [
        {
          title: 'قبل الإقلاع',
          items: [
            {
              type: ItemType.Challenge,
              challenge: 'الخليط',
              response: 'غني',
            },
            {
              type: ItemType.Challenge,
              challenge: 'تسخين المكربن',
              response: 'بارد',
            },
            { type: ItemType.Note, text: 'راجع اللوحة.', indent: 1 },
            { type: ItemType.Challenge, challenge: 'إيجاز الإقلاع' },
          ],
        },
      ],
    },
    {
      title: 'الطوارئ',
      category: Category.Emergency,
      checklists: [
        {
          title: 'حريق كهربائي',
          items: [
            { type: ItemType.Warning, text: 'اهبط في أقرب وقت ممكن.' },
            {
              type: ItemType.Challenge,
              challenge: 'مفتاح البطارية',
              response: 'مغلق',
            },
            {
              type: ItemType.Challenge,
              challenge: 'المولد',
              response: 'مغلق',
            },
          ],
        },
      ],
    },
  ],
};

/** The text `formatChecklistText` writes. */
function formatText(file: ChecklistFile, options?: ChecklistTextOptions) {
  return formatChecklistText(file, options).text;
}

/** Reads the items of one checklist written under a group and a checklist heading. */
function parseItems(lines: string, options?: ChecklistTextOptions) {
  const { file, problems } = parseChecklistText(
    `# Normal\n## List\n${lines}`,
    options,
  );
  return { items: file.groups[0]?.checklists[0]?.items, problems };
}

function buildFile(
  items: ChecklistItem[],
  title = 'Normal',
  category: Category = Category.Normal,
): ChecklistFile {
  return {
    formatVersion: 1,
    metadata: {},
    groups: [{ title, category, checklists: [{ title: 'List', items }] }],
  };
}

describe('parseChecklistText', () => {
  it('reads the sample', () => {
    expect(parseChecklistText(sample)).toEqual({
      file: sampleFile,
      problems: [],
      hasErrors: false,
    });
  });

  it('reads the sample in Arabic', () => {
    expect(parseChecklistText(arabicSample)).toEqual({
      file: arabicSampleFile,
      problems: [],
      hasErrors: false,
    });
  });

  it('reads empty text as a file with nothing in it', () => {
    expect(parseChecklistText('')).toEqual({
      file: { formatVersion: 1, metadata: {}, groups: [] },
      problems: [],
      hasErrors: false,
    });
  });

  it('reads CRLF line ends and a byte order mark', () => {
    const windows = `\uFEFF${sample.replaceAll('\n', '\r\n')}`;
    expect(parseChecklistText(windows).file).toEqual(sampleFile);
    expect(parseChecklistText(windows).problems).toEqual([]);
  });

  describe('metadata', () => {
    it('reads every key in any case', () => {
      const { file, problems } = parseChecklistText(
        'name: Club checklist\nAIRCRAFT : Trainer\nRegistration:N12345\nDescription: Revision 2: draft\nMANUFACTURER: Maker\ncopyright: Club\n',
      );
      expect(problems).toEqual([]);
      expect(file.metadata).toEqual({
        name: 'Club checklist',
        makeAndModel: 'Trainer',
        registration: 'N12345',
        description: 'Revision 2: draft',
        manufacturer: 'Maker',
        copyright: 'Club',
      });
    });

    it('reports an unknown key', () => {
      const { file, problems } = parseChecklistText('Tail: N12345\n');
      expect(file.metadata).toEqual({});
      expect(problems).toEqual([
        {
          code: TextCode.UnknownMetadataKey,
          severity: Severity.Error,
          line: 1,
          column: 1,
        },
      ]);
    });

    it('reads every key in Arabic, and reports one it does not know', () => {
      const { file, problems } = parseChecklistText(
        'الاسم: قائمة النادي\nالطائرة : طائرة تدريب\nالتَّسجيل: ٱ-١٢\nالوصف: مسودة: ٢\nالشركة المصنعة: الصانع\nحقوق النشر: النادي\nالمالك: النادي\n',
      );
      expect(file.metadata).toEqual({
        name: 'قائمة النادي',
        makeAndModel: 'طائرة تدريب',
        registration: 'ٱ-١٢',
        description: 'مسودة: ٢',
        manufacturer: 'الصانع',
        copyright: 'النادي',
      });
      expect(problems).toEqual([
        {
          code: TextCode.UnknownMetadataKey,
          severity: Severity.Error,
          line: 7,
          column: 1,
        },
      ]);
    });

    it('takes a key in either language as the same key', () => {
      const { file, problems } = parseChecklistText(
        'الطائرة: Trainer\nAircraft: Tourer\n',
      );
      expect(file.metadata).toEqual({ makeAndModel: 'Trainer' });
      expect(problems.map(({ code }) => code)).toEqual([
        TextCode.DuplicateMetadataKey,
      ]);
    });

    it('keeps the first value of a key given twice', () => {
      const { file, problems } = parseChecklistText(
        'Aircraft: Trainer\n\nAircraft: Tourer\n',
      );
      expect(file.metadata).toEqual({ makeAndModel: 'Trainer' });
      expect(problems).toEqual([
        {
          code: TextCode.DuplicateMetadataKey,
          severity: Severity.Error,
          line: 3,
          column: 1,
        },
      ]);
    });

    it('reports a key with no value', () => {
      expect(parseChecklistText('Aircraft:\n').problems).toEqual([
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 1,
          column: 1,
        },
      ]);
    });

    it('reports any other line before the first heading', () => {
      expect(parseChecklistText('  Mixture .... RICH\n').problems).toEqual([
        {
          code: TextCode.ItemOutsideChecklist,
          severity: Severity.Error,
          line: 1,
          column: 3,
        },
      ]);
    });

    it('reads a key: value line after a heading as an item', () => {
      const { items, problems } = parseItems('Aircraft: Trainer');
      expect(problems).toEqual([]);
      expect(items).toEqual([
        { type: ItemType.Challenge, challenge: 'Aircraft: Trainer' },
      ]);
    });
  });

  describe('groups', () => {
    it('takes the category its title names, else normal', () => {
      const { file } = parseChecklistText(
        '# Ground\n# Abnormal procedures\n# EMERGENCY\n# Non-normal\n',
      );
      expect(file.groups.map(({ category }) => category)).toEqual([
        Category.Normal,
        Category.Abnormal,
        Category.Emergency,
        Category.Abnormal,
      ]);
    });

    it('takes the category of a tag, which is not part of the title', () => {
      const { file, problems } = parseChecklistText(
        '# Engine failures {emergency}\n# Ground { Abnormal }\n# Emergency {normal}\n',
      );
      expect(problems).toEqual([]);
      expect(
        file.groups.map(({ title, category }) => [title, category]),
      ).toEqual([
        ['Engine failures', Category.Emergency],
        ['Ground', Category.Abnormal],
        ['Emergency', Category.Normal],
      ]);
    });

    it('takes the category of an Arabic title or tag', () => {
      const { file, problems } = parseChecklistText(
        '# الطوارئ\n# المحرك {طوارئ}\n# المحرك {غير اعتيادية}\n# الطوارئ {طبيعية}\n# المحرك {الطوارئ}\n# Engine { Emergencies }\n',
      );
      expect(problems).toEqual([]);
      expect(
        file.groups.map(({ title, category }) => [title, category]),
      ).toEqual([
        ['الطوارئ', Category.Emergency],
        ['المحرك', Category.Emergency],
        ['المحرك', Category.Abnormal],
        ['الطوارئ', Category.Normal],
        ['المحرك', Category.Emergency],
        ['Engine', Category.Emergency],
      ]);
    });

    it('reports a tag with more in it than a category', () => {
      const { file, problems } = parseChecklistText(
        '# المحرك {حالات الطوارئ}\n# Engine {emergency normal}\n# Engine {}\n',
      );
      expect(file.groups.map(({ category }) => category)).toEqual([
        Category.Normal,
        Category.Normal,
        Category.Normal,
      ]);
      expect(problems.map(({ code }) => code)).toEqual([
        TextCode.UnknownCategory,
        TextCode.UnknownCategory,
        TextCode.UnknownCategory,
      ]);
    });

    it('reports a tag that names no category, at its brace', () => {
      const { file, problems } = parseChecklistText('# Emergency {urgent}\n');
      expect(file.groups).toEqual([
        { title: 'Emergency', category: Category.Emergency, checklists: [] },
      ]);
      expect(problems).toEqual([
        {
          code: TextCode.UnknownCategory,
          severity: Severity.Error,
          line: 1,
          column: 13,
        },
      ]);
    });

    it('keeps an escaped brace in the title', () => {
      const { file, problems } = parseChecklistText('# Ground \\{emergency}\n');
      expect(problems).toEqual([]);
      expect(file.groups).toEqual([
        {
          title: 'Ground {emergency}',
          category: Category.Emergency,
          checklists: [],
        },
      ]);
    });

    it('reports a heading with no title, and a tag with none before it', () => {
      const { file, problems } = parseChecklistText(
        '#\n# {emergency}\n# Normal\n##\n',
      );
      expect(file.groups).toEqual([
        { title: 'Normal', category: Category.Normal, checklists: [] },
      ]);
      expect(problems).toEqual([
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 1,
          column: 1,
        },
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 2,
          column: 1,
        },
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 4,
          column: 1,
        },
      ]);
    });

    it('reports a checklist before any group, and its items', () => {
      const { file, problems } = parseChecklistText(
        '## Before takeoff\nMixture .... RICH\n',
      );
      expect(file.groups).toEqual([]);
      expect(problems).toEqual([
        {
          code: TextCode.ChecklistOutsideGroup,
          severity: Severity.Error,
          line: 1,
          column: 1,
        },
        {
          code: TextCode.ItemOutsideChecklist,
          severity: Severity.Error,
          line: 2,
          column: 1,
        },
      ]);
    });

    it('reports an item between a group heading and its first checklist', () => {
      const { problems } = parseChecklistText(
        '# Normal\n## Before takeoff\nMixture .... RICH\n# Emergency\nGenerator .... OFF\n',
      );
      expect(problems).toEqual([
        {
          code: TextCode.ItemOutsideChecklist,
          severity: Severity.Error,
          line: 5,
          column: 1,
        },
      ]);
    });

    it('reads a heading whatever its indent', () => {
      const { file, problems } = parseChecklistText(
        '    # Normal\n\t## Before takeoff\n',
      );
      expect(problems).toEqual([]);
      expect(file.groups[0]?.checklists[0]?.title).toBe('Before takeoff');
    });
  });

  describe('items', () => {
    it('reads a challenge with and without a response', () => {
      expect(
        parseItems(
          'Mixture .... RICH\nMixture .. RICH\nMixture\t........\tRICH\nMixture ....\nMixture',
        ).items,
      ).toEqual([
        { type: ItemType.Challenge, challenge: 'Mixture', response: 'RICH' },
        { type: ItemType.Challenge, challenge: 'Mixture', response: 'RICH' },
        { type: ItemType.Challenge, challenge: 'Mixture', response: 'RICH' },
        { type: ItemType.Challenge, challenge: 'Mixture' },
        { type: ItemType.Challenge, challenge: 'Mixture' },
      ]);
    });

    it('parts a line at its first leader only', () => {
      expect(parseItems('Flaps .... UP .... then check').items).toEqual([
        {
          type: ItemType.Challenge,
          challenge: 'Flaps',
          response: 'UP .... then check',
        },
      ]);
    });

    it('takes dots with no space before, one dot, or no space after, as text', () => {
      expect(
        parseItems('Wait... RICH\nMixture . RICH\nMixture ..RICH\n.. RICH')
          .items,
      ).toEqual([
        { type: ItemType.Challenge, challenge: 'Wait... RICH' },
        { type: ItemType.Challenge, challenge: 'Mixture . RICH' },
        { type: ItemType.Challenge, challenge: 'Mixture ..RICH' },
        { type: ItemType.Challenge, challenge: '.. RICH' },
      ]);
    });

    it('reads a title, text, a note, a caution and a warning', () => {
      const { items, problems } = parseItems(
        '### Engine\n> Both magnetos\nNOTE: Check the placard.\ncaution: Hot surface.\nWarning : Land now.\n>Close',
      );
      expect(problems).toEqual([]);
      expect(items).toEqual([
        { type: ItemType.Title, text: 'Engine' },
        { type: ItemType.Text, text: 'Both magnetos' },
        { type: ItemType.Note, text: 'Check the placard.' },
        { type: ItemType.Caution, text: 'Hot surface.' },
        { type: ItemType.Warning, text: 'Land now.' },
        { type: ItemType.Text, text: 'Close' },
      ]);
    });

    it('reads the Arabic keywords, whatever their marks', () => {
      const { items, problems } = parseItems(
        'تحذير: اهبط فورا\n  تَنبيه: سطح ساخن\n-> ملاحـظة : انظر اللوحة <-\nإنذار: حريق\nالتحذير: حريق',
      );
      expect(problems).toEqual([]);
      expect(items).toEqual([
        { type: ItemType.Warning, text: 'اهبط فورا' },
        { type: ItemType.Caution, text: 'سطح ساخن', indent: 1 },
        { type: ItemType.Note, text: 'انظر اللوحة', centered: true },
        { type: ItemType.Challenge, challenge: 'إنذار: حريق' },
        { type: ItemType.Challenge, challenge: 'التحذير: حريق' },
      ]);
    });

    it('reads a keyword as one only at the start of a line', () => {
      expect(parseItems('Read the NOTE: twice').items).toEqual([
        { type: ItemType.Challenge, challenge: 'Read the NOTE: twice' },
      ]);
    });

    it('reports a marker with nothing after it', () => {
      const { items, problems } = parseItems(
        '###\n>\nNOTE:\n  WARNING:   \n-> <-\n-> NOTE: <-',
      );
      expect(items).toEqual([]);
      expect(problems).toEqual([
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 3,
          column: 1,
        },
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 4,
          column: 1,
        },
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 5,
          column: 1,
        },
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 6,
          column: 3,
        },
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 7,
          column: 1,
        },
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 8,
          column: 4,
        },
      ]);
    });

    it('reports a heading of four or more', () => {
      const { items, problems } = parseItems('#### Engine\n  ##### Engine');
      expect(items).toEqual([]);
      expect(problems).toEqual([
        {
          code: TextCode.HeadingTooDeep,
          severity: Severity.Error,
          line: 3,
          column: 1,
        },
        {
          code: TextCode.HeadingTooDeep,
          severity: Severity.Error,
          line: 4,
          column: 3,
        },
      ]);
    });

    it('reads a line that starts with # and no space as a challenge', () => {
      expect(parseItems('#2 engine .... OFF').items).toEqual([
        { type: ItemType.Challenge, challenge: '#2 engine', response: 'OFF' },
      ]);
    });
  });

  describe('blank items', () => {
    it('reads each empty line between two items as a blank item', () => {
      expect(parseItems('Mixture\n\nGenerator\n\n   \nFlaps').items).toEqual([
        { type: ItemType.Challenge, challenge: 'Mixture' },
        { type: ItemType.Blank },
        { type: ItemType.Challenge, challenge: 'Generator' },
        { type: ItemType.Blank },
        { type: ItemType.Blank },
        { type: ItemType.Challenge, challenge: 'Flaps' },
      ]);
    });

    it('ignores empty lines at the start and the end of a checklist', () => {
      const { file } = parseChecklistText(
        '# Normal\n\n## One\n\n\nMixture\n\n\n## Two\n\nFlaps\n\n',
      );
      expect(file.groups[0]?.checklists).toEqual([
        {
          title: 'One',
          items: [{ type: ItemType.Challenge, challenge: 'Mixture' }],
        },
        {
          title: 'Two',
          items: [{ type: ItemType.Challenge, challenge: 'Flaps' }],
        },
      ]);
    });

    it('reads --- as a blank item anywhere', () => {
      expect(parseItems('---\nMixture\n-----\n  ---').items).toEqual([
        { type: ItemType.Blank },
        { type: ItemType.Challenge, challenge: 'Mixture' },
        { type: ItemType.Blank },
        { type: ItemType.Blank },
      ]);
    });

    it('keeps the empty lines around a line it could not read', () => {
      const { items, problems } = parseItems('Mixture\n\nNOTE:\nFlaps');
      expect(items).toEqual([
        { type: ItemType.Challenge, challenge: 'Mixture' },
        { type: ItemType.Blank },
        { type: ItemType.Challenge, challenge: 'Flaps' },
      ]);
      expect(problems).toHaveLength(1);
    });
  });

  describe('layout', () => {
    it('reads two spaces or a tab as one indent level', () => {
      const { items, problems } = parseItems(
        'Mixture\n  Mixture\n    NOTE: One\n      > Two\n        ### Three\n\tMixture\n\t  Mixture',
      );
      expect(problems).toEqual([]);
      expect(items).toEqual([
        { type: ItemType.Challenge, challenge: 'Mixture' },
        { type: ItemType.Challenge, challenge: 'Mixture', indent: 1 },
        { type: ItemType.Note, text: 'One', indent: 2 },
        { type: ItemType.Text, text: 'Two', indent: 3 },
        { type: ItemType.Title, text: 'Three', indent: 4 },
        { type: ItemType.Challenge, challenge: 'Mixture', indent: 1 },
        { type: ItemType.Challenge, challenge: 'Mixture', indent: 2 },
      ]);
    });

    it('reads an odd number of spaces as the level below, with a warning', () => {
      const { items, problems } = parseItems(' Mixture\n   Mixture');
      expect(items).toEqual([
        { type: ItemType.Challenge, challenge: 'Mixture' },
        { type: ItemType.Challenge, challenge: 'Mixture', indent: 1 },
      ]);
      expect(problems).toEqual([
        {
          code: TextCode.UnevenIndent,
          severity: Severity.Warning,
          line: 3,
          column: 1,
        },
        {
          code: TextCode.UnevenIndent,
          severity: Severity.Warning,
          line: 4,
          column: 1,
        },
      ]);
      expect(parseChecklistText('# N\n## L\n Mixture').hasErrors).toBe(false);
    });

    it('leaves out an item indented past the deepest level', () => {
      const { items, problems } = parseItems('          Mixture');
      expect(items).toEqual([]);
      expect(problems).toEqual([
        {
          code: TextCode.IndentTooDeep,
          severity: Severity.Error,
          line: 3,
          column: 1,
        },
      ]);
    });

    it('centers a line between -> and <-', () => {
      const { items, problems } = parseItems(
        '-> Mixture <-\n->Mixture .... RICH<-\n-> ### Engine <-\n-> WARNING: Land now. <-\n-> > Both <-',
      );
      expect(problems).toEqual([]);
      expect(items).toEqual([
        { type: ItemType.Challenge, challenge: 'Mixture', centered: true },
        {
          type: ItemType.Challenge,
          challenge: 'Mixture',
          response: 'RICH',
          centered: true,
        },
        { type: ItemType.Title, text: 'Engine', centered: true },
        { type: ItemType.Warning, text: 'Land now.', centered: true },
        { type: ItemType.Text, text: 'Both', centered: true },
      ]);
    });

    it('gives a centered line no indent, however deep it starts', () => {
      const { items, problems } = parseItems('            -> Mixture <-');
      expect(problems).toEqual([]);
      expect(items).toEqual([
        { type: ItemType.Challenge, challenge: 'Mixture', centered: true },
      ]);
    });

    it('reads a line with only one of the two marks as a challenge', () => {
      expect(parseItems('-> Mixture\nMixture <-').items).toEqual([
        { type: ItemType.Challenge, challenge: '-> Mixture' },
        { type: ItemType.Challenge, challenge: 'Mixture <-' },
      ]);
    });

    it('reports a group or checklist heading that is centered', () => {
      const { items, problems } = parseItems(
        '-> # Normal <-\n-> ## List <-\n-> #### Deep <-',
      );
      expect(items).toEqual([]);
      expect(problems).toEqual([
        {
          code: TextCode.CenteredHeading,
          severity: Severity.Error,
          line: 3,
          column: 4,
        },
        {
          code: TextCode.CenteredHeading,
          severity: Severity.Error,
          line: 4,
          column: 4,
        },
        {
          code: TextCode.HeadingTooDeep,
          severity: Severity.Error,
          line: 5,
          column: 4,
        },
      ]);
    });
  });

  describe('memory items', () => {
    it('reads ! as a memory item, with or without a space after it', () => {
      expect(
        parseItems('! Mixture .... IDLE CUTOFF\n  !Fuel\n-> ! Master <-').items,
      ).toEqual([
        {
          type: ItemType.Challenge,
          challenge: 'Mixture',
          response: 'IDLE CUTOFF',
          memory: true,
        },
        {
          type: ItemType.Challenge,
          challenge: 'Fuel',
          memory: true,
          indent: 1,
        },
        {
          type: ItemType.Challenge,
          challenge: 'Master',
          memory: true,
          centered: true,
        },
      ]);
    });

    it('reads the marker the caller gives, in any case, and ! as text then', () => {
      expect(
        parseItems('memory: Mixture .... IDLE\n! Fuel', {
          memoryMarker: 'MEMORY:',
        }).items,
      ).toEqual([
        {
          type: ItemType.Challenge,
          challenge: 'Mixture',
          response: 'IDLE',
          memory: true,
        },
        { type: ItemType.Challenge, challenge: '! Fuel' },
      ]);
    });

    it('needs a space after a marker that ends in a letter', () => {
      expect(
        parseItems('M Mixture\nMaster', { memoryMarker: 'M' }).items,
      ).toEqual([
        { type: ItemType.Challenge, challenge: 'Mixture', memory: true },
        { type: ItemType.Challenge, challenge: 'Master' },
      ]);
    });

    it('reads no memory items with an empty marker', () => {
      expect(parseItems('! Mixture', { memoryMarker: '' }).items).toEqual([
        { type: ItemType.Challenge, challenge: '! Mixture' },
      ]);
    });

    it('reports a marker with nothing after it', () => {
      expect(parseItems('Fuel\n  !  ').problems).toEqual([
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 4,
          column: 4,
        },
      ]);
    });
  });

  describe('escapes', () => {
    it('reads a marker after a backslash as part of a challenge', () => {
      const { items, problems } = parseItems(
        '\\# Engine\n\\> Both\n\\NOTE: twice\n\\---\n\\-> Mixture <-',
      );
      expect(problems).toEqual([]);
      expect(items).toEqual([
        { type: ItemType.Challenge, challenge: '# Engine' },
        { type: ItemType.Challenge, challenge: '> Both' },
        { type: ItemType.Challenge, challenge: 'NOTE: twice' },
        { type: ItemType.Challenge, challenge: '---' },
        { type: ItemType.Challenge, challenge: '-> Mixture <-' },
      ]);
    });

    it('reads an Arabic keyword after a backslash as part of a challenge', () => {
      expect(parseItems('\\تحذير: مرتين')).toEqual({
        items: [{ type: ItemType.Challenge, challenge: 'تحذير: مرتين' }],
        problems: [],
      });
    });

    it('reads escaped dots as part of the challenge', () => {
      expect(parseItems('Wait \\... then check .... DONE').items).toEqual([
        {
          type: ItemType.Challenge,
          challenge: 'Wait ... then check',
          response: 'DONE',
        },
      ]);
    });

    it('reads two backslashes as one, and keeps one at the end', () => {
      expect(parseItems('C:\\\\data .... A\\\\B\nPath\\').items).toEqual([
        { type: ItemType.Challenge, challenge: 'C:\\data', response: 'A\\B' },
        { type: ItemType.Challenge, challenge: 'Path\\' },
      ]);
    });
  });

  describe('invisible characters', () => {
    it('reads a line of only direction marks as an empty line', () => {
      expect(
        parseItems('\u200F\nMixture\n \u200E\u061C \nFlaps\n\u200F'),
      ).toEqual({
        items: [
          { type: ItemType.Challenge, challenge: 'Mixture' },
          { type: ItemType.Blank },
          { type: ItemType.Challenge, challenge: 'Flaps' },
        ],
        problems: [],
      });
    });

    it('reads a response with nothing to show as none', () => {
      expect(parseItems('Mixture .... \u200F').items).toEqual([
        { type: ItemType.Challenge, challenge: 'Mixture' },
      ]);
    });

    it('reports a marker, a heading and a key with nothing to show after it', () => {
      const { file, problems } = parseChecklistText(
        'Name: \u200F\n# \u200F\n# Normal\n## \u200F\n## List\n### \u200F\n> \u200F\nNOTE: \u200F\n-> \u200F <-\n! \u200F\n\u200F .... ON\n\\\u200F',
      );
      expect(file).toEqual(buildFile([]));
      expect(problems.map(({ code, line }) => [code, line])).toEqual(
        [1, 2, 4, 6, 7, 8, 9, 10, 11, 12].map((line) => [
          TextCode.MissingText,
          line,
        ]),
      );
    });
  });

  describe('direction marks around a marker', () => {
    it.each(['\u200E', '\u200F', '\u061C', '\u200F\u200E'])(
      'reads every marker after %j',
      (mark) => {
        const { file, problems } = parseChecklistText(
          [
            `${mark}Name: Trainer`,
            `${mark}# الطوارئ`,
            `${mark}## List`,
            `${mark}### Title`,
            `${mark}> Text`,
            `${mark}! Mixture .... IDLE`,
            `${mark}---`,
            `${mark}NOTE: Note`,
            `${mark}-> ${mark}### Centered <-`,
          ].join('\n'),
        );
        expect(problems).toEqual([]);
        expect(file).toEqual({
          ...buildFile(
            [
              { type: ItemType.Title, text: 'Title' },
              { type: ItemType.Text, text: 'Text' },
              {
                type: ItemType.Challenge,
                challenge: 'Mixture',
                response: 'IDLE',
                memory: true,
              },
              { type: ItemType.Blank },
              { type: ItemType.Note, text: 'Note' },
              { type: ItemType.Title, text: 'Centered', centered: true },
            ],
            'الطوارئ',
            Category.Emergency,
          ),
          metadata: { name: 'Trainer' },
        });
      },
    );

    it.each(['\u200E', '\u200F', '\u061C', '\u200F\u200E'])(
      'reads a closing marker before %j',
      (mark) => {
        const { file, problems } = parseChecklistText(
          `# Fire {emergency}${mark}\n## List\n-> Mixture <-${mark}\n---${mark}\nFlaps`,
        );
        expect(problems).toEqual([]);
        expect(file).toEqual(
          buildFile(
            [
              {
                type: ItemType.Challenge,
                challenge: 'Mixture',
                centered: true,
              },
              { type: ItemType.Blank },
              { type: ItemType.Challenge, challenge: 'Flaps' },
            ],
            'Fire',
            Category.Emergency,
          ),
        );
      },
    );

    it('keeps the indent, whichever side of the mark it is on', () => {
      expect(
        parseItems('  \u200F> One\n\u200F  > One\n  \u200F  > Two'),
      ).toEqual({
        items: [
          { type: ItemType.Text, text: 'One', indent: 1 },
          { type: ItemType.Text, text: 'One', indent: 1 },
          { type: ItemType.Text, text: 'Two', indent: 2 },
        ],
        problems: [],
      });
    });

    it('keeps the indent of a keyword behind a mark, and its column', () => {
      expect(parseItems('\u200F  تحذير: حريق\n\u200F  NOTE:')).toEqual({
        items: [{ type: ItemType.Warning, text: 'حريق', indent: 1 }],
        problems: [
          {
            code: TextCode.MissingText,
            severity: Severity.Error,
            line: 4,
            column: 4,
          },
        ],
      });
    });

    it('reports a column of the line as it was typed', () => {
      const { problems } = parseItems(
        '\u200F#### Deep\n  \u200F\u200F> \n\u200F-> \u200F# Normal <-\n\u200F# Fire {fire}',
      );
      expect(problems).toEqual([
        {
          code: TextCode.HeadingTooDeep,
          severity: Severity.Error,
          line: 3,
          column: 2,
        },
        {
          code: TextCode.MissingText,
          severity: Severity.Error,
          line: 4,
          column: 5,
        },
        {
          code: TextCode.CenteredHeading,
          severity: Severity.Error,
          line: 5,
          column: 6,
        },
        {
          code: TextCode.UnknownCategory,
          severity: Severity.Error,
          line: 6,
          column: 9,
        },
      ]);
    });

    it('keeps a mark that is part of a text', () => {
      const items: ChecklistItem[] = [
        { type: ItemType.Challenge, challenge: '\u200FMixture\u200F' },
        { type: ItemType.Title, text: '\u200FTitle\u200F' },
        { type: ItemType.Challenge, challenge: '\u200F.5 PSI' },
        { type: ItemType.Challenge, challenge: '\u200F#5 tank' },
        { type: ItemType.Challenge, challenge: '\u200F-> Fuel' },
      ];
      expect(
        parseItems(
          '\u200FMixture\u200F\n### \u200FTitle\u200F\n\u200F.5 PSI\n\u200F#5 tank\n\u200F-> Fuel',
        ),
      ).toEqual({ items, problems: [] });
    });

    it.each(['\u200E', '\u200F', '\u061C', '\u200F\u200E'])(
      'parts a line at a leader with %j beside or between its dots',
      (mark) => {
        expect(
          parseItems(
            `Fuel ${mark}.. ON\nFuel ..${mark} ON\nFuel ${mark}....${mark} ON\nFuel ..${mark}.. ON\nالوقود ${mark}.. تشغيل\n! Fuel ${mark}.. ON\n-> Fuel ..${mark} ON <-\nFuel ..${mark}`,
          ),
        ).toEqual({
          items: [
            { type: ItemType.Challenge, challenge: 'Fuel', response: 'ON' },
            { type: ItemType.Challenge, challenge: 'Fuel', response: 'ON' },
            { type: ItemType.Challenge, challenge: 'Fuel', response: 'ON' },
            { type: ItemType.Challenge, challenge: 'Fuel', response: 'ON' },
            {
              type: ItemType.Challenge,
              challenge: 'الوقود',
              response: 'تشغيل',
            },
            {
              type: ItemType.Challenge,
              challenge: 'Fuel',
              response: 'ON',
              memory: true,
            },
            {
              type: ItemType.Challenge,
              challenge: 'Fuel',
              response: 'ON',
              centered: true,
            },
            { type: ItemType.Challenge, challenge: 'Fuel' },
          ],
          problems: [],
        });
      },
    );

    it('keeps a mark with a space between it and the leader', () => {
      expect(
        parseItems(
          'Fuel\u200F .. ON\nFuel \u200F .. ON\nFuel .. \u200FON\nFuel .. \u200F ON',
        ).items,
      ).toEqual([
        { type: ItemType.Challenge, challenge: 'Fuel\u200F', response: 'ON' },
        { type: ItemType.Challenge, challenge: 'Fuel \u200F', response: 'ON' },
        { type: ItemType.Challenge, challenge: 'Fuel', response: '\u200FON' },
        { type: ItemType.Challenge, challenge: 'Fuel', response: '\u200F ON' },
      ]);
    });

    it.each([
      'Wait\u200F... RICH',
      'Wait...\u200F RICH',
      'Mixture \u200F. RICH',
      'Mixture .\u200F RICH',
      'Mixture \u200F..RICH',
      'Mixture ..\u200FRICH',
      '\u200F.. RICH',
    ])('takes %j as text, marks and all', (challenge) => {
      expect(parseItems(challenge)).toEqual({
        items: [{ type: ItemType.Challenge, challenge }],
        problems: [],
      });
    });

    it('reads escaped dots beside a mark as part of the challenge', () => {
      expect(
        parseItems(
          'Wait \u200F\\... then \u200F.... DONE\nWait \\..\u200F then ..\u200F DONE',
        ).items,
      ).toEqual([
        {
          type: ItemType.Challenge,
          challenge: 'Wait \u200F... then',
          response: 'DONE',
        },
        {
          type: ItemType.Challenge,
          challenge: 'Wait ..\u200F then',
          response: 'DONE',
        },
      ]);
    });

    it('passes over no other direction control', () => {
      expect(parseItems('\u202E# Fire').items).toEqual([
        { type: ItemType.Challenge, challenge: '\u202E# Fire' },
      ]);
    });
  });

  it('returns a file the schema accepts, whatever the text', () => {
    const texts = [
      sample,
      '## a\n# \\\n## \\ \n.... \n-> .... <-\n\\\n> \\ \n### \\\nNOTE: \\ ',
      '# {normal} {emergency}\n## x {emergency}\n  \t  ---\n-><-\n->  <-',
      'Name: \\ \n# A\n## B\n\\ .... \\ \n\u2028Mixture\u2029Flaps',
    ];
    for (const text of texts) {
      const { file } = parseChecklistText(text);
      expect(checklistFileSchema.safeParse(file).success).toBe(true);
    }
  });
});

describe('formatChecklistText', () => {
  it('writes the sample as it was read', () => {
    expect(formatText(sampleFile)).toBe(sample);
  });

  it('writes a file with nothing in it as empty text', () => {
    expect(formatText({ formatVersion: 1, metadata: {}, groups: [] })).toBe('');
  });

  it('writes the metadata in its order, then an empty line', () => {
    expect(
      formatText({
        formatVersion: 1,
        metadata: {
          copyright: 'Club',
          manufacturer: 'Maker',
          description: 'Revision 2',
          registration: 'N12345',
          makeAndModel: 'Trainer',
          name: 'Club checklist',
        },
        groups: [
          { title: 'Normal', category: Category.Normal, checklists: [] },
        ],
      }),
    ).toBe(
      'Name: Club checklist\nAircraft: Trainer\nRegistration: N12345\nDescription: Revision 2\nManufacturer: Maker\nCopyright: Club\n\n# Normal\n',
    );
  });

  it('writes an empty line before each heading but the first checklist of a group', () => {
    const list = (title: string) => ({
      title,
      items: [{ type: ItemType.Challenge as const, challenge: 'Mixture' }],
    });
    expect(
      formatText({
        formatVersion: 1,
        metadata: {},
        groups: [
          {
            title: 'Normal',
            category: Category.Normal,
            checklists: [list('One'), list('Two')],
          },
          { title: 'Emergency', category: Category.Emergency, checklists: [] },
        ],
      }),
    ).toBe('# Normal\n## One\nMixture\n\n## Two\nMixture\n\n# Emergency\n');
  });

  it('writes a tag only when the title names another category', () => {
    const write = (title: string, category: Category) =>
      formatText({
        formatVersion: 1,
        metadata: {},
        groups: [{ title, category, checklists: [] }],
      });
    expect(write('Ground', Category.Normal)).toBe('# Ground\n');
    expect(write('Emergency', Category.Emergency)).toBe('# Emergency\n');
    expect(write('Ground', Category.Emergency)).toBe('# Ground {emergency}\n');
    expect(write('Emergency', Category.Normal)).toBe('# Emergency {normal}\n');
    expect(write('Ground {abnormal}', Category.Normal)).toBe(
      '# Ground \\{abnormal} {normal}\n',
    );
    expect(write('Ground {x}', Category.Normal)).toBe('# Ground \\{x}\n');
  });

  it('ends the leaders of a checklist in one column, four dots at least', () => {
    expect(
      formatText(
        buildFile([
          { type: ItemType.Challenge, challenge: 'A', response: 'ON' },
          {
            type: ItemType.Challenge,
            challenge: 'Abcdef',
            response: 'OFF',
            indent: 1,
          },
          { type: ItemType.Challenge, challenge: 'Abc' },
          { type: ItemType.Challenge, challenge: 'Abc', response: 'SET' },
        ]),
      ),
    ).toBe(
      '# Normal\n## List\nA ........... ON\n  Abcdef .... OFF\nAbc\nAbc ......... SET\n',
    );
  });

  it('leaves a challenge of more than 44 characters out of the column', () => {
    const long = 'A'.repeat(45);
    expect(
      formatText(
        buildFile([
          { type: ItemType.Challenge, challenge: long, response: 'ON' },
          { type: ItemType.Challenge, challenge: 'Abc', response: 'OFF' },
        ]),
      ),
    ).toBe(`# Normal\n## List\n${long} .... ON\nAbc .... OFF\n`);
  });

  it('ends the leaders in one column whatever the marks and invisible characters of a challenge', () => {
    expect(
      formatText(
        buildFile([
          { type: ItemType.Challenge, challenge: 'البطارية', response: 'مغلق' },
          { type: ItemType.Challenge, challenge: 'المُولِّد', response: 'مُغلق' },
          { type: ItemType.Challenge, challenge: '\u200FABC', response: 'ON' },
          { type: ItemType.Challenge, challenge: 'Cafe\u0301', response: 'ON' },
        ]),
      ),
    ).toBe(
      [
        '# Normal',
        '## List',
        'البطارية .... مغلق',
        'المُولِّد ...... مُغلق',
        '\u200FABC ......... ON',
        'Cafe\u0301 ........ ON',
        '',
      ].join('\n'),
    );
  });

  it('counts no mark in the 44 characters', () => {
    const write = (challenge: string) =>
      formatText(
        buildFile([
          { type: ItemType.Challenge, challenge, response: 'ON' },
          { type: ItemType.Challenge, challenge: 'Abc', response: 'OFF' },
        ]),
      );
    const longest = 'بُ'.repeat(44);
    expect(write(longest)).toBe(
      `# Normal\n## List\n${longest} .... ON\nAbc ${'.'.repeat(45)} OFF\n`,
    );
    const tooLong = 'بُ'.repeat(45);
    expect(write(tooLong)).toBe(
      `# Normal\n## List\n${tooLong} .... ON\nAbc .... OFF\n`,
    );
  });

  it('writes each type of item with its marker', () => {
    expect(
      formatText(
        buildFile([
          { type: ItemType.Title, text: 'Engine' },
          { type: ItemType.Text, text: 'Both magnetos', indent: 2 },
          { type: ItemType.Note, text: 'Check the placard.' },
          { type: ItemType.Caution, text: 'Hot surface.' },
          { type: ItemType.Warning, text: 'Land now.', centered: true },
          { type: ItemType.Challenge, challenge: 'Mixture', centered: true },
          {
            type: ItemType.Challenge,
            challenge: 'Mixture',
            response: 'RICH',
            centered: true,
          },
        ]),
      ),
    ).toBe(
      '# Normal\n## List\n### Engine\n    > Both magnetos\nNOTE: Check the placard.\nCAUTION: Hot surface.\n-> WARNING: Land now. <-\n-> Mixture <-\n-> Mixture .... RICH <-\n',
    );
  });

  it('writes a blank item as an empty line, and as --- first or last', () => {
    const mixture: ChecklistItem = {
      type: ItemType.Challenge,
      challenge: 'Mixture',
    };
    const blank: ChecklistItem = { type: ItemType.Blank };
    expect(
      formatText(buildFile([blank, blank, mixture, blank, mixture, blank])),
    ).toBe('# Normal\n## List\n---\n\nMixture\n\nMixture\n---\n');
    expect(formatText(buildFile([blank]))).toBe('# Normal\n## List\n---\n');
  });

  it('escapes a marker behind a direction mark', () => {
    const file = buildFile(
      [
        { type: ItemType.Challenge, challenge: '\u200F# Engine' },
        { type: ItemType.Challenge, challenge: '\u200F ! Fuel' },
        { type: ItemType.Challenge, challenge: '---\u200F' },
        { type: ItemType.Challenge, challenge: '\u200FFuel' },
      ],
      'Fire {emergency}\u200F',
      Category.Emergency,
    );
    const text = formatText(file);
    expect(text).toBe(
      '# Fire \\{emergency}\u200F\n## List\n\\\u200F# Engine\n\\\u200F ! Fuel\n\\---\u200F\n\u200FFuel\n',
    );
    expect(parseChecklistText(text).file).toEqual(file);
  });

  it('escapes a leader in a challenge, whatever marks are beside its dots', () => {
    const file = buildFile([
      { type: ItemType.Challenge, challenge: 'Wait \u200F.. then' },
      { type: ItemType.Challenge, challenge: 'Wait ..\u061C', response: 'ON' },
      { type: ItemType.Challenge, challenge: 'Wait .\u200E. then' },
      { type: ItemType.Challenge, challenge: 'Wait \u200F', response: 'ON' },
      { type: ItemType.Challenge, challenge: 'Wait\u200F.. then' },
    ]);
    const text = formatText(file);
    expect(text).toBe(
      '# Normal\n## List\nWait \u200F\\.. then\nWait \\..\u061C .... ON\nWait \\.\u200E. then\nWait \u200F ....... ON\nWait\u200F.. then\n',
    );
    expect(parseChecklistText(text)).toEqual({
      file,
      problems: [],
      hasErrors: false,
    });
  });

  it('escapes what would read as something else', () => {
    expect(
      formatText(
        buildFile([
          { type: ItemType.Challenge, challenge: '# Engine' },
          { type: ItemType.Challenge, challenge: 'Note: twice' },
          { type: ItemType.Challenge, challenge: '---' },
          { type: ItemType.Challenge, challenge: '-> Mixture <-' },
          {
            type: ItemType.Challenge,
            challenge: 'Wait ... then',
            response: 'A .. B',
          },
          { type: ItemType.Challenge, challenge: 'Wait ..' },
          { type: ItemType.Challenge, challenge: 'C:\\data' },
          { type: ItemType.Note, text: 'A .. B' },
        ]),
      ),
    ).toBe(
      '# Normal\n## List\n\\# Engine\n\\Note: twice\n\\---\n\\-> Mixture <-\nWait \\... then .... A .. B\nWait \\..\nC:\\\\data\nNOTE: A .. B\n',
    );
  });
});

describe('formatChecklistText with Arabic words', () => {
  it('escapes a challenge that starts with a keyword', () => {
    expect(
      formatText(
        buildFile([
          { type: ItemType.Challenge, challenge: 'تحذير: مرتين' },
          { type: ItemType.Challenge, challenge: 'مُلاحظة : مرتين' },
          { type: ItemType.Challenge, challenge: 'إنذار: مرتين' },
        ]),
      ),
    ).toBe(
      '# Normal\n## List\n\\تحذير: مرتين\n\\مُلاحظة : مرتين\nإنذار: مرتين\n',
    );
  });

  it('writes no tag for a group whose title names its category', () => {
    expect(formatText(buildFile([], 'الطوارئ', Category.Emergency))).toBe(
      '# الطوارئ\n## List\n',
    );
    expect(formatText(buildFile([], 'الطوارئ', Category.Normal))).toBe(
      '# الطوارئ {طبيعية}\n## List\n',
    );
  });

  const arabic: ChecklistFile = {
    formatVersion: 1,
    metadata: {
      name: 'قوائم النادي',
      makeAndModel: 'Cessna 172S',
      registration: 'N12345',
      description: 'للتدريب',
      manufacturer: 'سيسنا',
      copyright: 'النادي',
    },
    groups: [
      {
        title: 'على الأرض',
        category: Category.Normal,
        checklists: [
          {
            title: 'قبل الإقلاع',
            items: [
              { type: ItemType.Note, text: 'راجع اللوحة.' },
              { type: ItemType.Caution, text: 'سطح ساخن.', indent: 1 },
              { type: ItemType.Warning, text: 'اهبط فورا.', centered: true },
              { type: ItemType.Warning, text: 'Prop wash.' },
              {
                type: ItemType.Challenge,
                challenge: 'البطارية',
                response: 'مغلق',
              },
            ],
          },
        ],
      },
      { title: 'الدخان', category: Category.Emergency, checklists: [] },
      { title: 'المولد', category: Category.Abnormal, checklists: [] },
      { title: 'الطوارئ', category: Category.Normal, checklists: [] },
    ],
  };

  it('writes every word in Arabic when the file is in Arabic', () => {
    const text = formatText(arabic);
    expect(text).toBe(`الاسم: قوائم النادي
الطائرة: Cessna 172S
التسجيل: N12345
الوصف: للتدريب
الصانع: سيسنا
حقوق النشر: النادي

# على الأرض
## قبل الإقلاع
ملاحظة: راجع اللوحة.
  تنبيه: سطح ساخن.
-> تحذير: اهبط فورا. <-
تحذير: Prop wash.
البطارية .... مغلق

# الدخان {طوارئ}

# المولد {غير اعتيادية}

# الطوارئ {طبيعية}
`);
    expect(parseChecklistText(text)).toEqual({
      file: arabic,
      problems: [],
      hasErrors: false,
    });
  });

  it('writes every word in English when the file is in English, whatever the language of a line', () => {
    expect(
      formatText(
        buildFile(
          [
            { type: ItemType.Warning, text: 'اهبط' },
            { type: ItemType.Warning, text: 'Land as soon as possible.' },
          ],
          'Ground',
          Category.Emergency,
        ),
      ),
    ).toBe(
      '# Ground {emergency}\n## List\nWARNING: اهبط\nWARNING: Land as soon as possible.\n',
    );
  });

  it('writes the language the caller gives, and reads both whatever it is', () => {
    const english = formatText(arabic, { language: Language.English });
    expect(english).toMatch(/^Name: قوائم النادي\nAircraft: /u);
    expect(english).toContain('\nWARNING: Prop wash.\n');
    expect(english).toContain('\n# الدخان {emergency}\n');
    expect(english).not.toMatch(/تحذير|تنبيه|ملاحظة/u);
    expect(
      parseChecklistText(english, { language: Language.Arabic }).file,
    ).toEqual(arabic);

    expect(
      formatText(
        buildFile([{ type: ItemType.Note, text: 'Check the placard.' }]),
        { language: Language.Arabic },
      ),
    ).toBe('# Normal\n## List\nملاحظة: Check the placard.\n');
  });

  it('takes no other language', () => {
    expect(
      checklistTextOptionsSchema.safeParse({ language: 'fr' }).success,
    ).toBe(false);
    expect(
      checklistTextOptionsSchema.safeParse({ language: Language.Arabic })
        .success,
    ).toBe(true);
  });
});

describe('formatChecklistText with memory items', () => {
  const items: ChecklistItem[] = [
    {
      type: ItemType.Challenge,
      challenge: 'Mixture',
      response: 'IDLE',
      memory: true,
    },
    { type: ItemType.Challenge, challenge: '! Fuel', indent: 1 },
    {
      type: ItemType.Challenge,
      challenge: 'Master',
      memory: true,
      centered: true,
    },
  ];

  it('writes ! before a memory item and escapes a challenge that starts with it', () => {
    expect(formatChecklistText(buildFile(items))).toEqual({
      text: '# Normal\n## List\n! Mixture .... IDLE\n  \\! Fuel\n-> ! Master <-\n',
      losses: [],
    });
  });

  it('writes the marker the caller gives', () => {
    expect(formatText(buildFile(items), { memoryMarker: '[M]' })).toBe(
      '# Normal\n## List\n[M] Mixture .... IDLE\n  ! Fuel\n-> [M] Master <-\n',
    );
  });

  it('writes memory items as challenges with an empty marker, and reports each', () => {
    expect(formatChecklistText(buildFile(items), { memoryMarker: '' })).toEqual(
      {
        text: '# Normal\n## List\nMixture .... IDLE\n  ! Fuel\n-> Master <-\n',
        losses: [
          {
            code: LossCode.MemoryLeftOut,
            groupIndex: 0,
            checklistIndex: 0,
            itemIndex: 0,
          },
          {
            code: LossCode.MemoryLeftOut,
            groupIndex: 0,
            checklistIndex: 0,
            itemIndex: 2,
          },
        ],
      },
    );
  });
});

describe('formatChecklistText with ids and origins', () => {
  it('leaves them out and reports each, in the file’s order', () => {
    const shared: ChecklistFile = {
      ...buildFile([
        { type: ItemType.Challenge, challenge: 'Mixture', memory: true },
      ]),
      id: 'club',
    };
    const [group] = shared.groups;
    const file: ChecklistFile = {
      ...shared,
      groups: [
        {
          title: 'Normal',
          category: Category.Normal,
          checklists: [
            {
              ...group?.checklists[0],
              title: 'List',
              items: group?.checklists[0]?.items ?? [],
              id: 'list',
              version: 2,
              origin: {
                libraryId: 'base',
                entryId: 'list',
                version: 1,
                title: 'List',
                items: [],
              },
            },
          ],
        },
      ],
    };
    const { text, losses } = formatChecklistText(file, { memoryMarker: '' });
    expect(text).toBe('# Normal\n## List\nMixture\n');
    expect(losses).toEqual([
      { code: LossCode.IdLeftOut },
      { code: LossCode.IdLeftOut, groupIndex: 0, checklistIndex: 0 },
      { code: LossCode.OriginLeftOut, groupIndex: 0, checklistIndex: 0 },
      {
        code: LossCode.MemoryLeftOut,
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 0,
      },
    ]);
  });
});

describe('memoryMarkerSchema', () => {
  it('accepts a prefix and an empty marker', () => {
    for (const marker of [
      '!',
      'MEMORY:',
      '[M]',
      'M',
      '-',
      '',
      'ذاكرة:',
      '⚠️',
    ]) {
      expect(memoryMarkerSchema.safeParse(marker).success).toBe(true);
    }
  });

  it('rejects a marker the text already reads as something else', () => {
    for (const marker of [
      '# ',
      '#M',
      '>',
      '->',
      '---',
      'note:',
      'Caution',
      'تحذير',
      'تَنبيه:',
      'a b',
      '\\',
      ' !',
      '\u200F',
      '\u200F!',
      '\u202E!',
    ]) {
      expect(memoryMarkerSchema.safeParse(marker).success, marker).toBe(false);
    }
  });
});

describe('formatChecklistText, then parseChecklistText', () => {
  it('gives the sample back', () => {
    expect(parseChecklistText(formatText(sampleFile))).toEqual({
      file: sampleFile,
      problems: [],
      hasErrors: false,
    });
  });

  it('writes the sample in Arabic as it was', () => {
    expect(formatChecklistText(arabicSampleFile)).toEqual({
      text: arabicSample,
      losses: [],
    });
  });

  // Mulberry32: the same files on every run.
  function buildRandom(seed: number) {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const pieces = [
    'a',
    'Flaps',
    ' ',
    '  ',
    '\t',
    '.',
    '..',
    '....',
    ' .. ',
    '\\',
    '\\\\',
    '#',
    '##',
    '### ',
    '>',
    '->',
    '<-',
    '-',
    '---',
    'NOTE:',
    'note :',
    'Caution:',
    'WARNING: ',
    '{',
    '}',
    '{emergency}',
    ' {normal}',
    ':',
    'Name: ',
    'Emergency',
    Category.Normal,
    'non-normal',
    'تحذير:',
    'تَنبيه :',
    'ملاحظه: ',
    '{طوارئ}',
    ' {طبيعية}',
    'الطوارئ',
    'غير ',
    'اعتيادية',
    'الاسم: ',
    'الشركة المصنعة: ',
    'للطوارئ',
    'غير الطبيعية',
    ' {غير اعتيادية}',
    'تحـذير:',
    '\u200Fتنبيه: ',
    'المُكَرْبِن',
    '\u064E',
    'ـ',
    'ﻣﻐﻠﻖ',
    '٦٠ - ٦٥',
    '٣٫٥',
    '٪',
    '، ',
    '؛',
    '؟',
    ' و',
    'é',
    'ع',
    '!',
    '[m]',
    'MEMORY:',
    'M',
    '🛩️',
    '%16%',
    '~',
    ',',
    '\u200F',
    '\u200E ',
    '\u200F# ',
    '\u061C>',
    '<-\u200F',
    '{emergency}\u200E',
    ' \u200F..',
    '..\u061C ',
  ];

  function buildFiles(count: number): ChecklistFile[] {
    const random = buildRandom(20261216);
    const pick = <T>(options: readonly T[]): T =>
      options[Math.floor(random() * options.length)] as T;
    const buildLine = (): string => {
      const length = 1 + Math.floor(random() * 5);
      const line = Array.from({ length }, () => pick(pieces))
        .join('')
        .trim();
      return lineSchema.safeParse(line).success ? line : 'x';
    };
    const buildLayout = () => {
      const roll = random();
      if (roll < 0.2) {
        return { centered: true as const };
      }
      return roll < 0.5 ? { indent: 1 + Math.floor(random() * 4) } : {};
    };
    const buildMemory = () => (random() < 0.3 ? { memory: true as const } : {});
    const buildItem = (): ChecklistItem => {
      const type = pick([
        ItemType.Challenge,
        ItemType.Challenge,
        'response',
        'response',
        ItemType.Title,
        ItemType.Text,
        ItemType.Note,
        ItemType.Caution,
        ItemType.Warning,
        ItemType.Blank,
      ] as const);
      switch (type) {
        case ItemType.Blank:
          return { type };
        case ItemType.Challenge:
          return {
            type,
            challenge: buildLine(),
            ...buildMemory(),
            ...buildLayout(),
          };
        case 'response':
          return {
            type: ItemType.Challenge,
            challenge: buildLine(),
            response: buildLine(),
            ...buildMemory(),
            ...buildLayout(),
          };
        default:
          return { type, text: buildLine(), ...buildLayout() };
      }
    };
    const buildList = <T>(most: number, build: () => T): T[] =>
      Array.from({ length: Math.floor(random() * (most + 1)) }, build);

    return Array.from({ length: count }, () => ({
      formatVersion: 1 as const,
      metadata: {
        ...(random() < 0.5 ? { name: buildLine() } : {}),
        ...(random() < 0.5 ? { makeAndModel: buildLine() } : {}),
        ...(random() < 0.5 ? { registration: buildLine() } : {}),
        ...(random() < 0.5 ? { description: buildLine() } : {}),
        ...(random() < 0.5 ? { manufacturer: buildLine() } : {}),
        ...(random() < 0.5 ? { copyright: buildLine() } : {}),
      },
      groups: buildList(3, () => ({
        title: buildLine(),
        category: pick([
          Category.Normal,
          Category.Abnormal,
          Category.Emergency,
        ]),
        checklists: buildList(3, () => ({
          title: buildLine(),
          items: buildList(8, buildItem),
        })),
      })),
    }));
  }

  it('gives 2,000 seeded files of awkward text back, with no problems, whatever the memory marker and the language', () => {
    const markers = ['!', 'MEMORY:', '[M]', 'M', '-', '..', '<-'];
    const languages = [undefined, Language.English, Language.Arabic];
    buildFiles(2000).forEach((file, index) => {
      const options = {
        memoryMarker: markers[index % markers.length] ?? '!',
        language: languages[index % languages.length],
      };
      expect(checklistFileSchema.parse(file)).toEqual(file);
      const { text, losses } = formatChecklistText(file, options);
      expect(losses).toEqual([]);
      expect(parseChecklistText(text, options), text).toEqual({
        file,
        problems: [],
        hasErrors: false,
      });
    });
  });
});
