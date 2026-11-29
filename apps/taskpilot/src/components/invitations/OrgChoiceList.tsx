"use client";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { CollaborationOrgOption } from "@/lib/hooks/useInvitations";

function roleLabel(role: string) {
  return role ? role.charAt(0).toUpperCase() + role.slice(1) : "Member";
}

/**
 * The person's organizations a collaboration invitation can be accepted for, shown inline (on the
 * dashboard card and the invitation page). Owner/admin ones connect; member ones become a request.
 */
export function OrgChoiceList({
  options,
  value,
  onChange,
  idPrefix,
  disabled,
}: {
  options: CollaborationOrgOption[];
  value: string | null;
  onChange: (orgId: string) => void;
  idPrefix: string;
  disabled?: boolean;
}) {
  return (
    <RadioGroup value={value ?? ""} onValueChange={onChange} className="gap-2" disabled={disabled}>
      {options.map((o) => {
        const id = `${idPrefix}-${o.orgId}`;
        return (
          <Label
            key={o.orgId}
            htmlFor={id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border bg-background p-3 font-normal transition-colors",
              value === o.orgId ? "border-primary ring-1 ring-primary/30" : "hover:border-primary/40"
            )}
          >
            <RadioGroupItem id={id} value={o.orgId} className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium">{o.name}</span>
                <Badge variant="secondary" className="shrink-0 font-normal">
                  {roleLabel(o.role)}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {o.canConnect
                  ? "Connects straight away."
                  : "You're a member here: it's sent to its owners and admins to decide."}
              </p>
            </div>
          </Label>
        );
      })}
    </RadioGroup>
  );
}

/** The confirm button's words for the chosen organization. */
export function orgChoiceConfirmLabel(options: CollaborationOrgOption[], value: string | null) {
  const chosen = options.find((o) => o.orgId === value);
  return chosen && !chosen.canConnect ? "Send to organization" : "Accept";
}
