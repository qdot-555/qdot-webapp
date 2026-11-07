"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Download,
  ExternalLink,
  FolderOpen,
  Info,
  MoreHorizontal,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { API } from "@/lib/api-paths";
import { APP_ROUTES } from "@/lib/app-routes";
import { useBusyState } from "@/lib/hooks/useBusyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import { cn } from "@/lib/utils";
import { isSafeDriveExternalUrl } from "@/lib/storage/policy";

type CustomerRow = { id: string; name: string; company: string | null; fileCount: number };
type FyRow = { fyKey: string; fyLabel: string; fileCount: number };
type FileRow = {
  id: string;
  attachmentKind: string;
  attachmentId: string;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
  storageProvider: string;
  externalUrl: string | null;
  uploadedAt: string;
  availability: string;
  taskId: string;
  boardId: string;
  taskTitle: string;
  boardName: string;
  downloadUrl: string;
  previewUrl: string;
  previewMode: "image" | "pdf" | "none";
};

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function fileCountLabel(n: number): string {
  return n === 1 ? "1 file" : `${n} files`;
}

/** Short human type for the Type column (MIME stays in title tooltip). */
function humanFileType(contentType: string | null): string {
  if (!contentType) return "—";
  const ct = contentType.toLowerCase();
  if (ct.includes("pdf")) return "PDF";
  if (ct.includes("spreadsheet") || ct.includes("excel") || ct.endsWith("sheet")) return "Excel";
  if (ct.includes("wordprocessing") || ct.includes("msword") || ct.includes("word")) return "Word";
  if (ct.includes("presentation") || ct.includes("powerpoint")) return "PowerPoint";
  if (ct.startsWith("image/")) return "Image";
  if (ct.startsWith("text/") || ct.includes("csv")) return "Text";
  if (ct.includes("zip") || ct.includes("compressed")) return "Zip";
  const subtype = ct.split("/")[1];
  if (subtype && subtype.length <= 8 && !subtype.includes(".")) return subtype.toUpperCase();
  return "File";
}

