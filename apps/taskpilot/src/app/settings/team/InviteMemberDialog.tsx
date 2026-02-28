"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Mail,
  UserPlus,
  Copy,
  Check,
  Shield,
  User,
  Eye,
  PartyPopper,
  Building2,
  X,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { FormError } from "@/components/ui/form-error";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fadeInScale, fadeInUp, successPulse, checkmarkPath } from "@/lib/animations";
import { useCreateInvitation, type BranchAssignmentInput } from "@/lib/hooks/useInvitations";
import { useBranches, type Branch } from "@/lib/hooks/useBranches";
import { toast } from "sonner";

// ============================================================================
// Schema & Types
// ============================================================================

const inviteSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  role: z.enum(["admin", "member", "viewer"]),
});

type InviteFormData = z.infer<typeof inviteSchema>;

type Step = "form" | "success";

type SelectedBranch = {
  id: string;
  name: string;
  role: "branch_admin" | "branch_member";
  isPrimary: boolean;
};

// ============================================================================
// Role Info
// ============================================================================

const roleInfo = {
  admin: {
    icon: Shield,
    label: "Admin",
    description: "Can manage members and workspace settings",
    color: "text-blue-500",
  },
  member: {
    icon: User,
    label: "Member",
    description: "Can create and edit content",
    color: "text-green-500",
  },
  viewer: {
    icon: Eye,
    label: "Viewer",
    description: "Can only view content",
    color: "text-gray-500",
  },
};

// ============================================================================
// Success Animation
// ============================================================================

