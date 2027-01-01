import { useEffect, useMemo, useState } from "react";
import { agree, checksFor, type Choice } from "../core/agree.ts";
import { CLASH, compareCrews, pairId, signalDistance, worstWay, type Comparison, type Pair } from "../core/compare.ts";
import { DELTA, NORTH } from "../core/samples.ts";
import { COMMANDS, LABEL, type Command, type Crew, type Signal } from "../core/types.ts";
import { LOOK_DELTA, LOOK_NORTH } from "../figure/figure.ts";
import * as api from "./api.ts";
import { Recorder } from "./Recorder.tsx";
import { useSecondLook, type SecondLook } from "./useSecondLook.ts";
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
  const [reading, setReading] = useState(false);
  const [gemini, setGemini] = useState(false);
  const [approved, setApproved] = useState<{ north: boolean; delta: boolean }>({ north: false, delta: false });
  const [passed, setPassed] = useState<Passed>({});
  useEffect(() => void api.status().then((s) => setGemini(s.gemini)), []);

  const alike = useMemo(() => compareCrews(north, delta).alike, [north, delta]);
  // Movements change one by one while Gemini reads the crews, so the second look waits for that to finish.
  const second = useSecondLook(alike, gemini && !reading), { confirmed } = second;
  const result = useMemo(() => compareCrews(north, delta, confirmed), [north, delta, confirmed]);
  const agreement = useMemo(() => agree(north, delta, confirmed), [north, delta, confirmed]);
  // Any change to the signals makes earlier approvals and checks worthless.
  const change = (id: string, next: (c: Crew) => Crew) => {
    (id === "north" ? setNorth : setDelta)(next);
    setApproved({ north: false, delta: false });
    setPassed({});
  };

  // A newly found clash changes the shared set, so the crews have to approve again.
  useEffect(() => { setApproved({ north: false, delta: false }); setPassed({}); }, [second.confirmedIds]);

  useEffect(() => { window.scrollTo(0, 0); }, [step]);
  const settled = second.open === 0 && second.failed === 0;
  const ready = approved.north && approved.delta;
  const done = (crew: Crew, kind: "watch" | "show") => !!agreement && checksFor(crew, agreement).every((c) => passed[`${crew.id}:${c.command}`]?.[kind]);
  const watched = ready && done(north, "watch") && done(delta, "watch");
  const shown = settled && watched && done(north, "show") && done(delta, "show");
  const job = shown ? "Cleared to start" : second.open ? "Blocked: comparing look-alikes" : ready && second.failed ? "Blocked: look-alikes not compared" : watched ? "Blocked: camera checks left" : ready ? "Blocked: workers not checked" : result.clashes.length ? `Blocked: ${result.clashes.length} clashing signals` : "Blocked: no agreed set";

  return (
    <>
      <header>
        <h1>Signal Clash<small>Pre-work signal review</small></h1>
        <nav aria-label="Steps">{STEPS.map((s, i) => (
          <button key={s} aria-current={s === step ? "step" : undefined} onClick={() => setStep(s)}><i>{i + 1}</i>{s}</button>
        ))}</nav>
        <output className={shown ? "job clear" : "job"}>{job}</output>
      </header>
      <main>
        {step === "Crews" && <Crews crews={[north, delta]} change={change} gemini={gemini} source={source} setSource={setSource} reading={reading} setReading={setReading} next={() => setStep("Clashes")} />}
        {step === "Clashes" && <Clashes north={north} delta={delta} result={result} second={second} next={() => setStep("Agree")} />}
        {step === "Agree" && <Agree north={north} delta={delta} clashes={result.clashes.length} agreement={agreement} approved={approved} setApproved={setApproved} wait={second.open > 0} next={() => setStep("Check")} />}
        {step === "Check" && (ready && agreement
          ? <Check crews={[north, delta]} checks={(c) => checksFor(c, agreement)} all={agreement.choices} passed={passed} gemini={gemini}
              pass={(key, kind, ok) => setPassed((p) => ({ ...p, [key]: { ...(p[key] ?? { watch: false, show: false }), [kind]: ok } }))} />
          : <section className="empty"><h2>Both crews must approve one shared set first</h2><button className="primary" onClick={() => setStep("Agree")}>Go to the shared set</button></section>)}
      </main>
    </>
  );
}