function CustomerListSkeleton() {
  return (
    <div className="space-y-2" aria-hidden>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="space-y-1.5 rounded-lg px-3 py-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

function FilesTableSkeleton() {
  return (
    <div className="space-y-2 rounded-lg border p-3" aria-hidden>
      <Skeleton className="h-8 w-full" />
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function FileExplorerClient(props: {
  orgId: string;
  initialCustomerId?: string | null;
  initialFyKey?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const workspaceId = searchParams.get("workspaceId");
  const highlightAttachmentId = searchParams.get("attachmentId");
  const taskIdFilter = searchParams.get("taskId");
  const autoPreview = searchParams.get("autoPreview") === "1";

  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [backfillPhase, setBackfillPhase] = useState<string | null>(null);
  const [customerQ, setCustomerQ] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    props.initialCustomerId ?? null
  );
  const [fys, setFys] = useState<FyRow[]>([]);
  const [fyKey, setFyKey] = useState<string | null>(props.initialFyKey ?? null);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [provider, setProvider] = useState<string>("all");
  const [fileQ, setFileQ] = useState("");
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [loadingFys, setLoadingFys] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasLoadedFilesOnce, setHasLoadedFilesOnce] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileRow | null>(null);
  const [driveConnected, setDriveConnected] = useState<boolean | null>(null);
  const { busy: driveBusy, run: runDrive } = useBusyState();

  const customersAbort = useRef<AbortController | null>(null);
  const fysAbort = useRef<AbortController | null>(null);
  const filesAbort = useRef<AbortController | null>(null);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  const selectedFyLabel = useMemo(() => {
    if (!fyKey) return null;
    return fys.find((f) => f.fyKey === fyKey)?.fyLabel ?? `FY ${fyKey}`;
  }, [fys, fyKey]);

  const hasActiveFileFilters = Boolean(
    taskIdFilter || fileQ.trim().length >= 2 || provider !== "all"
  );

  // Soft-nav prop sync (App Router may reuse this client instance) — during render, not in effects.
  const [syncedProps, setSyncedProps] = useState({
    initialCustomerId: props.initialCustomerId,
    initialFyKey: props.initialFyKey,
  });
  if (
    syncedProps.initialCustomerId !== props.initialCustomerId ||
    syncedProps.initialFyKey !== props.initialFyKey
  ) {
    setSyncedProps({ initialCustomerId: props.initialCustomerId, initialFyKey: props.initialFyKey });
    if (syncedProps.initialCustomerId !== props.initialCustomerId) {
      setSelectedCustomerId(props.initialCustomerId ?? null);
    }
    if (syncedProps.initialFyKey !== props.initialFyKey && props.initialFyKey) {
      setFyKey(props.initialFyKey);
    }
  }

  const loadCustomers = useCallback(async () => {
    customersAbort.current?.abort();
    const ac = new AbortController();
    customersAbort.current = ac;
    setLoadingCustomers(true);
    try {
      const sp = new URLSearchParams();
      if (workspaceId) sp.set("workspaceId", workspaceId);
      if (customerQ.trim().length >= 2) sp.set("q", customerQ.trim());
      const res = await fetch(`${API.ORG_FILES_CUSTOMERS(props.orgId)}?${sp}`, {
        credentials: "include",
        signal: ac.signal,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load customers");
      if (ac.signal.aborted) return;
      setCustomers(json.customers ?? []);
      setBackfillPhase(json.backfillPhase ?? null);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      toast.error(e instanceof Error ? e.message : "Failed to load customers");
    } finally {
      setLoadingCustomers(false);
    }
  }, [props.orgId, workspaceId, customerQ]);

  useEffect(() => {
    const t = setTimeout(() => void loadCustomers(), 200);
    return () => clearTimeout(t);
  }, [loadCustomers]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(API.INTEGRATIONS_STORAGE, { credentials: "include" });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        const conn = json?.connection;
        setDriveConnected(
          Boolean(
            json?.ok &&
              json?.featureEnabled &&
              conn &&
              conn.provider === "google_drive" &&
              conn.enabled &&
              conn.status === "connected"
          )
        );
      } catch {
        if (!cancelled) setDriveConnected(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        document.getElementById("files-customer-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loadFys = useCallback(
    async (customerId: string) => {
      fysAbort.current?.abort();
      const ac = new AbortController();
      fysAbort.current = ac;
      try {
        const sp = new URLSearchParams();
        if (workspaceId) sp.set("workspaceId", workspaceId);
        const res = await fetch(
          `${API.ORG_FILES_CUSTOMER_FYS(props.orgId, customerId)}?${sp}`,
          { credentials: "include", signal: ac.signal }
        );
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load financial years");
        if (ac.signal.aborted) return;
        const nextFys = (json.fys ?? []) as FyRow[];
        setFys(nextFys);
        if (nextFys.length === 0) {
          setFyKey(null);
          return;
        }
        const preferred =
          props.initialFyKey && nextFys.some((f) => f.fyKey === props.initialFyKey)
            ? props.initialFyKey
            : (json.defaultFyKey as string | null);
        setFyKey(preferred && nextFys.some((f) => f.fyKey === preferred) ? preferred : nextFys[0]!.fyKey);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        toast.error(e instanceof Error ? e.message : "Failed to load FYs");
        setFys([]);
        setFyKey(null);
      } finally {
        // A cancelled load leaves the spinner to the one that replaced it.
        if (!ac.signal.aborted) setLoadingFys(false);
      }
    },
    [props.orgId, props.initialFyKey, workspaceId]
  );

  // Reset the pane during render whenever the FY load inputs change (mirrors the FY effect's deps);
  // the file pane resets only when the selected customer changes (not on every FY refetch).
  const [paneFor, setPaneFor] = useState<{
    customerId: string | null;
    orgId: string;
    workspaceId: string | null;
    initialFyKey: string | null | undefined;
  } | null>(null);
  if (
    !paneFor ||
    paneFor.customerId !== selectedCustomerId ||
    paneFor.orgId !== props.orgId ||
    paneFor.workspaceId !== workspaceId ||
    paneFor.initialFyKey !== props.initialFyKey
  ) {
    setPaneFor({
      customerId: selectedCustomerId,
      orgId: props.orgId,
      workspaceId,
      initialFyKey: props.initialFyKey,
    });
    if (!selectedCustomerId) {
      setFys([]);
      setFyKey(null);
      setFiles([]);
      setNextCursor(null);
      setHasLoadedFilesOnce(false);
      setLoadingFiles(false);
    } else {
      if ((paneFor?.customerId ?? null) !== selectedCustomerId) {
        setFiles([]);
        setNextCursor(null);
        setHasLoadedFilesOnce(false);
        if (!props.initialFyKey) setFyKey(null);
      }
      setLoadingFys(true);
    }
  }

  useEffect(() => {
    if (!selectedCustomerId) return;
    // loadFys only sets state after its awaits (loading was set during render above).
    void (async () => {
      await loadFys(selectedCustomerId);
    })();
  }, [selectedCustomerId, loadFys, props.initialFyKey]);

  const loadFiles = useCallback(
    async (opts?: { cursor?: string | null; append?: boolean }) => {
      if (!selectedCustomerId || !fyKey) return;
      filesAbort.current?.abort();
      const ac = new AbortController();
      filesAbort.current = ac;
      const append = Boolean(opts?.append);
      if (append) setLoadingMore(true);
      else setLoadingFiles(true);
      try {
        const sp = new URLSearchParams();
        if (workspaceId) sp.set("workspaceId", workspaceId);
        if (fileQ.trim().length >= 2) sp.set("q", fileQ.trim());
        if (provider !== "all") sp.set("provider", provider);
        if (taskIdFilter) sp.set("taskId", taskIdFilter);
        if (opts?.cursor) sp.set("cursor", opts.cursor);
        sp.set("limit", "50");
        const res = await fetch(
          `${API.ORG_FILES_CUSTOMER_FY(props.orgId, selectedCustomerId, fyKey)}?${sp}`,
          { credentials: "include", signal: ac.signal }
        );
        const json = await res.json();
        if (ac.signal.aborted) return;
        if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load files");
        const list = (json.files ?? []) as FileRow[];
        setFiles((prev) => (append ? [...prev, ...list] : list));
        setNextCursor(json.nextCursor ?? null);
        setHasLoadedFilesOnce(true);
        if (!append && highlightAttachmentId) {
          const hit = list.find((f) => f.attachmentId === highlightAttachmentId);
          if (hit && autoPreview && hit.previewMode !== "none") setPreviewFile(hit);
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        toast.error(e instanceof Error ? e.message : "Failed to load files");
        if (!append) {
          setFiles([]);
          setNextCursor(null);
          setHasLoadedFilesOnce(true);
        }
      } finally {
        // Always clear busy flags — aborted requests must not leave the pane stuck loading.
        setLoadingFiles(false);
        setLoadingMore(false);
      }
    },
    [
      props.orgId,
      selectedCustomerId,
      fyKey,
      workspaceId,
      fileQ,
      provider,
      taskIdFilter,
      highlightAttachmentId,
      autoPreview,
    ]
  );

  // No customer/FY means nothing to load: clear the busy flag during render.
  if ((!selectedCustomerId || !fyKey) && loadingFiles) setLoadingFiles(false);

  useEffect(() => {
    if (!selectedCustomerId || !fyKey) return;
    const t = setTimeout(() => void loadFiles(), 200);
    return () => {
      clearTimeout(t);
      filesAbort.current?.abort();
    };
  }, [selectedCustomerId, fyKey, loadFiles]);

  const navigateCustomer = (customerId: string) => {
    setSelectedCustomerId(customerId);
    const sp = new URLSearchParams(searchParams.toString());
    sp.delete("taskId");
    sp.delete("attachmentId");
    sp.delete("autoPreview");
    router.push(`${APP_ROUTES.FILES_CUSTOMER(customerId)}?${sp}`);
  };

  const navigateFy = (next: string) => {
    if (!selectedCustomerId || !next) return;
    setFyKey(next);
    setHasLoadedFilesOnce(false);
    const sp = new URLSearchParams(searchParams.toString());
    router.push(`${APP_ROUTES.FILES_CUSTOMER_FY(selectedCustomerId, next)}?${sp}`);
  };

  const clearQueryParam = (key: string) => {
    const sp = new URLSearchParams(searchParams.toString());
    sp.delete(key);
    const base = selectedCustomerId
      ? fyKey
        ? APP_ROUTES.FILES_CUSTOMER_FY(selectedCustomerId, fyKey)
        : APP_ROUTES.FILES_CUSTOMER(selectedCustomerId)
      : APP_ROUTES.FILES;
    router.push(sp.toString() ? `${base}?${sp}` : base);
  };

  const openFolderInDrive = () =>
    runDrive(async () => {
      if (!selectedCustomerId) return;
      try {
        const sp = new URLSearchParams({ customerId: selectedCustomerId });
        if (fyKey) sp.set("fyKey", fyKey);
        const res = await fetch(`${API.ORG_FILES_FOLDER_LINK(props.orgId)}?${sp}`, {
          credentials: "include",
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok || !json.url) {
          toast.error(
            res.status === 404
              ? "Google Drive is not connected or this folder is unavailable"
              : "Drive folder unavailable"
          );
          return;
        }
        if (!isSafeDriveExternalUrl(json.url)) {
          toast.error("Unsafe Drive URL");
          return;
        }
        window.open(json.url, "_blank", "noopener,noreferrer");
      } catch {
        toast.error("Drive folder unavailable");
      }
    });

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col md:flex-row">
      <aside className="w-full shrink-0 border-b bg-muted/20 md:w-72 md:border-b-0 md:border-r">
        <div className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-primary" aria-hidden />
            <h1 className="text-lg font-semibold">File Explorer</h1>
          </div>
          {workspaceId ? (
            <div className="flex items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-xs">
              <span className="text-muted-foreground">Showing: this workspace</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1"
                onClick={() => clearQueryParam("workspaceId")}
                aria-label="Clear workspace filter"
              >
                <X className="h-3.5 w-3.5" aria-hidden /> Clear
              </Button>
            </div>
          ) : null}
          {taskIdFilter ? (
            <div className="flex items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-xs">
              <span className="text-muted-foreground">Showing: this task</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1"
                onClick={() => clearQueryParam("taskId")}
                aria-label="Clear task filter"
              >
                <X className="h-3.5 w-3.5" aria-hidden /> Clear
              </Button>
            </div>
          ) : null}
          {backfillPhase && backfillPhase !== "done" ? (
            <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-200">
              Indexing files… ({backfillPhase})
            </p>
          ) : null}
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
            <Input
              id="files-customer-search"
              className="pl-8"
              placeholder="Search customers (/)"
              aria-label="Search customers"
              value={customerQ}
              onChange={(e) => setCustomerQ(e.target.value)}
            />
          </div>
          <div
            className="max-h-[50vh] space-y-1 overflow-y-auto md:max-h-[calc(100vh-12rem)]"
            role="listbox"
            aria-label="Customers with files"
          >
            {loadingCustomers ? (
              <CustomerListSkeleton />
            ) : customers.length === 0 ? (
              <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                {customerQ.trim().length >= 2 ? (
                  "No matching customers."
                ) : (
                  <>
                    No customers with files yet.{" "}
                    <Link href={APP_ROUTES.ORG_CUSTOMERS} className="underline">
                      Add customer
                    </Link>
                  </>
                )}
              </div>
            ) : (
              customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="option"
                  aria-selected={selectedCustomerId === c.id}
                  onClick={() => navigateCustomer(c.id)}
                  className={cn(
                    "flex w-full flex-col rounded-lg px-3 py-2 text-left text-sm transition-colors",
                    selectedCustomerId === c.id
                      ? "bg-primary/10 text-primary"
                      : "hover:bg-muted"
                  )}
                >
                  <span className="font-medium">{c.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {c.company
                      ? `${c.company} · ${fileCountLabel(c.fileCount)}`
                      : fileCountLabel(c.fileCount)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col" aria-label="File browser">
        {!selectedCustomerId ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
            <p className="text-sm font-medium text-foreground">Choose a customer</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Browse their files by Indian financial year (1 Apr–31 Mar).
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-3 border-b px-4 py-3">
              <nav
                aria-label="Breadcrumb"
                className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground"
              >
                <Link href={APP_ROUTES.FILES} className="hover:text-foreground">
                  File Explorer
                </Link>
                <span aria-hidden>/</span>
                <span className="text-foreground">
                  {selectedCustomer?.name ?? (loadingCustomers ? "…" : "Customer")}
                </span>
                {selectedFyLabel ? (
                  <>
                    <span aria-hidden>/</span>
                    <span className="text-foreground">{selectedFyLabel}</span>
                  </>
                ) : null}
              </nav>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                {loadingFys ? (
                  <Skeleton className="h-9 w-48" />
                ) : fys.length === 0 ? null : (
                  <>
                    <div className="hidden md:block">
                      <Tabs value={fyKey ?? fys[0]!.fyKey} onValueChange={navigateFy}>
                        <TabsList>
                          {fys.map((f) => (
                            <TabsTrigger key={f.fyKey} value={f.fyKey}>
                              {f.fyLabel} · {fileCountLabel(f.fileCount)}
                            </TabsTrigger>
                          ))}
                        </TabsList>
                      </Tabs>
                    </div>
                    <div className="md:hidden">
                      <Select value={fyKey ?? fys[0]!.fyKey} onValueChange={navigateFy}>
                        <SelectTrigger aria-label="Financial year">
                          <SelectValue placeholder="Financial year" />
                        </SelectTrigger>
                        <SelectContent>
                          {fys.map((f) => (
                            <SelectItem key={f.fyKey} value={f.fyKey}>
                              {f.fyLabel} · {fileCountLabel(f.fileCount)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    placeholder="Search files"
                    aria-label="Search files"
                    className="h-9 w-40"
                    value={fileQ}
                    onChange={(e) => setFileQ(e.target.value)}
                    disabled={!fyKey}
                  />
                  <Select value={provider} onValueChange={setProvider} disabled={!fyKey}>
                    <SelectTrigger className="h-9 w-36" aria-label="Storage provider">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All providers</SelectItem>
                      <SelectItem value="supabase">TaskPilot Storage</SelectItem>
                      <SelectItem value="google_drive">Google Drive</SelectItem>
                    </SelectContent>
                  </Select>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void openFolderInDrive()}
                          loading={driveBusy}
                          loadingText="Opening…"
                          disabled={!selectedCustomerId || driveConnected === false}
                          aria-label={
                            driveConnected === false
                              ? "Open in Drive unavailable — Google Drive is not connected"
                              : "Open customer folder in Google Drive"
                          }
                        >
                          <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                          Open in Drive
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {driveConnected === false
                        ? "Connect Google Drive in Settings → Integrations to open folders here"
                        : "Open this customer’s FY folder in Google Drive"}
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  Indian financial year runs 1 Apr–31 Mar. Sidebar counts cover all years; the
                  selected year above is one year only.
                </span>
              </p>
            </div>

            <div
              className="flex-1 overflow-auto p-4"
              aria-busy={loadingFiles || loadingMore || undefined}
            >
              {loadingFys ? (
                <FilesTableSkeleton />
              ) : fys.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  No files indexed for this customer yet.
                </div>
              ) : loadingFiles && !hasLoadedFilesOnce ? (
                <FilesTableSkeleton />
              ) : files.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  {hasActiveFileFilters
                    ? "No files match your filters."
                    : `No files in ${selectedFyLabel ?? `FY ${fyKey}`}.`}
                </div>
              ) : (
                <div className={cn("space-y-3", loadingFiles && "opacity-70 transition-opacity")}>
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-sm" aria-label="Customer files">
                      <caption className="sr-only">
                        Files for {selectedCustomer?.name ?? "customer"}{" "}
                        {selectedFyLabel ? `(${selectedFyLabel})` : ""}
                      </caption>
                      <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-medium">Name</th>
                          <th className="px-3 py-2 font-medium">Type</th>
                          <th className="px-3 py-2 font-medium">Uploaded</th>
                          <th className="px-3 py-2 font-medium">Size</th>
                          <th className="px-3 py-2 font-medium">Task</th>
                          <th className="px-3 py-2 font-medium">Status</th>
                          <th className="px-3 py-2 font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {files.map((f) => {
                          const highlighted = f.attachmentId === highlightAttachmentId;
                          return (
                            <tr
                              key={f.id}
                            className={cn(
                              "border-t",
                              highlighted && "bg-primary/10 ring-2 ring-inset ring-primary/40",
                              taskIdFilter &&
                                f.taskId === taskIdFilter &&
                                !highlighted &&
                                "bg-muted/50"
                            )}
                            >
                              <td className="px-3 py-2">
                                <button
                                  type="button"
                                  className="text-left font-medium hover:underline"
                                  onClick={() => {
                                    if (f.previewMode !== "none") setPreviewFile(f);
                                    else window.open(f.downloadUrl, "_blank", "noopener,noreferrer");
                                  }}
                                >
                                  {f.fileName}
                                </button>
                              </td>
                            <td
                              className="px-3 py-2 text-muted-foreground"
                              title={f.contentType ?? undefined}
                            >
                              {humanFileType(f.contentType)}
                            </td>
                              <td className="px-3 py-2 text-muted-foreground">
                                {new Date(f.uploadedAt).toLocaleString()}
                              </td>
                              <td className="px-3 py-2 text-muted-foreground">
                                {formatBytes(f.sizeBytes)}
                              </td>
                              <td className="px-3 py-2">
                                <Link
                                  href={`/board/${f.boardId}?task=${f.taskId}`}
                                  className="hover:underline"
                                >
                                  {f.taskTitle}
                                </Link>
                                <div className="text-xs text-muted-foreground">{f.boardName}</div>
                              </td>
                            <td className="px-3 py-2 text-xs">
                              {f.availability === "available" ? (
                                <span className="text-muted-foreground">—</span>
                              ) : (
                                <span className="text-amber-700 dark:text-amber-300">
                                  Unavailable in Drive
                                </span>
                              )}
                            </td>
                              <td className="px-3 py-2">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8"
                                      aria-label={`Actions for ${f.fileName}`}
                                    >
                                      <MoreHorizontal className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    {f.previewMode !== "none" ? (
                                      <DropdownMenuItem onClick={() => setPreviewFile(f)}>
                                        Preview
                                      </DropdownMenuItem>
                                    ) : null}
                                    <DropdownMenuItem
                                      disabled={f.availability !== "available"}
                                      onClick={() =>
                                        window.open(f.downloadUrl, "_blank", "noopener,noreferrer")
                                      }
                                    >
                                      <Download className="mr-2 h-3.5 w-3.5" /> Download
                                    </DropdownMenuItem>
                                    {f.storageProvider === "google_drive" &&
                                    f.externalUrl &&
                                    isSafeDriveExternalUrl(f.externalUrl) ? (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          onClick={() =>
                                            window.open(
                                              f.externalUrl!,
                                              "_blank",
                                              "noopener,noreferrer"
                                            )
                                          }
                                        >
                                          Open in Drive
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                    <DropdownMenuItem
                                      onClick={async () => {
                                        const url = `${window.location.origin}${APP_ROUTES.FILES_CUSTOMER_FY(
                                          selectedCustomerId!,
                                          fyKey!
                                        )}?attachmentId=${f.attachmentId}&kind=${f.attachmentKind}&taskId=${f.taskId}`;
                                        try {
                                          await navigator.clipboard.writeText(url);
                                          toast.success("Link copied");
                                        } catch {
                                          toast.error("Could not copy link");
                                        }
                                      }}
                                    >
                                      Copy link
                                    </DropdownMenuItem>
                                    <DropdownMenuItem asChild>
                                      <Link href={`/board/${f.boardId}?task=${f.taskId}`}>
                                        Go to task
                                      </Link>
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {nextCursor ? (
                    <div className="flex justify-center">
                      <Button
                        variant="outline"
                        size="sm"
                        loading={loadingMore}
                        loadingText="Loading…"
                        onClick={() => void loadFiles({ cursor: nextCursor, append: true })}
                      >
                        Load more
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      <FilePreviewDialog
        open={!!previewFile}
        onOpenChange={(o) => !o && setPreviewFile(null)}
        fileName={previewFile?.fileName ?? ""}
        previewMode={previewFile?.previewMode ?? "none"}
        previewUrl={previewFile?.previewUrl ?? ""}
        downloadUrl={previewFile?.downloadUrl}
        storageProvider={previewFile?.storageProvider}
        externalUrl={previewFile?.externalUrl}
      />
    </div>
  );
}
