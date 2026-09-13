# Marketplace & Orders API

The Marketplace API powers the in-app ecosystem for workflow templates, industry add-ons (Legal, Healthcare, Accounting, Real Estate), and subscription billing.

## Endpoints

### 1. Entitlements & Access Check
- **Method**: `GET`
- **Path**: `/api/marketplace/access`
- **Auth**: Required
- **Source**: `src/app/api/marketplace/access/route.ts`

Returns installed modules and enabled capabilities for the active tenant.

---

### 2. Activate / Install Add-on
- **Method**: `POST`
- **Path**: `/api/marketplace/access`
- **Auth**: Admin
- **Source**: `src/app/api/marketplace/access/route.ts`

Installs a workflow template, board schema, and custom fields into the workspace.

---

### 3. Orders & Purchase History
- **Method**: `GET`
- **Path**: `/api/marketplace/orders`
- **Auth**: Required
- **Source**: `src/app/api/marketplace/orders/route.ts`

---

### 4. Create Marketplace Checkout Order
- **Method**: `POST`
- **Path**: `/api/marketplace/orders`
- **Auth**: Required
- **Source**: `src/app/api/marketplace/orders/route.ts`

#### Request
```json
{
  "items": [
    { "packageId": "pkg-ca-statutory", "quantity": 1, "billingCycle": "annual" }
  ],
  "billingAddressId": "address-uuid"
}
```

---

### 5. Order Detail & Fulfillment
- **Method**: `GET, PATCH`
- **Path**: `/api/marketplace/orders/[orderId]`
- **Auth**: Required
- **Source**: `src/app/api/marketplace/orders/[orderId]/route.ts`
