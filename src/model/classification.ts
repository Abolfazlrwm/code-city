/**
 * A settlement size for a repository, by its number of files today. The
 * rule is deliberately simple and printed on the passport, so a reader can
 * check it: it describes size, not quality.
 */
export type CityClass = 'hamlet' | 'village' | 'town' | 'city' | 'metropolis' | 'megalopolis';

/** Upper bounds (exclusive) of each class; the last class has none. */
export const CLASS_LIMITS: readonly (readonly [CityClass, number])[] = [
  ['hamlet', 50],
  ['village', 250],
  ['town', 1_000],
  ['city', 5_000],
  ['metropolis', 20_000],
];

export function classifyCity(files: number): CityClass {
  for (const [name, limit] of CLASS_LIMITS) {
    if (files < limit) return name;
  }
  return 'megalopolis';
}

/** The file range of a class, for explaining it: [from, to) with `to` null for the largest. */
export function classRange(name: CityClass): readonly [number, number | null] {
  let from = 0;
  for (const [candidate, limit] of CLASS_LIMITS) {
    if (candidate === name) return [from, limit];
    from = limit;
  }
  return [from, null];
}
