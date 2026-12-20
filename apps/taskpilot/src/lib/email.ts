import { after } from "next/server";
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
 * Sends the invitation email after the response, without delaying it, while keeping the serverless
 * function alive until the email has been handed to the mail server (a bare un-awaited promise
 * can be frozen when the response ends on Vercel, and the email is then never sent).
 * A failure is logged: sendInvitationEmail reports it in its result rather than throwing.
 */
export function sendInvitationEmailAfterResponse(data: InvitationEmailData, label = "invitation"): void {
  const send = async () => {
    try {
      const result = await sendInvitationEmail(data);
      if (!result.success) console.error(`[Email] Failed to send ${label} email to ${data.recipientEmail}: ${result.error}`);
    } catch (err) {
      console.error(`[Email] Failed to send ${label} email to ${data.recipientEmail}:`, err);
    }
  };
  try {
    after(send);
  } catch {
    // Outside a request (scripts, tests): send now.
    void send();
  }
}

export interface TaskCreatedEmailData {
  recipientEmail: string;
  customerName: string;
  taskTitle: string;
  creatorName: string;
  boardName?: string;
}

/**
 * Send email to customer when a task is created for them.
 * In development: Logs to console if SMTP not configured.
 */
export async function sendTaskCreatedEmail(data: TaskCreatedEmailData): Promise<EmailResult> {
  const { recipientEmail, customerName, taskTitle, creatorName, boardName } = data;
  const subject = `Task created: ${taskTitle}`;

  if (process.env.NODE_ENV === "development" && !isSmtpConfigured()) {
    console.log("\n" + "=".repeat(60));
    console.log("📧 TASK CREATED EMAIL (Development Mode)");
    console.log("=".repeat(60));
    console.log(`To: ${recipientEmail}`);
    console.log(`Subject: ${subject}`);
    console.log("-".repeat(60));
    console.log(`Hi ${customerName},`);
    console.log();
    console.log(`A new task has been created for you.`);
    console.log(`Task: ${taskTitle}`);
    console.log(`Created by: ${creatorName}`);
    if (boardName) console.log(`Board: ${boardName}`);
    console.log();
    console.log(`You can view your tasks in the customer portal once you have access.`);
    console.log("=".repeat(60) + "\n");
    return { success: true, messageId: `dev-${Date.now()}` };
  }

  const portalUrl = process.env.NEXT_PUBLIC_APP_URL
    ? `${process.env.NEXT_PUBLIC_APP_URL}/portal`
    : "/portal";
  return sendViaSMTP({
    to: recipientEmail,
    subject,
    html: generateTaskCreatedEmailHtml(customerName, taskTitle, creatorName, boardName, portalUrl),
    text: generateTaskCreatedEmailText(customerName, taskTitle, creatorName, boardName, portalUrl),
  });
}

function generateTaskCreatedEmailText(
  customerName: string,
  taskTitle: string,
  creatorName: string,
  boardName: string | undefined,
  portalUrl: string
): string {
  return `
Hi ${customerName},

A new task has been created for you on TaskPilot.

Task: ${taskTitle}
Created by: ${creatorName}
${boardName ? `Board: ${boardName}` : ""}

You can view your tasks in the customer portal once you have access:
${portalUrl}

---
TaskPilot - Task Management Made Simple
  `.trim();
}

export interface CustomerPortalInviteEmailData {
  recipientEmail: string;
  customerName: string;
  inviteUrl: string;
  expiresInDays: number;
}

/**
 * Send email inviting customer to the portal.
 */
