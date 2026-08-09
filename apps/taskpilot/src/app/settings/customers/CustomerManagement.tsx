"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Search,
  Building2,
  UserPlus,
  MoreHorizontal,
  FolderOpen,
  Pencil,
  Trash2,
  Mail,
  Phone,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/utils";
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
import { useWorkspaces } from "@/lib/hooks/useWorkspaces";
import { useCustomers, useDeleteCustomer, customerKeys } from "@/lib/hooks/useCustomers";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { staggerContainer, staggerItem, fadeInUp } from "@/lib/animations";
import type { CustomerData } from "@/lib/validations";
import CustomerFormDialog from "./CustomerFormDialog";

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

// ============================================================================
// Customer Row Component
// ============================================================================

interface CustomerRowProps {
  customer: CustomerData;
  onEdit: (customer: CustomerData) => void;
  onDelete: (customer: CustomerData) => void;
  onInvitePortal: (customer: CustomerData) => void;
  isInviting?: boolean;
}

function CustomerRow({ customer, onEdit, onDelete, onInvitePortal, isInviting }: CustomerRowProps) {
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
        <Badge variant={customer.isActive ? "default" : "secondary"}>
          {customer.isActive ? "Active" : "Inactive"}
        </Badge>
      </TableCell>
      <TableCell className="text-right">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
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
            <DropdownMenuItem
              onClick={() => onInvitePortal(customer)}
              disabled={!!customer.userId || isInviting}
            >
              <ExternalLink className="mr-2 h-4 w-4" />
              {customer.userId ? "Portal access granted" : "Invite to portal"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onDelete(customer)}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Delete
            </DropdownMenuItem>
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

function DeleteConfirmDialog({ customer, open, onOpenChange, onConfirm, isDeleting }: DeleteDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Customer</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete <strong>{customer?.customerName}</strong>?
            This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isDeleting}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} loading={isDeleting} loadingText="Deleting customer...">
            Delete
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
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerData | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<CustomerData | null>(null);
  const [invitingCustomerId, setInvitingCustomerId] = useState<string | null>(null);

  const queryClient = useQueryClient();

  // Get workspace context (same pattern as TeamManagement)
  const { data, isLoading: workspacesLoading } = useWorkspaces();
  const workspaces = data?.workspaces || [];
  const activeWorkspace = workspaces.find((w) => w.id === data?.activeWorkspaceId);
  const isOrgWorkspace = activeWorkspace?.type === "organization";
  const orgId = activeWorkspace?.orgId;

  // Fetch customers
  const { data: customers = [], isLoading: customersLoading } = useCustomers({
    search: searchQuery || undefined,
  });

  // Delete mutation
  const deleteCustomer = useDeleteCustomer();

  // Filtered customers based on search
  const filteredCustomers = useMemo(() => {
    if (!searchQuery) return customers;
    const query = searchQuery.toLowerCase();
    return customers.filter(
      (c) =>
        c.customerName.toLowerCase().includes(query) ||
        c.email.toLowerCase().includes(query) ||
        (c.companyName && c.companyName.toLowerCase().includes(query)) ||
        (c.gstin && c.gstin.toLowerCase().includes(query))
    );
  }, [customers, searchQuery]);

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
    if (!editId || editHandledRef.current === editId || workspacesLoading) return;

    editHandledRef.current = editId;

    void (async () => {
      try {
        const res = await apiClient.get<{ ok: boolean; customer: CustomerData }>(
          API.CUSTOMER(editId),
          "Customer not found"
        );
        if (res.customer) {
          handleEditCustomer(res.customer);
        }
      } catch {
        toast.error("Customer not found");
      } finally {
        router.replace("/settings/customers");
      }
    })();
  }, [searchParams, workspacesLoading, router]);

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

  // Loading state
  if (workspacesLoading) {
    return <LoadingSkeleton />;
  }

  // Not in organization workspace
  if (!isOrgWorkspace || !orgId) {
    return <NoOrganizationMessage />;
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
        <Button onClick={handleAddCustomer}>
          <Plus className="mr-2 h-4 w-4" />
          Add Customer
        </Button>
      </div>

      {/* Customer List */}
      {customersLoading ? (
        <LoadingSkeleton />
      ) : filteredCustomers.length === 0 ? (
        searchQuery ? (
          <div className="text-center py-12 text-muted-foreground">
            No customers found matching{" "}
            <span className="font-medium text-foreground">&ldquo;{searchQuery}&rdquo;</span>
          </div>
        ) : (
          <EmptyCustomers onAddCustomer={handleAddCustomer} />
        )
      ) : (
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
                {filteredCustomers.map((customer) => (
                  <CustomerRow
                    key={customer.id}
                    customer={customer}
                    onEdit={handleEditCustomer}
                    onDelete={handleDeleteClick}
                    onInvitePortal={handleInvitePortal}
                    isInviting={invitingCustomerId === customer.id}
                  />
                ))}
              </AnimatePresence>
            </TableBody>
          </Table>
        </div>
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

