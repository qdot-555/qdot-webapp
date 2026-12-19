"use client";

/**
 * Four lines under the ask box saying how it works.
 *
 * Every one of them is a promise the code keeps: the plan really is shown before
 * anything is written, Confirm really is what writes it, and an attached file
 * really is read for the answer and kept nowhere. That is the point of putting
 * them on the page — somebody about to type an instruction into a box that can
 * create things on a shared workspace should be able to read what happens next
 * before they press anything.
 *
 * Shown only while nothing has been asked yet. Once there is an answer on screen
 * these four cards are in the way of it.
 */

import { CARD_TONES, trackSpotlight } from "@/components/dashboard/spotlight";

const STEPS = [
  {
    title: "Say what you want",
    detail: "Type it in the box above — one sentence is enough to start.",
  },
  {
    title: "Attach it if it helps",
    detail:
      "A screenshot, a bill or a text file. It is read for the answer and kept nowhere.",
  },
  {
    title: "Read what it will do",
    detail:
      "Anything that creates or changes something is shown back in full first, including what it could not work out.",
  },
  {
    title: "Confirm, and it is done",
    detail: "Nothing is written until you press Confirm. Cancel leaves it alone.",
  },
] as const;

export default function HowItWorks() {
  return (
    <section className="mt-12" aria-labelledby="assistant-how-heading">
      <h2
        id="assistant-how-heading"
        className="home-rise text-center text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground"
        style={{ "--i": 8 } as React.CSSProperties}
      >
        How it works
      </h2>
      <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            onPointerMove={trackSpotlight}
            style={{ "--i": 9 + index, "--tone": CARD_TONES[index % CARD_TONES.length].tone } as React.CSSProperties}
            className="home-rise spotlight glow-border flex flex-col items-start gap-2.5 rounded-2xl bg-card p-4"
          >
            <span
              aria-hidden
              className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold text-white shadow-md"
              style={{ background: `linear-gradient(135deg, ${CARD_TONES[index % CARD_TONES.length].tone}, #38bdf8)` }}
            >
              {index + 1}
            </span>
            <h3 className="text-sm font-semibold">{step.title}</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {step.detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
