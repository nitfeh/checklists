import {
  type ChecklistComparison,
  type ItemChange,
  areItemListsEqual,
  compareChecklists,
  compareItems,
} from '@/checklist-comparison.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import type { ChecklistItem } from '@/schemas/checklist-item.js';
import type { ChecklistOrigin } from '@/schemas/checklist-origin.js';
import type { Checklist } from '@/schemas/checklist.js';

/** Where a checklist is in its file. */
export interface ChecklistLocation {
  groupIndex: number;
  checklistIndex: number;
}

/** Both sides changed a checklist's title, each its own way. `kept` stays; `offered` is the other side's. */
export interface TitleClash {
  kind: 'title';
  asTaken: string;
  kept: string;
  offered: string;
}

/** Both sides changed the same lines, each its own way. `kept` stays, from `index` in the merged items; `offered` is the other side's. */
export interface ItemsClash {
  kind: 'items';
  index: number;
  asTaken: ChecklistItem[];
  kept: ChecklistItem[];
  offered: ChecklistItem[];
}

export type ChecklistClash = TitleClash | ItemsClash;

/** Two sides' changes to the same checklist, carried into one. */
export interface MergedChecklist {
  title: string;
  items: ChecklistItem[];
  clashes: ChecklistClash[];
}

/**
 * Carries two sides' changes to a checklist into one, line by line, the title as one more line. Each side is compared with the checklist as taken: lines one side changed take that side's; lines both changed alike take them; lines both changed their own ways keep `kept`'s and are reported, with `offered`'s.
 */
export function mergeChecklists(
  asTaken: Pick<Checklist, 'title' | 'items'>,
  kept: Pick<Checklist, 'title' | 'items'>,
  offered: Pick<Checklist, 'title' | 'items'>,
): MergedChecklist {
  const clashes: ChecklistClash[] = [];
  let title = kept.title;
  if (kept.title === asTaken.title) {
    title = offered.title;
  } else if (offered.title !== asTaken.title && offered.title !== kept.title) {
    clashes.push({
      kind: 'title',
      asTaken: asTaken.title,
      kept: kept.title,
      offered: offered.title,
    });
  }

  const keptAt = mapKept(compareItems(asTaken.items, kept.items));
  const offeredAt = mapKept(compareItems(asTaken.items, offered.items));
  const items: ChecklistItem[] = [];
  let base = 0;
  let left = 0;
  let right = 0;
  for (let index = 0; index <= asTaken.items.length; index += 1) {
    const keptIndex =
      index === asTaken.items.length ? kept.items.length : keptAt.get(index);
    const offeredIndex =
      index === asTaken.items.length
        ? offered.items.length
        : offeredAt.get(index);
    if (keptIndex === undefined || offeredIndex === undefined) {
      continue;
    }

    const takenRun = asTaken.items.slice(base, index);
    const keptRun = kept.items.slice(left, keptIndex);
    const offeredRun = offered.items.slice(right, offeredIndex);
    if (areItemListsEqual(keptRun, takenRun)) {
      items.push(...offeredRun);
    } else if (
      areItemListsEqual(offeredRun, takenRun) ||
      areItemListsEqual(offeredRun, keptRun)
    ) {
      items.push(...keptRun);
    } else {
      clashes.push({
        kind: 'items',
        index: items.length,
        asTaken: takenRun,
        kept: keptRun,
        offered: offeredRun,
      });
      items.push(...keptRun);
    }

    const stable = kept.items[keptIndex];
    if (stable !== undefined) {
      items.push(stable);
    }
    base = index + 1;
    left = keptIndex + 1;
    right = offeredIndex + 1;
  }
  return { title, items, clashes };
}

/** Where a checklist stands against the entry it was taken from. */
export type LibraryStatusCode =
  | 'inStep'
  | 'changedInPlace'
  | 'newerVersion'
  | 'entryGone'
  | 'libraryNotGiven';

/** What taking an entry's update would do to a checklist. */
export interface OfferedUpdate {
  /** The entry's version now. */
  version: number;
  /** The checklist now against the checklist with the update carried in. */
  changes: ChecklistComparison;
  clashes: ChecklistClash[];
}

interface LibraryStatusBase extends ChecklistLocation {
  origin: ChecklistOrigin;
  /** The checklist as taken against the checklist now. */
  localChanges: ChecklistComparison;
}

/** A checklist whose entry has nothing new, or can't be found. */
export interface ChecklistWithNoUpdate extends LibraryStatusBase {
  status: 'inStep' | 'entryGone' | 'libraryNotGiven';
}

/** A checklist whose entry changed since it was taken: in place, with the same version, or with another version. */
export interface ChecklistWithUpdate extends LibraryStatusBase {
  status: 'changedInPlace' | 'newerVersion';
  update: OfferedUpdate;
}

export type ChecklistLibraryStatus =
  ChecklistWithNoUpdate | ChecklistWithUpdate;

