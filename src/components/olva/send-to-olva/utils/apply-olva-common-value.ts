/**
 * Which rows a change in «Para todos» reaches: the ones that still hold the previous common value.
 * A row edited by hand holds another value, so it is never overwritten.
 */
export function getOlvaRowsToUpdate(
  current: readonly string[],
  previous: string,
  next: string,
): number[] {
  if (previous === next) return [];

  return current.flatMap((value, index) => (value === previous ? [index] : []));
}

/** What every row holds, or the fallback when they differ. */
export function getOlvaCommonValue(values: readonly string[], fallback: string): string {
  const [first] = values;

  return first !== undefined && values.every((value) => value === first) ? first : fallback;
}
