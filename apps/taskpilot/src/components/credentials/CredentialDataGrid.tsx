"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  Users,
  Layers,
  Building2,
  Check,
  Mail,
  Phone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import { CustomerPicker } from "@/components/customers/CustomerPicker";
import { useCustomers } from "@/lib/hooks/useCustomers";
import {
  filterCustomers,
  sortCustomersByName,
  toCustomerLite,
  type CustomerLite,
} from "@/lib/customer-lite";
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
  resolveEntryLaunchUrl,
  resolveLaunchUrl,
} from "./credentialRowActions";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import * as XLSX from "xlsx";

interface CredentialDataGridProps {
  orgId: string;
  initialCustomerId?: string | null;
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

const COLUMN_MAPPINGS: Record<string, string[]> = {
  customerName: ["Customer", "Customer Name", "Client", "Client Name"],
  companyName: [
    "Company Name",
    "Assessee Name",
    "Name",
    "Name of the firm",
    "Trade Name",
    "Particulars",
    "Name Of the Company",
  ],
  userIdValue: ["User ID", "User Name", "Traces User ID", "UserName", "User Id"],
  password: ["Password", "Pasword"],
  phoneNumber: ["Phone", "Phone Number", "Mobile No", "Mobile Number"],
  mailId: ["Email", "Mail Id", "Email Id", "E Mail", "Email.ID"],
  applicationRefNo: [
    "App Ref No",
    "Application Ref No",
    "Application Reference Number",
    "Acknowledge No",
    "Enrolment No",
    "GSTIN",
    "TAN Number",
    "CIN",
    "LEI Code",
  ],
  fssLicenseNo: ["FSS License No"],
};

function matchCustomerForImport(
  customers: CustomerLite[],
  hints: {
    customerName: string | null;
    companyName: string;
    mailId: string | null;
    applicationRefNo: string | null;
  }
): CustomerLite | null {
  const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
  const cName = norm(hints.customerName);
  if (cName) {
    const byName = customers.find(
      (c) => norm(c.customerName) === cName || norm(c.companyName) === cName
    );
    if (byName) return byName;
  }
  const ref = norm(hints.applicationRefNo);
  if (ref) {
    const byGstin = customers.find((c) => norm(c.gstin) && norm(c.gstin) === ref);
    if (byGstin) return byGstin;
  }
  const email = norm(hints.mailId);
  if (email) {
    const byEmail = customers.find((c) => norm(c.email) && norm(c.email) === email);
    if (byEmail) return byEmail;
  }
  const comp = norm(hints.companyName);
  if (comp) {
    const byComp = customers.find(
      (c) => norm(c.customerName) === comp || norm(c.companyName) === comp
    );
    if (byComp) return byComp;
  }
  return null;
}

export function CredentialDataGrid({ orgId, initialCustomerId = null }: CredentialDataGridProps) {
  const { data: typesData, isLoading: typesLoading } = useCredentialTypes();
  const types = useMemo(() => typesData ?? [], [typesData]);
  const { data: customersApi = [], isLoading: customersLoading } = useCustomers({
    isActive: true,
  });

  const { data: preferences } = useUserPreferences();
  const updatePreferences = useUpdateUserPreferences();

  const [viewModeOverride, setViewModeOverride] = useState<"by_customer" | "by_type" | null>(
    initialCustomerId ? "by_customer" : null
  );
  const viewMode: "by_customer" | "by_type" =
    viewModeOverride ?? preferences?.credential_manager?.view_mode ?? "by_customer";
  const navLayout = preferences?.credential_manager?.nav_layout ?? "sidebar";

  const [selectedTypeIdState, setSelectedTypeIdState] = useState<string | null>(null);
  const selectedTypeId = selectedTypeIdState ?? types[0]?.id ?? null;
  const selectedType = types.find((t) => t.id === selectedTypeId) ?? null;
  const typeColumns = useMemo(() => selectedType?.columns ?? [], [selectedType]);

  const [selectedCustomerKeyState, setSelectedCustomerKeyState] = useState<string | null>(
    initialCustomerId
  );
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerTypeFilter, setCustomerTypeFilter] = useState<string>("all");
  const [typeViewCustomerFilter, setTypeViewCustomerFilter] = useState<string | null>(null);

  const [showExportDialog, setShowExportDialog] = useState(false);

  // In customer-first view (or when exporting), fetch all org credentials once for instant switching & counts
  const {
    data: allData,
    isLoading: allLoading,
    error: allError,
  } = useCredentials(orgId, undefined, {
    enabled: viewMode === "by_customer" || showExportDialog,
  });

