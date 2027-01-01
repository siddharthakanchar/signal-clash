/** Go or no-go test: Gemini reads every clip, then the result is compared with what was planted. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { compareCrews, distance } from "../src/core/compare.ts";
import { DELTA, NORTH, PLANTED } from "../src/core/samples.ts";
import type { Crew, Movement } from "../src/core/types.ts";
import { hasKey, lookTwice, MODEL, readSignal, type Clip } from "../src/server/read.ts";

if (!hasKey()) { console.error("Set GEMINI_API_KEY first."); process.exit(1); }
const clip = (id: string): Clip => ({ data: readFileSync(`public/clips/${id}.mp4`).toString("base64"), mimeType: "video/mp4" });
const signals = [...NORTH.signals, ...DELTA.signals].slice(0, Number(process.argv[2] ?? 99));
const seen: Record<string, Movement> = {}, failed: string[] = [];
const queue = [...signals];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let s = queue.shift(); s; s = queue.shift()) {
    try {
      const r = await readSignal(clip(s.id));
      if (r.usable) seen[s.id] = r.movement; else failed.push(`${s.id}: ${r.problem}`);
    } catch (e) { failed.push(`${s.id}: ${(e as Error).message.slice(0, 200)}`); }
  }
}));
const fields = ["arms", "side", "position", "elbow", "palm", "hand", "motion"] as const;
const wrong = signals.filter((s) => seen[s.id]).map((s) => ({ id: s.id, off: +distance(s.movement, seen[s.id]!).toFixed(2), fields: fields.filter((f) => s.movement[f] !== seen[s.id]![f]).map((f) => `${f}: ${s.movement[f]} read as ${seen[s.id]![f]}`) })).filter((x) => x.fields.length);
console.log(`${MODEL}: ${Object.keys(seen).length}/${signals.length} clips read`, { failed, wrong });
if (signals.length < 24) process.exit(failed.length ? 1 : 0);

const asRead = (c: Crew): Crew => ({ ...c, signals: c.signals.filter((s) => seen[s.id]).map((s) => ({ ...s, movement: seen[s.id]! })) });
const result = compareCrews(asRead(NORTH), asRead(DELTA));
const second = await Promise.all(result.alike.map(async (p) => ({ p, r: await lookTwice(clip(p.a.id), clip(p.b.id)).catch(() => null) })));
const name = (p: { a: { command: string }; b: { command: string } }) => `${p.a.command}/${p.b.command}`;
const score = (found: string[]) => ({ planted: PLANTED.clashes.length, found: PLANTED.clashes.filter((c) => found.includes(c.join("/"))).length, missed: PLANTED.clashes.map((c) => c.join("/")).filter((c) => !found.includes(c)), falseAlarms: found.filter((f) => !PLANTED.clashes.some((c) => c.join("/") === f)) });
const report = {
  model: MODEL, at: new Date().toISOString(), failed, wrong,
  rulesOnly: score(result.clashes.map(name)),
  withSecondLook: score([...result.clashes.map(name), ...second.filter((s) => s.r?.confusable).map((s) => name(s.p))]),
  missingNorth: result.missingInA.map((s) => s.command), missingDelta: result.missingInB.map((s) => s.command), readings: seen,
};
mkdirSync("results", { recursive: true });
writeFileSync("results/latest.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, readings: undefined }, null, 2));
const pass = (s: ReturnType<typeof score>) => s.missed.length === 0 && s.falseAlarms.length <= 1;
console.log("GO with rules only:", pass(report.rulesOnly), "| GO with second look:", pass(report.withSecondLook));
