import { findCategoryInTitle } from '@/checklist-category.js';
import { trimLine } from '@/invisible-characters.js';
import { Category } from '@/schemas/checklist-group.js';

/** What a checklist's title says of the group it belongs to. */
export interface GroupInTitle {
  /** Undefined when the title names no group. */
  groupTitle: string | undefined;
  category: Category;
  title: string;
}

/** Parts "Emergency: Electrical fire" into its group and its title. Only a group that names the abnormal or emergency category is parted, and only from a title that does not name that category again. */
export function findGroupInTitle(whole: string): GroupInTitle {
  const [, groupTitle = '', title = ''] =
    /^(.*?\S): (\S.*)$/u.exec(whole) ?? [];
  const category = findCategoryInTitle(groupTitle);
  return category !== undefined &&
    category !== Category.Normal &&
    trimLine(title) !== '' &&
    findCategoryInTitle(title) !== category
    ? { groupTitle, category, title }
    : {
        groupTitle: undefined,
        category: findCategoryInTitle(whole) ?? Category.Normal,
        title: whole,
      };
}
