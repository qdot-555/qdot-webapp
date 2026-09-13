# Authentication & Sessions API

The Authentication API manages user identity, session lifecycles, password recovery, and multi-factor authentication (MFA).

## Endpoints

### 1. Check Email Registration
- **Method**: `POST`
- **Path**: `/api/auth/check-email`
- **Auth**: None (Public)
- **Source**: `src/app/api/auth/check-email/route.ts`

#### Request
```json
{
  "email": "user@example.com"
}
```

#### Response (`200 OK`)
```json
{
  "ok": true,
  "exists": true
}
```

---

### 2. Lookup Email Account Details
- **Method**: `POST`
- **Path**: `/api/auth/lookup-email`
- **Auth**: None (Public)
- **Source**: `src/app/api/auth/lookup-email/route.ts`

Returns available authentication providers (password, Google, Microsoft) and existing tenant associations.

#### Request
```json
{
  "email": "user@example.com"
}
```

#### Response (`200 OK`)
```json
{
  "ok": true,
  "exists": true,
  "providers": ["email", "google"],
  "hasOrganizations": true
}
```

---

### 3. Forgot Password / Password Reset
- **Method**: `POST`
- **Path**: `/api/auth/forgot-password`
- **Auth**: None (Public)
- **Source**: `src/app/api/auth/forgot-password/route.ts`

Sends a password reset email via Supabase Auth.

#### Request
```json
{
  "email": "user@example.com"
}
```

#### Response (`200 OK`)
```json
{
  "ok": true,
  "message": "Password reset email sent if account exists"
}
```

---

### 4. Send One-Time Passcode (OTP)
- **Method**: `POST`
- **Path**: `/api/auth/otp/send`
- **Auth**: None (Public)
- **Source**: `src/app/api/auth/otp/send/route.ts`

Initiates passwordless login or phone verification.

#### Request
```json
{
  "email": "user@example.com",
  "phone": "+919876543210"
}
```

#### Response (`200 OK`)
```json
{
  "ok": true,
  "message": "OTP sent successfully"
}
```

---

### 5. Complete / Verify OTP
- **Method**: `POST`
- **Path**: `/api/auth/otp/complete`
- **Auth**: None (Public)
- **Source**: `src/app/api/auth/otp/complete/route.ts`

#### Request
```json
{
  "email": "user@example.com",
  "token": "123456",
  "type": "email"
}
```

#### Response (`200 OK`)
```json
{
  "ok": true,
  "session": {
    "user": { "id": "uuid", "email": "user@example.com" }
  }
}
```

---

### 6. User Logout
- **Method**: `POST`
- **Path**: `/api/auth/logout`
- **Auth**: Required
- **Source**: `src/app/api/auth/logout/route.ts`

Terminates Supabase session and clears `sb-access-token`, `sb-refresh-token`, and `taskpilot_workspace` cookies.

#### Response (`200 OK`)
```json
{
  "ok": true
}
```

---

### 7. OAuth2 Callback Handler
- **Method**: `GET`
- **Path**: `/auth/callback`
- **Auth**: None
- **Source**: `src/app/auth/callback/route.ts`

Exchanges the OAuth authorization code for session tokens, provisions user profile records, and redirects to `/dashboard` or `/onboarding`.

---

### 8. Email Confirmation Handler
- **Method**: `GET`
- **Path**: `/auth/confirm`
- **Auth**: None
- **Source**: `src/app/auth/confirm/route.ts`

Verifies user email confirmation tokens and redirects to destination URL.

---

### 9. Browser Logout Redirect
- **Method**: `GET`
- **Path**: `/logout`
- **Auth**: None
- **Source**: `src/app/logout/route.ts`

Performs server-side cookie deletion and redirects browser to `/login`.
