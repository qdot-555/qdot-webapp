"use client";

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
  UserPlus,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { useOrganization } from "@/lib/hooks/useWorkspaces";
import { useOrganizationSettingsScope } from "@/components/settings/OrganizationSettingsScope";
import { Skeleton } from "@/components/ui/skeleton";
import { fadeInUp, staggerContainer, staggerItem } from "@/lib/animations";
import { APP_ROUTES } from "@/lib/app-routes";

interface SetupTask {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  href: string;
  icon: React.ElementType;
  priority: "critical" | "important" | "optional";
}

function SetupProgress({ orgId, hrefFor }: { orgId: string; hrefFor: (path: string) => string }) {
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
      href: hrefFor(APP_ROUTES.ORG_STRUCTURE),
      icon: GitBranch,
      priority: "critical",
    },
    {
      id: "team",
      title: "Invite Team Members",
      description: "Add your first team member to start collaborating",
      completed: org.hasInvitedMembers || false,
      href: hrefFor(APP_ROUTES.ORG_TEAM),
      icon: Users,
      priority: "important",
    },
    {
      id: "profile",
      title: "Complete Company Profile",
      description: "Add business details, addresses, and contact information",
      completed: org.hasCompletedProfile || false,
      href: hrefFor(APP_ROUTES.ORG_COMPANY_PROFILE),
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
                : "Complete these steps to finish setting up your organization"}
            </CardDescription>
          </div>
          <Badge variant={isSetupComplete ? "default" : "secondary"}>
            {completedTasks}/{tasks.length}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Progress value={progress} className="h-2" />
        <div className="space-y-2">
          {tasks.map((task) => {
            const Icon = task.icon;
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => router.push(task.href)}
                className="flex w-full items-center gap-3 rounded-lg border border-border/60 p-3 text-left transition-colors hover:bg-muted/50"
              >
                {task.completed ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600 dark:text-green-400" />
                ) : (
                  <Circle className="h-5 w-5 shrink-0 text-muted-foreground" />
                )}
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{task.title}</p>
                  <p className="text-xs text-muted-foreground">{task.description}</p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function QuickAccessSection({ hrefFor }: { hrefFor: (path: string) => string }) {
  const router = useRouter();

  const cards = [
    {
      title: "Team Management",
      description: "Invite members, manage roles, and configure permissions",
      icon: Users,
      href: hrefFor(APP_ROUTES.ORG_TEAM),
      badge: "Most Used",
    },
    {
      title: "Customer Management",
      description: "Create customers and manage portal collaboration",
      icon: UserPlus,
      href: hrefFor(APP_ROUTES.ORG_CUSTOMERS),
    },
    {
      title: "Organization Structure",
      description: "Create and manage departments, offices, and teams",
      icon: GitBranch,
      href: hrefFor(APP_ROUTES.ORG_STRUCTURE),
    },
    {
      title: "Company Profile",
      description: "Business details, addresses, and contact information",
      icon: Building2,
      href: hrefFor(APP_ROUTES.ORG_COMPANY_PROFILE),
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <motion.div key={card.title} variants={staggerItem}>
            <Card
              className="cursor-pointer transition-all hover:border-primary/50 hover:shadow-md"
              onClick={() => router.push(card.href)}
            >
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                    <Icon className="h-5 w-5 text-primary" />
                  </div>
                  {card.badge ? (
                    <Badge variant="secondary" className="text-xs">
                      {card.badge}
                    </Badge>
                  ) : null}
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

export default function OrganizationHub() {
  const { orgId, hrefFor, organizationName } = useOrganizationSettingsScope();

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-6"
      data-tour="settings-page-content"
    >
      <motion.div variants={fadeInUp}>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">{organizationName}</h2>
        <p className="text-sm text-muted-foreground">
          Configure this organization without changing your active workspace.
        </p>
      </motion.div>
      <SetupProgress orgId={orgId} hrefFor={hrefFor} />
      <QuickAccessSection hrefFor={hrefFor} />
    </motion.div>
  );
}
