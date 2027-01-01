import i18n from '../i18n';
import type { Option } from '../components/form';

/** Turns enum values into translated drop-down options. */
export const enumOptions = (group: string, values: readonly string[]): Option[] =>
  values.map((value) => ({ value, label: i18n.t(`enums.${group}.${value}`) }));
