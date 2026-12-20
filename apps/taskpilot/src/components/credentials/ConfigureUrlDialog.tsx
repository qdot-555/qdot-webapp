"use client";

import { useState } from "react";
import { Globe } from "lucide-react";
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
import { useUpdateCredentialType, type CredentialType } from "@/lib/hooks";
import { normalizeUrl, resolveLaunchUrl } from "./credentialRowActions";

interface ConfigureUrlDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: CredentialType | null;
  onSaved: (normalizedUrl: string, options: { launch: boolean }) => void;
}

export function ConfigureUrlDialog({
  open,
  onOpenChange,
  type,
  onSaved,
}: ConfigureUrlDialogProps) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submittingMode, setSubmittingMode] = useState<"save" | "save-launch" | null>(null);
  const updateType = useUpdateCredentialType();

  // Reset the form when the dialog opens or the type changes.
  const [shownFor, setShownFor] = useState<{ open: boolean; type: CredentialType | null } | null>(null);
  if (!shownFor || shownFor.open !== open || shownFor.type !== type) {
    setShownFor({ open, type });
    if (open) {
      setValue(type?.siteUrl ?? resolveLaunchUrl(type) ?? "");
      setError(null);
      setSubmittingMode(null);
    }
  }

  const submit = async (mode: "save" | "save-launch") => {
    if (!type) return;
    const normalized = normalizeUrl(value);
    if (!normalized) {
      setError("Enter a valid URL (e.g. https://example.com)");
      return;
    }
    setSubmittingMode(mode);
    try {
      await updateType.mutateAsync({ typeId: type.id, siteUrl: normalized });
      onOpenChange(false);
      onSaved(normalized, { launch: mode === "save-launch" });
    } catch {
      setError("Failed to save URL. Please try again.");
    } finally {
      setSubmittingMode(null);
    }
  };

  const isPending = updateType.isPending;
  const trimmed = value.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
              <Globe className="h-5 w-5 text-primary" />
            </div>
            <DialogTitle>Configure site URL</DialogTitle>
          </div>
          <DialogDescription className="pt-2">
            {type ? (
              <>
                Set the portal URL for{" "}
                <span className="font-medium text-foreground">{type.name}</span>.
                It will be reused for every credential of this type, so you only
                need to set it once.
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="configure-url-input">Site URL</Label>
          <Input
            id="configure-url-input"
            type="url"
            placeholder="https://example.com"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit("save-launch");
              }
            }}
            autoFocus
            disabled={isPending}
          />
          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              We&apos;ll save this on the credential type so future launches are one-click.
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            variant="secondary"
            onClick={() => submit("save")}
            loading={submittingMode === "save"}
            loadingText="Saving..."
            disabled={!trimmed || isPending}
          >
            Save
          </Button>
          <Button
            onClick={() => submit("save-launch")}
            loading={submittingMode === "save-launch"}
            loadingText="Saving..."
            disabled={!trimmed || isPending}
          >
            Save &amp; launch
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
