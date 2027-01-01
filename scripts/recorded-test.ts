/**
 * Walks the steps that use Gemini's recorded answers, against a server with no key, so nothing can be charged.
 * Only the status is stubbed. Anything that asks for a live answer must be refused politely and keep what was there.
 */
import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const p = await b.newPage(), errors: string[] = [], out = process.argv[3];
await p.setViewport({ width: 1440, height: 720 });
p.on("pageerror", (e) => errors.push(String(e)));
await p.setRequestInterception(true);
p.on("request", (r) => r.url().endsWith("/api/status") ? void r.respond({ contentType: "application/json", body: '{"gemini":true,"model":"stub"}' }) : void r.continue());
const click = (t: string) => p.evaluate((t) => { const e = [...document.querySelectorAll("button,label,nav a,summary")].find((x) => x.textContent!.includes(t) && !(x as HTMLButtonElement).disabled) as HTMLElement | undefined; if (!e) throw new Error("no " + t); e.click(); }, t);
const text = (s: string) => p.waitForFunction((s) => document.body.textContent!.includes(s), { timeout: 15000 }, s);
const shot = async (n: string) => { if (out) await p.screenshot({ path: `${out}/${n}.png` }); };
const title = () => p.$eval("main h1", (e) => e.textContent), job = () => p.$eval(".job", (e) => e.textContent);

await p.goto(`${process.argv[2]!}#/clashes`, { waitUntil: "networkidle0" });
await p.waitForFunction(() => !document.querySelector(".looks progress")); await click("comparisons"); await text("recorded 1 January 2027"); await shot("recorded-clashes");
console.log("rules:", await title(), "|", await job());
await click("1Crews"); await click("Read clips with Gemini"); await text("Gemini’s readings, recorded 1 January 2027"); await shot("recorded-crews");
await click("Read them live"); await text("This server has no Gemini key yet"); console.log("live refused:", await p.$eval(".headline [role=status]", (e) => e.textContent));
await text("Gemini’s readings, recorded 1 January 2027");
await click("2Clashes"); await p.waitForFunction(() => !document.querySelector(".looks progress")); await shot("recorded-read"); console.log("as Gemini read the clips:", await title());
await click("3Agree"); await p.waitForFunction(() => [...document.querySelectorAll<HTMLInputElement>(".approve input")].every((x) => !x.disabled)); console.log("agree:", await title(), "|", await job());

await click("1Crews"); await p.evaluate(() => ([...document.querySelectorAll("button")].filter((x) => x.textContent === "Read a chart")[1] as HTMLElement).click());
await click("Try a sample chart"); await text("10 signals found"); await shot("chart");
console.log("chart offers:", await p.$eval(".found ~ .row .primary", (e) => e.textContent));
await p.select(".found li:first-child select", "attention"); await click("Use 10 of 10 signals");
await click("2Clashes"); await p.waitForFunction(() => !document.querySelector(".looks progress")); console.log("with the chart:", await title(), "|", await p.$eval(".decision .note", (e) => e.textContent)); await shot("chart-clashes");
await click("3Agree"); await new Promise((r) => setTimeout(r, 500)); console.log("agree with the chart:", await title(), "|", await p.$eval(".decision .note", (e) => e.textContent)); await shot("chart-agree");

await p.evaluate(() => { location.hash = "/try"; }); await text("Use a ready clip"); await click("Use a ready clip"); await text("recorded 1 January 2027"); await shot("try"); console.log("your stop:", await title());
console.log("errors:", errors);
await b.close();
