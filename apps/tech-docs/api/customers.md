# Customers & Portal API

The Customers API manages customer profiles, Indian statutory tax identifiers (PAN, GSTIN), billing contacts, and access invitations to the Client Portal.

## Endpoints

### 1. List Customers
- **Method**: `GET`
- **Path**: `/api/customers`
- **Auth**: Required
- **Source**: `src/app/api/customers/route.ts`

#### Query Parameters
- `search` (optional string) — Match on name, GSTIN, PAN, or email
- `status` (optional: `active`, `inactive`, `archived`)
- `page` / `limit`

---

### 2. Create Customer
- **Method**: `POST`
- **Path**: `/api/customers`
- **Auth**: Required
- **Source**: `src/app/api/customers/route.ts`

#### Request
```json
{
  "name": "Tata Motors Ltd",
  "email": "finance@tatamotors.com",
  "phone": "+912266658282",
  "pan": "AAACT2727Q",
  "gstin": "27AAACT2727Q1ZW",
  "billingAddress": {
    "line1": "Bombay House, 24 Homi Mody Street",
    "city": "Mumbai",
    "state": "Maharashtra",
    "pincode": "400001",
    "country": "India"
  }
}
```

---

### 3. Customer Details, Update & Soft-Delete
- **Method**: `GET, PATCH, DELETE`
- **Path**: `/api/customers/[customerId]`
- **Auth**: Required (DELETE requires Admin)
- **Source**: `src/app/api/customers/[customerId]/route.ts`

---

### 4. Restore Deleted Customer
- **Method**: `POST`
- **Path**: `/api/customers/[customerId]/restore`
- **Auth**: Admin
- **Source**: `src/app/api/customers/[customerId]/restore/route.ts`

---

### 5. Customer Tasks
- **Method**: `GET`
- **Path**: `/api/customers/[customerId]/tasks`
- **Auth**: Required
- **Source**: `src/app/api/customers/[customerId]/tasks/route.ts`

Returns all active and closed tasks across all boards tagged with this customer ID.

---

### 6. Invite Customer to Portal
- **Method**: `POST`
- **Path**: `/api/customers/[customerId]/invite-portal`
- **Auth**: Admin
- **Source**: `src/app/api/customers/[customerId]/invite-portal/route.ts`

Generates a secure single-use portal invite link sent to the customer contact email, allowing them to access client portal boards.
