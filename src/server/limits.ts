/** Keeps one visitor, or a busy day, from using up the Gemini key. Counts live in memory, so a restart resets them. */
export function createLimits(perVisitor: number, perDay: number, now: () => number = Date.now) {
  const visitors = new Map<string, number[]>();
  let day = "", used = 0;
  return {
    /** Null if the calls may go ahead (and are then counted), or the reason to refuse. */
    take(visitor: string, calls: number): string | null {
      const t = now(), today = new Date(t).toISOString().slice(0, 10);
      if (today !== day) { day = today; used = 0; visitors.clear(); }
      if (used + calls > perDay) return "Today's Gemini limit for this demo is used up. It resets at midnight UTC. The sample crews still work.";
      const recent = (visitors.get(visitor) ?? []).filter((x) => t - x < 600_000);
      if (recent.length + calls > perVisitor) return "Too many requests from you. Wait a few minutes.";
      visitors.set(visitor, [...recent, ...Array<number>(calls).fill(t)]);
      used += calls;
      return null;
    },
  };
}
