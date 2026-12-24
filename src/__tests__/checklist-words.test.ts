import { describe, expect, it } from 'vitest';

import {
  andWords,
  categoryTags,
  categoryWords,
  findCategoryInTag,
  findMetadataField,
  isKeyword,
  keywordWords,
  metadataWords,
  sectionWords,
  spellKeyword,
  splitKeyword,
} from '@/checklist-words.js';
import { Category, ItemType, Language, foldText } from '@/checklists.js';

describe('the table of words', () => {
  it('holds each form under one meaning only', () => {
    const forms = [
      keywordWords,
      categoryWords,
      metadataWords,
      sectionWords,
      { and: andWords },
    ].flatMap((words) =>
      Object.values(words).flatMap(({ en, ar }) => [...en, ...ar]),
    );
    expect(new Set(forms.map(foldText)).size).toBe(forms.length);
  });
});

describe('splitKeyword', () => {
  it.each([
    ['WARNING: Fire', ItemType.Warning, 'Fire'],
    ['caution : Hot', ItemType.Caution, 'Hot'],
    ['Note:', ItemType.Note, ''],
    ['Nóte: A', ItemType.Note, 'A'],
    ['تحذير: اهبط فورًا', ItemType.Warning, 'اهبط فورًا'],
    ['تنبيه: سطح ساخن', ItemType.Caution, 'سطح ساخن'],
    ['ملاحظة: انظر اللوحة', ItemType.Note, 'انظر اللوحة'],
    ['تَحذير : حريق', ItemType.Warning, 'حريق'],
    ['تحـذير: حريق', ItemType.Warning, 'حريق'],
    ['\u200Fتحذير: حريق', ItemType.Warning, 'حريق'],
    ['ملاحظه: الوقود: ممتلئ', ItemType.Note, 'الوقود: ممتلئ'],
  ])('parts "%s"', (text, type, rest) => {
    expect(splitKeyword(text)).toEqual({ type, text: rest });
  });

  it.each([
    'Fuel: ON',
    'NOTE',
    'Notes: A',
    'Read the NOTE: twice',
    '\\NOTE: A',
    'تحذير',
    'التحذير: حريق',
    'تحذير رئيسي: حريق',
    'إنذار: حريق',
    '\\تحذير: حريق',
    ': A',
  ])('finds no keyword at the start of "%s"', (text) => {
    expect(splitKeyword(text)).toBeUndefined();
  });
});

describe('spellKeyword', () => {
  it('writes the word of each type in a language', () => {
    expect(spellKeyword(ItemType.Note, 'x', Language.English)).toBe('NOTE: x');
    expect(spellKeyword(ItemType.Caution, 'x', Language.English)).toBe(
      'CAUTION: x',
    );
    expect(spellKeyword(ItemType.Warning, 'x', Language.English)).toBe(
      'WARNING: x',
    );
    expect(spellKeyword(ItemType.Note, 'س', Language.Arabic)).toBe('ملاحظة: س');
    expect(spellKeyword(ItemType.Caution, 'س', Language.Arabic)).toBe(
      'تنبيه: س',
    );
    expect(spellKeyword(ItemType.Warning, 'س', Language.Arabic)).toBe(
      'تحذير: س',
    );
  });

  it('writes what splitKeyword reads as the same type', () => {
    for (const type of [
      ItemType.Note,
      ItemType.Caution,
      ItemType.Warning,
    ] as const) {
      for (const language of Object.values(Language)) {
        expect(splitKeyword(spellKeyword(type, 'x', language))).toEqual({
          type,
          text: 'x',
        });
      }
    }
  });
});

describe('categoryTags', () => {
  it('are read as their category in each language', () => {
    for (const category of Object.values(Category)) {
      for (const language of Object.values(Language)) {
        expect(findCategoryInTag(categoryTags[category][language])).toBe(
          category,
        );
      }
    }
  });
});

describe('isKeyword', () => {
  it('takes the word alone, in either language', () => {
    expect(['Note', 'CAUTION', 'تَنبيه'].every(isKeyword)).toBe(true);
    expect(['', 'M', 'إنذار', 'التنبيه'].some(isKeyword)).toBe(false);
  });
});

describe('findMetadataField', () => {
  it.each([
    ['AIRCRAFT', 'makeAndModel'],
    ['الاسم', 'name'],
    ['الطائرة', 'makeAndModel'],
    ['التسجيل', 'registration'],
    ['الوصف', 'description'],
    ['الصانع', 'manufacturer'],
    ['المصنِّع', 'manufacturer'],
    ['الشركة  المصنعة', 'manufacturer'],
    ['حقوق النشر', 'copyright'],
  ])('finds the field of %s', (key, field) => {
    expect(findMetadataField(key)).toBe(field);
  });

  it('finds none for another word', () => {
    expect(findMetadataField('المالك')).toBeUndefined();
    expect(findMetadataField('')).toBeUndefined();
  });
});
