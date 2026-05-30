"use client";

import { Fragment } from "react";
import { cn } from "@/lib/utils";
import { parseMentions } from "@/lib/mentions/token";

/**
 * Render plain text that may contain @mention tokens, converting tokens into
 * visually-distinct, non-editable chips (Member vs Customer). Plain text is
 * preserved verbatim with whitespace, matching the prior `whitespace-pre-wrap`
 * rendering of descriptions and comments.
 */
export function MentionText({
  text,
  className,
}: {
  readonly text: string | null | undefined;
  readonly className?: string;
}) {
  const value = text ?? "";
  const mentions = parseMentions(value);

  if (mentions.length === 0) {
    return <span className={cn("whitespace-pre-wrap", className)}>{value}</span>;
  }

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  mentions.forEach((m, idx) => {
    if (m.start > cursor) {
      parts.push(<Fragment key={`t-${idx}`}>{value.slice(cursor, m.start)}</Fragment>);
    }
    parts.push(
      <span
        key={`m-${idx}`}
        data-mention-type={m.type}
        className={cn(
          "mx-0.5 inline-flex items-center rounded px-1 text-[0.95em] font-medium",
          m.type === "member"
            ? "bg-primary/10 text-primary"
            : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
        )}
      >
        @{m.label}
      </span>
    );
    cursor = m.end;
  });
  if (cursor < value.length) {
    parts.push(<Fragment key="t-tail">{value.slice(cursor)}</Fragment>);
  }

  return <span className={cn("whitespace-pre-wrap", className)}>{parts}</span>;
}
