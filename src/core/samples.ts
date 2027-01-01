import type { Command, Crew, Movement, Signal } from "./types.ts";

const m = (arms: Movement["arms"], side: Movement["side"], position: Movement["position"], elbow: Movement["elbow"],
  palm: Movement["palm"], hand: Movement["hand"], motion: Movement["motion"]): Movement => ({ arms, side, position, elbow, palm, hand, motion });
const crew = (id: string, name: string, language: string, rows: [Command, string, Movement][]): Crew => ({
  id, name, language,
  signals: rows.map(([command, words, movement]): Signal => ({ id: `${id}-${command}`, command, words, movement, clip: `/clips/${id}-${command}.mp4` })),
});

/** Two invented crews. The movements below are the script the clips were drawn from. */
export const NORTH = crew("north", "North Quay", "English", [
  ["stop", "Stop", m("one", "right", "side", "straight", "down", "open", "side-to-side")],
  ["emergency-stop", "Emergency stop", m("both", "both", "side", "straight", "down", "open", "side-to-side")],
  ["raise", "Raise the load", m("one", "right", "overhead", "straight", "unclear", "index", "circle")],
  ["lower", "Lower the load", m("one", "right", "down", "straight", "unclear", "index", "circle")],
  ["move-left", "Go left", m("one", "left", "chest", "bent", "inward", "open", "sweep-out")],
  ["move-right", "Go right", m("one", "right", "chest", "bent", "inward", "open", "sweep-out")],
  ["come-closer", "Come to me", m("both", "both", "front", "bent", "back", "open", "sweep-in")],
  ["move-away", "Back off", m("both", "both", "front", "bent", "forward", "open", "up-down")],
  ["slow-down", "Slow down", m("one", "right", "front", "straight", "down", "open", "up-down")],
  ["attention", "Watch me", m("one", "right", "overhead", "straight", "forward", "open", "none")],
  ["rotate", "Turn the load", m("one", "right", "chest", "bent", "unclear", "index", "circle")],
  ["finished", "All done", m("both", "both", "waist", "bent", "inward", "open", "none")],
]);
export const DELTA = crew("delta", "Delta Ramp", "Spanish", [
  ["stop", "Alto", m("one", "right", "overhead", "bent", "unclear", "fist", "none")],
  ["emergency-stop", "Parada de emergencia", m("both", "both", "overhead", "straight", "forward", "open", "none")],
  ["raise", "Subir la carga", m("one", "right", "side", "straight", "unclear", "thumb-up", "none")],
  ["lower", "Bajar la carga", m("one", "right", "down", "straight", "down", "open", "up-down")],
  ["move-left", "A la izquierda", m("one", "left", "side", "straight", "down", "open", "side-to-side")],
  ["move-right", "A la derecha", m("one", "right", "side", "straight", "down", "open", "side-to-side")],
  ["come-closer", "Acércate", m("both", "both", "front", "bent", "back", "open", "sweep-in")],
  ["move-away", "Aléjate", m("one", "right", "front", "straight", "down", "open", "up-down")],
  ["slow-down", "Más despacio", m("one", "right", "overhead", "straight", "unclear", "index", "circle")],
  ["attention", "Atención", m("both", "both", "side", "straight", "forward", "open", "none")],
  ["secure-load", "Asegurar la carga", m("both", "both", "chest", "bent", "unclear", "fist", "tap")],
  ["finished", "Terminado", m("one", "right", "overhead", "straight", "forward", "open", "none")],
]);

/** What was planted, written down before any comparison was run. */
export const PLANTED = {
  clashes: [
    ["stop", "move-left"], ["stop", "move-right"], ["raise", "slow-down"], ["slow-down", "move-away"], ["attention", "finished"],
  ],
  lookAlikes: [["emergency-stop", "attention"], ["attention", "stop"], ["attention", "emergency-stop"]],
  missing: { north: ["secure-load"], delta: ["rotate"] },
} satisfies { clashes: [Command, Command][]; lookAlikes: [Command, Command][]; missing: Record<string, Command[]> };
