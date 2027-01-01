import { useEffect, useMemo, useRef, useState } from "react";
import { pairId, type Pair } from "../core/compare.ts";
import * as api from "./api.ts";

export type Look = { state: "running" } | { state: "failed"; reason: string } | { state: "done"; confusable: boolean; reason: string; recorded?: string };
const AT_ONCE = 3;
/** Keyed by the clips, not the signals, so a replaced signal is looked at again. */
const keyOf = (p: Pair) => `${p.a.clip}|${p.b.clip}`;

/** Has Gemini compare the clips of every pair that looks alike, without being asked. */
export function useSecondLook(alike: Pair[], on: boolean) {
  const [looks, setLooks] = useState<Record<string, Look>>({});
  const asked = useRef(new Set<string>()), queue = useRef<{ p: Pair; live: boolean }[]>([]), running = useRef(0);
  const pairs = useMemo(() => alike.filter((p) => p.a.clip && p.b.clip), [alike]);

  const pump = () => {
    while (running.current < AT_ONCE && queue.current.length) {
      const { p, live } = queue.current.shift()!, set = (l: Look) => setLooks((s) => ({ ...s, [keyOf(p)]: l }));
      running.current++;
      Promise.all([api.fetchClip(p.a.clip!), api.fetchClip(p.b.clip!)]).then(([a, b]) => api.look(a, b, live))
        .then((r) => set({ state: "done", ...r }), (e: Error) => set({ state: "failed", reason: e.message }))
        .finally(() => { running.current--; pump(); });
    }
  };
  const ask = (list: Pair[], live = false) => {
    if (!list.length) return;
    for (const p of list) asked.current.add(keyOf(p));
    setLooks((s) => ({ ...s, ...Object.fromEntries(list.map((p) => [keyOf(p), { state: "running" } as Look])) }));
    queue.current.push(...list.map((p) => ({ p, live })));
    pump();
  };
  useEffect(() => { if (on) ask(pairs.filter((p) => !asked.current.has(keyOf(p)))); }, [pairs, on]);

  const of = (p: Pair): Look | undefined => looks[keyOf(p)];
  const confirmedIds = pairs.filter((p) => { const l = of(p); return l?.state === "done" && l.confusable; }).map(pairId).sort().join(" ");
  return {
    of,
    confirmed: useMemo(() => new Set(confirmedIds ? confirmedIds.split(" ") : []), [confirmedIds]),
    confirmedIds,
    total: pairs.length,
    /** Pairs without two clips, such as signals from a chart. Nobody has compared these. */
    unseen: alike.length - pairs.length,
    open: on ? pairs.filter((p) => { const l = of(p); return !l || l.state === "running"; }).length : 0,
    failed: pairs.filter((p) => of(p)?.state === "failed").length,
    /** The day of the stored answers in use, if any, and a way to ask Gemini again. */
    stored: pairs.map(of).flatMap((l) => (l?.state === "done" && l.recorded ? [l.recorded] : []))[0],
    live: () => ask(pairs, true),
    retry: () => ask(pairs.filter((p) => of(p)?.state === "failed")),
  };
}
export type SecondLook = ReturnType<typeof useSecondLook>;
