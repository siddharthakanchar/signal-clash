/** Walks every page on a laptop and a phone, saves pictures, and answers every reading question. Gemini is stubbed, so it costs nothing. */
import puppeteer from "puppeteer-core";
const url = process.argv[2]!, out = process.argv[3]!;
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
for (const [name, width, height] of [["laptop", 1440, 720], ["phone", 390, 844]] as const) {
  const p = await b.newPage(), errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e))); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.setViewport({ width, height });
  await p.setRequestInterception(true);
  p.on("request", (r) => {
    const json = (body: unknown) => void r.respond({ contentType: "application/json", body: JSON.stringify(body) });
    if (r.url().endsWith("/api/status")) return json({ gemini: true, model: "stub" });
    if (r.url().endsWith("/api/look")) return json({ confusable: false, reason: "The hands differ." });
    void r.continue();
  });
  const click = (t: string) => p.evaluate((t) => { const e = [...document.querySelectorAll("button,label,nav a,summary")].find((x) => x.textContent!.includes(t)) as HTMLElement | undefined; if (!e) throw new Error("no " + t); e.click(); }, t);
  let n = 0;
  const shot = async (page: string, fullPage = true) => {
    await wait(500);
    await p.screenshot({ path: `${out}/${name}-${++n}-${page}.png`, fullPage });
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 0) console.log(`${name} ${page} is ${wide}px too wide`);
  };
  await p.goto(url, { waitUntil: "networkidle0" });
  await shot("landing-fold", false); await shot("landing");
  await click("Dark"); await shot("landing-dark"); await p.reload({ waitUntil: "networkidle0" });
  if (await p.evaluate(() => document.documentElement.dataset.theme) !== "dark") throw new Error("dark mode was forgotten");
  if (process.argv[4] !== "dark") await click("Light");
  await p.evaluate(() => (document.querySelector('a[href="#/clashes"]') as HTMLElement).click());
  await p.waitForFunction(() => !document.querySelector(".looks progress"));
  await shot("clashes-fold", false); await click("comparisons"); await shot("clashes-open");
  await click("3Agree"); await p.waitForFunction(() => !document.querySelector(".looks progress")); await shot("agree-fold", false); await shot("agree");
  await click("US crane crew approves"); await click("European crew approves"); await click("Check the workers"); await shot("check");
  if (name === "phone") { await click("On camera"); await p.evaluate(() => ([...document.querySelectorAll(".switch button")][1] as HTMLElement).click()); await shot("check-camera"); }
  for (const crew of ["US crane crew", "European crew"]) { await click(crew); for (let i = 0; i < 80; i++) {
    const more = await p.evaluate((i) => { const a = [...document.querySelectorAll<HTMLElement>(".answers button")]; a[i % a.length || 0]?.click(); return a.length; }, i * 5 + Math.floor(i / 4)); await wait(15); if (!more) break; } }
  await shot("check-read");
  await click("1Crews"); await shot("crews");
  await p.evaluate(() => { location.hash = "/agree"; }); await wait(300); if (name === "laptop") await p.pdf({ path: `${out}/print.pdf`, format: "A4" }); await p.goBack(); await wait(200);
  console.log(name, "| job:", await p.$eval(".job", (e) => e.textContent), "| back goes to:", await p.evaluate(() => location.hash), "| errors:", errors);
  await p.close();
}
await b.close();
