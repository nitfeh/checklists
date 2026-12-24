import { findChecklistLanguage } from '@/checklist-language.js';
import { Severity, hasChecklistErrors } from '@/checklist-problems.js';
import {
  findSectionsInTitle,
  spellKeyword,
  splitKeyword,
} from '@/checklist-words.js';
import {
  type ExportLoss,
  type ItemLocation,
  type LineLocation,
  LossCode,
  type MissingNameLoss,
  Section,
} from '@/export-losses.js';
import { findMetadataLosses } from '@/formats/format-fitting.js';
import {
  compressGzip,
  decompressGzip,
  hasGzipSignature,
} from '@/formats/gzip.js';
import type { RenderedFile } from '@/formats/rendered-file.js';
import { findTarEntry, packTarEntry } from '@/formats/tar.js';
import {
  hasSeveralLines,
  joinLines,
  readNoteBody,
} from '@/formats/text-reading.js';
import { createRandomBytes, formatUuid } from '@/formats/uuid.js';
import {
  type ChecklistReadProblem,
  type ReadChecklistResult,
  ReadCode,
} from '@/read-problems.js';
import {
  type ChecklistFile,
  type ChecklistMetadata,
  checklistFormatVersion,
} from '@/schemas/checklist-file.js';
import {
  type ChecklistFormat,
  Destination,
  Format,
} from '@/schemas/checklist-format.js';
import { Category, type ChecklistGroup } from '@/schemas/checklist-group.js';
import { type ChecklistItem, ItemType } from '@/schemas/checklist-item.js';
import type { ReadOptions, WriteOptions } from '@/schemas/format-options.js';
import {
  type GarminPilotChecklist,
  type GarminPilotContent,
  type GarminPilotItem,
  garminPilotContentSchema,
} from '@/schemas/garmin-pilot-content.js';
import type { Language } from '@/schemas/language.js';

/** Garmin Pilot. Its guide gives no limit on a text's length or characters. */
export const garminPilotFormat: ChecklistFormat = {
  id: Format.GarminPilot,
  destination: Destination.Efb,
  extension: '.gplt',
  fileName: 'checklists.gplt',
  metadataFields: ['name'],
  carriesGroups: false,
  carriesEmptyChecklists: true,
  itemTypes: [ItemType.Challenge, ItemType.Title, ItemType.Note],
  carriesIndent: false,
  carriesCentering: false,
  carriesMemory: false,
  widths: [],
  characters: undefined,
};

const ENTRY_NAME = 'content.json';
const VERSION = 1;

const CHECK_ITEM = 0;
const NOTE_ITEM = 11;
/** The items between the two show live data, such as a frequency. */
const isLiveDataItem = (type: number) =>
  Number.isInteger(type) && type > CHECK_ITEM && type < NOTE_ITEM;

/** What the app does when a checklist is completed. */
const completions = { nothing: 0, nextChecklist: 1 };

interface SectionPlace {
  category: Category;
  type: number;
  subtype: number;
}

const sections: Record<Section, SectionPlace> = {
  [Section.Preflight]: { category: Category.Normal, type: 0, subtype: 0 },
  [Section.TakeoffCruise]: { category: Category.Normal, type: 0, subtype: 1 },
  [Section.Landing]: { category: Category.Normal, type: 0, subtype: 2 },
  [Section.Other]: { category: Category.Normal, type: 0, subtype: 3 },
  [Section.Abnormal]: { category: Category.Abnormal, type: 1, subtype: 4 },
  [Section.Emergency]: { category: Category.Emergency, type: 2, subtype: 4 },
};

/** The section for a group: the one its title names when it is a normal group, and `other` when the title names none or several. */
function findSection({ category, title }: ChecklistGroup): Section {
  switch (category) {
    case Category.Abnormal:
      return Section.Abnormal;
    case Category.Emergency:
      return Section.Emergency;
    case Category.Normal: {
      const named = findSectionsInTitle(title);
      return named.length === 1 && named[0] ? named[0] : Section.Other;
    }
  }
}

