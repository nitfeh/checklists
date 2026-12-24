import { describe, expect, it } from 'vitest';

import {
  Category,
  type ChecklistFile,
  type ChecklistItem,
  ItemType,
  ProblemCode,
  Severity,
  findChecklistProblems,
  hasChecklistErrors,
} from '@/checklists.js';

const mixture: ChecklistItem = {
  type: ItemType.Challenge,
  challenge: 'Mixture',
  response: 'RICH',
};

function buildFile(groups: ChecklistFile['groups']): ChecklistFile {
  return { formatVersion: 1, metadata: {}, groups };
}

describe('findChecklistProblems', () => {
  it('finds none in a file with a group, a checklist and an item', () => {
    const file = buildFile([
      {
        title: 'Normal',
        category: Category.Normal,
        checklists: [{ title: 'Before takeoff', items: [mixture] }],
      },
    ]);
    expect(findChecklistProblems(file)).toEqual([]);
  });

  it('finds a file with no groups, an error', () => {
    const problems = findChecklistProblems(buildFile([]));
    expect(problems).toEqual([
      { code: ProblemCode.EmptyFile, severity: Severity.Error },
    ]);
    expect(hasChecklistErrors(problems)).toBe(true);
  });

  it('finds a group with no checklists and a checklist with no items, as warnings', () => {
    const problems = findChecklistProblems(
      buildFile([
        { title: 'Normal', category: Category.Normal, checklists: [] },
        {
          title: 'Emergency',
          category: Category.Emergency,
          checklists: [
            { title: 'Electrical fire', items: [mixture] },
            { title: 'Engine fire', items: [] },
          ],
        },
      ]),
    );
    expect(problems).toEqual([
      {
        code: ProblemCode.EmptyGroup,
        severity: Severity.Warning,
        groupIndex: 0,
      },
      {
        code: ProblemCode.EmptyChecklist,
        severity: Severity.Warning,
        groupIndex: 1,
        checklistIndex: 1,
      },
    ]);
    expect(hasChecklistErrors(problems)).toBe(false);
  });

  it('finds groups that share a title, whatever its case', () => {
    const group = {
      category: Category.Normal,
      checklists: [{ title: 'Before takeoff', items: [mixture] }],
    };
    const problems = findChecklistProblems(
      buildFile([
        { ...group, title: 'Ground' },
        { ...group, title: 'Flight' },
        { ...group, title: 'GROUND' },
      ]),
    );
    expect(problems).toEqual([
      {
        code: ProblemCode.DuplicateGroupTitle,
        severity: Severity.Warning,
        title: 'Ground',
        groupIndexes: [0, 2],
      },
    ]);
  });

  it('finds checklists of one group that share a title, not those of two groups', () => {
    const cruise = { title: 'Cruise', items: [mixture] };
    const problems = findChecklistProblems(
      buildFile([
        {
          title: 'Day',
          category: Category.Normal,
          checklists: [cruise, { title: 'Descent', items: [mixture] }, cruise],
        },
        { title: 'Night', category: Category.Normal, checklists: [cruise] },
      ]),
    );
    expect(problems).toEqual([
      {
        code: ProblemCode.DuplicateChecklistTitle,
        severity: Severity.Warning,
        groupIndex: 0,
        title: 'Cruise',
        checklistIndexes: [0, 2],
      },
    ]);
  });

  it('finds titles that differ only by marks, a hamza, a tatweel or the kind of digit', () => {
    const problems = findChecklistProblems(
      buildFile([
        {
          title: 'Normal',
          category: Category.Normal,
          checklists: [
            { title: 'إغلاق المحرك ٢', items: [mixture] },
            { title: 'اغـلاق المحرّك 2', items: [mixture] },
          ],
        },
      ]),
    );
    expect(problems).toEqual([
      {
        code: ProblemCode.DuplicateChecklistTitle,
        severity: Severity.Warning,
        groupIndex: 0,
        title: 'إغلاق المحرك ٢',
        checklistIndexes: [0, 1],
      },
    ]);
  });

  it('finds a category that differs from the one the title names', () => {
    const checklists = [{ title: 'Electrical fire', items: [mixture] }];
    const problems = findChecklistProblems(
      buildFile([
        { title: 'Emergency', category: Category.Normal, checklists },
        { title: 'Ground', category: Category.Emergency, checklists },
      ]),
    );
    expect(problems).toEqual([
      {
        code: ProblemCode.CategoryDiffersFromTitle,
        severity: Severity.Warning,
        groupIndex: 0,
        category: Category.Normal,
        titleCategory: Category.Emergency,
      },
    ]);
  });

  it('lists the file, then shared group titles, then each group in order', () => {
    const problems = findChecklistProblems(
      buildFile([
        { title: 'Emergency', category: Category.Abnormal, checklists: [] },
        {
          title: 'emergency',
          category: Category.Emergency,
          checklists: [
            { title: 'Fire', items: [] },
            { title: 'fire', items: [mixture] },
          ],
        },
      ]),
    );
    expect(problems.map(({ code }) => code)).toEqual([
      ProblemCode.DuplicateGroupTitle,
      ProblemCode.CategoryDiffersFromTitle,
      ProblemCode.EmptyGroup,
      ProblemCode.DuplicateChecklistTitle,
      ProblemCode.EmptyChecklist,
    ]);
  });
});

describe('hasChecklistErrors', () => {
  it('is false for no problems and for warnings only', () => {
    expect(hasChecklistErrors([])).toBe(false);
    expect(hasChecklistErrors([{ severity: Severity.Warning }])).toBe(false);
  });

  it('is true with one error among warnings', () => {
    expect(
      hasChecklistErrors([
        { severity: Severity.Warning },
        { severity: Severity.Error },
      ]),
    ).toBe(true);
  });
});
