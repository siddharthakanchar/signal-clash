# Signal Clash

Finds the hand signals that mean different things to two work crews, before those crews work together.

1. **Crews** show their own signals on video and say what each one means.
2. **Gemini** describes each movement in neutral terms. It is told not to guess the meaning. Each clip is read three times and every detail goes to the majority.
3. **Code** compares the two sets and ranks the clashes by danger.
4. **A solver** finds a shared set with no confusable pair and as little relearning as it can. Both crews must approve it.
5. **Workers** are checked on the signals that changed: reading them, and giving them on camera. The job stays blocked until both crews pass.

**Live app:** https://signal-clash.onrender.com (no sign-in). A short overview leads into the tool, which opens on the clashes between the published US and European crane signals. "Show us your stop" reads one signal of your own and says what each of those crews would take it to mean.

The second pair of crews, North Quay and Delta Ramp, is invented. All sample clips are drawn, by `scripts/make-clips.ts`, not filmed.

## Why it matters

Published standards already disagree. In the US crane standard, one arm held out to the side, palm down, swinging back and forth means "Stop" ([OSHA 1926 Subpart CC, Appendix A](https://osha.gov/laws-regs/regulations/standardnumber/1926/1926SubpartCCAppA)). In the UK regulations that follow the EU directive, one arm held out to the side, palm down, making small slow movements means "Right" or "Left" ([SI 1996/341, Schedule 1](https://legislation.gov.uk/uksi/1996/341/schedule/1/part/IX/made)). The two movements are nearly the same, not identical. We found no accident caused by this pair.

- In a 2026 National Safety Council survey of 376 US crane professionals, about six in ten named inconsistent signalling as a common challenge ([report](https://www.nsc.org/getmedia/1e1c43ef-83dc-4d81-89f7-152b890781f3/wtz-report-certification-crane-ops.pdf)). That is opinion, not a measured error rate.
- When US crane crews use non-standard hand signals, OSHA already requires the signal person, operator and lift director to agree on them before the operation ([1926.1419(c)(2)](https://www.osha.gov/laws-regs/regulations/standardnumber/1926/1926.1419)).

We expect the first user to be the lift director on a US construction site. We have not interviewed any customers.

## Where Gemini is used

Every call is made by the server while the app runs, in `src/server/read.ts`, through the Gemini API's Interactions endpoint with a fixed JSON answer format.

| Step | What Gemini gets | What it returns |
| --- | --- | --- |
| Read a signal, three times | A video clip, sampled at 8 frames a second | Arms, side, position, elbow, palm, hand shape and motion, plus any words spoken |
| Read a signal chart | A PDF or a photo of a crew's own chart | Every signal on it: name, meaning, quoted wording and movement |
| Match the meaning | The crew's own words, in any language | One of the app's commands, or "none of these" |
| Second look | Two clips that look alike, between the crews or inside the agreed set | Whether a worker could mistake one for the other, and why |
| Check a worker | The worker's camera clip | The same movement details, which code compares with the agreed signal |

Doubt is kept, not averaged away. If one of the three readings disagrees on a detail, the code also tests the pair with that value. A clash that only one misread detail could hide goes to the second look.

Answers for the sample clips and charts were recorded once and ship in `recorded/answers.json`, with their date, so opening the samples uses no Gemini calls. "Read it live" asks Gemini again. A visitor's own clip or chart is always read live.

Finding clashes, ranking danger and choosing the shared set are ordinary code in `src/core`, covered by tests.

## Made for the hackathon

Everything in this repository was started on 1 January 2027 for the Gemini New Year Virtual Hackathon. No earlier project or starter template was used. Claude Code was used as a coding assistant. Third-party parts are the npm packages in `package.json`, among them React, Express, Vite and Zod (MIT) and Google's `@google/genai` (Apache 2.0), and the Libre Franklin and Source Serif 4 fonts (SIL OFL 1.1). `package-lock.json` lists the licence of every package.

The MIT licence covers the code, not the quoted rules. The European signal wording comes from UK SI 1996/341 and contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). The US wording comes from OSHA, 29 CFR 1926 Subpart CC, Appendix A, a US federal government work.

## Run it

```
npm install
npm run build
GEMINI_API_KEY=... npm start     # http://localhost:8787
```

Without a key the app opens with the sample crews' scripted movements, and says so. Reading clips and camera checks stay off.

`render.yaml` and the Dockerfile put it online as one free web service on Render. Set `GEMINI_API_KEY` there, never in the repository. Free services sleep after 15 quiet minutes, so until 18 January 2027 the app visits its own status page every 5 minutes to stay awake for judging (`src/server/awake.ts`).

| Command | What it does |
| --- | --- |
| `npm test` | Tests the comparison, danger ranking and solver |
| `npm run clips` | Redraws the sample clips (needs ffmpeg) |
| `npm run record` | Has Gemini read the sample clips and charts once, and keeps the answers |
| `npm run evaluate` | Has Gemini read all 24 clips and scores the result against the planted clashes |

### Results with Gemini, 1 January 2027

`npm run record` has Gemini read all 43 sample clips and both sample charts, and scores them.

- **Two published rules.** The movements in `src/core/standards.ts` were written by hand from the official wording of the US crane signals and the UK regulation that carries over the European ones. From the drawn clips, Gemini found both critical clashes: the US "stop" against the European "right" and "left". The third, moderate clash came from the second look.
- **The same clips read live in the app**, through the Interactions API, for the demo video: both critical clashes again, and 1 false alarm. Gemini read the European "move backwards" as both arms moving side to side, so the rules also flagged it against the US "emergency stop", as critical.
- **The charts alone.** Given only the wording, as a PDF and a picture, Gemini listed all 19 signals, matched 18 of them to the right command, and gave the same two critical clashes.
- **Invented crews.** All 5 planted clashes found, 1 false alarm.
- **Weak spot.** Beckoning and pushing movements are read least well: three of the 19 rule clips were more than 0.3 away from the script on a scale of 0 to 1.

Except for the live run, these used Google's OpenAI-compatible address. All of them used drawings made by us. They show that the method works, not how often it would be right on a real site. Earlier runs:

Drawn sample clips, `gemini-helium`, pass mark set beforehand: all 5 planted clashes found and at most 1 false alarm.

| Version | Runs | Planted clashes found | False alarms |
|---|---|---|---|
| First drawings, one reading per clip | 1 | 5 of 5 | 4 |
| Clearer drawings, one reading | 2 | 5 and 3 of 5 | 1 and 2 |
| Clearer drawings, three readings | 3 | 5 of 5 each time | 1, 2 and 1 |
| Same, with the prompt changed after the first real-people run | 2 | 4 of 5 each time (5 with the second look) | 1 and 1 |

Counts are before the second look unless stated. The drawings were changed after the first run showed which ones were unclear, so this is not a test on unseen clips. The runs used Google's OpenAI-compatible address (`GEMINI_ROUTE=bearer`), not the Interactions API that the app uses by default.

The app runs the second look by itself for every pair that looks alike. Until it finishes, the crews cannot approve the set, and the job stays blocked if a comparison fails. One full run in the browser with Gemini reading all 24 clips found all 5 planted clashes and 1 false alarm.

#### Real people

`npx tsx scripts/evaluate-real.ts <folder>` cuts clips from three openly licensed films listed in `real/clips.json` (download the files from the pages named there) and scores them. The films show a cyclist's turn signals and road flaggers' signals. A cyclist's "turning left" and a flagger's "stop" are the same movement: one arm held straight out to the side.

- First run, 8 clips: the clash was missed. Gemini counted a small tilt of the flagger's wrist as a movement. The prompt now says to ignore small wobbles, tilting wrists and arms that only hold something.
- After that change, 2 runs on 11 clips, 3 of them new: 10 clips were readable. Both readable clashing pairs were found each time, one of them from a new clip, with no false alarms. The eleventh clip (a white sleeve on a washed-out background) was reported as unusable both times, so its two clashing pairs could not be scored.

This is a small test on old, low-resolution film: one cyclist and a few flaggers, and one kind of clash.

With a key on the free Gemini plan, Google may use the clips to improve its products, so tell the people you film.

Settings: `GEMINI_ROUTE=bearer` (sends the key as a Bearer token, needs ffmpeg), `GEMINI_MODEL` (default `gemini-helium`), `PORT`, `CALLS_PER_10_MIN` (Gemini calls per visitor, default 80), `CALLS_PER_DAY` (Gemini calls for everyone together, default 180; about $0.03 a call on a paid key).

## Film credits

Used for testing only; the clips are not in this repository.

- [Biking Hand Signals](https://archive.org/details/bikinghandsignals2005Mar15mpg), James N. Reynolds, [CC BY 2.0](http://creativecommons.org/licenses/by/2.0/), cropped and trimmed.
- [To Warn, Guide, and Protect: An Introduction to Flagging](https://archive.org/details/gov.dot.fhwa.ttp.vh-176), New Mexico State Highway Department, marked CC0 on the page.
- [El Abanderado o Banderillero](https://archive.org/details/gov.dot.fhwa.ttp.vh-250), Utah Department of Transportation, marked CC0 on the page.

## Limits

- It reports the clashes it found. It does not certify that a site is safe.
- Its worker check is not an OSHA signal-person qualification.
- The distance weights and thresholds in `src/core/compare.ts` are design choices, not measured human error rates.
- It covers hand signals only, not whistles, flags or radio words.
