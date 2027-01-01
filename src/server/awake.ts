/**
 * Render's free plan puts a service to sleep after 15 minutes without a visit, and the next visitor waits about a minute.
 * So the app visits its own public address every 5 minutes while the hackathon is being judged, then stops.
 * Render sets RENDER_EXTERNAL_URL; anywhere else this does nothing. The status page never calls Gemini.
 */
const UNTIL = Date.parse("2027-01-18T00:00:00Z");

export function keepAwake(url = process.env.RENDER_EXTERNAL_URL, every = 300_000, until = UNTIL): void {
  if (!url) return;
  const timer = setInterval(async () => {
    if (Date.now() > until) return clearInterval(timer);
    try {
      const r = await fetch(`${url}/api/status`, { signal: AbortSignal.timeout(30_000) });
      await r.arrayBuffer();
      if (!r.ok) console.error("keep awake: status", r.status);
    } catch (e) {
      console.error("keep awake:", e instanceof Error ? e.message : e);
    }
  }, every);
}
