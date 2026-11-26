import { useEffect, useState } from "react";

export type ThemeChoice = "light" | "dark";
const KEY = "beam-fea-theme";

function initial(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch { /* storage blocked */ }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Resolved theme, written to <html data-theme>. Remembered per browser; defaults to the OS setting. */
function apply(t: ThemeChoice) {
  // Set synchronously: Plotly reads CSS variables while drawing, in effects that run before this hook's.
  document.documentElement.dataset.theme = t;
  return t;
}

export function useTheme() {
  const [theme, setTheme] = useState<ThemeChoice>(() => apply(initial()));
  useEffect(() => {
    try { localStorage.setItem(KEY, theme); } catch { /* storage blocked */ }
  }, [theme]);
  return { theme, toggle: () => setTheme((t) => apply(t === "dark" ? "light" : "dark")) };
}