/** Whether a title is the app's own name for a section: "Takeoff/Cruise" for `takeoffCruise`. */
function isSectionName(title: string, section: Section): boolean {
  return title.toLowerCase().replace(/[\s/-]/g, '') === section.toLowerCase();
}

function findCompletion(category: Category): number {
  return category === Category.Normal
    ? completions.nextChecklist
    : completions.nothing;
}

/** Lays out a checklist file as the JSON of one Garmin Pilot binder. */
export function renderGarminPilotFile(
  file: ChecklistFile,
  {
    randomBytes = createRandomBytes,
    language = findChecklistLanguage(file),
  }: WriteOptions,
): RenderedFile {
  const createId = () => formatUuid(randomBytes(16));
  const { name, losses } = findBinderName(file);
  const checklists: Required<GarminPilotChecklist>[] = [];
  const checklistItems: (GarminPilotItem & { checked: false })[] = [];

  file.groups.forEach((group, groupIndex) => {
    if (group.checklists.length === 0) {
      losses.push({ code: LossCode.EmptyGroupLeftOut, groupIndex });
      return;
    }
    const section = findSection(group);
    if (!isSectionName(group.title, section)) {
      losses.push({ code: LossCode.GroupTitleReplaced, groupIndex, section });
    }
    const { type, subtype } = sections[section];

    group.checklists.forEach(({ title, items }, checklistIndex) => {
      const itemIds: string[] = [];
      items.forEach((item, itemIndex) => {
        const written = formatItem(
          item,
          { groupIndex, checklistIndex, itemIndex },
          language,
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
      losses: losses.filter(({ code }) => code !== LossCode.MissingName),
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
    code: LossCode.MissingName,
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
  language: Language,
  losses: ExportLoss[],
): Pick<GarminPilotItem, 'title' | 'action' | 'itemType'> | undefined {
  if (item.type === ItemType.Blank) {
    losses.push({ code: LossCode.BlankLeftOut, ...location });
    return undefined;
  }
  const spellOut = () => {
    losses.push({
      code: LossCode.ItemTypeSpelledOut,
      ...location,
      type: item.type,
    });
  };
  const formatText = () => {
    switch (item.type) {
      case ItemType.Challenge:
        return {
          itemType: CHECK_ITEM,
          title: item.challenge,
          action: item.response ?? '',
        };
      case ItemType.Title:
        return { itemType: NOTE_ITEM, title: item.text, action: '' };
      case ItemType.Text:
        losses.push({
          code: LossCode.ItemTypeLeftOut,
          ...location,
          type: ItemType.Text,
        });
        return { itemType: NOTE_ITEM, title: '', action: item.text };
      case ItemType.Note:
        if (!splitKeyword(item.text)?.text) {
          return { itemType: NOTE_ITEM, title: '', action: item.text };
        }
        break;
      case ItemType.Caution:
      case ItemType.Warning:
        break;
    }
    // A note that starts with a keyword is spelled out too, or it would be read as that type.
    spellOut();
    return {
      itemType: NOTE_ITEM,
      title: '',
      action: spellKeyword(item.type, item.text, language),
    };
  };

  const written = formatText();
  if (item.type === ItemType.Challenge && item.memory) {
    losses.push({ code: LossCode.MemoryLeftOut, ...location });
  }
  if (item.centered) {
    losses.push({ code: LossCode.CenteringLeftOut, ...location });
  }
  if (item.indent !== undefined) {
    losses.push({
      code: LossCode.IndentLeftOut,
      ...location,
      indent: item.indent,
    });
  }
  return written;
}

/** Packs a binder's JSON as the app does. */
export function encodeGarminPilot(
  contents: string,
): Promise<Uint8Array<ArrayBuffer>> {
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
    code: ReadCode,
    severity: ChecklistReadProblem['severity'],
    location?: LineLocation,
  ) => {
    problems.push({ code, severity, ...(location && { location }) });
  };

  if (!hasGzipSignature(bytes)) {
    report(ReadCode.WrongSignature, Severity.Error);
    return buildResult();
  }
  const content = await unpackContent(bytes);
  if (!content) {
    report(ReadCode.UnreadableContents, Severity.Error);
    return buildResult();
  }
  if (
    content.dataModelVersion !== VERSION ||
    content.packageTypeVersion !== VERSION
  ) {
    report(ReadCode.UnknownRevision, Severity.Warning);
  }

  const binders = content.objects.flatMap((object) => object.binders);
  const checklists = content.objects.flatMap((object) => object.checklists);
  const items = content.objects.flatMap((object) => object.checklistItems);
  const [binder, ...otherBinders] = binders;
  otherBinders.forEach(() => {
    report(ReadCode.OtherBinderLeftOut, Severity.Error);
  });

  const name = [binder?.name, content.name].find(
    (candidate) => joinLines(candidate) !== '',
  );
  if (name) {
    metadata.name = joinLines(name);
    if (hasSeveralLines(name)) {
      report(ReadCode.MultilineText, Severity.Warning);
    }
  }

  const checklistsById = new Map(checklists.map((one) => [one.uuid, one]));
  const itemsById = new Map(items.map((item) => [item.uuid, item]));
  const groupIndexes = new Map<Section, number>();

  for (const id of binder?.checklists ?? checklistsById.keys()) {
    const checklist = checklistsById.get(id);
    if (!checklist) {
      report(ReadCode.MissingReference, Severity.Error);
      continue;
    }
    const title = joinLines(checklist.name);
    if (title === '') {
      report(ReadCode.MissingText, Severity.Error);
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
      report(ReadCode.UnknownType, Severity.Warning, location);
    }
    if (hasSeveralLines(checklist.name)) {
      report(ReadCode.MultilineText, Severity.Warning, location);
    }
    if (
      typeof checklist.completionItem === 'number' &&
      checklist.completionItem !== findCompletion(category)
    ) {
      report(ReadCode.CompletionLeftOut, Severity.Warning, location);
    }
    for (const itemId of checklist.checklistItems) {
      const item = itemsById.get(itemId);
      if (item) {
        const itemLocation = { ...location, itemIndex: read.length };
        read.push(
          ...readItem(item, (code) => {
            report(code, Severity.Warning, itemLocation);
          }),
        );
      } else {
        report(ReadCode.MissingReference, Severity.Error, location);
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
        report(ReadCode.LineOutsideChecklist, Severity.Error);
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

const sectionNames = Object.values(Section);

function findChecklistSection({
  type,
  subtype,
}: GarminPilotChecklist): Section | undefined {
  return sectionNames.find(
    (name) =>
      sections[name].type === type && sections[name].subtype === subtype,
  );
}

/** The section of a checklist's category when its subtype is not known, and `other` when neither is. */
function findNearestSection({ type }: GarminPilotChecklist): Section {
  return (
    [Section.Abnormal, Section.Emergency].find(
      (name) => sections[name].type === type,
    ) ?? Section.Other
  );
}

/** Reads one item: a note as an item for its title and one for each line of its body, and anything else as a challenge. An item with no text is a blank. */
function readItem(
  { title, action, itemType }: GarminPilotItem,
  warn: (code: ReadCode) => void,
): ChecklistItem[] {
  if (isLiveDataItem(itemType)) {
    warn(ReadCode.LiveDataLeftOut);
  } else if (itemType !== CHECK_ITEM && itemType !== NOTE_ITEM) {
    warn(ReadCode.UnknownType);
  }
  if (hasSeveralLines(title) || hasSeveralLines(action)) {
    warn(ReadCode.MultilineText);
  }

  const text = joinLines(title);
  const response = joinLines(action);
  if (text === '' && response === '') {
    warn(ReadCode.MissingText);
    return [{ type: ItemType.Blank }];
  }
  if (itemType === NOTE_ITEM) {
    return [
      ...(text === '' ? [] : [{ type: ItemType.Title as const, text }]),
      ...readNoteBody(action ?? ''),
    ];
  }
  if (text === '') {
    warn(ReadCode.MissingText);
    return [{ type: ItemType.Challenge, challenge: response }];
  }
  return [
    {
      type: ItemType.Challenge,
      challenge: text,
      ...(response !== '' && { response }),
    },
  ];
}
