"use client";

import { cn } from "@/lib/utils";
import { isLikelyHtml } from "@/lib/richtext/serialize";
import { MentionText } from "@/components/mentions/MentionText";

/**
 * Read-only renderer for stored description/comment content.
 * - Rich-text HTML (sanitized at save time) is rendered as-is, with mention
 *   chips styled via the global `[data-mention]` rules.
 * - Legacy plain-text/token content falls back to the MentionText renderer.
 */
export function RichTextContent({
  value,
  className,
}: {
  readonly value: string | null | undefined;
  readonly className?: string;
}) {
  const text = value ?? "";

  if (!isLikelyHtml(text)) {
    return <MentionText text={text} className={className} />;
  }

  return (
    <div
      className={cn("rich-text-content text-sm leading-relaxed", className)}
      // Content is sanitized server-side before persistence.
      dangerouslySetInnerHTML={{ __html: text }}
    />
  );
}
