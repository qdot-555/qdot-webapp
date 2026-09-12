"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, CheckSquare, LayoutGrid, Search, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MIN_SEARCH_QUERY_LENGTH } from "@/lib/search/constants";
import { useGlobalSearch } from "@/lib/search/client/useGlobalSearch";
import type { SearchEntityType, SearchResult } from "@/lib/search/types";

const GROUP_META: Record<
  SearchEntityType,
  { label: string; icon: typeof Building2 }
> = {
  task: { label: "Tasks", icon: CheckSquare },
  board: { label: "Boards", icon: LayoutGrid },
  customer: { label: "Customers", icon: Building2 },
  member: { label: "Employees", icon: Users },
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

interface GlobalSearchProps {
  className?: string;
}

export default function GlobalSearch({ className }: GlobalSearchProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data, isFetching, isLoading } = useGlobalSearch(query);
  const results = data?.results ?? [];

  const groupedResults = useMemo(() => {
    const groups = new Map<SearchEntityType, SearchResult[]>();
    for (const result of results) {
      const list = groups.get(result.type) ?? [];
      list.push(result);
      groups.set(result.type, list);
    }
    return groups;
  }, [results]);

  const showResults = query.trim().length >= MIN_SEARCH_QUERY_LENGTH;
  const isSearching = showResults && (isLoading || isFetching);

  const handleSelect = useCallback(
    (href: string) => {
      setOpen(false);
      setMobileOpen(false);
      setQuery("");
      router.push(href);
    },
    [router]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
        if (window.matchMedia("(max-width: 639px)").matches) {
          setMobileOpen(true);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const renderResults = (onSelect: (href: string) => void) => (
    <Command shouldFilter={false} className="rounded-lg border-0 bg-transparent shadow-none">
      <CommandList className="max-h-[min(360px,50vh)]">
        {!showResults ? (
          <div className="px-3 py-6 text-center text-sm text-muted-foreground">
            Type at least {MIN_SEARCH_QUERY_LENGTH} characters to search customers and team members.
          </div>
        ) : isSearching && results.length === 0 ? (
          <div className="flex items-center justify-center gap-2 px-3 py-6 text-sm text-muted-foreground">
            <LoadingSpinner size="sm" className="h-4 w-4" aria-hidden />
            Searching…
          </div>
        ) : results.length === 0 ? (
          <CommandEmpty>No results for &ldquo;{query.trim()}&rdquo;</CommandEmpty>
        ) : (
          Array.from(groupedResults.entries()).map(([type, items]) => {
            const meta = GROUP_META[type];
            const Icon = meta.icon;
            return (
              <CommandGroup key={type} heading={meta.label}>
                {items.map((result) => (
                  <CommandItem
                    key={`${result.type}-${result.id}`}
                    value={`${result.type}-${result.id}`}
                    onSelect={() => onSelect(result.href)}
                    className="cursor-pointer gap-3 py-2.5"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{result.title}</div>
                      {result.subtitle ? (
                        <div className="truncate text-xs text-muted-foreground">
                          {result.subtitle}
                        </div>
                      ) : null}
                    </div>
                    <Badge variant="outline" className="shrink-0 text-[10px] font-normal">
                      {result.matchedField}
                    </Badge>
                  </CommandItem>
                ))}
              </CommandGroup>
            );
          })
        )}
      </CommandList>
    </Command>
  );

  const renderSearchInput = (inputClassName?: string) => (
    <div className="relative w-full">
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={open || mobileOpen}
        aria-controls="global-search-results"
        aria-label="Search customers and team members"
        placeholder="Search customers, team…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            setMobileOpen(false);
            inputRef.current?.blur();
          }
        }}
        className={cn(
          "h-9 w-full border-border/60 bg-muted/30 pl-9 pr-16 text-sm shadow-sm",
          "placeholder:text-muted-foreground/80 focus-visible:bg-background",
          inputClassName,
          className
        )}
      />
      <kbd
        className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 select-none items-center gap-0.5 rounded border border-border/60 bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-flex"
        aria-hidden
      >
        <span className="text-xs">⌘</span>K
      </kbd>
      {isSearching ? (
        <LoadingSpinner size="sm" className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground sm:right-12"
          aria-hidden
        />
      ) : null}
    </div>
  );

  return (
    <>
      {/* Desktop / tablet inline search */}
      <div className="hidden min-w-0 flex-1 sm:block sm:max-w-md">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverAnchor asChild>{renderSearchInput()}</PopoverAnchor>
          <PopoverContent
            id="global-search-results"
            align="start"
            sideOffset={6}
            className="w-[var(--radix-popover-trigger-width)] min-w-[280px] p-0"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            {renderResults(handleSelect)}
          </PopoverContent>
        </Popover>
      </div>

      {/* Mobile: icon opens full-screen dialog */}
      <div className="sm:hidden">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-9 w-9 shrink-0 border-border/60 bg-muted/30 shadow-sm"
          aria-label="Open search"
          onClick={() => setMobileOpen(true)}
        >
          <Search className="h-4 w-4" />
        </Button>

        <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
          <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
            <DialogHeader className="border-b px-4 py-3">
              <DialogTitle className="text-base">Search</DialogTitle>
            </DialogHeader>
            <div className="border-b px-3 py-2">{renderSearchInput("pr-9")}</div>
            <div id="global-search-results-mobile" className="max-h-[60vh] overflow-hidden">
              {renderResults(handleSelect)}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </>
  );
}
