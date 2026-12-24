import { describe, expect, it } from 'vitest';

import { Category, findCategoryInTitle } from '@/checklists.js';

describe('findCategoryInTitle', () => {
  it('finds emergency', () => {
    expect(findCategoryInTitle('Emergency')).toBe(Category.Emergency);
    expect(findCategoryInTitle('ENGINE EMERGENCIES')).toBe(Category.Emergency);
  });

  it('finds abnormal, spelled either way', () => {
    expect(findCategoryInTitle('Abnormal procedures')).toBe(Category.Abnormal);
    expect(findCategoryInTitle('Non-normal')).toBe(Category.Abnormal);
    expect(findCategoryInTitle('Non normal')).toBe(Category.Abnormal);
    expect(findCategoryInTitle('Nonnormal')).toBe(Category.Abnormal);
    expect(findCategoryInTitle('Non\u2011normal')).toBe(Category.Abnormal);
  });

  it('finds normal', () => {
    expect(findCategoryInTitle('Normal')).toBe(Category.Normal);
    expect(findCategoryInTitle('normal procedures')).toBe(Category.Normal);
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
    ['الطوارئ', Category.Emergency],
    ['قوائم الطوارئ', Category.Emergency],
    ['للطوارئ', Category.Emergency],
    ['حريق وطوارئ', Category.Emergency],
    ['الطَّوارِئ', Category.Emergency],
    ['الهبوط الاضطراري', Category.Emergency],
    ['إجراءات اضطرارية', Category.Emergency],
    ['الحالات الطارئة', Category.Emergency],
    ['ظرف طارئ', Category.Emergency],
    ['قائمة الإجراءات في الحالات غير الاعتيادية', Category.Abnormal],
    ['وضع غير اعتيادي', Category.Abnormal],
    ['الحالات غير العادية', Category.Abnormal],
    ['الحالات غير الطبيعية', Category.Abnormal],
    ['الحالات الغير طبيعية', Category.Abnormal],
    ['الإجراءات الاستثنائية', Category.Abnormal],
    ['قائمة الإجراءات في الحالات الطبيعية', Category.Normal],
    ['الإجراءات العادية', Category.Normal],
    ['التشغيل الاعتيادي', Category.Normal],
    ['طبيعى', Category.Normal],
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
