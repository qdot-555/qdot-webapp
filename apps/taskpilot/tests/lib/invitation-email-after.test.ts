import { beforeEach, describe, expect, it, vi } from "vitest";

// Invitation emails are sent through next/server's after(): the response is not delayed, and the
// serverless function stays alive until the email is handed over (a bare un-awaited promise can be
// frozen on Vercel and the email never sent). A failed send is logged, not swallowed.
const h = vi.hoisted(() => ({ scheduled: [] as Array<() => Promise<void>>, sendMail: vi.fn() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<Record<string, unknown>>()), after: (fn: () => Promise<void>) => h.scheduled.push(fn) }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: h.sendMail }) } }));

const data = { recipientEmail: "new@example.test", inviterName: "Ann", organizationName: "Acme", role: "collaborator", token: "t", expiresAt: new Date(Date.now() + 86400000) };

describe("sendInvitationEmailAfterResponse", () => {
  beforeEach(() => {
    h.scheduled.length = 0;
    h.sendMail.mockReset();
    vi.stubEnv("SMTP_HOST", "smtp.example.test");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "u");
    vi.stubEnv("SMTP_PASS", "p");
    vi.stubEnv("SMTP_FROM_EMAIL", "no-reply@example.test");
  });

  it("schedules the send with after() and sends when it runs", async () => {
    const { sendInvitationEmailAfterResponse } = await import("@/lib/email");
    h.sendMail.mockResolvedValue({ messageId: "m1" });
    sendInvitationEmailAfterResponse(data, "collaborator invitation");
    expect(h.sendMail).not.toHaveBeenCalled();
    expect(h.scheduled).toHaveLength(1);
    await h.scheduled[0]();
    expect(h.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "new@example.test" }));
  });

  it("logs a failed send", async () => {
    const { sendInvitationEmailAfterResponse } = await import("@/lib/email");
    h.sendMail.mockRejectedValue(new Error("535 auth failed"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    sendInvitationEmailAfterResponse(data, "collaborator invitation");
    await h.scheduled[0]();
    expect(log.mock.calls.flat().join(" ")).toContain("Failed to send collaborator invitation email to new@example.test: 535 auth failed");
  });
});
