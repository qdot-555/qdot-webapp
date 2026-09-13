# Authentication & Onboarding Pages

This module covers sign-in, account creation, two-factor challenge interception, password recovery, and tenant setup wizards.

## Pages

### 1. `/login`
- **Source**: `src/app/(auth)/login/page.tsx`
- **Layout**: `src/app/(auth)/layout.tsx`
- **Access**: Public
- **Features**:
  - Email + password authentication.
  - One-click OAuth with Google and Microsoft.
  - Magic link OTP login.
  - Redirect handling via `?redirect=<target_path>`.

---

### 2. `/login/mfa`
- **Source**: `src/app/(auth)/login/mfa/page.tsx`
- **Access**: Intermediate session (`aal1`)
- **Features**:
  - Intercepted by Next.js edge proxy (`src/proxy.ts`) when user has verified TOTP authenticator factors.
  - Validates 6-digit TOTP code before escalating session to `aal2`.

---

### 3. `/signup`
- **Source**: `src/app/(auth)/signup/page.tsx`
- **Access**: Public
- **Features**:
  - Registers Supabase Auth user.
  - Auto-provisions personal workspace and profile record.
  - Redirects to onboarding.

---

### 4. `/forgot-password`
- **Source**: `src/app/(auth)/forgot-password/page.tsx`
- **Access**: Public
- **Features**:
  - Password recovery request form triggering email reset link.

---

### 5. `/reset-password`
- **Source**: `src/app/(auth)/reset-password/page.tsx`
- **Access**: Password recovery link with valid auth token
- **Features**:
  - Password change form with strength validator.

---

### 6. `/onboarding`
- **Source**: `src/app/onboarding/page.tsx`
- **Access**: Authenticated users without an organization
- **Features**:
  - Guided 3-step setup: Company profile, initial team invitations, and default board template selection.
