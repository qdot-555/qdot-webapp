"use client";

import { useState } from "react";
import { Building2, Users, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useBranches } from "@/lib/hooks/useBranches";
import { useBulkBranchOperations, type BulkOperationInput } from "@/lib/hooks/useMemberBranches";
import { TeamDialogBody, TeamDialogFooter, TeamDialogHeader, teamDialogContentClass } from "./team-ui";

type OperationType = "assign" | "unassign" | "update_role" | "transfer";

interface BulkAssignDialogProps {
  orgId: string;
  selectedMemberIds: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}

const operationLabels: Record<
  OperationType,
  { title: string; description: string }
> = {
  assign: { title: "Assign to branch", description: "Add selected members to a branch" },
  unassign: { title: "Remove from branch", description: "Remove selected members from a branch" },
  update_role: { title: "Update branch role", description: "Change member role within a branch" },
  transfer: { title: "Transfer branches", description: "Move members from one branch to another" },
};

export default function BulkAssignDialog({
  orgId,
  selectedMemberIds,
  open,
  onOpenChange,
  onComplete,
}: BulkAssignDialogProps) {
  const [operation, setOperation] = useState<OperationType>("assign");
  const [branchId, setBranchId] = useState<string>("");
  const [fromBranchId, setFromBranchId] = useState<string>("");
  const [role, setRole] = useState<"branch_admin" | "branch_member">("branch_member");

  const { data: branchesData } = useBranches(orgId);
  const bulkOperation = useBulkBranchOperations(orgId);

  const branches = branchesData?.branches || [];
  const memberCount = selectedMemberIds.length;

  const handleSubmit = async () => {
    let input: BulkOperationInput;

    switch (operation) {
      case "assign":
        input = { action: "assign", memberIds: selectedMemberIds, branchId, role };
        break;
      case "unassign":
        input = { action: "unassign", memberIds: selectedMemberIds, branchId };
        break;
      case "update_role":
        input = { action: "update_role", memberIds: selectedMemberIds, branchId, role };
        break;
      case "transfer":
        input = {
          action: "transfer",
          memberIds: selectedMemberIds,
          fromBranchId,
          toBranchId: branchId,
          role,
        };
        break;
    }

    await bulkOperation.mutateAsync(input);
    onComplete();
    onOpenChange(false);
    resetForm();
  };

  const resetForm = () => {
    setOperation("assign");
    setBranchId("");
    setFromBranchId("");
    setRole("branch_member");
  };

  const isValid = () => {
    if (!branchId) return false;
    if (operation === "transfer" && !fromBranchId) return false;
    if (operation === "transfer" && fromBranchId === branchId) return false;
    return true;
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) resetForm();
      }}
    >
      <DialogContent className={teamDialogContentClass}>
        <TeamDialogHeader
          icon={Users}
          title="Bulk branch operation"
          description={
            <>
              Apply changes to{" "}
              <span className="font-medium text-foreground">
                {memberCount} selected member{memberCount !== 1 ? "s" : ""}
              </span>
              .
            </>
          }
        />

        <TeamDialogBody className="space-y-5 py-4">
          <div className="space-y-2">
            <Label>Choose operation</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(operationLabels) as OperationType[]).map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => setOperation(op)}
                  className={cn(
                    "rounded-lg border p-3 text-left transition-colors",
                    operation === op
                      ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                      : "border-border/80 hover:bg-muted/40"
                  )}
                >
                  <p className="text-sm font-medium">{operationLabels[op].title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {operationLabels[op].description}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {operation === "transfer" && (
            <div className="space-y-1.5">
              <Label>From branch</Label>
              <Select value={fromBranchId} onValueChange={setFromBranchId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select source branch" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((branch) => (
                    <SelectItem key={branch.id} value={branch.id}>
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4" />
                        {branch.name}
                        <Badge variant="outline" className="text-xs">
                          {branch.type}
                        </Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>{operation === "transfer" ? "To branch" : "Branch"}</Label>
            <Select value={branchId} onValueChange={setBranchId}>
              <SelectTrigger>
                <SelectValue placeholder="Select branch" />
              </SelectTrigger>
              <SelectContent>
                {branches
                  .filter((b) => operation !== "transfer" || b.id !== fromBranchId)
                  .map((branch) => (
                    <SelectItem key={branch.id} value={branch.id}>
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4" />
                        {branch.name}
                        <Badge variant="outline" className="text-xs">
                          {branch.type}
                        </Badge>
                      </div>
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          {operation !== "unassign" && (
            <div className="space-y-1.5">
              <Label>Branch role</Label>
              <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="branch_member">Branch member</SelectItem>
                  <SelectItem value="branch_admin">Branch admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {operation === "transfer" && fromBranchId && branchId && (
            <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/30 p-3">
              <Badge variant="secondary">
                {branches.find((b) => b.id === fromBranchId)?.name}
              </Badge>
              <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Badge variant="default">
                {branches.find((b) => b.id === branchId)?.name}
              </Badge>
            </div>
          )}
        </TeamDialogBody>

        <TeamDialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            loading={bulkOperation.isPending}
            loadingText="Applying..."
            disabled={!isValid() || bulkOperation.isPending}
          >
            Apply to {memberCount} member{memberCount !== 1 ? "s" : ""}
          </Button>
        </TeamDialogFooter>
      </DialogContent>
    </Dialog>
  );
}
