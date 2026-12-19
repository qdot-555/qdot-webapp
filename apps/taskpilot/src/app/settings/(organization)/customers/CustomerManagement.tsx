"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Search,
  Building2,
  UserPlus,
  MoreHorizontal,
  FolderOpen,
  KeyRound,
  Pencil,
  Trash2,
  Mail,
  Phone,
  AlertCircle,
  ExternalLink,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { APP_ROUTES } from "@/lib/app-routes";
import { FILE_EXPLORER_ENABLED_PUBLIC } from "@/lib/files/feature";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCustomers, useDeleteCustomer, useRestoreCustomer, useCustomerTasks, customerKeys } from "@/lib/hooks/useCustomers";
import { useOrganizationSettingsScope } from "@/components/settings/OrganizationSettingsScope";
import { canManageCustomers } from "@/lib/auth/roles";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { fadeInUp } from "@/lib/animations";
import type { CustomerData } from "@/lib/validations";
import CustomerFormDialog from "./CustomerFormDialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";

// ============================================================================
// Empty/Loading States
// ============================================================================

function LoadingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-10 w-32" />
      </div>
      <div className="space-y-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    </div>
  );
}

function NoOrganizationMessage() {
  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center justify-center py-16 px-4 text-center"
    >
      <div className="rounded-full bg-amber-100 dark:bg-amber-900/30 p-4 mb-4">
        <AlertCircle className="h-8 w-8 text-amber-600 dark:text-amber-400" />
      </div>
      <h3 className="text-lg font-semibold mb-2">Organization Required</h3>
      <p className="text-muted-foreground mb-6 max-w-sm">
        Customer management is available for organization workspaces.
        Switch to an organization workspace to manage customers.
      </p>
    </motion.div>
  );
}

function EmptyCustomers({ onAddCustomer }: { onAddCustomer: () => void }) {
  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center justify-center py-16 px-4 text-center"
    >
      <div className="rounded-full bg-muted p-4 mb-4">
        <UserPlus className="h-8 w-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-2">No Customers Yet</h3>
      <p className="text-muted-foreground mb-6 max-w-sm">
        Start by adding your first customer. You can manage individual and company details.
      </p>
      <Button onClick={onAddCustomer}>
        <Plus className="mr-2 h-4 w-4" />
        Add Customer
      </Button>
    </motion.div>
  );
}

function EmptyRemovedCustomers() {
  return (
    <div className="text-center py-12 text-muted-foreground">
      No removed customers. Records stay here after an owner or admin removes a customer from the account.
    </div>
  );
}

// ============================================================================
// Customer Row Component
// ============================================================================

interface CustomerRowProps {
  customer: CustomerData;
  onEdit: (customer: CustomerData) => void;
  onDelete: (customer: CustomerData) => void;
  onInvitePortal: (customer: CustomerData) => void;
  onRestore?: (customer: CustomerData) => void;
  hrefFor: (path: string) => string;
  canManage: boolean;
  isRemoved?: boolean;
  isInviting?: boolean;
}

