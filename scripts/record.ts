/**
 * Has Gemini read the sample clips once and keeps the answers in recorded/answers.json, which ships with the app.
 * Usage: record.ts [crew ids...]. Clips that already have an answer are skipped, so a stopped run can go on.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { agree, closePairs, type Agreement } from "../src/core/agree.ts";
import { compareCrews, distance, pairId, type Pair } from "../src/core/compare.ts";
import { DELTA, NORTH } from "../src/core/samples.ts";
import { EU, OSHA } from "../src/core/standards.ts";
import type { Crew, Movement } from "../src/core/types.ts";
import { hasKey, lookTwice, MODEL, readChart, readSignal, type Clip } from "../src/server/read.ts";

if (!hasKey()) { console.error("Set GEMINI_API_KEY first."); process.exit(1); }
const FILE = "recorded/answers.json";
const kept = JSON.parse(readFileSync(FILE, "utf8")) as { at: string; model: string; route?: string; answers: Record<string, any> };
const save = () => writeFileSync(FILE, JSON.stringify({ ...kept, at: new Date().toISOString().slice(0, 10), model: MODEL, route: process.env.GEMINI_ROUTE === "bearer" ? "OpenAI-compatible" : "Interactions" }, null, 1) + "\n");
const clip = (id: string): Clip => ({ data: readFileSync(`public/clips/${id}.mp4`).toString("base64"), mimeType: "video/mp4" });
const key = (path: string, ids: string[]) => `${path}:${ids.map((i) => createHash("sha256").update(clip(i).data).digest("hex").slice(0, 32)).sort().join(":")}`;
const once = async (k: string, run: () => Promise<object>) => { if (!kept.answers[k]) { kept.answers[k] = await run(); save(); } return kept.answers[k]; };
const inTurn = async <T>(list: T[], run: (x: T) => Promise<void>) => { const queue = [...list]; await Promise.all(Array.from({ length: 4 }, async () => { for (let x = queue.shift(); x; x = queue.shift()) await run(x).catch((e: Error) => console.error("FAILED", e.message.slice(0, 200))); })); };

const wanted = process.argv.slice(2);
for (const pair of [[OSHA, EU], [NORTH, DELTA]] as const) {
  if (wanted.length && !pair.some((c) => wanted.includes(c.id))) continue;
  const read = pair.map((c): Crew => ({ ...c, signals: c.signals.map((s) => ({ ...s })) })) as [Crew, Crew];
  await inTurn(read.flatMap((c) => c.signals), async (s) => {
    const r = await once(key("/api/read", [s.id]), () => readSignal(clip(s.id)));
    console.log(s.id, r.usable ? `off ${distance(s.movement, r.movement).toFixed(2)}` : "NOT USABLE", JSON.stringify(r.doubt), r.description);
    s.movement = r.movement; s.doubt = r.doubt;
  });
  // Look-alikes as written and as read, so neither view of the sample crews needs a live call.
  const pairs = new Map([...compareCrews(...pair).alike, ...compareCrews(...read).alike].map((p) => [`${p.a.id}/${p.b.id}`, p]));
  await inTurn([...pairs.values()], async (p) => {
    const r = await once(key("/api/look", [p.a.id, p.b.id]), () => lookTwice(clip(p.a.id), clip(p.b.id)));
    console.log(`${p.a.id} / ${p.b.id}`, r.confusable ? "CONFUSABLE" : "distinct", r.reason);
  });
  // The agreed set gets its own second look, and is solved again when Gemini could confuse two of its signals, as the page does.
  for (const [a, b] of [pair, read]) for (const prefer of a.id === "osha" ? ["a", undefined] as const : [undefined]) {
    const look = (x: Pair) => kept.answers[key("/api/look", [x.a.id, x.b.id])];
    const confirmed = new Set(compareCrews(a, b).alike.filter((p) => look(p)?.confusable).map(pairId)), apart: [Movement, Movement][] = [];
    for (let round = 0; round < 6; round++) {
      const set: Agreement | null = agree(a, b, confirmed, { prefer, apart });
      if (!set) { console.log("No safe set"); break; }
      const from = (c: string) => { const choice = set.choices.find((x) => x.command === c)!; return [a, b].find((x) => x.name === choice.from)?.signals.find((x) => x.command === c)?.id; };
      let more = false;
      await inTurn(closePairs(set), async (p) => {
        const x = from(p.a.command), y = from(p.b.command);
        if (!x || !y) return;
        const r = await once(key("/api/look", [x, y]), () => lookTwice(clip(x), clip(y)));
        console.log(`set ${round}: ${x} / ${y}`, r.confusable ? "CONFUSABLE" : "distinct");
        if (r.confusable && !apart.some(([m, n]) => m === p.a.movement && n === p.b.movement)) { apart.push([p.a.movement, p.b.movement]); more = true; }
      });
      if (!more) break;
    }
  }
  console.log("Clashes as read:", compareCrews(...read).clashes.map((p) => `${p.a.command}/${p.b.command}`).join(", "));
}

/** The two sample charts, scored against the same wording read by hand in src/core/standards.ts. */
const charts = await Promise.all(([["us-crane-signals.pdf", "application/pdf", OSHA], ["european-signals.png", "image/png", EU]] as const).map(async ([file, mimeType, crew]) => {
  const data = readFileSync(`public/charts/${file}`).toString("base64");
  const r = await once(`/api/chart:${createHash("sha256").update(data).digest("hex").slice(0, 32)}`, () => readChart({ data, mimeType }));
  for (const s of crew.signals) {
    const got = r.signals.find((x: { words: string }) => x.words.toLowerCase() === s.words.toLowerCase());
    console.log(file, s.words, got ? `${got.command === s.command ? "meaning right" : `read as ${got.command}`}, off ${distance(s.movement, got.movement).toFixed(2)}` : "MISSING");
  }
  return { ...crew, signals: r.signals.filter((x: { command: string }) => x.command !== "none-of-these").map((x: object, i: number) => ({ ...x, id: `${crew.id}-chart-${i}` })) } as Crew;
}));
console.log("Clashes from the charts alone:", compareCrews(charts[0]!, charts[1]!).clashes.map((p) => `${p.a.words}/${p.b.words}`).join(", "));
