import { ALIKE, CLASH, distance, pairId, severity, signalDistance, type Pair } from "./compare.ts";
import type { Command, Crew, Movement } from "./types.ts";

export type Choice = { command: Command; movement: Movement; from: string; relearnA: boolean; relearnB: boolean };
export type Agreement = { choices: Choice[]; cost: number; changesA: number; changesB: number;
  /** True when every stop signal is clearly unlike everything else, not just past the clash line. */
  clearStops: boolean;
  /** True when every signal of the preferred crew is in the set. */
  keepsPreferred: boolean };
export type Options = {
  /** Keep this crew's signal wherever it has a safe one, for sites where a standard is the legal default. */
  prefer?: "a" | "b";
  /** Movements from an agreed set that a second look judged confusable. */
  apart?: readonly (readonly [Movement, Movement])[];
};
const HALTS: Command[] = ["stop", "emergency-stop"];

/** Spare movements, used only when neither crew's own movement is safe. */
export const SPARE: Movement[] = [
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
export function agree(a: Crew, b: Crew, confirmed: ReadonlySet<string> = new Set(), options: Options = {}): Agreement | null {
  // A preferred standard is given up only when no safe set can keep all of it.
  const tries = options.prefer ? [[true, true], [false, true], [true, false], [false, false]] : [[true, false], [false, false]];
  for (const [clearStops, keepAll] of tries) {
    const set = solve(a, b, confirmed, options, clearStops!, keepAll!);
    if (set) return set;
  }
  return null;
}

function solve(a: Crew, b: Crew, confirmed: ReadonlySet<string>, { prefer, apart = [] }: Options, clearStops: boolean, keepAll: boolean): Agreement | null {
  const same = (x: Movement, y: Movement) => distance(x, y) === 0 && x.side === y.side;
  const proven = [...apart, ...a.signals.flatMap((x) => b.signals.filter((y) => confirmed.has(pairId({ a: x, b: y }))).map((y) => [x.movement, y.movement] as const))];
  const confusable = (x: { command: Command; movement: Movement }, y: { command: Command; movement: Movement }) =>
    signalDistance(x, y) <= (clearStops && HALTS.includes(x.command) !== HALTS.includes(y.command) ? ALIKE : CLASH) || seenAlike(x, y);
  const seenAlike = (x: { movement: Movement }, y: { movement: Movement }) => proven.some(([p, q]) => (same(p, x.movement) && same(q, y.movement)) || (same(q, x.movement) && same(p, y.movement)));
  const commands = [...new Set([...a.signals, ...b.signals].map((s) => s.command))];
  const kept = prefer && { a, b }[prefer];
  const own = (crew: Crew, c: Command) => crew.signals.find((s) => s.command === c);

  const options = commands.map((command) => {
    const mine = own(a, command), theirs = own(b, command);
    const pool = [
      ...(mine ? [{ movement: mine.movement, from: a.name, extra: 0 }] : []),
      ...(theirs ? [{ movement: theirs.movement, from: b.name, extra: 0 }] : []),
      // A new signal for left is made with the left arm, and for right with the right arm, so one movement can serve both.
      ...SPARE.map((movement) => ({ movement: command === "move-left" && movement.arms === "one" ? { ...movement, side: "left" as const } : movement, from: "New to both", extra: 0.5 })),
    ].filter((o) => !keepAll || o.from === kept!.name || !own(kept!, command));
    const list = pool.map(({ movement, from, extra }) => {
      const pick = { command, movement };
      const relearn = (s?: { command: Command; movement: Movement }) =>
        !s || signalDistance(s, pick) > CLASH || (s.movement.side !== movement.side && (command === "move-left" || command === "move-right"));
      const habit = (crew: Crew) => crew.signals
        .filter((s) => s.command !== command && (signalDistance(s, pick) <= CLASH || seenAlike(s, pick)))
        .reduce((sum, s) => sum + HABIT_COST[severity(s.command, command)], 0);
      const relearnA = relearn(mine), relearnB = relearn(theirs);
      return { choice: { command, movement, from, relearnA, relearnB } as Choice, cost: +relearnA + +relearnB + extra + habit(a) + habit(b) + (kept && from !== kept.name && own(kept, command) ? 20 : 0) };
    });
    return list.sort((p, q) => p.cost - q.cost);
  }).sort((p, q) => p.length - q.length || q[0]!.cost - p[0]!.cost);

  const floor = options.map((_, i) => options.slice(i).reduce((sum, list) => sum + list[0]!.cost, 0)).concat(0);
  let best: { choices: Choice[]; cost: number } | null = null;
  const search = (i: number, picked: Choice[], cost: number) => {
    if (best && cost + floor[i]! >= best.cost) return;
    if (i === options.length) { best = { choices: [...picked], cost }; return; }
    for (const option of options[i]!) {
      // A kept standard is taken as published, even where two of its own signals are close.
      const published = (c: Choice) => !!kept && c.from === kept.name;
      if (picked.some((p) => confusable(p, option.choice) && !(published(p) && published(option.choice)))) continue;
      search(i + 1, [...picked, option.choice], cost + option.cost);
    }
  };
  search(0, [], 0);
  const found = best as { choices: Choice[]; cost: number } | null;
  if (!found) return null;
  found.choices.sort((p, q) => commands.indexOf(p.command) - commands.indexOf(q.command));
  const keepsPreferred = !!kept && found.choices.every((c) => c.from === kept.name || !own(kept, c.command));
  return { ...found, clearStops, keepsPreferred, changesA: found.choices.filter((c) => c.relearnA).length, changesB: found.choices.filter((c) => c.relearnB).length };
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

/** Pairs inside an agreed set that still look alike. Gemini looks at these before anyone approves the set. */
export function closePairs(set: Agreement): Pair[] {
  const as = (c: Choice) => ({ id: `set-${c.command}`, command: c.command, words: c.command, movement: c.movement });
  return set.choices.flatMap((x, i) => set.choices.slice(i + 1).map((y): Pair => ({ a: as(x), b: as(y), distance: signalDistance(x, y), severity: severity(x.command, y.command) })))
    .filter((p) => p.distance <= ALIKE).sort((p, q) => p.distance - q.distance);
}
