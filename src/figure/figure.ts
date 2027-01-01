import type { Movement } from "../core/types.ts";

/** The subset of canvas the figure needs, so the browser and the clip maker share one drawing. */
export type Ctx = Pick<CanvasRenderingContext2D, "save" | "restore" | "beginPath" | "moveTo" | "lineTo" | "arc" | "ellipse" | "roundRect" | "stroke" | "fill" | "fillRect" | "translate" | "rotate" | "scale" | "closePath" | "quadraticCurveTo"> & {
  fillStyle: unknown; strokeStyle: unknown; lineWidth: number; lineCap: unknown; lineJoin: unknown;
};
export type Look = { vest: string; stripe: string; helmet: string; sleeve: string; trousers: string; skin: string; palm: string; back: string; ground?: string; sky?: string };
export const LOOK_NORTH: Look = { vest: "#7db32f", stripe: "#eef3e4", helmet: "#ffffff", sleeve: "#7c8a92", trousers: "#5d6a72", skin: "#b9835a", palm: "#ffd23f", back: "#e2602c" };
export const LOOK_DELTA: Look = { vest: "#1a7f92", stripe: "#e6f1f3", helmet: "#f2c230", sleeve: "#9a8f82", trousers: "#70675c", skin: "#8a5a3b", palm: "#ffd23f", back: "#e2602c" };

type P = { x: number; y: number };
const UPPER = 46, FORE = 44;
const TAU = Math.PI * 2;

/** Where the hand rests, for an arm that sits on the +x side of the body (shoulder at 0,0; y grows down). */
function rest(m: Movement): P {
  const bent = m.elbow === "bent";
  switch (m.position) {
    case "overhead": return bent ? { x: 30, y: -58 } : m.motion === "circle" ? { x: 8, y: -70 } : { x: 10, y: -88 };
    case "side": return bent ? { x: 58, y: -6 } : { x: 89, y: 0 };
    case "front": return bent ? { x: m.motion === "sweep-in" ? 2 : 6, y: 26 } : { x: -12, y: 24 };
    case "chest": return m.arms === "both" ? { x: -14, y: 34 } : { x: 6, y: 30 };
    case "waist": return m.arms === "both" ? { x: -16, y: 66 } : { x: 4, y: 66 };
    case "down": return bent ? { x: 30, y: 62 } : m.motion === "none" ? { x: 30, y: 84 } : { x: 32, y: 60 };
    case "head": return { x: -6, y: -38 };
  }
}

/** A slow stroke one way and a quick return, so the direction of a sweep can be seen. */
const beckon = (t: number) => (t < 0.7 ? (1 - Math.cos((t / 0.7) * Math.PI)) / 2 : 1 - (t - 0.7) / 0.3);

/** Movement over time; t runs 0..1 over one repetition. */
function offset(m: Movement, t: number): P {
  const s = Math.sin(t * TAU), c = Math.cos(t * TAU), ease = (1 - c) / 2;
  const big = m.elbow === "straight" ? 1 : 0.8;
  switch (m.motion) {
    case "side-to-side": return m.position === "side" ? { x: -50 * ease, y: 0 } : { x: 24 * s * big, y: 0 };
    case "up-down": return { x: 0, y: 26 * s * big };
    case "circle": return { x: 17 * c, y: 15 * s };
    case "sweep-in": return { x: 12 - 16 * beckon(t), y: 8 - 24 * beckon(t) };
    // A small, slow move to the side: the arm is already out, so only its last stretch is seen.
    case "sweep-out": if (m.position === "side") return { x: -24 * (1 - beckon(t)), y: 0 }; return { x: 66 * beckon(t), y: -14 * beckon(t) };
    case "tap": return { x: 14 * (1 - Math.abs(s)), y: 0 };
    default: return { x: 0, y: 0 };
  }
}

