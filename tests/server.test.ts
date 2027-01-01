import { readFileSync } from "node:fs";
import { beforeAll, expect, it, vi } from "vitest";

// Gemini is replaced here, so these tests never call it.
const readSignal = vi.fn(async (_c: unknown) => ({ usable: true }));
vi.mock("../src/server/read.ts", () => ({ MODEL: "test", DECISION_MODEL: "test", decisionFault: null, hasKey: () => true, readSignal, readMeaning: vi.fn(), lookTwice: vi.fn(), readChart: vi.fn(async () => ({ title: "", signals: [] })) }));
vi.mock("../recorded/answers.json", () => ({ default: { at: "2027-01-01", model: "test", answers: {} as Record<string, object> } }));

const PORT = 18787, at = `http://localhost:${PORT}`;
const post = (path: string, body: unknown, ip = "1") => fetch(at + path, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) });
const clip = (text: string) => ({ mimeType: "video/mp4", data: Buffer.from(text).toString("base64") });
beforeAll(async () => { process.env.PORT = `${PORT}`; process.env.CALLS_PER_DAY = "30"; await import("../src/server/index.ts"); await new Promise((r) => setTimeout(r, 200)); });

it("does not count bad requests, so nobody can use up the day with them", async () => {
  for (let i = 0; i < 40; i++) expect((await post("/api/read", {})).status).toBe(400);
  expect((await post("/api/read", { clip: clip("a") })).status).toBe(200);
});
it("answers the same clip again without a new call", async () => {
  const before = readSignal.mock.calls.length;
  await post("/api/read", { clip: clip("a") }, "2");
  expect(readSignal.mock.calls.length).toBe(before);
});
it("gives a readable answer when a file is too big", async () => {
  const r = await post("/api/read", { clip: { mimeType: "video/mp4", data: "A".repeat(13_000_000) } });
  expect(r.status).toBe(413);
  expect((await r.json()).error).toMatch("too big");
});
it("refuses a chart that is not a PDF or a picture", async () => {
  expect((await post("/api/chart", { page: { mimeType: "text/html", data: "AAAA" } })).status).toBe(400);
  expect((await post("/api/chart", { page: { mimeType: "application/pdf", data: "AAAA" } })).status).toBe(200);
});
it("keeps part of the day for visitors when the sample clips are read live", async () => {
  const sample = (id: string) => ({ live: true, clip: { mimeType: "video/mp4", data: readFileSync(`public/clips/${id}.mp4`).toString("base64") } });
  const seen = [];
  for (const id of ["north-stop", "north-raise", "north-lower", "north-rotate", "north-finished", "north-attention"]) seen.push((await post("/api/read", sample(id), "3")).status);
  expect(seen).toEqual([200, 200, 200, 200, 200, 429]);
  expect((await post("/api/read", { clip: clip("mine") }, "4")).status).toBe(200);
});
it("uses the recorded answer for a sample clip, and says when it was recorded", async () => {
  const { default: kept } = await import("../recorded/answers.json"), data = readFileSync("public/clips/north-slow-down.mp4").toString("base64");
  const key = `/api/read:${(await import("node:crypto")).createHash("sha256").update(data).digest("hex").slice(0, 32)}`;
  (kept.answers as Record<string, object>)[key] = { usable: true, description: "kept" };
  expect(await (await post("/api/read", { clip: { mimeType: "video/mp4", data } }, "5")).json()).toMatchObject({ description: "kept", recorded: "2027-01-01" });
});
