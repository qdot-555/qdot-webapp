"use client";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type CompanyIdentitySectionProps = {
  cinNumber: string;
  saving: boolean;
  disabled: boolean;
  onChangeCin: (cin: string) => void;
  onSave: () => void;
};

export function CompanyIdentitySection({
  cinNumber,
  saving,
  disabled,
  onChangeCin,
  onSave,
}: CompanyIdentitySectionProps) {
  return (
    <Card className="p-4 space-y-3">
      <div className="space-y-4">
        <div>
          <h4 className="text-sm font-semibold">Company identity</h4>
          <p className="text-xs text-muted-foreground">
            PAN is maintained on the About tab. Enter CIN here for ROC / MCA identity.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="cin-number">CIN</Label>
          <Input
            id="cin-number"
            value={cinNumber}
            disabled={disabled}
            maxLength={21}
            placeholder="L12345MH2020PLC123456"
            onChange={(e) => onChangeCin(e.target.value.toUpperCase())}
          />
        </div>
        <div className="flex justify-end">
          <Button
            type="button"
            loading={saving}
            loadingText="Saving…"
            disabled={disabled}
            onClick={onSave}
          >
            Save
          </Button>
        </div>
      </div>
    </Card>
  );
}
