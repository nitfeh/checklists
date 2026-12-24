import { findCategoriesInTitle } from '@/checklist-words.js';
import type { ChecklistCategory } from '@/schemas/checklist-group.js';

/** Returns the category a group's title names, in English or in Arabic: "emergency" or "emergencies"; "abnormal" or "non-normal"; "normal". Undefined when the title names none, or more than one. */
export function findCategoryInTitle(
  title: string,
): ChecklistCategory | undefined {
  const found = findCategoriesInTitle(title);
  return found.length === 1 ? found[0] : undefined;
}
