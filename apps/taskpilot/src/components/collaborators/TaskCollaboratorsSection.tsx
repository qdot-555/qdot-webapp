"use client";

import type { ReactNode } from "react";
import { Users, Mail, Phone, ExternalLink, Shield } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { TaskSheetSectionLabel } from "@/components/board/task-sheet-ui";
import { cn } from "@/lib/utils";
import type { TaskCollaboratorDTO } from "@/components/board/board-types";

interface TaskCollaboratorsSectionProps {
  collaborators: TaskCollaboratorDTO[];
  /** Multi-select control shown under the section label when editable. */
  picker?: ReactNode;
  className?: string;
}

export function TaskCollaboratorsSection({
  collaborators,
  picker,
  className,
}: TaskCollaboratorsSectionProps) {
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((p) => p[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex items-center justify-between">
        <TaskSheetSectionLabel>Collaborate</TaskSheetSectionLabel>
      </div>

      {picker ? <div className="space-y-2">{picker}</div> : null}

      {collaborators.length > 0 ? (
        <ul className="max-h-[min(35vh,18rem)] space-y-2 overflow-y-auto overscroll-contain pr-1">
          {collaborators.map((collaborator) => {
            const displayName = collaborator.displayName || "Collaborator";
            const email = collaborator.email?.trim() || null;
            const phone = collaborator.phoneNumber?.trim() || null;

            return (
              <li
                key={collaborator.userId}
                className="relative rounded-lg bg-muted/40 px-3.5 py-3 border border-border/60 hover:bg-muted/60 transition-colors"
              >
                <div className="flex items-start gap-3">
                  <Avatar className="h-9 w-9 shrink-0 ring-1 ring-border">
                    {collaborator.avatarUrl ? (
                      <AvatarImage src={collaborator.avatarUrl} alt={displayName} />
                    ) : null}
                    <AvatarFallback className="bg-muted text-muted-foreground font-medium text-xs">
                      {getInitials(displayName)}
                    </AvatarFallback>
                  </Avatar>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground leading-none truncate">
                        {displayName}
                      </p>
                      {collaborator.isPending ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10 font-normal shrink-0"
                        >
                          Pending
                        </Badge>
                      ) : (
                        <Badge
                          variant="secondary"
                          className="text-[10px] text-muted-foreground bg-muted font-normal shrink-0"
                        >
                          Collaborator
                        </Badge>
                      )}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2 pt-1 text-xs text-muted-foreground">
                      {email ? (
                        <div className="flex items-center gap-1.5 truncate">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                          <a
                            href={`mailto:${email}`}
                            className="truncate text-foreground/80 hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {email}
                          </a>
                        </div>
                      ) : null}

                      {phone ? (
                        <div className="flex items-center gap-1.5 truncate">
                          <Phone className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                          <span className="font-mono text-foreground/80">{phone}</span>
                        </div>
                      ) : null}
                    </div>

                    {collaborator.notes ? (
                      <p className="text-xs text-muted-foreground italic border-t border-border/40 pt-1.5 mt-1.5">
                        {collaborator.notes}
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
