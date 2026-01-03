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
  Loader2,
  Shield,
  User,
  Eye,
  PartyPopper,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { useCreateInvitation } from "@/lib/hooks/useInvitations";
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
  onClose,
  onInviteAnother,
}: {
  email: string;
  inviteUrl: string;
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
        <p className="text-muted-foreground mb-6">
          We&apos;ve sent an invitation to <span className="font-medium text-foreground">{email}</span>
        </p>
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
}

export default function InviteMemberDialog({
  orgId,
  open,
  onOpenChange,
}: InviteMemberDialogProps) {
  const [step, setStep] = useState<Step>("form");
  const [inviteResult, setInviteResult] = useState<{ email: string; url: string } | null>(null);

  const createInvitation = useCreateInvitation(orgId);

  const form = useForm<InviteFormData>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      email: "",
      role: "member",
    },
  });

  const handleSubmit = async (data: InviteFormData) => {
    try {
      const result = await createInvitation.mutateAsync(data);
      setInviteResult({
        email: data.email,
        url: result.invitation?.invitationUrl || `${window.location.origin}/invite/${result.invitation?.token}`,
      });
      setStep("success");
    } catch {
      // Error handled by mutation
    }
  };

  const handleClose = () => {
    onOpenChange(false);
    // Reset after animation
    setTimeout(() => {
      setStep("form");
      setInviteResult(null);
      form.reset();
    }, 200);
  };

  const handleInviteAnother = () => {
    setStep("form");
    setInviteResult(null);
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

                {/* Submit */}
                <div className="flex justify-end gap-3 pt-4">
                  <Button type="button" variant="outline" onClick={handleClose}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createInvitation.isPending}>
                    {createInvitation.isPending && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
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
              onClose={handleClose}
              onInviteAnother={handleInviteAnother}
            />
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}

