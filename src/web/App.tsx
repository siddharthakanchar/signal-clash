import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { agree, checksFor, closePairs, type Agreement, type Choice } from "../core/agree.ts";
import { CLASH, compareCrews, pairId, signalDistance, worstWay, type Comparison, type Pair } from "../core/compare.ts";
import { DELTA, NORTH } from "../core/samples.ts";
import { EU, OSHA } from "../core/standards.ts";
import { COMMANDS, LABEL, type Command, type Crew, type Movement, type Signal } from "../core/types.ts";
import { LOOK_DELTA, LOOK_NORTH } from "../figure/figure.ts";
import * as api from "./api.ts";
import { Chart } from "./Chart.tsx";
import { Landing } from "./Landing.tsx";
import { Recorder } from "./Recorder.tsx";
import { TryIt } from "./TryIt.tsx";
import { ThemeSwitch } from "./Theme.tsx";
import { useSecondLook, type SecondLook } from "./useSecondLook.ts";
import { describe, onDay, sideNote } from "./words.ts";
import { calm, Worker } from "./Worker.tsx";

const STEPS = ["Crews", "Clashes", "Agree", "Check"] as const;
type Step = (typeof STEPS)[number];
/** The address holds the page, so the phone's back button and shared links work. An empty one is the landing page. */
const pageOf = (hash: string): Step | undefined => STEPS.find((s) => `#/${s.toLowerCase()}` === hash);
const TRY = "#/try";
const goTo = (s: Step) => { location.hash = `/${s.toLowerCase()}`; };
type Passed = Record<string, { watch: boolean; show: boolean }>;
/** Each pair has a green crew and a teal one. */
const colour = (crew: Crew) => (crew.id === "north" || crew.id === "osha" ? "green" : "teal");
const lookOf = (crew: Crew) => (colour(crew) === "green" ? LOOK_NORTH : LOOK_DELTA);
/** The two pairs that ship with the app. On a job under US rules the published US signals are kept wherever they are safe to keep. */
const PAIRS = {
  rules: { label: "US and European rules", crews: [OSHA, EU], prefer: "a" },
  sample: { label: "Invented sample crews", crews: [NORTH, DELTA], prefer: undefined },
} as const;
type PairName = keyof typeof PAIRS;

