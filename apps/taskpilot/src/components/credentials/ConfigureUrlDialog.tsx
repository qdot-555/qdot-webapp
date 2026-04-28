"use client";

import { useEffect, useState } from "react";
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
import { normalizeUrl } from "./credentialRowActions";

interface ConfigureUrlDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: CredentialType | null;
  onSaved: (normalizedUrl: string) => void;
}

export function ConfigureUrlDialog({
  open,
  onOpenChange,
  type,
  onSaved,
}: ConfigureUrlDialogProps) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const updateType = useUpdateCredentialType();

  useEffect(() => {
    if (open) {
      setValue(type?.siteUrl ?? "");
      setError(null);
    }
  }, [open, type]);

  const handleSave = async () => {
    if (!type) return;
    const normalized = normalizeUrl(value);
    if (!normalized) {
      setError("Enter a valid URL (e.g. https://example.com)");
      return;
    }
    try {
      await updateType.mutateAsync({ typeId: type.id, siteUrl: normalized });
      onOpenChange(false);
      onSaved(normalized);
    } catch {
      setError("Failed to save URL. Please try again.");
    }
  };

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
                handleSave();
              }
            }}
            autoFocus
            disabled={updateType.isPending}
          />
          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              We&apos;ll save this on the credential type so future launches are one-click.
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={updateType.isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            loading={updateType.isPending}
            loadingText="Saving..."
            disabled={!value.trim()}
          >
            Save & launch
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
