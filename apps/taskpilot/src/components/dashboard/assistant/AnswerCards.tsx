"use client";

/**
 * The cards the ask box answers with.
 *
 * One per honest outcome: prose from the model, a written help entry, the asker's
 * own figures, what the box itself can do, a plan waiting to be confirmed, what
 * happened after it was, and a plain admission that there is no answer. They
 * share a shell —
 * softly rounded, one hairline border, roomy padding — so the transcript reads as
 * one conversation rather than six kinds of box.
 *
 * Kept apart from `HomeAssistant.tsx` because that file is about what happens
 * when somebody asks something, and this one is only about how it looks.
 */

import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Capabilities } from "@/lib/help/capabilities";
import type { HelpTopic } from "@/lib/help/types";
import type { DataAnswer } from "@/lib/help/order-answer";
import type { ActionPlan, ActionResult } from "@/lib/help/run-action";

/** The one shell every answer sits in. */
const CARD =
  "rounded-2xl border border-border/60 bg-card/70 p-4 text-left shadow-sm backdrop-blur-sm";

const LINK =
  "inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline";

/** Label on the left, figure on the right, the way a bill is read. */
function Rows({ rows }: { rows: { label: string; value: string }[] }) {
  if (rows.length === 0) return null;
  return (
    <dl className="mt-3 space-y-2 rounded-xl bg-muted/40 p-3">
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm"
        >
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="font-medium tabular-nums">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function CardLink({ href, label }: { href: string; label?: string }) {
  return (
    <p className="mt-3">
      <Link href={href} className={LINK}>
        {label ?? "Open"}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </p>
  );
}

function PageLink({ topic }: { topic: HelpTopic }) {
  if (!topic.href) return null;
  return (
    <Link href={topic.href} className={LINK}>
      {topic.linkLabel ?? "Open"}
      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
    </Link>
  );
}

export function ComingSoonTag() {
  return (
    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[0.6875rem] font-medium text-amber-700 dark:text-amber-400">
      Not built yet
    </span>
  );
}

/** The model's wording, with the app's own links under it. */
export function ProseAnswer({
  answer,
  topics,
}: {
  answer: string;
  topics: HelpTopic[];
}) {
  const unbuilt = topics.some((topic) => topic.status === "coming-soon");
  return (
    <div className={CARD}>
      {unbuilt && (
        <p className="mb-2">
          <ComingSoonTag />
        </p>
      )}
      <p className="text-sm leading-relaxed">{answer}</p>
      {topics.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
          {topics.map((topic) => (
            <PageLink key={topic.id} topic={topic} />
          ))}
        </div>
      )}
    </div>
  );
}

/** A help entry shown as written, when the model is not the one answering. */
export function TopicAnswer({ topic }: { topic: HelpTopic }) {
  return (
    <div className={CARD}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        {topic.question}
        {topic.status === "coming-soon" && <ComingSoonTag />}
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        {topic.answer}
      </p>
      {topic.href && (
        <p className="mt-3">
          <PageLink topic={topic} />
        </p>
      )}
    </div>
  );
}

/**
 * The asker's own figures, read off their order rather than described, with the
 * note underneath saying what they are — so nobody takes this for a document the
 * app has not issued.
 */
export function DataAnswerCard({ data }: { data: DataAnswer }) {
  return (
    <div className={CARD}>
      <p className="text-sm font-semibold">{data.title}</p>
      <Rows rows={data.rows} />
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{data.note}</p>
      {data.href && <CardLink href={data.href} label={data.linkLabel} />}
    </div>
  );
}

/**
 * What is about to happen, and the two buttons that decide whether it does.
 *
 * The last look anyone gets before a row appears in the shared database, so the
 * wrong board or a mangled title should be obvious at a glance.
 */
export function PlanCard({
  plan,
  running,
  busyLabel,
  onConfirm,
  onCancel,
}: {
  plan: ActionPlan;
  running: boolean;
  /** Shown on the confirm button while busy (default Working…). */
  busyLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={`${CARD} border-primary/30`}>
      <p className="text-sm font-semibold">{plan.title}</p>
      <Rows rows={plan.rows} />
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{plan.note}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" className="rounded-full" onClick={onConfirm} disabled={running}>
          {running ? busyLabel ?? "Working…" : plan.confirmLabel}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="rounded-full"
          onClick={onCancel}
          disabled={running}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** What happened after Confirm — including when it did not work. */
export function ResultCard({ result }: { result: ActionResult }) {
  return (
    <div
      className={
        result.ok ? CARD : `${CARD} border-destructive/40 bg-destructive/5`
      }
    >
      <p className="text-sm leading-relaxed">{result.message}</p>
      {result.href && <CardLink href={result.href} label={result.linkLabel} />}
    </div>
  );
}

/**
 * What the box can do, when that is what was asked.
 *
 * A real list rather than a paragraph, because the answer to "what can you do" is
 * countable and somebody is reading it to find the one line that applies to them.
 * The limits are in the same card, in the same type size: they are part of the
 * answer, not a disclaimer under it.
 */
export function CapabilityAnswer({ answer }: { answer: Capabilities }) {
  return (
    <div className={CARD}>
      <p className="text-sm leading-relaxed">{answer.lead}</p>
      <ul className="mt-2.5 space-y-1.5">
        {answer.can.map((line) => (
          <li key={line} className="flex gap-2 text-sm leading-relaxed">
            <Check
              className="mt-1 h-3.5 w-3.5 shrink-0 text-primary"
              aria-hidden
            />
            <span>{line}</span>
          </li>
        ))}
      </ul>
      <ul className="mt-3 space-y-1.5 border-t border-border/60 pt-3">
        {answer.limits.map((line) => (
          <li
            key={line}
            className="text-sm leading-relaxed text-muted-foreground"
          >
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Said when the question is about something the app does not do. */
export function NoAnswer() {
  return (
    <div className="rounded-2xl border border-dashed border-border/70 bg-muted/30 p-4 text-left">
      <p className="text-sm font-semibold">I don’t have an answer for that.</p>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        I only answer from what TaskPilot actually does, so anything outside it
        gets nothing back rather than a guess. Ask me “what can you do?” for the
        whole list, or browse every settings page and search it by name.
      </p>
      <CardLink href="/settings" label="Browse all settings" />
    </div>
  );
}

/**
 * Said when a file was attached and nobody could read it.
 *
 * A separate card because the honest thing to report is a failure to read, not a
 * failure to answer — the keyword index that stands in for the model cannot open
 * a PDF, and pretending the question came without a file would be a lie about
 * what was just looked at.
 */
export function UnreadFiles({ names }: { names: string[] }) {
  return (
    <div className="rounded-2xl border border-dashed border-border/70 bg-muted/30 p-4 text-left">
      <p className="text-sm font-semibold">
        I could not read {names.length === 1 ? "that file" : "those files"} just now.
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        Reading {names.join(", ")} needs the answering service, which did not come
        back this time. Nothing was stored either way — try again in a moment, or
        ask the question without the file.
      </p>
    </div>
  );
}
