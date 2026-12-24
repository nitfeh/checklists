import { describe, expect, it } from 'vitest';

import { findCategoryInTitle } from '@/checklists.js';

describe('findCategoryInTitle', () => {
  it('finds emergency', () => {
    expect(findCategoryInTitle('Emergency')).toBe('emergency');
    expect(findCategoryInTitle('ENGINE EMERGENCIES')).toBe('emergency');
  });

  it('finds abnormal, spelled either way', () => {
    expect(findCategoryInTitle('Abnormal procedures')).toBe('abnormal');
    expect(findCategoryInTitle('Non-normal')).toBe('abnormal');
    expect(findCategoryInTitle('Non normal')).toBe('abnormal');
    expect(findCategoryInTitle('Nonnormal')).toBe('abnormal');
    expect(findCategoryInTitle('Non\u2011normal')).toBe('abnormal');
  });

  it('finds normal', () => {
    expect(findCategoryInTitle('Normal')).toBe('normal');
    expect(findCategoryInTitle('normal procedures')).toBe('normal');
  });

  it('finds none in a title that names none', () => {
    expect(findCategoryInTitle('Ground')).toBeUndefined();
    expect(findCategoryInTitle('Normally aspirated')).toBeUndefined();
  });

  it('finds none in a title that names two', () => {
    expect(findCategoryInTitle('Abnormal and emergency')).toBeUndefined();
    expect(findCategoryInTitle('Normal / Emergency')).toBeUndefined();
  });

  it.each([
    ['الطوارئ', 'emergency'],
    ['قوائم الطوارئ', 'emergency'],
    ['للطوارئ', 'emergency'],
    ['حريق وطوارئ', 'emergency'],
    ['الطَّوارِئ', 'emergency'],
    ['الهبوط الاضطراري', 'emergency'],
    ['إجراءات اضطرارية', 'emergency'],
    ['الحالات الطارئة', 'emergency'],
    ['ظرف طارئ', 'emergency'],
    ['قائمة الإجراءات في الحالات غير الاعتيادية', 'abnormal'],
    ['وضع غير اعتيادي', 'abnormal'],
    ['الحالات غير العادية', 'abnormal'],
    ['الحالات غير الطبيعية', 'abnormal'],
    ['الحالات الغير طبيعية', 'abnormal'],
    ['الإجراءات الاستثنائية', 'abnormal'],
    ['قائمة الإجراءات في الحالات الطبيعية', 'normal'],
    ['الإجراءات العادية', 'normal'],
    ['التشغيل الاعتيادي', 'normal'],
    ['طبيعى', 'normal'],
  ])('finds the category of %s', (title, category) => {
    expect(findCategoryInTitle(title)).toBe(category);
  });

  it.each([
    'الأرض',
    'المعادية',
    'إنذار',
    'غير العادية والطوارئ',
    'الطبيعية وغير الطبيعية',
    'الطوارئ / Normal',
  ])('finds none, or more than one, in %s', (title) => {
    expect(findCategoryInTitle(title)).toBeUndefined();
  });
});
