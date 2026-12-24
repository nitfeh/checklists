import { findCategoryInTitle } from '@/checklist-category.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import type { ChecklistCategory } from '@/schemas/checklist-group.js';
import { foldText } from '@/text-folding.js';

/** An `error` leaves nothing to write; a `warning` is something a target may reject or a reader may trip on. */
export type ChecklistProblemSeverity = 'error' | 'warning';

/** A file with no groups. */
export interface EmptyFileProblem {
  code: 'emptyFile';
  severity: ChecklistProblemSeverity;
}

/** A group with no checklists. */
export interface EmptyGroupProblem {
  code: 'emptyGroup';
  severity: ChecklistProblemSeverity;
  groupIndex: number;
}

/** A checklist with no items. */
export interface EmptyChecklistProblem {
  code: 'emptyChecklist';
  severity: ChecklistProblemSeverity;
  groupIndex: number;
  checklistIndex: number;
}

/** Groups that share a title, whatever its case. */
export interface DuplicateGroupTitleProblem {
  code: 'duplicateGroupTitle';
  severity: ChecklistProblemSeverity;
  title: string;
  groupIndexes: number[];
}

/** Checklists of one group that share a title, whatever its case. */
export interface DuplicateChecklistTitleProblem {
  code: 'duplicateChecklistTitle';
  severity: ChecklistProblemSeverity;
  groupIndex: number;
  title: string;
  checklistIndexes: number[];
}

/** A group whose title names one category while the group has another. */
export interface CategoryDiffersFromTitleProblem {
  code: 'categoryDiffersFromTitle';
  severity: ChecklistProblemSeverity;
  groupIndex: number;
  category: ChecklistCategory;
  titleCategory: ChecklistCategory;
}

/** A problem with a checklist file. */
export type ChecklistProblem =
  | EmptyFileProblem
  | EmptyGroupProblem
  | EmptyChecklistProblem
  | DuplicateGroupTitleProblem
  | DuplicateChecklistTitleProblem
  | CategoryDiffersFromTitleProblem;

/** Returns every problem with a checklist file: no groups, then groups that share a title, then for each group its category against its title, no checklists, checklists that share a title and each checklist with no items. An empty list means none was found. */
export function findChecklistProblems(file: ChecklistFile): ChecklistProblem[] {
  const problems: ChecklistProblem[] = [];
  if (file.groups.length === 0) {
    problems.push({ code: 'emptyFile', severity: 'error' });
  }

  for (const { title, indexes } of findSharedTitles(file.groups)) {
    problems.push({
      code: 'duplicateGroupTitle',
      severity: 'warning',
      title,
      groupIndexes: indexes,
    });
  }

  file.groups.forEach((group, groupIndex) => {
    const titleCategory = findCategoryInTitle(group.title);
    if (titleCategory !== undefined && titleCategory !== group.category) {
      problems.push({
        code: 'categoryDiffersFromTitle',
        severity: 'warning',
        groupIndex,
        category: group.category,
        titleCategory,
      });
    }
    if (group.checklists.length === 0) {
      problems.push({ code: 'emptyGroup', severity: 'warning', groupIndex });
    }
    for (const { title, indexes } of findSharedTitles(group.checklists)) {
      problems.push({
        code: 'duplicateChecklistTitle',
        severity: 'warning',
        groupIndex,
        title,
        checklistIndexes: indexes,
      });
    }
    group.checklists.forEach((checklist, checklistIndex) => {
      if (checklist.items.length === 0) {
        problems.push({
          code: 'emptyChecklist',
          severity: 'warning',
          groupIndex,
          checklistIndex,
        });
      }
    });
  });

  return problems;
}

/** Whether any of the problems is an error. */
export function hasChecklistErrors(
  problems: readonly { severity: ChecklistProblemSeverity }[],
): boolean {
  return problems.some(({ severity }) => severity === 'error');
}

interface SharedTitle {
  /** The title as its first holder spells it. */
  title: string;
  indexes: number[];
}

function findSharedTitles(titled: readonly { title: string }[]): SharedTitle[] {
  const byTitle = new Map<string, SharedTitle>();
  titled.forEach(({ title }, index) => {
    const key = foldText(title);
    const shared = byTitle.get(key);
    if (shared) {
      shared.indexes.push(index);
    } else {
      byTitle.set(key, { title, indexes: [index] });
    }
  });
  return [...byTitle.values()].filter(({ indexes }) => indexes.length > 1);
}
