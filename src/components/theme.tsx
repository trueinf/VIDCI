"use client";

import { useEffect, useState } from "react";

/** Day or night. The choice is kept in this browser; the root layout applies it before the first paint. */
export function ThemeToggle({ className = "theme-btn" }: { className?: string }) {
  const [night, setNight] = useState(false);
  useEffect(() => setNight(document.documentElement.dataset.theme === "night"), []);
  const flip = () => {
    const next = !night;
    setNight(next);
    if (next) document.documentElement.dataset.theme = "night";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem("vidci-theme", next ? "night" : "day");
    } catch {
      /* private mode: the choice lasts for this page only */
    }
  };
  return (
    <button type="button" className={className} onClick={flip} aria-pressed={night}>
      <span aria-hidden>{night ? "☀" : "☾"}</span> {night ? "Day theme" : "Night theme"}
    </button>
  );
}