function SuccessState({
  email,
  inviteUrl,
  selectedBranches,
  onClose,
  onInviteAnother,
}: {
  email: string;
  inviteUrl: string;
  selectedBranches: SelectedBranch[];
  onClose: () => void;
  onInviteAnother: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    toast.success("Invite link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <motion.div
      variants={fadeInScale}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center py-6 text-center"
    >
      {/* Success Icon */}
      <motion.div
        variants={successPulse}
        initial="hidden"
        animate="visible"
        className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30"
      >
        <motion.svg
          viewBox="0 0 24 24"
          className="h-8 w-8 text-green-600 dark:text-green-400"
          fill="none"
          stroke="currentColor"
          strokeWidth={3}
        >
          <motion.path
            variants={checkmarkPath}
            initial="hidden"
            animate="visible"
            d="M5 13l4 4L19 7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </motion.svg>
      </motion.div>

      <motion.div variants={fadeInUp} initial="hidden" animate="visible">
        <PartyPopper className="h-6 w-6 text-amber-500 mx-auto mb-2" />
        <h3 className="text-lg font-semibold mb-2">Invitation Sent!</h3>
        <p className="text-muted-foreground mb-4">
          We&apos;ve sent an invitation to <span className="font-medium text-foreground">{email}</span>
        </p>
        {selectedBranches.length > 0 && (
          <div className="mb-4">
            <p className="text-xs text-muted-foreground mb-2">Will be assigned to:</p>
            <div className="flex flex-wrap gap-1 justify-center">
              {selectedBranches.map((branch) => (
                <Badge key={branch.id} variant="secondary" className="text-xs">
                  <Building2 className="h-3 w-3 mr-1" />
                  {branch.name}
                  {branch.isPrimary && <span className="ml-1 text-primary">★</span>}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </motion.div>

      {/* Copy Link Section */}
      <motion.div
        variants={fadeInUp}
        initial="hidden"
        animate="visible"
        className="w-full space-y-4"
      >
        <div className="flex items-center gap-2 rounded-lg border bg-muted/50 p-3">
          <input
            type="text"
            value={inviteUrl}
            readOnly
            className="flex-1 bg-transparent text-sm text-muted-foreground truncate outline-none"
          />
          <Button
            size="sm"
            variant={copied ? "default" : "outline"}
            onClick={handleCopy}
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
                Copy
              </>
            )}
          </Button>
        </div>

        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={onInviteAnother}>
            Invite another
          </Button>
          <Button className="flex-1" onClick={onClose}>
            Done
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

interface InviteMemberDialogProps {
  orgId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export default function InviteMemberDialog({
  orgId,
  open,
  onOpenChange,
  onSuccess,
}: InviteMemberDialogProps) {
  const [step, setStep] = useState<Step>("form");
  const [inviteResult, setInviteResult] = useState<{ email: string; url: string } | null>(null);
  const [selectedBranches, setSelectedBranches] = useState<SelectedBranch[]>([]);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const createInvitation = useCreateInvitation(orgId);
  const { data: branchesData, isLoading: branchesLoading } = useBranches(orgId);
  const availableBranches = branchesData?.branches || [];

  const form = useForm<InviteFormData>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      email: "",
      role: "member",
    },
  });

  const handleBranchToggle = (branch: Branch) => {
    setSelectedBranches((prev) => {
      const existing = prev.find((b) => b.id === branch.id);
      if (existing) {
        return prev.filter((b) => b.id !== branch.id);
      }
      // Clear error when a branch is selected
      setBranchError(null);
      return [...prev, { id: branch.id, name: branch.name, role: "branch_member" as const, isPrimary: prev.length === 0 }];
    });
  };

  const handleBranchRoleChange = (branchId: string, role: "branch_admin" | "branch_member") => {
    setSelectedBranches((prev) =>
      prev.map((b) => (b.id === branchId ? { ...b, role } : b))
    );
  };

  const handlePrimaryChange = (branchId: string) => {
    setSelectedBranches((prev) =>
      prev.map((b) => ({ ...b, isPrimary: b.id === branchId }))
    );
  };

  const removeBranch = (branchId: string) => {
    setSelectedBranches((prev) => {
      const filtered = prev.filter((b) => b.id !== branchId);
      // If we removed the primary branch, make the first one primary
      if (filtered.length > 0 && !filtered.some((b) => b.isPrimary)) {
        filtered[0].isPrimary = true;
      }
      return filtered;
    });
  };

  const handleSubmit = async (data: InviteFormData) => {
    // Clear any previous API error
    setApiError(null);

    // Validate branch selection (required)
    if (selectedBranches.length === 0) {
      setBranchError("Please select at least one branch. Every team member must be assigned to a branch.");
      return;
    }

    try {
      // Convert selected branches to API format
      const branchAssignments: BranchAssignmentInput[] = selectedBranches.map((b) => ({
        branchId: b.id,
        role: b.role,
        isPrimary: b.isPrimary,
      }));

      const result = await createInvitation.mutateAsync({
        ...data,
        branches: branchAssignments,
      });
      setInviteResult({
        email: data.email,
        url: result.invitation?.invitationUrl || `${window.location.origin}/invite/${result.invitation?.token}`,
      });
      setStep("success");

      // Call onSuccess callback if provided
      onSuccess?.();
    } catch (err) {
      // Show error inline in the dialog instead of just relying on toast
      const errorMessage = err instanceof Error ? err.message : "Failed to send invitation";
      setApiError(errorMessage);
    }
  };

  const handleClose = () => {
    onOpenChange(false);
    // Reset after animation
    setTimeout(() => {
      setStep("form");
      setInviteResult(null);
      setSelectedBranches([]);
      setBranchError(null);
      setApiError(null);
      form.reset();
    }, 200);
  };

  const handleInviteAnother = () => {
    setStep("form");
    setInviteResult(null);
    setSelectedBranches([]);
    setBranchError(null);
    setApiError(null);
    form.reset();
  };

  // eslint-disable-next-line react-hooks/incompatible-library -- React Hook Form's watch() is required for reactive role selection
  const selectedRole = form.watch("role");
  const RoleIcon = roleInfo[selectedRole]?.icon || User;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <AnimatePresence mode="wait">
          {step === "form" ? (
            <motion.div
              key="form"
              variants={fadeInScale}
              initial="hidden"
              animate="visible"
              exit="exit"
            >
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <UserPlus className="h-5 w-5" />
                  Invite team member
                </DialogTitle>
                <DialogDescription>
                  Send an invitation to join your organization.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4 mt-4">
                {/* API Error Display */}
                <FormError message={apiError} />

                {/* Email Input */}
                <div className="space-y-2">
                  <Label htmlFor="email">Email address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="colleague@company.com"
                      className="pl-9"
                      {...form.register("email")}
                    />
                  </div>
                  {form.formState.errors.email && (
                    <p className="text-sm text-destructive">
                      {form.formState.errors.email.message}
                    </p>
                  )}
                </div>

                {/* Role Selection */}
                <div className="space-y-2">
                  <Label htmlFor="role">Role</Label>
                  <Select
                    value={selectedRole}
                    onValueChange={(value) => form.setValue("role", value as InviteFormData["role"])}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select a role" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(roleInfo).map(([value, info]) => (
                        <SelectItem key={value} value={value}>
                          <div className="flex items-center gap-2">
                            <info.icon className={cn("h-4 w-4", info.color)} />
                            <span>{info.label}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <RoleIcon className={cn("h-3 w-3", roleInfo[selectedRole]?.color)} />
                    {roleInfo[selectedRole]?.description}
                  </p>
                </div>

                {/* Branch Selection (Required) */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                    <Label className="flex items-center gap-1">
                      Assign to branches
                      <span className="text-destructive">*</span>
                    </Label>
                    {selectedBranches.length > 0 && (
                      <Badge variant="secondary" className="ml-1">
                        {selectedBranches.length} selected
                      </Badge>
                    )}
                  </div>

                  {/* Selected branches */}
                  {selectedBranches.length > 0 && (
                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground">Selected branches</Label>
                      <div className="space-y-2">
                        {selectedBranches.map((branch) => (
                          <div
                            key={branch.id}
                            className="flex items-center justify-between rounded-md border p-2"
                          >
                            <div className="flex items-center gap-2">
                              <Building2 className="h-4 w-4 text-muted-foreground" />
                              <span className="text-sm font-medium">{branch.name}</span>
                              {branch.isPrimary && (
                                <Badge variant="outline" className="text-xs">Primary</Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <Select
                                value={branch.role}
                                onValueChange={(v) => handleBranchRoleChange(branch.id, v as "branch_admin" | "branch_member")}
                              >
                                <SelectTrigger className="h-7 w-28 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="branch_member">Member</SelectItem>
                                  <SelectItem value="branch_admin">Admin</SelectItem>
                                </SelectContent>
                              </Select>
                              {!branch.isPrimary && selectedBranches.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => handlePrimaryChange(branch.id)}
                                >
                                  Set primary
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => removeBranch(branch.id)}
                              >
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Available branches */}
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">
                      {selectedBranches.length > 0 ? "Add more branches" : "Select at least one branch"}
                    </Label>
                    {branchesLoading ? (
                      <div className="flex items-center justify-center gap-2 py-4 rounded-md border">
                        <LoadingSpinner size="sm" className="text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">Loading branches...</span>
                      </div>
                    ) : availableBranches.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-4 rounded-md border border-dashed">
                        <Building2 className="h-8 w-8 text-muted-foreground mb-2" />
                        <p className="text-sm text-muted-foreground text-center">
                          No branches available.
                        </p>
                        <p className="text-xs text-muted-foreground text-center mt-1">
                          Please create a branch first before inviting members.
                        </p>
                      </div>
                    ) : (
                      <div className={cn(
                        "max-h-40 overflow-y-auto space-y-1 rounded-md border p-2",
                        branchError && "border-destructive"
                      )}>
                        {availableBranches
                          .filter((b) => !selectedBranches.some((sb) => sb.id === b.id))
                          .map((branch) => (
                            <div
                              key={branch.id}
                              className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted cursor-pointer"
                              onClick={() => handleBranchToggle(branch)}
                            >
                              <Checkbox
                                checked={selectedBranches.some((b) => b.id === branch.id)}
                                onCheckedChange={() => handleBranchToggle(branch)}
                              />
                              <Building2 className="h-4 w-4 text-muted-foreground" />
                              <span className="text-sm">{branch.name}</span>
                              <Badge variant="outline" className="text-xs ml-auto">
                                {branch.type}
                              </Badge>
                            </div>
                          ))}
                        {availableBranches.filter((b) => !selectedBranches.some((sb) => sb.id === b.id)).length === 0 && (
                          <p className="text-sm text-muted-foreground text-center py-2">
                            All branches selected
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Error message */}
                  {branchError && (
                    <p className="text-sm text-destructive flex items-center gap-1">
                      <AlertCircle className="h-4 w-4" />
                      {branchError}
                    </p>
                  )}

                  {/* Help text */}
                  <p className="text-xs text-muted-foreground">
                    Every team member must be assigned to at least one branch. They&apos;ll be added to the selected branches upon accepting the invitation.
                  </p>
                </div>

                {/* Submit */}
                <div className="flex justify-end gap-3 pt-4">
                  <Button type="button" variant="outline" onClick={handleClose}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    loading={createInvitation.isPending}
                    loadingText="Sending invitation..."
                    disabled={createInvitation.isPending || branchesLoading || availableBranches.length === 0}
                  >
                    Send invitation
                  </Button>
                </div>
              </form>
            </motion.div>
          ) : (
            <SuccessState
              key="success"
              email={inviteResult?.email || ""}
              inviteUrl={inviteResult?.url || ""}
              selectedBranches={selectedBranches}
              onClose={handleClose}
              onInviteAnother={handleInviteAnother}
            />
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}

