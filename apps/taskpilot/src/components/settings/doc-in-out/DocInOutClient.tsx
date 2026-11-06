"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, FileText, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

type DocRecord = {
  id: string;
  direction: string;
  refNo: string;
  subject: string;
  sender: string | null;
  recipient: string | null;
  entryDate: string;
  dispatchDate: string | null;
  deliveryMode: string | null;
  trackingNumber: string | null;
  remarks: string | null;
};

export function DocInOutClient() {
  const [records, setRecords] = useState<DocRecord[]>([]);
  const [directionFilter, setDirectionFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form fields
  const [direction, setDirection] = useState("inward");
  const [refNo, setRefNo] = useState("");
  const [subject, setSubject] = useState("");
  const [sender, setSender] = useState("");
  const [recipient, setRecipient] = useState("");
  const [deliveryMode, setDeliveryMode] = useState("courier");
  const [trackingNumber, setTrackingNumber] = useState("");

  // Callers set `loading` first (it starts true, and the filter change below sets it).
  const loadRecords = async () => {
    try {
      const url = directionFilter === "all" ? "/api/doc-in-out" : `/api/doc-in-out?direction=${directionFilter}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.ok) {
        setRecords(data.records || []);
      }
    } catch {
      toast.error("Failed to load document register");
    } finally {
      setLoading(false);
    }
  };

  const [loadingFilter, setLoadingFilter] = useState(directionFilter);
  if (loadingFilter !== directionFilter) {
    setLoadingFilter(directionFilter);
    setLoading(true);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: loadRecords only sets state after its fetch resolves
    loadRecords();
  }, [directionFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refNo || !subject) {
      toast.error("Please fill in reference number and subject");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch("/api/doc-in-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction,
          refNo,
          subject,
          sender: sender || null,
          recipient: recipient || null,
          deliveryMode,
          trackingNumber: trackingNumber || null,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success("Document entry logged");
        setDialogOpen(false);
        setRefNo("");
        setSubject("");
        setSender("");
        setRecipient("");
        setTrackingNumber("");
        setLoading(true);
        loadRecords();
      } else {
        toast.error(data.error || "Failed to log entry");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this document record?")) return;
    try {
      const res = await fetch(`/api/doc-in-out/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.ok) {
        toast.success("Record deleted");
        setRecords((prev) => prev.filter((r) => r.id !== id));
      } else {
        toast.error(data.error || "Failed to delete");
      }
    } catch {
      toast.error("Failed to delete record");
    }
  };

  return (
    <SettingsPageLayout
      icon={FileText}
      title="Doc In-Out Register"
      description="Track inward and outward official correspondence, dispatches, and tracking numbers"
      maxWidth="full"
      variant="plain"
      actions={
        <Button onClick={() => setDialogOpen(true)} size="sm">
          <Plus className="mr-1.5 h-4 w-4" />
          Log Document
        </Button>
      }
    >
      <div className="flex items-center justify-between pb-3">
        <Tabs value={directionFilter} onValueChange={setDirectionFilter} className="w-[300px]">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="inward">Inward</TabsTrigger>
            <TabsTrigger value="outward">Outward</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead>Ref / Dispatch No.</TableHead>
              <TableHead>Subject</TableHead>
              <TableHead>Sender</TableHead>
              <TableHead>Recipient</TableHead>
              <TableHead>Mode & Tracking</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="w-[80px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                  Loading register...
                </TableCell>
              </TableRow>
            ) : records.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                  No correspondence records found. Click &ldquo;Log Document&rdquo; to add an entry.
                </TableCell>
              </TableRow>
            ) : (
              records.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    {r.direction === "inward" ? (
                      <Badge variant="secondary" className="gap-1 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        <ArrowDownLeft className="h-3 w-3" />
                        Inward
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="gap-1 bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                        <ArrowUpRight className="h-3 w-3" />
                        Outward
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.refNo}</TableCell>
                  <TableCell className="font-medium max-w-[200px] truncate">{r.subject}</TableCell>
                  <TableCell>{r.sender || "—"}</TableCell>
                  <TableCell>{r.recipient || "—"}</TableCell>
                  <TableCell>
                    <span className="capitalize">{r.deliveryMode || "Courier"}</span>
                    {r.trackingNumber ? ` (${r.trackingNumber})` : ""}
                  </TableCell>
                  <TableCell>{new Date(r.entryDate).toLocaleDateString()}</TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(r.id)}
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
            <DialogTitle>Log Physical / Official Document</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="direction">Register Type</Label>
                <select
                  id="direction"
                  value={direction}
                  onChange={(e) => setDirection(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="inward">Inward (Received)</option>
                  <option value="outward">Outward (Dispatched)</option>
                </select>
              </div>
              <div>
                <Label htmlFor="refNo">Ref / Inward / Outward No. *</Label>
                <Input
                  id="refNo"
                  required
                  placeholder="e.g. INW-2026-0042"
                  value={refNo}
                  onChange={(e) => setRefNo(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="subject">Subject / Description *</Label>
              <Input
                id="subject"
                required
                placeholder="e.g. Annual Audit Engagement Letter"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="sender">Sender Organization / Person</Label>
                <Input
                  id="sender"
                  placeholder="e.g. Deloitte India"
                  value={sender}
                  onChange={(e) => setSender(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="recipient">Recipient</Label>
                <Input
                  id="recipient"
                  placeholder="e.g. Finance Team"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="deliveryMode">Delivery Mode</Label>
                <select
                  id="deliveryMode"
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="courier">Courier (BlueDart / DTDC)</option>
                  <option value="speed_post">Speed Post / India Post</option>
                  <option value="hand">Hand Delivery</option>
                  <option value="email">Official Email</option>
                </select>
              </div>
              <div>
                <Label htmlFor="trackingNumber">AWB / Tracking Number</Label>
                <Input
                  id="trackingNumber"
                  placeholder="e.g. 5429104821"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Log Document"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SettingsPageLayout>
  );
}
