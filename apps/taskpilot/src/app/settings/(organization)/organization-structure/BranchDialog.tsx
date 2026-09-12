"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Users, MapPin, Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/ui/form-error";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useCreateBranch,
  useUpdateBranch,
  type Branch,
  type CreateBranchInput,
} from "@/lib/hooks/useBranches";
import {
  TeamDialogBody,
  TeamDialogFooter,
  TeamDialogHeader,
  teamDialogContentClass,
} from "../team/team-ui";

const branchSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name is too long"),
  description: z.string().max(500, "Description is too long").optional(),
  type: z.enum(["department", "office", "team", "custom"]),
  parentBranchId: z.string().nullable().optional(),
});

type BranchFormData = z.infer<typeof branchSchema>;

const branchTypes = [
  { value: "department" as const, label: "Department", icon: Building2 },
  { value: "office" as const, label: "Office", icon: MapPin },
  { value: "team" as const, label: "Team", icon: Users },
  { value: "custom" as const, label: "Custom", icon: Layers },
];

interface BranchDialogProps {
  orgId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branch?: Branch | null;
  parentBranches?: Branch[];
  onSuccess?: () => void;
}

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

  useEffect(() => {
    if (!open) return;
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
  }, [open, branch, form]);

  const handleSubmit = async (data: BranchFormData) => {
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
      onSuccess?.();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Failed to save branch");
    }
  };

  const isPending = createBranch.isPending || updateBranch.isPending;
  const selectedType = form.watch("type");

  const availableParents = parentBranches.filter(
    (b) => b.id !== branch?.id && b.parentBranchId !== branch?.id
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={teamDialogContentClass}>
        <TeamDialogHeader
          icon={Building2}
          title={isEditing ? "Edit branch" : "New branch"}
          description={
            isEditing
              ? "Update how this unit appears in your hierarchy."
              : "Add a department, office, team, or custom unit to your org."
          }
        />

        <TeamDialogBody>
          <form
            id="branch-form"
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-5"
          >
            <FormError message={apiError} />

            <div className="space-y-1.5">
              <Label htmlFor="branch-name">Name</Label>
              <Input
                id="branch-name"
                placeholder="e.g. Engineering, APAC Office"
                autoFocus
                {...form.register("name")}
              />
              {form.formState.errors.name ? (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label>Type</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {branchTypes.map((type) => {
                  const Icon = type.icon;
                  const selected = selectedType === type.value;
                  return (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => form.setValue("type", type.value)}
                      className={cn(
                        "flex flex-col items-center rounded-xl border px-2 py-2.5 text-center transition-colors",
                        selected
                          ? "border-primary/50 bg-primary/5"
                          : "border-border/70 hover:bg-muted/40"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4",
                          selected ? "text-primary" : "text-muted-foreground"
                        )}
                        aria-hidden="true"
                      />
                      <span className="mt-1 text-xs font-medium">{type.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {availableParents.length > 0 ? (
              <div className="space-y-1.5">
                <Label htmlFor="parent-branch">Parent branch</Label>
                <Select
                  value={form.watch("parentBranchId") || "none"}
                  onValueChange={(v) =>
                    form.setValue("parentBranchId", v === "none" ? null : v)
                  }
                >
                  <SelectTrigger id="parent-branch">
                    <SelectValue placeholder="Top-level (no parent)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Top-level (no parent)</SelectItem>
                    {availableParents.map((parent) => (
                      <SelectItem key={parent.id} value={parent.id}>
                        {parent.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Optional — nest under another branch to build hierarchy.
                </p>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="branch-description">Description</Label>
              <Textarea
                id="branch-description"
                placeholder="What does this branch do? (optional)"
                rows={2}
                className="min-h-[4.5rem] resize-y"
                {...form.register("description")}
              />
              {form.formState.errors.description ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.description.message}
                </p>
              ) : null}
            </div>
          </form>
        </TeamDialogBody>

        <TeamDialogFooter>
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
            form="branch-form"
            loading={isPending}
            loadingText={isEditing ? "Saving…" : "Creating…"}
            disabled={isPending}
          >
            {isEditing ? "Save changes" : "Create branch"}
          </Button>
        </TeamDialogFooter>
      </DialogContent>
    </Dialog>
  );
}
