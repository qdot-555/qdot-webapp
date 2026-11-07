"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { normalizeIfsc, type IfscBranch } from "@/lib/billing/ifsc";

/** Where a lookup has got to, and for which code: a status for another code is not shown. */
type Status =
  | { kind: "idle" }
  | { kind: "loading"; code: string }
  | { kind: "found"; code: string; branch: IfscBranch }
  | { kind: "error"; code: string; message: string };

const LOOKUP_FAILED = "Could not look up the IFSC. Fill in the bank and branch yourself.";

/**
 * The IFSC box. Once eleven valid characters are typed it looks the branch up
 * and hands the bank and branch to `onFound`, which fills those fields.
 *
 * Only an IFSC typed here is looked up. One that arrives from outside — the
 * saved settings, or a refetch that resets the form — is taken as it is, so
 * bank and branch names already saved are never replaced behind the user.
 */
export function IfscInput({
  value,
  onChange,
  onFound,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  onFound: (branch: IfscBranch) => void;
  disabled?: boolean;
}) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // The last code with a definite answer (a branch, or "not found"). Set only
  // once that answer is in, so an interrupted lookup is tried again.
  const answered = useRef(normalizeIfsc(value));
  // What was last typed into the box, to tell typing from a reset.
  const typedHere = useRef<string | null>(null);
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  });

  const code = normalizeIfsc(value);

  useEffect(() => {
    if (!code || code === answered.current) return;
    if (code !== normalizeIfsc(typedHere.current)) {
      // Came from outside: keep the saved bank and branch.
      answered.current = code;
      return;
    }
    const abort = new AbortController();
    // Wait for typing or a paste to settle before asking.
    const timer = setTimeout(async () => {
      setStatus({ kind: "loading", code });
      try {
        const res = await fetch(`/api/billing/ifsc?code=${code}`, { signal: abort.signal });
        const body = await res.json().catch(() => null);
        // Typed on since: this answer is for a code no longer in the box.
        if (abort.signal.aborted) return;
        if (res.ok && body?.ok) {
          answered.current = code;
          setStatus({ kind: "found", code, branch: body as IfscBranch });
          found.current(body as IfscBranch);
        } else if (res.status === 404) {
          answered.current = code;
          setStatus({
            kind: "error",
            code,
            message: "No bank branch found for this IFSC. Check it, or fill in the bank and branch yourself.",
          });
        } else {
          // Rate limit or the directory down: the same code can be tried again.
          setStatus({ kind: "error", code, message: body?.error ?? LOOKUP_FAILED });
        }
      } catch {
        if (abort.signal.aborted) return;
        setStatus({ kind: "error", code, message: LOOKUP_FAILED });
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [code]);

  const typed = value.trim();
  const shown: Status =
    typed && !code
      ? typed.length >= 11
        ? { kind: "error", code: "", message: "An IFSC is 11 characters, like SBIN0000813: 4 letters, a zero, then 6 letters or digits." }
        : { kind: "idle" }
      : status.kind !== "idle" && status.code === code
        ? status
        : { kind: "idle" };

  return (
    <>
      <div className="relative mt-1">
        <Input
          value={value}
          placeholder="e.g. SBIN0000813"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          aria-invalid={shown.kind === "error"}
          onChange={(e) => {
            // Cut to 11 only after spaces go, so a pasted "SBIN 0000 813" keeps its end.
            const next = e.target.value.replace(/\s/g, "").toUpperCase().slice(0, 11);
            typedHere.current = next;
            onChange(next);
          }}
        />
        {shown.kind === "loading" && (
          <LoadingSpinner size="sm" className="absolute right-2 top-1/2 -translate-y-1/2" />
        )}
      </div>
      {shown.kind === "found" && (
        <span className="mt-1 flex items-start gap-1 text-xs font-normal text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" />
          {[shown.branch.bank, shown.branch.branch, shown.branch.city, shown.branch.state].filter(Boolean).join(", ")}
        </span>
      )}
      {shown.kind === "loading" && (
        <span className="mt-1 block text-xs font-normal text-muted-foreground">Finding the bank branch…</span>
      )}
      {shown.kind === "error" && <span className="mt-1 block text-xs font-normal text-destructive">{shown.message}</span>}
      {shown.kind === "idle" && (
        <span className="mt-1 block text-xs font-normal text-muted-foreground">
          The bank and branch fill in from the IFSC.
        </span>
      )}
    </>
  );
}
