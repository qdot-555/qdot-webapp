"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Check,
  ClipboardCopy,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Mail,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useCredentials,
  useCredentialTypes,
  useDeleteCredential,
  useRevealPassword,
  type CredentialEntry,
  type CredentialType,
} from "@/lib/hooks/useCredentials";
import type { TaskCustomerDTO } from "@/components/board/board-types";
import { APP_ROUTES, orgSettingsHref } from "@/lib/app-routes";
import { isOrgChatEnabled } from "@/lib/chat/feature-flag";
import { dispatchOpenChatThread } from "@/lib/chat/open-chat-event";
import { CredentialFormDialog } from "./CredentialFormDialog";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import { ConfigureUrlDialog } from "./ConfigureUrlDialog";
import {
  buildOtpRequestMessage,
  buildWhatsAppOtpUrl,
  copyToClipboard,
  formatLoginPack,
  matchPortalSlugsForTaskTitle,
  openUrlInNewTab,
  resolveEntryLaunchUrl,
  resolveLaunchUrl,
} from "./credentialRowActions";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export interface CustomerCredentialsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  workspaceId?: string | null;
  customers: TaskCustomerDTO[];
  initialCustomerId: string | null;
  /** Optional task title to highlight & float the relevant portal (e.g. "File GSTR-3B"). */
  taskTitle?: string | null;
  canEdit: boolean;
}

