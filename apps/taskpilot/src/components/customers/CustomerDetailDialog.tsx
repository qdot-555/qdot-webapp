"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { APP_ROUTES } from "@/lib/app-routes";
import { FILE_EXPLORER_ENABLED_PUBLIC } from "@/lib/files/feature";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Building2,
  Copy,
  FolderOpen,
  KeyRound,
  ListTodo,
  Mail,
  Phone,
  User,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import CustomerFormDialog from "@/app/settings/(organization)/customers/CustomerFormDialog";
import {
  useCustomer,
  useCustomerTasks,
  type CustomerLinkedTask,
} from "@/lib/hooks/useCustomers";
import { balanceTypeOptions, type CustomerData } from "@/lib/validations";
import { cn } from "@/lib/utils";

type CustomerDetailDialogProps = {
  customerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Highlight this task in the linked-tasks list when present. */
  currentTaskId?: string | null;
  /** Show Browse files header icon (owner/admin + feature flag). */
  canBrowseFiles?: boolean;
  /** Show View credentials header icon (owner/admin/member). */
  canViewCredentials?: boolean;
  /** Opens quick credentials dialog for this customer. */
  onOpenCredentials?: (customerId: string) => void;
};

function SectionHeading({
  title,
  icon: Icon,
}: {
  title: string;
  icon: ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
      <Icon className="h-4 w-4" aria-hidden />
      {title}
    </div>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 space-y-0.5", className)}>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-32" />
        <div className="flex gap-2 pt-1">
          <Skeleton className="h-8 w-8 rounded-md" />
          <Skeleton className="h-8 w-8 rounded-md" />
          <Skeleton className="h-8 w-16 rounded-md" />
        </div>
      </div>
      <Separator />
      <div className="space-y-3">
        <Skeleton className="h-4 w-24" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
      <div className="space-y-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-16 w-full" />
      </div>
    </div>
  );
}

function LinkedTaskRow({
  task,
  isCurrent,
  onNavigate,
}: {
  task: CustomerLinkedTask;
  isCurrent: boolean;
  onNavigate: (task: CustomerLinkedTask) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onNavigate(task)}
        className={cn(
          "flex w-full flex-col gap-0.5 rounded-md px-3 py-2.5 text-left transition-colors",
          "hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isCurrent && "bg-muted/50 ring-1 ring-border"
        )}
      >
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <span className="truncate">{task.title}</span>
          {isCurrent ? (
            <Badge variant="secondary" className="shrink-0 text-[10px]">
              This task
            </Badge>
          ) : null}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {task.boardName} · {task.columnName}
          {task.dueDate ? ` · ${format(new Date(task.dueDate), "dd MMM yyyy")}` : ""}
        </span>
      </button>
    </li>
  );
}

