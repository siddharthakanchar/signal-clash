/** Draws the two sample charts from the official wording, so visitors can try the chart import. */
import { createCanvas, PDFDocument } from "@napi-rs/canvas";
import { mkdirSync, writeFileSync } from "node:fs";
import { EU, OSHA } from "../src/core/standards.ts";
import type { Crew } from "../src/core/types.ts";

const W = 1240, H = 1440;
type Pen = { fillStyle: unknown; font: string; fillRect(x: number, y: number, w: number, h: number): void; fillText(t: string, x: number, y: number): void; measureText(t: string): { width: number } };
function draw(c: Pen, title: string, crew: Crew, credit: string) {
  c.fillStyle = "#fff"; c.fillRect(0, 0, W, H); c.fillStyle = "#111";
  c.font = "bold 40px sans-serif"; c.fillText(title, 50, 70);
  let y = 130;
  const text = (words: string, size: number) => {
    c.font = `${size}px sans-serif`;
    let line = "";
    for (const w of words.split(" ")) { if (c.measureText(line + w).width > W - 120) { c.fillText(line, 50, y); y += size + 6; line = ""; } line += `${w} `; }
    c.fillText(line, 50, y);
  };
  for (const s of crew.signals) { c.font = "bold 26px sans-serif"; c.fillText(s.words.toUpperCase(), 50, y); y += 34; text(s.quote!, 22); y += 58; }
  text(credit, 17);
}
mkdirSync("public/charts", { recursive: true });
const pdf = new PDFDocument();
draw(pdf.beginPage(W, H) as unknown as Pen, "Crane hand signals", OSHA, `Selected signals, wording from ${OSHA.source!.title}. ${OSHA.source!.url}`);
pdf.endPage();
writeFileSync("public/charts/us-crane-signals.pdf", pdf.close());
const page = createCanvas(W, H);
draw(page.getContext("2d") as unknown as Pen, "Hand signals on this site", EU, `Selected signals, wording from ${EU.source!.title}. Contains public sector information licensed under the Open Government Licence v3.0. ${EU.source!.url}`);
writeFileSync("public/charts/european-signals.png", page.toBuffer("image/png"));
