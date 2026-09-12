"use client";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";
import type {
  CreditDaysHistoryEntry,
  MsmeHistoryEntry,
} from "@/lib/company/statutory";

type MsmeSectionProps = {
  msmeRegistrationNumber: string;
  msmeRegistrationType: string;
  msmeCreditDays: number;
  msmeHistoryNote: string;
  msmeEffectiveFrom: string;
  creditDaysHistoryNote: string;
  creditDaysEffectiveFrom: string;
  msmeHistory: MsmeHistoryEntry[];
  creditDaysHistory: CreditDaysHistoryEntry[];
  saving: boolean;
  disabled: boolean;
  onChangeMsmeNumber: (val: string) => void;
  onChangeMsmeType: (val: string) => void;
  onChangeMsmeHistoryNote: (val: string) => void;
  onChangeMsmeEffectiveFrom: (val: string) => void;
  onChangeCreditDays: (val: number) => void;
  onChangeCreditDaysHistoryNote: (val: string) => void;
  onChangeCreditDaysEffectiveFrom: (val: string) => void;
  onSaveMsme: () => void;
  onSaveCreditDays: () => void;
};

function formatDateTime(value: string) {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

function HistoryTable({
  empty,
  columns,
  rows,
}: {
  empty: string;
  columns: string[];
  rows: string[][];
}) {
  if (rows.length === 0) {
    return <p className="text-xs text-muted-foreground py-1">{empty}</p>;
  }
  return (
    <div className="overflow-x-auto rounded border text-xs">
      <table className="w-full text-left">
        <thead className="bg-muted/50 border-b">
          <tr>
            {columns.map((col) => (
              <th key={col} className="p-2 font-medium">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, idx) => (
            <tr key={idx}>
              {row.map((cell, cIdx) => (
                <td key={cIdx} className="p-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HistoryCollapsible({
  label,
  empty,
  columns,
  rows,
}: {
  label: string;
  empty: string;
  columns: string[];
  rows: string[][];
}) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5 px-0 text-muted-foreground hover:text-foreground"
        >
          {label}
          <ChevronDown className="h-4 w-4" aria-hidden />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">
        <HistoryTable empty={empty} columns={columns} rows={rows} />
      </CollapsibleContent>
    </Collapsible>
  );
}

export function MsmeSection({
  msmeRegistrationNumber,
  msmeRegistrationType,
  msmeCreditDays,
  msmeHistoryNote,
  msmeEffectiveFrom,
  creditDaysHistoryNote,
  creditDaysEffectiveFrom,
  msmeHistory,
  creditDaysHistory,
  saving,
  disabled,
  onChangeMsmeNumber,
  onChangeMsmeType,
  onChangeMsmeHistoryNote,
  onChangeMsmeEffectiveFrom,
  onChangeCreditDays,
  onChangeCreditDaysHistoryNote,
  onChangeCreditDaysEffectiveFrom,
  onSaveMsme,
  onSaveCreditDays,
}: MsmeSectionProps) {
  return (
    <>
      <Card className="p-4 space-y-3">
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold">MSME registration</h4>
            <p className="text-xs text-muted-foreground">
              Udyam / MSME classification. Changes are recorded in history.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="msme-number">MSME / Udyam number</Label>
              <Input
                id="msme-number"
                value={msmeRegistrationNumber}
                disabled={disabled}
                placeholder="UDYAM-XX-00-0000000"
                onChange={(e) => onChangeMsmeNumber(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="msme-type">MSME type</Label>
              <Select
                value={msmeRegistrationType || "none"}
                disabled={disabled}
                onValueChange={(v) => onChangeMsmeType(v === "none" ? "" : v)}
              >
                <SelectTrigger id="msme-type" className="w-full">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not set</SelectItem>
                  <SelectItem value="Micro">Micro</SelectItem>
                  <SelectItem value="Small">Small</SelectItem>
                  <SelectItem value="Medium">Medium</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="msme-history-note">History note (optional)</Label>
              <Input
                id="msme-history-note"
                value={msmeHistoryNote}
                disabled={disabled}
                onChange={(e) => onChangeMsmeHistoryNote(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="msme-effective-from">Effective from (optional)</Label>
              <Input
                id="msme-effective-from"
                type="date"
                value={msmeEffectiveFrom}
                disabled={disabled}
                onChange={(e) => onChangeMsmeEffectiveFrom(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              loading={saving}
              loadingText="Saving…"
              disabled={disabled}
              onClick={onSaveMsme}
            >
              Save
            </Button>
          </div>
        </div>
        <HistoryCollapsible
          label={`View history (${msmeHistory.length})`}
          empty="No MSME history yet."
          columns={["Number", "Type", "Effective from", "Notes", "Recorded"]}
          rows={msmeHistory.map((h) => [
            h.registrationNumber || "—",
            h.registrationType || "—",
            h.effectiveFrom,
            h.notes || "—",
            formatDateTime(h.createdAt),
          ])}
        />
      </Card>

      <Card className="p-4 space-y-3">
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold">MSME credit days</h4>
            <p className="text-xs text-muted-foreground">
              Default 45 days under MSME delayed-payment rules for micro and small parties. Changing this value creates a history entry.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="msme-credit-days">Credit days</Label>
              <Input
                id="msme-credit-days"
                type="number"
                min={0}
                max={365}
                value={String(msmeCreditDays)}
                disabled={disabled}
                onChange={(e) => onChangeCreditDays(Number(e.target.value) || 0)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="credit-days-history-note">History note (optional)</Label>
              <Input
                id="credit-days-history-note"
                value={creditDaysHistoryNote}
                disabled={disabled}
                onChange={(e) => onChangeCreditDaysHistoryNote(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="credit-days-effective-from">Effective from (optional)</Label>
              <Input
                id="credit-days-effective-from"
                type="date"
                value={creditDaysEffectiveFrom}
                disabled={disabled}
                onChange={(e) => onChangeCreditDaysEffectiveFrom(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              loading={saving}
              loadingText="Saving…"
              disabled={disabled}
              onClick={onSaveCreditDays}
            >
              Save
            </Button>
          </div>
        </div>
        <HistoryCollapsible
          label={`View history (${creditDaysHistory.length})`}
          empty="No credit-days history yet."
          columns={["Credit days", "Effective from", "Notes", "Recorded"]}
          rows={creditDaysHistory.map((h) => [
            String(h.creditDays),
            h.effectiveFrom,
            h.notes || "—",
            formatDateTime(h.createdAt),
          ])}
        />
      </Card>
    </>
  );
}
