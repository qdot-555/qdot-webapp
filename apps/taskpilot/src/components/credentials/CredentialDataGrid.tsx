"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  Plus,
  Search,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  Columns,
  ChevronUp,
  ChevronDown,
  Download,
  Upload,
  PanelLeft,
  LayoutList,
  ChevronsUpDown,
  FolderPlus,
  MoreHorizontal,
  ExternalLink,
  Copy,
  KeyRound,
  ClipboardCopy,
  Globe,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useCredentials,
  useCredentialTypes,
  useDeleteCredential,
  useRevealPassword,
  useUserPreferences,
  useUpdateUserPreferences,
  type CredentialEntry,
  type CredentialType,
  type CredentialTypeColumn,
  type CustomColumn,
} from "@/lib/hooks";
import { CredentialFormDialog } from "./CredentialFormDialog";
import { CredentialTypeFormDialog } from "./CredentialTypeFormDialog";
import { CustomColumnDialog } from "./CustomColumnDialog";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import { ExportConfirmDialog } from "./ExportConfirmDialog";
import { ImportPreviewDialog, type ImportRow } from "./ImportPreviewDialog";
import { ConfigureUrlDialog } from "./ConfigureUrlDialog";
import {
  copyToClipboard,
  formatLoginPack,
  openUrlInNewTab,
  resolveLaunchUrl,
} from "./credentialRowActions";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import * as XLSX from "xlsx";

interface CredentialDataGridProps {
  orgId: string;
}

const phoneNumberRegex = /^[+]?[\d\s\-()]+$/;

const FIXED_KEYS: Record<string, keyof CredentialEntry> = {
  companyName: "companyName",
  userIdValue: "userIdValue",
  applicationRefNo: "applicationRefNo",
  fssLicenseNo: "fssLicenseNo",
  phoneNumber: "phoneNumber",
  mailId: "mailId",
  notes: "notes",
};

function getCellValue(entry: CredentialEntry, col: CredentialTypeColumn): string | null {
  if (col.columnKey === "password") {
    return entry.hasPassword ? "••••••••" : null;
  }
  if (FIXED_KEYS[col.columnKey]) {
    const val = entry[FIXED_KEYS[col.columnKey]];
    return typeof val === "string" ? val : null;
  }
  return entry.customValues?.[col.id] ?? null;
}

