# Catalogue & Marketplace Pages

Internal deliverables catalogue and the public/organization marketplace for add-ons, modules, and templates.

## Pages

### 1. `/catalogue`
- **Source**: `src/app/catalogue/page.tsx`
- **Access**: Authenticated
- **Features**:
  - High-level directory of product and service categories.

---

### 2. `/catalogue/products-and-services`
- **Source**: `src/app/catalogue/products-and-services/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Complete searchable table of services, billable rates, SKU numbers, and tax percentages.
  - Stock ledger view for physical inventory.

---

### 3. `/marketplace` & `/marketplace/shop`
- **Source**: `src/app/marketplace/page.tsx` & `marketplace/shop/page.tsx`
- **Access**: Authenticated
- **Features**:
  - Curated directory of industry templates (CA & Accounting, Legal Chambers, Healthcare, Real Estate).
  - One-click template installation.

---

### 4. Marketplace Shop Flows
- **`/marketplace/shop/[id]`**: Add-on detail page with screenshot carousel, feature list, and reviews.
- **`/marketplace/shop/cart`**: Shopping cart with subscription term selectors.
- **`/marketplace/shop/checkout`**: Payment gateway checkout with billing address and GST invoice generation.
- **`/marketplace/shop/orders`**: Order history list with download links.
- **`/marketplace/shop/orders/[orderId]`**: Order receipt and tax invoice view.
- **`/marketplace/shop/wishlist`**: Saved templates for future consideration.
