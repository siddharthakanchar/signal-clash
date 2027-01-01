import { useEffect, useMemo, useState } from "react";
import { agree, checksFor, type Choice } from "../core/agree.ts";
import { CLASH, compareCrews, pairId, signalDistance, type Pair } from "../core/compare.ts";
import { DELTA, NORTH } from "../core/samples.ts";
import { COMMANDS, LABEL, type Command, type Crew, type Signal } from "../core/types.ts";
import { LOOK_DELTA, LOOK_NORTH } from "../figure/figure.ts";
import * as api from "./api.ts";
import { Recorder } from "./Recorder.tsx";
import { Worker } from "./Worker.tsx";

const STEPS = ["Crews", "Clashes", "Agree", "Check"] as const;
type Step = (typeof STEPS)[number];
type Passed = Record<string, { watch: boolean; show: boolean }>;
const lookOf = (crew: Crew) => (crew.id === "north" ? LOOK_NORTH : LOOK_DELTA);

export function App() {
  const [step, setStep] = useState<Step>("Clashes");
  const [north, setNorth] = useState(NORTH);
  const [delta, setDelta] = useState(DELTA);
  const [source, setSource] = useState<"script" | "gemini">("script");
  const [confirmed, setConfirmed] = useState<ReadonlySet<string>>(new Set());
  const [gemini, setGemini] = useState(false);
  const [approved, setApproved] = useState<{ north: boolean; delta: boolean }>({ north: false, delta: false });
  const [passed, setPassed] = useState<Passed>({});
  useEffect(() => void api.status().then((s) => setGemini(s.gemini)), []);

  const result = useMemo(() => compareCrews(north, delta, confirmed), [north, delta, confirmed]);
  const agreement = useMemo(() => agree(north, delta, confirmed), [north, delta, confirmed]);
  // Any change to the signals makes earlier approvals and checks worthless.
  const change = (id: string, next: (c: Crew) => Crew) => {
    (id === "north" ? setNorth : setDelta)(next);
    setApproved({ north: false, delta: false });
    setPassed({});
  };

  const ready = approved.north && approved.delta;
  const done = (crew: Crew, kind: "watch" | "show") => !!agreement && checksFor(crew, agreement).every((c) => passed[`${crew.id}:${c.command}`]?.[kind]);
  const watched = ready && done(north, "watch") && done(delta, "watch");
  const shown = watched && done(north, "show") && done(delta, "show");
  const job = shown ? "Cleared to start" : watched ? "Blocked: camera checks left" : ready ? "Blocked: workers not checked" : result.clashes.length ? `Blocked: ${result.clashes.length} clashing signals` : "Blocked: no agreed set";

  return (
    <>
      <header>
        <h1>Signal Clash</h1>
        <nav aria-label="Steps">{STEPS.map((s, i) => (
          <button key={s} aria-current={s === step ? "step" : undefined} onClick={() => setStep(s)}><i>{i + 1}</i>{s}</button>
        ))}</nav>
        <output className={shown ? "job clear" : "job"}>{job}</output>
      </header>
      <main>
        {step === "Crews" && <Crews crews={[north, delta]} change={change} gemini={gemini} source={source} setSource={setSource} next={() => setStep("Clashes")} />}
        {step === "Clashes" && <Clashes north={north} delta={delta} result={result} gemini={gemini} confirm={(id) => { setConfirmed((s) => new Set([...s, id])); setApproved({ north: false, delta: false }); setPassed({}); }} next={() => setStep("Agree")} />}
        {step === "Agree" && <Agree north={north} delta={delta} agreement={agreement} approved={approved} setApproved={setApproved} next={() => setStep("Check")} />}
        {step === "Check" && (ready && agreement
          ? <Check crews={[north, delta]} checks={(c) => checksFor(c, agreement)} all={agreement.choices} passed={passed} gemini={gemini}
              pass={(key, kind, ok) => setPassed((p) => ({ ...p, [key]: { ...(p[key] ?? { watch: false, show: false }), [kind]: ok } }))} />
          : <section className="empty"><h2>Both crews must approve one shared set first</h2><button className="primary" onClick={() => setStep("Agree")}>Go to the shared set</button></section>)}
      </main>
    </>
  );
}

