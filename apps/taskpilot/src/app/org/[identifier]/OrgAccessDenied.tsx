"use client";

import { Building2 } from "lucide-react";
import { AccessDenied } from "@/components/access/AccessDenied";

interface OrgAccessDeniedProps {
  reason: "not_found" | "no_access";
  organizationName?: string;
}

/**
 * Component displayed when a user tries to access an organization they don't have access to
 */
export default function OrgAccessDenied({ reason, organizationName }: OrgAccessDeniedProps) {
  if (reason === "not_found") {
    return (
      <AccessDenied
        icon="alert"
        title="Organization Not Found"
        description="The organization you're looking for doesn't exist or the link may be invalid."
        hint="If you believe this is an error, please check the link and try again."
      />
    );
  }

  return (
    <AccessDenied
      icon="shield"
      title="Access Denied"
      description={
        <>
          You are not part of{" "}
          {organizationName ? (
            <span className="font-medium text-foreground">{organizationName}</span>
          ) : (
            "this organization"
          )}
          .
        </>
      }
      hint={
        <div className="flex items-start gap-3">
          <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          <p>
            To join this organization, please contact the organization owner or admin to send
            you an invitation.
          </p>
        </div>
      }
    />
  );
}