export function App() {
  const [step, show] = useState(() => pageOf(location.hash)), [trying, setTrying] = useState(location.hash === TRY);
  const [opened, setOpened] = useState(!!step);
  const [crewA, setCrewA] = useState<Crew>(OSHA);
  const [crewB, setCrewB] = useState<Crew>(EU);
  const [pair, setPair] = useState<PairName>("rules");
  // Only an untouched US standard is kept as the default. Once the crew changes it, both sets weigh the same.
  const prefer = crewA.source && PAIRS[pair].prefer;
  const [source, setSource] = useState<"script" | "gemini">("script");
  const [reading, setReading] = useState(false);
  const [reply, setReply] = useState<boolean>(), gemini = !!reply;
  const [progress, setProgress] = useState(""), [readOn, setReadOn] = useState(""), [at, setAt] = useState("");
  const [approved, setApproved] = useState<{ a: boolean; b: boolean }>({ a: false, b: false });
  const [passed, setPassed] = useState<Passed>({});
  useEffect(() => void api.status().then((s) => setReply(s.gemini)), []);

  const alike = useMemo(() => compareCrews(crewA, crewB).alike, [crewA, crewB]);
  // Movements change one by one while Gemini reads the crews, so the second look waits for that to finish.
  // It also waits until the tool is opened, so reading the landing page costs no Gemini calls.
  const second = useSecondLook(alike, opened && gemini && !reading), { confirmed } = second;
  const result = useMemo(() => compareCrews(crewA, crewB, confirmed), [crewA, crewB, confirmed]);
  const [apart, setApart] = useState<[Movement, Movement][]>([]);
  const agreement = useMemo(() => agree(crewA, crewB, confirmed, { prefer, apart }), [crewA, crewB, confirmed, prefer, apart]);
  // The proposed set gets its own second look once the crews reach it. Anything Gemini could confuse there is kept apart, and the set is solved again.
  const inside = useMemo(() => agreement ? closePairs(agreement).map((p) => ({ ...p, a: withClip(p.a, agreement, crewA, crewB), b: withClip(p.b, agreement, crewA, crewB) })) : [], [agreement, crewA, crewB]);
  const [reached, setReached] = useState(step === "Agree");
  const inner = useSecondLook(inside, reached && gemini && !reading && !second.open && !second.failed);
  useEffect(() => {
    const found = inside.filter((p) => inner.confirmed.has(pairId(p)));
    setApart((old) => { const more = found.filter((p) => !old.some(([x, y]) => x === p.a.movement && y === p.b.movement)); return more.length ? [...old, ...more.map((p): [Movement, Movement] => [p.a.movement, p.b.movement])] : old; });
  }, [inner.confirmed, inside]);
  const looks: Looking = { unseen: second.unseen + inner.unseen, open: second.open + inner.open, failed: second.failed + inner.failed, total: second.total + (inner.open || inner.failed ? inner.total : 0), retry: () => { second.retry(); inner.retry(); } };
  // Any change to the signals makes earlier approvals and checks worthless.
  const change = (id: string, next: (c: Crew) => Crew) => {
    (id === crewA.id ? setCrewA : setCrewB)(next);
    setApart([]);
    setApproved({ a: false, b: false });
    setPassed({});
  };

  const swap = (name: PairName) => {
    const [x, y] = PAIRS[name].crews;
    setPair(name); setCrewA(x); setCrewB(y); setSource("script"); setReadOn(""); setProgress(""); setAt(""); setApart([]); setApproved({ a: false, b: false }); setPassed({});
  };

  // A newly found clash changes the shared set, so the crews have to approve again.
  useEffect(() => { setApproved({ a: false, b: false }); setPassed({}); }, [second.confirmedIds, apart]);

  useEffect(() => {
    const move = () => { show(pageOf(location.hash)); setTrying(location.hash === TRY); };
    addEventListener("hashchange", move);
    return () => removeEventListener("hashchange", move);
  }, []);
  const first = useRef(true);
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = step ? `${step} | Signal Clash` : trying ? "Your signal | Signal Clash" : "Signal Clash";
    if (step) setOpened(true);
    if (step === "Agree") setReached(true);
    // Keyboard and screen-reader users start at the new page's heading.
    if (!first.current) document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
    first.current = false;
  }, [step, trying]);
  // Nobody can approve a set that may still change, or one whose comparison failed.
  const wait = reply === undefined || reading || looks.open > 0 || looks.failed > 0;
  const ready = !wait && approved.a && approved.b;
  const done = (crew: Crew, kind: "watch" | "show") => !!agreement && checksFor(crew, agreement).every((c) => passed[`${crew.id}:${c.command}`]?.[kind]);
  const watched = ready && done(crewA, "watch") && done(crewB, "watch");
  const shown = watched && done(crewA, "show") && done(crewB, "show");
  const n = result.clashes.length;
  const left = +!approved.a + +!approved.b;
  const job = shown ? "Cleared to start" : reading ? "Blocked: reading clips" : looks.open ? "Blocked: comparing clips" : looks.failed ? "Blocked: clips not compared"
    : watched ? "Blocked: camera checks left" : ready ? "Blocked: checks left" : step === "Agree" && agreement ? `Blocked: ${left} ${left === 1 ? "approval" : "approvals"} left`
    : n ? `Blocked: ${n} ${n === 1 ? "clash" : "clashes"}` : "Blocked: no agreed set";
  const complete: Record<Step, boolean> = { Crews: !reading, Clashes: !wait && (ready || step === "Agree"), Agree: ready, Check: shown };
  const offline = reply === false;

  if (trying) return <TryIt gemini={reply} />;
  if (!step) return <Landing />;
  return (
    <>
      <header>
        <a className="brand" href="#/">Signal Clash</a>
        <nav aria-label="Steps">{STEPS.map((s, i) => (
          <a key={s} href={`#/${s.toLowerCase()}`} aria-current={s === step ? "step" : undefined} className={complete[s] ? "done" : undefined}><i aria-hidden="true">{i + 1}</i>{s}</a>
        ))}</nav>
        <output aria-label="Job status" className={shown ? "job clear" : "job"}>{job}</output>
        <ThemeSwitch />
      </header>
      <main>
        {step === "Crews" && <Crews pair={pair} swap={swap} crews={[crewA, crewB]} change={change} gemini={gemini} source={source} setSource={setSource} reading={reading} setReading={setReading} progress={progress} setProgress={setProgress} readOn={readOn} setReadOn={setReadOn} next={() => goTo("Clashes")} />}
        {step === "Clashes" && <Clashes at={at} setAt={setAt} offline={offline} crewA={crewA} crewB={crewB} result={result} second={second} next={() => goTo("Agree")} />}
        {step === "Agree" && <Agree crewA={crewA} crewB={crewB} clashes={result.clashes.length} agreement={agreement} approved={approved} setApproved={setApproved} wait={wait} offline={offline} looks={looks} prefer={!!prefer} next={() => goTo("Check")} />}
        {step === "Check" && (ready && agreement
          ? <Check cleared={shown} crews={[crewA, crewB]} checks={(c) => checksFor(c, agreement)} all={agreement.choices} passed={passed} gemini={gemini}
              pass={(key, kind, ok) => setPassed((p) => ({ ...p, [key]: { ...(p[key] ?? { watch: false, show: false }), [kind]: ok } }))} />
          : <section className="empty"><h1 tabIndex={-1}>Both crews approve one set first</h1><button className="primary" onClick={() => goTo("Agree")}>Go to the shared set</button></section>)}
      </main>
    </>
  );
}

