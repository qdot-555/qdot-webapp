"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, ChevronDown, PartyPopper } from "lucide-react";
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
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  DEFAULT_ORG_COUNTRY,
  countryCodeFromName,
  countryOptions,
  isIsoCountryCode,
} from "@/lib/location/iso-countries";
import { useCreateOrganization } from "@/lib/hooks/useWorkspaces";
import { APP_ROUTES } from "@/lib/app-routes";

// ============================================================================
// Schema
// ============================================================================

const createOrgSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(100),
  countryCode: z.string().refine((v): boolean => isIsoCountryCode(v), "Choose a country"),
  description: z.string().max(500).optional(),
});

type CreateOrgFormData = z.infer<typeof createOrgSchema>;

type Step = "form" | "success";

function resetFormState(
  form: ReturnType<typeof useForm<CreateOrgFormData>>,
  setters: {
    setStep: (step: Step) => void;
    setCreatedOrgName: (name: string) => void;
    setApiError: (error: string | null) => void;
    setShowDescription: (show: boolean) => void;
  }
) {
  setters.setStep("form");
  setters.setCreatedOrgName("");
  setters.setApiError(null);
  setters.setShowDescription(false);
  form.reset();
}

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
  const [showDescription, setShowDescription] = useState(false);
  const countries = useMemo(() => countryOptions().map((c) => ({ value: c.code, label: c.name, keywords: [c.code] })), []);

  const router = useRouter();
  const createOrg = useCreateOrganization();

  const form = useForm<CreateOrgFormData>({
    resolver: zodResolver(createOrgSchema),
    defaultValues: {
      name: "",
      countryCode: DEFAULT_ORG_COUNTRY,
      description: "",
    },
  });

  const countryCode = form.watch("countryCode");

  // Start from the country on the owner's profile, unless they already picked one.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/profile", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const fromProfile = countryCodeFromName(data?.profile?.country);
        if (!cancelled && fromProfile && !form.getFieldState("countryCode").isDirty) {
          form.setValue("countryCode", fromProfile);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, form]);

  const handleSubmit = async (data: CreateOrgFormData) => {
    setApiError(null);

    try {
      await createOrg.mutateAsync(data);
      setCreatedOrgName(data.name);
      setStep("success");
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to create organization";
      setApiError(errorMessage);
    }
  };

  const resetDialog = () => {
    resetFormState(form, {
      setStep,
      setCreatedOrgName,
      setApiError,
      setShowDescription,
    });
  };

  const handleClose = () => {
    onOpenChange(false);
    setTimeout(resetDialog, 200);
  };

  const handleGetStarted = (skipSetup: boolean) => {
    onOpenChange(false);
    if (skipSetup) {
      router.push(APP_ROUTES.ORG_SETTINGS_HUB);
    } else {
      router.push(APP_ROUTES.ORG_SETUP);
    }
    setTimeout(resetDialog, 200);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(next) : handleClose())}>
      <DialogContent className="gap-0 sm:max-w-md">
        <AnimatePresence mode="wait">
          {step === "form" ? (
            <motion.div
              key="form"
              variants={fadeInScale}
              initial="hidden"
              animate="visible"
              exit="exit"
            >
              <DialogHeader className="space-y-2 pb-2">
                <DialogTitle className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                    <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                  </span>
                  Create Organization
                </DialogTitle>
                <DialogDescription className="text-sm leading-relaxed">
                  Set up a workspace for your team. You can invite members right after creation.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={form.handleSubmit(handleSubmit)} className="mt-2 space-y-5">
                <FormError message={apiError} />

                <div className="space-y-1.5">
                  <Label htmlFor="name">Organization name</Label>
                  <Input
                    id="name"
                    placeholder="Acme Inc."
                    autoComplete="organization"
                    {...form.register("name")}
                  />
                  {form.formState.errors.name ? (
                    <p className="text-xs text-destructive">
                      {form.formState.errors.name.message}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      The name your team will recognize.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="countryCode">Country</Label>
                  <SearchableSelect
                    id="countryCode"
                    aria-label="Country"
                    value={countryCode}
                    onValueChange={(value) =>
                      form.setValue("countryCode", value, { shouldValidate: true, shouldDirty: true })
                    }
                    options={countries}
                    placeholder="Select country"
                    searchPlaceholder="Search country…"
                    emptyText="No country found"
                    className="h-9 w-full"
                  />
                  {form.formState.errors.countryCode ? (
                    <p className="text-xs text-destructive">
                      {form.formState.errors.countryCode.message}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Your organization code is created from it ({countryCode || "IN"} followed by 13
                      digits). Other organizations can use the code to find you.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  {!showDescription ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowDescription(true)}
                    >
                      <ChevronDown className="mr-1 h-4 w-4" aria-hidden="true" />
                      Add description (optional)
                    </Button>
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="description">Description</Label>
                      <Textarea
                        id="description"
                        placeholder="A brief description of your organization..."
                        rows={3}
                        className="resize-y min-h-[80px]"
                        {...form.register("description")}
                      />
                      {form.formState.errors.description ? (
                        <p className="text-xs text-destructive">
                          {form.formState.errors.description.message}
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 border-t border-border/60 pt-4">
                  <Button type="button" variant="outline" onClick={handleClose}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    loading={createOrg.isPending}
                    loadingText="Creating..."
                  >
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
