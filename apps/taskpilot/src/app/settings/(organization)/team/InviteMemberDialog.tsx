"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Mail,
  UserPlus,
  Shield,
  User,
  Eye,
  Building2,
  X,
  AlertCircle,
  Star,
} from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { FormError } from "@/components/ui/form-error";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { fadeInScale, fadeInUp, successPulse, checkmarkPath } from "@/lib/animations";
import { useCreateInvitation, type BranchAssignmentInput } from "@/lib/hooks/useInvitations";
import { useBranches, type Branch } from "@/lib/hooks/useBranches";
import { toast } from "sonner";
import {
  CopyLinkField,
  TeamDialogBody,
  TeamDialogFooter,
  TeamDialogHeader,
  teamDialogContentClass,
} from "./team-ui";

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

const roleInfo = {
  admin: {
    icon: Shield,
    label: "Admin",
    description: "Manage members and settings",
    color: "text-blue-500",
  },
  member: {
    icon: User,
    label: "Member",
    description: "Create and edit content",
    color: "text-green-500",
  },
  viewer: {
    icon: Eye,
    label: "Viewer",
    description: "View only",
    color: "text-muted-foreground",
  },
};

function SuccessState({
  email,
  inviteUrl,
  role,
  selectedBranches,
  onClose,
  onInviteAnother,
}: {
  email: string;
  inviteUrl: string;
  role: InviteFormData["role"];
  selectedBranches: SelectedBranch[];
  onClose: () => void;
  onInviteAnother: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const roleLabel = roleInfo[role].label;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    toast.success("Invite link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col">
      <div className="flex flex-col items-center px-6 pb-2 pt-8 text-center">
        <motion.div
          variants={successPulse}
          initial="hidden"
          animate="visible"
          className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30"
        >
          <motion.svg
            viewBox="0 0 24 24"
            className="h-7 w-7 text-green-600 dark:text-green-400"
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
        <motion.div variants={fadeInUp} initial="hidden" animate="visible" className="space-y-2">
          <h3 className="text-lg font-semibold tracking-tight">Invitation sent</h3>
          <p className="text-sm text-muted-foreground">
            We emailed <span className="font-medium text-foreground">{email}</span>
            {" "}as <span className="font-medium text-foreground">{roleLabel}</span>.
            If they already have an account, they&apos;ll also see it in the app.
          </p>
          {selectedBranches.length > 0 ? (
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {selectedBranches.map((branch) => (
                <Badge key={branch.id} variant="secondary" className="text-xs font-normal">
                  {branch.name}
                  {branch.isPrimary ? (
                    <Star className="ml-1 h-3 w-3 text-primary" aria-label="Primary branch" />
                  ) : null}
                </Badge>
              ))}
            </div>
          ) : null}
        </motion.div>
      </div>
      <div className="space-y-4 px-6 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">
            Share this link if the email is delayed
          </p>
          <CopyLinkField value={inviteUrl} onCopy={handleCopy} copied={copied} copyLabel="Copy link" />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onInviteAnother}>
            Invite another
          </Button>
          <Button className="flex-1" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}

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
  const [inviteResult, setInviteResult] = useState<{
    email: string;
    url: string;
    role: InviteFormData["role"];
  } | null>(null);
  const [selectedBranches, setSelectedBranches] = useState<SelectedBranch[]>([]);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const createInvitation = useCreateInvitation(orgId);
  const { data: branchesData, isLoading: branchesLoading } = useBranches(orgId);
  const availableBranches = branchesData?.branches || [];

  const form = useForm<InviteFormData>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", role: "member" },
  });

  useEffect(() => {
    if (!open) return;
    if (availableBranches.length === 1) {
      const only = availableBranches[0];
      setSelectedBranches((prev) =>
        prev.length === 0
          ? [{ id: only.id, name: only.name, role: "branch_member", isPrimary: true }]
          : prev
      );
    }
  }, [open, availableBranches.length, availableBranches[0]?.id]);

  const handleBranchToggle = (branch: Branch) => {
    setSelectedBranches((prev) => {
      const existing = prev.find((b) => b.id === branch.id);
      if (existing) {
        const filtered = prev.filter((b) => b.id !== branch.id);
        if (filtered.length > 0 && !filtered.some((b) => b.isPrimary)) {
          filtered[0].isPrimary = true;
        }
        return filtered;
      }
      setBranchError(null);
      return [
        ...prev,
        {
          id: branch.id,
          name: branch.name,
          role: "branch_member" as const,
          isPrimary: prev.length === 0,
        },
      ];
    });
  };

  const handleBranchRoleChange = (
    branchId: string,
    role: "branch_admin" | "branch_member"
  ) => {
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
      if (filtered.length > 0 && !filtered.some((b) => b.isPrimary)) {
        filtered[0].isPrimary = true;
      }
      return filtered;
    });
  };

  const resetForm = () => {
    setStep("form");
    setInviteResult(null);
    setSelectedBranches(
      availableBranches.length === 1
        ? [
            {
              id: availableBranches[0].id,
              name: availableBranches[0].name,
              role: "branch_member",
              isPrimary: true,
            },
          ]
        : []
    );
    setBranchError(null);
    setApiError(null);
    form.reset();
  };

  const handleClose = () => {
    onOpenChange(false);
    setTimeout(resetForm, 200);
  };

  const handleSubmit = async (data: InviteFormData) => {
    setApiError(null);
    if (selectedBranches.length === 0) {
      setBranchError("Select at least one branch");
      return;
    }

    try {
      const branchAssignments: BranchAssignmentInput[] = selectedBranches.map((b) => ({
        branchId: b.id,
        role: b.role,
        isPrimary: b.isPrimary,
      }));

      const result = await createInvitation.mutateAsync({ ...data, branches: branchAssignments });
      const token = result.invitation?.token as string | undefined;
      const inviteUrl = token
        ? `${window.location.origin}/invite/${token}`
        : (result.invitation?.invitationUrl as string | undefined);
      if (!inviteUrl) {
        throw new Error("Invitation created but invite link is unavailable");
      }
      setInviteResult({
        email: data.email,
        url: inviteUrl,
        role: data.role,
      });
      setStep("success");
      onSuccess?.();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Failed to send invitation");
    }
  };

  const selectedRole = form.watch("role");
  const unselectedBranches = availableBranches.filter(
    (b) => !selectedBranches.some((sb) => sb.id === b.id)
  );

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(next) : handleClose())}>
      <DialogContent className={cn(teamDialogContentClass, "sm:max-w-lg")}>
        <AnimatePresence mode="wait">
          {step === "form" ? (
            <motion.div
              key="form"
              variants={fadeInScale}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex min-h-0 flex-1 flex-col"
            >
              <TeamDialogHeader
                icon={UserPlus}
                title="Invite team member"
                description="Send an email invite with organization role and branch access."
              />

              <TeamDialogBody className="space-y-6 py-5">
                <form
                  id="invite-member-form"
                  onSubmit={form.handleSubmit(handleSubmit)}
                  className="space-y-6"
                >
                  <FormError message={apiError} />

                  <div className="space-y-2">
                    <Label htmlFor="email">Email address</Label>
                    <div className="relative">
                      <Mail
                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        id="email"
                        type="email"
                        placeholder="colleague@company.com"
                        className="h-10 pl-9"
                        autoFocus
                        {...form.register("email")}
                      />
                    </div>
                    {form.formState.errors.email ? (
                      <p className="text-xs text-destructive">
                        {form.formState.errors.email.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2.5">
                    <Label>Organization role</Label>
                    <div className="grid grid-cols-3 gap-2">
                      {(Object.entries(roleInfo) as [InviteFormData["role"], (typeof roleInfo)["admin"]][]).map(
                        ([value, info]) => {
                          const Icon = info.icon;
                          const selected = selectedRole === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() =>
                                form.setValue("role", value, { shouldDirty: true })
                              }
                              className={cn(
                                "flex flex-col items-center rounded-xl border px-2 py-3 text-center transition-all",
                                selected
                                  ? "border-primary/50 bg-primary/5 shadow-sm"
                                  : "border-border/60 bg-background hover:border-border hover:bg-muted/30"
                              )}
                            >
                              <Icon
                                className={cn("h-4 w-4", info.color)}
                                aria-hidden="true"
                              />
                              <span className="mt-1.5 text-sm font-medium">{info.label}</span>
                              <span
                                className={cn(
                                  "mt-0.5 text-[11px] leading-tight text-muted-foreground",
                                  !selected && "line-clamp-1"
                                )}
                              >
                                {info.description}
                              </span>
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="flex items-center gap-1">
                        Branches
                        <span className="text-destructive">*</span>
                      </Label>
                      {selectedBranches.length > 0 ? (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {selectedBranches.length} selected
                        </span>
                      ) : null}
                    </div>

                    <div
                      className={cn(
                        "overflow-hidden rounded-xl border bg-muted/20",
                        branchError && "border-destructive"
                      )}
                    >
                      {branchesLoading ? (
                        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                          <LoadingSpinner size="sm" />
                          Loading branches…
                        </div>
                      ) : availableBranches.length === 0 ? (
                        <div className="space-y-3 px-4 py-8 text-center">
                          <Building2
                            className="mx-auto h-8 w-8 text-muted-foreground/70"
                            aria-hidden="true"
                          />
                          <p className="text-sm text-muted-foreground">
                            Create a branch before inviting members.
                          </p>
                          <Button type="button" variant="outline" size="sm" asChild>
                            <Link
                              href="/settings/organization-structure"
                              onClick={handleClose}
                            >
                              Set up branches
                            </Link>
                          </Button>
                        </div>
                      ) : (
                        <>
                          {selectedBranches.length > 0 ? (
                            <ul className="divide-y divide-border/60">
                              {selectedBranches.map((branch) => (
                                <li
                                  key={branch.id}
                                  className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:flex-nowrap"
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-2">
                                    <span className="truncate text-sm font-medium">
                                      {branch.name}
                                    </span>
                                    {branch.isPrimary ? (
                                      <Badge
                                        variant="secondary"
                                        className="h-5 shrink-0 gap-0.5 px-1.5 text-[10px] font-normal"
                                      >
                                        <Star className="h-2.5 w-2.5" />
                                        Primary
                                      </Badge>
                                    ) : selectedBranches.length > 1 ? (
                                      <button
                                        type="button"
                                        className="shrink-0 text-[11px] text-primary hover:underline"
                                        onClick={() => handlePrimaryChange(branch.id)}
                                      >
                                        Make primary
                                      </button>
                                    ) : null}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <Select
                                      value={branch.role}
                                      onValueChange={(v) =>
                                        handleBranchRoleChange(
                                          branch.id,
                                          v as "branch_admin" | "branch_member"
                                        )
                                      }
                                    >
                                      <SelectTrigger className="h-8 w-[7.5rem] text-xs">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="branch_member">Member</SelectItem>
                                        <SelectItem value="branch_admin">Admin</SelectItem>
                                      </SelectContent>
                                    </Select>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                      aria-label={`Remove ${branch.name}`}
                                      onClick={() => removeBranch(branch.id)}
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          ) : null}

                          {selectedBranches.length > 0 && unselectedBranches.length > 0 ? (
                            <Separator />
                          ) : null}

                          {unselectedBranches.length > 0 ? (
                            <div className="max-h-36 space-y-0.5 overflow-y-auto p-2">
                              {unselectedBranches.map((branch) => (
                                <label
                                  key={branch.id}
                                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-background/80"
                                >
                                  <Checkbox
                                    checked={false}
                                    onCheckedChange={() => handleBranchToggle(branch)}
                                  />
                                  <span className="text-sm">{branch.name}</span>
                                </label>
                              ))}
                            </div>
                          ) : selectedBranches.length > 0 &&
                            unselectedBranches.length === 0 ? (
                            <p className="border-t border-border/60 px-3 py-2 text-center text-xs text-muted-foreground">
                              All branches assigned
                            </p>
                          ) : (
                            <div className="max-h-36 space-y-0.5 overflow-y-auto p-2">
                              {availableBranches.map((branch) => (
                                <label
                                  key={branch.id}
                                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-background/80"
                                >
                                  <Checkbox
                                    checked={selectedBranches.some((b) => b.id === branch.id)}
                                    onCheckedChange={() => handleBranchToggle(branch)}
                                  />
                                  <span className="text-sm">{branch.name}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {branchError ? (
                      <p className="flex items-center gap-1.5 text-xs text-destructive">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        {branchError}
                      </p>
                    ) : null}
                  </div>
                </form>
              </TeamDialogBody>

              <TeamDialogFooter>
                <Button type="button" variant="outline" onClick={handleClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="invite-member-form"
                  loading={createInvitation.isPending}
                  loadingText="Sending…"
                  disabled={
                    createInvitation.isPending ||
                    branchesLoading ||
                    availableBranches.length === 0
                  }
                >
                  Send invitation
                </Button>
              </TeamDialogFooter>
            </motion.div>
          ) : (
            <motion.div
              key="success"
              variants={fadeInScale}
              initial="hidden"
              animate="visible"
            >
              <SuccessState
                email={inviteResult?.email || ""}
                inviteUrl={inviteResult?.url || ""}
                role={inviteResult?.role || "member"}
                selectedBranches={selectedBranches}
                onClose={handleClose}
                onInviteAnother={() => {
                  setStep("form");
                  setInviteResult(null);
                  setBranchError(null);
                  setApiError(null);
                  form.reset({ email: "", role: "member" });
                  setSelectedBranches(
                    availableBranches.length === 1
                      ? [
                          {
                            id: availableBranches[0].id,
                            name: availableBranches[0].name,
                            role: "branch_member",
                            isPrimary: true,
                          },
                        ]
                      : []
                  );
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}
