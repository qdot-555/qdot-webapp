"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Download,
  ExternalLink,
  FolderOpen,
  MoreHorizontal,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { API } from "@/lib/api-paths";
import { APP_ROUTES } from "@/lib/app-routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  const [provider, setProvider] = useState<string>("all");
  const [fileQ, setFileQ] = useState("");
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileRow | null>(null);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  const loadCustomers = useCallback(async () => {
    setLoadingCustomers(true);
    try {
      const sp = new URLSearchParams();
      if (workspaceId) sp.set("workspaceId", workspaceId);
      if (customerQ.trim().length >= 2) sp.set("q", customerQ.trim());
      const res = await fetch(`${API.ORG_FILES_CUSTOMERS(props.orgId)}?${sp}`, {
        credentials: "include",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load customers");
      setCustomers(json.customers ?? []);
      setBackfillPhase(json.backfillPhase ?? null);
    } catch (e) {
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        document.getElementById("files-customer-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loadFys = useCallback(
    async (customerId: string) => {
      const sp = new URLSearchParams();
      if (workspaceId) sp.set("workspaceId", workspaceId);
      const res = await fetch(
        `${API.ORG_FILES_CUSTOMER_FYS(props.orgId, customerId)}?${sp}`,
        { credentials: "include" }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load financial years");
      setFys(json.fys ?? []);
      const nextFy = props.initialFyKey && (json.fys ?? []).some((f: FyRow) => f.fyKey === props.initialFyKey)
        ? props.initialFyKey
        : json.defaultFyKey;
      setFyKey(nextFy);
    },
    [props.orgId, props.initialFyKey, workspaceId]
  );

  useEffect(() => {
    if (!selectedCustomerId) {
      setFys([]);
      setFiles([]);
      return;
    }
    void loadFys(selectedCustomerId).catch((e) =>
      toast.error(e instanceof Error ? e.message : "Failed to load FYs")
    );
  }, [selectedCustomerId, loadFys]);

  const loadFiles = useCallback(async () => {
    if (!selectedCustomerId || !fyKey) return;
    setLoadingFiles(true);
    try {
      const sp = new URLSearchParams();
      if (workspaceId) sp.set("workspaceId", workspaceId);
      if (fileQ.trim().length >= 2) sp.set("q", fileQ.trim());
      if (provider !== "all") sp.set("provider", provider);
      if (taskIdFilter) sp.set("taskId", taskIdFilter);
      const res = await fetch(
        `${API.ORG_FILES_CUSTOMER_FY(props.orgId, selectedCustomerId, fyKey)}?${sp}`,
        { credentials: "include" }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load files");
      const list = (json.files ?? []) as FileRow[];
      setFiles(list);
      if (highlightAttachmentId) {
        const hit = list.find((f) => f.attachmentId === highlightAttachmentId);
        if (hit && autoPreview && hit.previewMode !== "none") setPreviewFile(hit);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load files");
    } finally {
      setLoadingFiles(false);
    }
  }, [
    props.orgId,
    selectedCustomerId,
    fyKey,
    workspaceId,
    fileQ,
    provider,
    taskIdFilter,
    highlightAttachmentId,
    autoPreview,
  ]);

  useEffect(() => {
    const t = setTimeout(() => void loadFiles(), 200);
    return () => clearTimeout(t);
  }, [loadFiles]);

  const navigateCustomer = (customerId: string) => {
    setSelectedCustomerId(customerId);
    const sp = new URLSearchParams(searchParams.toString());
    router.push(`${APP_ROUTES.FILES_CUSTOMER(customerId)}?${sp}`);
  };

  const navigateFy = (next: string) => {
    if (!selectedCustomerId) return;
    setFyKey(next);
    const sp = new URLSearchParams(searchParams.toString());
    router.push(`${APP_ROUTES.FILES_CUSTOMER_FY(selectedCustomerId, next)}?${sp}`);
  };

  const clearWorkspaceFilter = () => {
    const sp = new URLSearchParams(searchParams.toString());
    sp.delete("workspaceId");
    const base = selectedCustomerId
      ? fyKey
        ? APP_ROUTES.FILES_CUSTOMER_FY(selectedCustomerId, fyKey)
        : APP_ROUTES.FILES_CUSTOMER(selectedCustomerId)
      : APP_ROUTES.FILES;
    router.push(`${base}?${sp}`);
  };

  const openFolderInDrive = async () => {
    if (!selectedCustomerId) return;
    const sp = new URLSearchParams({ customerId: selectedCustomerId });
    if (fyKey) sp.set("fyKey", fyKey);
    const res = await fetch(`${API.ORG_FILES_FOLDER_LINK(props.orgId)}?${sp}`, {
      credentials: "include",
    });
    const json = await res.json();
    if (!res.ok || !json.ok || !json.url) {
      toast.error("Drive folder unavailable");
      return;
    }
    if (!isSafeDriveExternalUrl(json.url)) {
      toast.error("Unsafe Drive URL");
      return;
    }
    window.open(json.url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col md:flex-row">
      <aside className="w-full shrink-0 border-b bg-muted/20 md:w-72 md:border-b-0 md:border-r">
        <div className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-primary" aria-hidden />
            <h1 className="text-lg font-semibold">Files</h1>
          </div>
          {workspaceId ? (
            <div className="flex items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-xs">
              <span className="text-muted-foreground">Filtered to workspace</span>
              <Button variant="ghost" size="sm" className="h-6 px-1" onClick={clearWorkspaceFilter}>
                <X className="h-3.5 w-3.5" /> Clear
              </Button>
            </div>
          ) : null}
          {backfillPhase && backfillPhase !== "done" ? (
            <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-200">
              Indexing files… ({backfillPhase})
            </p>
          ) : null}
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="files-customer-search"
              className="pl-8"
              placeholder="Search customers (/)"
              value={customerQ}
              onChange={(e) => setCustomerQ(e.target.value)}
            />
          </div>
          <div className="max-h-[50vh] space-y-1 overflow-y-auto md:max-h-[calc(100vh-12rem)]">
            {loadingCustomers ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : customers.length === 0 ? (
              <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                No customers with files yet.{" "}
                <Link href="/settings/customers" className="underline">
                  Add customer
                </Link>
              </div>
            ) : (
              customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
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
                    {c.company || "—"} · {c.fileCount} files
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {!selectedCustomerId ? (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
            Select a customer to browse files by financial year.
          </div>
        ) : (
          <>
            <div className="space-y-3 border-b px-4 py-3">
              <nav className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                <Link href={APP_ROUTES.FILES} className="hover:text-foreground">
                  Files
                </Link>
                <span>/</span>
                <span className="text-foreground">{selectedCustomer?.name}</span>
                {fyKey ? (
                  <>
                    <span>/</span>
                    <span className="text-foreground">FY {fyKey}</span>
                  </>
                ) : null}
              </nav>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="hidden md:block">
                  <Tabs value={fyKey ?? undefined} onValueChange={navigateFy}>
                    <TabsList>
                      {fys.map((f) => (
                        <TabsTrigger key={f.fyKey} value={f.fyKey}>
                          {f.fyLabel} ({f.fileCount})
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                </div>
                <div className="md:hidden">
                  <Select value={fyKey ?? undefined} onValueChange={navigateFy}>
                    <SelectTrigger>
                      <SelectValue placeholder="Financial year" />
                    </SelectTrigger>
                    <SelectContent>
                      {fys.map((f) => (
                        <SelectItem key={f.fyKey} value={f.fyKey}>
                          {f.fyLabel} ({f.fileCount})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    placeholder="Search files"
                    className="h-9 w-40"
                    value={fileQ}
                    onChange={(e) => setFileQ(e.target.value)}
                  />
                  <Select value={provider} onValueChange={setProvider}>
                    <SelectTrigger className="h-9 w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All providers</SelectItem>
                      <SelectItem value="supabase">TaskPilot Storage</SelectItem>
                      <SelectItem value="google_drive">Google Drive</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button variant="outline" size="sm" onClick={() => void openFolderInDrive()}>
                    <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                    Open in Drive
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4">
              {loadingFiles ? (
                <p className="text-sm text-muted-foreground">Loading files…</p>
              ) : files.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  No files for FY {fyKey}.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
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
                              highlighted && "bg-primary/5 ring-1 ring-inset ring-primary/30"
                            )}
                          >
                            <td className="px-3 py-2">
                              <button
                                type="button"
                                className="text-left font-medium hover:underline"
                                onClick={() => {
                                  if (f.previewMode !== "none") setPreviewFile(f);
                                  else window.open(f.downloadUrl, "_blank");
                                }}
                              >
                                {f.fileName}
                              </button>
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {(f.contentType || "—").split("/")[1] || f.contentType || "—"}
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
                                <span className="text-muted-foreground">Available</span>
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
                                    onClick={() => window.open(f.downloadUrl, "_blank")}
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
                                          window.open(f.externalUrl!, "_blank", "noopener,noreferrer")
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
                                    Copy explorer link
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
              )}
            </div>
          </>
        )}
      </main>

      <Dialog open={!!previewFile} onOpenChange={(o) => !o && setPreviewFile(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{previewFile?.fileName}</DialogTitle>
          </DialogHeader>
          {previewFile?.previewMode === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewFile.previewUrl}
              alt={previewFile.fileName}
              className="max-h-[70vh] w-full object-contain"
            />
          ) : previewFile?.previewMode === "pdf" ? (
            <iframe
              title={previewFile.fileName}
              src={previewFile.previewUrl}
              className="h-[70vh] w-full rounded border"
              sandbox=""
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
