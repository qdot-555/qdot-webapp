/**
 * The catalogue, and the shop stocked from it.
 *
 * The four honest ones here matter most: the shop takes no money, the delivery
 * date is a guess, a discount is stated rather than applied, and the cart lives
 * in one browser. Each is something a buyer or a seller would otherwise assume
 * the other way round, and find out the hard way.
 */

import type { HelpTopic } from "@/lib/help/types";

export const catalogueTopics: HelpTopic[] = [
  {
    id: "catalogue",
    question: "How do I add something I sell?",
    answer:
      "Catalogue → Products & Services holds every item you sell, with its HSN or SAC code, tax rate and totals. Nothing is filled in for you: the catalogue only ever shows what you entered.",
    href: "/catalogue/products-and-services",
    linkLabel: "Open Products & Services",
    keywords: [
      "catalogue",
      "catalog",
      "product",
      "products",
      "service",
      "services",
      "item",
      "items",
      "hsn",
      "sac",
      "sell",
      "price",
    ],
  },
  {
    id: "shop-listing",
    question: "Why is my item missing from the shop?",
    answer:
      "An item reaches the shop only if you promoted it with Show in online store and did not mark it Not for sale. The catalogue prints the reason next to any item that is being held back.",
    href: "/catalogue/products-and-services",
    linkLabel: "Open Products & Services",
    keywords: [
      "missing",
      "not showing",
      "hidden",
      "promote",
      "online store",
      "not for sale",
      "publish",
      "visible",
      "shop",
    ],
  },
  {
    id: "shop",
    question: "What is the Marketplace shop?",
    answer:
      "It is the storefront your buyers browse — search, categories, a cart and a checkout. Everything on the shelf comes from the items you promoted in the catalogue, so there is no sample stock in it.",
    href: "/marketplace/shop",
    linkLabel: "Open the shop",
    keywords: ["marketplace", "shop", "store", "storefront", "buyer", "browse"],
  },
  {
    id: "discount",
    question: "How does an item's discount work?",
    answer:
      "It is stated, not applied. The price on the item is what the buyer is asked for, and the discount is what you take off when you raise the invoice — so the shop prints “Discount on invoice: 20%” rather than a struck-through price or a saving the buyer has not been given.",
    keywords: [
      "discount",
      "off",
      "deal",
      "offer",
      "mrp",
      "saving",
      "reduce",
      "percentage",
    ],
  },
  {
    id: "tax",
    question: "How is the tax on a price worked out?",
    answer:
      "From the tax rate set on the item. A tax-inclusive price has the tax taken back out of it, a tax-exclusive one has it added, and the rounding is arranged so the taxable value and the tax always add up to the total on screen.",
    keywords: [
      "tax",
      "gst",
      "taxable",
      "inclusive",
      "exclusive",
      "rate",
      "rounding",
      "breakdown",
    ],
  },
  {
    id: "cart-orders",
    question: "Where are the cart and placed orders kept?",
    answer:
      "In the browser they were made in. The catalogue, cart, saved addresses and orders are stored on that device, so they are not on your teammates' screens and clearing the browser's data clears them.",
    keywords: [
      "cart",
      "order",
      "orders",
      "saved",
      "kept",
      "stored",
      "browser",
      "device",
      "address",
      "history",
    ],
  },
  {
    id: "payment",
    question: "Does the shop take payment?",
    answer:
      "No. Picking UPI, card, net banking or cash on delivery records how the buyer means to pay — no money moves and there is no payment gateway behind it. The finished order can be copied as text and sent to you.",
    keywords: [
      "payment",
      "pay",
      "upi",
      "card",
      "netbanking",
      "cod",
      "gateway",
      "money",
      "checkout",
      "refund",
    ],
  },
  {
    id: "delivery",
    question: "What is the delivery date on an order?",
    answer:
      "An estimate only: four days after the order was placed. No courier is booked and there is nothing to track behind it yet, so treat it as a rough date rather than a promise.",
    keywords: [
      "delivery",
      "deliver",
      "shipping",
      "ship",
      "arrive",
      "courier",
      "track",
      "tracking",
      "date",
    ],
  },
];
