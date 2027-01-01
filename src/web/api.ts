import type { Command, Movement } from "../core/types.ts";
export type Clip = { data: string; mimeType: string };
export type Reading = { usable: boolean; problem: string; description: string; movement: Movement; spokenWords: string; spokenLanguage: string };

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "The server did not answer." }));
  if (!r.ok) throw new Error(j.error ?? "Something went wrong.");
  return j as T;
}
export const read = (clip: Clip) => post<Reading>("/api/read", { clip });
export const meaning = (words: string) => post<{ command: Command | "none-of-these"; english: string }>("/api/meaning", { words });
export const look = (a: Clip, b: Clip) => post<{ confusable: boolean; reason: string }>("/api/look", { a, b });
export const status = () => fetch("/api/status").then((r) => r.json() as Promise<{ gemini: boolean; model: string }>).catch(() => ({ gemini: false, model: "" }));

export async function toClip(blob: Blob): Promise<Clip> {
  const url = await new Promise<string>((ok, bad) => { const f = new FileReader(); f.onload = () => ok(f.result as string); f.onerror = () => bad(f.error); f.readAsDataURL(blob); });
  return { data: url.slice(url.indexOf(",") + 1), mimeType: blob.type.split(";")[0] || "video/mp4" };
}
export const fetchClip = (url: string) => fetch(url).then((r) => r.blob()).then(toClip);
