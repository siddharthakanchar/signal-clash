import { useEffect, useRef, useState } from "react";
import type { Movement } from "../core/types.ts";
import { drawWorker, type Ctx, type Look } from "../figure/figure.ts";
import { describe } from "./words.ts";

export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A live drawing of one movement. It is drawn no larger than it is shown, and only moves while it is on screen. */
export function Worker({ movement, look, label }: { movement: Movement; look: Look; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(!calm);
  useEffect(() => {
    const canvas = ref.current!, c = canvas.getContext("2d")!;
    let frame = 0;
    const draw = (ms: number) => {
      c.clearRect(0, 0, canvas.width, canvas.height);
      drawWorker(c as unknown as Ctx, canvas.width, canvas.height, movement, look, ms / 1000, 1.3);
    };
    const loop = (ms: number) => { draw(ms); frame = requestAnimationFrame(loop); };
    const fit = () => {
      const size = Math.min(560, Math.round(Math.min(canvas.clientWidth, canvas.clientHeight) * Math.min(devicePixelRatio, 2)));
      if (size > 0 && size !== canvas.width) canvas.width = canvas.height = size;
    };
    fit();
    draw(300);
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame);
      if (!e!.isIntersecting) return;
      fit();
      if (playing) frame = requestAnimationFrame(loop); else draw(300);
    });
    seen.observe(canvas);
    return () => { seen.disconnect(); cancelAnimationFrame(frame); };
  }, [movement, look, playing]);
  const canvas = <canvas ref={ref} width={560} height={560} role="img" aria-label={`${label}. ${describe(movement)}.`} />;
  return calm ? <span className="worker">{canvas}<button onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button></span> : canvas;
}
