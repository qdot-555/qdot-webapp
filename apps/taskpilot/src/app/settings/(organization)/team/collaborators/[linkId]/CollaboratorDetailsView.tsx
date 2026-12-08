"use client";

import { useState } from "react";
import { formatOrganizationCode } from "@/lib/organization-code";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  LayoutGrid,
  Mail,
  MapPin,
  Phone,
  Plus,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyValue } from "@/components/collaborators/CopyValue";
import { useOrganizationSettingsScope } from "@/components/settings/OrganizationSettingsScope";
import { canManageCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import type {
  CollaborationTaskDTO,
  CollaborationTaskState,
  CollaboratorDetails,
  PersonDTO,
} from "@/lib/collaborators/partner-details";
import { DelegateTaskToPartnerDialog } from "../../CollaboratorsTab";

const STATE_BADGE: Record<CollaborationTaskState, { label: string; className: string }> = {
  active: { label: "Active", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20" },
  invited: { label: "Invited", className: "bg-primary/10 text-primary border-primary/20" },
  on_hold: { label: "On hold", className: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20" },
  declined: { label: "Declined", className: "bg-muted text-muted-foreground" },
  stopped: { label: "Stopped", className: "bg-muted text-muted-foreground" },
};

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function initials(name: string): string {
  return name.slice(0, 2).toUpperCase();
}

async function fetchDetails(orgId: string, linkId: string, back: string): Promise<CollaboratorDetails> {
  const res = await fetch(
    `/api/organizations/${orgId}/delegation-links/${linkId}?back=${encodeURIComponent(back)}`
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const err = new Error(data.error || "Failed to load collaborator") as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data.details;
}

export default function CollaboratorDetailsView({ linkId }: { linkId: string }) {
  const { orgId, role, hrefFor } = useOrganizationSettingsScope();
  const queryClient = useQueryClient();
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const backToList = hrefFor("/settings/team?tab=collaborators");
  const selfHref = hrefFor(`/settings/team/collaborators/${linkId}`);
  const canEdit = role ? canManageCollaborators(role as OrgMembershipRole) : false;

  const { data, isLoading, error } = useQuery({
    queryKey: ["collaborator-details", orgId, linkId],
    queryFn: () => fetchDetails(orgId, linkId, selfHref),
    enabled: Boolean(orgId && linkId),
  });

  const backLink = (
    <Button variant="ghost" size="sm" asChild className="-ml-2 gap-1.5 text-muted-foreground">
      <Link href={backToList}>
        <ArrowLeft className="h-4 w-4" />
        All collaborators
      </Link>
    </Button>
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        {backLink}
        <Skeleton className="h-28 w-full rounded-xl" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-56 rounded-xl" />
          <Skeleton className="h-56 rounded-xl" />
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    const status = (error as (Error & { status?: number }) | null)?.status;
    return (
      <div className="space-y-4">
        {backLink}
        <div className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-destructive">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p className="text-sm">
            {status === 403
              ? "Only owners and admins can see collaborator details."
              : status === 404
                ? "This collaborator was not found. It may have been removed."
                : "Failed to load this collaborator. Please try again."}
          </p>
        </div>
      </div>
    );
  }

  const connected = data.link.status === "approved";
  const partnerName = data.partner?.name ?? "Invited organization";
  const all = [...data.sharedWithPartner, ...data.sharedWithUs];
  const stats = {
    active: all.filter((t) => t.state === "active" && !t.completed).length,
    waiting: all.filter((t) => t.state === "invited" || t.state === "on_hold").length,
    completed: all.filter((t) => t.state === "active" && t.completed).length,
    ended: all.filter((t) => t.state === "stopped" || t.state === "declined").length,
  };

  return (
    <div className="space-y-6">
      {backLink}

      {/* Header */}
      <div className="rounded-xl border border-border/60 bg-card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <Avatar className="h-14 w-14 shrink-0 rounded-xl border border-border/70">
              {data.partner?.logoUrl ? <AvatarImage src={data.partner.logoUrl} /> : null}
              <AvatarFallback className="rounded-xl bg-primary/10 text-base font-bold text-primary">
                {data.partner ? initials(partnerName) : <Mail className="h-6 w-6" />}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-semibold">{partnerName}</h2>
                {connected ? (
                  <Badge variant="secondary" className="border-emerald-500/20 bg-emerald-500/10 text-[11px] font-medium text-emerald-600">
                    <CheckCircle2 className="mr-1 h-3 w-3" />
                    Connected
                  </Badge>
                ) : data.link.direction === "outgoing" ? (
                  <Badge variant="outline" className="text-[11px] text-muted-foreground">Awaiting acceptance</Badge>
                ) : (
                  <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-600">
                    Waiting for your answer
                  </Badge>
                )}
              </div>
              {data.company?.tagline || data.partner?.description ? (
                <p className="text-sm text-muted-foreground">{data.company?.tagline || data.partner?.description}</p>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {data.link.invitedEmail ? (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" />
                    Invited
                    <CopyValue value={data.link.invitedEmail} label="Email" href={`mailto:${data.link.invitedEmail}`} />
                  </span>
                ) : null}
                {data.partner?.organizationCode ? (
                  <span className="inline-flex items-center gap-1">
                    Org code <CopyValue
                      value={data.partner.organizationCode}
                      display={formatOrganizationCode(data.partner.organizationCode)}
                      label="Organization code"
                    />
                  </span>
                ) : null}
                <span>
                  {connected ? `Connected ${formatDate(data.link.approvedAt ?? data.link.createdAt)}` : `Requested ${formatDate(data.link.createdAt)}`}
                </span>
              </div>
            </div>
          </div>

          {connected && data.partner ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {data.boards.sharedWithPartnerHref ? (
                <Button variant="outline" size="sm" asChild className="h-8 gap-1.5 text-xs">
                  <Link href={data.boards.sharedWithPartnerHref}>
                    <LayoutGrid className="h-3.5 w-3.5" />
                    Shared with them
                  </Link>
                </Button>
              ) : null}
              {data.boards.sharedWithUsHref ? (
                <Button variant="outline" size="sm" asChild className="h-8 gap-1.5 text-xs">
                  <Link href={data.boards.sharedWithUsHref}>
                    <LayoutGrid className="h-3.5 w-3.5" />
                    Shared with us
                  </Link>
                </Button>
              ) : null}
              {canEdit ? (
                <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setAddTaskOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Task
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {connected ? (
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border/40 pt-4 sm:grid-cols-4">
            <Stat label="Active tasks" value={stats.active} />
            <Stat label="Invited / on hold" value={stats.waiting} />
            <Stat label="Completed" value={stats.completed} />
            <Stat label="Stopped / declined" value={stats.ended} />
          </div>
        ) : null}
      </div>

      {!connected ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 p-5 text-sm text-muted-foreground">
          {data.link.direction === "outgoing"
            ? "Their organization's name, contacts and company details appear here once they accept. Until then only the email you invited is shown."
            : "Accept or decline this request from the Collaborators list. Their contacts and company details appear here once you are connected."}
        </div>
      ) : null}

      {/* Contacts & company */}
      <div className="grid gap-4 md:grid-cols-2">
        <Section icon={Users} title="Contacts">
          <div className="space-y-3">
            {data.approvedBy ? <PersonRow person={data.approvedBy} caption={sideCaption("Accepted by", data.approvedBy.side)} /> : null}
            {data.requestedBy ? <PersonRow person={data.requestedBy} caption={sideCaption("Invited by", data.requestedBy.side)} /> : null}
            {!data.approvedBy && !data.requestedBy ? (
              <p className="text-xs italic text-muted-foreground">No record of who connected the two organizations.</p>
            ) : null}
          </div>
          {data.partnerAdmins.length > 0 ? (
            <div className="mt-4 border-t border-border/40 pt-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Owners & admins at {partnerName}
              </p>
              <div className="space-y-3">
                {data.partnerAdmins.map((p) => (
                  <PersonRow key={p.userId} person={p} caption={p.role === "owner" ? "Owner" : "Admin"} />
                ))}
              </div>
            </div>
          ) : null}
        </Section>

        <Section icon={Building2} title="Company details">
          {data.company ? (
            <dl className="space-y-2.5 text-sm">
              <Detail label="Company name" value={data.company.companyName} />
              {data.company.tradeName ? <Detail label="Trade name" value={data.company.tradeName} /> : null}
              {data.company.businessType ? <Detail label="Business type" value={data.company.businessType} /> : null}
              {data.company.email ? (
                <Detail label="Email" icon={Mail}>
                  <CopyValue value={data.company.email} label="Email" href={`mailto:${data.company.email}`} />
                </Detail>
              ) : null}
              {data.company.phone ? (
                <Detail label="Phone" icon={Phone}>
                  <CopyValue value={data.company.phone} label="Phone" href={`tel:${data.company.phone}`} />
                </Detail>
              ) : null}
              {data.company.website ? (
                <Detail label="Website" icon={Globe}>
                  <CopyValue
                    value={data.company.website}
                    label="Website"
                    href={/^https?:\/\//i.test(data.company.website) ? data.company.website : `https://${data.company.website}`}
                  />
                </Detail>
              ) : null}
              {data.company.address ? <Detail label="Address" icon={MapPin} value={data.company.address} /> : null}
              {data.company.gstRegistrations.length > 0 ? (
                <Detail label="GSTIN">
                  <div className="space-y-1">
                    {data.company.gstRegistrations.map((g) => (
                      <div key={g.gstin} className="flex items-center gap-2">
                        <CopyValue value={g.gstin} label="GSTIN" />
                        <span className="text-xs text-muted-foreground">{g.state}</span>
                      </div>
                    ))}
                  </div>
                </Detail>
              ) : data.company.gstNumber ? (
                <Detail label="GSTIN">
                  <CopyValue value={data.company.gstNumber} label="GSTIN" />
                </Detail>
              ) : null}
              {data.company.cinNumber ? (
                <Detail label="CIN">
                  <CopyValue value={data.company.cinNumber} label="CIN" />
                </Detail>
              ) : null}
              {data.partner?.orgIdentifier ? (
                <Detail label="Organization ID">
                  <CopyValue value={data.partner.orgIdentifier} label="Organization ID" />
                </Detail>
              ) : null}
            </dl>
          ) : (
            <p className="text-xs italic text-muted-foreground">
              {connected
                ? `${partnerName} has not filled in its company profile yet.`
                : "Shown once you are connected."}
            </p>
          )}
        </Section>
      </div>

      {/* Tasks */}
      {connected ? (
        <Section icon={ShieldCheck} title="Tasks">
          <Tabs defaultValue={data.sharedWithPartner.length === 0 && data.sharedWithUs.length > 0 ? "us" : "them"}>
            <TabsList className="mb-3">
              <TabsTrigger value="them" className="gap-1.5 text-xs">
                <ArrowUpRight className="h-3.5 w-3.5" />
                Shared with {partnerName} ({data.sharedWithPartner.length})
              </TabsTrigger>
              <TabsTrigger value="us" className="gap-1.5 text-xs">
                <ArrowDownLeft className="h-3.5 w-3.5" />
                Shared with us ({data.sharedWithUs.length})
              </TabsTrigger>
            </TabsList>
            <TabsContent value="them" className="mt-0">
              <TaskList tasks={data.sharedWithPartner} empty="Your organization has not shared any task with them yet." />
            </TabsContent>
            <TabsContent value="us" className="mt-0">
              <TaskList tasks={data.sharedWithUs} empty="They have not shared any task with your organization yet." />
            </TabsContent>
          </Tabs>
        </Section>
      ) : null}

      {connected && data.partner ? (
        <DelegateTaskToPartnerDialog
          open={addTaskOpen}
          onOpenChange={setAddTaskOpen}
          orgId={orgId}
          partner={{ id: data.partner.id, name: data.partner.name }}
          onSuccess={() => {
            void queryClient.invalidateQueries({ queryKey: ["collaborator-details", orgId, linkId] });
            void queryClient.invalidateQueries({ queryKey: ["org-delegation-data", orgId] });
          }}
        />
      ) : null}
    </div>
  );
}

function sideCaption(what: string, side: "us" | "partner"): string {
  return `${what} · ${side === "us" ? "your organization" : "their organization"}`;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border/60 bg-card p-5">
      <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
        <Icon className="h-4 w-4 text-muted-foreground" />
        {title}
      </h3>
      {children}
    </section>
  );
}

function Detail({
  label,
  value,
  icon: Icon,
  children,
}: {
  label: string;
  value?: string;
  icon?: React.ComponentType<{ className?: string }>;
  children?: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] items-start gap-3">
      <dt className="flex items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
        {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
        {label}
      </dt>
      <dd className="min-w-0 break-words text-sm">{children ?? <span className="font-medium">{value}</span>}</dd>
    </div>
  );
}

function PersonRow({ person, caption }: { person: PersonDTO; caption: string }) {
  const name = person.displayName || person.email || "Unknown";
  return (
    <div className="flex items-start gap-3">
      <Avatar className="h-8 w-8 shrink-0">
        {person.avatarUrl ? <AvatarImage src={person.avatarUrl} /> : null}
        <AvatarFallback className="text-[11px] font-semibold">{initials(name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 text-sm">
        <p className="truncate font-medium">{name}</p>
        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <UserCheck className="h-3 w-3" />
          {caption}
        </p>
        {person.email ? (
          <CopyValue value={person.email} label="Email" href={`mailto:${person.email}`} className="text-xs" />
        ) : null}
      </div>
    </div>
  );
}

function TaskList({ tasks, empty }: { tasks: CollaborationTaskDTO[]; empty: string }) {
  if (tasks.length === 0) {
    return <p className="rounded-lg border border-dashed border-border/70 p-6 text-center text-xs text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="divide-y divide-border/50 rounded-lg border border-border/60">
      {tasks.map((t) => {
        const badge = STATE_BADGE[t.state];
        const title = (
          <span className="truncate text-sm font-medium">{t.title}</span>
        );
        return (
          <li key={t.delegationId} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex min-w-0 items-center gap-2">
                {t.href ? (
                  <Link href={t.href} className="inline-flex min-w-0 items-center gap-1 hover:underline">
                    {title}
                    <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
                  </Link>
                ) : (
                  title
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Shared {formatDate(t.sharedAt)}
                {t.sharedBy ? ` by ${t.sharedBy}` : ""}
                {t.dueDate ? ` · Due ${formatDate(t.dueDate)}` : ""}
                {t.state === "on_hold" && t.waitingNote ? ` · Waiting on: ${t.waitingNote}` : ""}
                {(t.state === "stopped" || t.state === "declined") && t.endedReason
                  ? ` · ${t.state === "declined" ? "Declined" : "Stopped"} ${formatDate(t.endedAt)}: ${t.endedReason}`
                  : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {t.column && t.state === "active" ? (
                <Badge variant="outline" className="text-[10px] font-normal">{t.column}</Badge>
              ) : null}
              {t.completed ? (
                <Badge variant="secondary" className="border-emerald-500/20 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="mr-1 h-3 w-3" />
                  Done
                </Badge>
              ) : (
                <Badge variant="outline" className={`text-[10px] ${badge.className}`}>
                  {t.state === "invited" || t.state === "on_hold" ? <Clock className="mr-1 h-3 w-3" /> : null}
                  {badge.label}
                </Badge>
              )}
              <Badge variant="secondary" className="text-[10px] capitalize">{t.priority}</Badge>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
