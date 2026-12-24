import { hasChecklistErrors } from '@/checklist-problems.js';
import type {
  ExportLoss,
  GroupLocation,
  ItemLocation,
  LineLocation,
} from '@/export-losses.js';
import {
  AES_BLOCK_LENGTH,
  decryptAesCbc,
  encryptAesCbc,
} from '@/formats/aes-cbc.js';
import { findMetadataLosses } from '@/formats/format-fitting.js';
import type { RenderedFile } from '@/formats/rendered-file.js';
import {
  hasSeveralLines,
  joinLines,
  readNoteBody,
} from '@/formats/text-reading.js';
import { createRandomBytes, formatUuid } from '@/formats/uuid.js';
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
import {
  type ChecklistCategory,
  type ChecklistGroup,
  checklistCategorySchema,
} from '@/schemas/checklist-group.js';
import type { ChecklistItem } from '@/schemas/checklist-item.js';
import {
  type ForeflightContent,
  type ForeflightItem,
  foreflightContentSchema,
} from '@/schemas/foreflight-content.js';
import type { ReadOptions, WriteOptions } from '@/schemas/format-options.js';

/** ForeFlight. Its guide gives no limit on a text's length or characters. */
export const foreflightFormat: ChecklistFormat = {
  id: 'foreflight',
  destination: 'efb',
  extension: '.fmd',
  fileName: 'checklists.fmd',
  metadataFields: ['name', 'makeAndModel', 'registration'],
  carriesGroups: true,
  carriesEmptyChecklists: true,
  itemTypes: ['challenge', 'title', 'note'],
  carriesIndent: false,
  carriesCentering: false,
  carriesMemory: false,
  widths: [],
  characters: undefined,
};

/** The key every file is encrypted with. */
const KEY = new TextEncoder().encode('81e06e41a93f3848');
const SCHEMA_VERSION = '1.0';
const DETAIL_ITEM = 'comment';
/** A keyword at the start of a text, with or without text after it. A keyword alone above a line of a note is read as that line's. */
const STARTS_WITH_KEYWORD = /^(?:note|caution|warning)\s*:/iu;

/** The three groups a file always has, in the order the app shows them. */
const categories = checklistCategorySchema.options;

interface WrittenCheck {
  objectId: string;
  title: string;
  detail?: string;
  note?: string;
}

interface WrittenDetail {
  objectId: string;
  type: typeof DETAIL_ITEM;
  title?: string;
  detail?: string;
}

/** Lays out a checklist file as the JSON of one ForeFlight checklist. */
export function renderForeflightFile(
  file: ChecklistFile,
  { randomBytes = createRandomBytes }: WriteOptions,
): RenderedFile {
  const createId = () => formatUuid(randomBytes(16)).replaceAll('-', '');
  const losses: ExportLoss[] = findMetadataLosses(file, foreflightFormat);
  const objectId = createId();
  const subgroups = new Map<ChecklistCategory, object[]>(
    categories.map((category) => [category, []]),
  );
  file.groups.forEach(({ title, category, checklists }, groupIndex) => {
    const lists = checklists.map(
      ({ title: listTitle, items }, checklistIndex) => {
        const listId = createId();
        const written = formatItems(
          items,
          { groupIndex, checklistIndex },
          createId,
          losses,
        );
        return {
          objectId: listId,
          title: listTitle,
          ...(written.length > 0 && { items: written }),
        };
      },
    );
    subgroups.get(category)?.push({
      objectId: createId(),
      title,
      ...(lists.length > 0 && { items: lists }),
    });
  });

  if (!file.groups.some(({ checklists }) => checklists.length > 0)) {
    return { contents: '', losses };
  }
  const { name, makeAndModel, registration } = file.metadata;
  const contents = {
    type: 'checklist',
    payload: {
      objectId,
      schemaVersion: SCHEMA_VERSION,
      metadata: {
        ...(name !== undefined && { name }),
        ...(makeAndModel !== undefined && { detail: makeAndModel }),
        ...(registration !== undefined && { tailNumber: registration }),
      },
      groups: categories.map((groupType) => {
        const items = subgroups.get(groupType) ?? [];
        return {
          objectId: createId(),
          groupType,
          ...(items.length > 0 && { items }),
        };
      }),
    },
  };
  return { contents: JSON.stringify(contents), losses };
}

