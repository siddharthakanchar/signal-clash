import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agree, closePairs } from "../src/core/agree.ts";
import { ALIKE, CLASH, compareCrews, distance, pairId, readBy, signalDistance, worstWay } from "../src/core/compare.ts";
import { DELTA, NORTH } from "../src/core/samples.ts";
import { EU, OSHA } from "../src/core/standards.ts";
import { combine } from "../src/core/vote.ts";
import recordings from "../recorded/answers.json";
import type { Crew } from "../src/core/types.ts";

const named = (r: { a: { command: string }; b: { command: string } }[]) => r.map((p) => `${p.a.command}/${p.b.command}`);
const change = (crew: Crew, id: string, next: Partial<Crew["signals"][number]>): Crew => ({ ...crew, signals: crew.signals.map((s) => (s.id === id ? { ...s, ...next } : s)) });

describe("two published standards", () => {
  const r = compareCrews(OSHA, EU);
  it("finds that the US stop can be taken for the European sideways move", () => {
    expect(named(r.clashes)).toEqual(expect.arrayContaining(["stop/move-right", "stop/move-left"]));
    expect(r.clashes[0]).toMatchObject({ severity: "critical" });
    expect(worstWay(r.clashes[0]!).meant.command).toBe("stop");
  });
  it("does not call it the same movement", () => expect(r.clashes[0]!.distance).toBeGreaterThan(0));
  it("quotes the official wording for every signal", () => { for (const s of [...OSHA.signals, ...EU.signals]) expect(s.quote).toBeTruthy(); });
  it("can keep a standard that is the legal default", () => {
    const set = agree(OSHA, EU, new Set(), { prefer: "a" })!;
    for (const s of OSHA.signals) expect(set.choices.find((c) => c.command === s.command)!.from).toBe(OSHA.name);
    for (const x of set.choices) for (const y of set.choices) if (x !== y && !(x.from === OSHA.name && y.from === OSHA.name)) expect(signalDistance(x, y)).toBeGreaterThan(CLASH);
  });
});

describe("the US standard, with every movement as Gemini read it from the clips", () => {
  const answers = (recordings as { answers: Record<string, any> }).answers;
  const asRead = (crew: Crew): Crew => ({ ...crew, signals: crew.signals.map((s) => {
    const r = answers[`/api/read:${createHash("sha256").update(readFileSync(`public${s.clip}`).toString("base64")).digest("hex").slice(0, 32)}`];
    return { ...s, movement: r.movement, doubt: r.doubt };
  }) });
  it("is still kept whole", () => {
    const set = agree(asRead(OSHA), asRead(EU), new Set(), { prefer: "a" })!;
    expect(set.keepsPreferred).toBe(true);
    for (const s of OSHA.signals) expect(set.choices.find((c) => c.command === s.command)!.from).toBe(OSHA.name);
  });
  it("does not claim to keep a crew's signals when none was preferred", () => expect(agree(OSHA, EU)!.keepsPreferred).toBe(false));
});

describe("agreed set", () => {
  it("keeps every stop signal clearly unlike everything else", () => {
    for (const set of [agree(NORTH, DELTA)!, agree(OSHA, EU)!]) {
      expect(set.clearStops).toBe(true);
      for (const x of set.choices.filter((c) => c.command.endsWith("stop"))) for (const y of set.choices) if (!y.command.endsWith("stop")) expect(distance(x.movement, y.movement), `${x.command} ${y.command}`).toBeGreaterThan(ALIKE);
    }
  });
  it("never again pairs movements that a second look judged confusable", () => {
    const first = agree(NORTH, DELTA)!, [bad] = closePairs(first);
    const next = agree(NORTH, DELTA, new Set(), { apart: [[bad!.a.movement, bad!.b.movement]] })!;
    const used = (m: object) => next.choices.some((c) => JSON.stringify(c.movement) === JSON.stringify(m));
    expect(used(bad!.a.movement) && used(bad!.b.movement)).toBe(false);
  });
});

describe("doubt", () => {
  const stop = NORTH.signals.find((s) => s.command === "stop")!;
  const read = (motion: "circle" | "side-to-side" | "none") => ({ usable: true, movement: { ...stop.movement, motion } });
  it("keeps what the vote overruled", () => {
    expect(combine([read("none"), read("none"), read("circle")])).toMatchObject({ doubt: { motion: ["circle"] }, votes: { agreed: 2, of: 3 } });
  });
  it("sends a clash hidden by one misread detail to the second look", () => {
    const wrong = { ...stop.movement, motion: "circle" as const, arms: "both" as const, position: "waist" as const };
    const misread = change(NORTH, stop.id, { movement: wrong });
    const id = pairId({ a: stop, b: DELTA.signals.find((s) => s.command === "move-right")! });
    const ids = (c: Crew) => compareCrews(c, DELTA).alike.map(pairId);
    expect(ids(misread)).not.toContain(id);
    expect(ids(change(NORTH, stop.id, { movement: wrong, doubt: { motion: ["side-to-side"], arms: ["one"], position: ["side"] } }))).toContain(id);
  });
  it("catches a left/right clash when the arm itself is in doubt", () => {
    const left = NORTH.signals.find((s) => s.command === "move-left")!, right = DELTA.signals.find((s) => s.command === "move-right")!;
    const a = change(NORTH, left.id, { movement: { ...right.movement, side: "left" }, doubt: { side: ["right"] } });
    expect(compareCrews(a, DELTA).alike.map(pairId)).toContain(pairId({ a: left, b: right }));
  });
});

describe("one crew and one movement", () => {
  it("reports two signals of one crew that its own workers could confuse", () => {
    const lower = NORTH.signals.find((s) => s.command === "lower")!;
    expect(named(compareCrews(change(NORTH, "north-stop", { movement: lower.movement }), DELTA).withinA)).toEqual(["stop/lower"]);
  });
  it("treats opposite thumbs as different signals", () => {
    const up = DELTA.signals.find((s) => s.command === "raise")!;
    expect(distance(up.movement, { ...up.movement, hand: "thumb-down" })).toBeGreaterThan(CLASH);
  });
  it("does not count the same command on the other arm as shared", () => {
    const left = NORTH.signals.find((s) => s.command === "move-left")!;
    const r = compareCrews(NORTH, change(NORTH, left.id, { movement: { ...left.movement, side: "right" } }));
    expect(named(r.shared)).not.toContain("move-left/move-left");
    expect(named(r.differing)).toContain("move-left/move-left");
  });
  it("names the same dangerous direction when the crews are swapped", () => {
    for (const a of NORTH.signals) for (const b of DELTA.signals) if (a.command !== b.command) expect(worstWay({ a, b }).meant).toBe(worstWay({ a: b, b: a }).meant);
  });
  it("says what a crew would read from one movement, and says nothing when nothing matches", () => {
    expect(readBy(EU, OSHA.signals[0]!.movement).map((r) => r.signal.command)).toEqual(["move-right"]);
    expect(readBy(EU, { ...OSHA.signals[0]!.movement, position: "head", hand: "fist", motion: "tap" })).toEqual([]);
  });
});