export function CredentialDataGrid({ orgId }: CredentialDataGridProps) {
  const { data: typesData, isLoading: typesLoading } = useCredentialTypes();
  const types = typesData ?? [];
  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(null);

  useEffect(() => {
    if (types.length > 0 && !selectedTypeId) {
      setSelectedTypeId(types[0].id);
    }
  }, [types, selectedTypeId]);

  const selectedType = types.find((t) => t.id === selectedTypeId);
  const typeColumns = selectedType?.columns ?? [];

  const { data, isLoading, error } = useCredentials(orgId, selectedTypeId);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const { data: allData } = useCredentials(orgId, undefined, { enabled: showExportDialog });
  const deleteCredential = useDeleteCredential(orgId);
  const revealPassword = useRevealPassword();
  const { data: preferences } = useUserPreferences();
  const updatePreferences = useUpdateUserPreferences();

  const navLayout = preferences?.credential_manager?.nav_layout ?? "sidebar";

  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [showColumnDialog, setShowColumnDialog] = useState(false);
  const [editingCredential, setEditingCredential] = useState<CredentialEntry | null>(null);
  const [deletingCredential, setDeletingCredential] = useState<CredentialEntry | null>(null);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [loadingPasswords, setLoadingPasswords] = useState<Record<string, boolean>>({});
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [showTypeFormDialog, setShowTypeFormDialog] = useState(false);
  const [exportAllMode, setExportAllMode] = useState(false);
  const [selectedExportTypeIds, setSelectedExportTypeIds] = useState<string[]>([]);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [showConfigureUrl, setShowConfigureUrl] = useState(false);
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

  const handleOpenSite = () => {
    if (!selectedType) {
      toast.error("Select a credential type first");
      return;
    }
    const url = resolveLaunchUrl(selectedType);
    if (url) {
      if (!openUrlInNewTab(url)) {
        toast.error("Couldn't open the site. Check your popup blocker.");
      }
      return;
    }
    setShowConfigureUrl(true);
  };

  const handleEditSiteUrl = () => {
    if (!selectedType) {
      toast.error("Select a credential type first");
      return;
    }
    setShowConfigureUrl(true);
  };

  const handleUrlSaved = (savedUrl: string, options: { launch: boolean }) => {
    if (!options.launch) {
      toast.success("Site URL updated");
      return;
    }
    if (!openUrlInNewTab(savedUrl)) {
      toast.error("URL saved, but the site couldn't open. Check your popup blocker.");
      return;
    }
    toast.success("URL saved and site launched");
  };

  const handleCopyText = async (text: string, label: string) => {
    const ok = await copyToClipboard(text);
    if (ok) toast.success(`${label} copied to clipboard`);
    else toast.error(`Failed to copy ${label.toLowerCase()}`);
  };

  /**
   * Returns the password for a credential, fetching it via the reveal flow if
   * not already cached locally. Does not mutate persistent unmask state.
   */
  const ensurePassword = async (entry: CredentialEntry): Promise<string | null> => {
    if (!entry.hasPassword) return null;
    if (revealedPasswords[entry.id]) return revealedPasswords[entry.id];
    try {
      return await revealPassword.mutateAsync(entry.id);
    } catch {
      return null;
    }
  };

  const handleCopyUsername = async (entry: CredentialEntry) => {
    if (!entry.userIdValue) {
      toast.error("No username on this credential");
      return;
    }
    await handleCopyText(entry.userIdValue, "Username");
  };

  const handleCopyPassword = async (entry: CredentialEntry) => {
    if (!entry.hasPassword) {
      toast.error("No password on this credential");
      return;
    }
    const pwd = await ensurePassword(entry);
    if (!pwd) {
      toast.error("Failed to retrieve password");
      return;
    }
    await handleCopyText(pwd, "Password");
  };

  const handleCopyLoginPack = async (entry: CredentialEntry) => {
    const pwd = entry.hasPassword ? await ensurePassword(entry) : null;
    const text = formatLoginPack(entry.userIdValue, pwd);
    if (!text) {
      toast.error("No username or password to copy");
      return;
    }
    await handleCopyText(text, "Login details");
  };

  const toggleLayout = () => {
    const next = navLayout === "sidebar" ? "dropdown" : "sidebar";
    updatePreferences.mutate({ credential_manager: { nav_layout: next } });
  };

  const performExport = (passwordMap: Record<string, string>, rows: CredentialEntry[], cols: CredentialTypeColumn[], sheetName: string) => {
    const headers = ["Sl.No", ...cols.map((c) => c.columnName)];
    const exportData = rows.map((cred) => {
      const row: (string | number)[] = [cred.serialNumber];
      cols.forEach((col) => {
        if (col.columnKey === "password") {
          row.push(cred.hasPassword ? (passwordMap[cred.id] ?? "********") : "");
        } else {
          row.push(getCellValue(cred, col) ?? "");
        }
      });
      return row;
    });
    return XLSX.utils.aoa_to_sheet([headers, ...exportData]);
  };

  const allCredentials = allData?.credentials ?? [];

  const handleExportWithoutPasswords = () => {
    setIsExporting(true);
    try {
      if (exportAllMode && selectedExportTypeIds.length > 0) {
        const wb = XLSX.utils.book_new();
        const typesToExport = types.filter((t) => selectedExportTypeIds.includes(t.id));
        for (const type of typesToExport) {
          const typeCreds = allCredentials.filter((c) => c.credentialTypeId === type.id);
          const ws = performExport({}, typeCreds, type.columns, type.name);
          XLSX.utils.book_append_sheet(wb, ws, type.name.slice(0, 31));
        }
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        XLSX.writeFile(wb, `credentials-export-${orgId.slice(0, 8)}-${timestamp}.xlsx`);
        toast.success(`Exported ${typesToExport.length} credential type${typesToExport.length !== 1 ? "s" : ""}`);
      } else {
        const rowsToExport = credentials;
        const ws = performExport({}, rowsToExport, typeColumns, selectedType?.name ?? "Credentials");
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, (selectedType?.name ?? "Credentials").slice(0, 31));
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        XLSX.writeFile(wb, `credentials-${selectedType?.slug ?? "export"}-${orgId.slice(0, 8)}-${timestamp}.xlsx`);
        toast.success(`Exported ${rowsToExport.length} credentials`);
      }
    } catch (err) {
      console.error("Export error:", err);
      toast.error("Failed to export credentials");
    } finally {
      setIsExporting(false);
      setShowExportDialog(false);
      setExportAllMode(false);
      setSelectedExportTypeIds([]);
    }
  };

  const handleExportWithPasswords = async () => {
    setIsExporting(true);
    try {
      const rowsToExport = exportAllMode ? allCredentials : credentials;
      const credsWithPass = rowsToExport.filter((c) => c.hasPassword);
      const passwordMap: Record<string, string> = {};
      for (const cred of credsWithPass) {
        try {
          const p = await revealPassword.mutateAsync(cred.id);
          if (p) passwordMap[cred.id] = p;
        } catch {
          toast.error(`Failed to reveal password for ${cred.companyName}`);
        }
      }
      if (exportAllMode && selectedExportTypeIds.length > 0) {
        const wb = XLSX.utils.book_new();
        const typesToExport = types.filter((t) => selectedExportTypeIds.includes(t.id));
        for (const type of typesToExport) {
          const typeCreds = allCredentials.filter((c) => c.credentialTypeId === type.id);
          const ws = performExport(passwordMap, typeCreds, type.columns, type.name);
          XLSX.utils.book_append_sheet(wb, ws, type.name.slice(0, 31));
        }
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        XLSX.writeFile(wb, `credentials-export-${orgId.slice(0, 8)}-${timestamp}.xlsx`);
        toast.success(`Exported ${typesToExport.length} credential type${typesToExport.length !== 1 ? "s" : ""}`);
      } else {
        const ws = performExport(passwordMap, rowsToExport, typeColumns, selectedType?.name ?? "Credentials");
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, (selectedType?.name ?? "Credentials").slice(0, 31));
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        XLSX.writeFile(wb, `credentials-${selectedType?.slug ?? "export"}-${orgId.slice(0, 8)}-${timestamp}.xlsx`);
        toast.success(`Exported ${rowsToExport.length} credentials`);
      }
    } catch (err) {
      console.error("Export error:", err);
      toast.error("Failed to export credentials");
    } finally {
      setIsExporting(false);
      setShowExportDialog(false);
      setExportAllMode(false);
      setSelectedExportTypeIds([]);
    }
  };

  const handleExportClick = () => {
    setExportAllMode(false);
    setSelectedExportTypeIds([]);
    setShowExportDialog(true);
  };

  const handleExportAllChange = (checked: boolean) => {
    setExportAllMode(checked);
    if (checked && selectedExportTypeIds.length === 0) {
      setSelectedExportTypeIds(types.map((t) => t.id));
    } else if (!checked) {
      setSelectedExportTypeIds([]);
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const COLUMN_MAPPINGS: Record<string, string[]> = {
    companyName: ["Company Name", "Assessee Name", "Name", "Name of the firm", "Trade Name", "Particulars", "Name Of the Company"],
    userIdValue: ["User ID", "User Name", "Traces User ID", "UserName", "User Id"],
    password: ["Password", "Pasword"],
    phoneNumber: ["Phone", "Phone Number", "Mobile No", "Mobile Number"],
    mailId: ["Email", "Mail Id", "Email Id", "E Mail", "Email.ID"],
    applicationRefNo: ["App Ref No", "Application Ref No", "Application Reference Number", "Acknowledge No", "Enrolment No"],
    fssLicenseNo: ["FSS License No", "FSS License No"],
  };

  const mapExcelRowToImport = (row: Record<string, unknown>, typeCols: CredentialTypeColumn[]) => {
    const getVal = (keys: string[]): string | null => {
      for (const k of keys) {
        const v = row[k];
        if (v !== undefined && v !== "" && v !== null) return String(v).trim();
      }
      return null;
    };

    const companyName = getVal(COLUMN_MAPPINGS.companyName) ?? getVal(["Name", "Assessee Name", "Company Name"]) ?? "";
    const userIdValue = getVal(COLUMN_MAPPINGS.userIdValue) ?? getVal(["User ID", "User Name"]) ?? null;
    const password = getVal(COLUMN_MAPPINGS.password) ?? null;
    const phoneNumber = getVal(COLUMN_MAPPINGS.phoneNumber) ?? null;
    const mailId = getVal(COLUMN_MAPPINGS.mailId) ?? null;
    const applicationRefNo = getVal(COLUMN_MAPPINGS.applicationRefNo) ?? null;
    const fssLicenseNo = getVal(COLUMN_MAPPINGS.fssLicenseNo) ?? null;

    const customValues: Record<string, string | null> = {};
    for (const col of typeCols) {
      if (col.columnKey === "custom") {
        const v = getVal([col.columnName]);
        if (v) customValues[col.id] = v;
      } else if (!["companyName", "userIdValue", "password", "phoneNumber", "mailId", "applicationRefNo", "fssLicenseNo", "notes"].includes(col.columnKey)) {
        const v = getVal([col.columnName]);
        if (v) customValues[col.id] = v;
      }
    }

    let validationError: string | undefined;
    let isValid = true;
    if (!companyName) {
      validationError = "Company/Name is required";
      isValid = false;
    } else if (phoneNumber && !phoneNumberRegex.test(phoneNumber)) {
      validationError = "Invalid phone number format";
      isValid = false;
    } else if (mailId && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mailId)) {
      validationError = "Invalid email format";
      isValid = false;
    }

    return {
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

        const rows: ImportRow[] = jsonData.map((row, index) => {
          const mapped = mapExcelRowToImport(row, typeColumns);
          return {
            rowIndex: index + 2,
            ...mapped,
          };
        });

        setImportRows(rows);
        setShowImportDialog(true);
      } catch (err) {
        console.error("Import error:", err);
        toast.error("Failed to read Excel file. Please check the file format.");
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = "";
  };

  const typeSiteUrl = resolveLaunchUrl(selectedType);

  const columns = useMemo<ColumnDef<CredentialEntry>[]>(() => {
    if (typeColumns.length === 0) {
      return [
        { accessorKey: "serialNumber", header: "Sl.No", size: 70 },
        { accessorKey: "companyName", header: "Company Name", size: 180 },
        { id: "actions", header: "", size: 80, cell: () => null },
      ];
    }

    const visibleTypeColumns = typeColumns.filter((col) => col.columnType !== "url");

    const dataCols: ColumnDef<CredentialEntry>[] = [
      { accessorKey: "serialNumber", header: "Sl.No", size: 70, enableSorting: true },
      ...visibleTypeColumns.map((col): ColumnDef<CredentialEntry> => {
        if (col.columnKey === "password") {
          return {
            id: `col_${col.id}`,
            header: col.columnName,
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
                    {isLoading ? (
                      <LoadingSpinner size="sm" className="h-3.5 w-3.5" />
                    ) : revealed ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              );
            },
          };
        }
        return {
          id: `col_${col.id}`,
          header: col.columnName,
          size: 120,
          cell: ({ row }) => {
            const val = getCellValue(row.original, col);
            return val || <span className="text-muted-foreground">-</span>;
          },
        };
      }),
    ];

    const actionsColumn: ColumnDef<CredentialEntry> = {
      id: "actions",
      header: "",
      size: 60,
      cell: ({ row }) => {
        const entry = row.original;
        const hasUsername = !!entry.userIdValue;
        const hasLoginInfo = hasUsername || entry.hasPassword;
        const openSiteLabel = typeSiteUrl ? "Open site" : "Configure & open site";
        return (
          <div className="flex items-center justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Row actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={handleOpenSite}>
                  <ExternalLink className="mr-2 h-4 w-4" />
                  {openSiteLabel}
                </DropdownMenuItem>
                {typeSiteUrl ? (
                  <DropdownMenuItem onClick={handleEditSiteUrl}>
                    <Globe className="mr-2 h-4 w-4" />
                    Edit site URL
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onClick={() => handleCopyUsername(entry)}
                  disabled={!hasUsername}
                >
                  <Copy className="mr-2 h-4 w-4" />
                  Copy username
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleCopyPassword(entry)}
                  disabled={!entry.hasPassword}
                >
                  <KeyRound className="mr-2 h-4 w-4" />
                  Copy password
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleCopyLoginPack(entry)}
                  disabled={!hasLoginInfo}
                >
                  <ClipboardCopy className="mr-2 h-4 w-4" />
                  Copy login pack
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    setEditingCredential(entry);
                    setShowFormDialog(true);
                  }}
                >
                  <Pencil className="mr-2 h-4 w-4" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setDeletingCredential(entry)}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    };

    return [...dataCols, actionsColumn];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeColumns, revealedPasswords, loadingPasswords, typeSiteUrl]);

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
    <div className="flex gap-4">
      <input type="file" ref={fileInputRef} onChange={handleFileSelect} accept=".xlsx,.xls" className="hidden" />

      {/* Sidebar or Dropdown for type selection */}
      {navLayout === "sidebar" && (
        <div className="flex w-52 shrink-0 flex-col gap-2 rounded-md border bg-muted/30 p-2">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-sm font-medium">Credential Types</span>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={toggleLayout} title="Switch to dropdown view">
              <LayoutList className="h-4 w-4" />
            </Button>
          </div>
          <ScrollArea className="h-[calc(100vh-340px)] min-h-[120px]">
            {typesLoading ? (
              <div className="space-y-1 p-2 pr-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            ) : (
              <div className="space-y-0.5 pr-4">
                {types.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setSelectedTypeId(t.id)}
                    className={cn(
                      "w-full rounded-md px-3 py-2 text-left text-sm transition-colors",
                      selectedTypeId === t.id
                        ? "bg-primary text-primary-foreground"
                        : "hover:bg-muted"
                    )}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
          <Button
            variant="ghost"
            className="mt-2 w-full justify-start gap-2 shrink-0 border-t pt-2 text-muted-foreground hover:text-foreground"
            onClick={() => setShowTypeFormDialog(true)}
          >
            <FolderPlus className="h-4 w-4" />
            Add custom type
          </Button>
        </div>
      )}

      <div className={cn("flex-1 space-y-4", navLayout === "dropdown" && "w-full")}>
        {navLayout === "dropdown" && (
          <div className="flex items-center gap-2">
            <Popover open={typeDropdownOpen} onOpenChange={setTypeDropdownOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" role="combobox" className="w-[280px] justify-between">
                {selectedType ? selectedType.name : "Select type..."}
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[280px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search types..." />
                <CommandList>
                  <CommandEmpty>No type found.</CommandEmpty>
                  <CommandGroup heading="Add new">
                    <CommandItem
                      value="Add custom type"
                      onSelect={() => {
                        setTypeDropdownOpen(false);
                        setShowTypeFormDialog(true);
                      }}
                      className="text-muted-foreground"
                    >
                      <FolderPlus className="mr-2 h-4 w-4" />
                      Add custom type
                    </CommandItem>
                  </CommandGroup>
                  <CommandGroup heading="Types">
                    {types.map((t) => (
                      <CommandItem
                        key={t.id}
                        value={t.name}
                        onSelect={() => {
                          setSelectedTypeId(t.id);
                          setTypeDropdownOpen(false);
                        }}
                      >
                        {t.name}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <Button variant="ghost" size="icon" onClick={toggleLayout} title="Switch to sidebar view">
            <PanelLeft className="h-4 w-4" />
          </Button>
          </div>
        )}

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
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportClick}
              loading={isExporting}
              loadingText="Exporting..."
              disabled={isExporting || credentials.length === 0}
            >
              <Download className="mr-2 h-4 w-4" />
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
                    {globalFilter ? "No credentials match your search." : `No credentials for ${selectedType?.name ?? "this type"} yet. Add one or import from Excel.`}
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

        <div className="text-sm text-muted-foreground">
          {credentials.length} credential{credentials.length !== 1 ? "s" : ""} in {selectedType?.name ?? "—"}
        </div>
      </div>

      <CredentialFormDialog
        open={showFormDialog}
        onOpenChange={setShowFormDialog}
        orgId={orgId}
        credential={editingCredential}
        credentialTypeId={selectedTypeId}
        typeColumns={typeColumns}
        customColumns={customColumns}
      />
      <CredentialTypeFormDialog
        open={showTypeFormDialog}
        onOpenChange={setShowTypeFormDialog}
        onSuccess={(typeId) => setSelectedTypeId(typeId)}
      />
      <CustomColumnDialog open={showColumnDialog} onOpenChange={setShowColumnDialog} orgId={orgId} columns={customColumns} />
      <DeleteConfirmDialog
        open={!!deletingCredential}
        onOpenChange={(open) => !open && setDeletingCredential(null)}
        title="Delete Credential"
        description={`Are you sure you want to delete the credential for "${deletingCredential?.companyName}"? This action cannot be undone.`}
        onConfirm={() => {
          if (!deletingCredential || deleteCredential.isPending) return;
          const id = deletingCredential.id;
          void deleteCredential.mutateAsync(id).then(
            () => setDeletingCredential(null),
            () => {
              /* keep dialog open on error; toast handled by mutation hook */
            }
          );
        }}
        isLoading={deleteCredential.isPending}
      />
      <ImportPreviewDialog
        open={showImportDialog}
        onOpenChange={setShowImportDialog}
        orgId={orgId}
        credentialTypeId={selectedTypeId ?? undefined}
        rows={importRows}
        typeColumns={typeColumns}
        customColumns={customColumns}
      />
      <ConfigureUrlDialog
        open={showConfigureUrl}
        onOpenChange={setShowConfigureUrl}
        type={selectedType ?? null}
        onSaved={handleUrlSaved}
      />
      <ExportConfirmDialog
        open={showExportDialog}
        onOpenChange={(open) => {
          if (!open) {
            setExportAllMode(false);
            setSelectedExportTypeIds([]);
          }
          setShowExportDialog(open);
        }}
        credentialCount={credentials.length}
        onExportWithoutPasswords={handleExportWithoutPasswords}
        onExportWithPasswords={handleExportWithPasswords}
        isExporting={isExporting}
        showExportAllOption={types.length > 1}
        exportAllMode={exportAllMode}
        onExportAllChange={handleExportAllChange}
        types={types.map((t) => ({ id: t.id, name: t.name, slug: t.slug }))}
        selectedTypeIds={selectedExportTypeIds}
        onSelectedTypeIdsChange={setSelectedExportTypeIds}
      />
    </div>
  );
}