export async function sendCustomerPortalInviteEmail(
  data: CustomerPortalInviteEmailData
): Promise<EmailResult> {
  const { recipientEmail, customerName, inviteUrl, expiresInDays } = data;
  const subject = "You're invited to the TaskPilot Customer Portal";

  if (process.env.NODE_ENV === "development" && !isSmtpConfigured()) {
    console.log("\n" + "=".repeat(60));
    console.log("📧 CUSTOMER PORTAL INVITE (Development Mode)");
    console.log("=".repeat(60));
    console.log(`To: ${recipientEmail}`);
    console.log(`Subject: ${subject}`);
    console.log("-".repeat(60));
    console.log(`Hi ${customerName},`);
    console.log(`You've been invited to access the TaskPilot Customer Portal.`);
    console.log(`Click: ${inviteUrl}`);
    console.log(`Expires in ${expiresInDays} day(s).`);
    console.log("=".repeat(60) + "\n");
    return { success: true, messageId: `dev-${Date.now()}` };
  }

  return sendViaSMTP({
    to: recipientEmail,
    subject,
    html: generateCustomerPortalInviteHtml(customerName, inviteUrl, expiresInDays),
    text: generateCustomerPortalInviteText(customerName, inviteUrl, expiresInDays),
  });
}

function generateCustomerPortalInviteText(
  customerName: string,
  inviteUrl: string,
  expiresInDays: number
): string {
  return `
Hi ${customerName},

You've been invited to access the TaskPilot Customer Portal. You can view tasks created for you and track their progress.

Click the link below to get started (you'll need to sign in or create an account):
${inviteUrl}

This invitation expires in ${expiresInDays} day(s).

---
TaskPilot - Task Management Made Simple
  `.trim();
}

