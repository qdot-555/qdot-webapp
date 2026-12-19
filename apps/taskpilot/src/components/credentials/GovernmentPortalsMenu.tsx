"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Globe, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { useCredentialTypes, type CredentialType } from "@/lib/hooks";
import { ConfigureUrlDialog } from "./ConfigureUrlDialog";
import { openUrlInNewTab, resolveLaunchUrl } from "./credentialRowActions";
import { toast } from "sonner";

export interface GovernmentPortalsMenuProps {
  /** Owners & admins can configure or edit portal URLs directly from the menu. */
  canManagePortals?: boolean;
}

export function GovernmentPortalsMenu({ canManagePortals = false }: GovernmentPortalsMenuProps) {
  const [open, setOpen] = useState(false);
  const [configureType, setConfigureType] = useState<CredentialType | null>(null);
  const { data: typesData, isLoading } = useCredentialTypes({ enabled: open });

  const { readyPortals, unconfiguredPortals } = useMemo(() => {
    const ready: Array<{ type: CredentialType; url: string }> = [];
    const missing: CredentialType[] = [];
    for (const type of typesData ?? []) {
      const url = resolveLaunchUrl(type);
      if (url) {
        ready.push({ type, url });
      } else {
        missing.push(type);
      }
    }
    return { readyPortals: ready, unconfiguredPortals: missing };
  }, [typesData]);

  const handleLaunch = (url: string, name: string) => {
    setOpen(false);
    if (!openUrlInNewTab(url)) {
      toast.error(`Couldn't open ${name}. Check your popup blocker.`);
    }
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 shrink-0 gap-1.5"
            aria-label="Open government portals"
            title="Quick-open Indian tax & compliance portals"
          >
            <Globe className="h-4 w-4 shrink-0" aria-hidden />
            <span className="hidden sm:inline">Portals</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-0" align="end">
          <Command>
            <CommandInput placeholder="Search portals (ITR, GST, TRACES, MCA)..." />
            <CommandList className="max-h-80">
              {isLoading ? (
                <div className="space-y-1.5 p-2">
                  <Skeleton className="h-7 w-full" />
                  <Skeleton className="h-7 w-full" />
                  <Skeleton className="h-7 w-full" />
                </div>
              ) : (
                <>
              <CommandEmpty>No matching portal found.</CommandEmpty>
              {readyPortals.length > 0 ? (
                <CommandGroup heading="Ready to launch">
                  {readyPortals.map(({ type, url }) => (
                    <CommandItem
                      key={type.id}
                      value={`${type.name} ${type.slug}`}
                      onSelect={() => handleLaunch(url, type.name)}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="flex min-w-0 items-center gap-2 truncate">
                        <ExternalLink
                          className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                        <span className="truncate">{type.name}</span>
                      </span>
                      {canManagePortals ? (
                        <button
                          type="button"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
                          title={`Edit ${type.name} URL`}
                          aria-label={`Edit ${type.name} URL`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen(false);
                            setConfigureType(type);
                          }}
                        >
                          <Pencil className="h-3 w-3" aria-hidden />
                        </button>
                      ) : null}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}

              {canManagePortals && unconfiguredPortals.length > 0 ? (
                <CommandGroup heading="Configure URL">
                  {unconfiguredPortals.map((type) => (
                    <CommandItem
                      key={type.id}
                      value={`${type.name} ${type.slug}`}
                      onSelect={() => {
                        setOpen(false);
                        setConfigureType(type);
                      }}
                      className="flex items-center gap-2 text-muted-foreground"
                    >
                      <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{type.name}</span>
                      <span className="ml-auto text-[10px]">Set URL</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {canManagePortals ? (
        <ConfigureUrlDialog
          open={Boolean(configureType)}
          onOpenChange={(next) => {
            if (!next) setConfigureType(null);
          }}
          type={configureType}
          onSaved={(savedUrl, options) => {
            if (!options.launch) {
              toast.success("Portal URL updated");
              return;
            }
            if (!openUrlInNewTab(savedUrl)) {
              toast.error("URL saved, but the site couldn't open. Check your popup blocker.");
              return;
            }
            toast.success("Portal URL saved and launched");
          }}
        />
      ) : null}
    </>
  );
}
