"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  HardDrive,
  Cloud,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { API } from "@/lib/api-paths";
import { BYO_STORAGE_ENABLED } from "@/lib/storage/feature";

type Connection = {
  id: string;
  status: string;
  enabled: boolean;
  fallbackToPlatform: boolean;
  accountEmail: string | null;
  rootFolderName: string | null;
  rootFolderUrl: string | null;
  lastHealthCheckAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  lastErrorAt: string | null;
  connectedAt: string | null;
};

type StatusResponse = {
  ok: boolean;
  featureEnabled?: boolean;
  eligible?: boolean;
  reason?: string;
  orgId?: string;
  orgName?: string;
  role?: string;
  canManage?: boolean;
  canDisconnect?: boolean;
  connection?: Connection | null;
  driveFileCount?: number;
  platformOAuthConfigured?: boolean;
};

export function StorageIntegrationClient() {
  const searchParams = useSearchParams();
  const [data, setData] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<
    "connect" | "folder" | "test" | "settings" | "disconnect" | null
  >(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [byoClientId, setByoClientId] = useState("");
  const [byoClientSecret, setByoClientSecret] = useState("");
  const [folderMode, setFolderMode] = useState<"create" | "pick">("create");
  const [folderName, setFolderName] = useState("TaskPilot");
  const [pickedFolderId, setPickedFolderId] = useState("");
  const [showFolderStep, setShowFolderStep] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");

  // Fetches status; callers are responsible for having set `loading` first.
  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(API.INTEGRATIONS_STORAGE, { credentials: "include" });
      const json = (await res.json()) as StatusResponse;
      setData(json);
    } catch {
      toast.error("Failed to load storage settings");
    } finally {
      setLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    await fetchStatus();
  }, [fetchStatus]);

  // `loading` starts true, so the initial fetch needs no spinner toggle.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: fetchStatus only sets state after its fetch resolves
    void fetchStatus();
  }, [fetchStatus]);

  // Returning from the Google OAuth redirect: show the spinner (and the folder
  // step when asked) as soon as the params change, before the refetch below.
  const [seenParams, setSeenParams] = useState<typeof searchParams | null>(null);
  if (seenParams !== searchParams) {
    setSeenParams(searchParams);
    if (searchParams.get("connected") === "1") {
      setLoading(true);
      if (searchParams.get("step") === "folder") setShowFolderStep(true);
    }
  }

  useEffect(() => {
    const err = searchParams.get("error");
    const connected = searchParams.get("connected");
    if (err) {
      toast.error(`Google connection failed: ${err.replace(/_/g, " ")}`);
    }
    if (connected === "1") {
      toast.success("Google Drive connected");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: fetchStatus only sets state after its fetch resolves
      void fetchStatus();
    }
  }, [searchParams, fetchStatus]);

  async function startConnect(mode: "platform_oauth" | "byo_oauth_client") {
    if (busy) return;
    setBusy(true);
    setBusyAction("connect");
    try {
      const body =
        mode === "byo_oauth_client"
          ? { credentialMode: mode, clientId: byoClientId, clientSecret: byoClientSecret }
          : { credentialMode: mode };
      const res = await fetch(API.INTEGRATIONS_STORAGE_GOOGLE_AUTHORIZE, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.authorizeUrl) {
        toast.error(json.error || "Could not start Google authorization");
        return;
      }
      window.location.href = json.authorizeUrl as string;
    } catch {
      toast.error("Could not start Google authorization");
    } finally {
      setBusy(false);
      setBusyAction(null);
      setConsentOpen(false);
    }
  }

  async function saveFolder() {
    if (busy) return;
    setBusy(true);
    setBusyAction("folder");
    try {
      const body =
        folderMode === "create"
          ? { mode: "create" as const, folderName }
          : { mode: "pick" as const, folderId: pickedFolderId.trim() };
      const res = await fetch(API.INTEGRATIONS_STORAGE_FOLDER, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to set folder");
        return;
      }
      toast.success("Destination folder saved");
      setShowFolderStep(false);
      await runTest({ nested: true });
      await load();
    } catch {
      toast.error("Failed to set folder");
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  async function runTest(opts?: { nested?: boolean }) {
    if (!opts?.nested) {
      if (busy) return;
      setBusy(true);
      setBusyAction("test");
    }
    try {
      const res = await fetch(API.INTEGRATIONS_STORAGE_TEST, {
        method: "POST",
        credentials: "include",
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Connection test failed");
      } else {
        toast.success(json.message || "Connection test passed");
      }
      if (!opts?.nested) await load();
    } catch {
      toast.error("Connection test failed");
    } finally {
      if (!opts?.nested) {
        setBusy(false);
        setBusyAction(null);
      }
    }
  }

  async function patchSettings(patch: { enabled?: boolean; fallbackToPlatform?: boolean }) {
    if (busy) return;
    setBusy(true);
    setBusyAction("settings");
    try {
      const res = await fetch(API.INTEGRATIONS_STORAGE, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Update failed");
        return;
      }
      toast.success("Settings updated");
      await load();
    } catch {
      toast.error("Update failed");
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  async function disconnect() {
    if (busy) return;
    setBusy(true);
    setBusyAction("disconnect");
    try {
      const res = await fetch(API.INTEGRATIONS_STORAGE_DISCONNECT, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmOrgName: confirmName }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Disconnect failed");
        return;
      }
      toast.success("Google Drive disconnected");
      setDisconnectOpen(false);
      setConfirmName("");
      await load();
    } catch {
      toast.error("Disconnect failed");
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  if (!BYO_STORAGE_ENABLED) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Unavailable</CardTitle>
          <CardDescription>Bring Your Own Storage is disabled on this deployment.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (loading || !data) {
    return (
      <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading storage settings">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-10 w-40" />
      </div>
    );
  }

  if (!data.eligible) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HardDrive className="h-5 w-5" />
            TaskPilot Storage (default)
          </CardTitle>
          <CardDescription>{data.reason || "Not available for this workspace."}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const conn = data.connection;
  const needsFolder =
    showFolderStep ||
    (conn &&
      (conn.status === "connected" || conn.status === "pending") &&
      !conn.rootFolderName);

  return (
    <div className="space-y-6">
      {/* Current default */}
      {(!conn || conn.status === "disconnected" || !conn.enabled) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
              TaskPilot Storage (default)
            </CardTitle>
            <CardDescription>
              Attachments are stored securely by TaskPilot. Nothing to set up.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {/* Needs reauth */}
      {conn?.status === "needs_reauth" && (
        <Card className="border-amber-500/50">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-5 w-5 text-amber-500" />
                Needs reauthorization
              </CardTitle>
              <Badge variant="destructive">Needs reauthorization</Badge>
            </div>
            <CardDescription>
              Google revoked TaskPilot&apos;s access
              {conn.lastErrorAt ? ` on ${new Date(conn.lastErrorAt).toLocaleString()}` : ""}. New
              attachments are being saved to TaskPilot Storage until you reconnect. Files already in
              your Drive are unaffected.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.canManage && (
              <Button onClick={() => setConsentOpen(true)} disabled={busy}>
                Reconnect
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Error */}
      {conn?.status === "error" && (
        <Card className="border-destructive/50">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Connection error</CardTitle>
              <Badge variant="destructive">Error</Badge>
            </div>
            <CardDescription>
              {conn.lastErrorMessage || conn.lastErrorCode || "Something went wrong with Google Drive."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            {data.canManage && (
              <>
                <Button
                  variant="outline"
                  onClick={() => void runTest()}
                  disabled={busy}
                  loading={busyAction === "test"}
                  loadingText="Testing…"
                >
                  Retry
                </Button>
                <Button onClick={() => setConsentOpen(true)} disabled={busy}>
                  Reconnect
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Connected */}
      {conn && conn.status === "connected" && conn.rootFolderName && !needsFolder && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Cloud className="h-5 w-5" />
                Google Drive
              </CardTitle>
              <Badge>{conn.enabled ? "Connected" : "Paused"}</Badge>
            </div>
            <CardDescription className="space-y-1">
              {conn.accountEmail && <div>Account: {conn.accountEmail}</div>}
              <div className="flex items-center gap-2">
                Folder: {conn.rootFolderName}
                {conn.rootFolderUrl && (
                  <a
                    href={conn.rootFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                  >
                    Open in Drive
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              {conn.connectedAt && (
                <div>Connected {new Date(conn.connectedAt).toLocaleString()}</div>
              )}
              {conn.lastHealthCheckAt && (
                <div>Last checked {new Date(conn.lastHealthCheckAt).toLocaleString()}</div>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-sm text-muted-foreground">
              {data.driveFileCount ?? 0} files in Drive · Existing TaskPilot-hosted files are
              unchanged.
            </div>
            {data.canManage && (
              <>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label htmlFor="enabled">Store new task attachments in Google Drive</Label>
                    <p className="text-xs text-muted-foreground">
                      Turn off to keep the connection but save new files to TaskPilot Storage.
                    </p>
                  </div>
                  <Checkbox
                    id="enabled"
                    checked={conn.enabled}
                    disabled={busy}
                    onCheckedChange={(v) => void patchSettings({ enabled: v === true })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label htmlFor="fallback">Fall back to TaskPilot Storage on Drive failures</Label>
                    <p className="text-xs text-muted-foreground">
                      Recommended. Turn off for strict data-residency (uploads fail instead).
                    </p>
                  </div>
                  <Checkbox
                    id="fallback"
                    checked={conn.fallbackToPlatform}
                    disabled={busy}
                    onCheckedChange={(v) => void patchSettings({ fallbackToPlatform: v === true })}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void runTest()}
                    disabled={busy}
                    loading={busyAction === "test"}
                    loadingText="Testing…"
                  >
                    Test connection
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowFolderStep(true)}
                    disabled={busy}
                  >
                    Change folder
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConsentOpen(true)}
                    disabled={busy}
                  >
                    Reconnect
                  </Button>
                  {data.canDisconnect && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => setDisconnectOpen(true)}
                      disabled={busy}
                    >
                      Disconnect
                    </Button>
                  )}
                </div>
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Anyone with access to this Drive folder can see these files, in addition to people with
              task access in TaskPilot.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Empty / bring your own */}
      {(!conn || conn.status === "disconnected" || conn.status === "pending") && !needsFolder && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Bring your own storage</CardTitle>
            <CardDescription>
              Connect Google Drive so new description and delegation attachments are stored in your
              account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Cloud className="h-8 w-8" />
                  <div>
                    <div className="font-medium">Google Drive</div>
                    <div className="text-sm text-muted-foreground">Phase 1 provider</div>
                  </div>
                </div>
                {data.canManage ? (
                  <Button onClick={() => setConsentOpen(true)} disabled={busy}>
                    Connect Google Drive
                  </Button>
                ) : (
                  <span className="text-sm text-muted-foreground">Ask an admin to connect</span>
                )}
              </div>
            </div>
            {["OneDrive", "Amazon S3", "Dropbox"].map((name) => (
              <div
                key={name}
                className="flex items-center justify-between rounded-lg border border-dashed p-4 opacity-60"
              >
                <div className="font-medium">{name}</div>
                <Badge variant="secondary">Coming soon</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Folder step */}
      {needsFolder && data.canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Choose destination folder</CardTitle>
            <CardDescription>
              Tip: create it inside a Shared Drive so files stay with the company if this admin
              leaves.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <RadioGroup
              value={folderMode}
              onValueChange={(v) => setFolderMode(v as "create" | "pick")}
            >
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="create" id="create" />
                <Label htmlFor="create">Create a new folder</Label>
              </div>
              {folderMode === "create" && (
                <Input
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder="TaskPilot"
                  className="ml-6 max-w-sm"
                />
              )}
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="pick" id="pick" />
                <Label htmlFor="pick">Use a folder I pick (paste Drive folder ID)</Label>
              </div>
              {folderMode === "pick" && (
                <Input
                  value={pickedFolderId}
                  onChange={(e) => setPickedFolderId(e.target.value)}
                  placeholder="Drive folder ID from the folder URL"
                  className="ml-6 max-w-sm"
                />
              )}
            </RadioGroup>
            <Button
              onClick={() => void saveFolder()}
              loading={busyAction === "folder"}
              loadingText="Saving…"
              disabled={busy}
            >
              Save and run test
            </Button>
          </CardContent>
        </Card>
      )}

      <Collapsible>
        <CollapsibleTrigger className="text-sm text-muted-foreground underline-offset-2 hover:underline">
          What gets stored where?
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-2 text-sm text-muted-foreground space-y-1">
          <ul className="list-disc pl-5 space-y-1">
            <li>Moves to Drive: task description attachments and delegation attachments.</li>
            <li>Stays on TaskPilot: profile photos, and everything else.</li>
            <li>
              TaskPilot keeps only file name, type, size, and a link — never the file contents.
            </li>
            <li>
              Enabling Drive does not migrate existing files. They remain readable from TaskPilot
              Storage.
            </li>
          </ul>
        </CollapsibleContent>
      </Collapsible>

      {/* Consent sheet */}
      <Sheet open={consentOpen} onOpenChange={setConsentOpen}>
        <SheetContent className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Connect Google Drive</SheetTitle>
            <SheetDescription>
              TaskPilot will be able to create and manage only the files it creates in your Drive.
              It cannot see your other files. Scope:{" "}
              <code className="text-xs">drive.file</code>.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            {data.platformOAuthConfigured !== false && (
              <Button
                className="w-full"
                disabled={busy}
                loading={busyAction === "connect"}
                loadingText="Connecting…"
                onClick={() => void startConnect("platform_oauth")}
              >
                Continue with Google
              </Button>
            )}
            <button
              type="button"
              className="text-xs text-muted-foreground underline"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              Advanced: use my own OAuth client
            </button>
            {showAdvanced && (
              <div className="space-y-3 rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">
                  Register redirect URI:{" "}
                  <code className="break-all">
                    {typeof window !== "undefined"
                      ? `${window.location.origin}/api/integrations/storage/google/callback`
                      : "/api/integrations/storage/google/callback"}
                  </code>
                </p>
                <div>
                  <Label>Client ID</Label>
                  <Input value={byoClientId} onChange={(e) => setByoClientId(e.target.value)} />
                </div>
                <div>
                  <Label>Client secret</Label>
                  <Input
                    type="password"
                    value={byoClientSecret}
                    onChange={(e) => setByoClientSecret(e.target.value)}
                  />
                </div>
                <Button
                  className="w-full"
                  variant="secondary"
                  disabled={busy || !byoClientId || !byoClientSecret}
                  loading={busyAction === "connect"}
                  loadingText="Connecting…"
                  onClick={() => void startConnect("byo_oauth_client")}
                >
                  Connect with my client
                </Button>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Disconnect dialog */}
      <Dialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Disconnect Google Drive?</DialogTitle>
            <DialogDescription>
              Files already in your Google Drive will stay there and remain accessible to whoever has
              Drive access. TaskPilot will no longer be able to show or download them from tasks. New
              attachments will go back to TaskPilot Storage.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Type {data.orgName} to confirm</Label>
            <Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDisconnectOpen(false)}
              disabled={busyAction === "disconnect"}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy || confirmName.trim() !== (data.orgName ?? "").trim()}
              loading={busyAction === "disconnect"}
              loadingText="Disconnecting…"
              onClick={() => void disconnect()}
            >
              Disconnect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