/* ---------- Clashes ---------- */

const OUTCOME: Partial<Record<Command, string>> = {
  stop: "stops", "emergency-stop": "stops everything", raise: "raises the load", lower: "lowers the load", "move-left": "moves left", "move-right": "moves right",
  "come-closer": "comes closer", "move-away": "backs away", "slow-down": "slows down", attention: "waits and watches", rotate: "turns the load", "secure-load": "secures the load", finished: "treats the job as finished",
};

function Clashes({ north, delta, result, gemini, confirm, next }: { north: Crew; delta: Crew; result: ReturnType<typeof compareCrews>; gemini: boolean; confirm: (id: string) => void; next: () => void }) {
  const [at, setAt] = useState(0);
  const pair = result.clashes[Math.min(at, result.clashes.length - 1)];
  if (!pair) return <section className="empty"><h2>No clashing signals found between these two crews</h2><p>{result.alike.length} pairs still look alike. Both crews should agree one shared set before they start.</p><button className="primary" onClick={next}>Agree one set</button></section>;
  return (
    <>
      <section className="stage" aria-live="polite">
        <Side crew={north} signal={pair.a} sees={pair.b} other={delta} />
        <Side crew={delta} signal={pair.b} sees={pair.a} other={north} />
        <p className="verdict"><b>Same movement.</b> {delta.name} signals “{LABEL[pair.b.command].toLowerCase()}” and {north.name} {OUTCOME[pair.a.command]}.</p>
      </section>
      <div className="cols">
        <section>
          <h2>{result.clashes.length} clashes to settle</h2>
          <ol className="list">{result.clashes.map((p, i) => (
            <li key={pairId(p)}><button aria-pressed={p === pair} onClick={() => setAt(i)}>
              <span className={`tag ${p.severity}`}>{p.severity}</span><span>{LABEL[p.a.command]}</span><em>or</em><span>{LABEL[p.b.command]}?</span>
            </button></li>
          ))}</ol>
          <button className="primary" onClick={next}>Agree one set</button>
        </section>
        <section>
          <h2>Also worth knowing</h2>
          {[...result.missingInA.map((s) => [north, s] as const), ...result.missingInB.map((s) => [delta, s] as const)].map(([c, s]) => (
            <p key={c.id + s.id}><b>{c.name}</b> has no signal for “{LABEL[s.command].toLowerCase()}”.</p>
          ))}
          <p>{result.alike.length} pairs look alike but differ in one clear way.</p>
          <ul className="alike">{result.alike.slice(0, 5).map((p) => <Alike key={pairId(p)} pair={p} gemini={gemini} confirm={confirm} />)}</ul>
        </section>
      </div>
    </>
  );
}

function Side({ crew, signal, sees, other }: { crew: Crew; signal: Signal; sees: Signal; other: Crew }) {
  return (
    <figure className={crew.id}>
      <Worker movement={signal.movement} look={lookOf(crew)} label={`${crew.name} signal for ${LABEL[signal.command]}`} />
      <figcaption><span>{crew.name}</span><strong>{LABEL[signal.command]}</strong>{signal.words !== LABEL[signal.command] && <q lang={crew.language === "Spanish" ? "es" : undefined}>{signal.words}</q>}</figcaption>
      <span className="sr">{other.name} uses it for {LABEL[sees.command]}</span>
    </figure>
  );
}

function Alike({ pair, gemini, confirm }: { pair: Pair; gemini: boolean; confirm: (id: string) => void }) {
  const [note, setNote] = useState("");
  const check = async () => {
    setNote("Gemini is comparing the two clips…");
    try {
      const [a, b] = await Promise.all([api.fetchClip(pair.a.clip!), api.fetchClip(pair.b.clip!)]);
      const r = await api.look(a, b);
      if (r.confusable) confirm(pairId(pair)); else setNote(`Distinct enough. ${r.reason}`);
    } catch (e) { setNote((e as Error).message); }
  };
  return <li><span>{LABEL[pair.a.command]} / {LABEL[pair.b.command]}</span>{gemini && pair.a.clip && pair.b.clip && !note && <button onClick={check}>Take a second look</button>}{note && <small>{note}</small>}</li>;
}

