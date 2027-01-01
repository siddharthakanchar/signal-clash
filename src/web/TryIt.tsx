import { useState } from "react";
import { readBy } from "../core/compare.ts";
import { EU, OSHA } from "../core/standards.ts";
import { LABEL, type Command, type Crew, type Movement } from "../core/types.ts";
import { onDay } from "./words.ts";
import { Recorder } from "./Recorder.tsx";
import { ThemeSwitch } from "./Theme.tsx";
import * as api from "./api.ts";

const READY = OSHA.signals.find((s) => s.command === "stop")!.clip!;
const ROWS: [keyof Movement, string][] = [["arms", "Arms"], ["side", "Side"], ["position", "Position"], ["elbow", "Elbow"], ["palm", "Palm"], ["hand", "Hand"], ["motion", "Motion"]];
const HALT: Command[] = ["stop", "emergency-stop"];

/** One signal from the visitor, and what two crews would take it to mean. */
export function TryIt({ gemini }: { gemini: boolean | undefined }) {
  const [camera, setCamera] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [took, setTook] = useState<{ url: string; clip: api.Clip; reading: api.Reading }>();
  const take = async (blob: Blob, live = false) => {
    setCamera(false); setError(""); setTook(undefined); setBusy(true);
    try {
      const clip = await api.toClip(blob), reading = await api.read(clip, live);
      if (!reading.usable) throw new Error(reading.problem || "No clear signal in that clip. Stand back and try again.");
      setTook({ url: URL.createObjectURL(blob), clip, reading });
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const ready = () => fetch(READY).then((r) => r.blob());
  const m = took?.reading.movement;
  const reads = m && ([["green", "US crane crew", OSHA], ["teal", "European crew", EU]] as [string, string, Crew][]).map(([tone, name, crew]) => ({ tone, name, as: readBy(crew, m)[0]?.signal.command }));
  const wrong = reads?.find((r) => r.as && !HALT.includes(r.as)), lost = reads?.filter((r) => !r.as) ?? [];
  const title = !reads ? "Show us your stop." : wrong ? `To a ${wrong.name}, your stop means “${LABEL[wrong.as!].toLowerCase()}”.`
    : lost.length === 2 ? "Neither crew knows your stop." : lost.length ? `A ${lost[0]!.name} does not know your stop.` : "Both crews read it as a stop.";
  return (
    <div className="with-action">
      <header><a className="brand" href="#/">Signal Clash</a><ThemeSwitch /><a className="button to-tool" href="#/clashes">Open the tool</a></header>
      <main>
        <div className="headline"><h1 tabIndex={-1} aria-live="polite">{title}</h1><p>{reads ? "Compared with the published US and European crane signals." : "See what a US and a European crane crew would take it to mean."}</p></div>
        {reads && took && <>
          <section className="reads">{reads.map((r) => <div key={r.name} className={r.tone}><span>{r.name} reads</span><strong className={r.as && !HALT.includes(r.as) ? "critical" : ""}>{r.as ? LABEL[r.as] : "Nothing it knows"}</strong></div>)}</section>
          <section className="reading">
            <video src={took.url} autoPlay muted loop playsInline controls aria-label="The clip Gemini read" />
            <div><h2>What Gemini saw</h2><p>{took.reading.description}</p>
              <dl>{ROWS.map(([k, label]) => <div key={k} style={{ display: "contents" }}><dt>{label}</dt><dd>{took.reading.movement[k].replaceAll("-", " ")}</dd></div>)}</dl>
              <p><small>{took.reading.votes && `${took.reading.votes.agreed} of ${took.reading.votes.of} readings agree on every detail. `}{took.reading.recorded && `Gemini’s answer, recorded ${onDay(took.reading.recorded)}. `}Gemini was not told what it means.</small></p>
              {took.reading.recorded && <button onClick={async () => take(await fetch(took.url).then((r) => r.blob()), true)}>Read it live</button>}</div>
          </section></>}
        {camera ? <Recorder audio={false} onClip={take} onClose={() => setCamera(false)} /> : <div className="row">
          <button className={took ? "" : "primary"} disabled={busy || !gemini} onClick={() => setCamera(true)}>{took ? "Try another signal" : "Use the camera"}</button>
          <label className="file">Upload a clip<input type="file" disabled={busy || !gemini} accept="video/mp4,video/webm,video/quicktime" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void take(f); }} /></label>
          {!took && <button disabled={busy} onClick={async () => take(await ready())}>Use a ready clip</button>}
          {took && <a className="button primary" href="#/clashes">See every clash</a>}</div>}
        {busy && <p role="status">Gemini is reading the movement…</p>}{error && <p role="alert">{error}</p>}
        {gemini === false && <p role="status">Gemini is not connected on this server, so new clips cannot be read.</p>}
        {!took && <small>The clip goes to Google Gemini and is not stored by this app. Film only people who agree.</small>}
      </main>
    </div>
  );
}
