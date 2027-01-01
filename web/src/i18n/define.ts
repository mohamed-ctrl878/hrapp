type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

/** English must have exactly the same keys as Arabic, or the type check fails. */
export const defineStrings = <const T extends object>(ar: T, en: Shape<T>) => ({ ar, en });
