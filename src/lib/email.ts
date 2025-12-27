/**
 * Email Service for Invitation Notifications
 *
 * This module handles sending invitation emails using SMTP.
 *
 * Configuration:
 * - Development: Logs to console (no SMTP required)
 * - Production: Uses Nodemailer with SMTP configuration
 *
 * Required environment variables for production:
 * - SMTP_HOST: SMTP server hostname (e.g., smtp.gmail.com)
 * - SMTP_PORT: SMTP port (typically 587 for TLS, 465 for SSL)
 * - SMTP_USER: SMTP authentication username
 * - SMTP_PASS: SMTP authentication password
 * - SMTP_FROM_EMAIL: Sender email address (e.g., no-reply@yourdomain.com)
 * - SMTP_FROM_NAME: Sender display name (e.g., "TaskPilot")
 * - SMTP_SECURE: Set to "true" for SSL (port 465), omit for TLS (port 587)
 */

import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { generateInvitationUrl } from "./invitation-tokens";

export interface InvitationEmailData {
  recipientEmail: string;
  inviterName: string;
  organizationName: string;
  role: string;
  token: string;
  expiresAt: Date;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

// ============================================================================
// SMTP CONFIGURATION
// ============================================================================

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
}

/**
 * Get SMTP configuration from environment variables
 */
function getSmtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const fromEmail = process.env.SMTP_FROM_EMAIL;
  const fromName = process.env.SMTP_FROM_NAME || "TaskPilot";
  const secure = process.env.SMTP_SECURE === "true";

  // All required fields must be present
  if (!host || !port || !user || !pass || !fromEmail) {
    return null;
  }

  return {
    host,
    port: parseInt(port, 10),
    secure,
    user,
    pass,
    fromEmail,
    fromName,
  };
}

/**
 * Check if SMTP is configured
 */
export function isSmtpConfigured(): boolean {
  return getSmtpConfig() !== null;
}

// Singleton transporter instance
let transporter: Transporter | null = null;

/**
 * Get or create the SMTP transporter
 */
function getTransporter(): Transporter | null {
  if (transporter) {
    return transporter;
  }

  const config = getSmtpConfig();
  if (!config) {
    return null;
  }

  transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });

  return transporter;
}

// ============================================================================
// EMAIL SENDING
// ============================================================================

/**
 * Send an invitation email to a user.
 *
 * In development: Logs the invitation details to console
 * In production: Sends email via SMTP using Nodemailer
 *
 * @param data - Invitation email data
 * @returns Result object with success status
 */
export async function sendInvitationEmail(data: InvitationEmailData): Promise<EmailResult> {
  const {
    recipientEmail,
    inviterName,
    organizationName,
    role,
    token,
    expiresAt,
  } = data;

  const invitationUrl = generateInvitationUrl(token);
  const expiresInDays = Math.ceil((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  const subject = `You've been invited to join ${organizationName} on TaskPilot`;

  // In development, log the invitation details (unless SMTP is explicitly configured)
  if (process.env.NODE_ENV === "development" && !isSmtpConfigured()) {
    console.log("\n" + "=".repeat(60));
    console.log("📧 INVITATION EMAIL (Development Mode)");
    console.log("=".repeat(60));
    console.log(`To: ${recipientEmail}`);
    console.log(`Subject: ${subject}`);
    console.log("-".repeat(60));
    console.log(`Hi there!`);
    console.log();
    console.log(`${inviterName} has invited you to join "${organizationName}" as a ${role}.`);
    console.log();
    console.log(`Click the link below to accept the invitation:`);
    console.log(`🔗 ${invitationUrl}`);
    console.log();
    console.log(`This invitation expires in ${expiresInDays} day(s).`);
    console.log("=".repeat(60) + "\n");

    return {
      success: true,
      messageId: `dev-${Date.now()}`,
    };
  }

  // Production (or dev with SMTP configured): Send via SMTP
  return sendViaSMTP({
    to: recipientEmail,
    subject,
    html: generateInvitationEmailHtml(inviterName, organizationName, role, invitationUrl, expiresInDays),
    text: generateInvitationEmailText(inviterName, organizationName, role, invitationUrl, expiresInDays),
  });
}

/**
 * Send email via SMTP using Nodemailer
 */
async function sendViaSMTP(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailResult> {
  const mailer = getTransporter();
  const config = getSmtpConfig();

  if (!mailer || !config) {
    console.warn(
      `[Email] SMTP not configured. Please set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM_EMAIL environment variables.`
    );
    return {
      success: false,
      error: "SMTP not configured. Check server logs for details.",
    };
  }

  try {
    const info = await mailer.sendMail({
      from: `"${config.fromName}" <${config.fromEmail}>`,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });

    console.log(`[Email] Sent successfully to ${options.to}, messageId: ${info.messageId}`);

    return {
      success: true,
      messageId: info.messageId,
    };
  } catch (error) {
    console.error("[Email] SMTP send error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown SMTP error",
    };
  }
}

/**
 * Generate plain text email content for invitation
 */
function generateInvitationEmailText(
  inviterName: string,
  organizationName: string,
  role: string,
  invitationUrl: string,
  expiresInDays: number
): string {
  return `
You've been invited to join ${organizationName} on TaskPilot!

Hi there!

${inviterName} has invited you to join "${organizationName}" as a ${role}.

Click the link below to accept the invitation:
${invitationUrl}

This invitation will expire in ${expiresInDays} day(s).

If you didn't expect this invitation, you can safely ignore this email.

---
TaskPilot - Task Management Made Simple
  `.trim();
}

/**
 * Generate HTML email content for invitation
 * Can be used by Edge Functions or other email providers
 */
export function generateInvitationEmailHtml(
  inviterName: string,
  organizationName: string,
  role: string,
  invitationUrl: string,
  expiresInDays: number
): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Invitation to ${organizationName}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 10px 10px 0 0;">
    <h1 style="color: white; margin: 0; font-size: 24px;">You're Invited! 🎉</h1>
  </div>
  
  <div style="background: #f9fafb; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 10px 10px;">
    <p style="font-size: 16px; margin-top: 0;">Hi there!</p>
    
    <p style="font-size: 16px;">
      <strong>${inviterName}</strong> has invited you to join 
      <strong>${organizationName}</strong> on TaskPilot as a <strong>${role}</strong>.
    </p>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="${invitationUrl}" 
         style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 14px 30px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">
        Accept Invitation
      </a>
    </div>
    
    <p style="font-size: 14px; color: #6b7280;">
      This invitation will expire in <strong>${expiresInDays} day(s)</strong>.
    </p>
    
    <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
    
    <p style="font-size: 12px; color: #9ca3af; margin-bottom: 0;">
      If you didn't expect this invitation, you can safely ignore this email.
      <br><br>
      Can't click the button? Copy this link:<br>
      <a href="${invitationUrl}" style="color: #667eea; word-break: break-all;">${invitationUrl}</a>
    </p>
  </div>
</body>
</html>
  `.trim();
}