/**
 * Returns where each checklist with an origin stands against the libraries given, in the file's order: in step; its entry changed in place, with the same version; its entry at another version; its entry gone; or its library not given. Each comes with its local changes, and an update with what it would change and its clashes. Nothing is changed.
 */
export function findLibraryStatus(
  file: ChecklistFile,
  libraries: readonly ChecklistFile[],
): ChecklistLibraryStatus[] {
  const statuses: ChecklistLibraryStatus[] = [];
  file.groups.forEach(({ checklists }, groupIndex) => {
    checklists.forEach((checklist, checklistIndex) => {
      const { origin } = checklist;
      if (origin === undefined) {
        return;
      }
      const base = {
        groupIndex,
        checklistIndex,
        origin,
        localChanges: compareChecklists(origin, checklist),
      };
      const found = findEntry(origin, libraries);
      if (found.status !== 'found') {
        statuses.push({ ...base, status: found.status });
        return;
      }

      const { entry } = found;
      const status = findUpdateStatus(origin, entry);
      if (status === 'inStep') {
        statuses.push({ ...base, status });
        return;
      }
      const merged = mergeChecklists(origin, checklist, entry);
      statuses.push({
        ...base,
        status,
        update: {
          version: entry.version,
          changes: compareChecklists(checklist, merged),
          clashes: merged.clashes,
        },
      });
    });
  });
  return statuses;
}

/** No checklist with an origin at the location given. */
export interface NoOrigin {
  status: 'noOrigin';
}

/** A checklist's entry has nothing new, or can't be found. The file is returned as it was. */
export interface NoUpdateTaken {
  status: 'inStep' | 'entryGone' | 'libraryNotGiven';
  file: ChecklistFile;
}

/** A file with an entry's update carried into one checklist. */
export interface UpdateTaken {
  status: 'updated';
  file: ChecklistFile;
  clashes: ChecklistClash[];
}

export type TakeLibraryUpdateResult = UpdateTaken | NoUpdateTaken | NoOrigin;

/**
 * Carries an entry's update into the checklist taken from it. Lines both changed their own ways keep the checklist's and are reported. The origin moves to the entry now, so from then on a clash is a local change like any other. A checklist with no local change becomes the entry.
 */
export function takeLibraryUpdate(
  file: ChecklistFile,
  location: ChecklistLocation,
  libraries: readonly ChecklistFile[],
): TakeLibraryUpdateResult {
  const checklist = findChecklist(file, location);
  const origin = checklist?.origin;
  if (checklist === undefined || origin === undefined) {
    return { status: 'noOrigin' };
  }
  const found = findEntry(origin, libraries);
  if (found.status !== 'found') {
    return { status: found.status, file };
  }
  const { entry, libraryId } = found;
  if (findUpdateStatus(origin, entry) === 'inStep') {
    return { status: 'inStep', file };
  }

  const { title, items, clashes } = mergeChecklists(origin, checklist, entry);
  return {
    status: 'updated',
    file: replaceChecklist(file, location, {
      ...checklist,
      title,
      items,
      origin: createOrigin(libraryId, entry),
    }),
    clashes,
  };
}

/** A checklist's local changes carried into its entry. */
export interface ChecklistPromoted {
  status: 'promoted';
  /** The library with the entry changed. */
  library: ChecklistFile;
  /** The file with the checklist's origin moved to the entry as it is now. */
  file: ChecklistFile;
  /** Where the entry had changed the same lines its own way. The entry keeps its lines, and `offered` is the checklist's. */
  clashes: ChecklistClash[];
}

/** A checklist whose entry can't be found. Nothing is changed. */
export interface NotPromoted {
  status: 'entryGone' | 'libraryNotGiven';
}

export type PromoteToLibraryResult = ChecklistPromoted | NotPromoted | NoOrigin;

/**
 * Carries a checklist's local changes into the entry it was taken from. What the entry changed since is kept, and where both changed the same lines the entry keeps its own and the clash is reported. With `newVersion` the entry's version rises by one; without, the change is made in place. The checklist takes the entry's other changes too, as `takeLibraryUpdate` would, and its origin moves to the entry as it is now.
 */
export function promoteToLibrary(
  file: ChecklistFile,
  location: ChecklistLocation,
  libraries: readonly ChecklistFile[],
  options: { newVersion: boolean },
): PromoteToLibraryResult {
  const checklist = findChecklist(file, location);
  const origin = checklist?.origin;
  if (checklist === undefined || origin === undefined) {
    return { status: 'noOrigin' };
  }
  const found = findEntry(origin, libraries);
  if (found.status !== 'found') {
    return { status: found.status };
  }

  const { entry, library, libraryId } = found;
  const promoted = mergeChecklists(origin, entry, checklist);
  const changedEntry = {
    ...entry,
    title: promoted.title,
    items: promoted.items,
    version: options.newVersion ? entry.version + 1 : entry.version,
  };
  const taken = mergeChecklists(origin, checklist, entry);
  return {
    status: 'promoted',
    library: replaceChecklist(library, found, changedEntry),
    file: replaceChecklist(file, location, {
      ...checklist,
      title: taken.title,
      items: taken.items,
      origin: createOrigin(libraryId, changedEntry),
    }),
    clashes: promoted.clashes,
  };
}

