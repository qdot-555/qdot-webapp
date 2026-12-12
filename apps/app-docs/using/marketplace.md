# Marketplace (Shop)

The **Marketplace** (`/marketplace`, redirecting straight to `/marketplace/shop`) is the buyer-facing storefront for products and services that your organization has **promoted** from its [Catalogue](/using/catalogue). Unpublished items remain private inside the catalogue.

![Marketplace shop showing top bar controls, filters rail, product card, and Cart panel](/screenshots/marketplace.png)

## Shop header bar controls

| Control | What it does |
|---|---|
| **Shop** logo | Returns to the main shop storefront (`/marketplace/shop`). |
| **Select your location / Update location** | Opens the delivery PIN/city picker dialog shown beside the search bar. |
| **Search items…** + search icon | Filters shop listings by product/service name, category, description, or barcode. |
| **IN EN** language selector | Switches shop interface copy across supported Indian languages. |
| **Hello, Name · Wishlist** | Opens `/marketplace/shop/wishlist` (displays a saved badge count once items are saved). |
| **Returns & Orders** | Opens `/marketplace/shop/orders` to inspect placed/cancelled orders and order totals. |
| **Cart** (with unit badge) | Opens `/marketplace/shop/cart` to review quantities, subtotals, and checkout. |
| **All items** / **Manage catalogue** | **All items** resets to all promoted listings; **Manage catalogue** jumps to `/catalogue/products-and-services` *(shown only to accounts with catalogue permission)*. |

---

## Browse, filter & inspect a listing

![Marketplace product detail page showing media gallery, tax breakdown, Add to cart, Wishlist, and Details](/screenshots/marketplace-item.png)

### Storefront filters & sorting

- **Filters** rail *(left side on desktop, **Filters** toggle button on narrow screens)* — narrow listings by item type, category facets, price range, or deals. Each facet displays live matching counts.
- **Sort by** dropdown — reorder results by **Newest first**, **Price: Low to High**, **Price: High to Low**, or **Name**.
- Product cards provide quick **Add to cart** (`+` / `-` stepper once added), **Wishlist heart** button, and delivery estimate text.

### Product detail page (`/marketplace/shop/:id`)

Click any product or service card to view its dedicated shareable URL:

- **Media gallery** — switch between product images/videos and click **Full size** to inspect enlarged media.
- **Pricing & GST breakdown** — displays unit total, **Taxable value**, **Tax (%)**, and **Invoice value**.
- **Add to cart** / quantity stepper + trash remove button / **Go to the cart** link.
- **Wishlist** toggle, **Copy link** button (copies the item's direct URL), and **Keep browsing** back link.
- **About**, **Service Details** (for services), **Details** (`Type`, `Category`, `HSN / SAC`, `Sold in`, `Barcode`, `Discount on invoice`, `Listed`), and **Ratings and reviews** (verified ratings submitted from placed orders).

---

## Cart (`/marketplace/shop/cart`) & Checkout (`/marketplace/shop/checkout`)

![Marketplace cart page](/screenshots/marketplace-cart.png)

- On desktop storefronts, a live **Cart** summary panel stays docked on the right; on smaller screens, a bottom bar shows unit count and total with **Go to cart**.
- Inside `/marketplace/shop/cart`, adjust line quantities (`-` / `+` stepper), click **Remove**, or **Clear cart** (with an **Undo** toast), then continue to **Checkout** (`/marketplace/shop/checkout`).

### Three-step checkout (`/marketplace/shop/checkout`)

1. **Delivery address** — choose a saved address (**Deliver to this address**) or click **Add a new address** and save recipient name, phone, address, PIN, city, and state.
2. **Order summary** — review item quantities and unit totals (**Edit the cart** or **Continue to payment**).
3. **Payment** — select **UPI** (PhonePe, Google Pay, Paytm, BHIM UPI, Amazon Pay, or enter a UPI ID), **Card** (credit/debit/RuPay—card number and CVV are validated only and never stored; orders keep only brand + last 4 digits), **Net banking** (select your bank), or **Cash on delivery**, then click **Place order**.

::: info Settlement note
Marketplace checkout records the order and chosen payment method for the seller without running an online payment gateway charge inside the app. Once placed, teams with billing edit permission can click **Create invoice** directly from the order detail page.
:::

---

## Orders (`/marketplace/shop/orders`) & Wishlist (`/marketplace/shop/wishlist`)

| Screen | Controls & actions |
|---|---|
| **Your orders** (`/marketplace/shop/orders`) | Lists placed and cancelled orders with order number, status badge (`Placed` / `Cancelled`), date, estimated delivery, payment summary, rating glance, and total. Click any order to open `/marketplace/shop/orders/:orderId` where you can **Copy order summary**, **Rate items & write a review**, **Cancel order** (with optional cancellation reason), or *(for billing editors)* **Create invoice** / **View invoice** / **Download PDF**. |
| **Wishlist** (`/marketplace/shop/wishlist`) | Displays saved items with **Move to cart** and **Remove** buttons. Saving an item adds it to your list without reserving stock. |

![Marketplace Your orders screen](/screenshots/marketplace-orders.png)

![Marketplace Wishlist screen](/screenshots/marketplace-wishlist.png)

## Publishing items to the shop

When no items are promoted, the shop prompts users to publish from the Catalogue. Team members with Catalogue access open [Catalogue → Products & Services](/using/catalogue), click **Promote** on an item card/row (or toggle **Promote to shop** inside **Edit Item**), and the item appears immediately in the storefront.

## Related guides

- [Catalogue](/using/catalogue) — Manage products, services, prices, HSN/SAC codes, and shop promotion
- [Billing](/using/billing) — Create GST invoices, quotations, and track payments
