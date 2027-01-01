/** A movement, described in neutral terms. It never contains a meaning. */
export const ARMS = ["one", "both"] as const;
export const SIDES = ["left", "right", "both"] as const;
export const POSITIONS = ["overhead", "side", "front", "chest", "waist", "down", "head"] as const;
export const ELBOWS = ["straight", "bent"] as const;
export const PALMS = ["up", "down", "forward", "back", "inward", "unclear"] as const;
export const HANDS = ["open", "fist", "index", "thumb-up", "thumb-down", "other", "unclear"] as const;
export const MOTIONS = ["none", "side-to-side", "up-down", "circle", "sweep-in", "sweep-out", "open-close", "tap", "other"] as const;

export type Movement = {
  arms: (typeof ARMS)[number];
  /** The signaller's own side. */
  side: (typeof SIDES)[number];
  position: (typeof POSITIONS)[number];
  elbow: (typeof ELBOWS)[number];
  palm: (typeof PALMS)[number];
  hand: (typeof HANDS)[number];
  motion: (typeof MOTIONS)[number];
};

export const COMMANDS = [
  "stop", "emergency-stop", "raise", "lower", "move-left", "move-right",
  "come-closer", "move-away", "slow-down", "attention", "rotate", "secure-load", "finished",
  "boom-up", "boom-down", "travel",
] as const;
export type Command = (typeof COMMANDS)[number];

/** Other values a detail may have: what a minority of readings said, or what Gemini gave a real chance. */
export type Doubt = Partial<Record<keyof Movement, string[]>>;

export type Signal = {
  id: string;
  command: Command;
  /** What the crew said, in its own words. */
  words: string;
  movement: Movement;
  clip?: string;
  doubt?: Doubt;
  /** The official wording, when the signal comes from a published standard or the crew's own chart. */
  quote?: string;
};
export type Source = { title: string; url: string };
export type Crew = { id: string; name: string; language: string; signals: Signal[]; source?: Source };

export const LABEL: Record<Command, string> = {
  stop: "Stop", "emergency-stop": "Emergency stop", raise: "Raise", lower: "Lower",
  "move-left": "Move left", "move-right": "Move right", "come-closer": "Come closer",
  "move-away": "Move away", "slow-down": "Slow down", attention: "Attention",
  rotate: "Rotate", "secure-load": "Secure the load", finished: "Finished",
  "boom-up": "Raise the boom", "boom-down": "Lower the boom", travel: "Travel",
};
