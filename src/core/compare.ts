import { COMMANDS, type Command, type Crew, type Doubt, type Movement, type Signal } from "./types.ts";

const WEIGHT = { arms: 0.28, position: 0.28, motion: 0.22, hand: 0.1, palm: 0.07, elbow: 0.05 };
/** At or below this, a person on site could take one movement for the other. */
export const CLASH = 0.15;
/** At or below this, the two are alike enough to point out. */
export const ALIKE = 0.35;

const near = (pairs: string[][], a: string, b: string) => pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
const NEAR_POSITIONS = [["front", "chest"], ["chest", "waist"], ["waist", "down"], ["overhead", "head"], ["head", "chest"]];
const NEAR_MOTIONS = [["side-to-side", "sweep-out"], ["side-to-side", "sweep-in"], ["sweep-in", "sweep-out"], ["tap", "open-close"], ["up-down", "tap"]];

const graded = (a: string, b: string, close: string[][] = []) => {
  if (a === b) return 0;
  // Opposite thumbs are the one hand detail that reverses the order by itself.
  if (near([["thumb-up", "thumb-down"]], a, b)) return 2;
  if (a === "unclear" || b === "unclear" || a === "other" || b === "other") return 0.5;
  return near(close, a, b) ? 0.5 : 1;
};

/** 0 = the same movement, 1 = nothing in common. Which arm is used is handled separately. */
export function distance(a: Movement, b: Movement): number {
  // The palm only shows when the hand is open.
  const palm = a.hand === "open" && b.hand === "open" ? graded(a.palm, b.palm) : a.hand === b.hand ? 0 : 0.5;
  return (
    WEIGHT.arms * graded(a.arms, b.arms) +
    WEIGHT.position * graded(a.position, b.position, NEAR_POSITIONS) +
    WEIGHT.motion * graded(a.motion, b.motion, NEAR_MOTIONS) +
    WEIGHT.hand * graded(a.hand, b.hand) +
    WEIGHT.palm * palm +
    WEIGHT.elbow * graded(a.elbow, b.elbow)
  );
}

type Read = { movement: Movement; doubt?: Doubt };
/** The closest two signals could be, if each doubtful detail were read the other way. */
export function closest(a: Read, b: Read): number {
  const spread = (s: Read) => (Object.entries(s.doubt ?? {}) as [keyof Movement, string[]][]).reduce<Movement[]>(
    (all, [k, values]) => all.flatMap((m) => [m, ...values.map((v) => ({ ...m, [k]: v }) as Movement)]), [s.movement]);
  const ys = spread(b);
  return Math.min(...spread(a).flatMap((x) => ys.map((y) => distance(x, y))));
}

const isMirrorPair = (a: Command, b: Command) => near([["move-left", "move-right"]], a, b);

/** Left and right are normally the same movement on opposite arms, so there the arm carries the meaning. */
export function signalDistance(a: { command: Command; movement: Movement }, b: { command: Command; movement: Movement }): number {
  const d = distance(a.movement, b.movement);
  return isMirrorPair(a.command, b.command) && a.movement.side !== b.movement.side ? 1 : d;
}

export type Severity = "critical" | "high" | "moderate";
const HALT: Command[] = ["stop", "emergency-stop"];
const MOVES: Command[] = ["raise", "lower", "move-left", "move-right", "come-closer", "move-away", "rotate", "boom-up", "boom-down", "travel"];
const OPPOSITES = [["raise", "lower"], ["boom-up", "boom-down"], ["move-left", "move-right"], ["come-closer", "move-away"]];

/** How bad it is if one meaning is taken for the other, in either direction. */
export function severity(a: Command, b: Command): Severity {
  const halt = HALT.includes(a) || HALT.includes(b);
  const move = MOVES.includes(a) || MOVES.includes(b);
  if ((halt && !(HALT.includes(a) && HALT.includes(b)) && move) || near(OPPOSITES, a, b)) return "critical";
  if (halt && HALT.includes(a) && HALT.includes(b)) return "moderate";
  return halt || move ? "high" : "moderate";
}

