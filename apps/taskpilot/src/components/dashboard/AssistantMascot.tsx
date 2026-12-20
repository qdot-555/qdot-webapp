"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { askableStarters } from "@/lib/help/page-starters";
import { askAssistant } from "@/lib/help/use-help-assistant";
import { cn } from "@/lib/utils";

/**
 * The assistant's face on the dashboard: a speech bubble that floats, blinks,
 * and glances toward the pointer.
 *
 * Bring the pointer close and it perks up — eyes wide, a little hop — and offers
 * something to ask, a different one every few seconds. Click the offer and it is
 * asked; click the face for another. While the ask box has focus it looks down at
 * it. The offers are the suggestions the Ask panel makes across the app
 * (`askableStarters`), each one a question the assistant really answers.
 *
 * Movement stops for anyone who has asked their system for less of it.
 */

type Mood = "idle" | "near" | "happy";

/** How close, in pixels from its centre, the pointer must come to wake it. */
const WAKE_DISTANCE = 230;
/** How long each offer stays before the next. */
const OFFER_MS = 3800;

export function AssistantMascot({ name, className }: { name?: string; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [mood, setMood] = useState<Mood>("idle");
  const [offerOpen, setOfferOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const hideTimer = useRef<number | undefined>(undefined);
  const happyTimer = useRef<number | undefined>(undefined);
  // Whether the pointer is near, kept where the cheer's timeout can read it.
  const nearRef = useRef(false);
  // The offer stays put while the pointer or focus is on it, so it cannot
  // change under a click.
  const [held, setHeld] = useState(false);

  const offers = useMemo(() => askableStarters(), []);
  const offer = offers[index % Math.max(offers.length, 1)];
  const started = useRef(false);

  const show = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    // A random first offer on every visit, so it does not always open with the
    // same one. Chosen on first waking rather than on render, so the server's
    // render and the browser's agree.
    if (!started.current) {
      started.current = true;
      setIndex(Math.floor(Math.random() * offers.length));
    }
    setOfferOpen(true);
  }, [offers.length]);
  const hideSoon = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    // A moment's grace, so the pointer can travel from the face to the bubble.
    hideTimer.current = window.setTimeout(() => setOfferOpen(false), 1400);
  }, []);

  // Pupils follow the pointer; coming close wakes it.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = el.getBoundingClientRect();
        const dx = e.clientX - (box.left + box.width / 2);
        const dy = e.clientY - (box.top + box.height / 2);
        const len = Math.hypot(dx, dy) || 1;
        if (!still && !el.dataset.typing) {
          const reach = Math.min(len / 200, 1) * 2.6;
          el.style.setProperty("--look-x", `${((dx / len) * reach).toFixed(2)}px`);
          el.style.setProperty("--look-y", `${((dy / len) * reach).toFixed(2)}px`);
        }
        const near = len < WAKE_DISTANCE;
        if (near !== nearRef.current) {
          nearRef.current = near;
          setMood((m) => (m === "happy" ? m : near ? "near" : "idle"));
          if (near) show();
          else hideSoon();
        }
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, [show, hideSoon]);

  // While someone types in the ask box, it watches the box.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const isBox = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest(".ask-glow");
    const onIn = (e: FocusEvent) => {
      if (!isBox(e.target)) return;
      el.dataset.typing = "1";
      el.style.setProperty("--look-x", "0px");
      el.style.setProperty("--look-y", "2.6px");
    };
    const onOut = (e: FocusEvent) => {
      if (isBox(e.target)) delete el.dataset.typing;
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);

  // A new offer every few seconds while one is showing.
  useEffect(() => {
    if (!offerOpen || held || offers.length < 2) return;
    const t = window.setInterval(() => setIndex((i) => i + 1), OFFER_MS);
    return () => window.clearInterval(t);
  }, [offerOpen, held, offers.length]);

  useEffect(
    () => () => {
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(happyTimer.current);
    },
    []
  );

  const cheer = () => {
    setMood("happy");
    window.clearTimeout(happyTimer.current);
    // Back to however close the pointer is now, not always "near".
    happyTimer.current = window.setTimeout(() => setMood(nearRef.current ? "near" : "idle"), 900);
  };

  const askOffer = () => {
    if (!offer) return;
    cheer();
    setOfferOpen(false);
    void askAssistant(offer.text, { name });
  };

  return (
    <div
      ref={root}
      data-mood={mood}
      className={cn("mascot relative h-20 w-20", className)}
      onMouseEnter={show}
      onMouseLeave={hideSoon}
    >
      <span className="mascot-halo absolute inset-1 rounded-full" aria-hidden />
      <button
        type="button"
        onClick={() => {
          cheer();
          setIndex((i) => i + 1);
          show();
        }}
        onFocus={show}
        onBlur={hideSoon}
        aria-label="Suggest something to ask"
        className="relative block h-full w-full rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      >
        <svg viewBox="0 0 80 80" className="mascot-body h-full w-full drop-shadow-[0_10px_18px_rgba(0,0,0,0.18)]" aria-hidden>
          <defs>
            <linearGradient id="mascot-fill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--mascot-a)" />
              <stop offset="100%" stopColor="var(--mascot-b)" />
            </linearGradient>
            <linearGradient id="mascot-shine" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Bubble with its tail at the lower left. */}
          <path
            d="M40 10c16.6 0 29 10.6 29 25.5S56.6 61 40 61c-3.2 0-6.3-.4-9.1-1.2L18.5 67.5c-1.6 1-3.5-.6-2.8-2.3l3.3-8.6C13.6 52 11 45.6 11 35.5 11 20.6 23.4 10 40 10Z"
            fill="url(#mascot-fill)"
          />
          <path d="M24 20c4.6-3.6 10-5.2 16-5.2 7 0 12.8 2 17 5.6-5.6-2.2-11-3-17-3-5.8 0-11 .9-16 2.6Z" fill="url(#mascot-shine)" />
          {/* Cheeks, when it is pleased to see you. */}
          <g className="mascot-cheeks">
            <ellipse cx="23" cy="44" rx="4" ry="2.4" fill="#fb7185" opacity="0.7" />
            <ellipse cx="57" cy="44" rx="4" ry="2.4" fill="#fb7185" opacity="0.7" />
          </g>
          <g className="mascot-face">
            <g className="mascot-eyes">
              <ellipse cx="31" cy="35" rx="6" ry="7.5" fill="#fff" />
              <ellipse cx="49" cy="35" rx="6" ry="7.5" fill="#fff" />
              <g className="mascot-pupils">
                <circle cx="31" cy="36" r="3.2" fill="#0b1324" />
                <circle cx="49" cy="36" r="3.2" fill="#0b1324" />
                <circle cx="32.2" cy="34.6" r="1" fill="#fff" />
                <circle cx="50.2" cy="34.6" r="1" fill="#fff" />
              </g>
            </g>
          </g>
          {/* A small smile that grows into a big one. */}
          <path className="mascot-smile" d="M36 47.5c2.6 2 5.4 2 8 0" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity="0.9" />
          <path className="mascot-grin" d="M34 46c3.6 4.4 8.4 4.4 12 0Z" fill="#fff" opacity="0.95" />
        </svg>
      </button>

      {/* What it offers to ask. Not a live region: the offer changes every few
          seconds, and a screen reader would read each one out. Keyboard users
          hear it when they tab to it. */}
      <div
        className={cn(
          "mascot-offer absolute bottom-[62%] left-[78%] z-20 w-max max-w-[min(250px,42vw)] origin-bottom-left text-left",
          offerOpen && offer ? "is-open" : "pointer-events-none"
        )}
        aria-hidden={!offerOpen || undefined}
      >
        {offer && (
          // The button stays mounted as offers change, so keyboard focus
          // stays on it; only its inside is re-keyed, to replay the entrance.
          <button
            type="button"
            onClick={askOffer}
            onMouseEnter={() => setHeld(true)}
            onMouseLeave={() => setHeld(false)}
            onFocus={() => {
              setHeld(true);
              show();
            }}
            onBlur={() => {
              setHeld(false);
              hideSoon();
            }}
            tabIndex={offerOpen ? 0 : -1}
            className="group block rounded-2xl rounded-bl-md border border-border/70 bg-card/95 px-3.5 py-2.5 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.45)] backdrop-blur-md transition-colors hover:border-primary/50"
          >
            <span key={offer.text} className="mascot-offer-card block">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">Ask me</span>
              <span className="mt-0.5 block text-sm font-medium leading-snug text-foreground">{offer.label}</span>
              <span className="mt-1 block text-[11px] text-muted-foreground group-hover:text-foreground">
                Click to ask →
              </span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
