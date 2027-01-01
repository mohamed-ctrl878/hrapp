import i18n from '../i18n';
import type { Option } from '../components/form';

/** Turns enum values into translated drop-down options. */
export const enumOptions = (group: string, values: readonly string[]): Option[] =>
  values.map((value) => ({ value, label: i18n.t(`enums.${group}.${value}`) }));

export interface Named { id: string; name: string; nameEn?: string | null }
/** The record's name in the current language, falling back to Arabic. */
export const localName = (row?: Named | null) => (row ? (i18n.language === 'en' && row.nameEn) || row.name : '—');

export const branchSource = { path: '/branch-options', label: (b: Named) => localName(b) };
export const listSource = (path: string) => ({ path: `${path}?pageSize=100`, label: (r: Named) => localName(r) });
/** Departments of the branch chosen in the same form. */
export const departmentSource = {
  path: (v: Record<string, unknown>) => (v.branchId ? `/departments?pageSize=100&branchId=${String(v.branchId)}` : null),
  label: (r: Named) => localName(r),
};

export const employeeSource = { path: '/employees?pageSize=100', label: (e: Named & { code: string }) => `${localName(e)} · ${e.code}`, search: { one: (id: string) => `/employees/${id}` } };
