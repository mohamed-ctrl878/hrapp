import type { ar } from './ar';

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

/** Typed against the Arabic file: a missing or extra key fails the type check. */
export const en: Shape<typeof ar> = {
  app: { name: 'HR Management', switchLanguage: 'العربية' },
};
