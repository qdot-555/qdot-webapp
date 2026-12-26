"use client";

import { useEffect, useState } from "react";
import { Building2, Check, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  ORG_CODE_LENGTH,
  formatOrganizationCode,
  isValidOrganizationCode,
  looksLikeOrganizationCode,
  normalizeOrganizationCode,
} from "@/lib/organization-code";

export type FoundOrganization = { id: string; name: string; organizationCode: string };

const MIN = 3;

/**
 * Finds another organization by name or by its full code to invite for collaboration (owners and
 * admins). Shows only the name and code; organizations that opted out are never listed. Part of a
 * code finds no organization by code (codes are matched whole), but is still searched as a name.
 */
export function OrganizationSearch({
  orgId,
  selected,
  onSelect,
  autoFocus,
}: {
  /** The organization doing the inviting. */
  orgId: string;
  selected: FoundOrganization | null;
  onSelect: (org: FoundOrganization | null) => void;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoundOrganization[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = query.trim();
  // Something that looks like a code (e.g. "IN 4821") still searches by name, since names like
  // "HR 360" look the same; the hint about the full code shows only when nothing is found.
  const code = normalizeOrganizationCode(trimmed);
  const typingCode = looksLikeOrganizationCode(trimmed);
  const codeProblem = !typingCode || isValidOrganizationCode(code)
    ? null
    : code.length < ORG_CODE_LENGTH
      ? `Enter the full ${ORG_CODE_LENGTH}-character code, e.g. IN 4821 7730 9152 6.`
      : "This code is not valid. Check it for typos.";
  const searchable = trimmed.length >= MIN;

  useEffect(() => {
    if (!searchable) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`/api/organizations/${orgId}/collaboration-directory?q=${encodeURIComponent(trimmed)}`, {
        credentials: "include",
        signal: request.signal,
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) throw new Error(data.error || "Search failed");
          setResults(data.organizations ?? []);
          setError(null);
        })
        .catch((err) => {
          if ((err as Error).name !== "AbortError") setError((err as Error).message);
        })
        .finally(() => {
          if (!request.signal.aborted) setLoading(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [orgId, trimmed, searchable]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          aria-label="Organization name or code"
          placeholder="Organization name or full code"
          value={query}
          autoFocus={autoFocus}
          onChange={(e) => {
            setQuery(e.target.value);
            if (selected) onSelect(null);
          }}
          className="pl-9 text-sm"
        />
      </div>
      {trimmed.length > 0 && trimmed.length < MIN && !typingCode ? (
        <p className="text-[11px] text-muted-foreground">Type at least {MIN} characters.</p>
      ) : null}
      {codeProblem && !(searchable && (loading || results.length > 0)) ? (
        <p className="text-[11px] text-muted-foreground">{codeProblem}</p>
      ) : null}
      {error && searchable ? <p className="text-[11px] text-destructive">{error}</p> : null}
      {searchable && !loading && !error && results.length === 0 ? (
        <p className="rounded-md border border-dashed border-border/70 p-3 text-center text-xs text-muted-foreground">
          No organization found. It may not use Qdot yet, may have chosen not to be found, or you may already be
          connected. You can invite someone there by email instead.
        </p>
      ) : null}
      {results.length > 0 && searchable ? (
        <ul className="max-h-56 space-y-1 overflow-y-auto" role="listbox" aria-label="Organizations found">
          {results.map((org) => {
            const isSelected = selected?.id === org.id;
            return (
              <li key={org.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => onSelect(isSelected ? null : org)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors",
                    isSelected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border/70 hover:bg-muted/40"
                  )}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{org.name}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">Code: {formatOrganizationCode(org.organizationCode)}</span>
                  </span>
                  {isSelected ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {loading ? <p className="text-[11px] text-muted-foreground">Searching…</p> : null}
    </div>
  );
}
