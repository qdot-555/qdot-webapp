import { describe, expect, it, vi } from "vitest";
import {
  buildOtpRequestMessage,
  buildWhatsAppOtpUrl,
  DEFAULT_PORTAL_URLS,
  matchPortalSlugsForTaskTitle,
  resolveEntryLaunchUrl,
  resolveLaunchUrl,
} from "@/components/credentials/credentialRowActions";
import {
  dispatchOpenChatThread,
  OPEN_CHAT_THREAD_EVENT,
  type OpenChatThreadDetail,
} from "@/lib/chat/open-chat-event";

describe("credentialRowActions auditor workflow helpers", () => {
  describe("resolveLaunchUrl", () => {
    it("prefers org-configured siteUrl over default portal URL", () => {
      expect(
        resolveLaunchUrl({
          slug: "gst",
          siteUrl: "https://custom.gst.example/login",
        })
      ).toBe("https://custom.gst.example/login");
    });

    it("falls back to official Indian government portal URL when siteUrl is null", () => {
      expect(resolveLaunchUrl({ slug: "income-tax", siteUrl: null })).toBe(
        DEFAULT_PORTAL_URLS["income-tax"]
      );
      expect(resolveLaunchUrl({ slug: "gst", siteUrl: "" })).toBe(DEFAULT_PORTAL_URLS.gst);
      expect(resolveLaunchUrl({ slug: "tds", siteUrl: null })).toBe(DEFAULT_PORTAL_URLS.tds);
      expect(resolveLaunchUrl({ slug: "mca", siteUrl: null })).toBe(DEFAULT_PORTAL_URLS.mca);
    });

    it("returns null for unknown slugs without a configured siteUrl", () => {
      expect(resolveLaunchUrl({ slug: "grocery-list", siteUrl: null })).toBeNull();
      expect(resolveLaunchUrl(null)).toBeNull();
    });
  });

  describe("resolveEntryLaunchUrl", () => {
    it("prefers a per-entry url column value over the type default", () => {
      expect(
        resolveEntryLaunchUrl(
          { customValues: { "url-col": "portal.custom-vendor.example/login" } },
          {
            slug: "custom-site",
            siteUrl: null,
            columns: [
              {
                id: "url-col",
                typeId: "t1",
                columnName: "Website URL",
                columnKey: "custom",
                columnType: "url",
                position: 2,
                isPasswordColumn: false,
              },
            ],
          }
        )
      ).toBe("https://portal.custom-vendor.example/login");
    });

    it("falls back to the credential type launch URL when no entry URL is set", () => {
      expect(
        resolveEntryLaunchUrl(
          { customValues: { "url-col": "  " } },
          {
            slug: "gst",
            siteUrl: null,
            columns: [
              {
                id: "url-col",
                typeId: "t1",
                columnName: "Website URL",
                columnKey: "custom",
                columnType: "url",
                position: 2,
                isPasswordColumn: false,
              },
            ],
          }
        )
      ).toBe(DEFAULT_PORTAL_URLS.gst);
    });
  });

  describe("matchPortalSlugsForTaskTitle", () => {
    it("matches common Indian compliance task titles to the right portal slugs", () => {
      expect(matchPortalSlugsForTaskTitle("File ITR-3 for FY 2025-26")).toContain("income-tax");
      expect(matchPortalSlugsForTaskTitle("Download 26AS & AIS")).toContain("income-tax");
      expect(matchPortalSlugsForTaskTitle("File GSTR-3B for June")).toContain("gst");
      expect(matchPortalSlugsForTaskTitle("Generate e-Invoice IRN")).toContain("e-invoice");
      expect(matchPortalSlugsForTaskTitle("TDS 26Q return filing")).toEqual(
        expect.arrayContaining(["tds", "tds-correction"])
      );
      expect(matchPortalSlugsForTaskTitle("MCA AOC-4 annual filing")).toContain("mca");
      expect(matchPortalSlugsForTaskTitle("EPFO ECR monthly challan")).toContain("epf");
      expect(matchPortalSlugsForTaskTitle("FSSAI license renewal")).toContain("fssai");
    });

    it("does not match unrelated tasks", () => {
      expect(matchPortalSlugsForTaskTitle("Call client for bank statement")).toEqual([]);
      expect(matchPortalSlugsForTaskTitle("")).toEqual([]);
      expect(matchPortalSlugsForTaskTitle(null)).toEqual([]);
    });
  });

  describe("buildOtpRequestMessage", () => {
    it("formats customer name and portal name into a polite OTP request", () => {
      expect(
        buildOtpRequestMessage({
          customerName: "Manoj",
          portalName: "Income Tax",
        })
      ).toBe(
        "Hi Manoj, we are logging in to the Income Tax portal on your behalf for filing. Could you please share the OTP when you receive it?"
      );
    });

    it("falls back gracefully when options are omitted", () => {
      expect(buildOtpRequestMessage()).toBe(
        "Hi, we are logging in to the tax/compliance portal on your behalf for filing. Could you please share the OTP when you receive it?"
      );
    });
  });

  describe("dispatchOpenChatThread", () => {
    it("dispatches OPEN_CHAT_THREAD_EVENT with threadId and draft payload", () => {
      const target = new EventTarget();
      const listener = vi.fn();
      target.addEventListener(OPEN_CHAT_THREAD_EVENT, listener);
      vi.stubGlobal("window", target);

      try {
        dispatchOpenChatThread({
          threadId: "thread-123",
          draft: "Please share the OTP",
        });

        expect(listener).toHaveBeenCalledTimes(1);
        const event = listener.mock.calls[0]?.[0] as CustomEvent<OpenChatThreadDetail>;
        expect(event.type).toBe(OPEN_CHAT_THREAD_EVENT);
        expect(event.detail).toEqual({
          threadId: "thread-123",
          draft: "Please share the OTP",
        });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("is a no-op when threadId is empty", () => {
      const target = new EventTarget();
      const listener = vi.fn();
      target.addEventListener(OPEN_CHAT_THREAD_EVENT, listener);
      vi.stubGlobal("window", target);

      try {
        dispatchOpenChatThread({ threadId: "", draft: "Hi" });
        expect(listener).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe("buildWhatsAppOtpUrl", () => {
    it("formats 10-digit Indian mobile numbers with 91 prefix and encodes OTP message", () => {
      const url = buildWhatsAppOtpUrl("9876543210", {
        customerName: "Acme Traders",
        portalName: "Income Tax",
      });
      expect(url).not.toBeNull();
      expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
      expect(decodeURIComponent(url!)).toContain("Hi Acme Traders");
      expect(decodeURIComponent(url!)).toContain("Income Tax portal");
      expect(decodeURIComponent(url!)).toContain("OTP");
    });

    it("preserves +91 prefixed formatted numbers and normalizes leading 0", () => {
      expect(buildWhatsAppOtpUrl("+91 98765-43210")).toMatch(/^https:\/\/wa\.me\/919876543210\?/);
      expect(buildWhatsAppOtpUrl("09876543210")).toMatch(/^https:\/\/wa\.me\/919876543210\?/);
    });

    it("returns null for empty or invalid phone numbers", () => {
      expect(buildWhatsAppOtpUrl("")).toBeNull();
      expect(buildWhatsAppOtpUrl(null)).toBeNull();
      expect(buildWhatsAppOtpUrl("12345")).toBeNull();
    });
  });
});