function CustomerDetailBody({
  customer,
  tasks,
  tasksLoading,
  currentTaskId,
  onNavigateTask,
  onEdit,
  canBrowseFiles,
  onBrowseFiles,
  canViewCredentials,
  onOpenCredentials,
}: {
  customer: CustomerData;
  tasks: CustomerLinkedTask[] | undefined;
  tasksLoading: boolean;
  currentTaskId?: string | null;
  onNavigateTask: (task: CustomerLinkedTask) => void;
  onEdit: () => void;
  canBrowseFiles?: boolean;
  onBrowseFiles?: () => void;
  canViewCredentials?: boolean;
  onOpenCredentials?: () => void;
}) {
  const balanceLabel = balanceTypeOptions.find((o) => o.value === customer.balanceType)?.label;
  const showFinancial = Boolean(customer.openingBalance || customer.balanceType);

  const copyGstin = async () => {
    if (!customer.gstin) return;
    try {
      await navigator.clipboard.writeText(customer.gstin);
      toast.success("GSTIN copied");
    } catch {
      toast.error("Could not copy GSTIN");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="text-lg leading-snug">{customer.customerName}</DialogTitle>
            <Badge variant={customer.isActive ? "secondary" : "outline"}>
              {customer.isActive ? "Active" : "Inactive"}
            </Badge>
            {customer.userId ? <Badge variant="outline">Portal</Badge> : null}
          </div>
          {customer.companyName ? (
            <DialogDescription className="flex items-start gap-1.5 text-sm">
              <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{customer.companyName}</span>
            </DialogDescription>
          ) : (
            <DialogDescription className="sr-only">Customer profile details</DialogDescription>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {canBrowseFiles ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onBrowseFiles}
              aria-label="Browse customer files"
              title="Browse files"
            >
              <FolderOpen className="h-4 w-4" />
            </Button>
          ) : null}
          {canViewCredentials && onOpenCredentials ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onOpenCredentials}
              aria-label="View customer credentials"
              title="View credentials"
            >
              <KeyRound className="h-4 w-4" />
            </Button>
          ) : null}
          {customer.phoneNumber ? (
            <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
              <a href={`tel:${customer.phoneNumber}`} aria-label="Call customer">
                <Phone className="h-4 w-4" />
              </a>
            </Button>
          ) : null}
          {customer.email ? (
            <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
              <a href={`mailto:${customer.email}`} aria-label="Email customer">
                <Mail className="h-4 w-4" />
              </a>
            </Button>
          ) : null}
          {customer.gstin ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={copyGstin}
              aria-label="Copy GSTIN"
            >
              <Copy className="h-4 w-4" />
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" className="ml-1" onClick={onEdit}>
            Edit
          </Button>
        </div>
      </div>

      <Separator />

      <section className="space-y-3">
        <SectionHeading title="Contact" icon={User} />
        <dl className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone">
            {customer.phoneNumber ? (
              <a
                href={`tel:${customer.phoneNumber}`}
                className="underline-offset-2 hover:underline"
              >
                {customer.phoneNumber}
              </a>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </Field>
          <Field label="Email">
            {customer.email ? (
              <a
                href={`mailto:${customer.email}`}
                className="break-all underline-offset-2 hover:underline"
              >
                {customer.email}
              </a>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </Field>
        </dl>
      </section>

      <section className="space-y-3">
        <SectionHeading title="Company" icon={Building2} />
        <dl className="grid gap-3 sm:grid-cols-2">
          <Field label="Company name">
            {customer.companyName || <span className="text-muted-foreground">—</span>}
          </Field>
          <Field label="Company phone">
            {customer.companyPhone ? (
              <a
                href={`tel:${customer.companyPhone}`}
                className="underline-offset-2 hover:underline"
              >
                {customer.companyPhone}
              </a>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </Field>
          <Field label="Address" className="sm:col-span-2">
            {customer.companyAddress ? (
              <span className="whitespace-pre-wrap">{customer.companyAddress}</span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </Field>
          <Field label="GSTIN">
            {customer.gstin ? (
              <Badge variant="outline" className="font-mono text-xs">
                {customer.gstin}
              </Badge>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </Field>
        </dl>
      </section>

      {showFinancial ? (
        <section className="space-y-3">
          <SectionHeading title="Financial" icon={Wallet} />
          <dl className="grid gap-3 sm:grid-cols-2">
            <Field label="Opening balance">
              {customer.openingBalance || <span className="text-muted-foreground">—</span>}
            </Field>
            <Field label="Balance type">
              {balanceLabel || <span className="text-muted-foreground">—</span>}
            </Field>
          </dl>
        </section>
      ) : null}

      <section className="space-y-3">
        <SectionHeading title="Linked tasks" icon={ListTodo} />
        {tasksLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : tasks && tasks.length > 0 ? (
          <ul className="max-h-48 space-y-0.5 overflow-y-auto overscroll-contain rounded-lg bg-muted/40 p-1">
            {tasks.map((task) => (
              <LinkedTaskRow
                key={task.id}
                task={task}
                isCurrent={task.id === currentTaskId}
                onNavigate={onNavigateTask}
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-lg bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            No other tasks linked
          </p>
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        Created {format(new Date(customer.createdAt), "dd MMM yyyy")}
        {" · "}
        Updated {format(new Date(customer.updatedAt), "dd MMM yyyy")}
      </p>
    </div>
  );
}

export function CustomerDetailDialog({
  customerId,
  open,
  onOpenChange,
  currentTaskId,
  canBrowseFiles = false,
  canViewCredentials = false,
  onOpenCredentials,
}: CustomerDetailDialogProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const activeId = customerId ?? "";

  const {
    data: customer,
    isLoading,
    isError,
    error,
  } = useCustomer(activeId, { enabled: open && !!customerId });

  const { data: linkedTasks, isLoading: tasksLoading } = useCustomerTasks(activeId, {
    enabled: open && !!customerId && !editOpen,
  });
  const tasks = linkedTasks?.tasks;

  const handleNavigateTask = (task: CustomerLinkedTask) => {
    onOpenChange(false);
    router.push(`/board/${task.boardId}?task=${task.id}`);
  };

  const handleEditOpenChange = (next: boolean) => {
    setEditOpen(next);
  };

  return (
    <>
      <Dialog
        open={open && !editOpen && !!customerId}
        onOpenChange={onOpenChange}
      >
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto sm:max-w-xl">
          {isLoading ? (
            <>
              <DialogHeader className="sr-only">
                <DialogTitle>Loading customer</DialogTitle>
                <DialogDescription>Fetching customer details</DialogDescription>
              </DialogHeader>
              <DetailSkeleton />
            </>
          ) : isError || !customer ? (
            <div className="space-y-4 py-2">
              <DialogHeader>
                <DialogTitle>Customer unavailable</DialogTitle>
                <DialogDescription>
                  {error instanceof Error
                    ? error.message
                    : "This customer could not be loaded."}
                </DialogDescription>
              </DialogHeader>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </div>
          ) : (
            <CustomerDetailBody
              customer={customer}
              tasks={tasks}
              tasksLoading={tasksLoading}
              currentTaskId={currentTaskId}
              onNavigateTask={handleNavigateTask}
              onEdit={() => setEditOpen(true)}
              canBrowseFiles={canBrowseFiles && FILE_EXPLORER_ENABLED_PUBLIC}
              onBrowseFiles={() => {
                onOpenChange(false);
                router.push(APP_ROUTES.FILES_CUSTOMER(customer.id));
              }}
              canViewCredentials={canViewCredentials && Boolean(onOpenCredentials)}
              onOpenCredentials={
                onOpenCredentials
                  ? () => {
                      onOpenChange(false);
                      onOpenCredentials(customer.id);
                    }
                  : undefined
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <CustomerFormDialog
        open={editOpen}
        onOpenChange={handleEditOpenChange}
        customer={customer ?? null}
      />
    </>
  );
}