function elbowFor(h: P, prefer: number): { elbow: P; hand: P } {
  const d = Math.min(Math.hypot(h.x, h.y) || 1, UPPER + FORE - 0.5);
  const u = { x: h.x / (Math.hypot(h.x, h.y) || 1), y: h.y / (Math.hypot(h.x, h.y) || 1) };
  const along = (UPPER ** 2 - FORE ** 2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2)) * prefer;
  return { hand: { x: u.x * d, y: u.y * d }, elbow: { x: u.x * along - u.y * off, y: u.y * along + u.x * off } };
}

function glove(c: Ctx, m: Movement, look: Look, angle: number, t: number) {
  const open = m.motion === "open-close" ? Math.sin(t * TAU) > 0 : m.hand === "open";
  const showsPalm = m.palm === "forward" || m.palm === "up";
  const edge = open && (m.palm === "down" || m.palm === "up");
  c.fillStyle = open && showsPalm ? look.palm : look.back;
  c.strokeStyle = c.fillStyle;
  c.lineCap = "round";
  if (!open) {
    c.beginPath(); c.arc(0, 0, 9, 0, TAU); c.fill();
    c.lineWidth = 6;
    const up = m.hand === "thumb-up" ? -1 : m.hand === "thumb-down" ? 1 : 0;
    if (up) { c.beginPath(); c.moveTo(0, 0); c.lineTo(0, up * 20); c.stroke(); }
    if (m.hand === "index") {
      const dir = m.position === "down" ? 1 : -1;
      // With the arm out to the side, the finger points along it.
      const out = m.position === "side" && m.motion === "none";
      c.beginPath(); c.moveTo(0, 0); c.lineTo(out ? 21 * Math.cos(angle) : 0, out ? 21 * Math.sin(angle) : dir * 21); c.stroke();
    }
    return;
  }
  c.save();
  if (edge) {
    // Flat hand seen edge-on: dark back above and bright palm below, or the reverse.
    c.rotate(m.position === "side" || m.position === "overhead" ? angle : 0);
    const flip = m.position === "side" && Math.cos(angle) < 0 ? -1 : 1;
    const top = (m.palm === "down" ? look.back : look.palm), bottom = (m.palm === "down" ? look.palm : look.back);
    c.fillStyle = top; c.beginPath(); c.roundRect(-4, flip > 0 ? -5 : 0, 27, 5, 2); c.fill();
    c.fillStyle = bottom; c.beginPath(); c.roundRect(-4, flip > 0 ? 0 : -5, 27, 5, 2); c.fill();
  } else {
    if (m.position === "side") c.rotate(angle + Math.PI / 2);
    if (m.palm === "inward") {
      // A palm facing the body's midline is seen from its edge: closed fingers, thumb toward the viewer.
      c.beginPath(); c.roundRect(-6, -27, 12, 34, 6); c.fill();
      c.strokeStyle = "#a83f16"; c.lineWidth = 5;
      c.beginPath(); c.moveTo(0, 2); c.lineTo(1, -10); c.stroke();
      c.restore();
      return;
    }
    c.beginPath(); c.roundRect(-8, -10, 16, 17, 5); c.fill();
    c.lineWidth = 3.6;
    for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-6 + i * 4, -8); c.lineTo(-7.5 + i * 5, -21); c.stroke(); }
    c.beginPath(); c.moveTo(6, 2); c.lineTo(13, -6); c.stroke();
  }
  c.restore();
}

