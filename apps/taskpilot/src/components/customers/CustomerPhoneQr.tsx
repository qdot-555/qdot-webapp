"use client";

import { QRCodeSVG } from "qrcode.react";
import { phoneForDisplay } from "@/lib/auth/phone";
import { cn } from "@/lib/utils";

/** Digits (and leading +) for a dialable tel: URI. */
export function toTelUri(phoneNumber: string): string | null {
  const trimmed = phoneNumber.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/[^\d+]/g, "");
  if (!normalized || normalized === "+") return null;
  return `tel:${normalized}`;
}

type CustomerPhoneQrProps = {
  phoneNumber: string;
  customerName?: string;
  /** Pixel size of the QR square. */
  size?: number;
  className?: string;
};

/**
 * QR encoding a tel: URI so scanning with a phone opens the dialer.
 * Shows the mobile number under the QR for quick reading.
 */
export function CustomerPhoneQr({
  phoneNumber,
  customerName,
  size = 48,
  className,
}: CustomerPhoneQrProps) {
  const telUri = toTelUri(phoneNumber);
  if (!telUri) return null;

  const displayPhone = phoneForDisplay(phoneNumber) || phoneNumber.trim();
  const label = customerName
    ? `QR code to call ${customerName}`
    : "QR code to call customer";

  return (
    <span
      className={cn(
        "inline-flex shrink-0 flex-col items-center gap-1.5",
        className
      )}
      title={`Scan to call ${displayPhone}`}
      aria-label={label}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <span className="rounded-sm bg-white p-0.5 shadow-sm ring-1 ring-border/60">
        <QRCodeSVG
          value={telUri}
          size={size}
          level="M"
          marginSize={0}
          bgColor="#ffffff"
          fgColor="#0a0a0a"
          aria-hidden
        />
      </span>
      <a
        href={telUri}
        className="whitespace-nowrap text-center text-[11px] font-medium leading-tight text-foreground/90 underline-offset-2 hover:underline"
        onClick={(e) => e.stopPropagation()}
      >
        {displayPhone}
      </a>
    </span>
  );
}
