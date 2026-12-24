import type {
  ChecklistFile,
  ChecklistMetadata,
} from '@/schemas/checklist-file.js';
import type { ChecklistItem } from '@/schemas/checklist-item.js';
import type { Checklist } from '@/schemas/checklist.js';
import { foldText } from '@/text-folding.js';

/** What became of an item, a checklist or a group between two versions. */
export enum ChangeKind {
  Kept = 'kept',
  Added = 'added',
  Removed = 'removed',
  Changed = 'changed',
  Matched = 'matched',
}

/** An item found alike on both sides. */
export interface KeptItem {
  kind: ChangeKind.Kept;
  beforeIndex: number;
  afterIndex: number;
}

/** An item only the second side has. */
export interface AddedItem {
  kind: ChangeKind.Added;
  afterIndex: number;
}

/** An item only the first side has. */
export interface RemovedItem {
  kind: ChangeKind.Removed;
  beforeIndex: number;
}

/** An item of the first side that the second has in its place, of the same type, worded or laid out another way. */
export interface ChangedItem {
  kind: ChangeKind.Changed;
  beforeIndex: number;
  afterIndex: number;
}

/** One line of a comparison. In order, each side's indexes rise and each index of each side appears once. */
export type ItemChange = KeptItem | AddedItem | RemovedItem | ChangedItem;

/** Two checklists compared. */
export interface ChecklistComparison {
  titleChanged: boolean;
  items: ItemChange[];
}

/** Whether two items are the same: the same type, words and layout. */
export function areItemsEqual(a: ChecklistItem, b: ChecklistItem): boolean {
  const left: Readonly<Record<string, unknown>> = a;
  const right: Readonly<Record<string, unknown>> = b;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => left[key] === right[key]);
}

/** Whether two lists hold the same items in the same order. */
export function areItemListsEqual(
  a: readonly ChecklistItem[],
  b: readonly ChecklistItem[],
): boolean {
  return (
    a.length === b.length &&
    a.every((item, index) => {
      const other = b[index];
      return other !== undefined && areItemsEqual(item, other);
    })
  );
}

/**
 * Compares two lists of items, line by line, in order. The items kept are the longest run the two have in common. Between two kept items, the removed and added ones of the same type are paired in order as changed.
 */
export function compareItems(
  before: readonly ChecklistItem[],
  after: readonly ChecklistItem[],
): ItemChange[] {
  const common = countCommonFromEnd(before, after);
  const changes: ItemChange[] = [];
  let removed: number[] = [];
  let added: number[] = [];
  const closeRun = () => {
    changes.push(...pairRun(before, after, removed, added));
    removed = [];
    added = [];
  };

  let beforeIndex = 0;
  let afterIndex = 0;
  while (beforeIndex < before.length || afterIndex < after.length) {
    const left = before[beforeIndex];
    const right = after[afterIndex];
    if (
      left !== undefined &&
      right !== undefined &&
      areItemsEqual(left, right)
    ) {
      closeRun();
      changes.push({ kind: ChangeKind.Kept, beforeIndex, afterIndex });
      beforeIndex += 1;
      afterIndex += 1;
    } else if (
      left !== undefined &&
      (right === undefined ||
        common(beforeIndex + 1, afterIndex) >=
          common(beforeIndex, afterIndex + 1))
    ) {
      removed.push(beforeIndex);
      beforeIndex += 1;
    } else {
      added.push(afterIndex);
      afterIndex += 1;
    }
  }
  closeRun();
  return changes;
}

/** Compares two checklists: their titles, exactly, and their items. */
export function compareChecklists(
  before: Pick<Checklist, 'title' | 'items'>,
  after: Pick<Checklist, 'title' | 'items'>,
): ChecklistComparison {
  return {
    titleChanged: before.title !== after.title,
    items: compareItems(before.items, after.items),
  };
}

/** Whether a comparison found any difference. */
export function hasChecklistChanges(comparison: ChecklistComparison): boolean {
  return (
    comparison.titleChanged ||
    comparison.items.some(({ kind }) => kind !== ChangeKind.Kept)
  );
}

/** A checklist found on both sides by its title, whatever its case. */
export interface MatchedChecklist {
  kind: ChangeKind.Matched;
  beforeIndex: number;
  afterIndex: number;
  comparison: ChecklistComparison;
}

/** A checklist only the second side has. */
export interface AddedChecklist {
  kind: ChangeKind.Added;
  afterIndex: number;
}

/** A checklist only the first side has. */
export interface RemovedChecklist {
  kind: ChangeKind.Removed;
  beforeIndex: number;
}

export type ChecklistChange =
  MatchedChecklist | AddedChecklist | RemovedChecklist;

/** A group found on both sides by its title, whatever its case, with its checklists matched the same way. */
export interface MatchedGroup {
  kind: ChangeKind.Matched;
  beforeIndex: number;
  afterIndex: number;
  titleChanged: boolean;
  categoryChanged: boolean;
  checklists: ChecklistChange[];
}

/** A group only the second side has. */
export interface AddedGroup {
  kind: ChangeKind.Added;
  afterIndex: number;
}