/* ---------- Clashes ---------- */

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const count = (n: number) => COUNT[n] ?? String(n);

function Clashes({ north, delta, result, second, next }: { north: Crew; delta: Crew; result: Comparison; second: SecondLook; next: () => void }) {
  const [at, setAt] = useState("");
  const pair = result.clashes.find((p) => pairId(p) === at) ?? result.clashes[0];
  if (!pair) return <section className="empty"><h2>{second.open ? "No clash found yet" : "No clashing signals found between these two crews"}</h2><p>{result.alike.length} pairs still look alike. Both crews should agree one shared set before they start.</p><LookStatus second={second} /><button className="primary" onClick={next}>Agree one set</button></section>;
  const way = worstWay(pair), critical = result.clashes.filter((p) => p.severity === "critical").length;
  const [from, to] = way.sender === "a" ? [north, delta] : [delta, north];
  return (
    <>
      <div className="headline">
        <h2>{result.clashes.length === 1 ? "One signal means" : `${count(result.clashes.length)} signals mean`} different things to {north.name} and {delta.name}</h2>
        <p>{critical > 0 ? `${count(critical)} ${critical === 1 ? "is" : "are"} critical: one crew could keep a load or vehicle moving when the other means the opposite. ` : ""}Work should not start until both crews share one set.</p>
      </div>
      <section className="stage" aria-live="polite">
        <figure className={from.id}>
          <Worker movement={way.meant.movement} look={lookOf(from)} label={`${from.name} signal for ${LABEL[way.meant.command]}`} />
          <figcaption><span>{from.name} signals</span><strong>{LABEL[way.meant.command]}</strong>{way.meant.words !== LABEL[way.meant.command] && <q>{way.meant.words}</q>}</figcaption>
        </figure>
        <div className="same" aria-hidden="true"><svg viewBox="0 0 120 24"><path d="M0 12H112M102 3l11 9-11 9" /></svg><span>same movement</span></div>
        <figure className={to.id}>
          <Worker movement={way.taken.movement} look={lookOf(to)} label={`${to.name} signal for ${LABEL[way.taken.command]}`} />
          <figcaption><span>{to.name} reads</span><strong className={pair.severity}>{LABEL[way.taken.command]}</strong>{way.taken.words !== LABEL[way.taken.command] && <q>{way.taken.words}</q>}</figcaption>
        </figure>
      </section>
      <div className="exhibits">
        <section>
          <h3>Where the two vocabularies collide</h3>
          <Matrix north={north} delta={delta} result={result} selected={pairId(pair)} select={setAt} />
        </section>
        <section>
          <h3>Priority order</h3>
          <LookStatus second={second} />
          <ol className="list">{result.clashes.map((p) => { const w = worstWay(p); return (
            <li key={pairId(p)}><button aria-pressed={p === pair} onClick={() => setAt(pairId(p))}>
              <i className={p.severity} /><span><b>“{LABEL[w.meant.command]}”</b> taken as <b>“{LABEL[w.taken.command].toLowerCase()}”</b></span><em>{p.severity}</em>
            </button></li>); })}</ol>
          <p className="gap">{[...result.missingInA.map((s) => `${north.name} has no signal for “${LABEL[s.command].toLowerCase()}”.`), ...result.missingInB.map((s) => `${delta.name} has no signal for “${LABEL[s.command].toLowerCase()}”.`)].join(" ")}</p>
          <button className="primary" onClick={next}>Agree one shared set</button>
        </section>
      </div>
      {result.alike.length > 0 && <details open={second.failed > 0 || undefined}><summary>{result.alike.length} more pairs look alike but differ in one clear way</summary>
        <ul className="alike">{result.alike.map((p) => <Alike key={pairId(p)} pair={p} second={second} />)}</ul></details>}
    </>
  );
}

