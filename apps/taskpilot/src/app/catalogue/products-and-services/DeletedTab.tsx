"use client";

import { useState } from "react";
import { RotateCcw, Trash, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DeleteConfirmDialog } from "@/components/credentials/DeleteConfirmDialog";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { purgeItems, restoreItems, useDeletedItems } from "./items-store";
import { forgetStock } from "./stock-store";
import { usePermissions } from "./permissions";
import TabPanel, { TabEmpty } from "./TabPanel";

/** When it was deleted, in words rather than a raw timestamp. */
function deletedOn(record: GoodsServiceRecord) {
  const at = record.deletedAt ? new Date(record.deletedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return "—";
  // Named, not left to the machine: Node and the browser resolve "the default"
  // to different formats, and React throws away a paint that does not match.
  return at.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * The bin. Deleting an item from the catalogue sends it here rather than
 * throwing it away, so a wrong tap is a restore instead of a re-entry; removing
 * it for good is a second, deliberate step.
 */
export default function DeletedTab() {
  const deleted = useDeletedItems();
  // Putting an item back is as undoable as deleting it was, so it sits with
  // editing. Removing it for good is the one thing nobody can walk back, so it
  // stays with the owners and admins.
  const { edit: canEdit, purge: canPurge } = usePermissions();
  /** The rows a confirmed purge will take: one item, or everything here. */
  const [pendingPurge, setPendingPurge] = useState<GoodsServiceRecord[] | null>(null);

  const restore = (records: GoodsServiceRecord[]) => {
    if (restoreItems(records.map((r) => r.id))) {
      toast.success(
        records.length === 1
          ? `“${records[0].item}” is back in your catalogue`
          : `Restored ${records.length} items`
      );
    }
  };

  const purge = (records: GoodsServiceRecord[]) => {
    const ids = records.map((r) => r.id);
    if (purgeItems(ids)) {
      // Nothing left to count, so the counts go too. Restoring keeps them;
      // only deleting for good clears the history.
      forgetStock(ids);
      toast.success(
        records.length === 1
          ? `Deleted “${records[0].item}” for good`
          : `Deleted ${records.length} items for good`
      );
    }
  };

  return (
    <TabPanel
      title="Deleted"
      hint={
        canPurge
          ? "Items you deleted are kept here. Restore one to put it back exactly as it was, or delete it permanently to remove it for good."
          : canEdit
            ? "Items you deleted are kept here. Restore one to put it back exactly as it was. Only an owner or admin can delete an item for good."
            : "Items deleted from the catalogue are kept here. You can see them, but not restore or remove them."
      }
      action={
        deleted.length > 0 &&
        (canEdit || canPurge) && (
          <div className="flex items-center gap-2">
            {canEdit && (
              <Button variant="outline" onClick={() => restore(deleted)}>
                <RotateCcw className="mr-2 h-4 w-4" />
                Restore all
              </Button>
            )}
            {canPurge && (
              <Button variant="destructive" onClick={() => setPendingPurge(deleted)}>
                <Trash2 className="mr-2 h-4 w-4" />
                Empty
              </Button>
            )}
          </div>
        )
      }
    >
      {deleted.length === 0 ? (
        <TabEmpty
          icon={Trash2}
          title="Nothing deleted"
          hint="When you delete an item it waits here until you restore it or remove it for good."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader className="bg-muted/60">
              <TableRow className="hover:bg-transparent">
                <TableHead className="min-w-48">Item</TableHead>
                <TableHead className="w-32">Category</TableHead>
                <TableHead className="w-32">Deleted</TableHead>
                <TableHead className="w-56 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deleted.map((record) => (
                <TableRow key={record.id}>
                  <TableCell className="font-medium">{record.item}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {record.category || "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {deletedOn(record)}
                  </TableCell>
                  <TableCell className="text-right">
                    {canEdit || canPurge ? (
                      <div className="flex justify-end gap-1.5">
                        {canEdit && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => restore([record])}
                            aria-label={`Restore ${record.item}`}
                          >
                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                            Restore
                          </Button>
                        )}
                        {canPurge && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setPendingPurge([record])}
                            aria-label={`Delete ${record.item} permanently`}
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash className="mr-1.5 h-3.5 w-3.5" />
                            Delete permanently
                          </Button>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <DeleteConfirmDialog
        open={!!pendingPurge}
        onOpenChange={(o) => !o && setPendingPurge(null)}
        title={
          pendingPurge?.length === 1
            ? `Delete “${pendingPurge[0].item}” permanently?`
            : `Delete ${pendingPurge?.length ?? 0} items permanently?`
        }
        description={
          pendingPurge?.length === 1
            ? "The item and its attachments are removed for good. This cannot be undone."
            : "These items and their attachments are removed for good. This cannot be undone."
        }
        onConfirm={() => {
          if (pendingPurge) purge(pendingPurge);
          setPendingPurge(null);
        }}
      />
    </TabPanel>
  );
}