/* ---------- Clashes ---------- */

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const count = (n: number) => COUNT[n] ?? String(n);

/** Gives a signal of the agreed set the clip of the crew it came from, so Gemini can look at it. */
const withClip = (s: Signal, set: Agreement, a: Crew, b: Crew): Signal => {
  const from = set.choices.find((c) => c.command === s.command)?.from;
  return { ...s, clip: [a, b].find((c) => c.name === from)?.signals.find((t) => t.command === s.command)?.clip };
};
type Looking = Pick<SecondLook, "open" | "failed" | "total" | "retry" | "unseen">;
/** Where a pair of crews comes from, in one line. */
function Origin({ crews: [a, b] }: { crews: readonly [Crew, Crew] }) {
  if (a.source && b.source) return <>From the published <a href={a.source.url} target="_blank" rel="noreferrer">US</a> and <a href={b.source.url} target="_blank" rel="noreferrer">European</a> rules.</>;
  const untouched = [a, b].every((c) => c.signals.every((s) => s.clip?.startsWith("/clips/")));
  return a.id === "north" && untouched ? <>Invented sample crews.</> : <>Includes signals added here.</>;
}

/** One line of finding, and at most one line of support. */
const Headline = ({ title, children }: { title: string; children?: ReactNode }) => <div className="headline"><h1 tabIndex={-1}>{title}</h1>{children}</div>;
/** What is left to decide on this page, always in the same place. */
const Decision = ({ note, children }: { note?: ReactNode; children: ReactNode }) => <div className="decision"><div className="note">{note}</div><div className="row">{children}</div></div>;
const Arrow = () => <svg className="arrow" viewBox="0 0 120 24" aria-hidden="true"><path d="M0 12H112M102 3l11 9-11 9" /></svg>;

