"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { GSTIN_PATTERN } from "@/lib/billing/gst-states";
import { GSTIN_CHECKSUM_MESSAGE, gstinChecksumOk } from "@/lib/gstin";
import { useGstAnswer } from "../hooks";

/**
 * Asked once, before the first document: whether the business is registered
 * under GST. Yes saves the GSTIN on the company profile; No makes its invoices
 * bills of supply.
 */
export function GstQuestion({ canAnswer }: { canAnswer: boolean }) {
  const answer = useGstAnswer();
  const [mode, setMode] = useState<"ask" | "gstin">("ask");
  const [gstin, setGstin] = useState("");
  const [error, setError] = useState<string | null>(null);

  const send = async (value: Parameters<typeof answer.mutateAsync>[0]) => {
    setError(null);
    try {
      await answer.mutateAsync(value);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your answer");
    }
  };

  return (
    <section
      aria-labelledby="gst-question"
      className="rounded-xl border border-primary/30 bg-primary/5 p-4"
    >
      <h3 id="gst-question" className="font-semibold">
        Is your business registered under GST?
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Registered businesses issue tax invoices with GST. Without a GSTIN, invoices are bills of supply with no tax
        on them. You answer this once; it is saved on the company profile.
      </p>
      {!canAnswer ? (
        <p className="mt-3 text-sm">
          An owner or admin needs to answer this before an invoice can be issued. You can still save a draft.
        </p>
      ) : mode === "ask" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => setMode("gstin")} disabled={answer.isPending}>
            Yes, I have a GSTIN
          </Button>
          <Button variant="outline" onClick={() => send({ registered: false })} disabled={answer.isPending}>
            {answer.isPending && <LoadingSpinner size="sm" className="mr-1.5" />}
            No, I am not registered
          </Button>
        </div>
      ) : (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = gstin.trim().toUpperCase();
            if (!GSTIN_PATTERN.test(value)) {
              setError("Enter a valid 15-character GSTIN, like 29ABCDE1234F1ZW.");
              return;
            }
            if (!gstinChecksumOk(value)) {
              setError(GSTIN_CHECKSUM_MESSAGE);
              return;
            }
            send({ registered: true, gstin: value });
          }}
        >
          <label className="block text-sm font-medium">
            GSTIN
            <Input
              className="mt-1 w-56 uppercase"
              autoFocus
              maxLength={15}
              value={gstin}
              onChange={(e) => {
                setGstin(e.target.value);
                setError(null);
              }}
            />
          </label>
          <Button type="submit" disabled={answer.isPending}>
            {answer.isPending && <LoadingSpinner size="sm" className="mr-1.5" />}
            Save GSTIN
          </Button>
          <Button type="button" variant="ghost" onClick={() => setMode("ask")} disabled={answer.isPending}>
            Back
          </Button>
        </form>
      )}
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </section>
  );
}
