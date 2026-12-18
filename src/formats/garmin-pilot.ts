import { hasChecklistErrors } from '@/checklist-problems.js';
import type {
  ExportLoss,
  GarminPilotSection,
  ItemLocation,
  LineLocation,
  MissingNameLoss,
} from '@/export-losses.js';
import { findMetadataLosses } from '@/formats/format-fitting.js';
import { compressGzip, decompressGzip } from '@/formats/gzip.js';
import type { RenderedFile } from '@/formats/rendered-file.js';
import { findTarEntry, packTarEntry } from '@/formats/tar.js';
import { KEYWORD, LINE_BREAK, keywordTypes } from '@/formats/text-reading.js';
import { formatUuid } from '@/formats/uuid.js';
import type {
  ChecklistReadProblem,
  ChecklistReadProblemCode,
  ReadChecklistResult,
} from '@/read-problems.js';
import {
  type ChecklistFile,
  type ChecklistMetadata,
  checklistFormatVersion,
} from '@/schemas/checklist-file.js';
import type { ChecklistFormat } from '@/schemas/checklist-format.js';
import type {
  ChecklistCategory,
  ChecklistGroup,
} from '@/schemas/checklist-group.js';
import type { ChecklistItem } from '@/schemas/checklist-item.js';
import type { ReadOptions, WriteOptions } from '@/schemas/format-options.js';
import {
  type GarminPilotChecklist,
  type GarminPilotContent,
  type GarminPilotItem,
  garminPilotContentSchema,
} from '@/schemas/garmin-pilot-content.js';

/** Garmin Pilot. Its guide gives no limit on a text's length or characters. */
export const garminPilotFormat: ChecklistFormat = {
  id: 'garminPilot',
  extension: '.gplt',
  fileName: 'checklists.gplt',
  metadataFields: ['name'],
  carriesGroups: false,
  carriesEmptyChecklists: true,
  itemTypes: ['challenge', 'title', 'note'],
  carriesIndent: false,
  carriesCentering: false,
  widths: [],
  characters: undefined,
};

const ENTRY_NAME = 'content.json';
const GZIP_MAGIC = [0x1f, 0x8b];
const VERSION = 1;

const CHECK_ITEM = 0;
const NOTE_ITEM = 11;
/** The items between the two show live data, such as a frequency. */
const isLiveDataItem = (type: number) =>
  Number.isInteger(type) && type > CHECK_ITEM && type < NOTE_ITEM;

/** What the app does when a checklist is completed. */
const completions = { nothing: 0, nextChecklist: 1 };

interface SectionPlace {
  category: ChecklistCategory;
  type: number;
  subtype: number;
}

const sections: Record<GarminPilotSection, SectionPlace> = {
  preflight: { category: 'normal', type: 0, subtype: 0 },
  takeoffCruise: { category: 'normal', type: 0, subtype: 1 },
  landing: { category: 'normal', type: 0, subtype: 2 },
  other: { category: 'normal', type: 0, subtype: 3 },
  abnormal: { category: 'abnormal', type: 1, subtype: 4 },
  emergency: { category: 'emergency', type: 2, subtype: 4 },
};

const sectionWords: readonly (readonly [GarminPilotSection, RegExp])[] = [
  ['preflight', /\bpre[- ]?flight\b/i],
  ['takeoffCruise', /\b(?:take[- ]?off|cruise)\b/i],
  ['landing', /\blanding\b/i],
];

/** The section for a group: the one its title names when it is a normal group, and `other` when the title names none or several. */
function findSection({ category, title }: ChecklistGroup): GarminPilotSection {
  if (category !== 'normal') {
    return category;
  }
  const named = sectionWords.filter(([, words]) => words.test(title));
  return named.length === 1 && named[0] ? named[0][0] : 'other';
}

/** Whether a title is the app's own name for a section: "Takeoff/Cruise" for `takeoffCruise`. */
function isSectionName(title: string, section: GarminPilotSection): boolean {
  return title.toLowerCase().replace(/[\s/-]/g, '') === section.toLowerCase();
}

function findCompletion(category: ChecklistCategory): number {
  return category === 'normal'
    ? completions.nextChecklist
    : completions.nothing;
}

