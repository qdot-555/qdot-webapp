"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Users,
  GitBranch,
  Building2,
  ArrowRight,
  ArrowLeft,
  PartyPopper,
  Loader2,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { useWorkspaces, useOrganization } from "@/lib/hooks/useWorkspaces";
import { Skeleton } from "@/components/ui/skeleton";
import { fadeInUp, fadeInScale } from "@/lib/animations";
import { Alert, AlertDescription } from "@/components/ui/alert";

// Import existing components we'll reuse
import InviteMemberDialog from "@/app/settings/team/InviteMemberDialog";
import BranchDialog from "@/app/settings/organization-structure/BranchDialog";
import { useBranches } from "@/lib/hooks/useBranches";

// ============================================================================
// Types
// ============================================================================

type WizardStep = "welcome" | "structure" | "team" | "profile" | "complete";

interface StepConfig {
  id: WizardStep;
  title: string;
  description: string;
  icon: React.ElementType;
  optional: boolean;
}

// ============================================================================
// Step Configuration
// IMPORTANT: Structure must come before Team because branch assignment is required
// when inviting team members. Users cannot invite members without branches.
// ============================================================================

const STEPS: StepConfig[] = [
  {
    id: "welcome",
    title: "Welcome",
    description: "Get started with your organization",
    icon: PartyPopper,
    optional: false,
  },
  {
    id: "structure",
    title: "Organization Structure",
    description: "Set up departments or offices (Required)",
    icon: GitBranch,
    optional: false, // Changed from true - structure is now mandatory
  },
  {
    id: "team",
    title: "Invite Team",
    description: "Add your first team members",
    icon: Users,
    optional: true, // Changed from false - team invites are now optional
  },
  {
    id: "profile",
    title: "Company Profile",
    description: "Add business details",
    icon: Building2,
    optional: true,
  },
  {
    id: "complete",
    title: "Complete",
    description: "You're all set!",
    icon: CheckCircle2,
    optional: false,
  },
];

// ============================================================================
// Progress Indicator
// ============================================================================

