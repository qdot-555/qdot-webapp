"use client";

import { useEffect, useRef } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, List, ListOrdered } from "lucide-react";
import { cn } from "@/lib/utils";
import { MentionNode } from "@/components/richtext/mention-node";
import { createMentionSuggestion } from "@/components/richtext/mention-suggestion";
import { isLikelyHtml, legacyToHtml } from "@/lib/richtext/serialize";
import type { MentionSearchFn } from "@/components/mentions/search";

export type RichTextEditorProps = {
  value: string;
  onChange: (html: string) => void;
  search: MentionSearchFn;
  mentionsEnabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
  /** Invoked on Cmd/Ctrl+Enter (e.g. to post a comment). */
  onSubmitShortcut?: () => void;
  ariaLabel?: string;
};

function toEditorHtml(value: string): string {
  if (!value) return "";
  return isLikelyHtml(value) ? value : legacyToHtml(value);
}

function ToolbarButton({
  active,
  disabled,
  onClick,
  label,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50",
        active && "bg-accent text-foreground"
      )}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  return (
    <div className="flex items-center gap-0.5 border-b px-1 py-1">
      <ToolbarButton
        label="Bold"
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        label="Bulleted list"
        active={editor.isActive("bulletList")}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        active={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered className="size-3.5" />
      </ToolbarButton>
    </div>
  );
}

export function RichTextEditor({
  value,
  onChange,
  search,
  mentionsEnabled = true,
  readOnly = false,
  placeholder,
  className,
  onSubmitShortcut,
  ariaLabel,
}: RichTextEditorProps) {
  const lastEmittedRef = useRef(toEditorHtml(value));

  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      ...(mentionsEnabled
        ? [MentionNode.configure({ suggestion: createMentionSuggestion(search) as any })]
        : []),
    ],
    content: toEditorHtml(value),
    editorProps: {
      attributes: {
        class: cn(
          "ProseMirror min-h-[3rem] px-3 py-2 text-sm leading-relaxed focus:outline-none",
          className
        ),
        ...(ariaLabel ? { "aria-label": ariaLabel } : {}),
      },
      handleKeyDown: (_view, event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && onSubmitShortcut) {
          event.preventDefault();
          onSubmitShortcut();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.isEmpty ? "" : ed.getHTML();
      lastEmittedRef.current = html;
      onChange(html);
    },
  });

  // Keep editability in sync.
  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  // Apply external value changes only (task switch, form reset, clear after send).
  // Skip when value matches what we last emitted so mention inserts aren't clobbered
  // by HTML normalization differences while the editor is focused.
  useEffect(() => {
    if (!editor) return;
    const next = toEditorHtml(value);
    if (next === lastEmittedRef.current) return;
    const current = editor.isEmpty ? "" : editor.getHTML();
    if (next !== current) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
    lastEmittedRef.current = next;
  }, [editor, value]);

  if (!editor) {
    return (
      <div
        className={cn(
          "min-h-[3rem] rounded-md border px-3 py-2 text-sm text-muted-foreground",
          className
        )}
      >
        {placeholder ?? ""}
      </div>
    );
  }

  const showPlaceholder = editor.isEmpty && !readOnly && placeholder;

  return (
    <div
      className={cn(
        "rounded-md border bg-transparent focus-within:ring-1 focus-within:ring-ring",
        readOnly && "border-0"
      )}
    >
      {!readOnly && <Toolbar editor={editor} />}
      <div className="relative">
        {showPlaceholder ? (
          <p className="pointer-events-none absolute left-3 top-2 text-sm text-muted-foreground">
            {placeholder}
          </p>
        ) : null}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
