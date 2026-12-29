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

  it('passes groups of two categories that share a title', () => {
    const group = {
      title: 'In Flight',
      checklists: [{ title: 'Cruise', items: [mixture] }],
    };
    expect(
      findChecklistProblems(
        buildFile([
          { ...group, category: Category.Normal },
          { ...group, category: Category.Abnormal },
        ]),
      ),
    ).toEqual([]);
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

  it('takes abnormal landings in an emergency group for a subject, not a category', () => {
    const checklists = [{ title: 'Flat main tire', items: [mixture] }];
    const find = (title: string, category: Category) =>
      findChecklistProblems(buildFile([{ title, category, checklists }])).map(
        ({ code }) => code,
      );
    expect(find('Abnormal Landings', Category.Emergency)).toEqual([]);
    expect(find('ABNORMAL LANDING', Category.Emergency)).toEqual([]);
    expect(find('Abnormal procedures', Category.Emergency)).toEqual([
      ProblemCode.CategoryDiffersFromTitle,
    ]);
    expect(find('Abnormal Landings', Category.Normal)).toEqual([
      ProblemCode.CategoryDiffersFromTitle,
    ]);
  });

  it('lists the file, then shared group titles, then each group in order', () => {
    const problems = findChecklistProblems(
      buildFile([
        { title: 'Emergency', category: Category.Abnormal, checklists: [] },
        {
          title: 'emergency',
          category: Category.Abnormal,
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
      ProblemCode.CategoryDiffersFromTitle,
      ProblemCode.DuplicateChecklistTitle,
      ProblemCode.EmptyChecklist,
    ]);
  });
});

describe('findChecklistProblems with direction controls', () => {
  it.each([
    '\u202A',
    '\u202B',
    '\u202C',
    '\u202D',
    '\u202E',
    '\u2066',
    '\u2067',
    '\u2068',
    '\u2069',
  ])('warns of %j in any text of a file, once for each text', (control) => {
    const text = `${control}ON${control}`;
    const file: ChecklistFile = {
      formatVersion: 1,
      metadata: { name: 'Trainer', registration: text },
      groups: [
        {
          title: text,
          category: Category.Normal,
          checklists: [
            {
              title: text,
              items: [
                mixture,
                { type: ItemType.Note, text },
                { type: ItemType.Blank },
                { type: ItemType.Challenge, challenge: text, response: text },
                {
                  type: ItemType.Challenge,
                  challenge: 'Fuel',
                  response: text,
                },
              ],
            },
          ],
        },
      ],
    };
    const problems = findChecklistProblems(file);
    const problem = {
      code: ProblemCode.DirectionControl,
      severity: Severity.Warning,
      characters: [control],
    };
    expect(problems).toEqual([
      { ...problem, field: 'registration' },
      { ...problem, groupIndex: 0 },
      { ...problem, groupIndex: 0, checklistIndex: 0 },
      { ...problem, groupIndex: 0, checklistIndex: 0, itemIndex: 1 },
      { ...problem, groupIndex: 0, checklistIndex: 0, itemIndex: 3 },
      { ...problem, groupIndex: 0, checklistIndex: 0, itemIndex: 4 },
    ]);
    expect(hasChecklistErrors(problems)).toBe(false);
  });

  it('lists each control of a challenge and its response once', () => {
    expect(
      findChecklistProblems(
        buildFile([
          {
            title: 'Normal',
            category: Category.Normal,
            checklists: [
              {
                title: 'List',
                items: [
                  {
                    type: ItemType.Challenge,
                    challenge: '\u2067Fuel\u2069',
                    response: '\u202EON\u2069',
                  },
                ],
              },
            ],
          },
        ]),
      ),
    ).toEqual([
      {
        code: ProblemCode.DirectionControl,
        severity: Severity.Warning,
        groupIndex: 0,
        checklistIndex: 0,
        itemIndex: 0,
        characters: ['\u2067', '\u2069', '\u202E'],
      },
    ]);
  });

  it('takes the three marks as they are, and passes over an origin', () => {
    expect(
      findChecklistProblems(
        buildFile([
          {
            title: '\u200FNormal',
            category: Category.Normal,
            checklists: [
              {
                title: '\u061CList',
                items: [{ type: ItemType.Text, text: 'ON\u200E' }],
                origin: {
                  libraryId: 'base',
                  entryId: 'list',
                  version: 1,
                  title: '\u202EList',
                  items: [],
                },
              },
            ],
          },
        ]),
      ),
    ).toEqual([]);
  });

  it('lists them after every other problem', () => {
    expect(
      findChecklistProblems({
        ...buildFile([
          { title: 'Normal', category: Category.Normal, checklists: [] },
        ]),
        metadata: { name: '\u202EA' },
      }).map(({ code }) => code),
    ).toEqual([ProblemCode.EmptyGroup, ProblemCode.DirectionControl]);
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