/** Writes a checklist's items. A note right after a challenge, or after a note written into one, goes into that challenge's note; anything else is an item of its own. */
function formatItems(
  items: readonly ChecklistItem[],
  checklist: LineLocation,
  createId: () => string,
  losses: ExportLoss[],
): (WrittenCheck | WrittenDetail)[] {
  const written: (WrittenCheck | WrittenDetail)[] = [];
  let lastCheck: WrittenCheck | undefined;

  items.forEach((item, itemIndex) => {
    const location: ItemLocation = { ...checklist, itemIndex };
    if (item.type === 'blank') {
      losses.push({ code: 'blankLeftOut', ...location });
      lastCheck = undefined;
      return;
    }
    if (item.type === 'challenge' && item.memory) {
      losses.push({ code: 'memoryLeftOut', ...location });
    }
    if (item.centered) {
      losses.push({ code: 'centeringLeftOut', ...location });
    }
    if (item.indent !== undefined) {
      losses.push({ code: 'indentLeftOut', ...location, indent: item.indent });
    }
    const spellOut = (text: string) => {
      losses.push({ code: 'itemTypeSpelledOut', ...location, type: item.type });
      return `${item.type.toUpperCase()}: ${text}`;
    };
    const addDetail = (fields: { title?: string; detail?: string }) => {
      written.push({ objectId: createId(), type: DETAIL_ITEM, ...fields });
      lastCheck = undefined;
    };

    switch (item.type) {
      case 'challenge': {
        lastCheck = {
          objectId: createId(),
          title: item.challenge,
          ...(item.response !== undefined && { detail: item.response }),
        };
        written.push(lastCheck);
        return;
      }
      case 'note': {
        // A note that starts with a keyword is spelled out, or it would be read as that type.
        const text = STARTS_WITH_KEYWORD.test(item.text)
          ? spellOut(item.text)
          : item.text;
        if (lastCheck) {
          lastCheck.note =
            lastCheck.note === undefined ? text : `${lastCheck.note}\n${text}`;
        } else {
          addDetail({ detail: text });
        }
        return;
      }
      case 'title':
        addDetail({ title: item.text });
        return;
      case 'text':
        losses.push({ code: 'itemTypeLeftOut', ...location, type: 'text' });
        addDetail({ detail: item.text });
        return;
      case 'caution':
      case 'warning':
        addDetail({ detail: spellOut(item.text) });
        return;
    }
  });
  return written;
}

/** Encrypts a checklist's JSON as the app does, behind a random IV. */
export async function encodeForeflight(
  contents: string,
  { randomBytes = createRandomBytes }: WriteOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = randomBytes(AES_BLOCK_LENGTH);
  const ciphertext = await encryptAesCbc(
    new TextEncoder().encode(contents),
    KEY,
    iv,
  );
  const bytes = new Uint8Array(iv.length + ciphertext.length);
  bytes.set(iv);
  bytes.set(ciphertext, iv.length);
  return bytes;
}