function Clashes({ at, setAt, offline, crewA, crewB, result, second, next }: { at: string; setAt: (id: string) => void; offline: boolean; crewA: Crew; crewB: Crew; result: Comparison; second: SecondLook; next: () => void }) {
  const pair = result.clashes.find((p) => pairId(p) === at) ?? result.clashes[0];
  const every = (
    <details open={second.failed > 0 || undefined}><summary>All {crewA.signals.length * crewB.signals.length} comparisons</summary>
      <div className="every">
        <Matrix crewA={crewA} crewB={crewB} result={result} selected={pair ? pairId(pair) : ""} select={(id) => { setAt(id); window.scrollTo({ top: 0 }); }} />
        <div>
          {result.alike.length > 0 && <><h3>{result.alike.length} close, but distinct</h3>{second.stored && <p className="looks">Gemini’s comparisons, recorded {onDay(second.stored)}. <button onClick={second.live}>Compare live</button></p>}<ul className="alike">{result.alike.map((p) => <Alike key={pairId(p)} pair={p} second={second} />)}</ul></>}
          <h3>No signal for</h3>
          <ul className="alike">{[[crewA, result.missingInA], [crewB, result.missingInB]].map(([c, list]) => <li key={(c as Crew).id}><span>{(c as Crew).name}</span><small>{(list as Signal[]).map((s) => LABEL[s.command]).join(", ") || "Nothing missing"}</small></li>)}</ul>
        </div>
      </div>
    </details>);
  const decision = <Decision note={<LookStatus looks={second} offline={offline} />}><a className="button" href={TRY}>Show us your stop</a><button className="primary" onClick={next}>Agree one set</button></Decision>;
  if (!pair) return <><Headline title={second.open ? "No clash found yet" : "No clashes found"}><p>Both crews still agree one set before work starts.</p></Headline>{every}{decision}</>;
  const way = worstWay(pair), critical = result.clashes.filter((p) => p.severity === "critical").length, n = result.clashes.length;
  const [from, to] = way.sender === "a" ? [crewA, crewB] : [crewB, crewA];
  return (
    <>
      <Headline title={`${count(n)} ${n === 1 ? "clash" : "clashes"} found.${critical ? ` ${critical === n ? "All" : count(critical)} ${critical === 1 ? "is" : "are"} critical.` : ""}`}>
        <p><Origin crews={[crewA, crewB]} /> {critical > 0 && "Critical means opposite orders."}</p></Headline>
      <div className="board">
        <section className="stage" aria-live="polite">
          {([[from, way.meant, "signals", ""], [to, way.taken, "reads", pair.severity]] as const).map(([c, s, verb, tone]) => (
            <figure key={verb} className={colour(c)}>
              <figcaption><span>{c.name} {verb}</span><strong className={tone}>{LABEL[s.command]}</strong><span>{sideNote(s.command) ?? (s.words !== LABEL[s.command] && <q>{s.words}</q>)}</span></figcaption>
              <Worker movement={s.movement} look={lookOf(c)} label={`${c.name} signal for ${LABEL[s.command]}`} />
            </figure>))}
          <p className="same">{pair.distance === 0 ? "Same movement" : "Nearly the same movement"}</p>
        </section>
        <div className="side"><ol className="list">{result.clashes.map((p) => { const w = worstWay(p); return (
          <li key={pairId(p)}><button aria-pressed={p === pair} onClick={() => setAt(pairId(p))}>
            <span><b>{LABEL[w.meant.command]}</b><Arrow /><span className="sr">read as</span><b>{LABEL[w.taken.command]}</b></span><em className={p.severity}>{p.severity}</em>
          </button></li>); })}</ol>
          {way.meant.quote && way.taken.quote && <dl className="rules">{([[from, way.meant], [to, way.taken]] as const).map(([c, s]) => <div key={c.id}><dt>{c.source ? (c === crewA ? "US rule" : "European rule") : `${c.name} chart`}, “{s.words.toLowerCase()}”</dt><dd>“{s.quote}”</dd></div>)}</dl>}
          {(() => { const look = second.of(pair); return look?.state === "done" && look.confusable && <p><small>Gemini compared the clips{look.recorded ? ` on ${onDay(look.recorded)}` : " just now"}: {look.reason}</small></p>; })()}
        </div>
      </div>
      {every}
      {decision}
    </>
  );
}

