"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import {
  DEFAULT_GST_REGISTRATION,
  type GstRegistration,
  type GstRegistrationInput,
  type YesNo,
} from "@/lib/company/statutory";
import { INDIAN_STATES } from "@/lib/location/india-states";
import { SearchableSelect } from "@/components/ui/searchable-select";

const STATE_OPTIONS = INDIAN_STATES.map((s) => ({ value: s, label: s }));
import { YesNoField } from "./YesNoField";

type GstRegistrationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: GstRegistration | null;
  onSaved: (
    registration: GstRegistration,
    options?: { createAnother: boolean }
  ) => void;
};

/** The form for a registration being edited, or a blank one for a new one. */
function formFor(initial: GstRegistration | null): GstRegistrationInput {
  if (!initial) return DEFAULT_GST_REGISTRATION;
  return {
    state: initial.state,
    registrationType: initial.registrationType as GstRegistrationInput["registrationType"],
    assesseeOfOtherTerritory: initial.assesseeOfOtherTerritory,
    gstin: initial.gstin,
    gstr1Periodicity: initial.gstr1Periodicity as GstRegistrationInput["gstr1Periodicity"],
    registrationStatus: initial.registrationStatus as GstRegistrationInput["registrationStatus"],
    gstUsername: initial.gstUsername,
    modeOfFiling: initial.modeOfFiling as GstRegistrationInput["modeOfFiling"],
    eInvoiceApplicable: initial.eInvoiceApplicable,
    eWayBillApplicable: initial.eWayBillApplicable,
    eWayBillApplicableFrom: initial.eWayBillApplicableFrom,
    eWayBillIntrastate: initial.eWayBillIntrastate,
    isPrimary: initial.isPrimary,
    deactivatedFrom: initial.deactivatedFrom,
  };
}

