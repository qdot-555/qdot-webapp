"use client";

import { LayoutGrid } from "lucide-react";
import { AccessDenied } from "@/components/access/AccessDenied";

export type BoardAccessDeniedReason = "not_found" | "no_access";
export type BoardAccessDeniedResource = "board" | "task" | "collaboration";

export interface BoardAccessDeniedProps {
  readonly reason: BoardAccessDeniedReason;
  /** Prefer "task" when the user arrived via a task deep link. */
  readonly resource?: BoardAccessDeniedResource;
  readonly boardName?: string;
}

/**
 * Shown when a user opens a board (or task-on-board) URL they cannot access.
 */
export default function BoardAccessDenied({
  reason,
  resource = "board",
  boardName,
}: BoardAccessDeniedProps) {
  const isTask = resource === "task";
  const namedBoard = boardName?.trim();

  if (resource === "collaboration") {
    return (
      <AccessDenied
        icon="alert"
        title="Collaboration not found"
        description="There is no active collaboration with this organization, or the link may be invalid."
        hint="Collaborations appear here while a task is delegated between your organization and theirs."
        primaryAction={{ href: "/dashboard", label: "Go to your dashboard" }}
      />
    );
  }

  if (reason === "not_found") {
    return (
      <AccessDenied
        icon="alert"
        title={isTask ? "Task not found" : "Board not found"}
        description={
          isTask
            ? "This task doesn't exist, was removed, or the link may be invalid."
            : "This board doesn't exist, was removed, or the link may be invalid."
        }
        hint="If you believe this is an error, check the link with the person who shared it and try again."
        primaryAction={{
          href: "/board",
          label: "Go to your boards",
          icon: LayoutGrid,
        }}
        secondaryAction={{
          href: "/dashboard",
          label: "Go to Dashboard",
          variant: "outline",
        }}
      />
    );
  }

  return (
    <AccessDenied
      icon="shield"
      title="Access denied"
      description={
        isTask ? (
          <>You don&apos;t have access to this task.</>
        ) : namedBoard ? (
          <>
            You don&apos;t have access to{" "}
            <span className="font-medium text-foreground">{namedBoard}</span>.
          </>
        ) : (
          <>You don&apos;t have access to this board.</>
        )
      }
      hint={
        isTask
          ? "This task belongs to a board or workspace you are not a member of. Ask a workspace owner or admin to invite you, then open the link again."
          : "This board belongs to a workspace you are not a member of. Ask a workspace owner or admin to send you an invitation."
      }
      primaryAction={{
        href: "/board",
        label: "Go to your boards",
        icon: LayoutGrid,
      }}
      secondaryAction={{
        href: "/dashboard",
        label: "Go to Dashboard",
        variant: "outline",
      }}
    />
  );
}
