import { useMemo } from "react";
import { agree } from "../core/agree.ts";
import { compareCrews, pairId, worstWay } from "../core/compare.ts";
import { EU, OSHA } from "../core/standards.ts";
import { LABEL } from "../core/types.ts";
import { LOOK_DELTA, LOOK_NORTH } from "../figure/figure.ts";
import { sideNote } from "./words.ts";
import { ThemeSwitch } from "./Theme.tsx";
import { Worker } from "./Worker.tsx";

const IMCA = "https://www.imca-int.com/resources/safety/safety-flashes/1022-communications-lti-finger-injury-during-lifting-operations/";

/** The overview. Everything it draws comes from the sample crews and the same code the tool runs. */
export function Landing() {
  const { found, set, worst } = useMemo(() => {
    const found = compareCrews(OSHA, EU);
    return { found, set: agree(OSHA, EU, undefined, { prefer: "a" })!, worst: worstWay(found.clashes[0]!) };
  }, []);
  const learned = set.choices.find((c) => c.relearnA && c.relearnB) ?? set.choices[0]!;
  const open = <a className="button primary" href="#/clashes">See the US and European rules clash</a>;
  return (
    <div className="landing with-action">
      <header><a className="brand" href="#/">Signal Clash</a><ThemeSwitch /><a className="button" href="#/clashes">Open the tool</a></header>
      <main>
        <section className="hero">
          <div className="pitch">
            <h1 tabIndex={-1}>Your stop could mean go.</h1>
            <p>For sites where different crews work together. Find the hand signals with two meanings, agree one set, and check workers on camera before work starts.</p>
            <div className="row">{open}<a className="button" href="#/try">Show us your stop</a></div>
            <small>Movements from the published <a href={OSHA.source!.url} target="_blank" rel="noreferrer">US crane rules</a> and <a href={EU.source!.url} target="_blank" rel="noreferrer">European safety-sign rules</a>.</small>
          </div>
          <div className="duo">
            <figure className="green"><Worker movement={worst.meant.movement} look={LOOK_NORTH} label="A worker from one crew giving a signal" /><figcaption><span>US crane rules</span><strong>{LABEL[worst.meant.command]}</strong><span>{sideNote(worst.meant.command) ?? "\u00a0"}</span></figcaption></figure>
            <figure className="teal"><Worker movement={worst.taken.movement} look={LOOK_DELTA} label="A worker from another crew giving the same signal" /><figcaption><span>European rules</span><strong className="critical">{LABEL[worst.taken.command]}</strong><span>{sideNote(worst.taken.command)}</span></figcaption></figure>
            <p className="same">Nearly the same movement</p>
          </div>
        </section>

        <section className="how">
          <h2>Three steps before work starts</h2>
          <ol>
            <li><Grid found={found} /><div><h3>Find</h3><p>Gemini describes each filmed movement. Code compares every pair.</p></div></li>
            <li><div className="art swing"><b>{found.clashes.length}</b><svg className="arrow" viewBox="0 0 120 24" aria-hidden="true"><path d="M0 12H112M102 3l11 9-11 9" /></svg><b className="good">0</b></div><div><h3>Agree</h3><p>The app proposes one set with no clashes and little to relearn. Both crews approve it.</p></div></li>
            <li><div className="art"><Worker movement={learned.movement} look={{ ...LOOK_NORTH, vest: "#a3abb0" }} label={`The new shared signal for ${LABEL[learned.command]}`} /></div><div><h3>Check</h3><p>Workers read the changed signals, then give them on camera. Work stays blocked until both crews pass.</p></div></li>
          </ol>
          <small>Pictures compare the US and European rules: {found.clashes.length} clashes before, none between the crews after.</small>
        </section>

        <section className="case">
          <h2>A disputed signal, a lost fingertip</h2>
          <div><p>A hired crane operator saw “hoist”. The rigging crew say the signal was “lower”. They worked for different companies, and the operator did not speak English, the language of the safety talk.</p>
            <p><small>Investigators could not establish which signal was given. <a href={IMCA} target="_blank" rel="noreferrer">IMCA safety flash</a></small></p></div>
        </section>

        <section className="tested">
          <h2>Early evidence, from one kind of real clash</h2>
          <dl>
            <div><dt>5 of 5</dt><dd>planted clashes found in one full run on 24 drawn clips of two invented crews, with 1 false alarm</dd></div>
            <div><dt>10 of 11</dt><dd>clips of real people were readable. Both clashing pairs among them were found, after one correction to the AI instructions</dd></div>
          </dl>
          <p>Signal Clash supports site safety checks. It does not replace them.</p>
        </section>
        <section className="close"><h2>See two crews reach one set</h2>{open}</section>
      </main>
      <footer>Example crews follow the published rules. The second sample pair is invented. Built with the Gemini API.</footer>
    </div>
  );
}

/** The tool's comparison grid, small. */
function Grid({ found }: { found: ReturnType<typeof compareCrews> }) {
  const kind = new Map([...found.alike.map((p) => [pairId(p), "alike"] as const), ...found.shared.map((p) => [pairId(p), "shared"] as const), ...found.clashes.map((p) => [pairId(p), p.severity] as const)]);
  return <svg className="art grid" viewBox={`0 0 ${EU.signals.length * 10} ${OSHA.signals.length * 10}`} role="img" aria-label={`${found.clashes.length} clashes among ${OSHA.signals.length * EU.signals.length} comparisons`}>
    {OSHA.signals.flatMap((a, y) => EU.signals.map((b, x) => <rect key={pairId({ a, b })} x={x * 10 + 0.5} y={y * 10 + 0.5} width="9" height="9" className={kind.get(pairId({ a, b }))} />))}</svg>;
}
