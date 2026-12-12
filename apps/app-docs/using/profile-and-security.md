# Profile & Security

Your **Personal Settings** (`/settings` and `/settings/profile`) control theme preferences, browser push notifications, contact details, password, two-factor authentication (TOTP), identity verification, and bank/statutory details. Separate from your personal account card, **Employee Profile** (`/settings/employee-profile`) stores HR and emergency metadata.

---

## Personal Settings overview (`/settings`)

![Personal Settings overview showing Appearance theme selector and Browser notifications controls](/screenshots/settings-hub.png)

Open **App Drawer → Settings** (or **User Menu → Personal Settings**) to access:

| Section / Control | What it does |
|---|---|
| **Search settings…** (sidebar) | Filters personal settings items in real time. |
| **Appearance** (`System` / `Light` / `Dark`) | Switches the UI color theme between following your device setting, Always light, or Always dark. |
| **Browser notifications** | Enable or disable desktop/mobile Web Push on the current browser and toggle categories (**Messages**, **Tasks**, **Mentions**, **Invitations**). See [Notifications & Mentions](/using/notifications-and-mentions). |
| **Personal Profile** (`/settings/profile`) | Opens the tabbed profile editor (**About**, **Security**, **Bank**, **Statutory**, **Payroll**). |
| **Notifications** (`/settings/notifications`) | Opens dedicated browser push settings. |
| **Employee Profile** (`/settings/employee-profile`) | Opens employment code, designation, department, joining date, and emergency contact details. |
| **Organization Settings** link | Jumps straight to **Organization Hub** (`/settings/organization/hub`) for the active workspace. |

---

## Personal Profile (`/settings/profile` and `/profile/standalone`)

![Personal Profile screen showing cover photo, avatar, completeness bar, and tabbed sections](/screenshots/personal-settings.png)

You can open **Personal Profile** either inside Settings (`/settings/profile`) or in full-bleed mode (`/profile/standalone`).

### Header, photos & completeness

- **Cover photo (`Camera` button at top-right of banner)** — Upload (**Add cover photo** / **Change cover**) or **Remove cover** (`JPG`/`PNG`/`WebP`, up to `5 MB`).
- **Profile photo (hover/click avatar or `Camera` badge)** — Upload and crop a profile picture shown across boards, assignments, and comments.
- **Profile completeness bar** — Displays percentage completion across profile sections.
- **Sticky footer buttons** (`Save Changes` / `Cancel`) — **Save Changes** saves edits across the form; **Cancel** asks **Discard unsaved changes?** (**Keep editing** vs **Discard changes**) when unsaved edits exist. *(Hidden on the **Security** tab because password and MFA actions save immediately.)*

### **About** tab

| Card | Controls & behavior |
|---|---|
| **Role** | Edit **Job title** and **Department** shown to teammates across boards and mentions. |
| **Contact** | Update **Mobile number** (`phoneNumber`). Your sign-in **Email** is read-only (contact support if it must change). |
| **Bio** | Free-text **About you** introduction with a `500`-character counter (`0/500`). |
| **Location** | **Address**, **Country**, **PIN code**, **State**, and **City**. Entering an Indian PIN auto-fills **City** and **State**. |
| **Verify your identity** (PAN via Setu) | Enter your 10-character **PAN**, tick the Setu verification **consent checkbox**, and click **Verify PAN**. Once verified, displays **Verified identity** (full name, PAN, tax metadata, verification reference) and a **Re-verify** option. |

### **Security** tab

The **Security** tab contains three independent modules that apply changes immediately without clicking the footer Save button:

1. **Appearance** — Switch between **System**, **Light**, and **Dark** theme.
2. **Password** —
   - For email/password accounts: enter **Current password**, **New password** (with live strength meter & requirements), **Confirm new password**, and click **Change password**. Or click **Reset it by email** (`/forgot-password`) if you forgot the current password.
   - For phone/OAuth-only accounts with no password set yet: shows **Set password** (no current password field).
3. **Two-step verification (Authenticator app)** — Click **Set up authenticator** to display a TOTP QR code and manual secret key, scan it with Google Authenticator/Authy/1Password, enter the 6-digit **Verification code**, and click **Verify and enable**. Once active, use **Remove authenticator** to unenroll.

### **Bank**, **Statutory**, and **Payroll** tabs

- **Bank** — Store **Bank account number** (masked by default with eye show/hide toggle), **Confirm account number**, 11-character **IFSC code**, **Account type** (`Savings`, `Current`, `Salary`), and **Account holder type** (`Primary`, `Joint`), then click **Save Changes**.
- **Statutory** — Enter **PF Universal Account Number (UAN)** and **Employee State Insurance (ESI) IP Number**, plus view active statutory compliance cards, then click **Save Changes**.
- **Payroll** — Placeholder view (*"Payroll information will live here soon — slips, tax summaries, and related details in one place."*).

---

## Employee Profile (`/settings/employee-profile`)

![Employee Profile page showing Employment Information and Medical & Emergency Contacts sections](/screenshots/employee-profile.png)

Open **Settings → Employee Profile** (`/settings/employee-profile`) to manage workplace and HR details separately from personal account settings:

| Section | Fields |
|---|---|
| **Employment Information** | **Employee Code / Staff ID**, **Official Designation / Title**, **Department**, **Date of Joining**, and **Employment Type** (`Full Time`, `Part Time`, `Contract / Consultant`, `Article / Intern`). |
| **Medical & Emergency Contacts** | **Emergency Contact Person**, **Emergency Phone Number**, and **Blood Group**. |

Edit any fields and click **Save Employee Details** to save.

## Related guides

- [Your first steps](/guide/getting-started) — Sign-in methods and initial onboarding
- [Notifications & Mentions](/using/notifications-and-mentions) — Browser push and in-app notifications
- [Organization](/using/organization) — Company profile, PAN/GST verification, and structure
- [FAQ](/help/faq) — Common login, OTP, and PAN verification questions
