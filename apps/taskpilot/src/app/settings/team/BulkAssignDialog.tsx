"use client";

import { useState } from "react";
import { Building2, Users, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useBranches, type Branch } from "@/lib/hooks/useBranches";
import { useBulkBranchOperations, type BulkOperationInput } from "@/lib/hooks/useMemberBranches";

// ============================================================================
// Types
// ============================================================================

type OperationType = "assign" | "unassign" | "update_role" | "transfer";

interface BulkAssignDialogProps {
  orgId: string;
  selectedMemberIds: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}

// ============================================================================
// Component
// ============================================================================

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
        input = { action: "transfer", memberIds: selectedMemberIds, fromBranchId, toBranchId: branchId, role };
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

  const operationLabels: Record<OperationType, { title: string; description: string }> = {
    assign: {
      title: "Assign to Branch",
      description: "Add selected members to a branch",
    },
    unassign: {
      title: "Remove from Branch",
      description: "Remove selected members from a branch",
    },
    update_role: {
      title: "Update Branch Role",
      description: "Change the role of selected members in a branch",
    },
    transfer: {
      title: "Transfer Between Branches",
      description: "Move selected members from one branch to another",
    },
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Bulk Branch Operation
          </DialogTitle>
          <DialogDescription>
            Apply changes to {memberCount} selected member{memberCount !== 1 ? "s" : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Operation Type */}
          <div className="space-y-2">
            <Label>Operation</Label>
            <RadioGroup
              value={operation}
              onValueChange={(v) => setOperation(v as OperationType)}
              className="grid grid-cols-2 gap-2"
            >
              {(Object.keys(operationLabels) as OperationType[]).map((op) => (
                <div key={op} className="flex items-center space-x-2">
                  <RadioGroupItem value={op} id={op} />
                  <Label htmlFor={op} className="text-sm cursor-pointer">
                    {operationLabels[op].title}
                  </Label>
                </div>
              ))}
            </RadioGroup>
            <p className="text-xs text-muted-foreground">
              {operationLabels[operation].description}
            </p>
          </div>

          {/* Source Branch (for transfer) */}
          {operation === "transfer" && (
            <div className="space-y-2">
              <Label>From Branch</Label>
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

          {/* Target Branch */}
          <div className="space-y-2">
            <Label>{operation === "transfer" ? "To Branch" : "Branch"}</Label>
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

          {/* Role (for assign, update_role, transfer) */}
          {operation !== "unassign" && (
            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="branch_member">Branch Member</SelectItem>
                  <SelectItem value="branch_admin">Branch Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Transfer Preview */}
          {operation === "transfer" && fromBranchId && branchId && (
            <div className="flex items-center justify-center gap-2 p-3 rounded-lg bg-muted/50">
              <Badge variant="secondary">
                {branches.find((b) => b.id === fromBranchId)?.name}
              </Badge>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
              <Badge variant="default">
                {branches.find((b) => b.id === branchId)?.name}
              </Badge>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            loading={bulkOperation.isPending}
            loadingText={`Applying to ${memberCount} member${memberCount !== 1 ? "s" : ""}...`}
            disabled={!isValid() || bulkOperation.isPending}
          >
            Apply to {memberCount} member{memberCount !== 1 ? "s" : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

