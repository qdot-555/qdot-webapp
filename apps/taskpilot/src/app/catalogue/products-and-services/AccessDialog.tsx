"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, ShieldCheck, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { addEmails, isEmail, removeEmail } from "@/lib/marketplace/access";

interface Member {
  email: string;
  displayName: string | null;
  role: string;
}

interface AccessDialogProps {
  /** The list as the server had it, so the count is right before the fetch. */
  initialEmails: string[];
}

/**
 * Handing out access to the catalogue, for an owner or admin.
 *
 * Addresses rather than accounts: someone can be added before they have signed
 * in, and stays added if their name or role changes. Owners and admins are not
 * on the list and cannot be removed from it — they are the ones granting it.
 */
/** Whether two lists hold the same addresses, so saving can be offered only when
 *  there is something to save. */
function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((email, i) => email === b[i]);
}

export default function AccessDialog({ initialEmails }: AccessDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [emails, setEmails] = useState(initialEmails);
  /** The list as the server last confirmed it, so closing can undo unsaved edits. */
  const [saved, setSaved] = useState(initialEmails);
  const [changed, setChanged] = useState<{ at: string | null; by: string | null }>({
    at: null,
    by: null,
  });
  const [members, setMembers] = useState<Member[]>([]);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  /** Opening reloads the list, so two admins do not overwrite each other blind. */
  async function load() {
    try {
      const res = await fetch("/api/marketplace/access");
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed to load access");
      const list = data.emails as string[];
      setEmails(list);
      setSaved(list);
      setChanged({ at: data.updatedAt ?? null, by: data.updatedBy ?? null });
      setMembers((data.members ?? []) as Member[]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load access");
    }
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setDraft("");
      load();
    } else {
      // Closing without saving means the edits were abandoned, so the dialog must
      // not still be holding them the next time it opens.
      setEmails(saved);
    }
  }

  /** Accepts one address or a pasted list separated by commas or spaces. */
  function add(raw: string) {
    const parts = raw.split(/[\s,;]+/).filter(Boolean);
    const bad = parts.filter((p) => !isEmail(p));
    if (bad.length > 0) {
      toast.error(`Not an email address: ${bad.join(", ")}`);
      return;
    }
    const next = addEmails(emails, parts);
    if (next.length === emails.length) {
      toast.message("That address already has access");
      return;
    }
    setEmails(next);
    setDraft("");
  }

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/marketplace/access", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed to save access");
      setSaved(emails);
      toast.success(
        emails.length === 0
          ? "Access is now limited to owners and admins"
          : `${emails.length} ${emails.length === 1 ? "person" : "people"} can open Products & Services`
      );
      setOpen(false);
      // The gate runs on the server, so the pages have to be told to look again.
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save access");
    } finally {
      setSaving(false);
    }
  }

  // Members already allowed do not need offering again.
  const suggestions = members.filter((m) => !emails.includes(m.email));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <ShieldCheck className="h-4 w-4" aria-hidden />
          Manage access
          {initialEmails.length > 0 && (
            <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
              {initialEmails.length}
            </span>
          )}
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Who can open Products &amp; Services</DialogTitle>
          <DialogDescription>
            Owners and admins always can. Add the email addresses of anyone else
            who should get in.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) add(draft);
          }}
        >
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="name@company.com"
            aria-label="Email address to allow"
            autoComplete="off"
          />
          <Button type="submit" disabled={!draft.trim()} className="shrink-0 gap-1.5">
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </Button>
        </form>

        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
            Allowed addresses
          </p>
          {emails.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
              No one added yet — only owners and admins can open it.
            </p>
          ) : (
            <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border">
              {emails.map((email) => (
                <li key={email} className="flex items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{email}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${email}`}
                    onClick={() => setEmails(removeEmail(emails, email))}
                    className="h-7 w-7 shrink-0 hover:bg-destructive/10 hover:text-destructive"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {/* Where a change came from, so a second admin is not left guessing. */}
          {changed.at && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Last changed{" "}
              {new Date(changed.at).toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
              {changed.by ? ` by ${changed.by}` : ""}
            </p>
          )}
        </div>

        {/* Retyping the address of someone already in the workspace is busywork. */}
        {suggestions.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
              From your organization
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {suggestions.map((m) => (
                <li key={m.email}>
                  <button
                    type="button"
                    onClick={() => add(m.email)}
                    title={m.displayName ?? m.email}
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors hover:border-primary/40 hover:bg-primary/5"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden />
                    {m.email}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          {/* Through the same path as Esc and the X, so cancelling really cancels
              rather than just hiding the dialog with the edits still in it. */}
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={save}
            // Nothing edited means nothing to write, and an admin who opened the
            // dialog to look should not be able to stamp their name on it.
            disabled={saving || sameList(emails, saved)}
            className="gap-2"
          >
            {saving && <LoadingSpinner size="sm" />}
            Save access
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
