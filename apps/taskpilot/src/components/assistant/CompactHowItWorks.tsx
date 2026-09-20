"use client";

const STEPS = [
  {
    title: "Say what you want",
    detail: "Type it in the box below — one sentence is enough to start.",
  },
  {
    title: "Attach it if it helps",
    detail:
      "A screenshot, a bill or a text file. It is read for the answer and kept nowhere.",
  },
  {
    title: "Read what it will do",
    detail:
      "Anything that creates or changes something is shown back in full first.",
  },
  {
    title: "Confirm, and it is done",
    detail: "Nothing is written until you press Confirm. Cancel leaves it alone.",
  },
] as const;

/** Vertical how-it-works list sized for the floating panel. */
export default function CompactHowItWorks() {
  return (
    <section className="mt-4" aria-labelledby="assistant-how-heading">
      <h2
        id="assistant-how-heading"
        className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground"
      >
        How it works
      </h2>
      <ol className="mt-3 space-y-2.5">
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            className="flex gap-2.5 rounded-xl border border-border/60 bg-card/50 p-3"
          >
            <span
              aria-hidden
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
            >
              {index + 1}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold leading-tight">{step.title}</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {step.detail}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
