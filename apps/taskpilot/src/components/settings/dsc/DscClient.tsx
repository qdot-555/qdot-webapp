"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, FileKey, AlertTriangle, CheckCircle2 } from "lucide-react";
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

type Certificate = {
  id: string;
  holderName: string;
  designation: string | null;
  pan: string | null;
  issuingAuthority: string | null;
  certificateClass: string | null;
  serialNumber: string | null;
  validFrom: string | null;
  validTo: string;
  tokenType: string | null;
  storageLocation: string | null;
  status: string;
};

export function DscClient() {
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  // When the list was last loaded; expiry status is judged against it.
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form fields
  const [holderName, setHolderName] = useState("");
  const [designation, setDesignation] = useState("");
  const [pan, setPan] = useState("");
  const [issuingAuthority, setIssuingAuthority] = useState("");
  const [validTo, setValidTo] = useState("");
  const [storageLocation, setStorageLocation] = useState("");

  // Callers set `loading` first (it starts true for the initial load).
  const loadCertificates = async () => {
    try {
      const res = await fetch("/api/dsc");
      const data = await res.json();
      if (data.ok) {
        setCertificates(data.certificates || []);
        setLoadedAt(Date.now());
      }
    } catch {
      toast.error("Failed to load DSC certificates");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: loadCertificates only sets state after its fetch resolves
    loadCertificates();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holderName || !validTo) {
      toast.error("Please fill in required fields");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch("/api/dsc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holderName,
          designation: designation || null,
          pan: pan || null,
          issuingAuthority: issuingAuthority || null,
          validTo,
          storageLocation: storageLocation || null,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success("DSC certificate registered");
        setDialogOpen(false);
        setHolderName("");
        setDesignation("");
        setPan("");
        setIssuingAuthority("");
        setValidTo("");
        setStorageLocation("");
        setLoading(true);
        loadCertificates();
      } else {
        toast.error(data.error || "Failed to register certificate");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this DSC certificate?")) return;
    try {
      const res = await fetch(`/api/dsc/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.ok) {
        toast.success("Certificate deleted");
        setCertificates((prev) => prev.filter((c) => c.id !== id));
      } else {
        toast.error(data.error || "Failed to delete");
      }
    } catch {
      toast.error("Failed to delete certificate");
    }
  };

  return (
    <SettingsPageLayout
      icon={FileKey}
      title="Digital Signature Certificates (DSC)"
      description="Manage digital signature certificates, USB tokens, and track expiry reminders"
      maxWidth="full"
      variant="plain"
      actions={
        <Button onClick={() => setDialogOpen(true)} size="sm">
          <Plus className="mr-1.5 h-4 w-4" />
          Add Certificate
        </Button>
      }
    >
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Holder Name</TableHead>
              <TableHead>Designation</TableHead>
              <TableHead>PAN</TableHead>
              <TableHead>CA / Issuer</TableHead>
              <TableHead>Valid Till</TableHead>
              <TableHead>Storage Location</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[80px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                  Loading certificates...
                </TableCell>
              </TableRow>
            ) : certificates.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                  No DSC certificates registered yet. Click &ldquo;Add Certificate&rdquo; to track one.
                </TableCell>
              </TableRow>
            ) : (
              certificates.map((cert) => {
                const expiry = new Date(cert.validTo);
                const isExpired = expiry.getTime() < loadedAt;
                return (
                  <TableRow key={cert.id}>
                    <TableCell className="font-medium">{cert.holderName}</TableCell>
                    <TableCell>{cert.designation || "—"}</TableCell>
                    <TableCell className="font-mono text-xs">{cert.pan || "—"}</TableCell>
                    <TableCell>{cert.issuingAuthority || "eMudhra"}</TableCell>
                    <TableCell>{expiry.toLocaleDateString()}</TableCell>
                    <TableCell>{cert.storageLocation || "Safe / Office"}</TableCell>
                    <TableCell>
                      {isExpired ? (
                        <Badge variant="destructive" className="gap-1">
                          <AlertTriangle className="h-3 w-3" />
                          Expired
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1">
                          <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                          Valid
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(cert.id)}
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
            <DialogTitle>Add DSC Certificate</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4 pt-2">
            <div>
              <Label htmlFor="holderName">Certificate Holder Name *</Label>
              <Input
                id="holderName"
                required
                placeholder="e.g. Rahul Sharma"
                value={holderName}
                onChange={(e) => setHolderName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="designation">Designation</Label>
                <Input
                  id="designation"
                  placeholder="e.g. Director / Partner"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="pan">Holder PAN</Label>
                <Input
                  id="pan"
                  placeholder="e.g. ABCDE1234F"
                  value={pan}
                  onChange={(e) => setPan(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="issuingAuthority">Issuing CA</Label>
                <Input
                  id="issuingAuthority"
                  placeholder="e.g. eMudhra / VSign / Capricorn"
                  value={issuingAuthority}
                  onChange={(e) => setIssuingAuthority(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="validTo">Expiry Date *</Label>
                <Input
                  id="validTo"
                  type="date"
                  required
                  value={validTo}
                  onChange={(e) => setValidTo(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="storageLocation">Physical USB Token Location</Label>
              <Input
                id="storageLocation"
                placeholder="e.g. Finance Safe Box #2"
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Certificate"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SettingsPageLayout>
  );
}