export function GstRegistrationDialog({
  open,
  onOpenChange,
  initial,
  onSaved,
}: GstRegistrationDialogProps) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<GstRegistrationInput>(DEFAULT_GST_REGISTRATION);
  // A GST TDS deductor's registration: GSTR-7 only, never invoices.
  const deductor = form.registrationType === "Tax Deductor";
  const [createAnother, setCreateAnother] = useState<YesNo>("false");
  const isEdit = Boolean(initial);

  // Fill the form each time the dialog opens, or opens on another
  // registration. Done while rendering rather than in an effect, so the dialog
  // never paints a frame with the previous registration's values.
  const [shownFor, setShownFor] = useState<{ open: boolean; initial: GstRegistration | null }>({
    open: false,
    initial: null,
  });
  if (shownFor.open !== open || shownFor.initial !== initial) {
    setShownFor({ open, initial });
    if (open) {
      setCreateAnother("false");
      setForm(formFor(initial));
    }
  }

  const set = <K extends keyof GstRegistrationInput>(
    key: K,
    value: GstRegistrationInput[K]
  ) => setForm((prev) => ({ ...prev, [key]: value }));

  const onSubmit = async () => {
    if (!form.state) {
      toast.error("State is required");
      return;
    }
    setSaving(true);
    try {
      if (initial) {
        const data = await apiClient.patch<{
          ok: boolean;
          registration: GstRegistration;
        }>(
          API.COMPANY_GST_REGISTRATION(initial.id),
          form,
          API_ERRORS.COMPANY_GST_UPDATE
        );
        if (data.registration) {
          onSaved(data.registration, { createAnother: false });
        }
        toast.success("GST registration updated");
        onOpenChange(false);
      } else {
        const data = await apiClient.post<{
          ok: boolean;
          registration: GstRegistration;
        }>(API.COMPANY_GST_REGISTRATIONS, form, API_ERRORS.COMPANY_GST_CREATE);
        const wantAnother = createAnother === "true";
        if (data.registration) {
          onSaved(data.registration, { createAnother: wantAnother });
        }
        toast.success("GST registration added");
        if (wantAnother) {
          setForm(DEFAULT_GST_REGISTRATION);
          setCreateAnother("false");
        } else {
          onOpenChange(false);
        }
      }
    } catch (e) {
      toast.error(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "GST Registration Alteration" : "Add GST Registration"}
          </DialogTitle>
          <DialogDescription>
            Configure GSTIN, filing, e-Way Bill, and e-Invoice for this company.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2 py-2">
          <div className="space-y-2">
            <Label>Registration status</Label>
            <Select
              value={form.registrationStatus}
              onValueChange={(v) =>
                set(
                  "registrationStatus",
                  v as GstRegistrationInput["registrationStatus"]
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Active">Active</SelectItem>
                <SelectItem value="Inactive">Inactive</SelectItem>
                <SelectItem value="Cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>State</Label>
            <SearchableSelect
              className="w-full"
              aria-label="State"
              value={form.state ?? ""}
              onValueChange={(v) => set("state", v)}
              options={STATE_OPTIONS}
              placeholder="Select state"
              searchPlaceholder="Type a state…"
            />
          </div>

          <div className="space-y-2">
            <Label>Registration type</Label>
            <Select
              value={form.registrationType}
              onValueChange={(v) => {
                const type = v as GstRegistrationInput["registrationType"];
                // A deductor issues nothing: no e-invoices or e-way bills, never primary.
                setForm((f) =>
                  type === "Tax Deductor"
                    ? { ...f, registrationType: type, isPrimary: "false", eInvoiceApplicable: "false", eWayBillApplicable: "false" }
                    : { ...f, registrationType: type }
                );
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Regular">Regular</SelectItem>
                <SelectItem value="Composition">Composition</SelectItem>
                <SelectItem value="Regular - SEZ">Regular - SEZ</SelectItem>
                <SelectItem value="Tax Deductor">Tax Deductor (GST TDS)</SelectItem>
              </SelectContent>
            </Select>
            {deductor && (
              <p className="text-xs text-muted-foreground">
                For deducting GST TDS under section 51 and filing GSTR-7. Its GSTIN is built on your TAN, with D as the 14th
                character. Invoices are never issued under it.
              </p>
            )}
          </div>

          <YesNoField
            id="gst-assessee"
            label="Assessee of Other Territory"
            value={form.assesseeOfOtherTerritory}
            onChange={(v: YesNo) => set("assesseeOfOtherTerritory", v)}
          />

          <div className="space-y-2">
            <Label htmlFor="gstin">GSTIN / UIN</Label>
            <Input
              id="gstin"
              value={form.gstin}
              maxLength={15}
              onChange={(e) => set("gstin", e.target.value.toUpperCase())}
              placeholder={deductor ? "29BLRA12345B1DP" : "27AAICB3918J1CS"}
            />
          </div>

          <div className="space-y-2">
            <Label>Periodicity of GSTR-1</Label>
            <Select
              value={form.gstr1Periodicity}
              onValueChange={(v) =>
                set(
                  "gstr1Periodicity",
                  v as GstRegistrationInput["gstr1Periodicity"]
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Monthly">Monthly</SelectItem>
                <SelectItem value="Quarterly">Quarterly</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="gstUsername">GST Username</Label>
            <Input
              id="gstUsername"
              value={form.gstUsername}
              onChange={(e) => set("gstUsername", e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label>Mode of Filing</Label>
            <Select
              value={form.modeOfFiling}
              onValueChange={(v) =>
                set("modeOfFiling", v as GstRegistrationInput["modeOfFiling"])
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Not Applicable">Not Applicable</SelectItem>
                <SelectItem value="DSC">DSC</SelectItem>
                <SelectItem value="EVC">EVC</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {!deductor && (
          <>
          <YesNoField
            id="e-invoice"
            label="e-Invoicing applicable"
            value={form.eInvoiceApplicable}
            onChange={(v) => set("eInvoiceApplicable", v)}
          />

          <YesNoField
            id="e-way"
            label="e-Way Bill applicable"
            value={form.eWayBillApplicable}
            onChange={(v) => set("eWayBillApplicable", v)}
          />

          {form.eWayBillApplicable === "true" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="eWayFrom">Applicable from</Label>
                <Input
                  id="eWayFrom"
                  type="date"
                  value={form.eWayBillApplicableFrom ?? ""}
                  onChange={(e) =>
                    set("eWayBillApplicableFrom", e.target.value || null)
                  }
                />
              </div>
              <YesNoField
                id="e-way-intra"
                label="Applicable for intrastate"
                value={form.eWayBillIntrastate}
                onChange={(v) => set("eWayBillIntrastate", v)}
              />
            </>
          )}

          <YesNoField
            id="gst-primary"
            label="Primary GST registration for company"
            value={form.isPrimary}
            onChange={(v) => set("isPrimary", v)}
          />
          </>
          )}

          <div className="space-y-2">
            <Label htmlFor="deactivateFrom">Deactivate from</Label>
            <Input
              id="deactivateFrom"
              type="date"
              value={form.deactivatedFrom ?? ""}
              onChange={(e) => set("deactivatedFrom", e.target.value || null)}
            />
          </div>

          {!isEdit && (
            <YesNoField
              id="gst-create-another"
              label="Create another GST Registration for the Company"
              value={createAnother}
              onChange={setCreateAnother}
              className="sm:col-span-2 space-y-2"
            />
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            loading={saving}
            loadingText="Saving…"
            onClick={onSubmit}
          >
            Accept
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
