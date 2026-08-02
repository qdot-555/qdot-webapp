"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Save, AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { staggerContainer, staggerItem } from "@/lib/animations";
import { ORGANIZATION_CODE_MAX_LENGTH } from "@/lib/organization-code";
import { useOrganization } from "@/lib/hooks/useWorkspaces";
import { useQueryClient } from "@tanstack/react-query";
import { useAppMutation } from "@/lib/hooks";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  TeamDialogFooter,
  TeamDialogHeader,
  TeamOrgLinkCard,
  TeamSection,
  teamDialogContentClass,
} from "./team-ui";

// ============================================================================
// Schema
// ============================================================================

const orgSettingsSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(100),
  organizationCode: z
    .string()
    .min(1, "Organization code is required")
    .max(10, "Organization code must be 10 characters or less")
    .regex(/^[A-Z0-9-]+$/, "Organization code must contain only uppercase letters, numbers, and hyphens")
    .transform((val) => val.toUpperCase()),
  description: z.string().max(500).optional(),
});

type OrgSettingsFormData = z.infer<typeof orgSettingsSchema>;

// ============================================================================
// Main Component
// ============================================================================

interface OrgSettingsTabProps {
  orgId: string;
}

export default function OrgSettingsTab({ orgId }: OrgSettingsTabProps) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteStep, setDeleteStep] = useState<"check" | "confirm" | "deleting">("check");
  const [deletionInfo, setDeletionInfo] = useState<any>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [checkingDeletion, setCheckingDeletion] = useState(false);
  const [copied, setCopied] = useState(false);

  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading } = useOrganization(orgId);
  const org = data?.organization;

  // Generate deep link URL
  const deepLinkUrl = org?.deepLink
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}${org.deepLink}`
    : null;

  const handleCopyDeepLink = async () => {
    if (!deepLinkUrl) return;
    await navigator.clipboard.writeText(deepLinkUrl);
    setCopied(true);
    toast.success("Organization link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const form = useForm<OrgSettingsFormData>({
    resolver: zodResolver(orgSettingsSchema),
    defaultValues: {
      name: org?.name || "",
      organizationCode: org?.organizationCode || "",
      description: org?.description || "",
    },
  });

  // Update form when org data loads
  if (org && !form.formState.isDirty) {
    if (form.getValues("name") !== org.name || form.getValues("organizationCode") !== org.organizationCode) {
      form.reset({
        name: org.name,
        organizationCode: org.organizationCode || "",
        description: org.description || "",
      });
    }
  }

  const updateOrg = useAppMutation({
    mutationFn: async (data: OrgSettingsFormData) => {
      const res = await fetch(`/api/organizations/${orgId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const result = await res.json();
        throw new Error(result.error || "Failed to update organization");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      toast.success("Organization updated");
      form.reset(form.getValues()); // Clear dirty state
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const handleSubmit = (data: OrgSettingsFormData) => {
    updateOrg.mutate(data);
  };

  // Check deletion status when dialog opens
  const handleCheckDeletion = async () => {
    if (checkingDeletion) return;
    setCheckingDeletion(true);
    try {
      setDeleteError(null);
      const res = await fetch(`/api/organizations/${orgId}/deletion-check`);

      if (!res.ok) {
        const error = await res.json();
        setDeleteError(error.error || "Failed to check deletion status");
        return;
      }

      const info = await res.json();

      if (!info.canDelete) {
        setDeleteError(info.errors?.[0] || "Cannot delete organization");
        return;
      }

      setDeletionInfo(info);
      setDeleteStep("confirm");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to check deletion status");
    } finally {
      setCheckingDeletion(false);
    }
  };

  // Perform deletion
  const handleDeleteOrganization = async () => {
    if (deleteConfirmation !== org?.slug) {
      setDeleteError("Organization slug does not match");
      return;
    }

    try {
      setDeleteError(null);
      setDeleteStep("deleting");

      const res = await fetch(`/api/organizations/${orgId}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to delete organization");
      }

      const result = await res.json();

      toast.success("Organization deleted successfully");

      // Invalidate queries and redirect
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      queryClient.invalidateQueries({ queryKey: ["organizations"] });

      // Redirect to dashboard (personal workspace)
      router.push("/dashboard");
      router.refresh();

      setShowDeleteDialog(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete organization");
      setDeleteStep("confirm");
    }
  };

  // Reset dialog state when it closes
  useEffect(() => {
    if (!showDeleteDialog) {
      setDeleteStep("check");
      setDeletionInfo(null);
      setDeleteConfirmation("");
      setDeleteError(null);
    }
  }, [showDeleteDialog]);

  const organizationCode = form.watch("organizationCode") ?? "";
  const codeLength = organizationCode.length;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-5"
    >
      <motion.div variants={staggerItem}>
        <TeamSection
          title="General settings"
          description="Update your organization's name, code, and description."
        >
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="name">Organization name</Label>
              <Input id="name" placeholder="Acme Inc." {...form.register("name")} />
              {form.formState.errors.name ? (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              ) : (
                <p className="text-xs text-muted-foreground">The name your team will recognize.</p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="organizationCode">Organization code</Label>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {codeLength}/{ORGANIZATION_CODE_MAX_LENGTH}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Short identifier used on reports, documents, and payroll exports.
              </p>
              <Input
                id="organizationCode"
                placeholder="ACME"
                maxLength={ORGANIZATION_CODE_MAX_LENGTH}
                className="font-mono uppercase tracking-wide"
                value={organizationCode}
                onChange={(e) => {
                  const normalized = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
                  form.setValue("organizationCode", normalized, {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                }}
              />
              {form.formState.errors.organizationCode ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.organizationCode.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Uppercase letters, numbers, and hyphens only.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description">Description (optional)</Label>
              <Textarea
                id="description"
                placeholder="A brief description of your organization..."
                rows={3}
                className="resize-y min-h-[80px]"
                {...form.register("description")}
              />
              {form.formState.errors.description && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.description.message}
                </p>
              )}
            </div>

            <div className="flex justify-end border-t border-border/60 pt-4">
              <Button
                type="submit"
                loading={updateOrg.isPending}
                loadingText="Saving..."
                disabled={!form.formState.isDirty || updateOrg.isPending}
              >
                <Save className="mr-2 h-4 w-4" />
                Save changes
              </Button>
            </div>
          </form>
        </TeamSection>
      </motion.div>

      <motion.div variants={staggerItem}>
        {deepLinkUrl ? (
          <TeamOrgLinkCard
            title="Share organization link"
            description="Let existing members switch to this organization with one click. They are prompted to sign in if needed."
            value={deepLinkUrl}
            onCopy={handleCopyDeepLink}
            copied={copied}
          />
        ) : (
          <TeamSection
            title="Share organization link"
            description="Let existing members switch to this organization with one click."
          >
            <p className="text-sm text-muted-foreground">
              Deep link not available for this organization.
            </p>
          </TeamSection>
        )}
      </motion.div>

      <motion.div variants={staggerItem}>
        <TeamSection title="Organization info">
          <dl className="grid gap-3 sm:grid-cols-2">
            {[
              { label: "Organization code", value: org?.organizationCode, mono: true },
              { label: "Slug", value: org?.slug, mono: true },
              {
                label: "Created",
                value: org?.createdAt ? new Date(org.createdAt).toLocaleDateString() : "—",
              },
              { label: "Organization ID", value: `${orgId.slice(0, 8)}…`, mono: true },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5 text-sm"
              >
                <dt className="text-muted-foreground">{item.label}</dt>
                <dd className={cn("font-medium", item.mono && "font-mono text-xs")}>
                  {item.value || "—"}
                </dd>
              </div>
            ))}
          </dl>
        </TeamSection>
      </motion.div>

      <motion.div variants={staggerItem}>
        <TeamSection
          variant="danger"
          title="Danger zone"
          description="Irreversible and destructive actions."
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">Delete organization</p>
              <p className="text-sm text-muted-foreground">
                Permanently delete this organization and all its data.
              </p>
            </div>
            <Button variant="destructive" onClick={() => setShowDeleteDialog(true)}>
              <Trash2 className="mr-2 h-4 w-4" />
              Delete
            </Button>
          </div>
        </TeamSection>
      </motion.div>

      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className={cn(teamDialogContentClass, "sm:max-w-[500px]")}>
          <TeamDialogHeader
            icon={AlertTriangle}
            title="Delete organization"
            description="This action cannot be undone. All data will be permanently deleted."
          />

          {deleteError && (
            <Alert variant="destructive">
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          )}

          {/* Step 1: Initial confirmation */}
          {deleteStep === "check" && (
            <div className="space-y-4">
              <p>
                Are you sure you want to delete <strong>{org?.name}</strong>?
              </p>
              <TeamDialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setShowDeleteDialog(false)}
                  disabled={checkingDeletion}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => void handleCheckDeletion()}
                  loading={checkingDeletion}
                  loadingText="Checking..."
                >
                  Continue
                </Button>
              </TeamDialogFooter>
            </div>
          )}

          {/* Step 2: Show deletion summary and confirm */}
          {deleteStep === "confirm" && deletionInfo && (
            <div className="space-y-4">
              <div className="rounded-lg bg-yellow-50 p-4 dark:bg-yellow-900/20">
                <h4 className="font-semibold text-yellow-800 dark:text-yellow-200 mb-2">
                  Warning: This will delete:
                </h4>
                <ul className="space-y-1 text-sm text-yellow-700 dark:text-yellow-300">
                  {deletionInfo.summary.members > 0 && (
                    <li>• {deletionInfo.summary.members} members</li>
                  )}
                  {deletionInfo.summary.boards > 0 && (
                    <li>• {deletionInfo.summary.boards} boards</li>
                  )}
                  {deletionInfo.summary.tasks > 0 && (
                    <li>• {deletionInfo.summary.tasks} tasks</li>
                  )}
                  {deletionInfo.summary.branches > 0 && (
                    <li>• {deletionInfo.summary.branches} branches</li>
                  )}
                  {deletionInfo.summary.invitations > 0 && (
                    <li>• {deletionInfo.summary.invitations} pending invitations</li>
                  )}
                  {deletionInfo.summary.workspaces > 0 && (
                    <li>• {deletionInfo.summary.workspaces} workspaces</li>
                  )}
                </ul>
              </div>

              {deletionInfo.warnings && deletionInfo.warnings.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-semibold text-sm">Additional warnings:</h4>
                  <ul className="space-y-1 text-sm text-muted-foreground">
                    {deletionInfo.warnings.map((warning: string, i: number) => (
                      <li key={i}>• {warning}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="confirm">
                  Type <strong className="font-mono">{org?.slug}</strong> to confirm:
                </Label>
                <Input
                  id="confirm"
                  value={deleteConfirmation}
                  onChange={(e) => setDeleteConfirmation(e.target.value)}
                  placeholder={org?.slug}
                  autoComplete="off"
                />
              </div>

              <TeamDialogFooter>
                <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleDeleteOrganization}
                  disabled={deleteConfirmation !== org?.slug}
                >
                  Delete organization
                </Button>
              </TeamDialogFooter>
            </div>
          )}

          {/* Step 3: Deleting */}
          {deleteStep === "deleting" && (
            <LoadingOverlay message="Deleting organization..." size="lg" />
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}

