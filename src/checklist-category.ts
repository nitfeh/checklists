import type { ChecklistCategory } from '@/schemas/checklist-group.js';

/** Returns the category a group's title names: "emergency" or "emergencies"; "abnormal" or "non-normal"; "normal". Undefined when the title names none, or more than one. */
export function findCategoryInTitle(
  title: string,
): ChecklistCategory | undefined {
  const lower = title.toLowerCase();
  const found: ChecklistCategory[] = [];
  if (/\bemergenc(?:y|ies)\b/.test(lower)) {
    found.push('emergency');
  }
  if (/\b(?:abnormal|non[- ]?normal)\b/.test(lower)) {
    found.push('abnormal');
  }
  if (/(?<!\bnon[- ])\bnormal\b/.test(lower)) {
    found.push('normal');
  }
  return found.length === 1 ? found[0] : undefined;
}
