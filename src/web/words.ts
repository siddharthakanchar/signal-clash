import type { Command, Movement } from "../core/types.ts";

const ARMS = { left: "Left arm", right: "Right arm", both: "Both arms" };
const WHERE: Record<Movement["position"], string> = { overhead: "overhead", side: "out to the side", front: "in front", chest: "at the chest", waist: "at the waist", down: "low", head: "at the head" };
const HAND: Partial<Record<Movement["hand"], string>> = { open: "open hand", fist: "fist", index: "finger pointing", "thumb-up": "thumb up", "thumb-down": "thumb down" };
const PALM: Partial<Record<Movement["palm"], string>> = { up: "palm up", down: "palm down", forward: "palm forward", back: "palm to self", inward: "palm inward" };
const MOTION: Record<Movement["motion"], string> = { none: "held still", "side-to-side": "side to side", "up-down": "up and down", circle: "circling", "sweep-in": "sweeping in", "sweep-out": "sweeping out", "open-close": "opening and closing", tap: "tapping", other: "moving" };

/** A movement in plain words, for paper, screen readers and still pictures. It never gives the meaning away. */
export const describe = (m: Movement) => [
  `${ARMS[m.side]} ${m.elbow} ${WHERE[m.position]}`, m.hand === "open" ? PALM[m.palm] ?? HAND.open : HAND[m.hand], MOTION[m.motion],
].filter(Boolean).join(", ");

/** Left and right belong to the person signalling, which looks reversed to whoever faces them. */
export const sideNote = (c: Command) => (c === "move-left" ? "signaller’s left" : c === "move-right" ? "signaller’s right" : undefined);

/** "2027-01-01" as "1 January 2027". */
export const onDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
