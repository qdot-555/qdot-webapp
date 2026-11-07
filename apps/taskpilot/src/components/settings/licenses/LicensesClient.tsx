"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, KeyRound, AlertTriangle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SettingsPageLayout } from "@/components/settings";

type License = {
  id: string;
  name: string;
  licenseNumber: string;
  issuingAuthority: string | null;
  issueDate: string | null;
  expiryDate: string;
  renewalReminderDays: number;
  status: string;
  notes: string | null;
};

export function LicensesClient() {
  const [licenses, setLicenses] = useState<License[]>([]);
  // When the list was last loaded; expiry status is judged against it.
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form fields
  const [name, setName] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [issuingAuthority, setIssuingAuthority] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [renewalReminderDays, setRenewalReminderDays] = useState("30");

  // Callers set `loading` first (it starts true for the initial load).
  const loadLicenses = async () => {
    try {
      const res = await fetch("/api/licenses");
      const data = await res.json();
      if (data.ok) {
        setLicenses(data.licenses || []);
        setLoadedAt(Date.now());
      }
    } catch {
      toast.error("Failed to load licenses");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: loadLicenses only sets state after its fetch resolves
    loadLicenses();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !licenseNumber || !expiryDate) {
      toast.error("Please fill in required fields");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch("/api/licenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          licenseNumber,
          issuingAuthority: issuingAuthority || null,
          expiryDate,
          renewalReminderDays: parseInt(renewalReminderDays, 10),
        }),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success("License added successfully");
        setDialogOpen(false);
        setName("");
        setLicenseNumber("");
        setIssuingAuthority("");
        setExpiryDate("");
        setLoading(true);
        loadLicenses();
      } else {
        toast.error(data.error || "Failed to add license");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this license?")) return;
    try {
      const res = await fetch(`/api/licenses/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.ok) {
        toast.success("License deleted");
        setLicenses((prev) => prev.filter((l) => l.id !== id));
      } else {
        toast.error(data.error || "Failed to delete");
      }
    } catch {
      toast.error("Failed to delete license");
    }
  };

  return (
    <SettingsPageLayout
      icon={KeyRound}
      title="Licenses Management"
      description="Track business licenses, permits, and their renewal schedules"
      maxWidth="full"
      variant="plain"
      actions={
        <Button onClick={() => setDialogOpen(true)} size="sm">
          <Plus className="mr-1.5 h-4 w-4" />
          Add License
        </Button>
      }
    >
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>License Name</TableHead>
              <TableHead>License Number</TableHead>
              <TableHead>Issuing Authority</TableHead>
              <TableHead>Expiry Date</TableHead>
              <TableHead>Renewal Window</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[80px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                  Loading licenses...
                </TableCell>
              </TableRow>
            ) : licenses.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                  No licenses registered yet. Click &ldquo;Add License&rdquo; to add one.
                </TableCell>
              </TableRow>
            ) : (
              licenses.map((lic) => {
                const expiry = new Date(lic.expiryDate);
                const isExpired = expiry.getTime() < loadedAt;
                return (
                  <TableRow key={lic.id}>
                    <TableCell className="font-medium">{lic.name}</TableCell>
                    <TableCell className="font-mono text-xs">{lic.licenseNumber}</TableCell>
                    <TableCell>{lic.issuingAuthority || "—"}</TableCell>
                    <TableCell>{expiry.toLocaleDateString()}</TableCell>
                    <TableCell>{lic.renewalReminderDays} days before</TableCell>
                    <TableCell>
                      {isExpired ? (
                        <Badge variant="destructive" className="gap-1">
                          <AlertTriangle className="h-3 w-3" />
                          Expired
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1">
                          <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                          Active
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(lic.id)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Business License</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4 pt-2">
            <div>
              <Label htmlFor="name">License Name *</Label>
              <Input
                id="name"
                required
                placeholder="e.g. FSSAI Central License"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="licenseNumber">License / Reg Number *</Label>
              <Input
                id="licenseNumber"
                required
                placeholder="e.g. 10014011000123"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="issuingAuthority">Issuing Authority</Label>
              <Input
                id="issuingAuthority"
                placeholder="e.g. Food Safety and Standards Authority"
                value={issuingAuthority}
                onChange={(e) => setIssuingAuthority(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="expiryDate">Expiry Date *</Label>
                <Input
                  id="expiryDate"
                  type="date"
                  required
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="renewalReminder">Reminder (Days)</Label>
                <Input
                  id="renewalReminder"
                  type="number"
                  value={renewalReminderDays}
                  onChange={(e) => setRenewalReminderDays(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save License"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SettingsPageLayout>
  );
}
