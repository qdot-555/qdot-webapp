# Catalogue & Products API

The Catalogue API maintains standard deliverables, recurring service modules, physical inventory items, and multi-tier pricing structures.

## Endpoints

### 1. List Catalogue Items
- **Method**: `GET`
- **Path**: `/api/catalogue/items`
- **Auth**: Required
- **Source**: `src/app/api/catalogue/items/route.ts`

#### Query Parameters
- `type` (`service`, `product`, `retainer`)
- `search` (string)

---

### 2. Create Catalogue Item
- **Method**: `POST`
- **Path**: `/api/catalogue/items`
- **Auth**: Admin
- **Source**: `src/app/api/catalogue/items/route.ts`

#### Request
```json
{
  "name": "Comprehensive Annual Tax Retainer",
  "sku": "SRV-TAX-ANNUAL",
  "type": "service",
  "basePrice": 45000,
  "taxRate": 18.0,
  "description": "Quarterly returns, advance tax estimates, and tax audit assistance.",
  "unit": "annum"
}
```

---

### 3. Catalogue Item Detail, Update & Delete
- **Method**: `GET, PATCH, DELETE`
- **Path**: `/api/catalogue/items/[id]`
- **Auth**: Required (PATCH/DELETE require Admin)
- **Source**: `src/app/api/catalogue/items/[id]/route.ts`

---

### 4. Inventory Stock Ledger
- **Method**: `GET, POST`
- **Path**: `/api/catalogue/stock`
- **Auth**: Required (POST requires Admin)
- **Source**: `src/app/api/catalogue/stock/route.ts`

Tracks physical on-hand quantities, threshold alerts, and inventory adjustments.

---

### 5. Price Levels (Tiered Pricing)
- **Endpoints**:
  - `GET /api/company-profile/price-levels` — List tiers (Retail, Wholesale, Enterprise).
  - `POST /api/company-profile/price-levels` — Create price level.
  - `PATCH /api/company-profile/price-levels/[id]` — Update multiplier or markup.
  - `DELETE /api/company-profile/price-levels/[id]` — Remove tier.
- **Source**: `src/app/api/company-profile/price-levels/route.ts`
