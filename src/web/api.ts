import type { Command, Doubt, Movement } from "../core/types.ts";
export type Clip = { data: string; mimeType: string };
export type Reading = { usable: boolean; problem: string; description: string; movement: Movement; spokenWords: string; spokenLanguage: string;
  doubt?: Doubt; votes?: { agreed: number; of: number };
  /** The day a stored answer was made. Missing when Gemini read the clip just now. */
  recorded?: string };

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "The server did not answer." }));
  if (!r.ok) throw new Error(j.error ?? "Something went wrong.");
  return j as T;
}
export const read = (clip: Clip, live = false) => post<Reading>("/api/read", live ? { clip, live } : { clip });
export const meaning = (words: string) => post<{ command: Command | "none-of-these"; english: string }>("/api/meaning", { words });
export const look = (a: Clip, b: Clip, live = false) => post<{ confusable: boolean; reason: string; recorded?: string }>("/api/look", live ? { a, b, live } : { a, b });
/** Asks a few times, because one missed answer would switch Gemini off for the whole visit. */
export async function status(tries = 4): Promise<{ gemini: boolean }> {
  try { const r = await fetch("/api/status"); if (r.ok) return await r.json(); } catch { /* try again */ }
  if (tries <= 1) return { gemini: false };
  await new Promise((ok) => setTimeout(ok, 2000));
  return status(tries - 1);
}

export async function toClip(blob: Blob): Promise<Clip> {
  const url = await new Promise<string>((ok, bad) => { const f = new FileReader(); f.onload = () => ok(f.result as string); f.onerror = () => bad(f.error); f.readAsDataURL(blob); });
  return { data: url.slice(url.indexOf(",") + 1), mimeType: blob.type.split(";")[0] || "video/mp4" };
}
export const fetchClip = (url: string) => fetch(url).then((r) => r.blob()).then(toClip);

export type Chart = { title: string; signals: { words: string; english: string; command: Command | "none-of-these"; quote: string; description: string; movement: Movement }[]; unreadable: string[]; recorded?: string };
export const chart = (page: Clip) => post<Chart>("/api/chart", { page });
