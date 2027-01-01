/** Walks the camera steps with Chrome's fake camera. Gemini's answers are stubbed, so this tests the app, not Gemini. */
import puppeteer from "puppeteer-core";
import { agree, checksFor } from "../src/core/agree.ts";
import { DELTA, NORTH } from "../src/core/samples.ts";
import { LABEL } from "../src/core/types.ts";
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const p = await b.newPage(), errors: string[] = [], sent: number[] = [], types = new Set<string>();
p.on("pageerror", (e) => errors.push(String(e)));
const set = agree(NORTH, DELTA)!;
let answer: unknown, looks = 0, confusable = false;
await p.setRequestInterception(true);
p.on("request", (r) => {
  const json = (body: unknown) => void r.respond({ contentType: "application/json", body: JSON.stringify(body) });
  if (r.url().endsWith("/api/status")) return json({ gemini: true, model: "stub" });
  if (r.url().endsWith("/api/read")) { const c = JSON.parse(r.postData() ?? "{}").clip; if (c) { sent.push(c.data.length); types.add(c.mimeType); } return json(answer); }
  // The first comparison fails, to test the retry.
  if (r.url().endsWith("/api/look")) return ++looks === 1 ? void r.respond({ status: 502, contentType: "application/json", body: '{"error":"stubbed failure"}' }) : json({ confusable, reason: "stubbed look" });
  if (r.url().endsWith("/api/meaning")) return json({ command: "rotate", english: "turn" });
  void r.continue();
});
const click = (t: string) => p.evaluate((t) => { const e = [...document.querySelectorAll("button,label")].find((x) => x.textContent!.includes(t) && !(x as HTMLButtonElement).disabled) as HTMLElement | undefined; if (!e) throw new Error("no " + t); e.click(); }, t);
const text = (s: string) => p.waitForFunction((s) => document.body.textContent!.includes(s), { timeout: 15000 }, s);
const record = async () => { await click("Use the camera"); await p.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent === "Record")); await click("Record"); };
const reading = (movement: object, more = {}) => ({ usable: true, problem: "", description: "stubbed reading", movement, spokenWords: "", spokenLanguage: "", ...more });
await p.goto(process.argv[2]!, { waitUntil: "networkidle0" });
await text("1 look-alike pair was not compared"); await click("Try again");
await p.waitForFunction(() => !document.querySelector(".looks")); const before = looks; console.log("second look ran by itself:", before, "calls, one retried");
await click("3Agree"); await click("North Quay approves"); await click("Delta Ramp approves"); await click("Check the workers");
const first = checksFor(NORTH, set)[0]!;
answer = reading(NORTH.signals.find((s) => s.command === first.command)!.movement); await record(); await text("old signal"); console.log("old habit refused");
answer = reading(first.movement); await record(); await text("Correct."); console.log("right movement accepted for", LABEL[first.command]);
answer = { ...reading(first.movement), usable: false, problem: "Arms are cut off" }; await record(); await text("Arms are cut off"); console.log("unusable clip explained");
await click("1Crews"); await click("Add or replace a signal");
answer = reading(NORTH.signals[10]!.movement, { spokenWords: "Girar la carga", spokenLanguage: "Spanish" }); await record(); await text("Gemini saw"); await p.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent === "That is right" && !x.disabled)); await click("That is right"); await text("Girar la carga"); await text("Blocked: 5 clashing"); console.log("signal replaced, earlier approvals cancelled");
const replaced = looks; confusable = true;
await click("Add or replace a signal"); await record(); await text("Gemini saw"); await p.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent === "That is right" && !x.disabled)); await click("That is right");
await p.waitForFunction(() => !/Blocked: (5 clashing|comparing)/.test(document.querySelector(".job")!.textContent!)); console.log("new clips compared again:", replaced - before, "then", looks - replaced, "calls;", await p.$eval(".job", (e) => e.textContent));
console.log("job:", await p.$eval(".job", (e) => e.textContent), "| clip sizes:", sent, [...types], "| errors:", errors);
await b.close();