function arm(c: Ctx, m: Movement | null, look: Look, screenSide: 1 | -1, t: number) {
  c.save();
  c.translate(screenSide * 27, -52);
  c.scale(screenSide, 1);
  const target = m ? (() => { const r = rest(m), o = offset(m, t); return { x: r.x + o.x, y: r.y + o.y }; })() : { x: 12, y: 86 };
  const high = target.y < -20;
  // A straight arm swings from the shoulder; one held toward the viewer looks shorter.
  const swingsForward = m?.position === "side" && (m.motion === "side-to-side" || m.motion === "sweep-out");
  const toViewer = (m?.position === "front" && m.elbow === "straight") || swingsForward;
  const straight = m?.elbow === "straight";
  const reach = Math.hypot(target.x, target.y) || 1, full = UPPER + FORE - 1;
  const { elbow, hand } = straight
    ? (() => { const f = toViewer || m?.motion === "circle" || m?.motion === "up-down" ? Math.min(1, full / reach) : full / reach; const e = { x: target.x * f, y: target.y * f }; return { hand: e, elbow: { x: e.x / 2, y: e.y / 2 } }; })()
    : elbowFor(target, high ? 1
      // Sweeping out from the chest, the elbow drops as the hand leaves the body.
      : m?.motion === "sweep-out" ? Math.min(1, Math.max(-1, (target.x - 6) / 20 - 1)) : -1);
  c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = look.sleeve; c.lineWidth = 15;
  c.beginPath(); c.moveTo(0, 0); c.lineTo(elbow.x, elbow.y); c.lineTo(hand.x, hand.y); c.stroke();
  const angle = Math.atan2(hand.y - elbow.y, hand.x - elbow.x);
  c.translate(hand.x + Math.cos(angle) * 6, hand.y + Math.sin(angle) * 6);
  const pulling = m?.motion === "sweep-in";
  if (toViewer || pulling) {
    // Nearer the viewer, the hand looks bigger.
    const near = swingsForward ? 1 + (0.6 * (89 - target.x)) / 50 : pulling ? 1.6 - 0.6 * beckon(t) : 1.6;
    c.scale(near, near);
  }
  if (m) glove(c, m, look, angle, t);
  else { c.fillStyle = look.back; c.beginPath(); c.arc(0, 2, 8, 0, TAU); c.fill(); }
  c.restore();
}

/** Draws a worker facing the viewer. `seconds` drives the motion. */
export function drawWorker(c: Ctx, w: number, h: number, m: Movement, look: Look, seconds: number, period = 1.1) {
  const t = (seconds / period) % 1;
  if (look.sky) { c.fillStyle = look.sky; c.fillRect(0, 0, w, h); }
  if (look.ground) { c.fillStyle = look.ground; c.fillRect(0, h * 0.86, w, h * 0.14); }
  c.save();
  c.translate(w / 2, h * 0.57);
  const k = Math.min(w / 270, h / 330);
  c.scale(k, k);
  // Legs
  c.strokeStyle = look.trousers; c.lineWidth = 19; c.lineCap = "round";
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 12, 34); c.lineTo(s * 15, 112); c.stroke(); }
  c.fillStyle = "#6b4a2f";
  for (const s of [-1, 1]) { c.beginPath(); c.roundRect(s * 17 - 13, 110, 26, 13, 5); c.fill(); }
  // The viewer sees the signaller's right arm on screen left.
  const uses = (side: "left" | "right") => m.arms === "both" || m.side === side;
  const behind = (["right", "left"] as const).filter((s) => !uses(s));
  const inFront = (["right", "left"] as const).filter(uses);
  for (const s of behind) arm(c, null, look, s === "right" ? -1 : 1, t);
  // Torso and vest
  c.fillStyle = look.sleeve; c.beginPath(); c.roundRect(-30, -64, 60, 104, 14); c.fill();
  c.fillStyle = look.vest; c.beginPath(); c.roundRect(-28, -62, 56, 98, 10); c.fill();
  c.fillStyle = look.stripe; c.fillRect(-28, -8, 56, 8); c.fillRect(-28, 12, 56, 8);
  c.fillRect(-18, -62, 7, 54); c.fillRect(11, -62, 7, 54);
  // Head
  c.fillStyle = look.skin; c.fillRect(-7, -74, 14, 14);
  c.beginPath(); c.ellipse(0, -88, 17, 20, 0, 0, TAU); c.fill();
  c.fillStyle = "#1c1c1c"; for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 6, -88, 2, 0, TAU); c.fill(); }
  c.fillStyle = look.helmet; c.beginPath(); c.arc(0, -95, 20, Math.PI, 0); c.closePath(); c.fill();
  c.beginPath(); c.roundRect(-25, -97, 50, 5, 2); c.fill();
  for (const s of inFront) arm(c, m, look, s === "right" ? -1 : 1, t);
  c.restore();
}
