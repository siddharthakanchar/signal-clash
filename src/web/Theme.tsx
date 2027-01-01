import { useState } from "react";

type Mode = "light" | "dark";
/** index.html sets the starting mode before the page is drawn: the visitor's last choice, or else the device's. */
export function ThemeSwitch() {
  const [mode, setMode] = useState<Mode>(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  const pick = (m: Mode) => {
    document.documentElement.dataset.theme = m;
    try { localStorage.setItem("theme", m); } catch { /* private windows may refuse; the choice then lasts for this visit */ }
    setMode(m);
  };
  return (
    <div className="theme" role="group" aria-label="Light or dark mode">
      <small>Switch light or dark mode</small>
      <div>{(["light", "dark"] as const).map((m) => <button key={m} aria-pressed={m === mode} onClick={() => pick(m)}>{m === "light" ? "Light" : "Dark"}</button>)}</div>
    </div>
  );
}
