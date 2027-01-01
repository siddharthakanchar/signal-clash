import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const p = await b.newPage(), errors: string[] = [];
p.on("pageerror", (e) => errors.push(String(e))); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await p.setViewport({ width: 1280, height: 860 });
const url = process.argv[2]!, out = process.argv[3]!;
const click = (t: string) => p.evaluate((t) => { const e = [...document.querySelectorAll("button,label")].find((x) => x.textContent!.includes(t)) as HTMLElement | undefined; if (!e) throw new Error("no " + t); e.click(); }, t);
await p.goto(url, { waitUntil: "networkidle0" });
await p.screenshot({ path: `${out}/1.png`, fullPage: true });
await click("3Agree"); await new Promise((r) => setTimeout(r, 400)); await p.screenshot({ path: `${out}/2.png`, fullPage: true });
await click("North Quay approves"); await click("Delta Ramp approves"); await click("Check the workers"); await new Promise((r) => setTimeout(r, 400)); await p.screenshot({ path: `${out}/3.png` });
// Answer every reading question for both crews, trying each option.
for (const crew of ["North Quay", "Delta Ramp"]) { await click(crew); for (let i = 0; i < 80; i++) {
  const more = await p.evaluate((i) => { const a = [...document.querySelectorAll<HTMLElement>(".answers button")]; a[i % a.length || 0]?.click(); return a.length; }, i * 5 + Math.floor(i / 4)); await new Promise((r) => setTimeout(r, 15)); if (!more) break; } }
console.log("job:", await p.$eval(".job", (e) => e.textContent));
await click("1Crews"); await new Promise((r) => setTimeout(r, 500)); await p.screenshot({ path: `${out}/4.png`, fullPage: true });
await p.setViewport({ width: 390, height: 844 }); await click("2Clashes"); await new Promise((r) => setTimeout(r, 400)); await p.screenshot({ path: `${out}/5.png`, fullPage: true });
console.log("overflow:", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), "errors:", errors);
await b.close();