function WizardProgress({ currentStep }: { currentStep: WizardStep }) {
  const currentIndex = STEPS.findIndex((s) => s.id === currentStep);
  const progress = ((currentIndex + 1) / STEPS.length) * 100;

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium">
          Step {currentIndex + 1} of {STEPS.length}
        </span>
        <span className="text-sm text-muted-foreground">{Math.round(progress)}% Complete</span>
      </div>
      <Progress value={progress} className="h-2" />
      
      {/* Step indicators */}
      <div className="flex items-center justify-between mt-4">
        {STEPS.map((step, index) => {
          const Icon = step.icon;
          const isActive = step.id === currentStep;
          const isCompleted = index < currentIndex;
          
          return (
            <div key={step.id} className="flex flex-col items-center gap-2 flex-1">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition-colors ${
                  isCompleted
                    ? "bg-primary border-primary text-primary-foreground"
                    : isActive
                    ? "border-primary text-primary"
                    : "border-muted text-muted-foreground"
                }`}
              >
                {isCompleted ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : (
                  <Icon className="h-5 w-5" />
                )}
              </div>
              <div className="text-center hidden sm:block">
                <div className={`text-xs font-medium ${isActive ? "text-foreground" : "text-muted-foreground"}`}>
                  {step.title}
                </div>
                {step.optional && (
                  <div className="text-xs text-muted-foreground">Optional</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// Welcome Step
// ============================================================================

function WelcomeStep({ orgName, onNext }: { orgName: string; onNext: () => void }) {
  return (
    <motion.div
      variants={fadeInScale}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="text-center py-8"
    >
      <div className="mb-6 flex justify-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
          <PartyPopper className="h-10 w-10 text-primary" />
        </div>
      </div>
      
      <h2 className="text-2xl font-bold mb-2">Welcome to {orgName}!</h2>
      <p className="text-muted-foreground mb-8 max-w-md mx-auto">
        Your organization has been created successfully. Let&apos;s get you set up with a quick guided tour.
        This will only take a few minutes.
      </p>

      <div className="space-y-3 mb-8 max-w-md mx-auto text-left">
        <div className="flex items-start gap-3 p-3 rounded-lg border bg-card">
          <GitBranch className="h-5 w-5 text-primary mt-0.5" />
          <div>
            <div className="font-medium text-sm">Set Up Structure</div>
            <div className="text-xs text-muted-foreground">Create departments or offices (Required)</div>
          </div>
        </div>
        <div className="flex items-start gap-3 p-3 rounded-lg border bg-card">
          <Users className="h-5 w-5 text-muted-foreground mt-0.5" />
          <div>
            <div className="font-medium text-sm">Invite Your Team <span className="text-xs text-muted-foreground">(Optional)</span></div>
            <div className="text-xs text-muted-foreground">Add members to start collaborating</div>
          </div>
        </div>
        <div className="flex items-start gap-3 p-3 rounded-lg border bg-card">
          <Building2 className="h-5 w-5 text-muted-foreground mt-0.5" />
          <div>
            <div className="font-medium text-sm">Company Details <span className="text-xs text-muted-foreground">(Optional)</span></div>
            <div className="text-xs text-muted-foreground">Add business information</div>
          </div>
        </div>
      </div>

      <Button onClick={onNext} size="lg">
        Get Started
        <ArrowRight className="ml-2 h-4 w-4" />
      </Button>
    </motion.div>
  );
}

// ============================================================================
// Team Invitation Step (OPTIONAL)
// ============================================================================

function TeamStep({
  orgId,
  onNext,
  onBack,
}: {
  orgId: string;
  onNext: () => void;
  onBack: () => void;
}) {
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [invitedCount, setInvitedCount] = useState(0);

  const handleInviteSuccess = () => {
    setInvitedCount((prev) => prev + 1);
  };

  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="space-y-6"
    >
      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold mb-2">Invite Your Team</h2>
        <p className="text-muted-foreground">
          Add team members to start collaborating. This step is optional - you can always invite people later.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Team Members
          </CardTitle>
          <CardDescription>
            Send email invitations to your team members
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {invitedCount > 0 && (
            <Alert>
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <AlertDescription>
                You&apos;ve invited {invitedCount} team {invitedCount === 1 ? "member" : "members"}!
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col items-center gap-4 py-8">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
              <Users className="h-8 w-8 text-primary" />
            </div>
            <div className="text-center">
              <p className="font-medium mb-1">Ready to invite your team?</p>
              <p className="text-sm text-muted-foreground">
                Click below to send invitation emails
              </p>
            </div>
            <Button onClick={() => setShowInviteDialog(true)}>
              <Users className="mr-2 h-4 w-4" />
              Invite Team Member
            </Button>
            <Button
              variant="link"
              onClick={() => {
                window.location.href = "/settings/team?tab=invitations&from=wizard&returnStep=team";
              }}
            >
              <ExternalLink className="mr-1 h-3 w-3" />
              Or manage in full settings page
            </Button>
          </div>

          <div className="flex justify-between pt-4 border-t">
            <Button variant="outline" onClick={onBack}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onNext}>
                Skip for Now
              </Button>
              <Button onClick={onNext}>
                {invitedCount > 0 ? "Continue" : "Skip to Next Step"}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <InviteMemberDialog
        orgId={orgId}
        open={showInviteDialog}
        onOpenChange={setShowInviteDialog}
        onSuccess={handleInviteSuccess}
      />
    </motion.div>
  );
}

// ============================================================================
// Structure Setup Step (MANDATORY)
// ============================================================================

function StructureStep({
  orgId,
  onNext,
  onBack,
}: {
  orgId: string;
  onNext: () => void;
  onBack: () => void;
}) {
  const [showBranchDialog, setShowBranchDialog] = useState(false);
  const { data: branchesData, isLoading: branchesLoading } = useBranches(orgId);
  const branches = branchesData?.branches || [];
  const hasBranches = branches.length > 0;

  const handleBranchSuccess = () => {
    // Refresh will happen automatically via the hook
  };

  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="space-y-6"
    >
      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold mb-2">Organization Structure</h2>
        <p className="text-muted-foreground">
          Create at least one department, office, or team. This is required because team members must be assigned to a branch when invited.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GitBranch className="h-5 w-5" />
            Structure Setup
            <Badge variant="destructive" className="ml-2">Required</Badge>
          </CardTitle>
          <CardDescription>
            Define your organizational hierarchy - at least one branch is required
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {branchesLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : hasBranches ? (
            <Alert>
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <AlertDescription>
                Great! You&apos;ve created {branches.length} {branches.length === 1 ? "branch" : "branches"}.
                You can now proceed to invite team members.
              </AlertDescription>
            </Alert>
          ) : (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                You must create at least one branch before proceeding. Team members need to be assigned to a branch when invited.
              </AlertDescription>
            </Alert>
          )}

          {hasBranches && (
            <div className="space-y-2">
              <Label className="text-sm font-medium">Created Branches</Label>
              <div className="space-y-2">
                {branches.map((branch) => (
                  <div
                    key={branch.id}
                    className="flex items-center gap-2 rounded-md border p-2 bg-muted/50"
                  >
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">{branch.name}</span>
                    <Badge variant="outline" className="text-xs ml-auto">
                      {branch.type}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col items-center gap-4 py-8">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
              <GitBranch className="h-8 w-8 text-primary" />
            </div>
            <div className="text-center">
              <p className="font-medium mb-1">
                {hasBranches ? "Add more branches" : "Create your first branch"}
              </p>
              <p className="text-sm text-muted-foreground">
                {hasBranches
                  ? "You can add more departments, offices, or teams"
                  : "Create at least one department, office, or team to continue"}
              </p>
            </div>
            <Button onClick={() => setShowBranchDialog(true)}>
              <GitBranch className="mr-2 h-4 w-4" />
              {hasBranches ? "Add Another Branch" : "Create First Branch"}
            </Button>
            <Button
              variant="link"
              onClick={() => {
                // Open in same tab with return parameter so user can come back
                window.location.href = "/settings/organization-structure?from=wizard&returnStep=structure";
              }}
            >
              <ExternalLink className="mr-1 h-3 w-3" />
              Or manage in full settings page
            </Button>
          </div>

          <div className="flex justify-between pt-4 border-t">
            <Button variant="outline" onClick={onBack}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
            <Button onClick={onNext} disabled={!hasBranches}>
              Continue
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <BranchDialog
        orgId={orgId}
        open={showBranchDialog}
        onOpenChange={setShowBranchDialog}
        onSuccess={handleBranchSuccess}
      />
    </motion.div>
  );
}

// ============================================================================
// Profile Step
// ============================================================================

function ProfileStep({
  onNext,
  onSkip,
  onBack,
}: {
  onNext: () => void;
  onSkip: () => void;
  onBack: () => void;
}) {
  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="space-y-6"
    >
      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold mb-2">Company Profile</h2>
        <p className="text-muted-foreground">
          Add your company details like business registration, addresses, and contact information.
          This step is optional and can be completed later.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5" />
            Business Details
          </CardTitle>
          <CardDescription>
            Complete your company profile with business information
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col items-center gap-4 py-8">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
              <Building2 className="h-8 w-8 text-primary" />
            </div>
            <div className="text-center">
              <p className="font-medium mb-1">Complete your company profile</p>
              <p className="text-sm text-muted-foreground">
                Add business details, GST, addresses, and more
              </p>
            </div>
            <Button
              onClick={() => {
                window.location.href = "/settings/organization?from=wizard&returnStep=profile";
              }}
            >
              <Building2 className="mr-2 h-4 w-4" />
              Open Company Profile
            </Button>
            <p className="text-xs text-muted-foreground">
              You can return to the wizard after completing your profile
            </p>
          </div>

          <div className="flex justify-between pt-4 border-t">
            <Button variant="outline" onClick={onBack}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onSkip}>
                Skip
              </Button>
              <Button onClick={onNext}>
                Complete Setup
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ============================================================================
// Completion Step
// ============================================================================

function CompleteStep({ orgName }: { orgName: string }) {
  const router = useRouter();

  return (
    <motion.div
      variants={fadeInScale}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="text-center py-8"
    >
      <div className="mb-6 flex justify-center">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 15 }}
          className="flex h-20 w-20 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30"
        >
          <CheckCircle2 className="h-10 w-10 text-green-600 dark:text-green-400" />
        </motion.div>
      </div>

      <h2 className="text-2xl font-bold mb-2">You&apos;re All Set!</h2>
      <p className="text-muted-foreground mb-8 max-w-md mx-auto">
        {orgName} is ready to use. You can now start creating boards, managing tasks, and
        collaborating with your team.
      </p>

      <div className="space-y-3 mb-8 max-w-md mx-auto">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">What&apos;s Next?</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-left">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5" />
              <div>
                <div className="font-medium text-sm">Create Your First Board</div>
                <div className="text-xs text-muted-foreground">
                  Start organizing tasks with Kanban boards
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5" />
              <div>
                <div className="font-medium text-sm">Wait for Team Members</div>
                <div className="text-xs text-muted-foreground">
                  Invited members will receive email notifications
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5" />
              <div>
                <div className="font-medium text-sm">Explore Settings</div>
                <div className="text-xs text-muted-foreground">
                  Customize your organization anytime
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex gap-3 justify-center">
        <Button variant="outline" onClick={() => router.push("/settings/organization/hub")}>
          Organization Settings
        </Button>
        <Button onClick={() => router.push("/dashboard")}>
          Go to Dashboard
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </motion.div>
  );
}

// ============================================================================
// Main Wizard Component
// ============================================================================

// Valid step values for URL parameter
const VALID_STEPS: WizardStep[] = ["welcome", "structure", "team", "profile", "complete"];

export default function OrganizationSetupWizard() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data, isLoading } = useWorkspaces();

  // Get step from URL or default to "welcome"
  const stepFromUrl = searchParams.get("step") as WizardStep | null;
  const initialStep = stepFromUrl && VALID_STEPS.includes(stepFromUrl) ? stepFromUrl : "welcome";
  const [currentStep, setCurrentStep] = useState<WizardStep>(initialStep);

  const workspaces = data?.workspaces || [];
  const activeWorkspace = workspaces.find((w) => w.id === data?.activeWorkspaceId);
  const isOrgWorkspace = activeWorkspace?.type === "organization";
  const orgId = activeWorkspace?.orgId;

  // Update URL when step changes (for bookmarking and returning from external pages)
  const updateStepInUrl = useCallback((step: WizardStep) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("step", step);
    router.replace(`/settings/organization/setup?${params.toString()}`, { scroll: false });
  }, [router, searchParams]);

  // Sync step from URL on mount and when URL changes
  useEffect(() => {
    if (stepFromUrl && VALID_STEPS.includes(stepFromUrl) && stepFromUrl !== currentStep) {
      setCurrentStep(stepFromUrl);
    }
  }, [stepFromUrl, currentStep]);

  // Redirect if not in organization workspace
  useEffect(() => {
    if (!isLoading && !isOrgWorkspace) {
      router.push("/settings/organization/hub");
    }
  }, [isLoading, isOrgWorkspace, router]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isOrgWorkspace || !orgId) {
    return null;
  }

  const handleNext = () => {
    const currentIndex = STEPS.findIndex((s) => s.id === currentStep);
    if (currentIndex < STEPS.length - 1) {
      const nextStep = STEPS[currentIndex + 1].id;
      setCurrentStep(nextStep);
      updateStepInUrl(nextStep);
    }
  };

  const handleBack = () => {
    const currentIndex = STEPS.findIndex((s) => s.id === currentStep);
    if (currentIndex > 0) {
      const prevStep = STEPS[currentIndex - 1].id;
      setCurrentStep(prevStep);
      updateStepInUrl(prevStep);
    }
  };

  const handleSkip = () => {
    handleNext();
  };

  return (
    <div className="max-w-3xl mx-auto">
      {currentStep !== "welcome" && currentStep !== "complete" && (
        <WizardProgress currentStep={currentStep} />
      )}

      <AnimatePresence mode="wait">
        {currentStep === "welcome" && (
          <WelcomeStep
            key="welcome"
            orgName={activeWorkspace?.name || "Your Organization"}
            onNext={handleNext}
          />
        )}

        {currentStep === "structure" && (
          <StructureStep
            key="structure"
            orgId={orgId}
            onNext={handleNext}
            onBack={handleBack}
          />
        )}

        {currentStep === "team" && (
          <TeamStep
            key="team"
            orgId={orgId}
            onNext={handleNext}
            onBack={handleBack}
          />
        )}

        {currentStep === "profile" && (
          <ProfileStep
            key="profile"
            onNext={handleNext}
            onSkip={handleSkip}
            onBack={handleBack}
          />
        )}

        {currentStep === "complete" && (
          <CompleteStep
            key="complete"
            orgName={activeWorkspace?.name || "Your Organization"}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

