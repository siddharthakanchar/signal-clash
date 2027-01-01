import { CLASH, distance, pairId, severity, signalDistance } from "./compare.ts";
import type { Command, Crew, Movement } from "./types.ts";

export type Choice = { command: Command; movement: Movement; from: string; relearnA: boolean; relearnB: boolean };
export type Agreement = { choices: Choice[]; cost: number; changesA: number; changesB: number };

/** Spare movements, used only when neither crew's own movement is safe. */
const SPARE: Movement[] = [
  { arms: "both", side: "both", position: "head", elbow: "bent", palm: "inward", hand: "open", motion: "none" },
  { arms: "both", side: "both", position: "overhead", elbow: "straight", palm: "unclear", hand: "fist", motion: "side-to-side" },
  { arms: "one", side: "right", position: "chest", elbow: "bent", palm: "unclear", hand: "fist", motion: "tap" },
  { arms: "both", side: "both", position: "waist", elbow: "bent", palm: "down", hand: "open", motion: "sweep-out" },
  { arms: "one", side: "right", position: "down", elbow: "straight", palm: "back", hand: "open", motion: "side-to-side" },
];
const HABIT_COST = { critical: 3, high: 2, moderate: 1 };

/**
 * Finds the cheapest shared set in which no two commands can be confused.
 * Cost counts each command a crew must relearn, plus a penalty when a chosen movement
 * already means something else to a crew, because old habits return under pressure.
 * `confirmed` holds look-alike pairs that a second look judged confusable; they may not both be used.
 * Exact branch and bound: the result is the true minimum, not a guess. Null if none exists.
 */
export function agree(a: Crew, b: Crew, confirmed: ReadonlySet<string> = new Set()): Agreement | null {
  const same = (x: Movement, y: Movement) => distance(x, y) === 0 && x.side === y.side;
  const proven = a.signals.flatMap((x) => b.signals.filter((y) => confirmed.has(pairId({ a: x, b: y }))).map((y) => [x.movement, y.movement] as const));
  const confusable = (x: { command: Command; movement: Movement }, y: { command: Command; movement: Movement }) =>
    signalDistance(x, y) <= CLASH || proven.some(([p, q]) => (same(p, x.movement) && same(q, y.movement)) || (same(q, x.movement) && same(p, y.movement)));
  const commands = [...new Set([...a.signals, ...b.signals].map((s) => s.command))];
  const own = (crew: Crew, c: Command) => crew.signals.find((s) => s.command === c);

  const options = commands.map((command) => {
    const mine = own(a, command), theirs = own(b, command);
    const pool = [
      ...(mine ? [{ movement: mine.movement, from: a.name, extra: 0 }] : []),
      ...(theirs ? [{ movement: theirs.movement, from: b.name, extra: 0 }] : []),
      ...SPARE.map((movement) => ({ movement, from: "New to both", extra: 0.5 })),
    ];
    const list = pool.map(({ movement, from, extra }) => {
      const pick = { command, movement };
      const relearn = (s?: { command: Command; movement: Movement }) =>
        !s || signalDistance(s, pick) > CLASH || (s.movement.side !== movement.side && (command === "move-left" || command === "move-right"));
      const habit = (crew: Crew) => crew.signals
        .filter((s) => s.command !== command && confusable(s, pick))
        .reduce((sum, s) => sum + HABIT_COST[severity(s.command, command)], 0);
      const relearnA = relearn(mine), relearnB = relearn(theirs);
      return { choice: { command, movement, from, relearnA, relearnB } as Choice, cost: +relearnA + +relearnB + extra + habit(a) + habit(b) };
    });
    return list.sort((p, q) => p.cost - q.cost);
  }).sort((p, q) => p.length - q.length || q[0]!.cost - p[0]!.cost);

  const floor = options.map((_, i) => options.slice(i).reduce((sum, list) => sum + list[0]!.cost, 0)).concat(0);
  let best: { choices: Choice[]; cost: number } | null = null;
  const search = (i: number, picked: Choice[], cost: number) => {
    if (best && cost + floor[i]! >= best.cost) return;
    if (i === options.length) { best = { choices: [...picked], cost }; return; }
    for (const option of options[i]!) {
      if (picked.some((p) => confusable(p, option.choice))) continue;
      search(i + 1, [...picked, option.choice], cost + option.cost);
    }
  };
  search(0, [], 0);
  const found = best as { choices: Choice[]; cost: number } | null;
  if (!found) return null;
  found.choices.sort((p, q) => commands.indexOf(p.command) - commands.indexOf(q.command));
  return { ...found, changesA: found.choices.filter((c) => c.relearnA).length, changesB: found.choices.filter((c) => c.relearnB).length };
}

/** What a worker must prove: new movements, and movements that used to mean something else to them. */
export function checksFor(crew: Crew, agreement: Agreement): Choice[] {
  return agreement.choices.filter((c) => {
    const old = crew.signals.find((s) => s.command === c.command);
    const changed = !old || signalDistance(old, c) > CLASH || (old.movement.side !== c.movement.side && c.command.startsWith("move-"));
    const habit = crew.signals.some((s) => s.command !== c.command && signalDistance(s, c) <= CLASH);
    return changed || habit;
  });
}
