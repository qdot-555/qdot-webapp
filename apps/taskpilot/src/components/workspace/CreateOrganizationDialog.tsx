"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2,
  Loader2,
  PartyPopper,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/ui/form-error";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fadeInScale, fadeInUp, successPulse, checkmarkPath } from "@/lib/animations";
import { useCreateOrganization } from "@/lib/hooks/useWorkspaces";

// ============================================================================
// Schema
// ============================================================================

const createOrgSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(100),
  organizationCode: z
    .string()
    .min(1, "Organization code is required")
    .max(10, "Organization code must be 10 characters or less")
    .regex(/^[A-Z0-9-]+$/, "Organization code must contain only uppercase letters, numbers, and hyphens")
    .transform((val) => val.toUpperCase()),
  description: z.string().max(500).optional(),
});

type CreateOrgFormData = z.infer<typeof createOrgSchema>;

type Step = "form" | "success";

// ============================================================================
// Success State
// ============================================================================

function SuccessState({
  orgName,
  onGetStarted,
}: {
  orgName: string;
  onGetStarted: (skipSetup: boolean) => void;
}) {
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
        <h3 className="text-lg font-semibold mb-2">Organization Created!</h3>
        <p className="text-muted-foreground mb-4">
          <span className="font-medium text-foreground">{orgName}</span> has been created
          and you&apos;ve been switched to its workspace.
        </p>
        <p className="text-sm text-muted-foreground mb-6">
          Let&apos;s get you set up with a quick guided tour. Here&apos;s what we&apos;ll do:
        </p>

        <div className="space-y-2 mb-6 text-left">
          <div className="flex items-center gap-2 text-sm">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10">
              <span className="text-xs font-medium text-primary">1</span>
            </div>
            <span className="font-medium">Invite your team members</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-muted">
              <span className="text-xs font-medium">2</span>
            </div>
            <span>Set up departments (optional)</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-muted">
              <span className="text-xs font-medium">3</span>
            </div>
            <span>Complete company profile (optional)</span>
          </div>
        </div>
      </motion.div>

      <div className="flex gap-2">
        <Button variant="outline" onClick={() => onGetStarted(true)} className="flex-1">
          Skip Setup
        </Button>
        <Button onClick={() => onGetStarted(false)} className="flex-1">
          Start Setup
        </Button>
      </div>
    </motion.div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

interface CreateOrganizationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function CreateOrganizationDialog({
  open,
  onOpenChange,
}: CreateOrganizationDialogProps) {
  const [step, setStep] = useState<Step>("form");
  const [createdOrgName, setCreatedOrgName] = useState("");
  const [apiError, setApiError] = useState<string | null>(null);

  const router = useRouter();
  const createOrg = useCreateOrganization();

  const form = useForm<CreateOrgFormData>({
    resolver: zodResolver(createOrgSchema),
    defaultValues: {
      name: "",
      organizationCode: "",
      description: "",
    },
  });

  const handleSubmit = async (data: CreateOrgFormData) => {
    // Clear previous error
    setApiError(null);

    try {
      await createOrg.mutateAsync(data);
      setCreatedOrgName(data.name);
      setStep("success");
    } catch (err) {
      // Show error inline in the dialog
      const errorMessage = err instanceof Error ? err.message : "Failed to create organization";
      setApiError(errorMessage);
    }
  };

  const handleClose = () => {
    onOpenChange(false);
    // Reset after animation
    setTimeout(() => {
      setStep("form");
      setCreatedOrgName("");
      setApiError(null);
      form.reset();
    }, 200);
  };

  const handleGetStarted = (skipSetup: boolean) => {
    // Close the dialog
    onOpenChange(false);
    // Navigate to setup wizard or hub based on user choice
    if (skipSetup) {
      router.push("/settings/organization/hub");
    } else {
      router.push("/settings/organization/setup");
    }
    // Reset dialog state after navigation
    setTimeout(() => {
      setStep("form");
      setCreatedOrgName("");
      setApiError(null);
      form.reset();
    }, 200);
  };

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
                  <Building2 className="h-5 w-5" />
                  Create Organization
                </DialogTitle>
                <DialogDescription>
                  Create an organization to collaborate with your team. You can invite members after creation.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4 mt-4">
                {/* API Error Display */}
                <FormError message={apiError} />

                {/* Name Input */}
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

                {/* Organization Code Input */}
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

                {/* Description Input */}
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

                {/* Submit */}
                <div className="flex justify-end gap-3 pt-4">
                  <Button type="button" variant="outline" onClick={handleClose}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createOrg.isPending}>
                    {createOrg.isPending && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    Create Organization
                  </Button>
                </div>
              </form>
            </motion.div>
          ) : (
            <SuccessState
              key="success"
              orgName={createdOrgName}
              onGetStarted={handleGetStarted}
            />
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}

