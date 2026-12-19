import { ArrowRightLeft, CheckCircle2, FolderClosed, MessageSquare, ShoppingCart, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The drifting wall of cards behind the dashboard greeting: small, tilted
 * pictures of everything the app holds — boards, messages, workload, files,
 * invoices, the shop, the team and delegated work — faded toward the middle so
 * the greeting and the ask box stay clear.
 *
 * Purely decoration: hidden from assistive technology and from the pointer.
 */

type Kind = "board" | "chat" | "workload" | "files" | "invoice" | "shop" | "team" | "delegated";
type Tile = { kind: Kind; x: string; y: string; r: number; w: number };

// Down the two sides; the centre column stays empty for the greeting.
const LEFT: Tile[] = [
  { kind: "board", x: "1%", y: "3%", r: -8, w: 210 },
  { kind: "chat", x: "16%", y: "24%", r: 6, w: 185 },
  { kind: "workload", x: "-1%", y: "45%", r: -4, w: 200 },
  { kind: "files", x: "14%", y: "64%", r: 7, w: 175 },
];
const RIGHT: Tile[] = [
  { kind: "invoice", x: "80%", y: "1%", r: 7, w: 195 },
  { kind: "shop", x: "68%", y: "20%", r: -6, w: 170 },
  { kind: "team", x: "84%", y: "42%", r: 5, w: 190 },
  { kind: "delegated", x: "69%", y: "60%", r: -5, w: 205 },
];

function Line({ w, strong }: { w: string; strong?: boolean }) {
  return <span className={cn("block h-1.5 rounded-full", strong ? "bg-foreground/35" : "bg-foreground/15")} style={{ width: w }} />;
}

function Label({ children }: { children: React.ReactNode }) {
  return <span className="text-[10px] font-semibold tracking-wide text-foreground/70">{children}</span>;
}

function Dot({ className }: { className: string }) {
  return <span className={cn("h-5 w-5 shrink-0 rounded-full ring-2 ring-card", className)} />;
}

function TileBody({ kind }: { kind: Kind }) {
  switch (kind) {
    case "board":
      return (
        <>
          <Label>SITE WORK · BOARD</Label>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {[3, 2, 1].map((n, c) => (
              <div key={c} className="space-y-1.5 rounded-md bg-foreground/[0.04] p-1.5">
                <span className="block text-[8px] font-semibold text-foreground/50">{["TO DO", "DOING", "DONE"][c]}</span>
                {Array.from({ length: n }).map((_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "block h-5 rounded border border-foreground/10 bg-card",
                      i === 0 && ["border-l-2 border-l-sky-500", "border-l-2 border-l-amber-500", "border-l-2 border-l-emerald-500"][c]
                    )}
                  />
                ))}
              </div>
            ))}
          </div>
        </>
      );
    case "chat":
      return (
        <>
          <div className="flex items-center gap-1.5">
            <MessageSquare className="h-3.5 w-3.5 text-violet-500" />
            <Label>MESSAGES</Label>
          </div>
          <div className="mt-2.5 flex items-end gap-1.5">
            <Dot className="bg-amber-400" />
            <span className="rounded-2xl rounded-bl-sm bg-foreground/[0.07] px-2.5 py-1.5 text-[10px] text-foreground/75">Material reached site</span>
          </div>
          <div className="mt-1.5 flex justify-end">
            <span className="rounded-2xl rounded-br-sm bg-violet-500/80 px-2.5 py-1.5 text-[10px] text-white">Great, closing the task 👍</span>
          </div>
        </>
      );
    case "workload":
      return (
        <>
          <Label>WHO IS BUSY</Label>
          <div className="mt-2.5 space-y-2">
            {[
              ["bg-sky-400", "85%", "bg-rose-400"],
              ["bg-emerald-400", "55%", "bg-amber-400"],
              ["bg-violet-400", "30%", "bg-emerald-400"],
            ].map(([dot, w, bar]) => (
              <div key={dot} className="flex items-center gap-2">
                <Dot className={dot} />
                <span className="h-2 flex-1 rounded-full bg-foreground/10">
                  <span className={cn("block h-2 rounded-full", bar)} style={{ width: w }} />
                </span>
              </div>
            ))}
          </div>
        </>
      );
    case "files":
      return (
        <>
          <Label>FILES · FY 2026-27</Label>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {["text-amber-500", "text-sky-500", "text-emerald-500"].map((c, i) => (
              <div key={c} className="flex flex-col items-center gap-1">
                <FolderClosed className={cn("h-7 w-7", c)} strokeWidth={1.6} />
                <span className="text-[8px] text-foreground/60">{["Customers", "GST", "Quotes"][i]}</span>
              </div>
            ))}
          </div>
        </>
      );
    case "invoice":
      return (
        <>
          <div className="flex items-center justify-between">
            <Label>TAX INVOICE</Label>
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400">Paid</span>
          </div>
          <div className="mt-2.5 space-y-1.5">
            <Line w="70%" strong />
            <Line w="45%" />
          </div>
          <div className="mt-2.5 text-right text-sm font-semibold text-foreground/80">₹45,734</div>
        </>
      );
    case "shop":
      return (
        <>
          <div className="h-14 rounded-lg bg-gradient-to-br from-amber-400/50 via-orange-400/40 to-rose-400/40" />
          <div className="mt-2 space-y-1.5">
            <Line w="75%" strong />
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground/80">₹450</span>
            <span className="flex items-center gap-1 rounded-full bg-orange-500/85 px-2 py-0.5 text-[9px] font-semibold text-white">
              <ShoppingCart className="h-2.5 w-2.5" /> Add
            </span>
          </div>
        </>
      );
    case "team":
      return (
        <>
          <div className="flex items-center gap-1.5">
            <UserPlus className="h-3.5 w-3.5 text-sky-500" />
            <Label>TEAM</Label>
          </div>
          <div className="mt-2.5 flex -space-x-1.5">
            {["bg-sky-400", "bg-rose-400", "bg-amber-400", "bg-emerald-400", "bg-violet-400"].map((c) => (
              <Dot key={c} className={c} />
            ))}
          </div>
          <div className="mt-2.5 flex items-center gap-1.5 text-[10px] text-foreground/70">
            <CheckCircle2 className="h-3 w-3 text-emerald-500" /> Invitation sent · Member
          </div>
        </>
      );
    case "delegated":
      return (
        <>
          <div className="flex items-center gap-1.5">
            <ArrowRightLeft className="h-3.5 w-3.5 text-pink-500" />
            <Label>DELEGATED TO A PARTNER</Label>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <span className="h-3.5 w-3.5 rounded-full border-2 border-pink-500" />
            <Line w="65%" strong />
          </div>
          <div className="mt-2.5 flex items-center justify-between">
            <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-600 dark:text-amber-400">In progress</span>
            <span className="text-[9px] text-foreground/50">Due Fri</span>
          </div>
        </>
      );
  }
}

export function HeroBackdrop() {
  return (
    <div
      aria-hidden
      className="hero-fade-bottom pointer-events-none absolute left-1/2 top-0 -z-10 hidden h-[620px] w-screen max-w-[1800px] -translate-x-1/2 overflow-hidden md:block"
    >
      {/* Faded with masks rather than colour laid on top: a painted fade has to
          match the page behind it exactly, and where it does not it shows as a
          band. A mask only makes the cards themselves see-through. */}
      <div className="hero-fade-centre absolute inset-0 opacity-70 dark:opacity-60">
        {[LEFT, RIGHT].map((tiles, side) => (
          <div key={side} className={cn("hero-drift absolute inset-0", side === 1 && "hero-drift-alt")}>
            {tiles.map((t) => (
              <div
                key={t.kind}
                className="absolute rounded-2xl border border-foreground/10 bg-card p-3.5 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.28)] dark:shadow-[0_20px_50px_-20px_rgba(0,0,0,0.6)]"
                style={{ left: t.x, top: t.y, width: t.w, transform: `rotate(${t.r}deg)` }}
              >
                <TileBody kind={t.kind} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
