"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { ArrowLeft, GitBranch, Loader2 } from "lucide-react";
import { toast } from "sonner";

type Column = { id: string; name: string; position: number };
type Transition = { fromColumnId: string; toColumnId: string };

export default function WorkflowManagementClient({
  boardId,
  boardName,
}: {
  boardId: string;
  boardName: string;
}) {
  const [columns, setColumns] = useState<Column[]>([]);
  const [transitions, setTransitions] = useState<Transition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const fetchWorkflow = useCallback(async () => {
    try {
      const res = await fetch(`/api/boards/${boardId}/workflow`);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to fetch");

      let cols = data.workflow?.columns ?? [];
      const trans = data.workflow?.transitions ?? [];

      // Fallback: if workflow returns no columns, fetch from columns API (e.g. if migration not applied)
      if (cols.length === 0) {
        const colsRes = await fetch(`/api/boards/${boardId}/columns`);
        const colsData = await colsRes.json();
        if (colsRes.ok && colsData.ok && Array.isArray(colsData.columns)) {
          cols = colsData.columns;
        }
      }

      setColumns(cols);
      setTransitions(trans);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load workflow");
      setColumns([]);
      setTransitions([]);
    } finally {
      setLoading(false);
    }
  }, [boardId]);

  useEffect(() => {
    fetchWorkflow();
  }, [fetchWorkflow]);

  const isTransitionEnabled = (fromId: string, toId: string) => {
    if (fromId === toId) return false;
    return transitions.some(
      (t) => t.fromColumnId === fromId && t.toColumnId === toId
    );
  };

  const toggleTransition = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    setTransitions((prev) => {
      const exists = prev.some(
        (t) => t.fromColumnId === fromId && t.toColumnId === toId
      );
      if (exists) {
        return prev.filter(
          (t) => !(t.fromColumnId === fromId && t.toColumnId === toId)
        );
      }
      return [...prev, { fromColumnId: fromId, toColumnId: toId }];
    });
    setDirty(true);
  };

  const allowAll = () => {
    const all: Transition[] = [];
    for (const from of columns) {
      for (const to of columns) {
        if (from.id !== to.id) all.push({ fromColumnId: from.id, toColumnId: to.id });
      }
    }
    setTransitions(all);
    setDirty(true);
  };

  const clearAll = () => {
    setTransitions([]);
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/boards/${boardId}/workflow`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transitions }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to save");
      toast.success("Workflow saved");
      setDirty(false);
      fetchWorkflow();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save workflow");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-auto p-6">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" asChild>
            <Link href={`/board/${boardId}`} aria-label="Back to board">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Workflow Configuration
            </h1>
            <p className="text-sm text-muted-foreground">
              Define which columns tasks can move between for{" "}
              <span className="font-medium text-foreground">{boardName}</span>.
              Leave empty to allow all moves.
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitBranch className="h-5 w-5 text-primary" />
                <div>
                  <CardTitle>Column Transitions</CardTitle>
                  <CardDescription>
                    Check the boxes to allow tasks to move from one column to
                    another. Unchecked = move not allowed.
                  </CardDescription>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={allowAll}>
                  Allow all
                </Button>
                <Button variant="outline" size="sm" onClick={clearAll}>
                  Clear all
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {columns.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No columns yet. Add columns on the board first.
              </p>
            ) : (
              <div className="space-y-4">
                {columns.map((col) => (
                  <div
                    key={col.id}
                    className="rounded-lg border bg-muted/30 p-4"
                  >
                    <div className="mb-3 font-medium">
                      Tasks in <span className="text-primary">{col.name}</span>{" "}
                      can move to:
                    </div>
                    <div className="flex flex-wrap gap-4">
                      {columns
                        .filter((c) => c.id !== col.id)
                        .map((target) => (
                          <label
                            key={target.id}
                            className="flex cursor-pointer items-center gap-2 text-sm"
                          >
                            <Checkbox
                              checked={isTransitionEnabled(col.id, target.id)}
                              onCheckedChange={() =>
                                toggleTransition(col.id, target.id)
                              }
                            />
                            <span>{target.name}</span>
                          </label>
                        ))}
                      {columns.filter((c) => c.id !== col.id).length === 0 && (
                        <span className="text-sm text-muted-foreground">
                          (No other columns)
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" asChild>
                <Link href={`/board/${boardId}`}>Cancel</Link>
              </Button>
              <Button
                onClick={save}
                disabled={saving || !dirty}
              >
                {saving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save workflow"
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
