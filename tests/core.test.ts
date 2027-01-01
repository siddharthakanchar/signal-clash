import { createLimits } from "../src/server/limits.ts";
import { combine } from "../src/core/vote.ts";
import { describe, expect, it } from "vitest";
import { agree, checksFor } from "../src/core/agree.ts";
import { CLASH, compareCrews, distance, severity, signalDistance, worstWay } from "../src/core/compare.ts";
import { DELTA, NORTH, PLANTED } from "../src/core/samples.ts";

const names = (ps: { a: { command: string }; b: { command: string } }[]) => ps.map((p) => `${p.a.command}/${p.b.command}`).sort();
const planted = (ps: string[][]) => ps.map((p) => p.join("/")).sort();

describe("comparison", () => {
  const r = compareCrews(NORTH, DELTA);
  it("finds exactly the planted clashes", () => expect(names(r.clashes)).toEqual(planted(PLANTED.clashes)));
  it("keeps planted look-alikes out of the clashes but lists them", () => expect(names(r.alike)).toEqual(expect.arrayContaining(planted(PLANTED.lookAlikes))));
  it("finds missing commands both ways", () => {
    expect(r.missingInA.map((s) => s.command)).toEqual(PLANTED.missing.north);
    expect(r.missingInB.map((s) => s.command)).toEqual(PLANTED.missing.delta);
  });
  it("puts the most dangerous first", () => expect(r.clashes[0]!.severity).toBe("critical"));
  it("is symmetric", () => {
    for (const a of NORTH.signals) for (const b of DELTA.signals) expect(distance(a.movement, b.movement)).toBeCloseTo(distance(b.movement, a.movement));
    expect(compareCrews(DELTA, NORTH).clashes).toHaveLength(r.clashes.length);
  });
  it("promotes a look-alike that a second look confirmed", () =>
    expect(compareCrews(NORTH, DELTA, new Set(["north-attention|delta-stop"])).clashes).toHaveLength(r.clashes.length + 1));
  it("has no confusable pair inside either sample crew", () => {
    for (const c of [NORTH, DELTA]) for (const x of c.signals) for (const y of c.signals)
      if (x !== y) expect(signalDistance(x, y), `${x.id} ${y.id}`).toBeGreaterThan(CLASH);
  });
});

describe("severity", () => {
  it("ranks stop against a movement, and opposites, as critical", () => {
    expect(severity("stop", "lower")).toBe("critical");
    expect(severity("raise", "lower")).toBe("critical");
    expect(severity("stop", "emergency-stop")).toBe("moderate");
  });
});

describe("worst way round", () => {
  it("always has the stop signal being missed, whichever crew gives it", () => {
    const stop = NORTH.signals[0]!, right = DELTA.signals[5]!;
    expect(worstWay({ a: stop, b: right })).toMatchObject({ sender: "a", meant: stop, taken: right });
    expect(worstWay({ a: right, b: stop })).toMatchObject({ sender: "b", meant: stop, taken: right });
  });
});

describe("agreed set", () => {
  const set = agree(NORTH, DELTA)!;
  it("covers every command once with no confusable pair", () => {
    expect(new Set(set.choices.map((c) => c.command)).size).toBe(13);
    for (const x of set.choices) for (const y of set.choices) if (x !== y) expect(signalDistance(x, y)).toBeGreaterThan(CLASH);
  });
  it("never uses both movements of a pair that a second look found confusable", () => {
    const has = (m: object, x: typeof set) => x.choices.some((c) => JSON.stringify(c.movement) === JSON.stringify(m));
    const stop = DELTA.signals[0]!, raise = DELTA.signals[2]!, ident = { ...NORTH, signals: [...NORTH.signals.slice(1), { ...NORTH.signals[0]!, movement: raise.movement }] };
    const free = agree(ident, DELTA)!, held = agree(ident, DELTA, new Set([`${ident.signals.at(-1)!.id}|${stop.id}`]))!;
    expect(free).not.toBeNull();
    expect(has(stop.movement, held) && has(raise.movement, held)).toBe(false);
  });
  it("is cheaper than making either crew adopt the other's set", () => {
    expect(set.changesA).toBeLessThan(12);
    expect(set.changesB).toBeLessThan(12);
  });
  it("changes nothing when both crews already agree", () => {
    const same = agree(NORTH, { ...NORTH, name: "Copy" })!;
    expect(same.changesA + same.changesB).toBe(0);
  });
  it("tests workers on everything that changed for them", () => {
    expect(checksFor(NORTH, set).length).toBeGreaterThanOrEqual(set.changesA);
    expect(checksFor(DELTA, set).length).toBeGreaterThanOrEqual(set.changesB);
  });
});

it("three readings of one clip: each detail goes to the majority", () => {
  const right = NORTH.signals[0]!.movement;
  const read = (usable: boolean, change: Partial<typeof right>, description: string) => ({ usable, movement: { ...right, ...change }, description });
  const r = combine([read(true, { motion: "up-down" }, "a"), read(true, { palm: "up", hand: "fist" }, "b"), read(true, {}, "c")]);
  expect(r.movement).toEqual(right);
  expect(r.description).toBe("c");
  expect(combine([read(false, {}, "x"), read(true, {}, "y"), read(false, {}, "z")]).usable).toBe(false);
});

it("limits Gemini calls per visitor and per day, and resets the next day", () => {
  let t = Date.parse("2027-01-10T10:00:00Z");
  const l = createLimits(6, 10, () => t);
  expect(l.take("a", 3)).toBeNull();
  expect(l.take("a", 3)).toBeNull();
  expect(l.take("a", 1)).toMatch("Wait a few minutes");
  expect(l.take("b", 3)).toBeNull();
  expect(l.take("c", 3)).toMatch("Today's Gemini limit");
  t += 24 * 3600_000;
  expect(l.take("a", 3)).toBeNull();
});
