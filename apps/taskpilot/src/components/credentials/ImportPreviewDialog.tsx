"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AlertCircle, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import {
  credentialKeys,
  type CustomColumn,
  type CredentialTypeColumn,
} from "@/lib/hooks/useCredentials";

export interface ImportRow {
  rowIndex: number;
  customerId?: string | null;
  matchedCustomerName?: string | null;
  companyName: string;
  userIdValue?: string | null;
  password?: string | null;
  applicationRefNo?: string | null;
  fssLicenseNo?: string | null;
  phoneNumber?: string | null;
  mailId?: string | null;
  notes?: string | null;
  customValues?: Record<string, string | null>;
  validationError?: string;
  isValid: boolean;
}

interface ImportPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  credentialTypeId?: string;
  customerId?: string | null;
  rows: ImportRow[];
  typeColumns?: CredentialTypeColumn[];
  customColumns: CustomColumn[];
}

export function ImportPreviewDialog({
  open,
  onOpenChange,
  orgId,
  credentialTypeId,
  customerId,
  rows,
  typeColumns = [],
  customColumns,
}: ImportPreviewDialogProps) {
  const [isImporting, setIsImporting] = useState(false);
  const [importResults, setImportResults] = useState<{ success: number; failed: number } | null>(
    null
  );
  const queryClient = useQueryClient();

  const validRows = rows.filter((r) => r.isValid);
  const invalidRows = rows.filter((r) => !r.isValid);

  const handleImport = async () => {
    if (validRows.length === 0) {
      toast.error("No valid rows to import");
      return;
    }

    setIsImporting(true);
    try {
      const credentials = validRows.map((r) => ({
        customerId: r.customerId ?? customerId!,
        companyName: r.companyName,
        userIdValue: r.userIdValue || null,
        password: r.password || null,
        applicationRefNo: r.applicationRefNo || null,
        fssLicenseNo: r.fssLicenseNo || null,
        phoneNumber: r.phoneNumber || null,
        mailId: r.mailId || null,
        notes: r.notes || null,
        customValues: r.customValues || {},
      }));

      const res = await fetch("/api/credentials/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId,
          credentialTypeId: credentialTypeId || undefined,
          customerId: customerId || undefined,
          credentials,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Import failed");
      }

      setImportResults({ success: data.summary.success, failed: data.summary.failed });
      queryClient.invalidateQueries({ queryKey: credentialKeys.lists() });

      if (data.summary.failed === 0) {
        toast.success(`Successfully imported ${data.summary.success} credentials`);
        onOpenChange(false);
      } else {
        toast.warning(
          `Imported ${data.summary.success} credentials, ${data.summary.failed} failed`
        );
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Import failed";
      toast.error(msg);
    } finally {
      setIsImporting(false);
    }
  };

  const handleClose = () => {
    setImportResults(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[90vh] max-w-4xl">
        <DialogHeader>
          <DialogTitle>Import Preview</DialogTitle>
          <DialogDescription>
            Review the data before importing. {validRows.length} valid row
            {validRows.length !== 1 ? "s" : ""} will be imported.
            {invalidRows.length > 0 && (
              <span className="ml-1 text-destructive">
                {invalidRows.length} row{invalidRows.length !== 1 ? "s" : ""} with errors will be
                skipped.
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        {importResults ? (
          <div className="space-y-4 py-8 text-center">
            <CheckCircle2 className="mx-auto h-16 w-16 text-green-500" />
            <div>
              <p className="text-lg font-semibold">Import Complete</p>
              <p className="text-muted-foreground">
                {importResults.success} imported successfully
                {importResults.failed > 0 && `, ${importResults.failed} failed`}
              </p>
            </div>
            <Button onClick={handleClose}>Close</Button>
          </div>
        ) : (
          <>
            <ScrollArea className="h-[400px] rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">Status</TableHead>
                    <TableHead className="w-12">#</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Company Name</TableHead>
                    <TableHead>User ID</TableHead>
                    <TableHead>Password</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Email</TableHead>
                    {typeColumns.map((col) => (
                      <TableHead key={col.id}>{col.columnName}</TableHead>
                    ))}
                    {customColumns.map((col) => (
                      <TableHead key={col.id}>{col.columnName}</TableHead>
                    ))}
                    <TableHead>Error</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.rowIndex} className={row.isValid ? "" : "bg-destructive/5"}>
                      <TableCell>
                        {row.isValid ? (
                          <CheckCircle2 className="h-4 w-4 text-green-500" />
                        ) : (
                          <AlertCircle className="h-4 w-4 text-destructive" />
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{row.rowIndex}</TableCell>
                      <TableCell>
                        {row.matchedCustomerName ? (
                          <span className="text-sm font-medium">{row.matchedCustomerName}</span>
                        ) : (
                          <Badge variant="outline" className="text-xs text-destructive">
                            Not matched
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="font-medium">{row.companyName || "-"}</TableCell>
                      <TableCell>{row.userIdValue || "-"}</TableCell>
                      <TableCell>{row.password ? "••••••••" : "-"}</TableCell>
                      <TableCell>{row.phoneNumber || "-"}</TableCell>
                      <TableCell>{row.mailId || "-"}</TableCell>
                      {typeColumns.map((col) => (
                        <TableCell key={col.id}>{row.customValues?.[col.id] || "-"}</TableCell>
                      ))}
                      {customColumns.map((col) => (
                        <TableCell key={col.id}>{row.customValues?.[col.id] || "-"}</TableCell>
                      ))}
                      <TableCell>
                        {row.validationError && (
                          <Badge variant="destructive" className="text-xs">
                            {row.validationError}
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>

            {invalidRows.length > 0 && (
              <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/20">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span className="text-sm text-amber-800 dark:text-amber-200">
                  {invalidRows.length} row{invalidRows.length !== 1 ? "s" : ""} will be skipped due
                  to validation errors.
                </span>
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={handleClose} disabled={isImporting}>
                Cancel
              </Button>
              <Button
                onClick={handleImport}
                loading={isImporting}
                loadingText={`Importing ${validRows.length} credential${validRows.length !== 1 ? "s" : ""}...`}
                disabled={isImporting || validRows.length === 0}
              >
                Import {validRows.length} Credential{validRows.length !== 1 ? "s" : ""}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
