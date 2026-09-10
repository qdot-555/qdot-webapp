"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import {
  Building2,
  Users,
  GitBranch,
  CheckCircle2,
  Circle,
  ArrowRight,
  Settings,
  AlertCircle,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useWorkspaces, useOrganization } from "@/lib/hooks/useWorkspaces";
import { Skeleton } from "@/components/ui/skeleton";
import { fadeInUp, staggerContainer, staggerItem } from "@/lib/animations";
import CreateOrganizationDialog from "@/components/workspace/CreateOrganizationDialog";

// ============================================================================
// Setup Progress Component
// ============================================================================

interface SetupTask {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  href: string;
  icon: React.ElementType;
  priority: "critical" | "important" | "optional";
}

function SetupProgress({ orgId }: { orgId: string }) {
  const { data, isLoading } = useOrganization(orgId);
  const router = useRouter();

  if (isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  const org = data?.organization;
  if (!org) return null;

  const tasks: SetupTask[] = [
    {
      id: "structure",
      title: "Set Up Organization Structure",
      description: "Create departments, offices, or teams (Required)",
      completed: org.hasCreatedBranches || false,
      href: "/settings/organization-structure",
      icon: GitBranch,
      priority: "critical", // Changed from "important" - structure is now mandatory
    },
    {
      id: "team",
      title: "Invite Team Members",
      description: "Add your first team member to start collaborating",
      completed: org.hasInvitedMembers || false,
      href: "/settings/team",
      icon: Users,
      priority: "important", // Changed from "critical" - team invites are now optional
    },
    {
      id: "profile",
      title: "Complete Company Profile",
      description: "Add business details, addresses, and contact information",
      completed: org.hasCompletedProfile || false,
      href: "/settings/organization",
      icon: Building2,
      priority: "optional",
    },
  ];

  const completedTasks = tasks.filter((t) => t.completed).length;
  const progress = (completedTasks / tasks.length) * 100;
  const isSetupComplete = org.setupComplete || completedTasks === tasks.length;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              {isSetupComplete ? (
                <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
              ) : (
                <Settings className="h-5 w-5" />
              )}
              Organization Setup
            </CardTitle>
            <CardDescription>
              {isSetupComplete
                ? "Your organization is fully configured"
                : "Complete these steps to get the most out of your organization"}
            </CardDescription>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold">{completedTasks}/{tasks.length}</div>
            <div className="text-xs text-muted-foreground">Completed</div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Progress</span>
            <span className="font-medium">{Math.round(progress)}%</span>
          </div>
          <Progress value={progress} className="h-2" />
        </div>

        <div className="space-y-3">
          {tasks.map((task) => {
            const Icon = task.icon;
            const priorityColors = {
              critical: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
              important: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
              optional: "bg-muted text-muted-foreground",
            };

            return (
              <motion.div
                key={task.id}
                variants={staggerItem}
                className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors cursor-pointer"
                onClick={() => router.push(task.href)}
              >
                <div className="flex-shrink-0 mt-0.5">
                  {task.completed ? (
                    <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
                  ) : (
                    <Circle className="h-5 w-5 text-muted-foreground" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    <h4 className="font-medium text-sm">{task.title}</h4>
                    {!task.completed && task.priority === "critical" && (
                      <Badge variant="outline" className={priorityColors[task.priority]}>
                        Recommended
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{task.description}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground flex-shrink-0 mt-1" />
              </motion.div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Quick Access Cards
// ============================================================================

interface QuickAccessCard {
  title: string;
  description: string;
  icon: React.ElementType;
  href: string;
  badge?: string;
}

function QuickAccessSection() {
  const router = useRouter();

  const cards: QuickAccessCard[] = [
    {
      title: "Team Management",
      description: "Invite members, manage roles, and configure permissions",
      icon: Users,
      href: "/settings/team",
      badge: "Most Used",
    },
    {
      title: "Organization Structure",
      description: "Create and manage departments, offices, and teams",
      icon: GitBranch,
      href: "/settings/organization-structure",
    },
    {
      title: "Company Profile",
      description: "Business details, addresses, and contact information",
      icon: Building2,
      href: "/settings/organization",
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <motion.div key={card.title} variants={staggerItem}>
            <Card
              className="cursor-pointer hover:shadow-md transition-all hover:border-primary/50"
              onClick={() => router.push(card.href)}
            >
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                    <Icon className="h-5 w-5 text-primary" />
                  </div>
                  {card.badge && (
                    <Badge variant="secondary" className="text-xs">
                      {card.badge}
                    </Badge>
                  )}
                </div>
                <CardTitle className="text-lg">{card.title}</CardTitle>
                <CardDescription className="text-sm">{card.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="ghost" size="sm" className="w-full justify-between">
                  Manage
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          </motion.div>
        );
      })}
    </div>
  );
}

// ============================================================================
// Empty States
// ============================================================================

function NoOrganization({ onCreateOrg }: { onCreateOrg: () => void }) {
  return (
    <motion.div variants={fadeInUp} initial="hidden" animate="visible">
      <Alert>
        <AlertCircle className="h-4 w-4" />
        <AlertDescription className="flex items-center justify-between">
          <span>You haven&apos;t created an organization yet.</span>
          <Button size="sm" onClick={onCreateOrg}>
            Create Organization
          </Button>
        </AlertDescription>
      </Alert>
    </motion.div>
  );
}

function PersonalWorkspaceMessage({
  onCreateOrg,
  hasOrganization,
}: {
  onCreateOrg: () => void;
  hasOrganization: boolean;
}) {
  return (
    <motion.div variants={fadeInUp} initial="hidden" animate="visible">
      <Alert>
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          {hasOrganization ? (
            <div className="flex items-center justify-between">
              <span>Switch to your organization workspace to manage organization settings.</span>
              <Button size="sm" variant="outline" asChild>
                <a href="/dashboard">Switch Workspace</a>
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <span>You&apos;re in a personal workspace. Create an organization to collaborate with your team.</span>
              <Button size="sm" onClick={onCreateOrg}>
                Create Organization
              </Button>
            </div>
          )}
        </AlertDescription>
      </Alert>
    </motion.div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export default function OrganizationHub() {
  const [showCreateOrgDialog, setShowCreateOrgDialog] = useState(false);
  const { data, isLoading } = useWorkspaces();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-64 w-full" />
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </div>
    );
  }

  const workspaces = data?.workspaces || [];
  const activeWorkspace = workspaces.find((w) => w.id === data?.activeWorkspaceId);
  const hasOrganization = workspaces.some((w) => w.type === "organization");
  const isOrgWorkspace = activeWorkspace?.type === "organization";
  const orgId = activeWorkspace?.orgId;

  // No organization exists
  if (!hasOrganization) {
    return (
      <>
        <NoOrganization onCreateOrg={() => setShowCreateOrgDialog(true)} />
        <CreateOrganizationDialog
          open={showCreateOrgDialog}
          onOpenChange={setShowCreateOrgDialog}
        />
      </>
    );
  }

  // Personal workspace is active
  if (!isOrgWorkspace || !orgId) {
    return (
      <>
        <PersonalWorkspaceMessage
          onCreateOrg={() => setShowCreateOrgDialog(true)}
          hasOrganization={hasOrganization}
        />
        <CreateOrganizationDialog
          open={showCreateOrgDialog}
          onOpenChange={setShowCreateOrgDialog}
        />
      </>
    );
  }

  // Organization workspace is active - show hub
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-6"
    >
      <SetupProgress orgId={orgId} />
      <QuickAccessSection />
    </motion.div>
  );
}

