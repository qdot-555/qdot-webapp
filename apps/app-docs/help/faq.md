# FAQ

Answers to common questions about using TaskPilot.

## Sign-in and account

### I cannot log in with email and password

- Check that **Caps Lock** is off and your email is spelled correctly.
- Use **Forgot password** if your organization supports password reset.
- Try **Google** or **Microsoft** if your company uses single sign-on.
- Contact your workspace **admin** if your account was deactivated.

### OTP or phone login does not work

- Request a **new code** and wait a minute before trying again.
- Make sure your phone number is correct on your profile.
- Avoid using one phone number for **multiple accounts** — this can block login. Use a unique number per account or ask your admin to fix duplicate links.

### I was invited but do not see the organization

- Accept the invitation from the **same email** that received it.
- Sign out and sign in again after accepting.
- Use the **workspace switcher** in the top bar to select the organization.

### The same email is both a team member and a customer

Your organization may use one email in more than one role. If login behaves unexpectedly, tell your **admin** which role you need (internal team vs customer portal). They can adjust memberships.

## Workspaces and access

### I only see a personal workspace

You signed up directly without an organization invitation. Join a company by accepting an invite, or create an organization if you are setting up TaskPilot for your team.

### I cannot edit a board or task

Your role may be **viewer**, or the board may be read-only for you. Ask an **admin** or **board owner** to upgrade your role or grant access.

### I do not see certain reports

Most detailed reports are limited to **owners** and **admins**. **Team workload** is usually available to all members. See [Reports](/using/reports).

## Boards and tasks

### I cannot drag a task

Try refreshing the page. On mobile, use the task detail view to change the **column** instead of drag-and-drop.

### I deleted a task by mistake

Deleted tasks generally **cannot be restored** by users. Contact your admin immediately; backups depend on your organization’s policies.

### Where is the task detail window?

Click any **task card** on a board. TaskPilot opens a detail panel or page with the full summary, similar to Jira.

## Profile and verification

### PAN verification failed

- Confirm your PAN is saved on your **personal** profile or **company** profile (whichever you are verifying).
- Enable the **consent** checkbox if required.
- For company profiles, ensure the PAN matches the PAN embedded in the GSTIN if both are set.
- Try again later; the verification service may be temporarily unavailable.
- Contact your admin if failures continue.

### Company profile asks for PAN

Company PAN is now required. Open **Settings** → **Company / Organization Profile**, enter a valid 10-character PAN on the About tab, then save. Verification with Setu is optional.

## Getting more help

- Ask your **workspace administrator** for organization-specific rules.
- Developers maintaining TaskPilot should use **tech-docs** (`yarn docs:dev` from the project root).
