import express from "express";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { hasKey, lookTwice, MODEL, readMeaning, readSignal, type Clip } from "./read.ts";

const app = express();
app.set("trust proxy", 1);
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

// Per-visitor limit, so that one person cannot use up the key.
const hits = new Map<string, number[]>();
const LIMIT = Number(process.env.CALLS_PER_10_MIN ?? 80);
function allow(ip: string) {
  const now = Date.now(), recent = (hits.get(ip) ?? []).filter((t) => now - t < 600_000);
  if (hits.size > 5000) hits.clear();
  if (recent.length >= LIMIT) return false;
  hits.set(ip, [...recent, now]);
  return true;
}

// The same clip always gives the same answer, and costs one call.
const cache = new Map<string, unknown>();
const route = (path: string, run: (body: Record<string, unknown>) => Promise<unknown>) =>
  app.post(path, async (req, res) => {
    if (!hasKey()) return void res.status(503).json({ error: "This server has no Gemini key yet." });
    const key = path + createHash("sha256").update(JSON.stringify(req.body ?? {})).digest("hex");
    if (cache.has(key)) return void res.json(cache.get(key));
    if (!allow(req.ip ?? "?")) return void res.status(429).json({ error: "Too many requests. Wait a few minutes." });
    try {
      const out = await run((req.body ?? {}) as Record<string, unknown>);
      if (cache.size > 500) cache.delete(cache.keys().next().value!);
      cache.set(key, out);
      res.json(out);
    } catch (e) {
      if (e instanceof BadRequest) return void res.status(400).json({ error: e.message });
      console.error(path, e instanceof Error ? e.message : e);
      res.status(502).json({ error: "Gemini could not read this just now. Try again." });
    }
  });

app.get("/api/status", (_q, res) => void res.json({ gemini: hasKey(), model: MODEL }));
route("/api/read", (b) => readSignal(clip(b.clip)));
route("/api/meaning", (b) => {
  if (typeof b.words !== "string" || !b.words.trim()) throw new BadRequest("Say or type what the signal means.");
  return readMeaning(b.words);
});
route("/api/look", (b) => lookTwice(clip(b.a), clip(b.b)));

if (existsSync("dist")) app.use(express.static("dist"));
const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => console.log(`Signal Clash on http://localhost:${port} (Gemini ${hasKey() ? "on" : "off"})`));
