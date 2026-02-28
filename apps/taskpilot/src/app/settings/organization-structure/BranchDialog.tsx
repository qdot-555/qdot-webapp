"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2,
  Users,
  MapPin,
  Layers,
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
import { fadeInScale } from "@/lib/animations";
import {
  useCreateBranch,
  useUpdateBranch,
  type Branch,
  type CreateBranchInput,
} from "@/lib/hooks/useBranches";

// ============================================================================
// Schema & Types
// ============================================================================

const branchSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name is too long"),
  description: z.string().max(500, "Description is too long").optional(),
  type: z.enum(["department", "office", "team", "custom"]),
  parentBranchId: z.string().nullable().optional(),
});

type BranchFormData = z.infer<typeof branchSchema>;

const branchTypes = [
  { value: "department", label: "Department", icon: Building2, description: "A major division of your organization" },
  { value: "office", label: "Office", icon: MapPin, description: "A physical location or regional office" },
  { value: "team", label: "Team", icon: Users, description: "A working group or project team" },
  { value: "custom", label: "Custom", icon: Layers, description: "A custom organizational unit" },
] as const;

// ============================================================================
// Props
// ============================================================================

interface BranchDialogProps {
  orgId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branch?: Branch | null;
  parentBranches?: Branch[];
  onSuccess?: () => void;
}

// ============================================================================
// Component
// ============================================================================

export default function BranchDialog({
  orgId,
  open,
  onOpenChange,
  branch,
  parentBranches = [],
  onSuccess,
}: BranchDialogProps) {
  const isEditing = !!branch;
  const [apiError, setApiError] = useState<string | null>(null);
  const createBranch = useCreateBranch(orgId);
  const updateBranch = useUpdateBranch(orgId);

  const form = useForm<BranchFormData>({
    resolver: zodResolver(branchSchema),
    defaultValues: {
      name: "",
      description: "",
      type: "team",
      parentBranchId: null,
    },
  });

  // Reset form and error when dialog opens/closes or branch changes
  useEffect(() => {
    if (open) {
      setApiError(null);
      if (branch) {
        form.reset({
          name: branch.name,
          description: branch.description || "",
          type: branch.type,
          parentBranchId: branch.parentBranchId,
        });
      } else {
        form.reset({
          name: "",
          description: "",
          type: "team",
          parentBranchId: null,
        });
      }
    }
  }, [open, branch, form]);

  const handleSubmit = async (data: BranchFormData) => {
    // Clear previous error
    setApiError(null);

    try {
      if (isEditing && branch) {
        await updateBranch.mutateAsync({
          branchId: branch.id,
          name: data.name,
          description: data.description || null,
          type: data.type,
          parentBranchId: data.parentBranchId || null,
        });
      } else {
        const input: CreateBranchInput = {
          name: data.name,
          description: data.description,
          type: data.type,
          parentBranchId: data.parentBranchId || null,
        };
        await createBranch.mutateAsync(input);
      }
      onOpenChange(false);

      // Call onSuccess callback if provided
      onSuccess?.();
    } catch (err) {
      // Show error inline in the dialog
      const errorMessage = err instanceof Error ? err.message : "Failed to save branch";
      setApiError(errorMessage);
    }
  };

  const isPending = createBranch.isPending || updateBranch.isPending;
  const selectedType = form.watch("type");

  // Filter out current branch and its children from parent options
  const availableParents = parentBranches.filter(
    (b) => b.id !== branch?.id && b.parentBranchId !== branch?.id
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <motion.div variants={fadeInScale} initial="hidden" animate="visible">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              {isEditing ? "Edit Branch" : "Create Branch"}
            </DialogTitle>
            <DialogDescription>
              {isEditing
                ? "Update the branch details below."
                : "Create a new organizational branch to group team members."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4 mt-4">
            {/* API Error Display */}
            <FormError message={apiError} />

            {/* Name */}
            <div className="space-y-2">
              <Label htmlFor="name">Branch Name *</Label>
              <Input
                id="name"
                placeholder="e.g., Engineering, Sales, Marketing"
                {...form.register("name")}
              />
              {form.formState.errors.name && (
                <p className="text-sm text-destructive">
                  {form.formState.errors.name.message}
                </p>
              )}
            </div>

            {/* Type */}
            <div className="space-y-2">
              <Label>Branch Type *</Label>
              <div className="grid grid-cols-2 gap-2">
                {branchTypes.map((type) => {
                  const Icon = type.icon;
                  const isSelected = selectedType === type.value;
                  return (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => form.setValue("type", type.value)}
                      className={`
                        flex items-start gap-3 p-3 rounded-lg border-2 text-left transition-all
                        ${isSelected
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-muted-foreground/30"
                        }
                      `}
                    >
                      <Icon className={`h-5 w-5 mt-0.5 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                      <div>
                        <p className={`text-sm font-medium ${isSelected ? "text-primary" : ""}`}>
                          {type.label}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {type.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Parent Branch */}
            {availableParents.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="parentBranch">Parent Branch (Optional)</Label>
                <Select
                  value={form.watch("parentBranchId") || "none"}
                  onValueChange={(v) => form.setValue("parentBranchId", v === "none" ? null : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select parent branch" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No parent (top-level)</SelectItem>
                    {availableParents.map((parent) => (
                      <SelectItem key={parent.id} value={parent.id}>
                        <span className="flex items-center gap-2">
                          <Building2 className="h-3 w-3" />
                          {parent.name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Create hierarchy by nesting branches under a parent.
                </p>
              </div>
            )}

            {/* Description */}
            <div className="space-y-2">
              <Label htmlFor="description">Description (Optional)</Label>
              <Textarea
                id="description"
                placeholder="A brief description of this branch..."
                rows={3}
                {...form.register("description")}
              />
              {form.formState.errors.description && (
                <p className="text-sm text-destructive">
                  {form.formState.errors.description.message}
                </p>
              )}
            </div>

            <DialogFooter className="pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={isPending}
                loadingText={isEditing ? "Saving changes..." : "Creating branch..."}
                disabled={isPending}
              >
                {isEditing ? "Save Changes" : "Create Branch"}
              </Button>
            </DialogFooter>
          </form>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}