/** The more dangerous way round: who signals, and who acts on the wrong meaning. */
export function worstWay(p: { a: Signal; b: Signal }): { sender: "a" | "b"; meant: Signal; taken: Signal } {
  // Missing a "stop" or "slow down" is worse than stopping when nobody asked.
  const calm = (c: Command) => (HALT.includes(c) ? 3 : c === "slow-down" ? 2 : c === "attention" ? 1 : 0);
  // Then the worse result is the one that sets something moving. The last rule only keeps the answer the same when the crews are swapped.
  const moves = (c: Command) => +MOVES.includes(c), at = (c: Command) => COMMANDS.indexOf(c);
  const lead = calm(p.a.command) - calm(p.b.command) || moves(p.b.command) - moves(p.a.command) || at(p.b.command) - at(p.a.command);
  const aSends = lead >= 0;
  return aSends ? { sender: "a", meant: p.a, taken: p.b } : { sender: "b", meant: p.b, taken: p.a };
}

export type Pair = { a: Signal; b: Signal; distance: number; severity: Severity;
  /** Only close if a doubtful detail was misread. */
  uncertain?: boolean };
export type Comparison = {
  clashes: Pair[];
  alike: Pair[];
  /** Same meaning, same movement. */
  shared: Pair[];
  /** Same meaning, different movement. */
  differing: Pair[];
  missingInA: Signal[];
  missingInB: Signal[];
  /** Two signals of one crew that its own workers could confuse. */
  withinA: Pair[];
  withinB: Pair[];
};

/** For left and right, the same movement on the other arm is not the same signal. */
const otherArm = (x: Signal, y: Signal) => x.command.startsWith("move-l") !== x.command.startsWith("move-r") && x.movement.side !== y.movement.side;

/** A doubtful detail, or a doubtful arm in a left/right pair, could be hiding a clash. */
function mightClash(x: Signal, y: Signal): boolean {
  if (closest(x, y) > CLASH) return false;
  if (!isMirrorPair(x.command, y.command) || x.movement.side === y.movement.side) return true;
  const sides = (s: Signal) => [s.movement.side, ...(s.doubt?.side ?? [])];
  return sides(x).some((v) => sides(y).includes(v));
}

function within(crew: Crew): Pair[] {
  return crew.signals.flatMap((a, i) => crew.signals.slice(i + 1).map((b): Pair => ({ a, b, distance: signalDistance(a, b), severity: severity(a.command, b.command) })))
    .filter((p) => p.distance <= CLASH);
}

/** What a crew would take one movement to mean, closest first. Empty if it matches none of the crew's signals. */
export function readBy(crew: Crew, movement: Movement): { signal: Signal; distance: number }[] {
  return crew.signals.map((signal) => ({ signal, distance: distance(signal.movement, movement) }))
    .filter((r) => r.distance <= CLASH && (!r.signal.command.startsWith("move-l") && !r.signal.command.startsWith("move-r") || r.signal.movement.side === movement.side))
    .sort((p, q) => p.distance - q.distance);
}

const RANK: Record<Severity, number> = { critical: 0, high: 1, moderate: 2 };

/** `confirmed` holds ids of look-alike pairs that a second look at both clips judged confusable. */
export function compareCrews(a: Crew, b: Crew, confirmed: ReadonlySet<string> = new Set()): Comparison {
  const out: Comparison = { clashes: [], alike: [], shared: [], differing: [], missingInA: [], missingInB: [], withinA: within(a), withinB: within(b) };
  for (const x of a.signals) for (const y of b.signals) {
    const pair: Pair = { a: x, b: y, distance: signalDistance(x, y), severity: severity(x.command, y.command) };
    if (x.command === y.command) (pair.distance <= CLASH && !otherArm(x, y) ? out.shared : out.differing).push(pair);
    else if (pair.distance <= CLASH || confirmed.has(pairId(pair))) out.clashes.push(pair);
    else if (pair.distance <= ALIKE) out.alike.push(pair);
    else if (mightClash(x, y)) out.alike.push({ ...pair, uncertain: true });
  }
  out.missingInA = b.signals.filter((s) => !a.signals.some((t) => t.command === s.command));
  out.missingInB = a.signals.filter((s) => !b.signals.some((t) => t.command === s.command));
  const order = (p: Pair, q: Pair) => RANK[p.severity] - RANK[q.severity] || p.distance - q.distance
    || +(p.a.movement.side !== p.b.movement.side) - +(q.a.movement.side !== q.b.movement.side);
  out.clashes.sort(order);
  out.alike.sort(order);
  return out;
}

export const pairId = (p: { a: Signal; b: Signal }) => `${p.a.id}|${p.b.id}`;
