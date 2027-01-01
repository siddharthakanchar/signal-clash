import express from "express";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import recordings from "../../recorded/answers.json" with { type: "json" };
import { keepAwake } from "./awake.ts";
import { createLimits } from "./limits.ts";
import { DECISION_MODEL, decisionFault, hasKey, lookTwice, MODEL, readChart, readMeaning, readSignal, type Clip } from "./read.ts";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "12mb" }));

const PAGES = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);
const MAX_CLIP = 5_000_000; // base64 characters, about 3.7 MB
const TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
function page(v: unknown): Clip {
  const c = v as Partial<Clip> | undefined;
  if (typeof c?.data !== "string" || !c.data || c.data.length > 10_000_000 || !PAGES.has(c.mimeType ?? "") || !/^[A-Za-z0-9+/=]+$/.test(c.data))
    throw new BadRequest("Send the chart as a PDF, PNG, JPEG or WebP, under 7 MB.");
  return { data: c.data, mimeType: c.mimeType! };
}
function clip(v: unknown): Clip {
  const c = v as Partial<Clip> | undefined;
  const mimeType = typeof c?.mimeType === "string" ? c.mimeType.split(";")[0]! : "";
  if (typeof c?.data !== "string" || !c.data || c.data.length > MAX_CLIP || !TYPES.has(mimeType) || !/^[A-Za-z0-9+/=]+$/.test(c.data))
    throw new BadRequest("Send one MP4, WebM or MOV clip of a few seconds, under 3.5 MB.");
  return { data: c.data, mimeType };
}
class BadRequest extends Error {}

// Counted in calls to Gemini: reading one clip takes three. Gemini reading all 24 sample clips takes 72.
const limits = createLimits(Number(process.env.CALLS_PER_10_MIN ?? 80), Number(process.env.CALLS_PER_DAY ?? 180));
// Render sits behind Cloudflare, which puts the visitor's address here.
const visitor = (req: express.Request) => req.get("cf-connecting-ip") ?? req.ip ?? "?";

// The same clip always gives the same answer. Answers for the sample clips were recorded once and ship with the app.
const hash = (data: string) => createHash("sha256").update(data).digest("hex").slice(0, 32);
const recorded = recordings as { at: string; model: string; answers: Record<string, object> };
const shipped = ["dist", "public"].find((d) => existsSync(`${d}/clips`));
const samples = new Set(shipped ? ["clips", "charts"].filter((d) => existsSync(`${shipped}/${d}`)).flatMap((d) => readdirSync(`${shipped}/${d}`).map((f) => hash(readFileSync(`${shipped}/${d}/${f}`).toString("base64")))) : []);
const cache = new Map<string, unknown>(), running = new Map<string, Promise<unknown>>();

type Job = { files: Clip[]; text?: string; run: () => Promise<unknown> };
/** `prepare` checks the request before anything is counted. A body with `live: true` skips the recorded answer. */
const route = (path: string, calls: number, prepare: (body: Record<string, unknown>) => Job) =>
  app.post(path, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>, job = prepare(body);
      // Sorted, so a pair of clips has one answer whichever comes first.
      const key = `${path}:${[...job.files.map((f) => hash(f.data)).sort(), ...(job.text ? [hash(job.text)] : [])].join(":")}`;
      const kept = recorded.answers[key];
      if (kept && body.live !== true) return void res.json({ ...kept, recorded: recorded.at });
      if (cache.has(key)) return void res.json(cache.get(key));
      if (!hasKey()) return void res.status(503).json({ error: "This server has no Gemini key yet." });
      // Visitors who ask for the same thing at the same time share one answer.
      let work = running.get(key);
      if (!work) {
        const refused = limits.take(visitor(req), calls, job.files.length > 0 && job.files.every((f) => samples.has(hash(f.data))));
        if (refused) return void res.status(429).json({ error: refused });
        work = job.run().finally(() => running.delete(key));
        running.set(key, work);
      }
      const out = await work;
      if (cache.size > 500) cache.delete(cache.keys().next().value!);
      cache.set(key, out);
      res.json(out);
    } catch (e) {
      if (e instanceof BadRequest) return void res.status(400).json({ error: e.message });
      console.error(path, e instanceof Error ? e.message : e);
      res.status(502).json({ error: "Gemini could not read this just now. Try again." });
    }
  });

const upSince = new Date().toISOString();
app.get("/api/status", (_q, res) => void res.json({ gemini: hasKey(), model: MODEL, decisionModel: DECISION_MODEL, decisionFault, recorded: Object.keys(recorded.answers).length ? recorded.at : null, upSince }));
route("/api/read", 3, (b) => { const c = clip(b.clip); return { files: [c], run: () => readSignal(c) }; });
route("/api/meaning", 1, (b) => {
  const words = b.words;
  if (typeof words !== "string" || !words.trim()) throw new BadRequest("Say or type what the signal means.");
  return { files: [], text: words, run: () => readMeaning(words) };
});
route("/api/look", 1, (b) => { const x = clip(b.a), y = clip(b.b); return { files: [x, y], run: () => lookTwice(x, y) }; });
route("/api/chart", 3, (b) => { const p = page(b.page); return { files: [p], run: () => readChart(p) }; });

if (existsSync("dist")) app.use(express.static("dist"));
// Anything thrown before a route runs, such as a body that is too big, still gets a readable answer.
app.use((e: { status?: number }, _q: express.Request, res: express.Response, _n: express.NextFunction) =>
  void res.status(e.status ?? 500).json({ error: e.status === 413 ? "That file is too big. Send a clip of a few seconds." : "That request could not be read." }));
const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => console.log(`Signal Clash on http://localhost:${port} (Gemini ${hasKey() ? "on" : "off"})`));
keepAwake();