/** Lays out a checklist file as the JSON of one Garmin Pilot binder. */
export function renderGarminPilotFile(
  file: ChecklistFile,
  {
    randomBytes = (length) => crypto.getRandomValues(new Uint8Array(length)),
  }: WriteOptions,
): RenderedFile {
  const createId = () => formatUuid(randomBytes(16));
  const { name, losses } = findBinderName(file);
  const checklists: Required<GarminPilotChecklist>[] = [];
  const checklistItems: (GarminPilotItem & { checked: false })[] = [];

  file.groups.forEach((group, groupIndex) => {
    if (group.checklists.length === 0) {
      losses.push({ code: 'emptyGroupLeftOut', groupIndex });
      return;
    }
    const section = findSection(group);
    if (!isSectionName(group.title, section)) {
      losses.push({ code: 'groupTitleReplaced', groupIndex, section });
    }
    const { type, subtype } = sections[section];

    group.checklists.forEach(({ title, items }, checklistIndex) => {
      const itemIds: string[] = [];
      items.forEach((item, itemIndex) => {
        const written = formatItem(
          item,
          { groupIndex, checklistIndex, itemIndex },
          losses,
        );
        if (written) {
          const uuid = createId();
          itemIds.push(uuid);
          checklistItems.push({ uuid, checked: false, ...written });
        }
      });
      checklists.push({
        uuid: createId(),
        name: title,
        checklistItems: itemIds,
        type,
        subtype,
        completionItem: findCompletion(group.category),
      });
    });
  });

  if (checklists.length === 0) {
    return {
      contents: '',
      losses: losses.filter(({ code }) => code !== 'missingName'),
    };
  }
  const contents = {
    dataModelVersion: VERSION,
    packageTypeVersion: VERSION,
    name,
    type: 'checklistBinder',
    objects: [
      {
        checklists,
        binders: [
          {
            uuid: createId(),
            name,
            sortOrder: 0,
            sourceTemplateUUID: null,
            checklists: checklists.map(({ uuid }) => uuid),
          },
        ],
        checklistItems,
        version: null,
      },
    ],
  };
  return { contents: JSON.stringify(contents), losses };
}

/** The binder's name: the file's, or else what it says of the aircraft. */
function findBinderName(file: ChecklistFile): {
  name: string;
  losses: ExportLoss[];
} {
  const { name, makeAndModel, registration } = file.metadata;
  const metadataLosses = findMetadataLosses(file, garminPilotFormat);
  if (name !== undefined) {
    return { name, losses: metadataLosses };
  }
  const field =
    makeAndModel !== undefined
      ? 'makeAndModel'
      : registration !== undefined
        ? 'registration'
        : undefined;
  const missingName: MissingNameLoss = {
    code: 'missingName',
    ...(field && { field }),
  };
  return {
    name: makeAndModel ?? registration ?? '',
    losses: [
      missingName,
      ...metadataLosses.filter((loss) => loss.field !== field),
    ],
  };
}

/** Returns what an item is written as. Undefined for a blank: an empty item would be one more to check. */
function formatItem(
  item: ChecklistItem,
  location: ItemLocation,
  losses: ExportLoss[],
): Pick<GarminPilotItem, 'title' | 'action' | 'itemType'> | undefined {
  if (item.type === 'blank') {
    losses.push({ code: 'blankLeftOut', ...location });
    return undefined;
  }
  const spellOut = () => {
    losses.push({ code: 'itemTypeSpelledOut', ...location, type: item.type });
  };
  const formatText = () => {
    switch (item.type) {
      case 'challenge':
        return {
          itemType: CHECK_ITEM,
          title: item.challenge,
          action: item.response ?? '',
        };
      case 'title':
        return { itemType: NOTE_ITEM, title: item.text, action: '' };
      case 'text':
        losses.push({ code: 'itemTypeLeftOut', ...location, type: 'text' });
        return { itemType: NOTE_ITEM, title: '', action: item.text };
      case 'note':
        if (!KEYWORD.test(item.text)) {
          return { itemType: NOTE_ITEM, title: '', action: item.text };
        }
        break;
      case 'caution':
      case 'warning':
        break;
    }
    // A note that starts with a keyword is spelled out too, or it would be read as that type.
    spellOut();
    return {
      itemType: NOTE_ITEM,
      title: '',
      action: `${item.type.toUpperCase()}: ${item.text}`,
    };
  };

  const written = formatText();
  if (item.centered) {
    losses.push({ code: 'centeringLeftOut', ...location });
  }
  if (item.indent !== undefined) {
    losses.push({ code: 'indentLeftOut', ...location, indent: item.indent });
  }
  return written;
}

