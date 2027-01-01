import { useState } from "react";
import { COMMANDS, LABEL, type Command, type Crew, type Signal } from "../core/types.ts";
import type { Look } from "../figure/figure.ts";
import * as api from "./api.ts";
import { onDay } from "./words.ts";
import { Worker } from "./Worker.tsx";

const TYPES = "application/pdf,image/png,image/jpeg,image/webp";

/** Reads a crew's printed chart. A person confirms every meaning before it replaces the crew's signals. */
export function Chart({ crew, look, sample, close, save }: { crew: Crew; look: Look; sample: string; close: () => void; save: (signals: Signal[]) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [chart, setChart] = useState<api.Chart>(), [meant, setMeant] = useState<(Command | "")[]>([]);
  const take = async (blob: Blob) => {
    setError(""); setChart(undefined);
    if (blob.size > 7_000_000) return setError("That file is too big. Send a chart under 7 MB.");
    setBusy(true);
    try {
      const c = await api.chart(await api.toClip(blob));
      if (!c.signals.length) throw new Error("No hand signals were found on that page.");
      setChart(c); setMeant(c.signals.map((s) => (s.command === "none-of-these" ? "" : s.command)));
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const used = meant.filter(Boolean), twice = used.find((c, i) => used.indexOf(c) !== i);
  const use = () => save(chart!.signals.flatMap((s, i): Signal[] => (meant[i] ? [{ id: `${crew.id}-${meant[i]}`, command: meant[i], words: s.words, movement: s.movement, quote: s.quote || undefined }] : [])));
  return (
    <div className="add">
      {!chart && <><p>Gemini reads the chart. You confirm what each signal means.</p>
        <div className="row">
          <label className="file">Choose a PDF or photo<input type="file" disabled={busy} accept={TYPES} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void take(f); }} /></label>
          <button disabled={busy} onClick={async () => take(await fetch(sample).then((r) => r.blob()))}>Try a sample chart</button>
          <button onClick={close}>Cancel</button></div>
        <small>The file goes to Google Gemini and is not stored by this app.</small></>}
      {busy && <p role="status">Gemini is reading the chart. This can take 20 seconds.</p>}{error && <p role="alert">{error}</p>}
      {chart && <>
        <h3>{chart.signals.length} signals found</h3>
        {chart.unreadable.length > 0 && <p role="alert">Not readable, so left out: {chart.unreadable.join(", ")}.</p>}
        <ul className="found">{chart.signals.map((s, i) => <li key={i}>
          <Worker movement={s.movement} look={look} label={s.words} />
          <label><b>{s.words}{s.english.toLowerCase() !== s.words.toLowerCase() && ` (${s.english})`}</b>
            <select value={meant[i]} onChange={(e) => setMeant(meant.map((m, j) => (j === i ? (e.target.value as Command | "") : m)))}><option value="">Leave out</option>{COMMANDS.map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}</select></label>
        </li>)}</ul>
        {twice && <p role="alert">Two signals mean “{LABEL[twice as Command].toLowerCase()}”. Change one, or leave it out.</p>}
        <div className="row"><button className="primary" disabled={!used.length || !!twice} onClick={use}>Use {used.length} of {chart.signals.length} signals</button><button onClick={close}>Cancel</button></div>
        <small>These replace every signal of {crew.name}.{chart.recorded && ` Gemini’s answer, recorded ${onDay(chart.recorded)}.`}</small></>}
    </div>
  );
}
