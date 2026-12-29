import { findCategoryInTitle } from '@/checklist-category.js';
import { listTexts } from '@/checklist-texts.js';
import type { TextLocation } from '@/export-losses.js';
import { findDirectionControls } from '@/invisible-characters.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import { Category } from '@/schemas/checklist-group.js';
import { foldText } from '@/text-folding.js';

/** How serious a problem is. An `error` leaves nothing to write; a `warning` is something a target may reject or a reader may trip on. */
export enum Severity {
  Error = 'error',
  Warning = 'warning',
}

/** What a `ChecklistProblem` reports. */
export enum ProblemCode {
  EmptyFile = 'emptyFile',
  EmptyGroup = 'emptyGroup',
  EmptyChecklist = 'emptyChecklist',
  DuplicateGroupTitle = 'duplicateGroupTitle',
  DuplicateChecklistTitle = 'duplicateChecklistTitle',
  CategoryDiffersFromTitle = 'categoryDiffersFromTitle',
  DirectionControl = 'directionControl',
}

/** A file with no groups. */
export interface EmptyFileProblem {
  code: ProblemCode.EmptyFile;
  severity: Severity;
}

/** A group with no checklists. */
export interface EmptyGroupProblem {
  code: ProblemCode.EmptyGroup;
  severity: Severity;
  groupIndex: number;
}

/** A checklist with no items. */
export interface EmptyChecklistProblem {
  code: ProblemCode.EmptyChecklist;
  severity: Severity;
  groupIndex: number;
  checklistIndex: number;
}

/** Groups of one category that share a title, whatever its case. */
export interface DuplicateGroupTitleProblem {
  code: ProblemCode.DuplicateGroupTitle;
  severity: Severity;
  title: string;
  groupIndexes: number[];
}

/** Checklists of one group that share a title, whatever its case. */
export interface DuplicateChecklistTitleProblem {
  code: ProblemCode.DuplicateChecklistTitle;
  severity: Severity;
  groupIndex: number;
  title: string;
  checklistIndexes: number[];
}

/** A group whose title names one category while the group has another. "Abnormal landings" in an emergency group names none. */
export interface CategoryDiffersFromTitleProblem {
  code: ProblemCode.CategoryDiffersFromTitle;
  severity: Severity;
  groupIndex: number;
  category: Category;
  titleCategory: Category;
}

/** A text with characters that turn the direction of the line, so it may show in another order than the one it is stored in: "NO" as "ON". A left-to-right, right-to-left or Arabic letter mark is not one. */
export type DirectionControlProblem = TextLocation & {
  code: ProblemCode.DirectionControl;
  severity: Severity;
  /** Each such character of the text, or of the challenge and its response, once. */
  characters: string[];
};

/** A problem with a checklist file. */
export type ChecklistProblem =
  | EmptyFileProblem
  | EmptyGroupProblem
  | EmptyChecklistProblem
  | DuplicateGroupTitleProblem
  | DuplicateChecklistTitleProblem
  | CategoryDiffersFromTitleProblem
  | DirectionControlProblem;

/** Returns every problem with a checklist file: no groups, then groups that share a title, then for each group its category against its title, no checklists, checklists that share a title and each checklist with no items, then each text with a direction control in it. An empty list means none was found. */
export function findChecklistProblems(file: ChecklistFile): ChecklistProblem[] {
  const problems: ChecklistProblem[] = [];
  if (file.groups.length === 0) {
    problems.push({ code: ProblemCode.EmptyFile, severity: Severity.Error });
  }

  for (const { title, indexes } of findSharedTitles(
    file.groups,
    ({ category }) => category,
  )) {
    problems.push({
      code: ProblemCode.DuplicateGroupTitle,
      severity: Severity.Warning,
      title,
      groupIndexes: indexes,
    });
  }

  file.groups.forEach((group, groupIndex) => {
    const titleCategory = findCategoryInTitle(
      group.category === Category.Emergency
        ? group.title.replace(ABNORMAL_LANDINGS, '')
        : group.title,
    );
    if (titleCategory !== undefined && titleCategory !== group.category) {
      problems.push({
        code: ProblemCode.CategoryDiffersFromTitle,
        severity: Severity.Warning,
        groupIndex,
        category: group.category,
        titleCategory,
      });
    }
    if (group.checklists.length === 0) {
      problems.push({
        code: ProblemCode.EmptyGroup,
        severity: Severity.Warning,
        groupIndex,
      });
    }
    for (const { title, indexes } of findSharedTitles(group.checklists)) {
      problems.push({
        code: ProblemCode.DuplicateChecklistTitle,
        severity: Severity.Warning,
        groupIndex,
        title,
        checklistIndexes: indexes,
      });
    }
    group.checklists.forEach((checklist, checklistIndex) => {
      if (checklist.items.length === 0) {
        problems.push({
          code: ProblemCode.EmptyChecklist,
          severity: Severity.Warning,
          groupIndex,
          checklistIndex,
        });
      }
    });
  });

  for (const { location, texts } of listTexts(file)) {
    const characters = findDirectionControls(texts.join(''));
    if (characters.length > 0) {
      problems.push({
        code: ProblemCode.DirectionControl,
        severity: Severity.Warning,
        ...location,
        characters,
      });
    }
  }

  return problems;
}

/** Whether any of the problems is an error. */
export function hasChecklistErrors(
  problems: readonly { severity: Severity }[],
): boolean {
  return problems.some(({ severity }) => severity === Severity.Error);
}

/** What handbooks call landings with a flat tire or a gear that won't lock, which they list as emergencies. */
const ABNORMAL_LANDINGS =
  /(?<![\p{L}\p{N}])abnormal\s+landings?(?![\p{L}\p{N}])/iu;

interface SharedTitle {
  /** The title as its first holder spells it. */
  title: string;
  indexes: number[];
}

/** The titles more than one has, among those of the same kind where `findKind` is given. */
function findSharedTitles<Titled extends { title: string }>(
  titled: readonly Titled[],
  findKind: (one: Titled) => string = () => '',
): SharedTitle[] {
  const byTitle = new Map<string, SharedTitle>();
  titled.forEach((one, index) => {
    const { title } = one;
    const key = `${findKind(one)}\n${foldText(title)}`;
    const shared = byTitle.get(key);
    if (shared) {
      shared.indexes.push(index);
    } else {
      byTitle.set(key, { title, indexes: [index] });
    }
  });
  return [...byTitle.values()].filter(({ indexes }) => indexes.length > 1);
}
