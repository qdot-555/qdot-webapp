"use client";

/**
 * The box itself: attached files on top, the words in the middle, the paperclip,
 * microphone and Ask on a line underneath. The dashboard shows it full size; the
 * Ask panel on other pages shows it `compact`.
 *
 * `fill` puts a line in the box without sending it, for a suggestion that is an
 * example to edit — "create invoice for …" is not something to send as written.
 */

import { useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { ArrowRight } from "lucide-react";
import { AttachButton, AttachmentChips } from "@/components/dashboard/assistant/AttachmentBar";
import { MicButton } from "@/components/dashboard/assistant/MicButton";
import { Button } from "@/components/ui/button";
import { askAssistant } from "@/lib/help/use-help-assistant";
import type { Attachment } from "@/lib/help/attachments";
import { cn } from "@/lib/utils";

/** The box's limit, as the routes behind it take it. */
const MAX_QUESTION = 500;

/**
 * How tall the box may grow before it starts scrolling instead — `max-h-56` on
 * the element, repeated here because the growing is done in JavaScript. Past
 * this the words are further from the button than they are useful.
 */
const MAX_BOX_HEIGHT = 224;

/** Fits the box to what has been typed, so a long instruction is all visible. */
function grow(box: HTMLTextAreaElement | null) {
  if (!box) return;
  box.style.height = "auto";
  box.style.height = `${Math.min(box.scrollHeight, MAX_BOX_HEIGHT)}px`;
}

export interface AskComposerHandle {
  /** Puts a line in the box, ready to edit, and puts the cursor at its end. */
  fill: (text: string) => void;
  focus: () => void;
}

export function AskComposer({
  name,
  compact = false,
  autoFocus = false,
  ref,
}: {
  /** The asker's name, for the greeting. */
  name?: string;
  compact?: boolean;
  autoFocus?: boolean;
  ref?: Ref<AskComposerHandle>;
}) {
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const inputId = useId();
  // Held only to set the box's height as it fills, and to put it back after
  // sending — the words themselves stay in state.
  const box = useRef<HTMLTextAreaElement>(null);

  const settle = () =>
    requestAnimationFrame(() => {
      const element = box.current;
      grow(element);
      element?.focus();
      element?.setSelectionRange(element.value.length, element.value.length);
    });

  const place = (text: string) => {
    setQuery(text.slice(0, MAX_QUESTION));
    settle();
  };

  // Spoken words join whatever is in the box when they arrive, including what
  // was typed while the mic was listening.
  const addSpoken = (text: string) => {
    setQuery((current) => (current.trim() ? `${current.trim()} ${text}` : text).slice(0, MAX_QUESTION));
    settle();
  };

  useImperativeHandle(ref, () => ({ fill: place, focus: () => box.current?.focus() }));

  const send = () => {
    if (!query.trim()) return;
    void askAssistant(query, { files, name });
    setQuery("");
    setFiles([]);
    setProblem(null);
    // Back to its resting height, since the words it had grown for are gone.
    if (box.current) box.current.style.height = "";
  };

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
        className={cn(
          "border border-border/70 bg-card transition-colors focus-within:border-primary/50",
          compact
            ? "rounded-2xl bg-background px-3.5 pb-2 pt-2.5 shadow-sm"
            : "ask-glow rounded-3xl bg-card px-5 pb-4 pt-5 shadow-[0_8px_32px_rgba(0,0,0,0.06)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
        )}
      >
        <label htmlFor={inputId} className="sr-only">
          Ask a question about TaskPilot
        </label>
        <AttachmentChips
          attachments={files}
          onRemove={(id) => setFiles((current) => current.filter((file) => file.id !== id))}
        />
        <textarea
          id={inputId}
          ref={box}
          value={query}
          rows={compact ? 1 : 3}
          autoFocus={autoFocus}
          onChange={(event) => {
            setQuery(event.target.value);
            grow(event.target);
          }}
          onKeyDown={(event) => {
            // Enter sends and Shift+Enter starts a line, the pair every other
            // message box uses — so a habit from elsewhere does the right thing.
            // Not while a word is still being composed: on a Hindi, Kannada or
            // Tamil keyboard, Enter there picks the word rather than sending.
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
          // One real example rather than an invitation to "ask anything" — the
          // thing people cannot guess is that a plain sentence is enough. Short
          // enough to stay on one line, because a placeholder that wraps looks
          // like words somebody has already typed.
          placeholder={compact ? "Ask, or tell it what to do" : "Create a board called Site Work — or ask how something works"}
          autoComplete="off"
          maxLength={MAX_QUESTION}
          className={cn(
            "w-full resize-none overflow-y-auto border-0 bg-transparent leading-relaxed outline-none placeholder:text-muted-foreground/70 max-h-56",
            compact ? "min-h-[44px] text-sm" : "min-h-[78px] text-base"
          )}
        />
        <div className="mt-1 flex items-center gap-3">
          <AttachButton
            attachments={files}
            onAdd={(added) => {
              setFiles((current) => [...current, ...added]);
              setProblem(null);
            }}
            onProblem={setProblem}
          />
          {/* Speech goes into the box, not straight to the assistant: the
              person reads what was heard and presses Ask. */}
          <MicButton
            onText={addSpoken}
            onProblem={setProblem}
          />
          {/* Pushes the send button to the far end, so the things you can press
              are not sitting next to each other. */}
          <div className="flex-1" />
          {/* Labelled rather than a bare arrow: this button can create something,
              and a word says that more plainly than an icon does. */}
          <Button
            type="submit"
            className={cn("shrink-0 gap-2 rounded-xl text-sm font-semibold", compact ? "h-8 px-4" : "h-9 px-5")}
            disabled={!query.trim()}
            // A file on its own says nothing about what to do with it, so a line
            // of words is still what sends.
            title={files.length > 0 && !query.trim() ? "Say what to do with the file" : "Ask"}
          >
            Ask
            <ArrowRight className="h-[15px] w-[15px]" aria-hidden />
          </Button>
        </div>
      </form>

      {/* Only when something is wrong with a file or the microphone. */}
      {problem && (
        <p role="status" className="mt-2.5 px-1 text-xs text-destructive">
          {problem}
        </p>
      )}
    </>
  );
}