/** A group only the first side has. */
export interface RemovedGroup {
  kind: ChangeKind.Removed;
  beforeIndex: number;
}

export type GroupChange = MatchedGroup | AddedGroup | RemovedGroup;

/** Two checklist files compared. */
export interface ChecklistFileComparison {
  /** The metadata fields whose values differ. */
  metadataChanged: (keyof ChecklistMetadata)[];
  groups: GroupChange[];
}

const metadataFields: readonly (keyof ChecklistMetadata)[] = [
  'name',
  'makeAndModel',
  'registration',
  'description',
  'manufacturer',
  'copyright',
];

/**
 * Compares two checklist files. Groups are matched by title, whatever its case, and so are the checklists of two matched groups; where several share a title, the first not yet matched is taken. Matched and added ones are listed in the second file's order, then the removed ones in the first's. Ids and origins are not compared.
 */
export function compareChecklistFiles(
  before: ChecklistFile,
  after: ChecklistFile,
): ChecklistFileComparison {
  return {
    metadataChanged: metadataFields.filter(
      (field) => before.metadata[field] !== after.metadata[field],
    ),
    groups: matchByTitle(before.groups, after.groups).map(
      (match): GroupChange => {
        if (match.kind !== ChangeKind.Matched) {
          return match;
        }
        const left = before.groups[match.beforeIndex];
        const right = after.groups[match.afterIndex];
        if (left === undefined || right === undefined) {
          throw new Error('A matched group is missing.');
        }
        return {
          ...match,
          titleChanged: left.title !== right.title,
          categoryChanged: left.category !== right.category,
          checklists: matchByTitle(left.checklists, right.checklists).map(
            (checklist): ChecklistChange => {
              if (checklist.kind !== ChangeKind.Matched) {
                return checklist;
              }
              const was = left.checklists[checklist.beforeIndex];
              const is = right.checklists[checklist.afterIndex];
              if (was === undefined || is === undefined) {
                throw new Error('A matched checklist is missing.');
              }
              return { ...checklist, comparison: compareChecklists(was, is) };
            },
          ),
        };
      },
    ),
  };
}

type TitleMatch =
  | { kind: ChangeKind.Matched; beforeIndex: number; afterIndex: number }
  | AddedChecklist
  | RemovedChecklist;

function matchByTitle(
  before: readonly { title: string }[],
  after: readonly { title: string }[],
): TitleMatch[] {
  const unmatched = new Map<string, number[]>();
  before.forEach(({ title }, index) => {
    const key = foldText(title);
    unmatched.set(key, [...(unmatched.get(key) ?? []), index]);
  });

  const matches: TitleMatch[] = after.map(({ title }, afterIndex) => {
    const beforeIndex = unmatched.get(foldText(title))?.shift();
    return beforeIndex === undefined
      ? { kind: ChangeKind.Added, afterIndex }
      : { kind: ChangeKind.Matched, beforeIndex, afterIndex };
  });
  const removed = [...unmatched.values()]
    .flat()
    .sort((a, b) => a - b)
    .map((beforeIndex): RemovedChecklist => ({
      kind: ChangeKind.Removed,
      beforeIndex,
    }));
  return [...matches, ...removed];
}

/** Returns a function giving the length of the longest common run of `before` from one index and `after` from another. */
function countCommonFromEnd(
  before: readonly ChecklistItem[],
  after: readonly ChecklistItem[],
): (beforeIndex: number, afterIndex: number) => number {
  const width = after.length + 1;
  const table = new Uint32Array((before.length + 1) * width);
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      const left = before[i];
      const right = after[j];
      table[i * width + j] =
        left !== undefined && right !== undefined && areItemsEqual(left, right)
          ? (table[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(
              table[(i + 1) * width + j] ?? 0,
              table[i * width + j + 1] ?? 0,
            );
    }
  }
  return (i, j) => table[i * width + j] ?? 0;
}

/** Pairs the removed and added items between two kept ones, in order and by type, keeping both sides' indexes rising. */
function pairRun(
  before: readonly ChecklistItem[],
  after: readonly ChecklistItem[],
  removed: readonly number[],
  added: readonly number[],
): ItemChange[] {
  const changes: ItemChange[] = [];
  let next = 0;
  for (const beforeIndex of removed) {
    const type = before[beforeIndex]?.type;
    const found = added.findIndex(
      (afterIndex, position) =>
        position >= next && after[afterIndex]?.type === type,
    );
    if (found === -1) {
      changes.push({ kind: ChangeKind.Removed, beforeIndex });
      continue;
    }
    for (const afterIndex of added.slice(next, found)) {
      changes.push({ kind: ChangeKind.Added, afterIndex });
    }
    const afterIndex = added[found];
    if (afterIndex !== undefined) {
      changes.push({ kind: ChangeKind.Changed, beforeIndex, afterIndex });
    }
    next = found + 1;
  }
  for (const afterIndex of added.slice(next)) {
    changes.push({ kind: ChangeKind.Added, afterIndex });
  }
  return changes;
}
