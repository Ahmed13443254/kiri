import React from "react";
import ReactDOM from "react-dom/client";
import { Shell } from "./components/Shell";
import { ErrorBoundary } from "./components/ErrorBoundary";

import "./tokens.css";
import "./css/shell.css";
import "./css/transcript.css";
import "./css/primitives.css";
import "./css/workspace.css";
import "./lib/i18n.en";

// The store applies the persisted language on import; importing it here only
// guarantees that happens before the first paint rather than on first render.
import "./lib/store";

try {
  const stored = localStorage.getItem("kiri.theme");
  if (stored === "light" || stored === "dark" || stored === "system") {
    document.documentElement.setAttribute("data-theme", stored);
  } else {
    document.documentElement.setAttribute("data-theme", "dark");
  }
  const custom = localStorage.getItem("kiri.theme.custom");
  if (custom) {
    const c = JSON.parse(custom) as { bg?: string; fg?: string; accent?: string };
    const root = document.documentElement;
    if (c.bg && /^#[0-9a-fA-F]{6}$/.test(c.bg)) root.style.setProperty("--k-bg", c.bg);
    if (c.fg && /^#[0-9a-fA-F]{6}$/.test(c.fg)) root.style.setProperty("--k-text", c.fg);
    if (c.accent && /^#[0-9a-fA-F]{6}$/.test(c.accent)) root.style.setProperty("--k-accent", c.accent);
  }
} catch {
  /* storage can be unavailable */
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <Shell />
    </ErrorBoundary>
  </React.StrictMode>,
);
