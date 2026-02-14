"use client";

import { useState, useMemo, useRef } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { Plus, Search, Eye, EyeOff, Pencil, Trash2, Columns, ChevronUp, ChevronDown, Loader2, Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useCredentials,
  useDeleteCredential,
  useRevealPassword,
  type CredentialEntry,
  type CustomColumn,
} from "@/lib/hooks/useCredentials";
import { CredentialFormDialog } from "./CredentialFormDialog";
import { CustomColumnDialog } from "./CustomColumnDialog";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import { ImportPreviewDialog, type ImportRow } from "./ImportPreviewDialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import * as XLSX from "xlsx";

interface CredentialDataGridProps {
  orgId: string;
}

// Phone validation regex (must match backend)
const phoneNumberRegex = /^[+]?[\d\s\-()]+$/;

export function CredentialDataGrid({ orgId }: CredentialDataGridProps) {
  const { data, isLoading, error } = useCredentials(orgId);
  const deleteCredential = useDeleteCredential(orgId);
  const revealPassword = useRevealPassword();

  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [showColumnDialog, setShowColumnDialog] = useState(false);
  const [editingCredential, setEditingCredential] = useState<CredentialEntry | null>(null);
  const [deletingCredential, setDeletingCredential] = useState<CredentialEntry | null>(null);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [loadingPasswords, setLoadingPasswords] = useState<Record<string, boolean>>({});
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const credentials = data?.credentials || [];
  const customColumns = data?.customColumns || [];

  const handleRevealPassword = async (credentialId: string) => {
    if (revealedPasswords[credentialId]) {
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[credentialId];
        return next;
      });
      return;
    }

    setLoadingPasswords((prev) => ({ ...prev, [credentialId]: true }));
    try {
      const password = await revealPassword.mutateAsync(credentialId);
      if (password) {
        setRevealedPasswords((prev) => ({ ...prev, [credentialId]: password }));
        // Auto-hide after 30 seconds
        setTimeout(() => {
          setRevealedPasswords((prev) => {
            const next = { ...prev };
            delete next[credentialId];
            return next;
          });
        }, 30000);
      }
    } finally {
      setLoadingPasswords((prev) => ({ ...prev, [credentialId]: false }));
    }
  };

  // Export to Excel
  const handleExport = () => {
    setIsExporting(true);
    try {
      // Get filtered/sorted rows from the table
      const rowsToExport = table.getFilteredRowModel().rows.map((row) => row.original);

      // Build data array with headers
      const headers = [
        "Sl.No", "Company Name", "User ID", "Password", "App Ref No", "FSS License No", "Phone", "Email",
        ...customColumns.map((col) => col.columnName),
      ];

      const exportData = rowsToExport.map((cred) => [
        cred.serialNumber,
        cred.companyName,
        cred.userIdValue || "",
        cred.hasPassword ? "********" : "",
        cred.applicationRefNo || "",
        cred.fssLicenseNo || "",
        cred.phoneNumber || "",
        cred.mailId || "",
        ...customColumns.map((col) => cred.customValues?.[col.id] || ""),
      ]);

      const ws = XLSX.utils.aoa_to_sheet([headers, ...exportData]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Credentials");

      // Generate filename with timestamp
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const filename = `credentials-export-${orgId.slice(0, 8)}-${timestamp}.xlsx`;

      XLSX.writeFile(wb, filename);
      toast.success(`Exported ${rowsToExport.length} credentials to ${filename}`);
    } catch (error) {
      console.error("Export error:", error);
      toast.error("Failed to export credentials");
    } finally {
      setIsExporting(false);
    }
  };

  // Import from Excel
  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: "" });

        if (jsonData.length === 0) {
          toast.error("No data found in the Excel file");
          return;
        }

        // Map Excel columns to our fields
        const rows: ImportRow[] = jsonData.map((row, index) => {
          const companyName = String(row["Company Name"] ?? row["company_name"] ?? row["companyName"] ?? "").trim();
          const userIdValue = String(row["User ID"] ?? row["user_id"] ?? row["userIdValue"] ?? "").trim() || null;
          const password = String(row["Password"] ?? row["password"] ?? "").trim() || null;
          const applicationRefNo = String(row["App Ref No"] ?? row["Application Ref No"] ?? row["applicationRefNo"] ?? "").trim() || null;
          const fssLicenseNo = String(row["FSS License No"] ?? row["fssLicenseNo"] ?? "").trim() || null;
          const phoneNumber = String(row["Phone"] ?? row["Phone Number"] ?? row["phoneNumber"] ?? "").trim() || null;
          const mailId = String(row["Email"] ?? row["Mail ID"] ?? row["mailId"] ?? "").trim() || null;

          // Map custom columns
          const customValues: Record<string, string | null> = {};
          customColumns.forEach((col) => {
            const value = row[col.columnName];
            if (value !== undefined && value !== "") {
              customValues[col.id] = String(value).trim();
            }
          });

          // Validate
          let validationError: string | undefined;
          let isValid = true;

          if (!companyName) {
            validationError = "Company name is required";
            isValid = false;
          } else if (phoneNumber && !phoneNumberRegex.test(phoneNumber)) {
            validationError = "Invalid phone number format";
            isValid = false;
          } else if (mailId && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mailId)) {
            validationError = "Invalid email format";
            isValid = false;
          }

          return {
            rowIndex: index + 2, // +2 for 1-based and header row
            companyName,
            userIdValue,
            password,
            applicationRefNo,
            fssLicenseNo,
            phoneNumber,
            mailId,
            customValues,
            validationError,
            isValid,
          };
        });

        setImportRows(rows);
        setShowImportDialog(true);
      } catch (error) {
        console.error("Import error:", error);
        toast.error("Failed to read Excel file. Please check the file format.");
      }
    };
    reader.readAsArrayBuffer(file);

    // Reset the input so the same file can be selected again
    e.target.value = "";
  };

  const columns = useMemo<ColumnDef<CredentialEntry>[]>(() => {
    const baseColumns: ColumnDef<CredentialEntry>[] = [
      { accessorKey: "serialNumber", header: "Sl.No", size: 70, enableSorting: true },
      { accessorKey: "companyName", header: "Company Name", size: 180, enableSorting: true },
      { accessorKey: "userIdValue", header: "User ID", size: 150 },
      {
        id: "password",
        header: "Password",
        size: 150,
        cell: ({ row }) => {
          const id = row.original.id;
          const hasPassword = row.original.hasPassword;
          const revealed = revealedPasswords[id];
          const isLoading = loadingPasswords[id];

          if (!hasPassword) return <span className="text-muted-foreground">-</span>;

          return (
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm">{revealed || "••••••••"}</span>
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleRevealPassword(id)} disabled={isLoading}>
                {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </Button>
            </div>
          );
        },
      },
      { accessorKey: "applicationRefNo", header: "App Ref No", size: 120 },
      { accessorKey: "fssLicenseNo", header: "FSS License No", size: 130 },
      { accessorKey: "phoneNumber", header: "Phone", size: 120 },
      { accessorKey: "mailId", header: "Email", size: 180 },
    ];

    // Add custom columns
    const customCols: ColumnDef<CredentialEntry>[] = customColumns.map((col: CustomColumn) => ({
      id: `custom_${col.id}`,
      header: col.columnName,
      size: 120,
      cell: ({ row }) => {
        const value = row.original.customValues?.[col.id];
        return value || <span className="text-muted-foreground">-</span>;
      },
    }));

    // Actions column
    const actionsColumn: ColumnDef<CredentialEntry> = {
      id: "actions",
      header: "",
      size: 80,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setEditingCredential(row.original); setShowFormDialog(true); }}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => setDeletingCredential(row.original)}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    };

    return [...baseColumns, ...customCols, actionsColumn];
  }, [customColumns, revealedPasswords, loadingPasswords]);

  const table = useReactTable({
    data: credentials,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  if (error) {
    return <div className="p-8 text-center text-destructive">Error loading credentials: {error.message}</div>;
  }

  return (
    <div className="space-y-4">
      {/* Hidden file input for import */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        accept=".xlsx,.xls"
        className="hidden"
      />

      {/* Toolbar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search credentials..."
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleExport} disabled={isExporting || credentials.length === 0}>
            {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            Export
          </Button>
          <Button variant="outline" size="sm" onClick={handleImportClick}>
            <Upload className="mr-2 h-4 w-4" />
            Import
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowColumnDialog(true)}>
            <Columns className="mr-2 h-4 w-4" />
            Manage Columns
          </Button>
          <Button size="sm" onClick={() => { setEditingCredential(null); setShowFormDialog(true); }}>
            <Plus className="mr-2 h-4 w-4" />
            Add Credential
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    style={{ width: header.getSize() }}
                    className={cn(header.column.getCanSort() && "cursor-pointer select-none")}
                    onClick={header.column.getToggleSortingHandler()}
                  >
                    <div className="flex items-center gap-1">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      {header.column.getIsSorted() === "asc" && <ChevronUp className="h-3.5 w-3.5" />}
                      {header.column.getIsSorted() === "desc" && <ChevronDown className="h-3.5 w-3.5" />}
                    </div>
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  {columns.map((_, j) => (
                    <TableCell key={j}><Skeleton className="h-5 w-full" /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  {globalFilter ? "No credentials match your search." : "No credentials yet. Click 'Add Credential' to get started."}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Summary */}
      <div className="text-sm text-muted-foreground">
        {credentials.length} credential{credentials.length !== 1 ? "s" : ""} total
        {customColumns.length > 0 && ` • ${customColumns.length} custom column${customColumns.length !== 1 ? "s" : ""}`}
      </div>

      {/* Dialogs */}
      <CredentialFormDialog
        open={showFormDialog}
        onOpenChange={setShowFormDialog}
        orgId={orgId}
        credential={editingCredential}
        customColumns={customColumns}
      />
      <CustomColumnDialog
        open={showColumnDialog}
        onOpenChange={setShowColumnDialog}
        orgId={orgId}
        columns={customColumns}
      />
      <DeleteConfirmDialog
        open={!!deletingCredential}
        onOpenChange={(open) => !open && setDeletingCredential(null)}
        title="Delete Credential"
        description={`Are you sure you want to delete the credential for "${deletingCredential?.companyName}"? This action cannot be undone.`}
        onConfirm={() => {
          if (deletingCredential) {
            deleteCredential.mutate(deletingCredential.id);
            setDeletingCredential(null);
          }
        }}
        isLoading={deleteCredential.isPending}
      />
      <ImportPreviewDialog
        open={showImportDialog}
        onOpenChange={setShowImportDialog}
        orgId={orgId}
        rows={importRows}
        customColumns={customColumns}
      />
    </div>
  );
}
