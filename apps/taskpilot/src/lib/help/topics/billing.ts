/**
 * Billing: invoices, quotations, payments, credit and debit notes, delivery
 * challans, settings.
 *
 * Written from the billing screens and their rules in `src/lib/billing`. Each
 * answer uses the words on the screen (button labels, tab names, messages) so
 * the reader can find them. The assistant may only say what is written here.
 */

import type { HelpTopic } from "@/lib/help/types";

export const billingTopics: HelpTopic[] = [
  {
    id: "billing-overview",
    question: "What can I do in Billing?",
    answer:
      "Billing raises GST tax invoices and bills of supply, quotations, credit notes, debit notes and delivery challans, records payments, and prints or shares them. It has eight tabs: Dashboard, Invoices, Quotations, Credit notes, Debit notes, Delivery challans, Payments and Settings. You can also ask me to create an invoice or a quotation, or to read out your billing figures.",
    href: "/billing",
    linkLabel: "Open Billing",
    keywords: ["billing", "gst", "invoice", "invoices", "bill", "bills", "module", "tabs"],
  },
  {
    id: "billing-org-needed",
    question: "Why does Billing say it needs an organization workspace?",
    answer:
      "Invoices are raised to your organization's customers, so Billing only works inside an organization workspace. Switch to your organization from the workspace menu, or create one in Organization settings.",
    href: "/settings/organization",
    linkLabel: "Open Organization",
    keywords: ["organization workspace", "personal workspace", "needs an organization", "switch workspace"],
  },
  {
    id: "billing-roles",
    question: "Who can do what in Billing?",
    answer:
      "Everyone in the organization can see billing, print and share. Members and admins can also create and edit invoices, quotations and notes, and record payments; viewers cannot. Only owners and admins can cancel an issued document, delete a payment, change an issued document's number, and change billing settings.",
    href: "/billing",
    linkLabel: "Open Billing",
    keywords: ["role", "roles", "permission", "permissions", "viewer", "member", "admin", "owner", "who can", "access", "who can create", "who can edit", "cant edit", "cannot edit", "not allowed", "as viewer", "permission denied"],
  },
  {
    id: "billing-setup",
    question: "What do I set up before the first invoice?",
    answer:
      "As an owner or admin: fill in the company name, address, GSTIN and logo in Organization settings; answer the GST question the first time you open a new invoice; then in Billing → Settings set the GST state, bank and UPI details, signature, numbering prefixes, notes and terms, and pick a template.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["setup", "set up", "first invoice", "start", "getting started", "company profile", "configure"],
  },
  {
    id: "billing-gst-question",
    question: "Why am I asked whether my business is registered under GST?",
    answer:
      "Billing needs to know before an invoice can be issued. Choose Yes, I have a GSTIN and type your 15-character GSTIN, or No, I am not registered. It is answered once, by an owner or admin, and saved on the company profile. Until then you can still save drafts. A business that is not registered always issues a Bill of supply, with no GST.",
    href: "/billing/invoices/new",
    linkLabel: "Open a new invoice",
    keywords: ["registered", "gstin", "gst registration", "not registered", "unregistered", "bill of supply", "gst question", "add gstin", "my gstin", "enter gstin", "gst number", "gstin number"],
  },
  {
    id: "billing-gst-state",
    question: "Why does it say my GST state is not set?",
    answer:
      "The GST state decides whether CGST + SGST or IGST applies. Add the GSTIN in the company profile, or pick the state in Billing → Settings → Business and bank → GST state. Without it, invoices can be saved as drafts but not issued.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["gst state", "state is not set", "seller state", "home state", "business and bank"],
  },
  {
    id: "billing-dashboard",
    question: "What does the Billing dashboard show?",
    answer:
      "Figures for the current financial year (April to March): Sales this year with this month's sales, Received this year with the GST billed, To collect (what customers still owe, across all years) and Overdue. Below them are overdue invoices and open quotations, and Recent invoices. You can also ask me \"how much is to collect?\" or \"what are my sales this year?\".",
    href: "/billing",
    linkLabel: "Open the Billing dashboard",
    keywords: ["dashboard", "sales", "to collect", "overdue", "received", "summary", "figures", "report"],
  },
  {
    id: "billing-create-invoice",
    question: "How do I create an invoice?",
    answer:
      "Billing → Invoices → Create invoice. Pick or create the customer, check the place of supply, add products with Search or scan and Add to bill (or Add new product), then choose Save as draft, Save (issues it with the next number) or Save and print. You can also tell me, for example: create invoice for Ravi Traders, 10 Cement bag at 450, 18% GST.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["create invoice", "new invoice", "make invoice", "raise invoice", "generate invoice", "bill", "invoice"],
  },
  {
    id: "billing-customer",
    question: "How do I add a customer to an invoice?",
    answer:
      "In the invoice editor, search by name, company, phone or GSTIN. If they are not there, click Create customer at the bottom of the search, fill in the name, phone, email and, if they have one, the GSTIN, company name and billing address, and click Save customer. A customer with a GSTIN fills in the place of supply.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["customer", "customers", "buyer", "client", "add customer", "new customer", "create customer", "bill to"],
  },
  {
    id: "billing-products",
    question: "How do I add products to an invoice?",
    answer:
      "Click Search or scan, pick the item, set the quantity and click Add to bill. If it is not in your catalogue, click Add new product to save it to the catalogue and add it to the bill. + Blank line adds a one-off line that is not saved. Tick Incl. tax when a price already includes GST.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["product", "products", "item", "items", "line", "lines", "add to bill", "blank line", "hsn", "sac", "quantity", "price"],
  },
  {
    id: "billing-gst-split",
    question: "Why is IGST charged instead of CGST + SGST?",
    answer:
      "When the place of supply is in your own GST state, half the rate is charged as CGST and half as SGST. When it is in another state, the full rate is charged as IGST. Check the place of supply on the invoice and the GST state in Billing settings.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["igst", "cgst", "sgst", "interstate", "intrastate", "tax split", "gst calculation", "tax", "cgst sgst", "gst calculated", "how is gst", "wrong tax"],
  },
  {
    id: "billing-supply-types",
    question: "Which supply type should I pick?",
    answer:
      "Tax invoice for a normal sale by a GST-registered business. Bill of supply when the business is not registered (no GST). Tax invoice (reverse charge) when the buyer pays the GST, shown only if your company allows it. Export with IGST, or Export under LUT or bond for a zero-rated export with the LUT reference.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["supply type", "reverse charge", "export", "lut", "bond", "bill of supply", "tax invoice", "zero rated", "export invoice", "export bill", "sez", "foreign customer"],
  },
  {
    id: "billing-no-tax",
    question: "Why is there no tax on my invoices?",
    answer:
      "Either the business answered that it is not registered under GST, so every invoice is a Bill of supply, or the supply type is Export under LUT or bond. A line at 0% also carries no tax.",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
    keywords: ["no tax", "zero tax", "tax missing", "no gst", "gst not showing"],
  },
  {
    id: "billing-drafts",
    question: "What is a draft invoice?",
    answer:
      "A draft is saved without a number, so nothing is used up and it can be edited or discarded with Discard draft. Open drafts from the Drafts tab of the invoice list, and issue one with Issue invoice to give it the next number.",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
    keywords: ["draft", "drafts", "discard", "issue invoice", "save as draft", "unsaved"],
  },
  {
    id: "billing-statuses",
    question: "What do the invoice statuses mean?",
    answer:
      "Draft: saved, no number. Pending: issued, nothing paid. Partially paid: some money received. Overdue: past its due date with a balance left. Paid: fully settled. Cancelled: kept with its number still used, but no longer counted.",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
    keywords: ["status", "statuses", "pending", "partially paid", "paid", "overdue", "cancelled", "unpaid"],
  },
  {
    id: "billing-edit",
    question: "How do I fix a mistake on an issued invoice?",
    answer:
      "If it has no credit or debit notes, open it and click Edit; the place of supply, supply type and GSTIN stay as issued, and the date stays in the same financial year. If those are wrong, cancel it and issue a new one. If it already has notes, raise another credit or debit note instead.",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
    keywords: ["edit", "mistake", "wrong", "correct", "fix invoice", "modify"],
  },
  {
    id: "billing-cancel",
    question: "How do I cancel or delete an invoice?",
    answer:
      "Only drafts can be discarded. An issued invoice is cancelled by an owner or admin with Cancel: its number stays used and it is kept, marked cancelled. First delete its payments and cancel any credit or debit notes on it. There is no undo for cancel.",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
    keywords: ["cancel", "delete", "remove invoice", "void", "undo"],
  },
  {
    id: "billing-payments",
    question: "How do I record a payment?",
    answer:
      "Open the issued invoice and click Record payment, or use the ₹ button on its row. Enter the amount, date, payment type (UPI, Cash, Card, Net Banking, Cheque, EMI, TDS, Bank transfer, Other) and a reference, and save. A payment cannot be more than the balance due or dated in the future. Part payments are fine.",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
    keywords: ["payment", "payments", "record payment", "paid", "receive", "received", "upi", "cash", "cheque", "part payment", "partial", "mark as paid", "mark paid", "as paid", "payment received", "paid half", "half payment"],
  },
  {
    id: "billing-payments-tab",
    question: "Where do I see all payments received?",
    answer:
      "Billing → Payments lists every receipt with date, invoice, customer, mode, reference and amount, with Received this month, Received this year and Pending settlement. Filter by date range and payment mode. Owners and admins can delete a wrong payment from the invoice's Payment history.",
    href: "/billing/payments",
    linkLabel: "Open Payments",
    keywords: ["payments tab", "receipts", "reconcile", "payment history", "delete payment", "collections"],
  },
  {
    id: "billing-notes",
    question: "How do I raise a credit note or a debit note?",
    answer:
      "Open the issued invoice and, under Credit and debit notes, click Create credit note (to reduce it, like goods returned) or Create debit note (to increase it). Change the lines to what the note covers, give a reason, and issue it. Credit notes cannot add up to more than the invoice, and the customer and tax type follow the invoice.",
    href: "/billing/credit-notes",
    linkLabel: "Open Credit notes",
    keywords: ["credit note", "debit note", "return", "returned", "refund", "reduce", "increase", "adjust", "notes"],
  },
  {
    id: "billing-quotations",
    question: "How do quotations work?",
    answer:
      "Billing → Quotations → Create quotation. It works like an invoice with Valid till instead of a due date. Issue it to number it, then when the customer agrees open it and click Convert to invoice. If they say no, click Mark declined; Reopen brings it back. You can also ask me to create a quotation.",
    href: "/billing/quotations",
    linkLabel: "Open Quotations",
    keywords: ["quotation", "quotations", "quote", "estimate", "convert", "declined", "reopen", "valid till", "make quotation", "create quotation", "new quotation", "make quote", "proforma"],
  },
  {
    id: "billing-print",
    question: "How do I print, download or send an invoice?",
    answer:
      "Open the invoice: Print opens the print dialog, Download makes a PDF, and Email or WhatsApp open a message to the customer with the number, total and amount due (without the PDF attached). For issued invoices tick the copies you want: Customer, Transport and Supplier.",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
    keywords: ["print", "pdf", "download", "share", "send", "email", "whatsapp", "copies", "duplicate", "triplicate", "email invoice", "send invoice", "whatsapp invoice", "share invoice", "mail invoice", "invoice pdf"],
  },
  {
    id: "billing-lists",
    question: "How do I find an invoice?",
    answer:
      "In the Invoices list, search by number, customer, phone or GSTIN, pick a financial year, and use the tabs: All, Pending, Partially paid, Overdue, Paid, Cancelled and Drafts. The eye icon previews a document without leaving the list. You can also ask me \"show INV/26-27/0004\".",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
    keywords: ["find", "search", "list", "filter", "financial year", "lookup", "where is", "old invoice", "old invoices", "search invoice", "find invoice", "previous invoice"],
  },
  {
    id: "billing-numbering",
    question: "How are invoice numbers made, and can I continue my old numbers?",
    answer:
      "Numbers look like PREFIX/YY-YY/NNNN, for example INV/26-27/0042, at most 16 characters, and restart each financial year. In Billing → Settings → Prefixes and suffixes keep the same prefix and use Set next number to continue an old series. Each GSTIN can have its own prefixes.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["number", "numbering", "prefix", "suffix", "series", "next number", "old numbers", "continue", "invoice number", "start from", "starting number", "invoice numbering"],
  },
  {
    id: "billing-templates",
    question: "How do I change the invoice design?",
    answer:
      "Billing → Settings → Templates has 15 designs with a live preview. Customize changes what shows, the layout and the branding; Save as my template keeps a copy; Use this template makes it the one every invoice prints with.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["template", "templates", "design", "layout", "look", "customize", "colour", "color", "format", "invoice template", "invoice colour", "invoice color", "invoice design", "colour", "color"],
  },
  {
    id: "billing-custom-fields",
    question: "Can I add my own fields to an invoice?",
    answer:
      "Yes. Billing → Settings → Custom fields: up to 12 fields of type text, number, date or dropdown, on the whole document or on each line, with Print on invoice, Required before issue and a default value. An issued invoice keeps the label and value it was issued with.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["custom field", "custom fields", "extra field", "po number", "salesperson", "serial", "batch", "field", "fields", "add field", "new field", "own field", "number field"],
  },
  {
    id: "billing-bank",
    question: "How do I add bank, UPI and signature details to invoices?",
    answer:
      "Billing → Settings → Business and bank: account name, number, IFSC, bank name, branch, UPI ID and a signature image. They print on every invoice. Notes, terms, due days and rounding are under Notes and terms.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["bank", "upi", "ifsc", "account", "signature", "terms", "notes", "due days", "round off"],
  },
  {
    id: "billing-ewaybill",
    question: "Where do I enter an e-way bill?",
    answer:
      "In the invoice or delivery challan editor under E-way bill & transport: mode of transport, LR/RR/AWB number and date, e-way bill number and date, vehicle number, transporter name and ID, and distance. For goods over ₹50,000 the editor reminds you that an e-way bill is usually required; a job work challan to another State needs one whatever the value.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["e-way", "eway", "e way bill", "transport", "vehicle", "transporter", "vehicle number", "lorry number", "truck number", "eway bill number", "lr number", "lorry receipt", "mode of transport"],
  },
  {
    id: "billing-delivery-challan",
    question: "How do I make a delivery challan?",
    answer:
      "Billing → Delivery challans → Create delivery challan. Pick the Purpose (Supply on approval, Job work, Return after job work, Liquid gas, SKD/CKD or lots against an invoice, Line sales, Own use or transfer within the same GSTIN, Exhibition or fair, or Others), the consignee, the items and the transport details, then issue it to number it from the DC series. For own use, a fair or line sales you can tick The goods stay with us and fill in Deliver to instead of picking a customer. GST shows on the challan when the goods move on a supply; you can switch it under GST on this challan.",
    href: "/billing/delivery-challans/new",
    linkLabel: "Create a delivery challan",
    keywords: ["delivery challan", "challan", "dc", "delivery note", "make challan", "create challan", "new challan", "job work", "goods on approval", "sale on approval", "stock transfer", "branch transfer", "exhibition", "line sales", "rule 55"],
  },
  {
    id: "billing-challan-status",
    question: "How do I mark a delivery challan delivered, returned or invoiced?",
    answer:
      "Open the challan. Mark delivered records the date and who received the goods. Mark returned (only on a returnable challan) records when the goods came back and closes it. Convert to invoice makes a tax invoice dated today with the same consignee, items and transport, for Supply on approval, Liquid gas and Others; the challan then shows Invoiced. Undo delivery and Undo return take a step back, and cancelling the invoice sends the challan back to Delivered. The Delivery challans list has tabs for Open, Delivered, To come back, Returned, Invoiced, Cancelled and Drafts, and a returnable challan past its Return by date shows Return overdue.",
    href: "/billing/delivery-challans",
    linkLabel: "Open Delivery challans",
    keywords: ["challan delivered", "challan returned", "mark challan delivered", "mark challan returned", "return overdue", "returnable challan", "convert challan", "challan to invoice", "invoice from challan", "challan status"],
  },
  {
    id: "billing-challan-copies",
    question: "Which copies of a delivery challan do I print, and is it reported in GST?",
    answer:
      "A challan prints in triplicate by default: Original for consignee, Duplicate for transporter and Triplicate for consigner (Rule 55). Untick the copies you do not need beside the preview. A challan is not a tax invoice, so it is not e-invoiced and has no GST Excel, JSON or XML download; it is only counted under Documents issued (GSTR-1 Table 13), and goods over ₹50,000 move with an e-way bill of document type Delivery Challan, using the sub-type shown on the challan.",
    href: "/billing/delivery-challans",
    linkLabel: "Open Delivery challans",
    keywords: ["challan copies", "original for consignee", "duplicate for transporter", "triplicate for consigner", "challan gst", "challan gstr-1", "challan e-invoice", "challan eway", "print challan", "challan pdf"],
  },
  {
    id: "billing-shop-orders",
    question: "How do I make an invoice from a shop order?",
    answer:
      "Open the order in the Marketplace shop orders and click Create invoice. A draft invoice is made with the buyer and items; check it, especially if the banner says the total differs from the order, and issue it. An order can only be invoiced from its own workspace.",
    href: "/marketplace/shop/orders",
    linkLabel: "Open shop orders",
    keywords: ["shop order", "order invoice", "marketplace", "create invoice from order"],
  },
  {
    id: "billing-place-of-supply",
    question: "What is the place of supply and how do I change it?",
    answer:
      "The place of supply is the state the goods or services go to. It decides the tax: in your own GST state CGST + SGST apply, in another state IGST. A customer with a GSTIN fills it in; otherwise pick the state under Place of supply in the invoice editor (type a state name or its GST code). Once an invoice is issued it is kept as issued, so to change it cancel the invoice and issue a new one.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["place of supply", "pos", "supply state", "customer state", "state code", "wrong state"],
  },
  {
    id: "billing-multi-gstin",
    question: "We have more than one GSTIN. Which one does the invoice use?",
    answer:
      "Add each GST registration in Organization settings → Statutory → GST. When there is more than one, the invoice editor shows Supplied from GSTIN, so pick the registration you are billing from; its state sets the tax split, and each GSTIN can have its own number prefixes in Billing → Settings → Prefixes and suffixes. It cannot be changed after issue.",
    href: "/settings/organization",
    linkLabel: "Open Organization settings",
    keywords: ["multiple gstin", "two gstin", "another gstin", "gst numbers", "supplied from gstin", "branch gstin", "gst registrations", "different states"],
  },
  {
    id: "billing-einvoice",
    question: "Can I generate an e-invoice (IRN)?",
    answer:
      "No. Generating an IRN for e-invoicing is not available in Billing. If e-Invoicing applicable is turned on for a GST registration, invoices from that GSTIN can only be saved as drafts, not issued; turn it off for that registration in Organization settings → Statutory → GST if you raise the e-invoice elsewhere.",
    href: "/settings/organization",
    linkLabel: "Open Organization settings",
    keywords: ["e-invoice", "e invoice", "einvoice", "e-invoicing", "e invoicing", "irn", "irn number"],
  },
  {
    id: "billing-hsn",
    question: "Where do I enter the HSN or SAC code?",
    answer:
      "Each line in the invoice editor has an HSN/SAC box; a product picked from the catalogue brings its own code. To print a tax summary grouped by HSN/SAC, or to hide the column, use Billing → Settings → Templates → Customize → Display: Show HSN/SAC summary and Hide HSN/SAC.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["hsn", "sac", "hsn code", "sac code", "hsn summary", "hsn/sac"],
  },
  {
    id: "billing-discounts",
    question: "How do I give a discount on an invoice?",
    answer:
      "Three ways in the invoice editor: the Discount % column on each line; Discount % on all items, above the list, which sets every line at once; and Extra discount in the totals, in ₹ or %, taken off the whole bill before GST. A discount cannot be more than 100%, or more than the bill.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["discount", "discounts", "invoice discount", "bill discount", "extra discount", "discount on all items", "line discount", "less"],
  },
  {
    id: "billing-charges",
    question: "How do I add freight, packing or other charges?",
    answer:
      "In the invoice editor, under the items, Additional charges: give the charge a name (Freight, Packing, Installation), the amount before tax and its GST rate. It is added to the total with its own tax.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["additional charges", "charges", "charge", "freight", "packing", "shipping charges", "delivery charges", "transport charges", "installation", "labour charges"],
  },
  {
    id: "billing-expenses",
    question: "How do I add cab fare or fees I paid for the customer?",
    answer:
      "In the invoice editor, Expenses paid on behalf of customer (non-GST): add each with its amount. They are added to the total after GST, so no GST is charged on them. To charge GST on it, use Additional charges.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["additional expenses", "expenses", "expense", "auto fare", "cab fare", "taxi", "conveyance", "reimbursement"],
  },
  {
    id: "billing-round-off",
    question: "How does round off work?",
    answer:
      "Billing → Settings → Notes and terms → Defaults → Round totals to the nearest rupee. When it is on, the total is rounded and the difference prints as a Round off line.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["round off", "round", "rounding", "roundoff", "nearest rupee", "paise"],
  },
  {
    id: "billing-due-date",
    question: "How is the due date set?",
    answer:
      "Billing → Settings → Notes and terms → Defaults: Invoice due after (days) sets the due date on each new invoice, and Quotation valid for (days) sets a quotation's Valid till. You can change the date on each document. An invoice with a balance left after its due date shows as Overdue.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["due date", "due days", "payment terms", "credit period", "credit days", "net 30", "valid till", "validity", "quotation valid", "expiry"],
  },
  {
    id: "billing-notes-terms",
    question: "How do I add notes or terms and conditions?",
    answer:
      "Billing → Settings → Notes and terms: what you write there is filled in on every new invoice and quotation. You can change the Notes and Terms on each document at the bottom of the editor.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["terms", "terms and conditions", "conditions", "t&c", "notes", "default notes", "footer", "declaration", "thank you note"],
  },
  {
    id: "billing-ship-to",
    question: "How do I ship to an address different from the billing address?",
    answer:
      "In the invoice editor, click Ship to a different address and fill in the ship-to name, address, phone and state. Without it the invoice prints Ship to: Same as bill to. The tax still follows the place of supply.",
    href: "/billing/invoices/new",
    linkLabel: "Create an invoice",
    keywords: ["ship to", "shipping address", "delivery address", "different address", "consignee", "deliver to", "site address"],
  },
  {
    id: "billing-tds",
    question: "The customer deducted TDS. How do I record it?",
    answer:
      "Record two payments on the invoice: the money received with its mode (UPI, Bank transfer and so on), and the TDS amount with payment type TDS. Together they settle the invoice, and the Payments tab can be filtered by mode to see the TDS.",
    href: "/billing/payments",
    linkLabel: "Open Payments",
    keywords: ["tds", "tax deducted", "deducted", "194c", "194j", "withholding", "short payment"],
  },
  {
    id: "billing-logo",
    question: "How do I put my logo on invoices?",
    answer:
      "Billing → Settings → Business and bank → Logo: upload an image (a PNG with a transparent background looks best); it is shrunk to fit and printed at the top of every invoice, quotation and note. Without one, the logo from the organization profile is used. Templates → Customize → Branding sets the colours around it.",
    href: "/billing/settings",
    linkLabel: "Open Billing settings",
    keywords: ["logo", "company logo", "brand", "branding", "letterhead", "image on invoice", "add logo", "logo on invoice", "upload logo"],
  },
  {
    id: "billing-purchases",
    question: "How do I record a purchase bill and claim input tax credit?",
    answer:
      "Billing → Purchases → Record purchase: pick the supplier, type the bill number, date and items. Mark reverse charge, imports or credit blocked under section 17(5) where they apply. Saved bills fill GSTR-3B table 4 (ITC) and 3.1(d), and show what you owe each supplier; record payments on the bill.",
    href: "/billing/purchases",
    linkLabel: "Open Purchases",
    keywords: ["purchase", "purchases", "purchase bill", "supplier bill", "vendor bill", "itc", "input tax credit", "input credit", "expense bill"],
  },
  {
    id: "billing-gst-returns",
    question: "How do I download GSTR-1 and GSTR-3B for a month or quarter?",
    answer:
      "Billing → GST returns: pick Monthly or Quarterly (QRMP), the financial year, the month or quarter, and the GSTIN if you have more than one. GSTR-1 shows each table (B2B, B2CL, B2CS, CDNR, CDNUR, Export, Nil, HSN, documents issued) with its invoices, and anything to fix; tick Include cancelled documents to see cancelled ones too. GSTR-3B (in the menu on the left, with GSTR-7 and Sale summary by HSN) shows the form table by table — 3.1, 3.1.1, 3.2, 4, 5, 5.1 and the tax payable before ITC — worked out from GSTR-1, and downloads as Excel or PDF. GSTR-7 is monthly, for those who deduct GST TDS (section 51, 2%) from payments to suppliers: Record TDS deducted with the supplier's GSTIN, date and amount without GST, and Billing works out IGST, or CGST and SGST, shows table 3 by supplier and the tax to pay, and downloads it as Excel. Download ZIP gives the month's folder, like 7.October-26: the GST working sheet and GSTR-3B summary in Excel, and a GST folder with the GSTR-1 JSON and every bill as Bill-34.pdf and so on. Upload the JSON on gst.gov.in under Returns Dashboard → GSTR-1 → Prepare offline. ITC comes from GSTR-2B on the portal.",
    href: "/billing/gst-returns",
    linkLabel: "Open GST returns",
    keywords: ["gstr", "gstr1", "gstr 1", "gstr-1", "gstr3b", "gstr 3b", "gstr-3b", "gst return", "gst returns", "qrmp", "file gst", "gst json", "gst excel", "gst zip"],
  },
  {
    id: "billing-list-downloads",
    question: "How do I download my invoices as Excel, PDF or a ZIP of bills?",
    answer:
      "Billing → Invoices (or Quotations, Credit notes, Debit notes) → Actions. Download report: pick This week, This month, Last month, This quarter, the financial year or your own dates, then Download Excel or Download PDF. The Excel has a bill-wise sheet (customer, GSTIN, taxable value, CGST, SGST, IGST, total, paid, balance, payment mode) and an item-wise sheet (HSN, quantity, rate, tax); the open tab and search narrow it, and cancelled bills are listed but not totalled. Select … to download PDFs: tick up to 50 bills (or the box at the top for the whole page), choose Original, Duplicate or Triplicate copies, and Download ZIP gives one PDF per bill named by its number. Drafts have no PDF until they are issued.",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
    keywords: ["excel", "export to excel", "download excel", "sales report", "sales register", "invoice report", "csv", "export invoices", "download invoices", "bulk download", "download all invoices", "zip", "multiple pdf", "export data"],
  },
  {
    id: "billing-not-built",
    question: "Can Billing file GST returns for me, send reminders or do recurring invoices?",
    answer:
      "Not yet. Billing does not file returns on the GST portal for you (it prepares the GSTR-1 file to upload and the GSTR-3B figures to enter), generate e-invoice IRNs, make recurring invoices, send automatic payment reminders, or export your data for Tally. It raises sales invoices, quotations and notes, records payments received, and prints or shares them; Email and WhatsApp on an invoice open a message you send yourself.",
    href: "/billing",
    linkLabel: "Open Billing",
    keywords: ["irn", "recurring", "repeat invoice", "subscription", "reminder", "reminders", "tally", "tally export"],
  },
];
