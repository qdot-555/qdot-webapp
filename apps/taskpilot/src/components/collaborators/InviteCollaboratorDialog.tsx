"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Mail, User, ShieldCheck } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CollaboratorOption } from "./MultiCollaboratorPicker";

interface InviteCollaboratorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  taskId?: string;
  onCollaboratorInvited?: (collaborator: CollaboratorOption) => void;
}

export function InviteCollaboratorDialog({
  open,
  onOpenChange,
  orgId,
  taskId,
  onCollaboratorInvited,
}: InviteCollaboratorDialogProps) {
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      toast.error("Please enter a valid email address");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/collaborators`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          displayName: displayName.trim() || undefined,
          taskId: taskId || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to invite collaborator");
      }

      toast.success(
        data.invited
          ? `Invitation sent to ${cleanEmail}`
          : `${cleanEmail} added as collaborator`
      );

      if (data.collaborator && data.collaborator.userId) {
        onCollaboratorInvited?.({
          userId: data.collaborator.userId,
          displayName: data.collaborator.displayName,
          email: data.collaborator.email,
          avatarUrl: data.collaborator.avatarUrl,
        });
      }

      setEmail("");
      setDisplayName("");
      onOpenChange(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to invite collaborator";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <ShieldCheck className="h-5 w-5 text-muted-foreground" />
              Invite Collaborator
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground pt-1">
              Collaborators have access only to tasks assigned to them, and customer
              sensitive data (phone, email, GSTIN) remains completely private.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="collaborator-email" className="text-xs font-medium">
                Email Address <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="collaborator-email"
                  type="email"
                  placeholder="collaborator@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 text-sm"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="collaborator-name" className="text-xs font-medium">
                Name / Agency (Optional)
              </Label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="collaborator-name"
                  type="text"
                  placeholder="e.g. Acme Studio / John Doe"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="pl-9 text-sm"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting || !email.trim()}
            >
              {submitting ? (
                <>
                  <LoadingSpinner size="sm" className="mr-2" />
                  Inviting...
                </>
              ) : (
                "Send Invite"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
