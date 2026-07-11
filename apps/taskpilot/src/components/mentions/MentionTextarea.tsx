"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { serializeMention } from "@/lib/mentions/token";
import { useMentionTrigger } from "@/components/mentions/use-mention-trigger";
import { MentionSuggestList } from "@/components/mentions/MentionSuggestList";
import type { MentionSuggestion } from "@/components/mentions/types";
import type { MentionSearchFn } from "@/components/mentions/search";

export type MentionTextareaProps = {
  value: string;
  onChange: (value: string) => void;
  /** How to fetch suggestions for a query (task-backed or local). */
  search: MentionSearchFn;
  /** Disable the @mention trigger (still renders the textarea). */
  mentionsEnabled?: boolean;
  readOnly?: boolean;
  id?: string;
  name?: string;
  placeholder?: string;
  rows?: number;
  className?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onBlur?: (e: React.FocusEvent<HTMLTextAreaElement>) => void;
  "aria-label"?: string;
};

const DEBOUNCE_MS = 200;

export const MentionTextarea = forwardRef<HTMLTextAreaElement, MentionTextareaProps>(
  function MentionTextarea(
    {
      value,
      onChange,
      search,
      mentionsEnabled = true,
      readOnly,
      id,
      name,
      placeholder,
      rows,
      className,
      onKeyDown,
      onBlur,
      ...rest
    },
    forwardedRef
  ) {
    const innerRef = useRef<HTMLTextAreaElement | null>(null);
    useImperativeHandle(forwardedRef, () => innerRef.current as HTMLTextAreaElement);

    const [caret, setCaret] = useState<number | null>(null);
    const [members, setMembers] = useState<MentionSuggestion[]>([]);
    const [customers, setCustomers] = useState<MentionSuggestion[]>([]);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [open, setOpen] = useState(false);
    const dismissedAtRef = useRef<number | null>(null);
    const pendingCaretRef = useRef<number | null>(null);

    const trigger = useMentionTrigger(value, caret, Boolean(mentionsEnabled) && !readOnly);
    const triggerActive =
      trigger !== null && dismissedAtRef.current !== trigger.atIndex;

    const flat = [...members, ...customers];

    // Restore caret position after a programmatic value change (token insertion).
    useEffect(() => {
      if (pendingCaretRef.current != null && innerRef.current) {
        const pos = pendingCaretRef.current;
        pendingCaretRef.current = null;
        innerRef.current.focus();
        innerRef.current.setSelectionRange(pos, pos);
        setCaret(pos);
      }
    });

    // Debounced search whenever the active query changes.
    useEffect(() => {
      if (!triggerActive || !trigger) {
        setOpen(false);
        return;
      }
      let cancelled = false;
      setLoading(true);
      const handle = setTimeout(async () => {
        try {
          const { members: m, customers: c } = await search(trigger.query);
          if (cancelled) return;
          setMembers(m);
          setCustomers(c);
          const first = [...m, ...c][0];
          setActiveId(first ? first.id : null);
          setOpen(m.length + c.length > 0);
        } catch {
          if (!cancelled) {
            setMembers([]);
            setCustomers([]);
            setOpen(false);
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      }, DEBOUNCE_MS);
      return () => {
        cancelled = true;
        clearTimeout(handle);
      };
    }, [triggerActive, trigger?.query, trigger?.atIndex, search]);

    const syncCaret = useCallback(() => {
      const el = innerRef.current;
      if (el) setCaret(el.selectionStart);
    }, []);

    const insertMention = useCallback(
      (s: MentionSuggestion) => {
        if (!trigger) return;
        const token = serializeMention({ type: s.type, id: s.id, label: s.label });
        const before = value.slice(0, trigger.atIndex);
        const after = value.slice(trigger.caret);
        const insertText = `${token} `;
        const next = `${before}${insertText}${after}`;
        pendingCaretRef.current = before.length + insertText.length;
        onChange(next);
        setOpen(false);
        dismissedAtRef.current = null;
      },
      [trigger, value, onChange]
    );

    const moveActive = useCallback(
      (dir: 1 | -1) => {
        if (flat.length === 0) return;
        const idx = flat.findIndex((s) => s.id === activeId);
        const nextIdx = (idx + dir + flat.length) % flat.length;
        setActiveId(flat[nextIdx].id);
      },
      [flat, activeId]
    );

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (open && triggerActive && flat.length > 0) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            moveActive(1);
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            moveActive(-1);
            return;
          }
          if (e.key === "Enter" || e.key === "Tab") {
            const active = flat.find((s) => s.id === activeId) ?? flat[0];
            if (active) {
              e.preventDefault();
              insertMention(active);
              return;
            }
          }
          if (e.key === "Escape") {
            e.preventDefault();
            if (trigger) dismissedAtRef.current = trigger.atIndex;
            setOpen(false);
            return;
          }
        }
        onKeyDown?.(e);
      },
      [open, triggerActive, flat, activeId, moveActive, insertMention, trigger, onKeyDown]
    );

    return (
      <div className="relative">
        <Textarea
          {...rest}
          id={id}
          name={name}
          ref={innerRef}
          value={value}
          readOnly={readOnly}
          placeholder={placeholder}
          rows={rows}
          className={className}
          onChange={(e) => {
            onChange(e.target.value);
            setCaret(e.target.selectionStart);
            dismissedAtRef.current = null;
          }}
          onKeyDown={handleKeyDown}
          onKeyUp={syncCaret}
          onClick={syncCaret}
          onSelect={syncCaret}
          onBlur={(e) => {
            // Delay close so option mousedown can register.
            setTimeout(() => setOpen(false), 100);
            onBlur?.(e);
          }}
        />
        {open && triggerActive && (
          <div
            className={cn(
              "absolute left-0 z-50 mt-1 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg ring-1 ring-black/5 animate-in fade-in-0 zoom-in-95 duration-150"
            )}
          >
            <MentionSuggestList
              members={members}
              customers={customers}
              activeId={activeId}
              loading={loading}
              query={trigger?.query ?? ""}
              onSelect={insertMention}
              onHover={(s) => setActiveId(s.id)}
            />
          </div>
        )}
      </div>
    );
  }
);
