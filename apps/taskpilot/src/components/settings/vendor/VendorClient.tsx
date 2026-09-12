"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, Store, Search } from "lucide-react";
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

type Vendor = {
  id: string;
  name: string;
  contactPerson: string | null;
  email: string | null;
  phoneNumber: string | null;
  address: string | null;
  gstin: string | null;
  pan: string | null;
  paymentTerms: string | null;
  servicesProvided: string | null;
  isActive: boolean;
};

export function VendorClient() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form fields
  const [name, setName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("Net 30");
  const [servicesProvided, setServicesProvided] = useState("");

  const loadVendors = async () => {
    try {
      setLoading(true);
      const url = search ? `/api/vendors?q=${encodeURIComponent(search)}` : "/api/vendors";
      const res = await fetch(url);
      const data = await res.json();
      if (data.ok) {
        setVendors(data.vendors || []);
      }
    } catch {
      toast.error("Failed to load vendors");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadVendors();
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) {
      toast.error("Vendor name is required");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch("/api/vendors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          contactPerson: contactPerson || null,
          email: email || null,
          phoneNumber: phoneNumber || null,
          gstin: gstin || null,
          pan: pan || null,
          paymentTerms: paymentTerms || null,
          servicesProvided: servicesProvided || null,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success("Vendor added successfully");
        setDialogOpen(false);
        setName("");
        setContactPerson("");
        setEmail("");
        setPhoneNumber("");
        setGstin("");
        setPan("");
        setServicesProvided("");
        loadVendors();
      } else {
        toast.error(data.error || "Failed to add vendor");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this vendor?")) return;
    try {
      const res = await fetch(`/api/vendors/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.ok) {
        toast.success("Vendor deleted");
        setVendors((prev) => prev.filter((v) => v.id !== id));
      } else {
        toast.error(data.error || "Failed to delete");
      }
    } catch {
      toast.error("Failed to delete vendor");
    }
  };

  return (
    <SettingsPageLayout
      icon={Store}
      title="Vendor Management"
      description="Manage suppliers, service providers, procurement contracts, and tax details"
      maxWidth="full"
      variant="plain"
      actions={
        <Button onClick={() => setDialogOpen(true)} size="sm">
          <Plus className="mr-1.5 h-4 w-4" />
          Add Vendor
        </Button>
      }
    >
      <div className="flex items-center justify-between pb-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search vendors by name, GSTIN, PAN..."
            className="pl-8 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Vendor Name</TableHead>
              <TableHead>Contact Person</TableHead>
              <TableHead>Email & Phone</TableHead>
              <TableHead>GSTIN / PAN</TableHead>
              <TableHead>Services / Goods</TableHead>
              <TableHead>Payment Terms</TableHead>
              <TableHead className="w-[80px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                  Loading vendors...
                </TableCell>
              </TableRow>
            ) : vendors.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                  No vendors found. Click &ldquo;Add Vendor&rdquo; to add your first supplier.
                </TableCell>
              </TableRow>
            ) : (
              vendors.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-medium">{v.name}</TableCell>
                  <TableCell>{v.contactPerson || "—"}</TableCell>
                  <TableCell>
                    <div className="text-xs space-y-0.5">
                      {v.email && <div>{v.email}</div>}
                      {v.phoneNumber && <div className="text-muted-foreground">{v.phoneNumber}</div>}
                      {!v.email && !v.phoneNumber && "—"}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="font-mono text-xs space-y-0.5">
                      {v.gstin && <div>{v.gstin}</div>}
                      {v.pan && <div className="text-muted-foreground">{v.pan}</div>}
                      {!v.gstin && !v.pan && "—"}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate">{v.servicesProvided || "—"}</TableCell>
                  <TableCell>{v.paymentTerms || "Net 30"}</TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(v.id)}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add New Vendor</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4 pt-2">
            <div>
              <Label htmlFor="vname">Vendor / Supplier Legal Name *</Label>
              <Input
                id="vname"
                required
                placeholder="e.g. Acme Tech Solutions Pvt Ltd"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="contactPerson">Contact Person</Label>
                <Input
                  id="contactPerson"
                  placeholder="e.g. R. K. Gupta"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="phoneNumber">Phone Number</Label>
                <Input
                  id="phoneNumber"
                  placeholder="e.g. +91 98765 43210"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="vemail">Email Address</Label>
              <Input
                id="vemail"
                type="email"
                placeholder="e.g. billing@acmetech.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="vgstin">GSTIN</Label>
                <Input
                  id="vgstin"
                  placeholder="e.g. 27AABCU9603R1ZM"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="vpan">PAN</Label>
                <Input
                  id="vpan"
                  placeholder="e.g. ABCDE1234F"
                  value={pan}
                  onChange={(e) => setPan(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="paymentTerms">Payment Terms</Label>
                <Input
                  id="paymentTerms"
                  placeholder="e.g. Net 15 / Net 30"
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="servicesProvided">Goods / Services</Label>
                <Input
                  id="servicesProvided"
                  placeholder="e.g. Cloud Hosting, Hardware"
                  value={servicesProvided}
                  onChange={(e) => setServicesProvided(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Vendor"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SettingsPageLayout>
  );
}