function CustomerCredentialsDialogBody({
  orgId,
  workspaceId,
  customers,
  initialCustomerId,
  taskTitle,
  canEdit,
  onClose,
}: Omit<CustomerCredentialsDialogProps, "open" | "onOpenChange"> & {
  onClose: () => void;
}) {
  const [activeCustomerIdState, setActiveCustomerIdState] = useState<string | null>(
    initialCustomerId ?? customers[0]?.id ?? null
  );
  const activeCustomerId =
    activeCustomerIdState && customers.some((c) => c.id === activeCustomerIdState)
      ? activeCustomerIdState
      : customers[0]?.id ?? null;

  const activeCustomer = useMemo(
    () => customers.find((c) => c.id === activeCustomerId) ?? null,
    [customers, activeCustomerId]
  );

  const { data: typesData } = useCredentialTypes();
  const types = useMemo(() => typesData ?? [], [typesData]);

  const {
    data,
    isLoading: credsLoading,
    error,
    refetch,
  } = useCredentials(orgId, undefined, {
    customerId: activeCustomerId,
    enabled: Boolean(orgId && activeCustomerId),
  });

  const deleteCredential = useDeleteCredential(orgId);
  const revealPassword = useRevealPassword();

  const [search, setSearch] = useState("");
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [loadingPasswords, setLoadingPasswords] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [addingForTypeId, setAddingForTypeId] = useState<string | null>(null);
  const [editingCredential, setEditingCredential] = useState<CredentialEntry | null>(null);
  const [deletingCredential, setDeletingCredential] = useState<CredentialEntry | null>(null);
  const [configureUrlType, setConfigureUrlType] = useState<CredentialType | null>(null);
  const [openingChatKey, setOpeningChatKey] = useState<string | null>(null);

  const chatEnabled = isOrgChatEnabled();

  const revealTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const revealTimers = revealTimersRef.current;
    return () => {
      for (const timer of revealTimers.values()) {
        clearTimeout(timer);
      }
      revealTimers.clear();
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  const credentials = useMemo(() => data?.credentials ?? [], [data]);
  const customColumns = useMemo(() => data?.customColumns ?? [], [data]);
  const typeMap = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);

  const relevantSlugs = useMemo(
    () => new Set(matchPortalSlugsForTaskTitle(taskTitle)),
    [taskTitle]
  );

  const filteredCredentials = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return credentials;
    return credentials.filter((c) => {
      const typeName = c.credentialTypeId ? typeMap.get(c.credentialTypeId)?.name ?? "" : "";
      return [
        typeName,
        c.companyName,
        c.userIdValue,
        c.applicationRefNo,
        c.fssLicenseNo,
        c.phoneNumber,
        c.mailId,
        c.notes,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [credentials, search, typeMap]);

  const groupedCredentials = useMemo(() => {
    const groups = new Map<
      string,
      { key: string; type: CredentialType | null; entries: CredentialEntry[]; isRelevant: boolean }
    >();
    for (const entry of filteredCredentials) {
      const key = entry.credentialTypeId ?? "__other__";
      const type = entry.credentialTypeId ? typeMap.get(entry.credentialTypeId) ?? null : null;
      const isRelevant = Boolean(type?.slug && relevantSlugs.has(type.slug));
      const existing = groups.get(key);
      if (existing) {
        existing.entries.push(entry);
      } else {
        groups.set(key, { key, type, entries: [entry], isRelevant });
      }
    }
    return Array.from(groups.values()).sort((a, b) => {
      if (a.isRelevant !== b.isRelevant) return a.isRelevant ? -1 : 1;
      const posA = a.type?.position ?? Number.MAX_SAFE_INTEGER;
      const posB = b.type?.position ?? Number.MAX_SAFE_INTEGER;
      return posA - posB;
    });
  }, [filteredCredentials, typeMap, relevantSlugs]);

  // If the task title matches a portal type that the customer does not yet have credentials for
  const missingRelevantTypes = useMemo(() => {
    if (relevantSlugs.size === 0 || types.length === 0) return [];
    const savedTypeIds = new Set(
      credentials.map((c) => c.credentialTypeId).filter((id): id is string => Boolean(id))
    );
    return types.filter((t) => relevantSlugs.has(t.slug) && !savedTypeIds.has(t.id));
  }, [relevantSlugs, types, credentials]);

  const isLoading = credsLoading;

  const markCopied = (key: string) => {
    setCopiedKey(key);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 2000);
  };

  const handleRevealPassword = async (credentialId: string) => {
    const existingTimer = revealTimersRef.current.get(credentialId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      revealTimersRef.current.delete(credentialId);
    }

    if (Object.hasOwn(revealedPasswords, credentialId)) {
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[credentialId];
        return next;
      });
      return;
    }

    setLoadingPasswords((prev) => ({ ...prev, [credentialId]: true }));
    try {
      const pwd = await revealPassword.mutateAsync(credentialId);
      if (pwd) {
        setRevealedPasswords((prev) => ({ ...prev, [credentialId]: pwd }));
        const timer = setTimeout(() => {
          revealTimersRef.current.delete(credentialId);
          setRevealedPasswords((prev) => {
            const next = { ...prev };
            delete next[credentialId];
            return next;
          });
        }, 30000);
        revealTimersRef.current.set(credentialId, timer);
      }
    } finally {
      setLoadingPasswords((prev) => ({ ...prev, [credentialId]: false }));
    }
  };

  const ensurePassword = async (entry: CredentialEntry): Promise<string | null> => {
    if (!entry.hasPassword) return null;
    if (Object.hasOwn(revealedPasswords, entry.id)) return revealedPasswords[entry.id];
    try {
      return await revealPassword.mutateAsync(entry.id);
    } catch {
      return null;
    }
  };

  const handleCopyText = async (text: string, label: string, key?: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      if (key) markCopied(key);
      toast.success(`${label} copied to clipboard`);
    } else {
      toast.error(`Failed to copy ${label.toLowerCase()}`);
    }
  };

  const handleCopyPassword = async (entry: CredentialEntry) => {
    const pwd = await ensurePassword(entry);
    if (!pwd) {
      toast.error("Failed to retrieve password");
      return;
    }
    await handleCopyText(pwd, "Password", `pwd:${entry.id}`);
  };

  const handleCopyLoginPack = async (entry: CredentialEntry) => {
    const pwd = entry.hasPassword ? await ensurePassword(entry) : null;
    const text = formatLoginPack(entry.userIdValue, pwd);
    if (!text) {
      toast.error("No username or password to copy");
      return;
    }
    await handleCopyText(text, "Login details", `pack:${entry.id}`);
  };

  const handleCopyIdAndOpen = async (
    entry: CredentialEntry,
    type: CredentialType,
    launchUrl: string
  ) => {
    if (entry.userIdValue) {
      const ok = await copyToClipboard(entry.userIdValue);
      if (ok) {
        markCopied(`open:${entry.id}`);
      }
    }
    if (!openUrlInNewTab(launchUrl)) {
      toast.error(`Couldn't open ${type.name}. Check your popup blocker.`);
      return;
    }
    if (entry.userIdValue) {
      toast.success(`User ID copied — opening ${type.name}`);
    }
  };

  const handleOpenPortal = (type: CredentialType | null) => {
    if (!type) return;
    const url = resolveLaunchUrl(type);
    if (url) {
      if (!openUrlInNewTab(url)) {
        toast.error("Couldn't open the site. Check your popup blocker.");
      }
      return;
    }
    if (canEdit) {
      setConfigureUrlType(type);
    }
  };

  const vaultHref = activeCustomerId
    ? orgSettingsHref(
        `${APP_ROUTES.ORG_CREDENTIALS}?customerId=${encodeURIComponent(activeCustomerId)}`,
        workspaceId
      )
    : orgSettingsHref(APP_ROUTES.ORG_CREDENTIALS, workspaceId);

  const openAddModal = (presetTypeId?: string | null) => {
    setEditingCredential(null);
    setAddingForTypeId(presetTypeId ?? types[0]?.id ?? null);
    setShowFormDialog(true);
  };

  const lockedCustomerList = useMemo(
    () =>
      activeCustomer
        ? [
            {
              id: activeCustomer.id,
              customerName: activeCustomer.customerName,
              companyName: activeCustomer.companyName ?? null,
              email: activeCustomer.email ?? "",
              phoneNumber: activeCustomer.phoneNumber ?? "",
              gstin: activeCustomer.gstin ?? null,
            },
          ]
        : [],
    [activeCustomer]
  );

  const primaryRelevantPortalName =
    missingRelevantTypes[0]?.name ??
    groupedCredentials.find((g) => g.isRelevant)?.type?.name ??
    null;

  const headerWhatsAppUrl = buildWhatsAppOtpUrl(activeCustomer?.phoneNumber, {
    customerName: activeCustomer?.customerName,
    portalName: primaryRelevantPortalName,
  });

  const handleOpenCustomerChat = async (portalName?: string | null, key = "header") => {
    if (!activeCustomer || !orgId || openingChatKey) return;
    setOpeningChatKey(key);
    try {
      const res = await fetch("/api/chat/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "customer",
          orgId,
          customerId: activeCustomer.id,
        }),
      });
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        thread?: { id?: string };
      } | null;

      if (!res.ok || !payload?.thread?.id) {
        toast.error(
          payload?.error ||
            "Could not open customer chat. Use WhatsApp or phone below as backup."
        );
        return;
      }

      const draft = buildOtpRequestMessage({
        customerName: activeCustomer.customerName,
        portalName,
      });
      onClose();
      dispatchOpenChatThread({
        threadId: payload.thread.id,
        draft,
      });
    } catch {
      toast.error("Could not open customer chat. Use WhatsApp or phone below as backup.");
    } finally {
      setOpeningChatKey(null);
    }
  };

  const renderCopyIcon = (key: string) =>
    copiedKey === key ? (
      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
    ) : (
      <Copy className="h-3.5 w-3.5" aria-hidden />
    );

  return (
    <>
      <DialogHeader className="space-y-3 pb-2">
        <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
          <div className="min-w-0 space-y-1">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <KeyRound className="h-5 w-5 shrink-0 text-primary" aria-hidden />
              <span className="truncate">
                {activeCustomer ? activeCustomer.customerName : "Customer Credentials"}
              </span>
              {!canEdit ? (
                <Badge variant="secondary" className="shrink-0 text-[10px] font-medium">
                  View only
                </Badge>
              ) : null}
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-2 text-xs">
              {activeCustomer?.companyName ? (
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" aria-hidden />
                  {activeCustomer.companyName}
                </span>
              ) : (
                <span>Portal credentials saved for this customer.</span>
              )}
              {activeCustomer?.gstin ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] text-foreground transition-colors hover:bg-muted"
                  title="Click to copy GSTIN"
                  aria-label="Copy customer GSTIN"
                  onClick={() =>
                    void handleCopyText(activeCustomer.gstin!, "GSTIN", "header:gstin")
                  }
                >
                  {activeCustomer.gstin}
                  {copiedKey === "header:gstin" ? (
                    <Check
                      className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                      aria-hidden
                    />
                  ) : (
                    <Copy className="h-2.5 w-2.5 text-muted-foreground" aria-hidden />
                  )}
                </button>
              ) : null}
            </DialogDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && activeCustomerId ? (
              <>
                <Button size="sm" onClick={() => openAddModal()}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add Credential
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link href={vaultHref}>
                    <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                    Open in Vault
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        </div>

        {/* Quick OTP / contact strip for the customer */}
        {activeCustomer && (chatEnabled || activeCustomer.phoneNumber || activeCustomer.email) ? (
          <div className="flex flex-wrap items-center gap-1.5 rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs">
            <span className="mr-1 text-[11px] font-medium text-muted-foreground">
              Need an OTP?
            </span>
            {chatEnabled ? (
              <button
                type="button"
                disabled={Boolean(openingChatKey)}
                onClick={() => void handleOpenCustomerChat(primaryRelevantPortalName, "header")}
                className="inline-flex items-center gap-1.5 rounded border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-60"
                title="Open customer chat with a pre-filled OTP request"
              >
                {openingChatKey === "header" ? (
                  <LoadingSpinner size="sm" className="h-3 w-3" />
                ) : (
                  <MessageSquare className="h-3 w-3" aria-hidden />
                )}
                Ask OTP in Chat
              </button>
            ) : null}
            {activeCustomer.phoneNumber ? (
              <>
                <a
                  href={`tel:${activeCustomer.phoneNumber}`}
                  className="inline-flex items-center gap-1 rounded border bg-background px-2 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  title="Backup: call customer"
                >
                  <Phone className="h-3 w-3" aria-hidden />
                  {activeCustomer.phoneNumber}
                </a>
                {headerWhatsAppUrl ? (
                  <a
                    href={headerWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border bg-background px-2 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    title="Backup: ask for OTP on WhatsApp"
                  >
                    <MessageCircle className="h-3 w-3" aria-hidden />
                    WhatsApp
                  </a>
                ) : null}
              </>
            ) : null}
            {activeCustomer.email ? (
              <a
                href={`mailto:${activeCustomer.email}`}
                className="inline-flex max-w-full items-center gap-1 truncate rounded border bg-background px-2 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                title={`Backup: email ${activeCustomer.email}`}
              >
                <Mail className="h-3 w-3 shrink-0" aria-hidden />
                <span className="truncate">{activeCustomer.email}</span>
              </a>
            ) : null}
          </div>
        ) : null}

        {customers.length > 1 ? (
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-xs font-medium text-muted-foreground">Customer:</span>
            <Select
              value={activeCustomerId ?? ""}
              onValueChange={(nextId) => {
                setActiveCustomerIdState(nextId);
                setSearch("");
                setRevealedPasswords({});
              }}
            >
              <SelectTrigger className="h-8 max-w-xs text-xs">
                <SelectValue placeholder="Switch customer..." />
              </SelectTrigger>
              <SelectContent>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.customerName}
                    {c.companyName ? ` — ${c.companyName}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </DialogHeader>

      {credentials.length > 3 ? (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by portal, GSTIN, username, notes..."
            className="h-9 pl-9 text-sm"
          />
        </div>
      ) : null}

      <ScrollArea className="max-h-[60vh] pr-3">
        {isLoading ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-28 w-full rounded-lg" />
            <Skeleton className="h-28 w-full rounded-lg" />
          </div>
        ) : error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            <span>{error instanceof Error ? error.message : "Could not load credentials."}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <div className="space-y-4 py-1">
            {/* Callout when this task matches a portal type that isn't saved for the customer yet */}
            {!search && missingRelevantTypes.length > 0 && activeCustomerId ? (
              <div className="space-y-2 rounded-lg border border-primary/25 bg-primary/5 p-3">
                {missingRelevantTypes.map((portalType) => {
                  const launchUrl = resolveLaunchUrl(portalType);
                  return (
                    <div
                      key={portalType.id}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex min-w-0 items-center gap-2 text-sm">
                        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                        <span className="truncate">
                          No <span className="font-medium">{portalType.name}</span> credential saved
                          yet for {activeCustomer?.customerName ?? "this customer"}.
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {launchUrl ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2.5 text-xs"
                            onClick={() => handleOpenPortal(portalType)}
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden />
                            Open {portalType.name}
                          </Button>
                        ) : null}
                        {canEdit ? (
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 gap-1 px-2.5 text-xs"
                            onClick={() => openAddModal(portalType.id)}
                          >
                            <Plus className="h-3 w-3" aria-hidden />
                            Add {portalType.name}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {groupedCredentials.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-10 text-center">
                <KeyRound className="h-8 w-8 text-muted-foreground/60" aria-hidden />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-foreground">
                    {search
                      ? "No credentials match your filter."
                      : `No credentials saved for ${activeCustomer?.customerName ?? "this customer"} yet.`}
                  </p>
                  {!canEdit && !search ? (
                    <p className="text-xs text-muted-foreground">
                      Ask an organization admin to add credentials for this customer.
                    </p>
                  ) : null}
                </div>
                {canEdit && !search && activeCustomerId ? (
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {types.slice(0, 6).map((t) => (
                      <Button
                        key={t.id}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openAddModal(t.id)}
                      >
                        <Plus className="mr-1 h-3.5 w-3.5" />
                        {t.name}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              groupedCredentials.map(({ key, type, entries, isRelevant }) => {
                const launchUrl = resolveLaunchUrl(type);
                return (
                  <section key={key} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {type?.name ?? "Other"}
                        </h4>
                        <Badge variant="outline" className="text-[10px] tabular-nums">
                          {entries.length}
                        </Badge>
                        {isRelevant ? (
                          <Badge
                            variant="secondary"
                            className="gap-1 bg-primary/10 text-[10px] font-medium text-primary"
                          >
                            <Sparkles className="h-2.5 w-2.5" aria-hidden />
                            Relevant to this task
                          </Badge>
                        ) : null}
                      </div>
                      {type ? (
                        <div className="flex shrink-0 items-center gap-1">
                          {chatEnabled && activeCustomerId ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                              disabled={Boolean(openingChatKey)}
                              title={`Open customer chat to ask for ${type.name} OTP`}
                              onClick={() =>
                                void handleOpenCustomerChat(type.name, `portal:${key}`)
                              }
                            >
                              {openingChatKey === `portal:${key}` ? (
                                <LoadingSpinner size="sm" className="h-3.5 w-3.5" />
                              ) : (
                                <MessageSquare className="h-3.5 w-3.5" aria-hidden />
                              )}
                              Chat for OTP
                            </Button>
                          ) : null}
                          {(() => {
                            const hasEntryUrlColumn = Boolean(
                              type.columns?.some((c) => c.columnType === "url")
                            );
                            if (!launchUrl && hasEntryUrlColumn) return null;
                            return (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 gap-1.5 px-2 text-xs"
                                disabled={!launchUrl && !canEdit}
                                title={
                                  launchUrl
                                    ? `Open ${type.name} portal`
                                    : canEdit
                                      ? "Configure portal URL"
                                      : "Portal URL not configured"
                                }
                                onClick={() => handleOpenPortal(type)}
                              >
                                {launchUrl ? (
                                  <>
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    Open Portal
                                  </>
                                ) : (
                                  <>
                                    <Globe className="h-3.5 w-3.5" />
                                    {canEdit ? "Set URL" : "No URL"}
                                  </>
                                )}
                              </Button>
                            );
                          })()}
                          {canEdit && launchUrl ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              title={`Edit ${type.name} portal URL`}
                              aria-label={`Edit ${type.name} portal URL`}
                              onClick={() => setConfigureUrlType(type)}
                            >
                              <Globe className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-2">
                      {entries.map((entry) => {
                        const revealed = Object.hasOwn(revealedPasswords, entry.id)
                          ? revealedPasswords[entry.id]
                          : undefined;
                        const isLoadingPwd = loadingPasswords[entry.id];
                        const customFields = (type?.columns ?? []).filter(
                          (col) =>
                            col.columnType !== "url" &&
                            ![
                              "companyName",
                              "userIdValue",
                              "password",
                              "applicationRefNo",
                              "fssLicenseNo",
                              "phoneNumber",
                              "mailId",
                              "notes",
                            ].includes(col.columnKey) &&
                            entry.customValues?.[col.id]
                        );
                        const entryWhatsAppUrl = buildWhatsAppOtpUrl(entry.phoneNumber, {
                          customerName: activeCustomer?.customerName,
                          portalName: type?.name,
                        });

                        return (
                          <div
                            key={entry.id}
                            className={cn(
                              "space-y-2.5 rounded-lg border bg-card p-3.5 shadow-2xs",
                              isRelevant && "border-primary/30 ring-1 ring-primary/10"
                            )}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-medium text-foreground">
                                    {entry.companyName}
                                  </span>
                                  {entry.applicationRefNo ? (
                                    <button
                                      type="button"
                                      className="inline-flex items-center gap-1 rounded border bg-background px-1.5 py-0.5 font-mono text-[11px] transition-colors hover:bg-muted"
                                      title="Click to copy reference number"
                                      onClick={() =>
                                        void handleCopyText(
                                          entry.applicationRefNo!,
                                          "Reference number",
                                          `ref:${entry.id}`
                                        )
                                      }
                                    >
                                      {entry.applicationRefNo}
                                      {copiedKey === `ref:${entry.id}` ? (
                                        <Check
                                          className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                                          aria-hidden
                                        />
                                      ) : (
                                        <Copy
                                          className="h-2.5 w-2.5 text-muted-foreground"
                                          aria-hidden
                                        />
                                      )}
                                    </button>
                                  ) : null}
                                  {entry.fssLicenseNo ? (
                                    <button
                                      type="button"
                                      className="inline-flex items-center gap-1 rounded border bg-background px-1.5 py-0.5 font-mono text-[11px] transition-colors hover:bg-muted"
                                      title="Click to copy FSS license number"
                                      onClick={() =>
                                        void handleCopyText(
                                          entry.fssLicenseNo!,
                                          "FSS License No",
                                          `fss:${entry.id}`
                                        )
                                      }
                                    >
                                      FSS: {entry.fssLicenseNo}
                                      {copiedKey === `fss:${entry.id}` ? (
                                        <Check
                                          className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                                          aria-hidden
                                        />
                                      ) : (
                                        <Copy
                                          className="h-2.5 w-2.5 text-muted-foreground"
                                          aria-hidden
                                        />
                                      )}
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                              <div className="flex shrink-0 flex-wrap items-center gap-1">
                                {(() => {
                                  const entryLaunchUrl =
                                    resolveEntryLaunchUrl(entry, type) ?? launchUrl;
                                  return type && entryLaunchUrl && entry.userIdValue ? (
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="sm"
                                      className="h-7 gap-1 px-2 text-xs"
                                      onClick={() =>
                                        void handleCopyIdAndOpen(entry, type, entryLaunchUrl)
                                      }
                                      title={`Copy User ID and open ${type.name}`}
                                    >
                                      {copiedKey === `open:${entry.id}` ? (
                                        <Check
                                          className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                                          aria-hidden
                                        />
                                      ) : (
                                        <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                                      )}
                                      Copy ID &amp; Open
                                    </Button>
                                  ) : null;
                                })()}
                                {entry.userIdValue || entry.hasPassword ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 gap-1 px-2 text-xs"
                                    onClick={() => void handleCopyLoginPack(entry)}
                                    title="Copy username and password"
                                  >
                                    {copiedKey === `pack:${entry.id}` ? (
                                      <Check
                                        className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                                        aria-hidden
                                      />
                                    ) : (
                                      <ClipboardCopy className="h-3.5 w-3.5" aria-hidden />
                                    )}
                                    Copy login
                                  </Button>
                                ) : null}
                                {canEdit ? (
                                  <>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7"
                                      aria-label={`Edit ${entry.companyName} credential`}
                                      onClick={() => {
                                        setEditingCredential(entry);
                                        setAddingForTypeId(entry.credentialTypeId ?? null);
                                        setShowFormDialog(true);
                                      }}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 text-destructive hover:text-destructive"
                                      aria-label={`Delete ${entry.companyName} credential`}
                                      onClick={() => setDeletingCredential(entry)}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                ) : null}
                              </div>
                            </div>

                            <div className="grid gap-2 sm:grid-cols-2">
                              <div className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-2.5 py-1.5">
                                <div className="min-w-0">
                                  <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                                    User ID
                                  </div>
                                  <div className="truncate font-mono text-sm">
                                    {entry.userIdValue || (
                                      <span className="font-sans text-muted-foreground">—</span>
                                    )}
                                  </div>
                                </div>
                                {entry.userIdValue ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 shrink-0"
                                    aria-label="Copy User ID"
                                    onClick={() =>
                                      void handleCopyText(
                                        entry.userIdValue!,
                                        "Username",
                                        `uid:${entry.id}`
                                      )
                                    }
                                  >
                                    {renderCopyIcon(`uid:${entry.id}`)}
                                  </Button>
                                ) : null}
                              </div>

                              <div className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-2.5 py-1.5">
                                <div className="min-w-0">
                                  <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                                    Password
                                  </div>
                                  <div className="truncate font-mono text-sm">
                                    {entry.hasPassword ? (
                                      revealed || "••••••••"
                                    ) : (
                                      <span className="font-sans text-muted-foreground">—</span>
                                    )}
                                  </div>
                                </div>
                                {entry.hasPassword ? (
                                  <div className="flex shrink-0 items-center gap-0.5">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7"
                                      aria-label={revealed ? "Hide password" : "Reveal password"}
                                      disabled={isLoadingPwd}
                                      onClick={() => void handleRevealPassword(entry.id)}
                                    >
                                      {isLoadingPwd ? (
                                        <LoadingSpinner size="sm" className="h-3.5 w-3.5" />
                                      ) : revealed ? (
                                        <EyeOff className="h-3.5 w-3.5" />
                                      ) : (
                                        <Eye className="h-3.5 w-3.5" />
                                      )}
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7"
                                      aria-label="Copy password"
                                      onClick={() => void handleCopyPassword(entry)}
                                    >
                                      {renderCopyIcon(`pwd:${entry.id}`)}
                                    </Button>
                                  </div>
                                ) : null}
                              </div>
                            </div>

                            {(entry.phoneNumber ||
                              entry.mailId ||
                              entry.notes ||
                              customFields.length > 0) && (
                              <div className="grid gap-x-4 gap-y-1.5 pt-1 text-xs text-muted-foreground sm:grid-cols-2">
                                {entry.phoneNumber ? (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-medium text-foreground/80">Phone:</span>
                                    <a
                                      href={`tel:${entry.phoneNumber}`}
                                      className="underline-offset-2 hover:text-foreground hover:underline"
                                    >
                                      {entry.phoneNumber}
                                    </a>
                                    <button
                                      type="button"
                                      className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-muted hover:text-foreground"
                                      aria-label="Copy portal phone number"
                                      onClick={() =>
                                        void handleCopyText(
                                          entry.phoneNumber!,
                                          "Phone number",
                                          `ph:${entry.id}`
                                        )
                                      }
                                    >
                                      {copiedKey === `ph:${entry.id}` ? (
                                        <Check
                                          className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                                          aria-hidden
                                        />
                                      ) : (
                                        <Copy className="h-3 w-3" aria-hidden />
                                      )}
                                    </button>
                                    {entryWhatsAppUrl ? (
                                      <a
                                        href={entryWhatsAppUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-0.5 rounded border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                        title={`Backup: ask for ${type?.name ?? "portal"} OTP on WhatsApp`}
                                      >
                                        <MessageCircle className="h-2.5 w-2.5" aria-hidden />
                                        WhatsApp
                                      </a>
                                    ) : null}
                                  </div>
                                ) : null}
                                {entry.mailId ? (
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <span className="shrink-0 font-medium text-foreground/80">
                                      Email:
                                    </span>
                                    <a
                                      href={`mailto:${entry.mailId}`}
                                      className="truncate underline-offset-2 hover:text-foreground hover:underline"
                                    >
                                      {entry.mailId}
                                    </a>
                                    <button
                                      type="button"
                                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-muted hover:text-foreground"
                                      aria-label="Copy portal email"
                                      onClick={() =>
                                        void handleCopyText(
                                          entry.mailId!,
                                          "Email",
                                          `em:${entry.id}`
                                        )
                                      }
                                    >
                                      {copiedKey === `em:${entry.id}` ? (
                                        <Check
                                          className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                                          aria-hidden
                                        />
                                      ) : (
                                        <Copy className="h-3 w-3" aria-hidden />
                                      )}
                                    </button>
                                  </div>
                                ) : null}
                                {customFields.map((col) => (
                                  <div key={col.id} className="truncate">
                                    <span className="font-medium text-foreground/80">
                                      {col.columnName}:
                                    </span>{" "}
                                    {entry.customValues[col.id]}
                                  </div>
                                ))}
                                {entry.notes ? (
                                  <div className="sm:col-span-2">
                                    <span className="font-medium text-foreground/80">Notes:</span>{" "}
                                    <span className="whitespace-pre-wrap">{entry.notes}</span>
                                  </div>
                                ) : null}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )}
          </div>
        )}
      </ScrollArea>

      {canEdit && activeCustomerId ? (
        <>
          <CredentialFormDialog
            open={showFormDialog}
            onOpenChange={(next) => {
              setShowFormDialog(next);
              if (!next) {
                setEditingCredential(null);
                setAddingForTypeId(null);
              }
            }}
            orgId={orgId}
            credential={editingCredential}
            credentialTypeId={
              editingCredential ? editingCredential.credentialTypeId : addingForTypeId
            }
            typeColumns={
              editingCredential?.credentialTypeId
                ? typeMap.get(editingCredential.credentialTypeId)?.columns ?? []
                : addingForTypeId
                  ? typeMap.get(addingForTypeId)?.columns ?? []
                  : []
            }
            customColumns={customColumns}
            lockedCustomerId={activeCustomerId}
            lockedCustomerName={activeCustomer?.customerName ?? null}
            customers={lockedCustomerList}
            allowTypeSelection={!editingCredential}
            types={types}
          />
          <DeleteConfirmDialog
            open={!!deletingCredential}
            onOpenChange={(next) => !next && setDeletingCredential(null)}
            title="Delete Credential"
            description={`Are you sure you want to delete the credential for "${deletingCredential?.companyName}"? This action cannot be undone.`}
            onConfirm={() => {
              if (!deletingCredential || deleteCredential.isPending) return;
              const id = deletingCredential.id;
              void deleteCredential.mutateAsync(id).then(
                () => setDeletingCredential(null),
                () => {}
              );
            }}
            isLoading={deleteCredential.isPending}
          />
          <ConfigureUrlDialog
            open={!!configureUrlType}
            onOpenChange={(next) => {
              if (!next) setConfigureUrlType(null);
            }}
            type={configureUrlType}
            onSaved={(savedUrl, options) => {
              if (!options.launch) {
                toast.success("Site URL updated");
                return;
              }
              if (!openUrlInNewTab(savedUrl)) {
                toast.error("URL saved, but the site couldn't open. Check your popup blocker.");
                return;
              }
              toast.success("URL saved and site launched");
            }}
          />
        </>
      ) : null}
    </>
  );
}

export function CustomerCredentialsDialog({
  open,
  onOpenChange,
  orgId,
  workspaceId,
  customers,
  initialCustomerId,
  taskTitle = null,
  canEdit,
}: CustomerCredentialsDialogProps) {
  const customerIdsKey = customers.map((c) => c.id).join(",");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] sm:max-w-2xl">
        {open ? (
          <CustomerCredentialsDialogBody
            key={`${initialCustomerId ?? ""}-${taskTitle ?? ""}-${customerIdsKey}`}
            orgId={orgId}
            workspaceId={workspaceId}
            customers={customers}
            initialCustomerId={initialCustomerId}
            taskTitle={taskTitle}
            canEdit={canEdit}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
