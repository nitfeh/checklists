import { findCategoryInTitle } from '@/checklist-category.js';
import type { ChecklistCategory } from '@/schemas/checklist-group.js';

/** What a checklist's title says of the group it belongs to. */
export interface GroupInTitle {
  /** Undefined when the title names no group. */
  groupTitle: string | undefined;
  category: ChecklistCategory;
  title: string;
}

/** Parts "Emergency: Electrical fire" into its group and its title. Only a group that names the abnormal or emergency category is parted, and only from a title that does not name that category again. */
export function findGroupInTitle(whole: string): GroupInTitle {
  const [, groupTitle = '', title = ''] =
    /^(.*?\S): (\S.*)$/u.exec(whole) ?? [];
  const category = findCategoryInTitle(groupTitle);
  return category !== undefined &&
    category !== 'normal' &&
    findCategoryInTitle(title) !== category
    ? { groupTitle, category, title }
    : {
        groupTitle: undefined,
        category: findCategoryInTitle(whole) ?? 'normal',
        title: whole,
      };
}
