import type { Command, Crew, Movement, Signal } from "./types.ts";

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

const isMirrorPair = (a: Command, b: Command) => near([["move-left", "move-right"]], a, b);

/** Left and right are normally the same movement on opposite arms, so there the arm carries the meaning. */
export function signalDistance(a: { command: Command; movement: Movement }, b: { command: Command; movement: Movement }): number {
  const d = distance(a.movement, b.movement);
  return isMirrorPair(a.command, b.command) && a.movement.side !== b.movement.side ? 1 : d;
}

export type Severity = "critical" | "high" | "moderate";
const HALT: Command[] = ["stop", "emergency-stop"];
const MOVES: Command[] = ["raise", "lower", "move-left", "move-right", "come-closer", "move-away", "rotate"];
const OPPOSITES = [["raise", "lower"], ["move-left", "move-right"], ["come-closer", "move-away"]];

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
  const aSends = calm(p.a.command) >= calm(p.b.command);
  return aSends ? { sender: "a", meant: p.a, taken: p.b } : { sender: "b", meant: p.b, taken: p.a };
}

export type Pair = { a: Signal; b: Signal; distance: number; severity: Severity };
export type Comparison = {
  clashes: Pair[];
  alike: Pair[];
  /** Same meaning, same movement. */
  shared: Pair[];
  /** Same meaning, different movement. */
  differing: Pair[];
  missingInA: Signal[];
  missingInB: Signal[];
};

const RANK: Record<Severity, number> = { critical: 0, high: 1, moderate: 2 };

/** `confirmed` holds ids of look-alike pairs that a second look at both clips judged confusable. */
export function compareCrews(a: Crew, b: Crew, confirmed: ReadonlySet<string> = new Set()): Comparison {
  const out: Comparison = { clashes: [], alike: [], shared: [], differing: [], missingInA: [], missingInB: [] };
  for (const x of a.signals) for (const y of b.signals) {
    const pair: Pair = { a: x, b: y, distance: signalDistance(x, y), severity: severity(x.command, y.command) };
    if (x.command === y.command) (pair.distance <= CLASH ? out.shared : out.differing).push(pair);
    else if (pair.distance <= CLASH || confirmed.has(pairId(pair))) out.clashes.push(pair);
    else if (pair.distance <= ALIKE) out.alike.push(pair);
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