/** Every signal of one crew against every signal of the other. */
function Matrix({ crewA, crewB, result, selected, select }: { crewA: Crew; crewB: Crew; result: Comparison; selected: string; select: (id: string) => void }) {
  const kind = new Map<string, string>();
  for (const p of result.alike) kind.set(pairId(p), "alike");
  for (const p of result.shared) kind.set(pairId(p), "shared");
  for (const p of result.clashes) kind.set(pairId(p), p.severity);
  return (
    <div className="matrix-wrap">
      <table className="matrix">
        <thead><tr><td><span className="green">{crewA.name}</span> / <span className="teal">{crewB.name}</span></td>{crewB.signals.map((s) => <th key={s.id} scope="col"><span>{LABEL[s.command]}</span></th>)}</tr></thead>
        <tbody>{crewA.signals.map((a) => <tr key={a.id}><th scope="row">{LABEL[a.command]}</th>{crewB.signals.map((b) => {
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
  return <li><span>{LABEL[pair.a.command]} / {LABEL[pair.b.command]}</span>{!look && !(pair.a.clip && pair.b.clip) && <small>Not compared: no clip. Check this pair by eye.</small>}{look && <small>{look.state === "running" ? "Gemini is comparing these…" : look.state === "failed" ? `Not compared. ${look.reason}` : `${look.reason}${look.recorded ? "" : " Compared just now."}`}</small>}</li>;
}

/** Says what Gemini's second look at the look-alike pairs is doing. */
function LookStatus({ looks: second, offline }: { looks: Looking; offline: boolean }) {
  if (offline) return <p className="looks">Gemini is not connected. Close pairs are not compared and work stays blocked.</p>;
  if (second.open) return <p className="looks" role="status"><progress max={second.total} value={second.total - second.open} aria-label="Look-alike pairs compared" />Gemini is comparing {second.total} close pairs</p>;
  if (second.failed) return <p className="looks" role="status">{second.failed} close {second.failed === 1 ? "pair" : "pairs"} not compared. <button onClick={second.retry}>Try again</button></p>;
  if (second.unseen) return <p className="looks" role="status">{second.unseen} close {second.unseen === 1 ? "pair has" : "pairs have"} no clip for Gemini to compare. Check by eye before you approve.</p>;
  return null;
}

/* ---------- Crews ---------- */

function Crews({ pair, swap, crews, change, gemini, source, setSource, reading, setReading, progress, setProgress, readOn, setReadOn, next }: { pair: PairName; swap: (name: PairName) => void; crews: [Crew, Crew]; change: (id: string, next: (c: Crew) => Crew) => void; gemini: boolean; source: string; setSource: (s: "gemini") => void; reading: boolean; setReading: (on: boolean) => void; progress: string; setProgress: (s: string) => void; readOn: string; setReadOn: (day: string) => void; next: () => void }) {
  const shared = compareCrews(crews[0]!, crews[1]!).shared.length;
  /** Without `live`, clips that Gemini has read before come back from the stored answers. */
  const readAll = async (live: boolean) => {
    const jobs = crews.flatMap((c) => c.signals.filter((s) => s.clip).map((s) => ({ c, s })));
    let n = 0, failed = 0, why = "", stored = "";
    const queue = [...jobs];
    setReading(true);
    setProgress(`Gemini is reading clip 1 of ${jobs.length}`);
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) {
        const { c, s } = j;
        try {
          const r = await api.read(await api.fetchClip(s.clip!), live);
          if (!r.usable) throw new Error(r.problem);
          stored ||= r.recorded ?? "";
          change(c.id, (x) => ({ ...x, signals: x.signals.map((t) => (t.id === s.id ? { ...t, movement: r.movement, doubt: r.doubt } : t)) }));
        } catch (e) { failed++; why ||= (e as Error).message; }
        setProgress(`Gemini has read ${++n} of ${jobs.length} clips`);
      }
    }));
    setProgress(failed ? `${failed} of ${jobs.length} clips were not read and keep their earlier movement. ${why}` : "");
    setReading(false);
    if (!failed) { setSource("gemini"); setReadOn(stored); }
  };
  return (
    <>
      <Headline title={`Two crews, ${crews[0]!.signals.length + crews[1]!.signals.length} signals. ${shared ? `Only ${count(shared).toLowerCase()} ${shared === 1 ? "is" : "are"} shared.` : "None are shared."}`}>
        <div className="switch pairs" role="group" aria-label="Crews to compare">{(Object.keys(PAIRS) as PairName[]).map((k) => <button key={k} aria-pressed={k === pair} disabled={reading} onClick={() => swap(k)}>{PAIRS[k].label}</button>)}</div>
        <p><Origin crews={crews} /> {source === "gemini" ? readOn ? `Gemini’s readings, recorded ${onDay(readOn)}.` : "Gemini read every clip just now." : "Clips are drawn, and movements are entered by hand until Gemini reads them."}</p>
        {gemini && (source !== "gemini" || readOn) && <button onClick={() => readAll(source === "gemini")} disabled={reading}>{source === "gemini" ? "Read them live" : "Read clips with Gemini"}</button>}
        {progress && <p role="status">{progress}</p>}</Headline>
      <div className="cols">{crews.map((c) => <CrewCard key={c.id} crew={c} change={change} gemini={gemini} />)}</div>
      <Decision><button className="primary" onClick={next}>Find the clashes</button></Decision>
    </>
  );
}

function CrewCard({ crew, change, gemini }: { crew: Crew; change: (id: string, next: (c: Crew) => Crew) => void; gemini: boolean }) {
  const [adding, setAdding] = useState<"signal" | "chart">();
  // Changed signals are no longer the published standard, so its source goes.
  const save = (next: (old: Signal[]) => Signal[]) => { change(crew.id, (c) => ({ ...c, source: undefined, signals: next(c.signals) })); setAdding(undefined); };
  return (
    <section className={`crew ${colour(crew)}`}>
      <h2>{crew.name}<small>{crew.language}, {crew.signals.length} signals</small></h2>
      <ul className="clips">{crew.signals.map((s) => (
        <li key={s.id}>
          {s.clip ? <video src={s.clip} muted loop playsInline autoPlay={!calm} controls={calm} preload="metadata" aria-label={`Clip of ${LABEL[s.command]}`} /> : <Worker movement={s.movement} look={lookOf(crew)} label={LABEL[s.command]} />}
          <b>{LABEL[s.command]}</b>{s.words !== LABEL[s.command] && <q>{s.words}</q>}
        </li>
      ))}</ul>
      {adding === "signal" ? <AddSignal crew={crew} close={() => setAdding(undefined)} save={(s) => save((old) => [...old.filter((t) => t.command !== s.command), s])} />
        : adding === "chart" ? <Chart crew={crew} look={lookOf(crew)} sample={colour(crew) === "green" ? "/charts/us-crane-signals.pdf" : "/charts/european-signals.png"} close={() => setAdding(undefined)} save={(list) => save(() => list)} />
        : <div className="row"><button onClick={() => setAdding("signal")} disabled={!gemini}>Add or replace a signal</button><button onClick={() => setAdding("chart")} disabled={!gemini}>Read a chart</button></div>}
      {!gemini && <small>Needs Gemini, which is not connected on this server.</small>}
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
      <p>Show the signal. Say what it means, in any language.</p>
      <small>Clips go to Google Gemini and are not stored by this app. Film only people who agree.</small>
      {camera ? <Recorder audio onClip={take} onClose={() => setCamera(false)} /> : <div className="row">
        <button onClick={() => setCamera(true)}>Use the camera</button>
        <label className="file">Upload a clip<input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => e.target.files?.[0] && take(e.target.files[0])} /></label>
        <button onClick={close}>Cancel</button></div>}
      {busy && <p role="status">{busy}</p>}{error && <p role="alert">{error}</p>}
      {reading && <div className="confirm">
        <Worker movement={reading.movement} look={lookOf(crew)} label="The movement as Gemini read it" />
        <div><p>Gemini saw: {reading.description}{reading.votes && ` ${reading.votes.agreed} of ${reading.votes.of} readings agree.`}</p>
          <label>What the crew says<input value={words} onChange={(e) => setWords(e.target.value)} /></label>
          <label>Meaning, confirmed by the crew<select value={command} onChange={(e) => setCommand(e.target.value as Command)}><option value="">Choose</option>{COMMANDS.map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}</select></label>
          <button className="primary" disabled={!command} onClick={() => command && save({ id: `${crew.id}-${command}`, command, words: words || LABEL[command], movement: reading.movement, doubt: reading.doubt, clip: filmed && URL.createObjectURL(filmed) })}>That is right</button></div>
      </div>}
    </div>
  );
}

/* ---------- Agree ---------- */

function Agree({ crewA, crewB, clashes, agreement, approved, setApproved, wait, offline, looks, prefer, next }: { crewA: Crew; crewB: Crew; clashes: number; agreement: ReturnType<typeof agree>; approved: { a: boolean; b: boolean }; setApproved: (a: { a: boolean; b: boolean }) => void; wait: boolean; offline: boolean; looks: Looking; prefer: boolean; next: () => void }) {
  if (!agreement) return <section className="empty"><h1 tabIndex={-1}>No safe shared set exists</h1><p>Replace one of the signals that look alike, then try again.</p></section>;
  const all = agreement.choices.length, sides = [["a", crewA, agreement.changesA], ["b", crewB, agreement.changesB]] as const;
  // A published standard is kept as it is, even where two of its own signals are close.
  const near = closePairs(agreement).filter((p) => p.distance <= CLASH), close = near.length > 0 && `${[...new Set(near.map((p) => LABEL[p.a.command]))].join(" and ")} stays close to ${near.map((p) => LABEL[p.b.command].toLowerCase()).join(" and ")}`;
  const signed = !wait && approved.a && approved.b;
  return (
    <>
      <Headline title={signed ? "Both crews approved one set." : `This set would ${clashes ? `remove ${clashes === 1 ? "the clash" : `all ${count(clashes).toLowerCase()} clashes`}` : "keep both crews clear of clashes"}.`}>{agreement.keepsPreferred && <p>It keeps every US signal, for a job under US rules.{close && ` ${close}, as published.`}</p>}</Headline>
      <p className="print-only">{signed && !offline && !looks.unseen ? `Approved by ${crewA.name} and ${crewB.name}. Workers must still pass their checks.` : signed ? "Approved, but close pairs were not compared. Do not use on site." : "Draft. Not approved by both crews. Do not use on site."}</p>
      <section className="impact">
        <div className="swing"><div><b>{clashes}</b><span>clashes today</span></div><Arrow /><div><b className="good">0</b><span>between crews</span></div></div>
        <div className="bars">{sides.map(([k, c, n]) => (
          <div key={k} className={colour(c)}><h3>{c.name}</h3><div className="bar" role="img" aria-label={`${c.name} keeps ${all - n} signals and learns ${n}`}><span style={{ flexGrow: all - n }}>keeps {all - n}</span><span className="new" style={{ flexGrow: n }}>learns {n}</span></div></div>))}</div>
      </section>
      <ul className="set" style={{ "--across": Math.ceil(all / 2) } as CSSProperties}>{agreement.choices.map((c) => (
        <li key={c.command}>
          <Worker movement={c.movement} look={c.from === crewA.name ? LOOK_NORTH : c.from === crewB.name ? LOOK_DELTA : NEW_LOOK} label={`Agreed signal for ${LABEL[c.command]}`} />
          <b>{LABEL[c.command]}</b>{sideNote(c.command) && <small>{sideNote(c.command)}</small>}
          <small className="print-only">{describe(c.movement)}</small>
          <span className="learn">{c.relearnA && c.relearnB ? <i>Both learn</i> : c.relearnA ? <i className="green">{crewA.name} learns</i> : c.relearnB ? <i className="teal">{crewB.name} learns</i> : <i>Both know it</i>}</span>
        </li>
      ))}</ul>
      <button className="quiet print" onClick={() => print()}>Print this set</button>
      <div className="decision approve"><div className="note">{looks.open || looks.failed || looks.unseen || offline ? <LookStatus looks={looks} offline={offline} /> : wait ? <p role="status">Approval opens when Gemini has finished.</p> : null}</div>
        <div className="row">{sides.map(([k, c]) => <label key={k} className={colour(c)}><input type="checkbox" disabled={wait} checked={!wait && approved[k]} onChange={(e) => setApproved({ ...approved, [k]: e.target.checked })} /><span>{c.name} approves</span></label>)}
          <button className="primary" disabled={!signed} onClick={next}>Check the workers</button></div></div>
    </>
  );
}
const NEW_LOOK = { ...LOOK_NORTH, vest: "#a3abb0" };

/* ---------- Check ---------- */

function Check({ crews, checks, all, passed, pass, gemini, cleared }: { cleared: boolean; crews: Crew[]; checks: (c: Crew) => Choice[]; all: Choice[]; passed: Passed; pass: (key: string, kind: "watch" | "show", ok: boolean) => void; gemini: boolean }) {
  const [who, setWho] = useState(0);
  const crew = crews[who]!, list = checks(crew);
  const total = (c: Crew, kind: "watch" | "show") => { const l = checks(c); return `${l.filter((x) => passed[`${c.id}:${x.command}`]?.[kind]).length} of ${l.length}`; };
  const left = (kind: "watch" | "show", c = crew) => checks(c).filter((x) => !passed[`${c.id}:${x.command}`]?.[kind]);
  // On a phone the two checks take turns; side by side elsewhere.
  const [kind, setKind] = useState<"watch" | "show">("watch");
  const over = (c: Crew) => !left("watch", c).length && !left("show", c).length, other = crews[1 - who]!;
  const proved = list.filter((c) => { const p = passed[`${crew.id}:${c.command}`]; return p?.watch && p.show; });
  if (cleared) return <section className="cleared"><h1 tabIndex={-1}>Cleared to start.</h1><p>Both crews approved one set and passed every check.</p><small>Recorded per crew, not per worker. It supports your site safety checks and does not replace them.</small><a className="button" href="#/agree">See the agreed set</a></section>;
  return (
    <>
      <Headline title="Work stays blocked until both crews pass."><p>Each crew is checked on the signals that are new to it or easy to confuse.</p></Headline>
      <div className="tabs" role="group" aria-label="Crew">{crews.map((c, i) => <button key={c.id} className={colour(c)} aria-pressed={i === who} onClick={() => { setWho(i); setKind("watch"); }}><b>{c.name}</b><span>Read {total(c, "watch")}</span><span>On camera {total(c, "show")}</span></button>)}</div>
      <div className="switch" role="group" aria-label="Check">{(["watch", "show"] as const).map((k) => <button key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>{k === "watch" ? "Read" : "On camera"}</button>)}</div>
      <div className={`cols checks ${kind}`}>
        <Watch key={crew.id} crew={crew} list={left("watch")} total={list.length} all={all} onPass={(c) => pass(`${crew.id}:${c}`, "watch", true)} />
        <Show key={`s${crew.id}`} crew={crew} list={left("show")} total={list.length} gemini={gemini} onPass={(c) => pass(`${crew.id}:${c}`, "show", true)} />
      </div>
      {proved.length > 0 && !over(crew) && <p className="proved" role="status"><b>“{LABEL[proved.at(-1)!.command]}” is proved, read and given.</b> {list.length - proved.length} more for this crew before work can start.</p>}
      {over(crew) && !over(other) && <Decision note={<p role="status">{crew.name} passed.</p>}><button className="primary" onClick={() => { setWho(1 - who); setKind("watch"); }}>Next: {other.name}</button></Decision>}
    </>
  );
}

const Progress = ({ done, total }: { done: number; total: number }) => (
  <div className="progress" role="img" aria-label={`${done} of ${total} done`}>{Array.from({ length: total }, (_, i) => <span key={i} className={i < done ? "on" : ""} />)}</div>
);

function Watch({ crew, list, total, all, onPass }: { crew: Crew; list: Choice[]; total: number; all: Choice[]; onPass: (c: Command) => void }) {
  const [skip, setSkip] = useState(0), [note, setNote] = useState("");
  const title = useRef<HTMLHeadingElement>(null), answered = useRef(false);
  // The answer buttons change with each signal, so focus returns to the question.
  useEffect(() => { if (answered.current) title.current?.focus({ preventScroll: true }); }, [list.length, skip]);
  const now = list[skip % Math.max(1, list.length)];
  const answers = useMemo(() => {
    if (!now) return [];
    // The tempting wrong answer is always offered: what this movement used to mean to this crew.
    const old = crew.signals.filter((s) => s.command !== now.command && signalDistance(s, now) <= CLASH).map((s) => s.command);
    const at = COMMANDS.indexOf(now.command), pool = all.map((c) => c.command);
    const rest = pool.filter((c) => c !== now.command && !old.includes(c)).sort((a, b) => ((COMMANDS.indexOf(a) * 7 + at * 5) % 13) - ((COMMANDS.indexOf(b) * 7 + at * 5) % 13));
    return [now.command, ...old, ...rest].slice(0, 4).sort((a, b) => COMMANDS.indexOf(a) - COMMANDS.indexOf(b));
  }, [now, all, crew]);
  if (!now) return <section className="quiz"><h2 ref={title} tabIndex={-1}>Read the signal</h2><Progress done={total} total={total} /><p className="ok">All {total} read correctly</p></section>;
  return (
    <section className="quiz"><h2 ref={title} tabIndex={-1}>What does this mean now?</h2><Progress done={total - list.length} total={total} />
      <Worker movement={now.movement} look={NEW_LOOK} label="The signal to read" />
      <div className="answers">{answers.map((c) => <button key={c} onClick={() => { answered.current = true; if (c === now.command) { setNote("Correct."); onPass(c); } else { setNote(`No. That now means “${LABEL[now.command].toLowerCase()}”. It will come back.`); setSkip(skip + 1); } }}>{LABEL[c]}</button>)}</div>
      <p role="status">{note}</p>
    </section>
  );
}

function Show({ crew, list, total, gemini, onPass }: { crew: Crew; list: Choice[]; total: number; gemini: boolean; onPass: (c: Command) => void }) {
  const [camera, setCamera] = useState(false), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  // An answer that arrives after the signals changed, or for another crew, must not count.
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  const now = list[0];
  if (!now) return <section className="quiz"><h2>Give the signal</h2><Progress done={total} total={total} /><p className="ok">All {total} given correctly</p></section>;
  const judge = async (blob: Blob) => {
    setCamera(false); setBusy(true); setNote("Gemini is reading your movement…");
    try {
      const r = await api.read(await api.toClip(blob));
      if (gone.current) return;
      if (!r.usable) return setNote(r.problem || "No clear signal. Stand back and try again.");
      const sided = now.command === "move-left" || now.command === "move-right";
      const ok = signalDistance({ command: now.command, movement: r.movement }, now) <= CLASH && (!sided || r.movement.side === now.movement.side);
      const habit = crew.signals.find((s) => s.command === now.command && signalDistance(s, { command: now.command, movement: r.movement }) <= CLASH);
      if (ok) { onPass(now.command); setNote("Correct."); } else setNote(habit ? `That is your crew's old signal. ${r.description}` : `Not yet. Gemini saw: ${r.description}`);
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="quiz"><h2>Give “{LABEL[now.command].toLowerCase()}” on camera</h2><Progress done={total - list.length} total={total} />
      {!gemini ? <p>The camera check needs Gemini, which is not connected on this server. Work stays blocked.</p>
        : camera ? <Recorder audio={false} onClip={judge} onClose={() => setCamera(false)} /> : <div className="frame">
          <p>Record 4 seconds. Gemini reads the movement, and it passes only if it matches the agreed signal.</p>
          <div className="row"><button className="primary" disabled={busy} onClick={() => { setNote(""); setCamera(true); }}>Use the camera</button>
            <label className="file">Upload a clip<input type="file" disabled={busy} accept="video/mp4,video/webm,video/quicktime" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void judge(f); }} /></label></div>
          <small>The clip goes to Google Gemini and is not stored by this app.</small></div>}
      <p role="status">{note}</p>
    </section>
  );
}