/** Packs a binder's JSON as the app does. */
export function encodeGarminPilot(contents: string): Promise<Uint8Array> {
  return compressGzip(
    packTarEntry(ENTRY_NAME, new TextEncoder().encode(contents)),
  );
}

/** Reads a Garmin Pilot checklist binder. */
export async function readGarminPilot(
  bytes: Uint8Array,
  { groupTitles }: ReadOptions,
): Promise<ReadChecklistResult> {
  const problems: ChecklistReadProblem[] = [];
  const metadata: ChecklistMetadata = {};
  const groups: ChecklistGroup[] = [];
  const buildResult = (): ReadChecklistResult => ({
    file: { formatVersion: checklistFormatVersion, metadata, groups },
    problems,
    hasErrors: hasChecklistErrors(problems),
  });
  const report = (
    code: ChecklistReadProblemCode,
    severity: ChecklistReadProblem['severity'],
    location?: LineLocation,
  ) => {
    problems.push({ code, severity, ...(location && { location }) });
  };

  if (!GZIP_MAGIC.every((byte, index) => bytes[index] === byte)) {
    report('wrongSignature', 'error');
    return buildResult();
  }
  const content = await unpackContent(bytes);
  if (!content) {
    report('unreadableContents', 'error');
    return buildResult();
  }
  if (
    content.dataModelVersion !== VERSION ||
    content.packageTypeVersion !== VERSION
  ) {
    report('unknownRevision', 'warning');
  }

  const binders = content.objects.flatMap((object) => object.binders);
  const checklists = content.objects.flatMap((object) => object.checklists);
  const items = content.objects.flatMap((object) => object.checklistItems);
  const [binder, ...otherBinders] = binders;
  otherBinders.forEach(() => {
    report('otherBinderLeftOut', 'error');
  });

  const name = [binder?.name, content.name].find(
    (candidate) => joinLines(candidate) !== '',
  );
  if (name) {
    metadata.name = joinLines(name);
    if (hasSeveralLines(name)) {
      report('multilineText', 'warning');
    }
  }

  const checklistsById = new Map(checklists.map((one) => [one.uuid, one]));
  const itemsById = new Map(items.map((item) => [item.uuid, item]));
  const groupIndexes = new Map<GarminPilotSection, number>();

  for (const id of binder?.checklists ?? checklistsById.keys()) {
    const checklist = checklistsById.get(id);
    if (!checklist) {
      report('missingReference', 'error');
      continue;
    }
    const title = joinLines(checklist.name);
    if (title === '') {
      report('missingText', 'error');
      continue;
    }

    const known = findChecklistSection(checklist);
    const section = known ?? findNearestSection(checklist);
    const { category } = sections[section];
    const groupIndex = groupIndexes.get(section) ?? groups.length;
    groupIndexes.set(section, groupIndex);
    const group = (groups[groupIndex] ??= {
      title: groupTitles[section],
      category,
      checklists: [],
    });
    const read: ChecklistItem[] = [];
    const location = { groupIndex, checklistIndex: group.checklists.length };
    group.checklists.push({ title, items: read });

    if (!known) {
      report('unknownType', 'warning', location);
    }
    if (hasSeveralLines(checklist.name)) {
      report('multilineText', 'warning', location);
    }
    if (
      typeof checklist.completionItem === 'number' &&
      checklist.completionItem !== findCompletion(category)
    ) {
      report('completionLeftOut', 'warning', location);
    }
    for (const itemId of checklist.checklistItems) {
      const item = itemsById.get(itemId);
      if (item) {
        const itemLocation = { ...location, itemIndex: read.length };
        read.push(
          ...readItem(item, (code) => {
            report(code, 'warning', itemLocation);
          }),
        );
      } else {
        report('missingReference', 'error', location);
      }
    }
  }

  const reportUnreferenced = (
    held: readonly { uuid: string }[],
    referenced: readonly string[],
  ) => {
    const ids = new Set(referenced);
    held
      .filter(({ uuid }) => !ids.has(uuid))
      .forEach(() => {
        report('lineOutsideChecklist', 'error');
      });
  };
  reportUnreferenced(
    checklists,
    binders.length === 0
      ? checklists.map(({ uuid }) => uuid)
      : binders.flatMap((one) => one.checklists),
  );
  reportUnreferenced(
    items,
    checklists.flatMap(({ checklistItems }) => checklistItems),
  );
  return buildResult();
}

