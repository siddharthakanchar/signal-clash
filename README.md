# Signal Clash

Finds the hand signals that mean different things to two work crews, before those crews work together.

1. **Crews** show their own signals on video and say what each one means.
2. **Gemini** describes each movement in neutral terms. It is told not to guess the meaning.
3. **Code** compares the two sets and ranks the clashes by danger.
4. **A solver** finds a shared set with no confusable pair and as little relearning as it can. Both crews must approve it.
5. **Workers** are checked on the signals that changed: reading them, and giving them on camera. The job stays blocked until both crews pass.

Started on 1 January 2027 for the Gemini New Year Virtual Hackathon. The two sample crews are invented, and their clips are drawn by `scripts/make-clips.ts`, not filmed.

## Run it

```
npm install
npm run build
GEMINI_API_KEY=... npm start     # http://localhost:8787
```

Without a key the app opens with the sample crews' scripted movements, and says so. Reading clips and camera checks stay off.

| Command | What it does |
| --- | --- |
| `npm test` | Tests the comparison, danger ranking and solver |
| `npm run clips` | Redraws the sample clips (needs ffmpeg) |
| `npm run evaluate` | Has Gemini read all 24 clips and scores the result against the planted clashes |

Settings: `GEMINI_MODEL` (default `gemini-helium`), `PORT`, `CALLS_PER_10_MIN` (per visitor, default 80).

## Limits

- It reports the clashes it found. It does not certify that a site is safe.
- The distance weights and thresholds in `src/core/compare.ts` are design choices, not measured human error rates.
- It covers hand signals only, not whistles, flags or radio words.