/* ---------- Crews ---------- */

function Crews({ crews, change, gemini, source, setSource, next }: { crews: Crew[]; change: (id: string, next: (c: Crew) => Crew) => void; gemini: boolean; source: string; setSource: (s: "gemini") => void; next: () => void }) {
  const [progress, setProgress] = useState("");
  const readAll = async () => {
    const jobs = crews.flatMap((c) => c.signals.filter((s) => s.clip).map((s) => ({ c, s })));
    let n = 0, failed = 0;
    const queue = [...jobs];
    setProgress(`Gemini is reading clip 1 of ${jobs.length}`);
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) {
        const { c, s } = j;
        try {
          const r = await api.read(await api.fetchClip(s.clip!));
          if (!r.usable) throw new Error(r.problem);
          change(c.id, (x) => ({ ...x, signals: x.signals.map((t) => (t.id === s.id ? { ...t, movement: r.movement } : t)) }));
        } catch { failed++; }
        setProgress(`Gemini has read ${++n} of ${jobs.length} clips`);
      }
    }));
    setProgress(failed ? `${failed} of ${jobs.length} clips could not be read and keep their scripted movement.` : "");
    if (!failed) setSource("gemini");
  };
  return (
    <>
      <div className="lead">
        <div><h2>Each crew shows its own signals</h2>
          <p>Two invented crews are loaded. {source === "gemini" ? "Gemini read every movement from its clip." : "Their movements come from the script the clips were drawn from, not from Gemini."}</p></div>
        <div className="row">{gemini && source !== "gemini" && <button onClick={readAll} disabled={progress.startsWith("Gemini")}>Have Gemini read all the clips</button>}<button className="primary" onClick={next}>Find the clashes</button></div>
        {progress && <p role="status">{progress}</p>}
      </div>
      <div className="cols">{crews.map((c) => <CrewCard key={c.id} crew={c} change={change} gemini={gemini} />)}</div>
    </>
  );
}

function CrewCard({ crew, change, gemini }: { crew: Crew; change: (id: string, next: (c: Crew) => Crew) => void; gemini: boolean }) {
  const [adding, setAdding] = useState(false);
  return (
    <section className={`crew ${crew.id}`}>
      <h2>{crew.name}</h2><p>Speaks {crew.language}. {crew.signals.length} signals.</p>
      <ul className="clips">{crew.signals.map((s) => (
        <li key={s.id}>
          {s.clip ? <video src={s.clip} muted loop playsInline autoPlay preload="metadata" aria-label={`Clip of ${LABEL[s.command]}`} /> : <Worker movement={s.movement} look={lookOf(crew)} label={LABEL[s.command]} />}
          <b>{LABEL[s.command]}</b>{s.words !== LABEL[s.command] && <q>{s.words}</q>}
        </li>
      ))}</ul>
      {adding ? <AddSignal crew={crew} close={() => setAdding(false)} save={(s) => { change(crew.id, (c) => ({ ...c, signals: [...c.signals.filter((t) => t.command !== s.command), s] })); setAdding(false); }} />
        : <button onClick={() => setAdding(true)} disabled={!gemini}>Add or replace a signal</button>}
      {!gemini && <small>Adding your own signals needs Gemini, which is not connected on this server.</small>}
    </section>
  );
}