/** Every signal of one crew against every signal of the other. */
function Matrix({ north, delta, result, selected, select }: { north: Crew; delta: Crew; result: Comparison; selected: string; select: (id: string) => void }) {
  const kind = new Map<string, string>();
  for (const p of result.alike) kind.set(pairId(p), "alike");
  for (const p of result.shared) kind.set(pairId(p), "shared");
  for (const p of result.clashes) kind.set(pairId(p), p.severity);
  return (
    <div className="matrix-wrap">
      <table className="matrix">
        <thead><tr><td><span className="north">{north.name}</span> / <span className="delta">{delta.name}</span></td>{delta.signals.map((s) => <th key={s.id} scope="col"><span>{LABEL[s.command]}</span></th>)}</tr></thead>
        <tbody>{north.signals.map((a) => <tr key={a.id}><th scope="row">{LABEL[a.command]}</th>{delta.signals.map((b) => {
          const id = pairId({ a, b }), k = kind.get(id) ?? "", clash = k && k !== "alike" && k !== "shared";
          return <td key={b.id} className={k}>{clash ? <button aria-label={`${LABEL[a.command]} clashes with ${LABEL[b.command]}, ${k}`} aria-pressed={id === selected} onClick={() => select(id)} /> : k && <span className="sr">{k === "alike" ? "look alike" : "already shared"}</span>}</td>;
        })}</tr>)}</tbody>
      </table>
      <ul className="key"><li className="critical">Critical</li><li className="high">High</li><li className="moderate">Moderate</li><li className="alike">Looks alike</li><li className="shared">Already shared</li></ul>
    </div>
  );
}

function Alike({ pair, second }: { pair: Pair; second: SecondLook }) {
  const look = second.of(pair);
  return <li><span>{LABEL[pair.a.command]} / {LABEL[pair.b.command]}</span>{look && <small>{look.state === "running" ? "Gemini is comparing the two clips…" : look.state === "failed" ? `Not compared. ${look.reason}` : `Distinct enough. ${look.reason}`}</small>}</li>;
}

/** Says what Gemini's second look at the look-alike pairs is doing. */
function LookStatus({ second }: { second: SecondLook }) {
  if (second.open) return <p className="looks" role="status"><progress max={second.total} value={second.total - second.open} aria-label="Look-alike pairs compared" />Gemini is comparing {second.total} look-alike pairs</p>;
  if (second.failed) return <p className="looks" role="status">{second.failed} look-alike {second.failed === 1 ? "pair was" : "pairs were"} not compared. <button onClick={second.retry}>Try again</button></p>;
  return null;
}

/* ---------- Crews ---------- */

