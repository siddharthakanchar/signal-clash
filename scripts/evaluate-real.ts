/** Scores Gemini on real people, from openly licensed films. Usage: evaluate-real.ts <folder holding the source files named in real/clips.json> */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CLASH, distance } from "../src/core/compare.ts";
import type { Movement } from "../src/core/types.ts";
import { hasKey, lookTwice, MODEL, readSignal, type Clip } from "../src/server/read.ts";

type Entry = { id: string; crew: string; meaning: string; source: string; start: number; seconds: number; crop: string; movement: Movement; fresh?: boolean };
const folder = process.argv[2];
if (!folder || !hasKey()) { console.error("Give the folder with the source files, and set GEMINI_API_KEY."); process.exit(1); }
const set = JSON.parse(readFileSync("real/clips.json", "utf8")) as { expectedClashes: [string, string][]; sources: Record<string, { file: string }>; clips: Entry[] };
mkdirSync("results/real", { recursive: true });
const load = (e: Entry): Clip => {
  const out = `results/real/${e.id}.mp4`;
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-ss", `${e.start}`, "-i", `${folder}/${set.sources[e.source]!.file}`, "-t", `${e.seconds}`, "-an",
    "-vf", `scale=640:480,setsar=1,crop=${e.crop},scale=-2:480`, "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", out]);
  return { data: readFileSync(out).toString("base64"), mimeType: "video/mp4" };
};
const clips = new Map(set.clips.map((e) => [e.id, load(e)]));
const reads = await Promise.all(set.clips.map(async (e) => ({ e, r: await readSignal(clips.get(e.id)!).catch((x: Error) => x) })));
const seen = new Map<string, Movement>();
console.log(MODEL);
for (const { e, r } of reads) {
  if (r instanceof Error) { console.log(e.id, "FAILED", r.message.slice(0, 200)); continue; }
  if (!r.usable) { console.log(e.id, "NOT USABLE:", r.problem); continue; }
  seen.set(e.id, r.movement);
  const wrong = (Object.keys(e.movement) as (keyof Movement)[]).filter((k) => e.movement[k] !== "unclear" && e.movement[k] !== r.movement[k]);
  console.log(e.id, e.fresh ? "(fresh)" : "", `off ${distance(e.movement, r.movement).toFixed(2)}`, wrong.map((k) => `${k}: ${e.movement[k]} read as ${r.movement[k]}`).join(", ") || "all correct", `| ${r.description}`);
}
const pairs = [];
for (const a of set.clips.filter((c) => c.crew === "cyclist")) for (const b of set.clips.filter((c) => c.crew === "flagger")) {
  const x = seen.get(a.id), y = seen.get(b.id);
  if (x && y) pairs.push({ a, b, byHand: distance(a.movement, b.movement), read: distance(x, y) });
}
const looks = await Promise.all(pairs.filter((p) => p.read <= 0.35).map(async (p) => ({ p, look: await lookTwice(clips.get(p.a.id)!, clips.get(p.b.id)!).catch(() => null) })));
for (const p of pairs.sort((m, n) => m.read - n.read)) {
  const expected = set.expectedClashes.some(([a, b]) => p.a.id === a && p.b.id === b), look = looks.find((l) => l.p === p)?.look;
  console.log(`${p.a.id} / ${p.b.id}: read ${p.read.toFixed(2)}, by hand ${p.byHand.toFixed(2)}${p.read <= CLASH ? " CLASH" : ""}${expected ? " (expected)" : ""}${look ? ` second look: ${look.confusable ? "confusable" : "distinct"}, ${look.reason}` : ""}`);
}
writeFileSync("results/real/readings.json", JSON.stringify(Object.fromEntries(seen), null, 1));
