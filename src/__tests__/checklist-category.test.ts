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
});