function Crews({ crews, change, gemini, source, setSource, reading, setReading, next }: { crews: Crew[]; change: (id: string, next: (c: Crew) => Crew) => void; gemini: boolean; source: string; setSource: (s: "gemini") => void; reading: boolean; setReading: (on: boolean) => void; next: () => void }) {
  const [progress, setProgress] = useState("");
  const readAll = async () => {
    const jobs = crews.flatMap((c) => c.signals.filter((s) => s.clip).map((s) => ({ c, s })));
    let n = 0, failed = 0;
    const queue = [...jobs];
    setReading(true);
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
    setReading(false);
    if (!failed) setSource("gemini");
  };
  return (
    <>
      <div className="lead">
        <div><h2>Two crews, two sets of signals, each in the crew’s own words</h2>
          <p>Two invented crews are loaded. {source === "gemini" ? "Gemini read every movement from its clip." : "Their movements come from the script the clips were drawn from, not from Gemini."}</p></div>
        <div className="row">{gemini && source !== "gemini" && <button onClick={readAll} disabled={reading}>Have Gemini read all the clips</button>}<button className="primary" onClick={next}>Find the clashes</button></div>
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
      <h3>{crew.name}</h3><p>Speaks {crew.language}. {crew.signals.length} signals.</p>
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
  const [reading, setReading] = useState<api.Reading>(), [words, setWords] = useState(""), [command, setCommand] = useState<Command | "">(""), [filmed, setFilmed] = useState<Blob>();
  const take = async (blob: Blob) => {
    setCamera(false); setError(""); setBusy("Gemini is reading the movement…");
    try {
      const r = await api.read(await api.toClip(blob));
      if (!r.usable) throw new Error(r.problem || "No clear signal in that clip.");
      setReading(r); setFilmed(blob); setWords(r.spokenWords);
      if (r.spokenWords) { const m = await api.meaning(r.spokenWords); if (m.command !== "none-of-these") setCommand(m.command); }
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  };
  return (
    <div className="add">
      <p>Show the signal and say what it means, in any language.</p>
      <small>Clips go to Google Gemini to be read, and Google may use them to improve its products. This app does not store them. Film only people who agree.</small>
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
          <button className="primary" disabled={!command} onClick={() => command && save({ id: `${crew.id}-${command}`, command, words: words || LABEL[command], movement: reading.movement, clip: filmed && URL.createObjectURL(filmed) })}>That is right</button></div>
      </div>}
    </div>
  );
}

/* ---------- Agree ---------- */

function Agree({ north, delta, clashes, agreement, approved, setApproved, wait, next }: { north: Crew; delta: Crew; clashes: number; agreement: ReturnType<typeof agree>; approved: { north: boolean; delta: boolean }; setApproved: (a: { north: boolean; delta: boolean }) => void; wait: boolean; next: () => void }) {
  if (!agreement) return <section className="empty"><h2>No safe shared set exists with these signals</h2><p>Replace one of the signals that look alike, then try again.</p></section>;
  return (
    <>
      <div className="headline"><h2>One shared set removes every clash, and each crew keeps part of what it knows</h2>
        <p>No two signals in this set can be confused, by the same rule that found the clashes.</p></div>
      <section className="impact">
        <div className="swing"><div><b>{clashes}</b><span>clashes today</span></div><svg viewBox="0 0 120 24" aria-hidden="true"><path d="M0 12H112M102 3l11 9-11 9" /></svg><div><b className="good">0</b><span>in the shared set</span></div></div>
        <div className="bars">{([[north, agreement.changesA], [delta, agreement.changesB]] as const).map(([c, n]) => { const all = agreement.choices.length; return (
          <div key={c.id} className={c.id}><h3>{c.name}</h3><div className="bar" role="img" aria-label={`${c.name} keeps ${all - n} signals and learns ${n}`}><span style={{ flexGrow: all - n }}>keeps {all - n}</span><span className="new" style={{ flexGrow: n }}>learns {n}</span></div></div>); })}</div>
      </section>
      <ul className="set">{agreement.choices.map((c) => (
        <li key={c.command}>
          <Worker movement={c.movement} look={c.from === north.name ? LOOK_NORTH : c.from === delta.name ? LOOK_DELTA : NEW_LOOK} label={`Agreed signal for ${LABEL[c.command]}`} />
          <div><b>{LABEL[c.command]}</b><span>{c.from === "New to both" ? c.from : `From ${c.from}`}</span>
            {c.relearnA && <span className="learn north">{north.name} learns it</span>}{c.relearnB && <span className="learn delta">{delta.name} learns it</span>}</div>
        </li>
      ))}</ul>
      <section className="approve"><h3>Both crews decide</h3>
        {wait && <p role="status">Gemini is still comparing look-alike signals. This set may change, so approval opens when it is done.</p>}
        {([["north", north], ["delta", delta]] as const).map(([k, c]) => <label key={k}><input type="checkbox" disabled={wait} checked={approved[k]} onChange={(e) => setApproved({ ...approved, [k]: e.target.checked })} />{c.name} approves this set</label>)}
        <button className="primary" disabled={!approved.north || !approved.delta} onClick={next}>Check the workers</button></section>
    </>
  );
}
const NEW_LOOK = { ...LOOK_NORTH, vest: "#a3abb0" };

/* ---------- Check ---------- */

function Check({ crews, checks, all, passed, pass, gemini }: { crews: Crew[]; checks: (c: Crew) => Choice[]; all: Choice[]; passed: Passed; pass: (key: string, kind: "watch" | "show", ok: boolean) => void; gemini: boolean }) {
  const [who, setWho] = useState(0);
  const crew = crews[who]!, list = checks(crew);
  const left = (kind: "watch" | "show") => list.filter((c) => !passed[`${crew.id}:${c.command}`]?.[kind]);
  return (
    <>
      <div className="lead"><div><h2>Every worker proves the new signals before work starts</h2><p>{crew.name}: only the {list.length} signals that changed, or that used to mean something else to this crew.</p></div>
        <div className="row" role="group" aria-label="Crew">{crews.map((c, i) => <button key={c.id} aria-pressed={i === who} onClick={() => setWho(i)}>{c.name}</button>)}</div></div>
      <div className="cols">
        <Watch key={crew.id} crew={crew} list={left("watch")} total={list.length} all={all} onPass={(c) => pass(`${crew.id}:${c}`, "watch", true)} />
        <Show key={`s${crew.id}`} crew={crew} list={left("show")} total={list.length} gemini={gemini} onPass={(c) => pass(`${crew.id}:${c}`, "show", true)} />
      </div>
    </>
  );
}

const Progress = ({ done, total }: { done: number; total: number }) => (
  <div className="progress" role="img" aria-label={`${done} of ${total} done`}>{Array.from({ length: total }, (_, i) => <span key={i} className={i < done ? "on" : ""} />)}</div>
);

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
  if (!now) return <section><h3>Reading signals</h3><Progress done={total} total={total} /><p className="ok">All {total} read correctly.</p></section>;
  return (
    <section className="quiz"><h3>What does this mean now?</h3><Progress done={total - list.length} total={total} />
      <Worker movement={now.movement} look={NEW_LOOK} label="The signal to read" />
      <div className="answers">{answers.map((c) => <button key={c} onClick={() => { if (c === now.command) { setWrong(undefined); onPass(c); } else { setWrong(now.command); setSkip(skip + 1); } }}>{LABEL[c]}</button>)}</div>
      <p role="status">{wrong ? `No. That one now means “${LABEL[wrong].toLowerCase()}”. It will come back.` : `${total - list.length} of ${total} done`}</p>
    </section>
  );
}

function Show({ crew, list, total, gemini, onPass }: { crew: Crew; list: Choice[]; total: number; gemini: boolean; onPass: (c: Command) => void }) {
  const [camera, setCamera] = useState(false), [note, setNote] = useState("");
  const now = list[0];
  if (!now) return <section><h3>Giving signals</h3><Progress done={total} total={total} /><p className="ok">All {total} given correctly.</p></section>;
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
    <section className="quiz"><h3>Show “{LABEL[now.command].toLowerCase()}”</h3><Progress done={total - list.length} total={total} />
      {!gemini ? <p>The camera check needs Gemini, which is not connected on this server. The job stays blocked until it is done.</p>
        : camera ? <Recorder audio={false} onClip={judge} onClose={() => setCamera(false)} /> : <button className="primary" onClick={() => { setNote(""); setCamera(true); }}>Use the camera</button>}
      <p role="status">{note || `${total - list.length} of ${total} done`}</p>
    </section>
  );
}
