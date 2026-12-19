"use client";

import { useEffect, useState } from "react";

/**
 * The second half of the dashboard greeting, turning through what TaskPilot is
 * for — the board, billing, the team, the catalogue, the shop — so the first
 * line on the page says what the app does.
 *
 * The first phrase is what the server renders; the rest follow in the browser.
 * Screen readers hear the first one only, rather than a sentence that keeps
 * changing under them. Holds still under reduced motion.
 */
const PHRASES = [
  "what's on the board today?",
  "which invoice goes out next?",
  "who's collecting payments today?",
  "what should the team pick up?",
  "anything new for the catalogue?",
  "ready to close a few tasks?",
] as const;

const HOLD_MS = 3400;

export function GreetingRotator() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % PHRASES.length), HOLD_MS);
    return () => window.clearInterval(t);
  }, []);

  return (
    <span className="relative inline-block">
      <span className="sr-only">{PHRASES[0]}</span>
      <span
        key={index}
        aria-hidden
        className="greeting-swap inline-block bg-gradient-to-r from-primary via-sky-500 to-violet-500 bg-clip-text text-transparent"
      >
        {PHRASES[index]}
      </span>
    </span>
  );
}