function AddSignal({ crew, close, save }: { crew: Crew; close: () => void; save: (s: Signal) => void }) {
  const [camera, setCamera] = useState(false), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const [reading, setReading] = useState<api.Reading>(), [words, setWords] = useState(""), [command, setCommand] = useState<Command | "">("");
  const take = async (blob: Blob) => {
    setCamera(false); setError(""); setBusy("Gemini is reading the movement…");
    try {
      const r = await api.read(await api.toClip(blob));
      if (!r.usable) throw new Error(r.problem || "No clear signal in that clip.");
      setReading(r); setWords(r.spokenWords);
      if (r.spokenWords) { const m = await api.meaning(r.spokenWords); if (m.command !== "none-of-these") setCommand(m.command); }
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  };
  return (
    <div className="add">
      <p>Show the signal and say what it means, in any language.</p>
      {camera ? <Recorder audio onClip={take} onClose={() => setCamera(false)} /> : <div className="row">
        <button onClick={() => setCamera(true)}>Use the camera</button>
        <label className="file">Upload a clip<input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => e.target.files?.[0] && take(e.target.files[0])} /></label>
        <button onClick={close}>Cancel</button></div>}
      {busy && <p role="status">{busy}</p>}{error && <p role="alert">{error}</p>}
      {reading && <div className="confirm">
        <Worker movement={reading.movement} look={lookOf(crew)} label="The movement as Gemini read it" />
        <div><p>Gemini saw: {reading.description}</p>
          <label>What the crew says<input value={words} onChange={(e) => setWords(e.target.value)} /></label>
          <label>Meaning, confirmed by the crew<select value={command} onChange={(e) => setCommand(e.target.value as Command)}><option value="">Choose</option>{COMMANDS.map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}</select></label>
          <button className="primary" disabled={!command} onClick={() => command && save({ id: `${crew.id}-${command}`, command, words: words || LABEL[command], movement: reading.movement })}>That is right</button></div>
      </div>}
    </div>
  );
}

/* ---------- Agree ---------- */

function Agree({ north, delta, agreement, approved, setApproved, next }: { north: Crew; delta: Crew; agreement: ReturnType<typeof agree>; approved: { north: boolean; delta: boolean }; setApproved: (a: { north: boolean; delta: boolean }) => void; next: () => void }) {
  if (!agreement) return <section className="empty"><h2>No safe shared set exists with these signals</h2><p>Replace one of the signals that look alike, then try again.</p></section>;
  return (
    <>
      <div className="lead"><div><h2>One shared set, with as little to relearn as is safe</h2>
        <p>{north.name} relearns {agreement.changesA} of {agreement.choices.length} signals and {delta.name} relearns {agreement.changesB}. No two signals in this set can be confused by the same rule that found the clashes.</p></div></div>
      <ul className="set">{agreement.choices.map((c) => (
        <li key={c.command}>
          <Worker movement={c.movement} look={c.from === north.name ? LOOK_NORTH : c.from === delta.name ? LOOK_DELTA : NEW_LOOK} label={`Agreed signal for ${LABEL[c.command]}`} />
          <div><b>{LABEL[c.command]}</b><span>{c.from === "New to both" ? c.from : `From ${c.from}`}</span>
            {c.relearnA && <span className="learn north">{north.name} learns it</span>}{c.relearnB && <span className="learn delta">{delta.name} learns it</span>}</div>
        </li>
      ))}</ul>
      <section className="approve"><h2>Both crews decide</h2>
        {([["north", north], ["delta", delta]] as const).map(([k, c]) => <label key={k}><input type="checkbox" checked={approved[k]} onChange={(e) => setApproved({ ...approved, [k]: e.target.checked })} />{c.name} approves this set</label>)}
        <button className="primary" disabled={!approved.north || !approved.delta} onClick={next}>Check the workers</button></section>
    </>
  );
}
const NEW_LOOK = { ...LOOK_NORTH, vest: "#8b959c", helmet: "#f7f7f2" };

/* ---------- Check ---------- */

function Check({ crews, checks, all, passed, pass, gemini }: { crews: Crew[]; checks: (c: Crew) => Choice[]; all: Choice[]; passed: Passed; pass: (key: string, kind: "watch" | "show", ok: boolean) => void; gemini: boolean }) {
  const [who, setWho] = useState(0);
  const crew = crews[who]!, list = checks(crew);
  const left = (kind: "watch" | "show") => list.filter((c) => !passed[`${crew.id}:${c.command}`]?.[kind]);
  return (
    <>
      <div className="lead"><div><h2>Check a worker from {crew.name}</h2><p>Only the {list.length} signals that changed, or that used to mean something else to this crew.</p></div>
        <div className="row" role="group" aria-label="Crew">{crews.map((c, i) => <button key={c.id} aria-pressed={i === who} onClick={() => setWho(i)}>{c.name}</button>)}</div></div>
      <div className="cols">
        <Watch key={crew.id} crew={crew} list={left("watch")} total={list.length} all={all} onPass={(c) => pass(`${crew.id}:${c}`, "watch", true)} />
        <Show key={`s${crew.id}`} crew={crew} list={left("show")} total={list.length} gemini={gemini} onPass={(c) => pass(`${crew.id}:${c}`, "show", true)} />
      </div>
    </>
  );
}

