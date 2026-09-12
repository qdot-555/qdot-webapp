"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { HardDrive, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { API } from "@/lib/api-paths";
import { BYO_STORAGE_ENABLED } from "@/lib/storage/feature";

type StorageStatus = {
  ok: boolean;
  featureEnabled?: boolean;
  eligible?: boolean;
  connection?: {
    status: string;
    provider: string;
    enabled: boolean;
    accountEmail?: string | null;
  } | null;
};

function statusLabel(data: StorageStatus | null): { text: string; variant: "secondary" | "default" | "destructive" | "outline" } {
  if (!data?.featureEnabled) return { text: "Unavailable", variant: "secondary" };
  if (!data.connection) return { text: "Not connected", variant: "outline" };
  switch (data.connection.status) {
    case "connected":
      return {
        text: data.connection.enabled ? "Connected — Google Drive" : "Connected (paused)",
        variant: "default",
      };
    case "needs_reauth":
      return { text: "Needs reauthorization", variant: "destructive" };
    case "error":
      return { text: "Error", variant: "destructive" };
    case "pending":
      return { text: "Setup in progress", variant: "secondary" };
    default:
      return { text: "Not connected", variant: "outline" };
  }
}

export function IntegrationsIndexClient() {
  const [status, setStatus] = useState<StorageStatus | null>(null);

  useEffect(() => {
    if (!BYO_STORAGE_ENABLED) return;
    fetch(API.INTEGRATIONS_STORAGE, { credentials: "include" })
      .then((r) => r.json())
      .then((j) => setStatus(j))
      .catch(() => setStatus({ ok: false }));
  }, []);

  const pill = statusLabel(status);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div className="flex gap-3">
            <div className="rounded-lg bg-muted p-2">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">File storage</CardTitle>
              <CardDescription className="mt-1">
                Store task attachments in your own cloud storage. TaskPilot keeps only metadata.
              </CardDescription>
            </div>
          </div>
          <Badge variant={pill.variant}>{pill.text}</Badge>
        </CardHeader>
        <CardContent className="flex justify-end">
          <Button asChild variant="outline" size="sm">
            <Link href="/settings/integrations/storage">
              Configure
              <ChevronRight className="ml-1 h-4 w-4" />
            </Link>
          </Button>
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">More integrations coming soon.</p>
    </div>
  );
}
