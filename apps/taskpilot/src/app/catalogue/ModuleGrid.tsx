import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import type { AppModule } from "@/lib/app-modules";
import ModuleItemCount from "./ModuleItemCount";

const cardClass =
  "flex flex-col rounded-xl border bg-card/70 p-4 shadow-elevation-1";

interface ModuleGridProps {
  /** Which modules to show as cards. */
  modules: AppModule[];
  /** Modules this account may not open; shown locked instead of linked. */
  lockedIds?: string[];
  /** Named in the "ask an admin" line, when we know them. */
  orgName?: string | null;
  email?: string | null;
}

/**
 * The cards for what is inside an app.
 *
 * Kept apart from the page so the page can stay a thin async shell that looks up
 * access, and so this can be rendered on its own.
 */
export default function ModuleGrid({
  modules,
  lockedIds = [],
  orgName = null,
  email = null,
}: ModuleGridProps) {
  const locked = new Set(lockedIds);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {modules.map((module) =>
        locked.has(module.id) ? (
          // Shown but not offered: a link that could only turn them away is worse
          // than saying plainly who to ask.
          <div
            key={module.id}
            // A plain div is nameless to a screen reader however it is labelled,
            // so the card is given a role that carries its name.
            role="group"
            className={`${cardClass} opacity-80`}
            aria-label={`${module.name} — no access`}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <module.icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium text-muted-foreground">
                {module.name}
              </span>
              <Lock
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              Ask an owner or admin{orgName ? ` of ${orgName}` : ""} to give
              {email ? ` ${email}` : " your account"} access to the catalogue.
            </p>
          </div>
        ) : (
          <Link
            key={module.id}
            href={module.href}
            className={`${cardClass} group transition-colors hover:border-primary/30 hover:bg-primary/[0.04]`}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <module.icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate font-medium">{module.name}</span>
                <ModuleItemCount moduleId={module.id} />
              </span>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                aria-hidden
              />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              {module.description}
            </p>
          </Link>
        )
      )}
    </div>
  );
}
