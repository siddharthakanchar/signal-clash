import type { Doubt, Movement } from "./types.ts";

type Read = { usable: boolean; movement: Movement };
/** Chance of each value of each detail, from 0 to 1. */
export type Odds = Partial<Record<keyof Movement, Record<string, number>>>;
/** A value with at least this chance is kept as a doubt. */
export const REAL_CHANCE = 0.15;

/** The value most readings gave. With no majority, the earliest reading wins. */
function most<T>(values: T[]): T {
  const count = (v: T) => values.filter((x) => x === v).length;
  return values.reduce((best, v) => (count(v) > count(best) ? v : best));
}

/**
 * Merges several readings of one clip: each detail is voted on, and the words come from the reading closest to the result.
 * What the vote overruled is kept in `doubt`, so a clash hidden behind a misread detail can still be caught.
 */
export function combine<R extends Read>(reads: R[], odds: Odds = {}): R & { doubt: Doubt; votes: { agreed: number; of: number } } {
  const usable = most(reads.map((r) => r.usable));
  const same = reads.filter((r) => r.usable === usable);
  const keys = Object.keys(same[0]!.movement) as (keyof Movement)[];
  const movement = Object.fromEntries(keys.map((k) => [k, most(same.map((r) => r.movement[k]))])) as Movement;
  const agrees = (r: R) => keys.filter((k) => r.movement[k] === movement[k]).length;
  const closest = same.reduce((best, r) => (agrees(r) > agrees(best) ? r : best));
  const doubt: Doubt = {};
  for (const k of keys) {
    const likely = Object.entries(odds[k] ?? {}).filter(([, p]) => p >= REAL_CHANCE).map(([v]) => v);
    const others = [...new Set<string>([...same.map((r) => r.movement[k]), ...likely])].filter((v) => v !== movement[k]);
    if (others.length) doubt[k] = others;
  }
  const agreed = same.filter((r) => keys.every((k) => r.movement[k] === movement[k])).length;
  return { ...closest, movement, doubt, votes: { agreed, of: reads.length } };
}