function Watch({ crew, list, total, all, onPass }: { crew: Crew; list: Choice[]; total: number; all: Choice[]; onPass: (c: Command) => void }) {
  const [skip, setSkip] = useState(0), [wrong, setWrong] = useState<Command>();
  const now = list[skip % Math.max(1, list.length)];
  const answers = useMemo(() => {
    if (!now) return [];
    // The tempting wrong answer is always offered: what this movement used to mean to this crew.
    const old = crew.signals.filter((s) => s.command !== now.command && signalDistance(s, now) <= CLASH).map((s) => s.command);
    const at = COMMANDS.indexOf(now.command), pool = all.map((c) => c.command);
    const rest = pool.filter((c) => c !== now.command && !old.includes(c)).sort((a, b) => ((COMMANDS.indexOf(a) * 7 + at * 5) % 13) - ((COMMANDS.indexOf(b) * 7 + at * 5) % 13));
    return [now.command, ...old, ...rest].slice(0, 4).sort((a, b) => COMMANDS.indexOf(a) - COMMANDS.indexOf(b));
  }, [now, all, crew]);
  if (!now) return <section><h2>Reading signals</h2><p className="ok">All {total} read correctly.</p></section>;
  return (
    <section className="quiz"><h2>What does this mean now?</h2>
      <Worker movement={now.movement} look={NEW_LOOK} label="The signal to read" />
      <div className="answers">{answers.map((c) => <button key={c} onClick={() => { if (c === now.command) { setWrong(undefined); onPass(c); } else { setWrong(now.command); setSkip(skip + 1); } }}>{LABEL[c]}</button>)}</div>
      <p role="status">{wrong ? `No. That one now means “${LABEL[wrong].toLowerCase()}”. It will come back.` : `${total - list.length} of ${total} done`}</p>
    </section>
  );
}

function Show({ crew, list, total, gemini, onPass }: { crew: Crew; list: Choice[]; total: number; gemini: boolean; onPass: (c: Command) => void }) {
  const [camera, setCamera] = useState(false), [note, setNote] = useState("");
  const now = list[0];
  if (!now) return <section><h2>Giving signals</h2><p className="ok">All {total} given correctly.</p></section>;
  const judge = async (blob: Blob) => {
    setCamera(false); setNote("Gemini is reading your movement…");
    try {
      const r = await api.read(await api.toClip(blob));
      if (!r.usable) return setNote(r.problem || "No clear signal. Stand back and try again.");
      const sided = now.command === "move-left" || now.command === "move-right";
      const ok = signalDistance({ command: now.command, movement: r.movement }, now) <= CLASH && (!sided || r.movement.side === now.movement.side);
      const habit = crew.signals.find((s) => s.command === now.command && signalDistance(s, { command: now.command, movement: r.movement }) <= CLASH);
      if (ok) { onPass(now.command); setNote("Correct."); } else setNote(habit ? `That is your crew's old signal. ${r.description}` : `Not yet. Gemini saw: ${r.description}`);
    } catch (e) { setNote((e as Error).message); }
  };
  return (
    <section className="quiz"><h2>Show “{LABEL[now.command].toLowerCase()}”</h2>
      {!gemini ? <p>The camera check needs Gemini, which is not connected on this server. The job stays blocked until it is done.</p>
        : camera ? <Recorder audio={false} onClip={judge} onClose={() => setCamera(false)} /> : <button className="primary" onClick={() => { setNote(""); setCamera(true); }}>Use the camera</button>}
      <p role="status">{note || `${total - list.length} of ${total} done`}</p>
    </section>
  );
}
