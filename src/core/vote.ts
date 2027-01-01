import type { Doubt, Movement } from "./types.ts";

type Read = { usable: boolean; movement: Movement };

/** The value most readings gave. With no majority, the earliest reading wins. */
function most<T>(values: T[]): T {
  const count = (v: T) => values.filter((x) => x === v).length;
  return values.reduce((best, v) => (count(v) > count(best) ? v : best));
}

/**
 * Merges several readings of one clip: each detail is voted on, and the words come from the reading closest to the result.
 * What the vote overruled is kept in `doubt`, so a clash hidden behind a misread detail can still be caught.
 */
export function combine<R extends Read>(reads: R[]): R & { doubt: Doubt; votes: { agreed: number; of: number } } {
  const usable = most(reads.map((r) => r.usable));
  const same = reads.filter((r) => r.usable === usable);
  const keys = Object.keys(same[0]!.movement) as (keyof Movement)[];
  const movement = Object.fromEntries(keys.map((k) => [k, most(same.map((r) => r.movement[k]))])) as Movement;
  const agrees = (r: R) => keys.filter((k) => r.movement[k] === movement[k]).length;
  const closest = same.reduce((best, r) => (agrees(r) > agrees(best) ? r : best));
  const doubt: Doubt = {};
  for (const k of keys) {
    const others = [...new Set<string>(same.map((r) => r.movement[k]))].filter((v) => v !== movement[k]);
    if (others.length) doubt[k] = others;
  }
  const agreed = same.filter((r) => keys.every((k) => r.movement[k] === movement[k])).length;
  return { ...closest, movement, doubt, votes: { agreed, of: reads.length } };
}
