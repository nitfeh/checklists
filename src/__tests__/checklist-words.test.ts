import { describe, expect, it } from 'vitest';

import {
  categoryWords,
  findMetadataField,
  isKeyword,
  keywordWords,
  metadataWords,
  sectionWords,
  splitKeyword,
} from '@/checklist-words.js';
import { foldText } from '@/checklists.js';

describe('the table of words', () => {
  it('holds each form under one meaning only', () => {
    const forms = [
      keywordWords,
      categoryWords,
      metadataWords,
      sectionWords,
    ].flatMap((words) =>
      Object.values(words).flatMap(({ en, ar }) => [...en, ...ar]),
    );
    expect(new Set(forms.map(foldText)).size).toBe(forms.length);
  });
});

describe('splitKeyword', () => {
  it.each([
    ['WARNING: Fire', 'warning', 'Fire'],
    ['caution : Hot', 'caution', 'Hot'],
    ['Note:', 'note', ''],
    ['Nóte: A', 'note', 'A'],
    ['تحذير: اهبط فورًا', 'warning', 'اهبط فورًا'],
    ['تنبيه: سطح ساخن', 'caution', 'سطح ساخن'],
    ['ملاحظة: انظر اللوحة', 'note', 'انظر اللوحة'],
    ['تَحذير : حريق', 'warning', 'حريق'],
    ['تحـذير: حريق', 'warning', 'حريق'],
    ['\u200Fتحذير: حريق', 'warning', 'حريق'],
    ['ملاحظه: الوقود: ممتلئ', 'note', 'الوقود: ممتلئ'],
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