  // In type view, fetch credentials for the selected type
  const {
    data: typeData,
    isLoading: typeLoading,
    error: typeError,
  } = useCredentials(orgId, selectedTypeId, {
    enabled: viewMode === "by_type" && Boolean(selectedTypeId),
  });

  const deleteCredential = useDeleteCredential(orgId);
  const revealPassword = useRevealPassword();

  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [formPresetTypeId, setFormPresetTypeId] = useState<string | null>(null);
  const [showColumnDialog, setShowColumnDialog] = useState(false);
  const [editingCredential, setEditingCredential] = useState<CredentialEntry | null>(null);
  const [deletingCredential, setDeletingCredential] = useState<CredentialEntry | null>(null);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [loadingPasswords, setLoadingPasswords] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const revealTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const revealTimers = revealTimersRef.current;
    return () => {
      for (const timer of revealTimers.values()) clearTimeout(timer);
      revealTimers.clear();
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  const markCopied = (key: string) => {
    setCopiedKey(key);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 2000);
  };
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [showTypeFormDialog, setShowTypeFormDialog] = useState(false);
  const [exportAllMode, setExportAllMode] = useState(false);
  const [selectedExportTypeIds, setSelectedExportTypeIds] = useState<string[]>([]);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [configureUrlType, setConfigureUrlType] = useState<CredentialType | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allCredentials = useMemo(() => allData?.credentials ?? [], [allData]);
  const typeCredentialsRaw = useMemo(() => typeData?.credentials ?? [], [typeData]);
  const customColumns =
    viewMode === "by_customer" ? allData?.customColumns ?? [] : typeData?.customColumns ?? [];

  // Merge active customers with any inactive/removed customers still referenced by credentials
  const customerList = useMemo(() => {
    const map = new Map<string, CustomerLite>();
    for (const c of customersApi) {
      map.set(c.id, toCustomerLite(c));
    }
    for (const entry of allCredentials) {
      if (entry.customer?.id && !map.has(entry.customer.id)) {
        map.set(entry.customer.id, {
          id: entry.customer.id,
          customerName: entry.customer.customerName,
          companyName: entry.customer.companyName,
          email: entry.customer.email ?? "",
          phoneNumber: entry.customer.phoneNumber ?? "",
          gstin: entry.customer.gstin,
        });
      }
    }
    return sortCustomersByName(Array.from(map.values()));
  }, [customersApi, allCredentials]);

