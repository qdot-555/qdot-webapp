"use client";

import { useEffect, useState } from "react";
import { ClipboardList, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SettingsPageLayout } from "@/components/settings";

export function TaskSettingsClient() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [defaultPriority, setDefaultPriority] = useState("medium");
  const [defaultDueOffsetDays, setDefaultDueOffsetDays] = useState("3");
  const [autoArchiveDoneDays, setAutoArchiveDoneDays] = useState("30");
  const [allowMemberBoardCreation, setAllowMemberBoardCreation] = useState(true);

  useEffect(() => {
    fetch("/api/settings/task")
      .then((r) => r.json())
      .then((data) => {
        if (data.ok && data.settings) {
          setDefaultPriority(data.settings.defaultPriority || "medium");
          setDefaultDueOffsetDays(String(data.settings.defaultDueOffsetDays ?? "3"));
          setAutoArchiveDoneDays(String(data.settings.autoArchiveDoneDays ?? "30"));
          setAllowMemberBoardCreation(data.settings.allowMemberBoardCreation ?? true);
        }
      })
      .catch(() => toast.error("Failed to load task settings"))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      const res = await fetch("/api/settings/task", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultPriority,
          defaultDueOffsetDays: parseInt(defaultDueOffsetDays, 10),
          autoArchiveDoneDays: parseInt(autoArchiveDoneDays, 10),
          allowMemberBoardCreation,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success("Task settings saved successfully");
      } else {
        toast.error(data.error || "Failed to save settings");
      }
    } catch {
      toast.error("Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsPageLayout
      icon={ClipboardList}
      title="Task Settings & Workflow Defaults"
      description="Configure organization-wide default priorities, automated deadlines, and board permissions"
      maxWidth="3xl"
      variant="plain"
    >
      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Task Defaults</CardTitle>
            <CardDescription>
              Set default values applied when members quickly add new task cards across boards.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="defaultPriority">Default Priority</Label>
                <select
                  id="defaultPriority"
                  value={defaultPriority}
                  onChange={(e) => setDefaultPriority(e.target.value)}
                  className="w-full mt-1.5 rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium (Recommended)</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>

              <div>
                <Label htmlFor="defaultDueOffsetDays">Auto Due Date (Days from Creation)</Label>
                <Input
                  id="defaultDueOffsetDays"
                  type="number"
                  min="0"
                  max="365"
                  className="mt-1.5"
                  value={defaultDueOffsetDays}
                  onChange={(e) => setDefaultDueOffsetDays(e.target.value)}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Board & Cleanup Automation</CardTitle>
            <CardDescription>
              Automate board maintenance and control who can create new Kanban boards.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="autoArchiveDoneDays">Auto-archive completed tasks after (Days)</Label>
              <Input
                id="autoArchiveDoneDays"
                type="number"
                min="1"
                max="365"
                className="mt-1.5 max-w-[200px]"
                value={autoArchiveDoneDays}
                onChange={(e) => setAutoArchiveDoneDays(e.target.value)}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Completed cards older than this threshold will be archived from active board columns to improve load performance.
              </p>
            </div>

            <div className="flex items-center space-x-2 pt-2">
              <Checkbox
                id="allowMemberBoardCreation"
                checked={allowMemberBoardCreation}
                onCheckedChange={(c) => setAllowMemberBoardCreation(Boolean(c))}
              />
              <Label htmlFor="allowMemberBoardCreation" className="font-normal cursor-pointer">
                Allow standard members to create new boards (otherwise only Admins and Owners can)
              </Label>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={loading || saving} className="gap-2">
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Settings"}
          </Button>
        </div>
      </form>
    </SettingsPageLayout>
  );
}