/** Reads a ForeFlight checklist. */
export async function readForeflight(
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
    location?: GroupLocation | LineLocation,
  ) => {
    problems.push({ code, severity, ...(location && { location }) });
  };

  const content = await decryptContent(bytes);
  if (!content) {
    report('unreadableContents', 'error');
    return buildResult();
  }
  const { schemaVersion, metadata: read, groups: readGroups } = content.payload;
  if (schemaVersion !== SCHEMA_VERSION) {
    report('unknownRevision', 'warning');
  }

  const readMetadata = (
    field: keyof ChecklistMetadata,
    text: string | null | undefined,
  ) => {
    const line = joinLines(text);
    if (line !== '') {
      metadata[field] = line;
    }
    if (hasSeveralLines(text)) {
      report('multilineText', 'warning');
    }
  };
  readMetadata('name', read?.name);
  readMetadata('makeAndModel', read?.detail);
  readMetadata('registration', read?.tailNumber);

  for (const { groupType, items: subgroups } of readGroups) {
    const known = categories.find((category) => category === groupType);
    if (!known) {
      report('unknownType', 'warning');
    }
    const category = known ?? 'normal';

    for (const subgroup of subgroups ?? []) {
      const groupLocation = { groupIndex: groups.length };
      const title = joinLines(subgroup.title);
      if (title === '') {
        report('missingGroupTitle', 'warning', groupLocation);
      } else if (hasSeveralLines(subgroup.title)) {
        report('multilineText', 'warning', groupLocation);
      }
      const group: ChecklistGroup = {
        title: title === '' ? groupTitles[category] : title,
        category,
        checklists: [],
      };
      groups.push(group);

      for (const list of subgroup.items ?? []) {
        const listTitle = joinLines(list.title);
        if (listTitle === '') {
          report('missingText', 'error', groupLocation);
          continue;
        }
        const location = {
          ...groupLocation,
          checklistIndex: group.checklists.length,
        };
        const read: ChecklistItem[] = [];
        group.checklists.push({ title: listTitle, items: read });
        if (hasSeveralLines(list.title)) {
          report('multilineText', 'warning', location);
        }
        for (const item of list.items ?? []) {
          const itemLocation = { ...location, itemIndex: read.length };
          read.push(
            ...readItem(item, (code) => {
              report(code, 'warning', itemLocation);
            }),
          );
        }
      }
    }
  }
  return buildResult();
}

/** Decrypts a file down to its JSON. Undefined when any layer of it is damaged or is something else. */
/** Whether the bytes decrypt to a ForeFlight checklist. */
export async function isForeflightFile(bytes: Uint8Array): Promise<boolean> {
  return (await decryptContent(bytes)) !== undefined;
}

async function decryptContent(
  bytes: Uint8Array,
): Promise<ForeflightContent | undefined> {
  if (bytes.length < 2 * AES_BLOCK_LENGTH) {
    return undefined;
  }
  const plaintext = await decryptAesCbc(
    bytes.subarray(AES_BLOCK_LENGTH),
    KEY,
    bytes.subarray(0, AES_BLOCK_LENGTH),
  );
  try {
    const json: unknown =
      plaintext &&
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
    return foreflightContentSchema.safeParse(json).data;
  } catch {
    return undefined;
  }
}

/** Whether an item carries actions, which a checklist file does not hold. */
function hasActions(actions: unknown): boolean {
  return (
    actions !== undefined &&
    actions !== null &&
    !(Array.isArray(actions) && actions.length === 0)
  );
}

/** Reads one item: a check item as a challenge and a note item for each line of its note, and a detail item as a title and a note item for each line of its text. An item with no text is a blank. */
function readItem(
  { type, title, detail, note, actions }: ForeflightItem,
  warn: (code: ChecklistReadProblemCode) => void,
): ChecklistItem[] {
  if (hasActions(actions)) {
    warn('actionsLeftOut');
  }
  const isDetail = type === DETAIL_ITEM;
  if (!isDetail && type !== undefined && type !== null) {
    warn('unknownType');
  }

  const text = joinLines(title);
  if (hasSeveralLines(title) || (!isDetail && hasSeveralLines(detail))) {
    warn('multilineText');
  }
  if (isDetail) {
    const body = readNoteBody(detail ?? '');
    if (text === '' && body.length === 0) {
      warn('missingText');
      return [{ type: 'blank' }];
    }
    return [
      ...(text === '' ? [] : [{ type: 'title' as const, text }]),
      ...body,
    ];
  }

  const response = joinLines(detail);
  const notes = readNoteBody(note ?? '');
  if (text === '' && response === '') {
    warn('missingText');
    return notes.length > 0 ? notes : [{ type: 'blank' }];
  }
  if (text === '') {
    warn('missingText');
    return [{ type: 'challenge', challenge: response }, ...notes];
  }
  return [
    {
      type: 'challenge',
      challenge: text,
      ...(response !== '' && { response }),
    },
    ...notes,
  ];
}
