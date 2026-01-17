"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Loader2, Save, AlertTriangle, Trash2, Copy, Check, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { fadeInUp, staggerContainer, staggerItem } from "@/lib/animations";
import { useOrganization } from "@/lib/hooks/useWorkspaces";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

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

  const updateOrg = useMutation({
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

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-6"
    >
      {/* General Settings */}
      <motion.div variants={staggerItem}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              General Settings
            </CardTitle>
            <CardDescription>
              Update your organization&apos;s name and description
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Organization name</Label>
                <Input
                  id="name"
                  placeholder="Acme Inc."
                  {...form.register("name")}
                />
                {form.formState.errors.name && (
                  <p className="text-sm text-destructive">
                    {form.formState.errors.name.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="organizationCode" className="flex items-center gap-2">
                  Organization Code
                  <span className="text-xs text-muted-foreground font-normal">
                    (Used in payroll & business operations)
                  </span>
                </Label>
                <Input
                  id="organizationCode"
                  placeholder="ACME"
                  maxLength={10}
                  className="font-mono uppercase"
                  {...form.register("organizationCode")}
                  onChange={(e) => {
                    e.target.value = e.target.value.toUpperCase();
                    form.register("organizationCode").onChange(e);
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  Max 10 characters. Only uppercase letters, numbers, and hyphens allowed.
                </p>
                {form.formState.errors.organizationCode && (
                  <p className="text-sm text-destructive">
                    {form.formState.errors.organizationCode.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description (optional)</Label>
                <Textarea
                  id="description"
                  placeholder="A brief description of your organization..."
                  rows={3}
                  {...form.register("description")}
                />
                {form.formState.errors.description && (
                  <p className="text-sm text-destructive">
                    {form.formState.errors.description.message}
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={!form.formState.isDirty || updateOrg.isPending}
                >
                  {updateOrg.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="mr-2 h-4 w-4" />
                  )}
                  Save changes
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </motion.div>

      {/* Share Organization Link */}
      <motion.div variants={staggerItem}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Link2 className="h-5 w-5" />
              Share Organization Link
            </CardTitle>
            <CardDescription>
              Share this link to let members quickly switch to this organization
            </CardDescription>
          </CardHeader>
          <CardContent>
            {deepLinkUrl ? (
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-2 rounded-lg border bg-muted/50 p-3">
                  <input
                    type="text"
                    value={deepLinkUrl}
                    readOnly
                    className="flex-1 bg-transparent text-sm text-muted-foreground truncate outline-none font-mono"
                  />
                </div>
                <Button
                  size="sm"
                  variant={copied ? "default" : "outline"}
                  onClick={handleCopyDeepLink}
                  className="shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="mr-1 h-4 w-4" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1 h-4 w-4" />
                      Copy Link
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Deep link not available for this organization.
              </p>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              When users click this link, they&apos;ll be prompted to log in if needed,
              then automatically switched to this organization.
            </p>
          </CardContent>
        </Card>
      </motion.div>

      {/* Organization Info */}
      <motion.div variants={staggerItem}>
        <Card>
          <CardHeader>
            <CardTitle>Organization Info</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Organization Code</span>
              <code className="bg-muted px-2 py-0.5 rounded text-xs font-mono font-semibold">
                {org?.organizationCode}
              </code>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Slug</span>
              <code className="bg-muted px-2 py-0.5 rounded text-xs">
                {org?.slug}
              </code>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Created</span>
              <span>{org?.createdAt ? new Date(org.createdAt).toLocaleDateString() : "—"}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Organization ID</span>
              <code className="bg-muted px-2 py-0.5 rounded text-xs font-mono">
                {orgId.slice(0, 8)}...
              </code>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Danger Zone */}
      <motion.div variants={staggerItem}>
        <Card className="border-destructive/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Danger Zone
            </CardTitle>
            <CardDescription>
              Irreversible and destructive actions
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Delete organization</p>
                <p className="text-sm text-muted-foreground">
                  Permanently delete this organization and all its data
                </p>
              </div>
              <Button
                variant="destructive"
                onClick={() => setShowDeleteDialog(true)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </Button>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Delete Organization</DialogTitle>
            <DialogDescription>
              This action cannot be undone. All data will be permanently deleted.
            </DialogDescription>
          </DialogHeader>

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
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={handleCheckDeletion}>
                  Continue
                </Button>
              </DialogFooter>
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

              <DialogFooter>
                <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleDeleteOrganization}
                  disabled={deleteConfirmation !== org?.slug}
                >
                  Delete Organization
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* Step 3: Deleting */}
          {deleteStep === "deleting" && (
            <div className="flex items-center justify-center py-8">
              <div className="text-center space-y-2">
                <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
                <p className="text-sm text-muted-foreground">
                  Deleting organization...
                </p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}