/** A checklist tied to an entry. */
export interface ChecklistAttached {
  status: 'attached';
  file: ChecklistFile;
}

/** A library with no id, which an origin can't point at. */
export interface LibraryHasNoId {
  status: 'libraryHasNoId';
}

/** No entry with the id given in the library. */
export interface EntryNotFound {
  status: 'entryNotFound';
}

/** No checklist at the location given. */
export interface NoChecklist {
  status: 'noChecklist';
}

export type AttachToLibraryResult =
  ChecklistAttached | LibraryHasNoId | EntryNotFound | NoChecklist;

/**
 * Ties a checklist to a library's entry, so a copy made before can join the library. The origin is the entry as it is now, so whatever differs is the checklist's local changes. An origin it had is replaced.
 */
export function attachToLibrary(
  file: ChecklistFile,
  location: ChecklistLocation,
  library: ChecklistFile,
  entryId: string,
): AttachToLibraryResult {
  const checklist = findChecklist(file, location);
  if (checklist === undefined) {
    return { status: 'noChecklist' };
  }
  if (library.id === undefined) {
    return { status: 'libraryHasNoId' };
  }
  const found = findEntryInLibrary(library, entryId);
  if (found === undefined) {
    return { status: 'entryNotFound' };
  }
  return {
    status: 'attached',
    file: replaceChecklist(file, location, {
      ...checklist,
      origin: createOrigin(library.id, found.entry),
    }),
  };
}

/** A checklist that is a library's entry: it has an id and a version. */
type Entry = Checklist & { id: string; version: number };

type FoundEntry =
  | {
      status: 'found';
      library: ChecklistFile;
      libraryId: string;
      entry: Entry;
      groupIndex: number;
      checklistIndex: number;
    }
  | { status: 'entryGone' | 'libraryNotGiven' };

function findEntry(
  origin: ChecklistOrigin,
  libraries: readonly ChecklistFile[],
): FoundEntry {
  const library = libraries.find(({ id }) => id === origin.libraryId);
  if (library === undefined) {
    return { status: 'libraryNotGiven' };
  }
  const found = findEntryInLibrary(library, origin.entryId);
  return found === undefined
    ? { status: 'entryGone' }
    : { status: 'found', library, libraryId: origin.libraryId, ...found };
}

function findEntryInLibrary(
  library: ChecklistFile,
  entryId: string,
): ({ entry: Entry } & ChecklistLocation) | undefined {
  for (const [groupIndex, { checklists }] of library.groups.entries()) {
    for (const [checklistIndex, checklist] of checklists.entries()) {
      const { id, version } = checklist;
      if (id === entryId && version !== undefined) {
        return {
          entry: { ...checklist, id, version },
          groupIndex,
          checklistIndex,
        };
      }
    }
  }
  return undefined;
}

function findUpdateStatus(
  origin: ChecklistOrigin,
  entry: Entry,
): 'inStep' | 'changedInPlace' | 'newerVersion' {
  if (entry.version !== origin.version) {
    return 'newerVersion';
  }
  return entry.title === origin.title &&
    areItemListsEqual(entry.items, origin.items)
    ? 'inStep'
    : 'changedInPlace';
}

function createOrigin(libraryId: string, entry: Entry): ChecklistOrigin {
  return {
    libraryId,
    entryId: entry.id,
    version: entry.version,
    title: entry.title,
    items: entry.items,
  };
}

function findChecklist(
  file: ChecklistFile,
  { groupIndex, checklistIndex }: ChecklistLocation,
): Checklist | undefined {
  return file.groups[groupIndex]?.checklists[checklistIndex];
}

function replaceChecklist(
  file: ChecklistFile,
  { groupIndex, checklistIndex }: ChecklistLocation,
  checklist: Checklist,
): ChecklistFile {
  return {
    ...file,
    groups: file.groups.map((group, index) =>
      index === groupIndex
        ? {
            ...group,
            checklists: group.checklists.map((other, otherIndex) =>
              otherIndex === checklistIndex ? checklist : other,
            ),
          }
        : group,
    ),
  };
}

/** Each kept item's index on the second side, by its index on the first. */
function mapKept(changes: readonly ItemChange[]): Map<number, number> {
  const kept = new Map<number, number>();
  for (const change of changes) {
    if (change.kind === 'kept') {
      kept.set(change.beforeIndex, change.afterIndex);
    }
  }
  return kept;
}
