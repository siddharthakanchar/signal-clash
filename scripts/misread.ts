/** How many planted clashes survive if the movement reader gets some attributes wrong? Uses made-up errors, not Gemini. */
import { compareCrews } from "../src/core/compare.ts";
import { DELTA, NORTH, PLANTED } from "../src/core/samples.ts";
import { ARMS, ELBOWS, HANDS, MOTIONS, PALMS, POSITIONS, type Crew, type Movement } from "../src/core/types.ts";
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const all = { arms: ARMS, position: POSITIONS, elbow: ELBOWS, palm: PALMS, hand: HANDS, motion: MOTIONS };
const noisy = (c: Crew, rate: number): Crew => ({ ...c, signals: c.signals.map((s) => { const m = { ...s.movement } as Record<string, string>; for (const [k, v] of Object.entries(all)) if (rnd() < rate) m[k] = v[Math.floor(rnd() * v.length)]!; return { ...s, movement: m as Movement }; }) });
for (const rate of [0.02, 0.05, 0.1, 0.2]) { let hit = 0, listed = 0, wrong = 0; const n = 2000;
  for (let i = 0; i < n; i++) { const r = compareCrews(noisy(NORTH, rate), noisy(DELTA, rate)); const has = (ps: typeof r.clashes, c: string[]) => ps.some((p) => p.a.command === c[0] && p.b.command === c[1]);
    for (const c of PLANTED.clashes) { if (has(r.clashes, c)) hit++; else if (has(r.alike, c)) listed++; } wrong += r.clashes.filter((p) => !PLANTED.clashes.some((c) => c[0] === p.a.command && c[1] === p.b.command)).length; }
  console.log(`${rate * 100}% of attributes misread: ${(hit / n).toFixed(2)} of 5 flagged, ${(listed / n).toFixed(2)} sent to second look, ${(5 - (hit + listed) / n).toFixed(2)} lost, ${(wrong / n).toFixed(2)} false alarms`); }
