import { createCanvas } from "@napi-rs/canvas";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { DELTA, NORTH } from "../src/core/samples.ts";
import { EU, OSHA } from "../src/core/standards.ts";
import { drawWorker, LOOK_DELTA, LOOK_NORTH, type Ctx } from "../src/figure/figure.ts";

const W = 480, H = 560, FPS = 15, SECONDS = 3.3;
mkdirSync("public/clips", { recursive: true });
// Name crews as arguments to draw only those, so clips that Gemini has already read stay byte for byte the same.
const wanted = process.argv.slice(3);
const jobs = [NORTH, DELTA, OSHA, EU].filter((c) => !wanted.length || wanted.includes(c.id)).flatMap((crew) => crew.signals.map((s) => ({ s, look: crew === NORTH || crew === OSHA ? LOOK_NORTH : LOOK_DELTA })));
const sheet = createCanvas(6 * 160, Math.ceil(jobs.length / 6) * 187), sc = sheet.getContext("2d");

async function make({ s, look }: (typeof jobs)[number], i: number) {
  const canvas = createCanvas(W, H), c = canvas.getContext("2d");
  const ff = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", `${FPS}`, "-i", "-",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26", "-movflags", "+faststart", `public/clips/${s.id}.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise<void>((ok, bad) => ff.on("close", (code) => (code ? bad(new Error(`ffmpeg ${code}`)) : ok())));
  for (let f = 0; f < FPS * SECONDS; f++) {
    drawWorker(c as unknown as Ctx, W, H, s.movement, { ...look, sky: "#dfe6ea", ground: "#9aa3a8" }, f / FPS);
    if (f === (i % 2 ? 4 : 12)) sc.drawImage(canvas, (i % 6) * 160, Math.floor(i / 6) * 187, 160, 187);
    ff.stdin.write(Buffer.from(c.getImageData(0, 0, W, H).data));
  }
  ff.stdin.end();
  await done;
}
for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map((j, k) => make(j, i + k)));
writeFileSync(process.argv[2] ?? "/tmp/clips.png", sheet.toBuffer("image/png"));
console.log(`${jobs.length} clips`);