export function escapeHtml(str: string | null | undefined): string {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function generateCustomerPortalInviteHtml(
  customerName: string,
  inviteUrl: string,
  expiresInDays: number
): string {
  const safeName = escapeHtml(customerName);
  const safeUrl = escapeHtml(inviteUrl);
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Customer Portal Invitation</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 10px 10px 0 0;">
    <h1 style="color: white; margin: 0; font-size: 24px;">Portal Invitation</h1>
  </div>
  <div style="background: #f9fafb; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 10px 10px;">
    <p style="font-size: 16px; margin-top: 0;">Hi ${safeName},</p>
    <p style="font-size: 16px;">You've been invited to access the TaskPilot Customer Portal. You can view tasks created for you and track their progress.</p>
    <div style="text-align: center; margin: 25px 0;">
      <a href="${safeUrl}" style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 14px 30px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">Access Portal</a>
    </div>
    <p style="font-size: 14px; color: #6b7280;">This invitation expires in ${expiresInDays} day(s). You'll need to sign in or create an account.</p>
    <p style="font-size: 12px; color: #9ca3af; margin-bottom: 0;">TaskPilot - Task Management Made Simple</p>
  </div>
</body>
</html>
  `.trim();
}

function generateTaskCreatedEmailHtml(
  customerName: string,
  taskTitle: string,
  creatorName: string,
  boardName: string | undefined,
  portalUrl: string
): string {
  const safeCustomer = escapeHtml(customerName);
  const safeTitle = escapeHtml(taskTitle);
  const safeCreator = escapeHtml(creatorName);
  const safeBoard = boardName ? escapeHtml(boardName) : null;
  const safeUrl = escapeHtml(portalUrl);

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Task Created</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 10px 10px 0 0;">
    <h1 style="color: white; margin: 0; font-size: 24px;">Task Created</h1>
  </div>
  <div style="background: #f9fafb; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 10px 10px;">
    <p style="font-size: 16px; margin-top: 0;">Hi ${safeCustomer},</p>
    <p style="font-size: 16px;">A new task has been created for you. Here are the details:</p>
    <ul style="font-size: 16px;">
      <li><strong>Task:</strong> ${safeTitle}</li>
      <li><strong>Created by:</strong> ${safeCreator}</li>
      ${safeBoard ? `<li><strong>Board:</strong> ${safeBoard}</li>` : ""}
    </ul>
    <p style="font-size: 14px; color: #6b7280;">You can view your tasks in the customer portal once you have access. Ask your contact to invite you to the portal.</p>
    <div style="text-align: center; margin: 20px 0;">
      <a href="${safeUrl}" style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 14px 30px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">View Portal</a>
    </div>
    <p style="font-size: 12px; color: #9ca3af; margin-bottom: 0;">TaskPilot - Task Management Made Simple</p>
  </div>
</body>
</html>
  `.trim();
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

    if (process.env.NODE_ENV === "development") {
      console.log(`[Email] Sent successfully to ${options.to}, messageId: ${info.messageId}`);
    }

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
  const safeInviter = escapeHtml(inviterName);
  const safeOrg = escapeHtml(organizationName);
  const safeRole = escapeHtml(role);
  const safeUrl = escapeHtml(invitationUrl);

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Invitation to ${safeOrg}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 10px 10px 0 0;">
    <h1 style="color: white; margin: 0; font-size: 24px;">You're Invited! 🎉</h1>
  </div>
  
  <div style="background: #f9fafb; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 10px 10px;">
    <p style="font-size: 16px; margin-top: 0;">Hi there!</p>
    
    <p style="font-size: 16px;">
      <strong>${safeInviter}</strong> has invited you to join 
      <strong>${safeOrg}</strong> on TaskPilot as a <strong>${safeRole}</strong>.
    </p>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="${safeUrl}" 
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
      <a href="${safeUrl}" style="color: #667eea; word-break: break-all;">${safeUrl}</a>
    </p>
  </div>
</body>
</html>
  `.trim();
}

export interface TaskEscalationEmailData {
  recipientEmail: string;
  recipientName: string;
  escalatorName: string;
  organizationName: string;
  taskTitle: string;
  taskId: string;
  boardId: string;
  dueDate?: string | null;
  urgencyLevel: string;
  message?: string | null;
  isCustomerEscalation?: boolean;
  /** Where the task opens for the recipient (a collaborator org's projection); defaults to the board. */
  taskPath?: string;
}

/**
 * Send an escalation email to a collaborator or task creator when a task requires urgent attention.
 */
export async function sendTaskEscalationEmail(
  data: TaskEscalationEmailData
): Promise<EmailResult> {
  const {
    recipientEmail,
    recipientName,
    escalatorName,
    organizationName,
    taskTitle,
    taskId,
    boardId,
    dueDate,
    urgencyLevel,
    message,
    isCustomerEscalation,
    taskPath,
  } = data;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const taskUrl = `${appUrl}${taskPath ?? `/board/${boardId}?task=${taskId}`}`;
  const subject = isCustomerEscalation
    ? `[Customer Escalation] ${escalatorName}: "${taskTitle}" requires attention`
    : `[Escalation] Urgent: "${taskTitle}" requires your attention`;

  if (process.env.NODE_ENV === "development" && !isSmtpConfigured()) {
    console.log("\n" + "=".repeat(60));
    console.log(isCustomerEscalation ? "🚨 CUSTOMER TASK ESCALATION EMAIL (Development Mode)" : "🚨 TASK ESCALATION EMAIL (Development Mode)");
    console.log("=".repeat(60));
    console.log(`To: ${recipientEmail} (${recipientName})`);
    console.log(`Subject: ${subject}`);
    console.log(`Escalated by: ${escalatorName} (${isCustomerEscalation ? "Customer" : organizationName})`);
    console.log(`Urgency: ${urgencyLevel.toUpperCase()}`);
    if (dueDate) console.log(`Due Date: ${new Date(dueDate).toLocaleDateString()}`);
    if (message) console.log(`Note: ${message}`);
    console.log(`Task Link: ${taskUrl}`);
    console.log("=".repeat(60) + "\n");

    return {
      success: true,
      messageId: `dev-escalation-${Date.now()}`,
    };
  }

  return sendViaSMTP({
    to: recipientEmail,
    subject,
    html: generateTaskEscalationEmailHtml({
      recipientName,
      escalatorName,
      organizationName,
      taskTitle,
      taskUrl,
      dueDate,
      urgencyLevel,
      message,
      isCustomerEscalation,
    }),
    text: generateTaskEscalationEmailText({
      recipientName,
      escalatorName,
      organizationName,
      taskTitle,
      taskUrl,
      dueDate,
      urgencyLevel,
      message,
      isCustomerEscalation,
    }),
  });
}

function generateTaskEscalationEmailText(params: {
  recipientName: string;
  escalatorName: string;
  organizationName: string;
  taskTitle: string;
  taskUrl: string;
  dueDate?: string | null;
  urgencyLevel: string;
  message?: string | null;
  isCustomerEscalation?: boolean;
}): string {
  const { recipientName, escalatorName, organizationName, taskTitle, taskUrl, dueDate, urgencyLevel, message, isCustomerEscalation } = params;
  return `
URGENT: ${isCustomerEscalation ? "CUSTOMER TASK ESCALATION" : "TASK ESCALATION"}

Hi ${recipientName},

${escalatorName} ${isCustomerEscalation ? "(Customer)" : `from "${organizationName}"`} has escalated the task "${taskTitle}".

Urgency Level: ${urgencyLevel.toUpperCase()}
${dueDate ? `Due Date: ${new Date(dueDate).toLocaleDateString()}` : ""}
${message ? `Note:\n${message}\n` : ""}

Please open the task and review:
${taskUrl}

---
TaskPilot - Task Management & Collaboration
  `.trim();
}

function generateTaskEscalationEmailHtml(params: {
  recipientName: string;
  escalatorName: string;
  organizationName: string;
  taskTitle: string;
  taskUrl: string;
  dueDate?: string | null;
  urgencyLevel: string;
  message?: string | null;
  isCustomerEscalation?: boolean;
}): string {
  const { recipientName, escalatorName, organizationName, taskTitle, taskUrl, dueDate, urgencyLevel, message, isCustomerEscalation } = params;
  const safeRecipient = escapeHtml(recipientName);
  const safeEscalator = escapeHtml(escalatorName);
  const safeOrg = escapeHtml(organizationName);
  const safeTaskTitle = escapeHtml(taskTitle);
  const safeUrgency = escapeHtml(urgencyLevel);
  const safeMessage = message ? escapeHtml(message) : null;
  const safeTaskUrl = escapeHtml(taskUrl);

  const headline = isCustomerEscalation ? "Customer Escalation" : "Task Escalation";
  const subText = isCustomerEscalation
    ? `Customer <strong>${safeEscalator}</strong> has sent an escalation regarding task <strong>"${safeTaskTitle}"</strong>.`
    : `<strong>${safeEscalator}</strong> (${safeOrg}) has sent an urgent escalation regarding the following task assigned to you:`;

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Task Escalation</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f3f4f6;">
  <div style="background: #dc2626; padding: 24px 30px; border-radius: 12px 12px 0 0; text-align: left;">
    <span style="background: rgba(255,255,255,0.2); color: white; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">${headline}</span>
    <h1 style="color: white; margin: 12px 0 0; font-size: 22px; font-weight: 700;">Action Required: ${safeTaskTitle}</h1>
  </div>
  
  <div style="background: #ffffff; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
    <p style="font-size: 16px; margin-top: 0;">Hi <strong>${safeRecipient}</strong>,</p>
    
    <p style="font-size: 15px; color: #4b5563;">
      ${subText}
    </p>

    <div style="background: #fef2f2; border-left: 4px solid #ef4444; padding: 16px 20px; border-radius: 4px; margin: 20px 0;">
      <p style="margin: 0 0 8px; font-size: 14px;"><strong>Task:</strong> ${safeTaskTitle}</p>
      <p style="margin: 0 0 8px; font-size: 14px;"><strong>Urgency:</strong> <span style="color: #dc2626; font-weight: 600; text-transform: capitalize;">${safeUrgency}</span></p>
      ${dueDate ? `<p style="margin: 0 0 8px; font-size: 14px;"><strong>Due Date:</strong> ${new Date(dueDate).toLocaleDateString()}</p>` : ""}
      ${safeMessage ? `<p style="margin: 12px 0 0; font-size: 14px; color: #374151; border-top: 1px dashed #fca5a5; padding-top: 10px;"><em>"${safeMessage}"</em></p>` : ""}
    </div>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="${safeTaskUrl}" 
         style="display: inline-block; background: #dc2626; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 15px; box-shadow: 0 2px 4px rgba(220,38,38,0.3);">
        Open Task & Update Status
      </a>
    </div>
    
    <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;">
    
    <p style="font-size: 12px; color: #9ca3af; margin-bottom: 0; text-align: center;">
      This escalation was generated by TaskPilot on behalf of ${safeOrg}.
    </p>
  </div>
</body>
</html>
  `.trim();
}