/** Unpacks a file down to its JSON. Undefined when any layer of it is damaged or is something else. */
async function unpackContent(
  bytes: Uint8Array,
): Promise<GarminPilotContent | undefined> {
  try {
    const entry = findTarEntry(await decompressGzip(bytes), ENTRY_NAME);
    const json: unknown =
      entry &&
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(entry));
    return garminPilotContentSchema.safeParse(json).data;
  } catch {
    return undefined;
  }
}

const sectionNames = Object.keys(sections) as GarminPilotSection[];

function findChecklistSection({
  type,
  subtype,
}: GarminPilotChecklist): GarminPilotSection | undefined {
  return sectionNames.find(
    (name) =>
      sections[name].type === type && sections[name].subtype === subtype,
  );
}

/** The section of a checklist's category when its subtype is not known, and `other` when neither is. */
function findNearestSection({
  type,
}: GarminPilotChecklist): GarminPilotSection {
  return (
    (['abnormal', 'emergency'] as const).find(
      (name) => sections[name].type === type,
    ) ?? 'other'
  );
}

/** Reads one item: a note as an item for its title and one for each line of its body, and anything else as a challenge. An item with no text is a blank. */
function readItem(
  { title, action, itemType }: GarminPilotItem,
  warn: (code: ChecklistReadProblemCode) => void,
): ChecklistItem[] {
  if (isLiveDataItem(itemType)) {
    warn('liveDataLeftOut');
  } else if (itemType !== CHECK_ITEM && itemType !== NOTE_ITEM) {
    warn('unknownType');
  }
  if (hasSeveralLines(title) || hasSeveralLines(action)) {
    warn('multilineText');
  }

  const text = joinLines(title);
  const response = joinLines(action);
  if (text === '' && response === '') {
    warn('missingText');
    return [{ type: 'blank' }];
  }
  if (itemType === NOTE_ITEM) {
    return [
      ...(text === '' ? [] : [{ type: 'title' as const, text }]),
      ...readNoteBody(action ?? ''),
    ];
  }
  if (text === '') {
    warn('missingText');
    return [{ type: 'challenge', challenge: response }];
  }
  return [
    {
      type: 'challenge',
      challenge: text,
      ...(response !== '' && { response }),
    },
  ];
}

/** Reads each line of a note as an item. "CAUTION:" or "WARNING:" holds for the lines below it too, down to an empty line or another keyword, so no part of one is read as a mere note. */
function readNoteBody(body: string): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  let type: 'note' | 'caution' | 'warning' = 'note';
  // A keyword alone on its line belongs to the text below it.
  const joined = body.replace(
    /^([^\S\n\r]*(?:note|caution|warning)\s*:)\s+(?=\S)(?!(?:note|caution|warning)\s*:)/gimu,
    '$1 ',
  );
  for (const line of joined.split(LINE_BREAK)) {
    const shown = line.trim();
    if (shown === '') {
      type = 'note';
      continue;
    }
    const [, keyword = '', text = shown] = KEYWORD.exec(shown) ?? [];
    type = keywordTypes.get(keyword.toLowerCase()) ?? type;
    items.push({ type, text });
  }
  return items;
}

/** The lines of a text that are not empty, as one. */
function joinLines(text: string | null | undefined): string {
  return splitText(text).join(' ');
}

function hasSeveralLines(text: string | null | undefined): boolean {
  return splitText(text).length > 1;
}

function splitText(text: string | null | undefined): string[] {
  return (text ?? '')
    .split(LINE_BREAK)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}