  const credentialCountByCustomer = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of allCredentials) {
      if (c.customerId) {
        counts.set(c.customerId, (counts.get(c.customerId) ?? 0) + 1);
      }
    }
    return counts;
  }, [allCredentials]);

  const selectedCustomerKey = useMemo(() => {
    if (selectedCustomerKeyState && customerList.some((c) => c.id === selectedCustomerKeyState)) {
      return selectedCustomerKeyState;
    }
    return customerList[0]?.id ?? null;
  }, [selectedCustomerKeyState, customerList]);

  const selectedCustomer = useMemo(
    () =>
      selectedCustomerKey
        ? customerList.find((c) => c.id === selectedCustomerKey) ?? null
        : null,
    [selectedCustomerKey, customerList]
  );

  const filteredSidebarCustomers = useMemo(
    () => filterCustomers(customerList, customerSearch),
    [customerList, customerSearch]
  );

  const typeMap = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);

  // Credentials displayed in Customer-first view
  const customerScopedCredentials = useMemo(() => {
    if (!selectedCustomerKey) return [];
    const base = allCredentials.filter((c) => c.customerId === selectedCustomerKey);

    const byType =
      customerTypeFilter === "all"
        ? base
        : base.filter((c) => c.credentialTypeId === customerTypeFilter);

    const q = globalFilter.trim().toLowerCase();
    if (!q) return byType;
    return byType.filter((c) => {
      const typeName = c.credentialTypeId ? typeMap.get(c.credentialTypeId)?.name ?? "" : "";
      return [
        typeName,
        c.companyName,
        c.userIdValue,
        c.applicationRefNo,
        c.fssLicenseNo,
        c.phoneNumber,
        c.mailId,
        c.notes,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [allCredentials, selectedCustomerKey, customerTypeFilter, globalFilter, typeMap]);

  // Credentials displayed in By-Type view (with optional customer filter)
  const typeViewCredentials = useMemo(() => {
    if (!typeViewCustomerFilter) return typeCredentialsRaw;
    return typeCredentialsRaw.filter((c) => c.customerId === typeViewCustomerFilter);
  }, [typeCredentialsRaw, typeViewCustomerFilter]);

  const activeCredentials =
    viewMode === "by_customer" ? customerScopedCredentials : typeViewCredentials;
  const activeIsLoading = viewMode === "by_customer" ? allLoading || customersLoading : typeLoading;
  const activeError = viewMode === "by_customer" ? allError : typeError;

  const handleRevealPassword = async (credentialId: string) => {
    const existingTimer = revealTimersRef.current.get(credentialId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      revealTimersRef.current.delete(credentialId);
    }
    if (Object.hasOwn(revealedPasswords, credentialId)) {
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
        const timer = setTimeout(() => {
          revealTimersRef.current.delete(credentialId);
          setRevealedPasswords((prev) => {
            const next = { ...prev };
            delete next[credentialId];
            return next;
          });
        }, 30000);
        revealTimersRef.current.set(credentialId, timer);
      }
    } finally {
      setLoadingPasswords((prev) => ({ ...prev, [credentialId]: false }));
    }
  };

  const handleOpenSiteForType = (
    type: CredentialType | null | undefined,
    entry?: CredentialEntry | null
  ) => {
    if (!type) {
      toast.error("No portal type assigned to this credential");
      return;
    }
    const url = resolveEntryLaunchUrl(entry, type);
    if (url) {
      if (!openUrlInNewTab(url)) {
        toast.error("Couldn't open the site. Check your popup blocker.");
      }
      return;
    }
    setConfigureUrlType(type);
  };

  const handleEditSiteUrlForType = (type: CredentialType | null | undefined) => {
    if (!type) {
      toast.error("No portal type assigned to this credential");
      return;
    }
    setConfigureUrlType(type);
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

  const handleCopyText = async (text: string, label: string, key?: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      if (key) markCopied(key);
      toast.success(`${label} copied to clipboard`);
    } else toast.error(`Failed to copy ${label.toLowerCase()}`);
  };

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
    await handleCopyText(pwd, "Password", `pwd:${entry.id}`);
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

  const changeViewMode = (next: "by_customer" | "by_type") => {
    setViewModeOverride(next);
    setGlobalFilter("");
    updatePreferences.mutate(
      { patch: { credential_manager: { view_mode: next } }, silent: true }
    );
  };

  const performExport = (
    passwordMap: Record<string, string>,
    rows: CredentialEntry[],
    cols: CredentialTypeColumn[]
  ) => {
    const headers = ["Sl.No", "Customer", "Portal Type", ...cols.map((c) => c.columnName)];
    const exportData = rows.map((cred) => {
      const portalName = cred.credentialTypeId
        ? typeMap.get(cred.credentialTypeId)?.name ?? ""
        : "";
      const row: (string | number)[] = [
        cred.serialNumber,
        cred.customer?.customerName ?? "",
        portalName,
      ];
      cols.forEach((col) => {
        if (col.columnKey === "password") {
          row.push(cred.hasPassword ? passwordMap[cred.id] ?? "********" : "");
        } else {
          row.push(getCellValue(cred, col) ?? "");
        }
      });
      return row;
    });
    return XLSX.utils.aoa_to_sheet([headers, ...exportData]);
  };

  const performCustomerExport = (
    passwordMap: Record<string, string>,
    rows: CredentialEntry[]
  ) => {
    const headers = [
      "Sl.No",
      "Customer",
      "Portal Type",
      "Company / Account Name",
      "User ID",
      "Password",
      "Ref No / GSTIN / TAN / CIN",
      "FSS License No",
      "Phone",
      "Email",
      "Notes",
    ];
    const exportData = rows.map((cred) => [
      cred.serialNumber,
      cred.customer?.customerName ?? "",
      cred.credentialTypeId ? typeMap.get(cred.credentialTypeId)?.name ?? "" : "",
      cred.companyName ?? "",
      cred.userIdValue ?? "",
      cred.hasPassword ? passwordMap[cred.id] ?? "********" : "",
      cred.applicationRefNo ?? "",
      cred.fssLicenseNo ?? "",
      cred.phoneNumber ?? "",
      cred.mailId ?? "",
      cred.notes ?? "",
    ]);
    return XLSX.utils.aoa_to_sheet([headers, ...exportData]);
  };

  const runExport = async (includePasswords: boolean) => {
    setIsExporting(true);
    try {
      const rowsForPasswords = exportAllMode ? allCredentials : activeCredentials;
      const passwordMap: Record<string, string> = {};
      if (includePasswords) {
        const credsWithPass = rowsForPasswords.filter((c) => c.hasPassword);
        for (const cred of credsWithPass) {
          try {
            const p = await revealPassword.mutateAsync(cred.id);
            if (p) passwordMap[cred.id] = p;
          } catch {
            toast.error(`Failed to reveal password for ${cred.companyName}`);
          }
        }
      }

      const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const wb = XLSX.utils.book_new();

      if (exportAllMode && selectedExportTypeIds.length > 0) {
        const typesToExport = types.filter((t) => selectedExportTypeIds.includes(t.id));
        for (const type of typesToExport) {
          const typeCreds = allCredentials.filter((c) => c.credentialTypeId === type.id);
          const ws = performExport(passwordMap, typeCreds, type.columns);
          XLSX.utils.book_append_sheet(wb, ws, type.name.slice(0, 31));
        }
        XLSX.writeFile(wb, `credentials-export-${orgId.slice(0, 8)}-${timestamp}.xlsx`);
        toast.success(
          `Exported ${typesToExport.length} credential type${typesToExport.length !== 1 ? "s" : ""}`
        );
      } else if (viewMode === "by_customer") {
        const ws = performCustomerExport(passwordMap, activeCredentials);
        const sheetName = (selectedCustomer?.customerName ?? "Credentials").slice(0, 31);
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
        XLSX.writeFile(wb, `credentials-customer-${orgId.slice(0, 8)}-${timestamp}.xlsx`);
        toast.success(`Exported ${activeCredentials.length} credentials`);
      } else {
        const ws = performExport(passwordMap, activeCredentials, typeColumns);
        XLSX.utils.book_append_sheet(wb, ws, (selectedType?.name ?? "Credentials").slice(0, 31));
        XLSX.writeFile(
          wb,
          `credentials-${selectedType?.slug ?? "export"}-${orgId.slice(0, 8)}-${timestamp}.xlsx`
        );
        toast.success(`Exported ${activeCredentials.length} credentials`);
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

  const mapExcelRowToImport = (row: Record<string, unknown>, typeCols: CredentialTypeColumn[]) => {
    const getVal = (keys: string[]): string | null => {
      for (const k of keys) {
        const v = row[k];
        if (v !== undefined && v !== "" && v !== null) return String(v).trim();
      }
      return null;
    };

    const customerNameHint = getVal(COLUMN_MAPPINGS.customerName);
    const companyName =
      getVal(COLUMN_MAPPINGS.companyName) ??
      getVal(["Name", "Assessee Name", "Company Name"]) ??
      "";
    const userIdValue =
      getVal(COLUMN_MAPPINGS.userIdValue) ?? getVal(["User ID", "User Name"]) ?? null;
    const password = getVal(COLUMN_MAPPINGS.password) ?? null;
    const phoneNumber = getVal(COLUMN_MAPPINGS.phoneNumber) ?? null;
    const mailId = getVal(COLUMN_MAPPINGS.mailId) ?? null;
    const applicationRefNo = getVal(COLUMN_MAPPINGS.applicationRefNo) ?? null;
    const fssLicenseNo = getVal(COLUMN_MAPPINGS.fssLicenseNo) ?? null;

    const customValues: Record<string, string | null> = {};
    for (const col of typeCols) {
      if (
        col.columnKey === "custom" ||
        ![
          "companyName",
          "userIdValue",
          "password",
          "phoneNumber",
          "mailId",
          "applicationRefNo",
          "fssLicenseNo",
          "notes",
        ].includes(col.columnKey)
      ) {
        const v = getVal([col.columnName]);
        if (v) customValues[col.id] = v;
      }
    }

    const lockedCustomer = viewMode === "by_customer" ? selectedCustomer : null;
    const matchedCustomer =
      lockedCustomer ??
      matchCustomerForImport(customerList, {
        customerName: customerNameHint,
        companyName,
        mailId,
        applicationRefNo,
      });

    let validationError: string | undefined;
    let isValid = true;
    if (!matchedCustomer) {
      validationError = "No matching customer found";
      isValid = false;
    } else if (!companyName) {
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
      customerId: matchedCustomer?.id ?? null,
      matchedCustomerName: matchedCustomer?.customerName ?? null,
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
        const jsonData = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
          defval: "",
        });

        if (jsonData.length === 0) {
          toast.error("No data found in the Excel file");
          return;
        }

        const importCols = viewMode === "by_type" ? typeColumns : [];
        const rows: ImportRow[] = jsonData.map((row, index) => ({
          rowIndex: index + 2,
          ...mapExcelRowToImport(row, importCols),
        }));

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

  const renderRowActions = (entry: CredentialEntry, rowType: CredentialType | null | undefined) => {
    const hasUsername = !!entry.userIdValue;
    const hasLoginInfo = hasUsername || entry.hasPassword;
    const rowSiteUrl = resolveEntryLaunchUrl(entry, rowType);
    const openSiteLabel = rowSiteUrl ? "Open site" : "Configure & open site";
    return (
      <div className="flex items-center justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Row actions">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              onClick={() => handleOpenSiteForType(rowType, entry)}
              disabled={!rowType}
            >
              <ExternalLink className="mr-2 h-4 w-4" />
              {openSiteLabel}
            </DropdownMenuItem>
            {rowType && rowSiteUrl ? (
              <DropdownMenuItem onClick={() => handleEditSiteUrlForType(rowType)}>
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
                setFormPresetTypeId(entry.credentialTypeId ?? null);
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
  };

  const renderPasswordCell = (entry: CredentialEntry) => {
    const id = entry.id;
    const revealed = Object.hasOwn(revealedPasswords, id) ? revealedPasswords[id] : undefined;
    const isLoadingPwd = loadingPasswords[id];
    if (!entry.hasPassword) return <span className="text-muted-foreground">-</span>;
    return (
      <div className="flex items-center gap-1">
        <span className="font-mono text-sm">{revealed || "••••••••"}</span>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={() => void handleRevealPassword(id)}
          disabled={isLoadingPwd}
          aria-label={revealed ? "Hide password" : "Reveal password"}
        >
          {isLoadingPwd ? (
            <LoadingSpinner size="sm" className="h-3.5 w-3.5" />
          ) : revealed ? (
            <EyeOff className="h-3.5 w-3.5" />
          ) : (
            <Eye className="h-3.5 w-3.5" />
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={() => void handleCopyPassword(entry)}
          aria-label="Copy password"
          title="Copy password"
        >
          {copiedKey === `pwd:${id}` ? (
            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </Button>
      </div>
    );
  };

  const typeViewColumns = useMemo<ColumnDef<CredentialEntry>[]>(() => {
    const customerCol: ColumnDef<CredentialEntry> = {
      id: "customer",
      header: "Customer",
      size: 160,
      cell: ({ row }) => {
        const cust = row.original.customer;
        if (!cust) {
          return <span className="text-muted-foreground">—</span>;
        }
        return (
          <button
            type="button"
            className="max-w-[160px] truncate text-left font-medium text-foreground underline-offset-2 hover:underline"
            title={cust.companyName ? `${cust.customerName} (${cust.companyName})` : cust.customerName}
            onClick={() => {
              setSelectedCustomerKeyState(cust.id);
              changeViewMode("by_customer");
            }}
          >
            {cust.customerName}
          </button>
        );
      },
    };

    if (typeColumns.length === 0) {
      return [
        { accessorKey: "serialNumber", header: "Sl.No", size: 70 },
        customerCol,
        { accessorKey: "companyName", header: "Company Name", size: 180 },
        {
          id: "actions",
          header: "",
          size: 60,
          cell: ({ row }) => renderRowActions(row.original, selectedType),
        },
      ];
    }

    const visibleTypeColumns = typeColumns.filter((col) => col.columnType !== "url");

    const dataCols: ColumnDef<CredentialEntry>[] = [
      { accessorKey: "serialNumber", header: "Sl.No", size: 70, enableSorting: true },
      customerCol,
      ...visibleTypeColumns.map((col): ColumnDef<CredentialEntry> => {
        if (col.columnKey === "password") {
          return {
            id: `col_${col.id}`,
            header: col.columnName,
            size: 150,
            cell: ({ row }) => renderPasswordCell(row.original),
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
      cell: ({ row }) => renderRowActions(row.original, selectedType),
    };

    return [...dataCols, actionsColumn];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeColumns, revealedPasswords, loadingPasswords, selectedType, copiedKey]);

  const table = useReactTable({
    data: typeViewCredentials,
    columns: typeViewColumns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  // Portal type pills available for the currently selected customer
  const customerPortalCounts = useMemo(() => {
    const map = new Map<string, number>();
    const base = allCredentials.filter((c) => c.customerId === selectedCustomerKey);
    for (const c of base) {
      if (c.credentialTypeId) {
        map.set(c.credentialTypeId, (map.get(c.credentialTypeId) ?? 0) + 1);
      }
    }
    return { map, total: base.length };
  }, [allCredentials, selectedCustomerKey]);

  if (activeError) {
    return (
      <div className="p-8 text-center text-destructive">
        Error loading credentials: {activeError.message}
      </div>
    );
  }

  const openAddDialog = (presetTypeId?: string | null) => {
    setEditingCredential(null);
    setFormPresetTypeId(
      presetTypeId ?? (viewMode === "by_type" ? selectedTypeId : types[0]?.id ?? null)
    );
    setShowFormDialog(true);
  };

  return (
    <div className="space-y-4">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        accept=".xlsx,.xls"
        className="hidden"
      />

      {/* View mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-lg border bg-muted/40 p-1"
          role="tablist"
          aria-label="Credential Manager view mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "by_customer"}
            onClick={() => changeViewMode("by_customer")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              viewMode === "by_customer"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Users className="h-4 w-4" aria-hidden />
            By Customer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "by_type"}
            onClick={() => changeViewMode("by_type")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              viewMode === "by_type"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Layers className="h-4 w-4" aria-hidden />
            By Credential Type
          </button>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-muted-foreground hover:text-foreground"
          onClick={toggleLayout}
          title={navLayout === "sidebar" ? "Switch to dropdown view" : "Switch to sidebar view"}
        >
          {navLayout === "sidebar" ? (
            <>
              <LayoutList className="h-4 w-4" />
              Dropdown list
            </>
          ) : (
            <>
              <PanelLeft className="h-4 w-4" />
              Sidebar list
            </>
          )}
        </Button>
      </div>

      <div className="flex flex-col gap-4 md:flex-row">
        {/* Sidebar for By Customer mode */}
        {viewMode === "by_customer" && navLayout === "sidebar" && (
          <div className="flex w-full shrink-0 flex-col gap-2 rounded-md border bg-muted/30 p-2 md:w-64">
            <div className="px-2 pt-1 text-sm font-medium">Customers</div>
            <div className="relative px-1">
              <Search className="absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customers..."
                className="h-8 bg-background pl-8 text-xs"
              />
            </div>
            <ScrollArea className="h-[calc(100vh-390px)] min-h-[160px]">
              {customersLoading ? (
                <div className="space-y-1 p-1 pr-3">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : filteredSidebarCustomers.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                  {customerSearch ? "No matching customers." : "No customers yet."}
                </p>
              ) : (
                <div className="space-y-0.5 pr-3">
                  {filteredSidebarCustomers.map((c) => {
                    const count = credentialCountByCustomer.get(c.id) ?? 0;
                    const active = selectedCustomerKey === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedCustomerKeyState(c.id);
                          setCustomerTypeFilter("all");
                        }}
                        className={cn(
                          "flex w-full items-start justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                          active ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium leading-tight">{c.customerName}</div>
                          {c.companyName ? (
                            <div
                              className={cn(
                                "mt-0.5 truncate text-xs",
                                active ? "text-primary-foreground/80" : "text-muted-foreground"
                              )}
                            >
                              {c.companyName}
                            </div>
                          ) : null}
                        </div>
                        <Badge
                          variant={active ? "secondary" : "outline"}
                          className="shrink-0 tabular-nums text-[10px]"
                        >
                          {count}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
            <Button
              variant="ghost"
              className="mt-1 w-full shrink-0 justify-start gap-2 border-t pt-2 text-muted-foreground hover:text-foreground"
              onClick={() => setShowTypeFormDialog(true)}
            >
              <FolderPlus className="h-4 w-4" />
              Add custom type
            </Button>
          </div>
        )}

        {/* Sidebar for By Type mode */}
        {viewMode === "by_type" && navLayout === "sidebar" && (
          <div className="flex w-full shrink-0 flex-col gap-2 rounded-md border bg-muted/30 p-2 md:w-52">
            <div className="px-2 py-1 text-sm font-medium">Credential Types</div>
            <ScrollArea className="h-[calc(100vh-370px)] min-h-[120px]">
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
                      type="button"
                      onClick={() => setSelectedTypeIdState(t.id)}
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
              className="mt-2 w-full shrink-0 justify-start gap-2 border-t pt-2 text-muted-foreground hover:text-foreground"
              onClick={() => setShowTypeFormDialog(true)}
            >
              <FolderPlus className="h-4 w-4" />
              Add custom type
            </Button>
          </div>
        )}

        {/* Main Panel */}
        <div className="min-w-0 flex-1 space-y-4">
          {/* Dropdown selectors when navLayout === "dropdown" */}
          {navLayout === "dropdown" && viewMode === "by_customer" && (
            <div className="flex flex-wrap items-center gap-2">
              <Popover open={customerDropdownOpen} onOpenChange={setCustomerDropdownOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-[300px] justify-between">
                    <span className="truncate">
                      {selectedCustomer
                        ? `${selectedCustomer.customerName} (${credentialCountByCustomer.get(selectedCustomer.id) ?? 0})`
                        : "Select customer..."}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[300px] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search customers..." />
                    <CommandList>
                      <CommandEmpty>No customer found.</CommandEmpty>
                      <CommandGroup heading="Customers">
                        {customerList.map((c) => (
                          <CommandItem
                            key={c.id}
                            value={`${c.customerName} ${c.companyName ?? ""} ${c.gstin ?? ""}`}
                            onSelect={() => {
                              setSelectedCustomerKeyState(c.id);
                              setCustomerTypeFilter("all");
                              setCustomerDropdownOpen(false);
                            }}
                          >
                            <span className="flex-1 truncate">{c.customerName}</span>
                            <Badge variant="outline" className="ml-2 tabular-nums text-[10px]">
                              {credentialCountByCustomer.get(c.id) ?? 0}
                            </Badge>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              <Button variant="outline" size="sm" onClick={() => setShowTypeFormDialog(true)}>
                <FolderPlus className="mr-2 h-4 w-4" />
                Add custom type
              </Button>
            </div>
          )}

          {navLayout === "dropdown" && viewMode === "by_type" && (
            <div className="flex flex-wrap items-center gap-2">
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
                              setSelectedTypeIdState(t.id);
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
            </div>
          )}

          {/* Customer summary header in By Customer mode */}
          {viewMode === "by_customer" && selectedCustomer && (
            <div className="rounded-lg border bg-card p-4">
              {selectedCustomer ? (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold">{selectedCustomer.customerName}</h3>
                      {selectedCustomer.gstin ? (
                        <Badge variant="outline" className="font-mono text-xs">
                          {selectedCustomer.gstin}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {selectedCustomer.companyName ? (
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5" aria-hidden />
                          {selectedCustomer.companyName}
                        </span>
                      ) : null}
                      {selectedCustomer.email ? (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5" aria-hidden />
                          {selectedCustomer.email}
                        </span>
                      ) : null}
                      {selectedCustomer.phoneNumber ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5" aria-hidden />
                          {selectedCustomer.phoneNumber}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <Button size="sm" onClick={() => openAddDialog()}>
                    <Plus className="mr-2 h-4 w-4" />
                    Add Credential
                  </Button>
                </div>
              ) : null}

              {/* Portal type filter pills */}
              {types.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3">
                  <button
                    type="button"
                    onClick={() => setCustomerTypeFilter("all")}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                      customerTypeFilter === "all"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    All ({customerPortalCounts.total})
                  </button>
                  {types.map((t) => {
                    const count = customerPortalCounts.map.get(t.id) ?? 0;
                    const active = customerTypeFilter === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setCustomerTypeFilter(t.id)}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                      >
                        {t.name}
                        {count > 0 ? ` (${count})` : ""}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Toolbar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative w-full min-w-[200px] sm:max-w-xs">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search credentials..."
                  value={globalFilter}
                  onChange={(e) => setGlobalFilter(e.target.value)}
                  className="pl-9"
                />
              </div>
              {viewMode === "by_type" && (
                <div className="w-full sm:w-56">
                  <CustomerPicker
                    value={typeViewCustomerFilter}
                    onChange={setTypeViewCustomerFilter}
                    customers={customerList}
                    allowClear
                    clearLabel="All customers"
                    placeholder="Filter by customer"
                    triggerMode="name"
                    className="w-full"
                  />
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportClick}
                loading={isExporting}
                loadingText="Exporting..."
                disabled={isExporting || activeCredentials.length === 0}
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
              {viewMode === "by_type" && (
                <Button size="sm" onClick={() => openAddDialog(selectedTypeId)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add Credential
                </Button>
              )}
            </div>
          </div>

          {/* Content */}
          {viewMode === "by_customer" ? (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Portal Type</TableHead>
                    <TableHead>Account / Name</TableHead>
                    <TableHead>User ID</TableHead>
                    <TableHead>Password</TableHead>
                    <TableHead>Ref / GSTIN / TAN</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeIsLoading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <TableRow key={i}>
                        {Array.from({ length: 7 }).map((__, j) => (
                          <TableCell key={j}>
                            <Skeleton className="h-5 w-full" />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  ) : !selectedCustomerKey ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                        Add a customer first to start storing their portal credentials.
                      </TableCell>
                    </TableRow>
                  ) : customerScopedCredentials.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                        <div className="flex flex-col items-center justify-center gap-2 py-2">
                          <p>
                            {globalFilter || customerTypeFilter !== "all"
                              ? "No credentials match your current filters."
                              : selectedCustomer
                                ? `No credentials saved for ${selectedCustomer.customerName} yet.`
                                : "No credentials yet."}
                          </p>
                          {selectedCustomer && !globalFilter && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                openAddDialog(
                                  customerTypeFilter !== "all" ? customerTypeFilter : undefined
                                )
                              }
                            >
                              <Plus className="mr-2 h-3.5 w-3.5" />
                              Add{" "}
                              {customerTypeFilter !== "all"
                                ? typeMap.get(customerTypeFilter)?.name ?? "Credential"
                                : "Credential"}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    customerScopedCredentials.map((entry) => {
                      const entryType = entry.credentialTypeId
                        ? typeMap.get(entry.credentialTypeId) ?? null
                        : null;
                      return (
                        <TableRow key={entry.id}>
                          <TableCell>
                            <Badge variant="secondary" className="whitespace-nowrap">
                              {entryType?.name ?? "Other"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{entry.companyName}</div>
                            {entry.notes ? (
                              <div
                                className="max-w-[200px] truncate text-xs text-muted-foreground"
                                title={entry.notes}
                              >
                                {entry.notes}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            {entry.userIdValue ? (
                              <div className="flex items-center gap-1">
                                <span className="truncate max-w-[160px]">{entry.userIdValue}</span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6 shrink-0"
                                  aria-label="Copy User ID"
                                  title="Copy User ID"
                                  onClick={() =>
                                    void handleCopyText(entry.userIdValue!, "Username", `uid:${entry.id}`)
                                  }
                                >
                                  {copiedKey === `uid:${entry.id}` ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                              </div>
                            ) : (
                              <span className="font-sans text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          <TableCell>{renderPasswordCell(entry)}</TableCell>
                          <TableCell className="text-sm">
                            {entry.applicationRefNo || entry.fssLicenseNo || (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {entry.phoneNumber ? <div>{entry.phoneNumber}</div> : null}
                            {entry.mailId ? <div className="truncate max-w-[180px]">{entry.mailId}</div> : null}
                            {!entry.phoneNumber && !entry.mailId ? "-" : null}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-0.5">
                              {entryType ? (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  aria-label={`Open ${entryType.name} portal`}
                                  title={`Open ${entryType.name} portal`}
                                  onClick={() => handleOpenSiteForType(entryType)}
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </Button>
                              ) : null}
                              {renderRowActions(entry, entryType)}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          ) : (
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
                            {header.column.getIsSorted() === "asc" && (
                              <ChevronUp className="h-3.5 w-3.5" />
                            )}
                            {header.column.getIsSorted() === "desc" && (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </div>
                        </TableHead>
                      ))}
                    </TableRow>
                  ))}
                </TableHeader>
                <TableBody>
                  {activeIsLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <TableRow key={i}>
                        {typeViewColumns.map((_, j) => (
                          <TableCell key={j}>
                            <Skeleton className="h-5 w-full" />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  ) : table.getRowModel().rows.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={typeViewColumns.length}
                        className="h-24 text-center text-muted-foreground"
                      >
                        {globalFilter || typeViewCustomerFilter
                          ? "No credentials match your filters."
                          : `No credentials for ${selectedType?.name ?? "this type"} yet. Add one or import from Excel.`}
                      </TableCell>
                    </TableRow>
                  ) : (
                    table.getRowModel().rows.map((row) => (
                      <TableRow key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}

          <div className="text-sm text-muted-foreground">
            {activeCredentials.length} credential{activeCredentials.length !== 1 ? "s" : ""}{" "}
            {viewMode === "by_customer"
              ? selectedCustomer
                ? `for ${selectedCustomer.customerName}`
                : ""
              : `in ${selectedType?.name ?? "—"}`}
          </div>
        </div>
      </div>

      <CredentialFormDialog
        open={showFormDialog}
        onOpenChange={(open) => {
          setShowFormDialog(open);
          if (!open) {
            setEditingCredential(null);
            setFormPresetTypeId(null);
          }
        }}
        orgId={orgId}
        credential={editingCredential}
        credentialTypeId={
          editingCredential
            ? editingCredential.credentialTypeId
            : formPresetTypeId ?? selectedTypeId
        }
        typeColumns={typeColumns}
        customColumns={customColumns}
        lockedCustomerId={
          !editingCredential && viewMode === "by_customer" && selectedCustomer
            ? selectedCustomer.id
            : null
        }
        lockedCustomerName={
          !editingCredential && viewMode === "by_customer" && selectedCustomer
            ? selectedCustomer.customerName
            : null
        }
        defaultCustomerId={
          !editingCredential && viewMode === "by_type" ? typeViewCustomerFilter : null
        }
        customers={customerList}
        allowTypeSelection={viewMode === "by_customer" && !editingCredential}
        types={types}
      />
      <CredentialTypeFormDialog
        open={showTypeFormDialog}
        onOpenChange={setShowTypeFormDialog}
        onSuccess={(typeId) => setSelectedTypeIdState(typeId)}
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
        credentialTypeId={viewMode === "by_type" ? selectedTypeId ?? undefined : undefined}
        customerId={viewMode === "by_customer" ? selectedCustomer?.id ?? null : null}
        rows={importRows}
        typeColumns={viewMode === "by_type" ? typeColumns : []}
        customColumns={customColumns}
      />
      <ConfigureUrlDialog
        open={!!configureUrlType}
        onOpenChange={(open) => {
          if (!open) setConfigureUrlType(null);
        }}
        type={configureUrlType}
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
        credentialCount={activeCredentials.length}
        onExportWithoutPasswords={() => {
          void runExport(false);
        }}
        onExportWithPasswords={() => {
          void runExport(true);
        }}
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
