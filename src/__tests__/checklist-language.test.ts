import { describe, expect, it } from 'vitest';

import {
  Category,
  type ChecklistFile,
  ItemType,
  Language,
  findChecklistLanguage,
} from '@/checklists.js';

const empty: ChecklistFile = { formatVersion: 1, metadata: {}, groups: [] };

/** A file whose only text is its name. */
function buildNamed(name: string): ChecklistFile {
  return { ...empty, metadata: { name } };
}

function buildFile(
  title: string,
  checklist: ChecklistFile['groups'][number]['checklists'][number],
): ChecklistFile {
  return {
    ...empty,
    groups: [{ title, category: Category.Normal, checklists: [checklist] }],
  };
}

describe('findChecklistLanguage', () => {
  it.each([
    ['Cessna', Language.English],
    ['طائرة', Language.Arabic],
    ['طائرة ON', Language.Arabic],
    ['طائرة Cessna', Language.English],
    ['باب AB', Language.Arabic],
    ['باب ABC', Language.English],
    ['12 - 34', Language.English],
    ['Émile', Language.English],
  ])('takes the script most letters of "%s" are in', (name, language) => {
    expect(findChecklistLanguage(buildNamed(name))).toBe(language);
  });

  it('counts no mark, tatweel or digit', () => {
    expect(findChecklistLanguage(buildNamed('بَـــابٌ ABC'))).toBe(
      Language.English,
    );
    expect(findChecklistLanguage(buildNamed('باب ٦٠ ABC'))).toBe(
      Language.English,
    );
  });

  it('takes a file with no text as English', () => {
    expect(findChecklistLanguage(empty)).toBe(Language.English);
    expect(
      findChecklistLanguage({ ...empty, metadata: { name: undefined } }),
    ).toBe(Language.English);
  });

  it('counts every text of a file', () => {
    const files: ChecklistFile[] = [
      { ...empty, metadata: { description: 'الوصف' } },
      buildFile('المجموعة', { title: '1', items: [] }),
      buildFile('1', { title: 'القائمة', items: [] }),
      ...[
        { type: ItemType.Challenge as const, challenge: 'البطارية' },
        {
          type: ItemType.Challenge as const,
          challenge: '1',
          response: 'مغلق',
        },
        { type: ItemType.Title as const, text: 'المحرك' },
        { type: ItemType.Text as const, text: 'المحرك' },
        { type: ItemType.Note as const, text: 'المحرك' },
        { type: ItemType.Caution as const, text: 'المحرك' },
        { type: ItemType.Warning as const, text: 'المحرك' },
      ].map((item) =>
        buildFile('1', {
          title: '1',
          items: [{ type: ItemType.Blank }, item],
        }),
      ),
    ];
    expect(files.map(findChecklistLanguage)).toEqual(
      files.map(() => Language.Arabic),
    );
  });

  it('counts no id and nothing of an origin', () => {
    const file = buildFile('باب', {
      title: '1',
      items: [],
      id: 'before-takeoff',
      version: 1,
      origin: {
        libraryId: 'club-library',
        entryId: 'before-takeoff',
        version: 1,
        title: 'Before takeoff',
        items: [{ type: ItemType.Challenge, challenge: 'Mixture' }],
      },
    });
    expect(findChecklistLanguage({ ...file, id: 'club-library' })).toBe(
      Language.Arabic,
    );
  });
});
