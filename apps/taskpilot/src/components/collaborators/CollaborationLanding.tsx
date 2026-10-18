"use client";

import Link from "next/link";
import { ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, ArrowLeftRight, Building2, Handshake } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { CollaborationPartner } from "@/lib/tasks/collaboration-partners";
import { collaborationPartnerHref } from "@/lib/tasks/collaboration-links";

interface CollaborationLandingProps {
  partners: CollaborationPartner[];
  workspaceName?: string;
  /** Owners/admins may start a collaboration from the team settings. */
  canInvite: boolean;
}

const RELATION = {
  upstream: { label: "Delegates to us", icon: ArrowDownLeft },
  downstream: { label: "We delegate to them", icon: ArrowUpRight },
  both: { label: "Both directions", icon: ArrowLeftRight },
} as const;

/** The active organization's immediate collaboration neighbours. */
export function CollaborationLanding({ partners, workspaceName = "Workspace", canInvite }: CollaborationLandingProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8">
      <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
        <Link href="/dashboard">
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
      </Button>

      <header className="space-y-1">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <Handshake className="h-6 w-6 text-primary" />
          Collaboration
        </h1>
        <p className="text-sm text-muted-foreground">
          Organizations {workspaceName} works with directly on delegated tasks.
        </p>
      </header>

      {partners.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/60 p-8 text-center" data-testid="collaboration-empty">
          <Building2 className="mx-auto mb-3 h-8 w-8 text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">No active collaborations yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            When a task is delegated between {workspaceName} and a partner organization, that organization appears here.
          </p>
          {canInvite ? (
            <Button asChild size="sm" className="mt-4">
              <Link href="/settings/team?tab=collaborators">Invite a collaborator</Link>
            </Button>
          ) : (
            <p className="mt-3 text-xs text-muted-foreground">Ask an owner or admin of {workspaceName} to set up a collaboration.</p>
          )}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3" data-testid="collaboration-partners">
          {partners.map((p) => {
            const rel = RELATION[p.relation];
            return (
              <Link
                key={p.id}
                href={collaborationPartnerHref(p.id)}
                className="group flex min-h-[110px] flex-col justify-between rounded-xl border border-border bg-card p-4 transition-all hover:border-primary/50 hover:shadow-md"
              >
                <div className="space-y-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground group-hover:text-primary">
                    <Building2 className="h-4 w-4 text-primary" />
                    {p.name}
                  </h2>
                  <Badge variant="outline" className="gap-1 text-[10px]">
                    <rel.icon className="h-3 w-3" aria-hidden />
                    {rel.label}
                  </Badge>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
                  <span>
                    {p.taskCount} shared task{p.taskCount === 1 ? "" : "s"}
                  </span>
                  <span className="flex items-center gap-1 font-medium text-primary group-hover:underline">
                    Open <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
