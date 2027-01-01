import type { Command, Crew, Movement, Signal } from "./types.ts";

/**
 * Two published standards, read by hand from their official wording into the app's neutral terms.
 * `quote` is the wording itself, spelling included. Where the text leaves a detail open, the movement says "unclear" or takes the plain reading.
 */
const m = (arms: Movement["arms"], side: Movement["side"], position: Movement["position"], elbow: Movement["elbow"],
  palm: Movement["palm"], hand: Movement["hand"], motion: Movement["motion"]): Movement => ({ arms, side, position, elbow, palm, hand, motion });
const standard = (id: string, name: string, source: Crew["source"], rows: [Command, string, Movement, string][]): Crew => ({
  id, name, language: "English", source,
  signals: rows.map(([command, words, movement, quote]): Signal => ({ id: `${id}-${command}`, command, words, movement, quote, clip: `/clips/${id}-${command}.mp4` })),
});

/** Left out, because the app has no matching command: telescoping the boom, combined boom and load signals, choosing a hoist, "move slowly" (it modifies another signal), crawler and trolley travel. */
export const OSHA = standard("osha", "US crane crew", { title: "OSHA 29 CFR 1926 Subpart CC, Appendix A", url: "https://www.osha.gov/laws-regs/regulations/standardnumber/1926/1926SubpartCCAppA" }, [
  ["stop", "Stop", m("one", "right", "side", "straight", "down", "open", "side-to-side"), "With arm extended horizontally to the side, palm down, arm is swung back and fourth."],
  ["emergency-stop", "Emergency stop", m("both", "both", "side", "straight", "down", "open", "side-to-side"), "With both arms extended horizontally to the side, palms down, arms are swung back and fourth."],
  ["raise", "Hoist", m("one", "right", "head", "bent", "unclear", "index", "circle"), "With upper arm extended to the side, forearm and index finger pointing straight up, hand and finger make small circles."],
  ["lower", "Lower", m("one", "right", "down", "straight", "unclear", "index", "circle"), "With arms and index finger pointing down, hand and finger make small circles."],
  ["rotate", "Swing", m("one", "right", "side", "straight", "unclear", "index", "none"), "With arm extended horizontally, index finger points in direction that boom is to swing."],
  ["boom-up", "Raise boom", m("one", "right", "side", "straight", "unclear", "thumb-up", "none"), "With arm extended horizontally to the side, thumb points up with other finger closed."],
  ["boom-down", "Lower boom", m("one", "right", "side", "straight", "unclear", "thumb-down", "none"), "With arm extended horizontally to the side, thumb down with other fingers closed."],
  ["travel", "Travel", m("one", "right", "front", "straight", "forward", "open", "sweep-out"), "With all fingers pointing up, arm is extended horizontally out and back to make a pushing motion in the direction of travel."],
  ["secure-load", "Dog everything", m("both", "both", "waist", "bent", "unclear", "other", "none"), "Hands hel together at waist level."],
]);

/** Left out: "slow" and "quick", which modify other signals, and the two distance signals. Right and left are the signaller's own. */
export const EU = standard("eu", "European crew", { title: "UK SI 1996/341, Schedule 1 Part IX, which carries over EU Directive 92/58/EEC, Annex IX", url: "https://www.legislation.gov.uk/uksi/1996/341/schedule/1/made" }, [
  ["attention", "Start", m("both", "both", "side", "straight", "forward", "open", "none"), "both arms are extended horizontally with the palms facing forwards"],
  ["stop", "Stop", m("one", "right", "overhead", "straight", "forward", "open", "none"), "the right arm points upwards with the palm facing forwards."],
  ["finished", "End", m("both", "both", "chest", "bent", "unclear", "other", "none"), "both hands are clasped at chest height."],
  ["raise", "Raise", m("one", "right", "overhead", "straight", "forward", "open", "circle"), "the right arm points upwards with the palm facing forward and slowly makes a circle."],
  ["lower", "Lower", m("one", "right", "down", "straight", "inward", "open", "circle"), "the right arm points downwards with the palm facing inwards and slowly makes a circle."],
  ["come-closer", "Move forwards", m("both", "both", "front", "bent", "up", "open", "sweep-in"), "both arms are bent with the palms facing upwards, and the forearms make slow movements towards the body."],
  ["move-away", "Move backwards", m("both", "both", "front", "bent", "down", "open", "sweep-out"), "both arms are bent with the palms facing downwards, and the forearms make slow movements away from the body."],
  // "Small movements to the right" is one-way, so it is read as sweeping out, not as OSHA's swing back and forth.
  ["move-right", "Right", m("one", "right", "side", "straight", "down", "open", "sweep-out"), "the right arm is extended more or less horizontally with palm facing downwards and slowly makes small movements to the right."],
  ["move-left", "Left", m("one", "left", "side", "straight", "down", "open", "sweep-out"), "the left arm is extended more or less horizontally with palm facing downwards and slowly makes small movements to the left."],
  ["emergency-stop", "Danger", m("both", "both", "overhead", "straight", "forward", "open", "none"), "both arms points upwards with the palms facing forwards."],
]);
