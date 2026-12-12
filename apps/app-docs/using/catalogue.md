# Catalogue

The **Catalogue** (`/catalogue`) is your organization's workspace product and service master—storing prices, tax slabs, GST HSN/SAC codes, media, stock counts, categories, bundles, and price lists, and letting you choose which offerings are promoted to the [Marketplace Shop](/using/marketplace).

![Catalogue home screen showing Products & Services module card](/screenshots/catalogue-hub.png)

## Who can open Products & Services

- **Personal workspaces:** Full access to add, edit, promote, and delete items.
- **Organization workspaces:** **Owners** and **admins** always have full access. Admins can grant selected emails access via **Manage access** in the top-right header. Users granted view-only permissions see a **View only** pill alongside search, category filter, and CSV download tools; only **owners** and **admins** can permanently purge deleted items on the **Deleted** tab.

---

## Products & Services (`/catalogue/products-and-services`)

![Products & Services page showing all five tabs, search/filter toolbar, and item cards](/screenshots/catalogue.png)

Open **App Drawer → Catalogue → Products & Services** (or follow **Manage catalogue** from the Marketplace navigation bar).

### Header & five workspace tabs

| Tab / Header Control | What it does |
|---|---|
| **Manage access** *(Owners / Admins)* | Opens a dialog to add or remove email addresses permitted to open Products & Services (pill shows how many extra users are allowed). |
| **Items** | Paginated (`10` items per page) grid or list view of active products and services. |
| **Categories** | Create, search, edit descriptions/rename categories across linked items, or delete unused categories. |
| **Groups** | Build named bundles of items that are quoted or ordered together (expand a group row and tick checkboxes to add/remove items). |
| **Price Lists** | Define rule-based markup or discount price lists (**Increase** / **Decrease** by **Percentage %** or **Amount ₹**) with live adjusted-price previews per item. |
| **Deleted** | Recycle bin for soft-deleted items: **Restore** individual rows or **Restore all**, or **Empty** / permanently delete *(owners/admins only)*. |

---

## Search, filter, view toggle & bulk Actions

| Control | What it does |
|---|---|
| **Search items, category, description, barcode...** | Filters items by item name, category, description text, or barcode. |
| **All Categories** dropdown | Filters the list to a single category. |
| **Grid / List** toggle | Switches between rich media cards (`Grid`) and dense accounting columns (`List`: `Sl.No`, `Item`, `Category`, `Stock`, `HSN/SAC`, `Taxable Value`, `Invoice Value`, `Tax`, `Total`, `Actions`). |
| **Actions → Bulk Edit** | Opens a multi-row modal to edit **Selling Price**, **Tax %**, and **Category** side-by-side with live total recalculation. Tick row checkboxes to narrow scope (`Bulk Edit (N)`), or edit all filtered items. |
| **Actions → Download Items** | Exports matching or selected items as CSV. |
| **Actions → Upload Items** | Imports items from a CSV/TSV file into the catalogue. |
| **Actions → Export to Google Sheets** | Prepares sheet-friendly export data for Google Sheets. |
| **Actions → Remove Duplicates / No Duplicates** | Soft-deletes duplicate items sharing the exact same name (disabled with **No Duplicates** when clean). |
| **Actions → Bulk Delete** | Soft-deletes all selected or filtered items into the **Deleted** tab. |
| **+ New Item** | Opens the **Add Item** drawer to create a product or service. |

---

## Create or edit an item

![Add Item drawer showing Product/Service toggle, pricing, Tax %, HSN/SAC, Barcode generator, and media upload](/screenshots/catalogue-new-item.png)

1. Click **+ New Item** (to create) or **Edit** on any item card/row (to update).
2. Choose the item type at the top: **Product** or **Service**.
3. Fill in core pricing details:
   - **Product Name / Service Name** *(required)*.
   - **Selling Price** + tax mode (**without Tax** / **with Tax**): TaskPilot automatically calculates **Taxable Value**, **Tax**, **Invoice Value**, and **Total** on save.
   - **Tax %** *(required)*: GST rate slab (for example `0%`, `5%`, `12%`, `18%`, `28%`) with automatic CGST/SGST and IGST breakdown.
   - **Primary Unit**: Unit of measurement (e.g., `PCS`, `NOS`, `BOX`, `HRS`).
4. Complete **Additional Information** *(Optional banner, though **HSN/SAC** is required for billing)*:
   - **HSN/SAC** *(required)* + **Click here to check GST approved HSN/SAC codes.** external GST lookup link.
   - **Purchase Price** (`with Tax` / `without Tax`).
   - **Barcode** — enter a code manually or click **Auto Generate** to create a 13-digit EAN barcode.
   - **Category** — pick an existing category suggestion or type a new one.
   - **Product Images & Videos (`+ Upload`)** — attach media shown on catalogue cards and Marketplace product pages.
   - **Description** — rich-text editor (`Bold`, `Italic`, `Bulleted list`, `Numbered list`).
   - **Service Details** *(shown only when `Service` is selected)* — specify **How long it takes** (minutes) and **Where it happens**.
5. Expand **More Details?** for optional shop & stock flags:
   - **Discount** (**Percentage (%)** or **Amount (₹)**) shown as invoice/shop discount metadata.
   - **Low Stock Alert at** — minimum threshold before low-stock alerts trigger *(Beta)*.
   - **Promote to shop** toggle — makes the item visible to buyers in [Marketplace](/using/marketplace).
   - **Not For sale** toggle — hides the item from sales/shop listings so it appears only for purchase records.
6. Click **Add Item** (or **Save Changes** when editing).

---

## Promote to shop, stock movements, clone & delete

Every product or service card and table row includes:

- **Promote / Remove** (or **Remove from shop**) — One-click toggle publishing or unpublishing the item in `/marketplace/shop` *(disabled if `Not For sale` is toggled on)*.
- **Edit** — Re-opens the **Edit Item** drawer.
- **`...` → Stock In / Stock Out** *(Products only)* — Opens the Stock dialog showing current on-hand stock, expected resulting stock, notes, and the last 5 recorded movements. *(TaskPilot prevents taking out more stock than is on hand.)*
- **`...` → Clone** — Duplicates the item so you can tweak variants quickly.
- **`...` → Delete** — Prompts for confirmation and moves the item to the **Deleted** tab (recoverable via **Restore** until permanently deleted by an owner/admin).

## Related guides

- [Marketplace](/using/marketplace) — How promoted items look and how buyers order them
- [Billing](/using/billing) — Create invoices, quotations, and challans for customers
