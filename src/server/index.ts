import express from "express";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { keepAwake } from "./awake.ts";
import { createLimits } from "./limits.ts";
import { hasKey, lookTwice, MODEL, readMeaning, readSignal, type Clip } from "./read.ts";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "12mb" }));

const MAX_CLIP = 5_000_000; // base64 characters, about 3.7 MB
const TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
function clip(v: unknown): Clip {
  const c = v as Partial<Clip> | undefined;
  const mimeType = typeof c?.mimeType === "string" ? c.mimeType.split(";")[0]! : "";
  if (typeof c?.data !== "string" || !c.data || c.data.length > MAX_CLIP || !TYPES.has(mimeType) || !/^[A-Za-z0-9+/=]+$/.test(c.data))
    throw new BadRequest("Send one MP4, WebM or MOV clip of a few seconds, under 3.5 MB.");
  return { data: c.data, mimeType };
}
class BadRequest extends Error {}

// Counted in calls to Gemini: reading one clip takes three. Gemini reading all 24 sample clips takes 72.
const limits = createLimits(Number(process.env.CALLS_PER_10_MIN ?? 150), Number(process.env.CALLS_PER_DAY ?? 180));
// Render sits behind Cloudflare, which puts the visitor's address here.
const visitor = (req: express.Request) => req.get("cf-connecting-ip") ?? req.ip ?? "?";

// The same clip always gives the same answer, and costs one call.
const cache = new Map<string, unknown>(), running = new Map<string, Promise<unknown>>();
const route = (path: string, calls: number, run: (body: Record<string, unknown>) => Promise<unknown>) =>
  app.post(path, async (req, res) => {
    if (!hasKey()) return void res.status(503).json({ error: "This server has no Gemini key yet." });
    const key = path + createHash("sha256").update(JSON.stringify(req.body ?? {})).digest("hex");
    if (cache.has(key)) return void res.json(cache.get(key));
    try {
      // Visitors who ask for the same thing at the same time share one answer.
      let job = running.get(key);
      if (!job) {
        const refused = limits.take(visitor(req), calls);
        if (refused) return void res.status(429).json({ error: refused });
        job = run((req.body ?? {}) as Record<string, unknown>).finally(() => running.delete(key));
        running.set(key, job);
      }
      const out = await job;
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
app.get("/api/status", (_q, res) => void res.json({ gemini: hasKey(), model: MODEL, upSince }));
route("/api/read", 3, async (b) => readSignal(clip(b.clip)));
route("/api/meaning", 1, async (b) => {
  if (typeof b.words !== "string" || !b.words.trim()) throw new BadRequest("Say or type what the signal means.");
  return readMeaning(b.words);
});
route("/api/look", 1, async (b) => lookTwice(clip(b.a), clip(b.b)));

if (existsSync("dist")) app.use(express.static("dist"));
const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => console.log(`Signal Clash on http://localhost:${port} (Gemini ${hasKey() ? "on" : "off"})`));
keepAwake();
