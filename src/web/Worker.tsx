import { useEffect, useRef } from "react";
import type { Movement } from "../core/types.ts";
import { drawWorker, type Ctx, type Look } from "../figure/figure.ts";

/** A live drawing of one movement. */
export function Worker({ movement, look, label }: { movement: Movement; look: Look; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, c = canvas.getContext("2d")!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const draw = (ms: number) => {
      c.clearRect(0, 0, canvas.width, canvas.height);
      drawWorker(c as unknown as Ctx, canvas.width, canvas.height, movement, look, ms / 1000, calm ? 4 : 1.3);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [movement, look]);
  return <canvas ref={ref} width={480} height={560} role="img" aria-label={label} />;
}
