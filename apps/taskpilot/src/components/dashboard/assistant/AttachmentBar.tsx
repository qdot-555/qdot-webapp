"use client";

/**
 * The paperclip, and the files currently attached to the question.
 *
 * Kept out of the composer's own file because it owns the file input, the size
 * and type checks, and the reading — three things that have nothing to do with
 * dispatching a question.
 *
 * A chip carries the file's name and size, and opens it when clicked — the one
 * question worth answering before the question is sent is "is that the right
 * file?". There is still no thumbnail on the chip itself: a picture sitting in
 * the composer looks like something that has been uploaded, whereas a dialog you
 * opened on purpose can say in a line that nothing has.
 */

import { useId, useRef, useState } from "react";
import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import {
  ACCEPT_ATTRIBUTE,
  MAX_FILES,
  attachmentProblem,
  formatSize,
  readAttachment,
  type Attachment,
} from "@/lib/help/attachments";
import AttachmentPreviewDialog from "@/components/dashboard/assistant/AttachmentPreviewDialog";
import { Button } from "@/components/ui/button";

interface AttachmentBarProps {
  attachments: Attachment[];
  onAdd: (added: Attachment[]) => void;
  onRemove: (id: string) => void;
  /** Said out loud under the composer, because a silent rejection looks broken. */
  onProblem: (message: string) => void;
  disabled?: boolean;
}

export function AttachButton({
  attachments,
  onAdd,
  onProblem,
  disabled,
}: Omit<AttachmentBarProps, "onRemove">) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);

  async function choose(files: FileList | null) {
    if (!files?.length) return;
    const added: Attachment[] = [];
    for (const file of Array.from(files)) {
      const problem = attachmentProblem(file, attachments.length + added.length);
      if (problem) {
        onProblem(problem);
        break;
      }
      try {
        added.push(await readAttachment(file));
      } catch {
        onProblem(`I could not read “${file.name}”.`);
      }
    }
    if (added.length > 0) onAdd(added);
    // Cleared so choosing the same file twice in a row still fires a change.
    if (input.current) input.current.value = "";
  }

  return (
    <>
      <input
        ref={input}
        id={inputId}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="sr-only"
        onChange={(event) => choose(event.target.files)}
      />
      {/* A filled circle rather than a bare icon: on its own line under the words
          a ghost paperclip disappears, and nobody presses what they cannot see. */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-9 w-9 rounded-full bg-muted text-foreground/80 hover:bg-muted/70 hover:text-foreground"
        onClick={() => input.current?.click()}
        disabled={disabled || attachments.length >= MAX_FILES}
        aria-label="Attach a file"
        title={`Attach an image, PDF or text file (up to ${MAX_FILES})`}
      >
        <Paperclip className="h-5 w-5" aria-hidden />
      </Button>
    </>
  );
}

export function AttachmentChips({
  attachments,
  onRemove,
}: Pick<AttachmentBarProps, "attachments" | "onRemove">) {
  // Held by id rather than by object, so removing the file that is open closes
  // the dialog instead of leaving a preview of something no longer attached.
  const [previewId, setPreviewId] = useState<string | null>(null);
  const previewing = attachments.find((file) => file.id === previewId) ?? null;

  if (attachments.length === 0) return null;

  return (
    <>
      <ul className="flex flex-wrap gap-2 pb-2.5">
        {attachments.map((file) => {
          const Icon = file.mimeType.startsWith("image/") ? ImageIcon : FileText;
          return (
            <li
              key={file.id}
              className="flex max-w-full items-center rounded-xl border border-border/60 bg-muted/40 pr-1.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setPreviewId(file.id)}
                className="flex min-w-0 items-center gap-2 rounded-l-xl py-1.5 pl-2.5 pr-2 text-left transition-colors hover:text-foreground"
                aria-label={`Preview ${file.name}`}
                title="Click to preview"
              >
                <Icon
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <span className="min-w-0 truncate font-medium underline decoration-dotted decoration-1 underline-offset-2">
                  {file.name}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {formatSize(file.size)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRemove(file.id)}
                className="shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                aria-label={`Remove ${file.name}`}
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>

      <AttachmentPreviewDialog
        file={previewing}
        onClose={() => setPreviewId(null)}
      />
    </>
  );
}
