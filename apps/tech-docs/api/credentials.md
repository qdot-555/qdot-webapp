# Credential Vault API

The Credential Vault provides hardware-grade or AES-256 encrypted storage for client portal logins (e.g. Income Tax, GST, MCA, TRACES portals), banking tokens, and license keys.

## Security & Masking
- Passwords and sensitive custom fields are encrypted at rest using `src/lib/credential-crypto.ts`.
- Screen listings return masked values (`••••••••`).
- Decryption / reveal requests require Admin privileges and write an immutable record to `audit_log`.

## Endpoints

### 1. List Credentials
- **Method**: `GET`
- **Path**: `/api/credentials`
- **Auth**: Admin or Owner
- **Source**: `src/app/api/credentials/route.ts`

---

### 2. Store Credential
- **Method**: `POST`
- **Path**: `/api/credentials`
- **Auth**: Admin
- **Source**: `src/app/api/credentials/route.ts`

#### Request
```json
{
  "credentialTypeId": "type-uuid",
  "companyName": "Acme Global Solutions",
  "userIdValue": "GSTIN_27AAACT2727Q",
  "password": "SecurePassword123!",
  "phoneNumber": "+919876543210",
  "mailId": "accounts@acme.com",
  "notes": "Secondary filing authorized signatory",
  "customValues": {
    "portalUrl": "https://services.gst.gov.in"
  }
}
```

---

### 3. Reveal & Decrypt Credential
- **Method**: `GET`
- **Path**: `/api/credentials/[credentialId]`
- **Auth**: Admin (Logged in Audit Trail)
- **Source**: `src/app/api/credentials/[credentialId]/route.ts`

---

### 4. Update & Delete Credential
- **Method**: `PATCH, DELETE`
- **Path**: `/api/credentials/[credentialId]`
- **Auth**: Admin
- **Source**: `src/app/api/credentials/[credentialId]/route.ts`

---

### 5. Bulk CSV Import
- **Method**: `POST`
- **Path**: `/api/credentials/bulk`
- **Auth**: Admin
- **Source**: `src/app/api/credentials/bulk/route.ts`

Validates columns, maps dynamic types, and encrypts entries in a single database transaction.

---

### 6. Custom Column Definitions
- **Endpoints**:
  - `GET /api/credentials/columns` — List custom attributes.
  - `POST /api/credentials/columns` — Add new attribute (e.g., Recovery Phone, 2FA Secret).
  - `PATCH /api/credentials/columns/[columnId]` — Update column.
  - `DELETE /api/credentials/columns/[columnId]` — Remove column.
- **Source**: `src/app/api/credentials/columns/route.ts`

---

### 7. Credential Categories / Types
- **Endpoints**:
  - `GET /api/credentials/types` — List categories (GST, Income Tax, MCA, Banking).
  - `POST /api/credentials/types` — Create category.
  - `PATCH /api/credentials/types/[typeId]` — Update category.
  - `DELETE /api/credentials/types/[typeId]` — Remove category.
- **Source**: `src/app/api/credentials/types/route.ts`