function CustomerRow({
  customer,
  onEdit,
  onDelete,
  onInvitePortal,
  onRestore,
  hrefFor,
  canManage,
  isRemoved,
  isInviting,
}: CustomerRowProps) {
  return (
    <TableRow>
      <TableCell>
        <div className="flex flex-col">
          <span className="font-medium">{customer.customerName}</span>
          {customer.companyName && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Building2 className="h-3 w-3" />
              {customer.companyName}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell>
        <div className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1 text-sm">
            <Mail className="h-3 w-3 text-muted-foreground" />
            {customer.email}
          </span>
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <Phone className="h-3 w-3" />
            {customer.phoneNumber}
          </span>
        </div>
      </TableCell>
      <TableCell>
        {customer.gstin ? (
          <Badge variant="outline" className="font-mono text-xs">
            {customer.gstin}
          </Badge>
        ) : (
          <span className="text-muted-foreground text-sm">-</span>
        )}
      </TableCell>
      <TableCell>
        {customer.openingBalance ? (
          <div className="flex items-center gap-1">
            <span className="font-medium">₹{customer.openingBalance}</span>
            {customer.balanceType && (
              <Badge variant={customer.balanceType === "debit" ? "destructive" : "default"} className="text-xs">
                {customer.balanceType === "debit" ? "Dr" : "Cr"}
              </Badge>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground text-sm">-</span>
        )}
      </TableCell>
      <TableCell>
        {isRemoved ? (
          <Badge variant="secondary">Removed</Badge>
        ) : (
          <Badge variant={customer.isActive ? "default" : "secondary"}>
            {customer.isActive ? "Active" : "Inactive"}
          </Badge>
        )}
      </TableCell>
      <TableCell className="text-right">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {!isRemoved ? (
              <>
                <DropdownMenuItem onClick={() => onEdit(customer)}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Edit
                </DropdownMenuItem>
                {FILE_EXPLORER_ENABLED_PUBLIC ? (
                  <DropdownMenuItem asChild>
                    <Link href={APP_ROUTES.FILES_CUSTOMER(customer.id)}>
                      <FolderOpen className="mr-2 h-4 w-4" />
                      Browse files
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                {canManage ? (
                  <DropdownMenuItem asChild>
                    <Link href={hrefFor(`${APP_ROUTES.ORG_CREDENTIALS}?customerId=${customer.id}`)}>
                      <KeyRound className="mr-2 h-4 w-4" />
                      Credentials
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onClick={() => onInvitePortal(customer)}
                  disabled={!!customer.userId || isInviting}
                >
                  <ExternalLink className="mr-2 h-4 w-4" />
                  {customer.userId ? "Portal access granted" : "Invite to portal"}
                </DropdownMenuItem>
                {canManage ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => onDelete(customer)}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Remove from account
                    </DropdownMenuItem>
                  </>
                ) : null}
              </>
            ) : (
              <>
                {FILE_EXPLORER_ENABLED_PUBLIC ? (
                  <DropdownMenuItem asChild>
                    <Link href={APP_ROUTES.FILES_CUSTOMER(customer.id)}>
                      <FolderOpen className="mr-2 h-4 w-4" />
                      Browse files
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                {canManage ? (
                  <DropdownMenuItem asChild>
                    <Link href={hrefFor(`${APP_ROUTES.ORG_CREDENTIALS}?customerId=${customer.id}`)}>
                      <KeyRound className="mr-2 h-4 w-4" />
                      Credentials
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                {canManage && onRestore ? (
                  <DropdownMenuItem onClick={() => onRestore(customer)}>
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Restore
                  </DropdownMenuItem>
                ) : null}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}

// ============================================================================
// Delete Confirmation Dialog
// ============================================================================

interface DeleteDialogProps {
  customer: CustomerData | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isDeleting: boolean;
}

function groupOpenTasksByBoard(tasks: { id: string; title: string; boardId: string; boardName: string; columnName: string }[]) {
  const groups: { boardId: string; boardName: string; tasks: typeof tasks }[] = [];
  const indexByBoard = new Map<string, number>();
  for (const task of tasks) {
    const existing = indexByBoard.get(task.boardId);
    if (existing === undefined) {
      indexByBoard.set(task.boardId, groups.length);
      groups.push({ boardId: task.boardId, boardName: task.boardName, tasks: [task] });
    } else {
      groups[existing].tasks.push(task);
    }
  }
  return groups;
}

function DeleteConfirmDialog({ customer, open, onOpenChange, onConfirm, isDeleting }: DeleteDialogProps) {
  const { data, isLoading } = useCustomerTasks(customer?.id ?? "", {
    enabled: open && !!customer?.id,
    open: true,
    limit: 100,
  });
  const openTasks = data?.tasks ?? [];
  const truncated = data?.truncated ?? false;
  const grouped = groupOpenTasksByBoard(openTasks);
  const hasOpenTasks = openTasks.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Remove customer</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>
                Remove <strong className="text-foreground">{customer?.customerName}</strong> from this
                account? Their profile, tasks, and files are kept. You can restore them later. Portal
                access will be revoked.
              </p>
              {hasOpenTasks ? (
                <p>
                  This customer still has <strong className="text-foreground">{openTasks.length}{truncated ? "+" : ""} open task{openTasks.length === 1 ? "" : "s"}</strong>.
                  A conversation note will be added on each of those tasks naming who removed the customer.
                </p>
              ) : (
                !isLoading && <p>There are no open tasks linked to this customer.</p>
              )}
            </div>
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Checking open tasks…</p>
        ) : hasOpenTasks ? (
          <ScrollArea className="max-h-64 rounded-md border">
            <div className="p-3 space-y-4">
              {grouped.map((group) => (
                <div key={group.boardId}>
                  <p className="text-xs font-medium text-muted-foreground mb-1.5">{group.boardName}</p>
                  <ul className="space-y-1">
                    {group.tasks.map((task) => (
                      <li key={task.id}>
                        <Link
                          href={`/board/${task.boardId}?task=${task.id}`}
                          className="text-sm hover:underline"
                          onClick={() => onOpenChange(false)}
                        >
                          {task.title}
                        </Link>
                        <span className="text-xs text-muted-foreground"> · {task.columnName}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {truncated ? (
                <p className="text-xs text-muted-foreground">Showing the first {openTasks.length} open tasks.</p>
              ) : null}
            </div>
          </ScrollArea>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isDeleting}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={isLoading}
            loading={isDeleting}
            loadingText="Removing customer..."
          >
            {hasOpenTasks ? "Remove and notify tasks" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export default function CustomerManagement() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editHandledRef = useRef<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [listTab, setListTab] = useState<"active" | "removed">("active");
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerData | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<CustomerData | null>(null);
  const [invitingCustomerId, setInvitingCustomerId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const queryClient = useQueryClient();
  const { role, hrefFor } = useOrganizationSettingsScope();
  const canManage = canManageCustomers(role ?? "member");

  const { data: customers = [], isLoading: customersLoading } = useCustomers({
    search: debouncedSearch || undefined,
    enabled: listTab === "active",
  });
  const { data: removedCustomers = [], isLoading: removedLoading } = useCustomers({
    search: debouncedSearch || undefined,
    status: "removed",
    enabled: canManage && listTab === "removed",
  });

  const deleteCustomer = useDeleteCustomer();
  const restoreCustomer = useRestoreCustomer();

  // Filtered customers based on search
  const filterBySearch = (list: CustomerData[]) => {
    if (!searchQuery) return list;
    const query = searchQuery.toLowerCase();
    return list.filter(
      (c) =>
        c.customerName.toLowerCase().includes(query) ||
        c.email.toLowerCase().includes(query) ||
        (c.companyName && c.companyName.toLowerCase().includes(query)) ||
        (c.gstin && c.gstin.toLowerCase().includes(query))
    );
  };

  // Handlers
  const handleAddCustomer = () => {
    setEditingCustomer(null);
    setFormDialogOpen(true);
  };

  const handleEditCustomer = (customer: CustomerData) => {
    setEditingCustomer(customer);
    setFormDialogOpen(true);
  };

  useEffect(() => {
    const editId = searchParams.get("edit");
    if (!editId || editHandledRef.current === editId) return;

    editHandledRef.current = editId;

    void (async () => {
      try {
        const res = await apiClient.get<{ ok: boolean; customer: CustomerData }>(
          API.CUSTOMER(editId),
          "Customer not found"
        );
        if (res.customer?.removedAt) {
          toast.error("Restore this customer before editing.");
          return;
        }
        if (res.customer) {
          handleEditCustomer(res.customer);
        }
      } catch {
        toast.error("Customer not found");
      } finally {
        router.replace(hrefFor(APP_ROUTES.ORG_CUSTOMERS));
      }
    })();
  }, [searchParams, router, hrefFor]);

  const handleDeleteClick = (customer: CustomerData) => {
    setCustomerToDelete(customer);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!customerToDelete) return;
    await deleteCustomer.mutateAsync(customerToDelete.id);
    setDeleteDialogOpen(false);
    setCustomerToDelete(null);
  };

  const handleRestore = async (customer: CustomerData) => {
    await restoreCustomer.mutateAsync(customer.id);
  };

  const handleInvitePortal = async (customer: CustomerData) => {
    if (customer.userId) return;
    setInvitingCustomerId(customer.id);
    try {
      const res = await fetch(`/api/customers/${customer.id}/invite-portal`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to send invitation");
      }
      toast.success("Invitation sent to " + customer.email);
      queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to send invitation");
    } finally {
      setInvitingCustomerId(null);
    }
  };

  function renderCustomerTable(isRemoved: boolean) {
    const source = filterBySearch(isRemoved ? removedCustomers : customers);
    const loading = isRemoved ? removedLoading : customersLoading;
    if (loading) {
      return <LoadingSkeleton />;
    }
    if (source.length === 0) {
      if (searchQuery) {
        return (
          <div className="text-center py-12 text-muted-foreground">
            No customers found matching{" "}
            <span className="font-medium text-foreground">&ldquo;{searchQuery}&rdquo;</span>
          </div>
        );
      }
      return isRemoved ? <EmptyRemovedCustomers /> : <EmptyCustomers onAddCustomer={handleAddCustomer} />;
    }

    return (
      <div className="border rounded-lg">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>GSTIN</TableHead>
              <TableHead>Opening Balance</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <AnimatePresence mode="popLayout">
              {source.map((customer) => (
                <CustomerRow
                  key={customer.id}
                  customer={customer}
                  onEdit={handleEditCustomer}
                  onDelete={handleDeleteClick}
                  onInvitePortal={handleInvitePortal}
                  onRestore={handleRestore}
                  hrefFor={hrefFor}
                  canManage={canManage}
                  isRemoved={isRemoved}
                  isInviting={invitingCustomerId === customer.id}
                />
              ))}
            </AnimatePresence>
          </TableBody>
        </Table>
      </div>
    );
  }

  // Loading state
  if (customersLoading && customers.length === 0) {
    return <LoadingSkeleton />;
  }

  return (
    <motion.div variants={fadeInUp} initial="hidden" animate="visible" className="space-y-6">
      {/* Header with search and add button */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search customers..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button onClick={handleAddCustomer} disabled={listTab === "removed"}>
          <Plus className="mr-2 h-4 w-4" />
          Add Customer
        </Button>
      </div>

      {canManage ? (
        <Tabs value={listTab} onValueChange={(value) => setListTab(value as "active" | "removed")}>
          <TabsList>
            <TabsTrigger value="active">Customers</TabsTrigger>
            <TabsTrigger value="removed">Removed</TabsTrigger>
          </TabsList>
          <TabsContent value="active">{renderCustomerTable(false)}</TabsContent>
          <TabsContent value="removed">{renderCustomerTable(true)}</TabsContent>
        </Tabs>
      ) : (
        renderCustomerTable(false)
      )}

      {/* Form Dialog */}
      <CustomerFormDialog
        open={formDialogOpen}
        onOpenChange={setFormDialogOpen}
        customer={editingCustomer}
      />

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmDialog
        customer={customerToDelete}
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={handleDeleteConfirm}
        isDeleting={deleteCustomer.isPending}
      />
    </motion.div>
  );
}

