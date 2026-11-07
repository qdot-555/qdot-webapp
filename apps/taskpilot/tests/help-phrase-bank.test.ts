import { describe, expect, it } from "vitest";
import { billingQuestion } from "@/lib/help/billing-answer";
import { itemSaidAsCustomer, matchCustomer, planLine, withNumberedName } from "@/lib/help/invoice-action";
import { parseInvoiceRequest } from "@/lib/help/invoice-parse";
import { isOrderQuestion } from "@/lib/help/order-answer";

/**
 * A shared bank of everyday phrasings for the help bot's readers. Each change
 * to the sentence readers has fixed one phrasing and broken another; this bank
 * keeps every phrasing that once worked working. Add to it, don't edit it.
 */

/** Bills, as people type them, and what each one asks for. */
const BILLS: [string, Record<string, unknown>][] = [
  ["create invoice for Ravi Traders, 10 cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create an invoice for Ravi Traders: 10 bags cement @ 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10","unit":"bag"}]}],
  ["make invoice for Ravi Traders 10 bags cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10","unit":"bag"}]}],
  ["invoice Ravi Traders for 10 cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["raise invoice to Ravi Traders, 10 cement at 450 and 2 transport at 1000", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"},{"name":"transport","price":"1000","quantity":"2"}]}],
  ["bill Ravi Traders 10 cement at ₹450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["bill for 10 cement at 450", {"docType":"invoice","customer":"","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, cement 10 x 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","price":"450"}]}],
  ["create invoice for Ravi Traders, cement 450 x 10", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","price":"450"}]}],
  ["create invoice for Ravi Traders, 10 x 450 cement", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","price":"450"}]}],
  ["create invoice for Ravi Traders, 10 cement 450 18", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","price":"450","priceGuessed":true,"taxRate":"18"}]}],
  ["create invoice for Ravi Traders, Cement 10 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"Cement","quantity":"10","price":"450","priceGuessed":true}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 18% gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"18","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 incl gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","priceIncludesTax":true,"price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 + gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","priceIncludesTax":false,"price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450, gst extra", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"pricesIncludeTax":false}],
  ["create invoice for Ravi Traders, 10 cement at 450, prices include gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"pricesIncludeTax":true}],
  ["create invoice for Ravi Traders, 10 cement at 450 with 10% discount", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","discountPercent":"10","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 and 5 white cement at 600, 10% off on cement", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10","discountPercent":"10"},{"name":"white cement","price":"600","quantity":"5"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450, discount 50", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"discountAmount":"50"}],
  ["create invoice for Ravi Traders, 10 cement at 450, 5% discount on the bill", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"defaultDiscountPercent":"5"}],
  ["create invoice for 3M India, 10 tape at 50", {"docType":"invoice","customer":"3M India","lines":[{"name":"tape","price":"50","quantity":"10"}]}],
  ["create invoice for 1 Ton Logistics, 2 transport at 1000", {"docType":"invoice","customer":"1 Ton Logistics","lines":[{"name":"transport","price":"1000","quantity":"2"}]}],
  ["create invoice for 7 Days Mart, 10 cement at 450", {"docType":"invoice","customer":"7 Days Mart","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for 24x7 Stores, 10 cement at 450", {"docType":"invoice","customer":"24x7 Stores","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Shop 24 Stores, 10 Cement at 450", {"docType":"invoice","customer":"Shop 24 Stores","lines":[{"name":"Cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 Cement OPC 53 grade at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"Cement OPC 53 grade","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, iPhone 15 2", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"iPhone","quantity":"15","price":"2","priceGuessed":true}]}],
  ["create invoice for Ravi Traders, 2 iPhone 15", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"iPhone","quantity":"2","price":"15","priceGuessed":true}]}],
  ["create invoice for Ravi Traders, 2 iPhone 15 at 70000", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"iPhone 15","price":"70000","quantity":"2"}]}],
  ["create invoice for Ravi Traders, Cement bag 10", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"Cement bag","loose":"10"}]}],
  ["create invoice for Ravi Traders, 10 kg rice at 60", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"rice","price":"60","quantity":"10","unit":"kg"}]}],
  ["create invoice for Ravi Traders, consulting 2 hrs at 1500", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"consulting","price":"1500","quantity":"2","unit":"hr"}]}],
  ["create invoice for Ravi Traders, annual maintenance 1 year at 12000", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"annual maintenance","price":"12000","quantity":"1","unit":"year"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450/-", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at rs 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at Rs. 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement rate 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement price 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 hsn 2523", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","hsn":"2523","price":"450","quantity":"10"}]}],
  ["create quotation for Ravi Traders, 10 cement at 450", {"docType":"quotation","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["make a quote for Ravi Traders, 10 cement at 450", {"docType":"quotation","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 and send on whatsapp", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 and email it", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders with 10 cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders - 10 cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders; 10 cement at 450; 2 transport at 1000", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"},{"name":"transport","price":"1000","quantity":"2"}]}],
  ["create invoice for Ravi Traders\n10 cement at 450\n2 transport at 1000", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"},{"name":"transport","price":"1000","quantity":"2"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450.50", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450.50","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 2.5 kg rice at 60", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"rice","price":"60","quantity":"2.5","unit":"kg"}]}],
  ["create invoice for Ravi Traders, 10 × 450 cement", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","price":"450"}]}],
  ["create invoice for Ravi Traders, 10*450 cement", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","price":"450"}]}],
  ["create invoice for Ravi Traders, cement 10 nos at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10","unit":"nos"}]}],
  ["create invoice for Ravi Traders, 10 pcs cement at 450 5% gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"5","price":"450","quantity":"10","unit":"pcs"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 0% gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"0","price":"450","quantity":"10"}]}],
  ["new invoice for Ravi Traders, 10 cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["generate invoice for Ravi Traders, 10 cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["prepare invoice for Ravi Traders, 10 cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["invoice for Ravi Traders 10 cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["bill ravi traders for 10 cement at 450", {"docType":"invoice","customer":"ravi traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create bill cement 10 at 450", {"docType":"invoice","customer":"","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["bill cement 10 at 450", {"docType":"invoice","customer":"","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["invoice 10 cement at 450", {"docType":"invoice","customer":"","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 and then share it", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, items: 10 cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 less 5%", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","discountPercent":"5","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 with 5 percent discount", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","discountPercent":"5","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, consulting at 50k", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"consulting","price":"50000"}]}],
  ["create invoice for Ravi Traders, consulting at 1.5 lakh", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"consulting","price":"150000"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 tax 18% included", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"18","priceIncludesTax":true,"price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 18% gst extra", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"18","priceIncludesTax":false,"price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 plus 18 percent gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"18","priceIncludesTax":false,"price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 25 bags cement 450 rupees", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"25","unit":"bag"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 rs each", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450, 10 days credit", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"dueDays":10}],
  ["create invoice for Ravi Traders, 10 cement at 450, payment in 30 days", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"dueDays":30}],
  ["create invoice for Ravi Traders, 10 cement at 450, net 30", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"dueDays":30}],
  ["create invoice for Ravi Traders, 10 cement at 450 due in 15 days", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"dueDays":15}],
  ["create invoice for Ravi Traders, 10 cement at 450 po 4521", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"reference":"4521"}],
  ["create invoice for Ravi Traders, 12 steel rod at 750", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"steel rod","price":"750","quantity":"12"}]}],
  ["create invoice for Ravi Traders, steel rod 12 x 750", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"steel rod","quantity":"12","price":"750"}]}],
  ["new bill for 3 months rent", {"docType":"invoice","customer":"","lines":[{"name":"rent","quantity":"3","unit":"month"}]}],
  ["create invoice for Ravi Jewellers, 2 22k gold ring at 60000", {"docType":"invoice","customer":"Ravi Jewellers","lines":[{"name":"22k gold ring","price":"60000","quantity":"2"}]}],
  ["create invoice for Ravi Traders, 2 4k monitor at 30000", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"4k monitor","price":"30000","quantity":"2"}]}],
  ["create invoice for Ravi Traders, 5 1k resistors at 2", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"1k resistors","price":"2","quantity":"5"}]}],
  ["create invoice for Shop 24K Jewellers, 2 ring at 5000", {"docType":"invoice","customer":"Shop 24K Jewellers","lines":[{"name":"ring","price":"5000","quantity":"2"}]}],
  ["create invoice for Ravi Traders, 2 K shirts at 500", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"K shirts","price":"500","quantity":"2"}]}],
  ["create invoice for Ravi Traders, consulting at ₹1.5 lakh", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"consulting","price":"150000"}]}],
  ["create invoice for Ravi Traders, consulting for 2 lakhs", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"consulting","price":"200000"}]}],
  ["create invoice for Ravi Traders, mosquito net 2 at 350", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"mosquito net","price":"350","quantity":"2"}]}],
  ["create invoice for Ravi Traders, 3 net 50 at 120", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"net 50","price":"120","quantity":"3"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 net 30 days", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"dueDays":30}],
  ["create invoice for Ravi Traders, 10 cement @ 450 18", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"18","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450/- 5", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"5","price":"450","quantity":"10"}]}],
  ["bill 10 cement, 5 sand", {"docType":"invoice","customer":"","lines":[{"name":"cement","quantity":"10"},{"name":"sand","quantity":"5"}]}],
  ["invoice 10 bags cement", {"docType":"invoice","customer":"","lines":[{"name":"cement","quantity":"10","unit":"bag"}]}],
  ["bill 2 tyres", {"docType":"invoice","customer":"","lines":[{"name":"tyres","quantity":"2"}]}],
  ["quote 50 chairs", {"docType":"quotation","customer":"","lines":[{"name":"chairs","quantity":"50"}]}],
  ["new bill for 3 months rent at 5000", {"docType":"invoice","customer":"","lines":[{"name":"rent","price":"5000","quantity":"3","unit":"month"}]}],
  ["create invoice for Ravi Traders, 3 phones at 15 thousand", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"phones","price":"15000","quantity":"3"}]}],
  ["create invoice for Ravi Traders, cement @ 450 5", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"5"}]}],
  ["create invoice for Ravi Traders, cement at 450 18", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"18"}]}],
  ["create invoice for Ravi Traders, 10 cement @ 450 18", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"18","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 bags cement @ 450 18", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"18","price":"450","quantity":"10","unit":"bag"}]}],
  ["create invoice for Ravi Traders, website design 1.5 lakh", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"website design","price":"150000"}]}],
  ["create invoice for Ravi Traders, laptop 50k", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"laptop","price":"50000"}]}],
  ["create invoice for Ravi Traders, consulting 1 lakh", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"consulting","price":"100000"}]}],
  ["create invoice for Ravi Traders, 2 laptops 45k each", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"laptops","price":"45000","quantity":"2"}]}],
  ["create invoice for Ravi Traders, 4k monitor at 30000", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"4k monitor","price":"30000"}]}],
  ["create invoice for Ravi Traders, 5k bricks at 8", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"5k bricks","price":"8"}]}],
  ["create invoice for Ravi Traders, 10cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10kg sugar at 40", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"sugar","price":"40","quantity":"10","unit":"kg"}]}],
  ["create invoice for Ravi Traders, 2 weeks rent at 5000", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"rent","price":"5000","quantity":"2","unit":"week"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450, payment net 15", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"dueDays":15}],
  ["create invoice for Ravi Traders, 10 cement at 450, terms net 30", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"dueDays":30}],
  ["create invoice for Ravi Traders, 10 cement 450 net 30", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","price":"450","priceGuessed":true}],"dueDays":30}],
  ["create invoice for Ravi Traders, mosquito net 2 at 350", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"mosquito net","price":"350","quantity":"2"}]}],
  ["create invoice for Ravi Traders, 3 net 50 at 120", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"net 50","price":"120","quantity":"3"}]}],
  ["bill Ravi Traders 10 cement, 5 sand", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10"},{"name":"sand","quantity":"5"}]}],
  ["quote 50 chairs for Ravi Traders", {"docType":"quotation","customer":"Ravi Traders","lines":[{"name":"chairs","quantity":"50"}]}],
  ["bill 50 chairs to Ravi Traders", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"chairs","quantity":"50"}]}],
  ["create invoice for Shop 24 Stores, 10 Cement at 450", {"docType":"invoice","customer":"Shop 24 Stores","lines":[{"name":"Cement","price":"450","quantity":"10"}]}],
  ["Quote: Cement 50 bags, Sand 10 bags", {"docType":"quotation","customer":"","lines":[{"name":"Cement","quantity":"50","unit":"bag"},{"name":"Sand","quantity":"10","unit":"bag"}]}],
  ["create invoice\nCement 10 bags\nSand 5 bags", {"docType":"invoice","customer":"","lines":[{"name":"Cement","quantity":"10","unit":"bag"},{"name":"Sand","quantity":"5","unit":"bag"}]}],
  ["Bill Cement 10 bags", {"docType":"invoice","customer":"","lines":[{"name":"Cement","quantity":"10","unit":"bag"}]}],
  ["quote OPC Cement 50 bags", {"docType":"quotation","customer":"","lines":[{"name":"OPC Cement","quantity":"50","unit":"bag"}]}],
  ["create invoice for Ravi Traders, 500 copies", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"copies","quantity":"500"}]}],
  ["create invoice for Ravi Traders, 100 copy paper", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"copy paper","quantity":"100"}]}],
  ["create invoice for Ravi Traders, 1 paid ads campaign", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"paid ads campaign","quantity":"1"}]}],
  ["create invoice for Ravi Traders, 1 due diligence report", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"due diligence report","quantity":"1"}]}],
  ["create invoice for Ravi Traders, 10 cement, 2 late fee", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10"},{"name":"late fee","quantity":"2"}]}],
  ["bill Ravi Traders 100 copies", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"copies","quantity":"100"}]}],
  ["invoice 2 sarees for Diwali at 1500", {"docType":"invoice","customer":"","lines":[{"name":"sarees for Diwali","price":"1500","quantity":"2"}]}],
  ["bill 3 trips to Pune at 4500", {"docType":"invoice","customer":"","lines":[{"name":"trips to Pune","price":"4500","quantity":"3"}]}],
  ["create invoice 1 AMC for AC at 3000", {"docType":"invoice","customer":"","lines":[{"name":"AMC for AC","price":"3000","quantity":"1"}]}],
  ["create bill 10 bags cement to Site B", {"docType":"invoice","customer":"","lines":[{"name":"cement to Site B","quantity":"10","unit":"bag"}]}],
  ["quote 50 chairs for M/s Ravi Traders", {"docType":"quotation","customer":"M/s Ravi Traders","lines":[{"name":"chairs","quantity":"50"}]}],
  ["bill 10 cement at 450 for Ravi Traders", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Shop 24 stores, 10 cement at 450", {"docType":"invoice","customer":"Shop 24 stores","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Hotel 7 seas, 10 cement at 450", {"docType":"invoice","customer":"Hotel 7 seas","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice Ravi Traders 50k", {"docType":"invoice","customer":"Ravi Traders","lines":[]}],
  ["create invoice for Ravi Traders, laptop 50k 18% gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"laptop","taxRate":"18","price":"50000"}]}],
  ["create invoice for Ravi Traders, laptop 50k incl gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"laptop","priceIncludesTax":true,"price":"50000"}]}],
  ["create invoice for Ravi Traders, website 1.5 lakh + 18% gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"website","taxRate":"18","priceIncludesTax":false,"price":"150000"}]}],
  ["create invoice for Ravi Traders, rent 25k per month", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"rent","price":"25000"}]}],
  ["create invoice for Ravi Traders, 2 laptops 45k each 18% gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"laptops","taxRate":"18","price":"45000","quantity":"2"}]}],
  ["create invoice for Ravi Traders, laptop 2 x 50k", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"laptop","quantity":"2","price":"50000"}]}],
  ["create invoice for Ravi Traders, 2 gold chains 22k", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"gold chains 22k","quantity":"2"}]}],
  ["bill Ravi Traders 10 bags cement", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","unit":"bag"}]}],
  ["bill Ramesh 5 kg sugar", {"docType":"invoice","customer":"Ramesh","lines":[{"name":"sugar","quantity":"5","unit":"kg"}]}],
  ["invoice Sharma Hardware 5 kg nails", {"docType":"invoice","customer":"Sharma Hardware","lines":[{"name":"nails","quantity":"5","unit":"kg"}]}],
  ["create invoice for Ravi Traders 10 cement, 5 sand at 300", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10"},{"name":"sand","price":"300","quantity":"5"}]}],
  ["invoice for Ravi Traders 10 chairs, 2 tables at 1500", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"chairs","quantity":"10"},{"name":"tables","price":"1500","quantity":"2"}]}],
  ["Bill: Ravi Traders 10 cement, 5 sand", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10"},{"name":"sand","quantity":"5"}]}],
  ["Quote: Ravi Traders 50 chairs", {"docType":"quotation","customer":"Ravi Traders","lines":[{"name":"chairs","quantity":"50"}]}],
  ["create invoice\nRavi Traders\n10 chairs\n5 tables", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"chairs","quantity":"10"},{"name":"tables","quantity":"5"}]}],
  ["quote 50 chairs for M/S Sri Balaji", {"docType":"quotation","customer":"M/S Sri Balaji","lines":[{"name":"chairs","quantity":"50"}]}],
  ["quote 50 chairs for Sri Balaji Electronics", {"docType":"quotation","customer":"Sri Balaji Electronics","lines":[{"name":"chairs","quantity":"50"}]}],
  ["bill 20 bags cement to Balaji Hardwares", {"docType":"invoice","customer":"Balaji Hardwares","lines":[{"name":"cement","quantity":"20","unit":"bag"}]}],
  ["quote 10 chairs for Sharma & Sons", {"docType":"quotation","customer":"Sharma & Sons","lines":[{"name":"chairs","quantity":"10"}]}],
  ["Quote Samsung 4k TV 2 nos", {"docType":"quotation","customer":"","lines":[{"name":"Samsung 4k TV","quantity":"2","unit":"nos"}]}],
  ["create invoice for Ravi Traders, iPhone 15 Pro Max 1.3 lakh", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"iPhone 15 Pro Max","price":"130000"}]}],
  ["create invoice for Ravi Traders, 2 silver anklets 20k", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"silver anklets","price":"20000","quantity":"2"}]}],
  ["Bill Cement 50 bags today", {"docType":"invoice","customer":"","lines":[{"name":"Cement today","quantity":"50","unit":"bag"}]}],
  ["bill Sugar 5 kg only", {"docType":"invoice","customer":"","lines":[{"name":"Sugar","quantity":"5","unit":"kg"}]}],
  ["Bill Milk 2 litres daily", {"docType":"invoice","customer":"","lines":[{"name":"Milk daily","quantity":"2","unit":"ltr"}]}],
  ["bill Diesel 50 litres for JCB", {"docType":"invoice","customer":"","lines":[{"name":"Diesel for JCB","quantity":"50","unit":"ltr"}]}],
  ["Quote Ultratech cement 50 bags ppc", {"docType":"quotation","customer":"","lines":[{"name":"Ultratech cement ppc","quantity":"50","unit":"bag"}]}],
  ["Quote:\nCement 50 bags delivered\nSand 10 bags", {"docType":"quotation","customer":"","lines":[{"name":"Cement delivered","quantity":"50","unit":"bag"},{"name":"Sand","quantity":"10","unit":"bag"}]}],
  ["create invoice Ravi Traders 50k only", {"docType":"invoice","customer":"Ravi Traders","lines":[]}],
  ["create invoice for Ravi Traders, 100 xerox copies at 2", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"xerox copies","price":"2","quantity":"100"}]}],
  ["quote 3 xiaomi phones at 15000", {"docType":"quotation","customer":"","lines":[{"name":"xiaomi phones","price":"15000","quantity":"3"}]}],
  ["create invoice for Ravi Traders, 5 xl shirts at 300", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"xl shirts","price":"300","quantity":"5"}]}],
  ["create invoice for Ravi Traders, 2 xxl tshirts at 350", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"xxl tshirts","price":"350","quantity":"2"}]}],
  ["create invoice for Ravi Traders, 2x cement at 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"2"}]}],
  ["create invoice for Ravi Traders 50 thousand only", {"docType":"invoice","customer":"Ravi Traders","lines":[]}],
  ["create invoice for Ravi Traders 1 lakh only", {"docType":"invoice","customer":"Ravi Traders","lines":[]}],
  ["Invoice:\nRavi Traders\n10 bags cement", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","unit":"bag"}]}],
  ["Quote: Ravi Traders 10 bags cement", {"docType":"quotation","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","unit":"bag"}]}],
  ["Quote:\nRavi Traders 10 bags cement\n5 bags sand", {"docType":"quotation","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","unit":"bag"},{"name":"sand","quantity":"5","unit":"bag"}]}],
  ["Bill M/s Balaji 10 bags cement", {"docType":"invoice","customer":"M/s Balaji","lines":[{"name":"cement","quantity":"10","unit":"bag"}]}],
  ["bill Ravi traders 10 kg rice", {"docType":"invoice","customer":"Ravi traders","lines":[{"name":"rice","quantity":"10","unit":"kg"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 only", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450, 10% discount on cement bags", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10","discountPercent":"10"}]}],
  ["create invoice for Ravi Traders, 10 silk saree at 1500, 10% discount on silk sarees", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"silk saree","price":"1500","quantity":"10","discountPercent":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450, 5 white cement at 600, 10% discount on white cement bags", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"},{"name":"white cement","price":"600","quantity":"5","discountPercent":"10"}]}],
  ["create invoice for Ravi Traders, cement 10 450 18", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","quantity":"10","price":"450","priceGuessed":true,"taxRate":"18"}]}],
  ["create invoice for Ravi Traders, Cement OPC 53 10 450", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"Cement OPC 53","quantity":"10","price":"450","priceGuessed":true}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 cgst 6% sgst 6%", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"12","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 gold ring at 50000 cgst 1.5% sgst 1.5%", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"gold ring","taxRate":"3","price":"50000","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450 CGST @ 9% + SGST @ 9%", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","taxRate":"18","price":"450","quantity":"10"}]}],
  ["create invoice for Ravi Traders, 10 cement at 450, cgst 9% sgst 9%", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"cement","price":"450","quantity":"10"}],"defaultTaxRate":"18"}],
  ["create invoice for Ravi Traders, 5 sand at 300 18 gst", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"sand","taxRate":"18","price":"300","quantity":"5"}]}],
  ["create invoice for Ravi Traders, 5 GST filings at 2000", {"docType":"invoice","customer":"Ravi Traders","lines":[{"name":"GST filings","price":"2000","quantity":"5"}]}],
];

/** About a bill that exists, or work to estimate: never a new bill. */
const NOT_A_NEW_BILL = [
  "invoice 45 pending",
  "invoice 102 paid",
  "invoice 12 cancelled",
  "bill 3 overdue",
  "invoice 7 sent to Ravi",
  "bill 500 paid by Ravi",
  "invoice 5 pending from Ravi",
  "invoice 23 is wrong",
  "estimate 2 weeks for the website",
  "estimate 30 minutes for the call",
  "bill 2 hours to Ravi project",
  "bill 2 tickets to Goa",
  "bill payment reminder for Ravi",
  "invoice Ravi Traders 3 pending",
  "estimate Login page 3 days work",
  "Estimate Website redesign 2 weeks effort",
  "bill JCB 8 hours work",
  "invoice Rent 3 months advance",
];

const SAME_BILL = { docType: "invoice", customer: "Ravi Traders", lines: [{ name: "cement", price: "450", quantity: "10" }] };
const OPENERS = ["create", "make", "raise", "generate", "prepare", "please create", "can you create", "kindly make", "i want to create", "pls raise"];
const NOUNS = ["invoice", "an invoice", "a bill", "a new invoice", "tax invoice"];
const BODIES = ["for Ravi Traders, 10 cement at 450", "for Ravi Traders: 10 cement @ 450", "to Ravi Traders - 10 cement at rs 450"];

/** Everyday messages that are not about billing at all. */
const NOT_BILLING = [
  "leaves pending with HR",
  "documents pending from Ravi Traders",
  "what is pending with Ravi",
  "my meetings this month",
  "show my meetings this month",
  "what is happening this month",
  "how many leaves did I take this month",
  "my licenses expiring this month",
  "show outstanding issues",
  "show my collections",
  "how many tasks are due this week",
  "what tasks are overdue",
  "show overdue tasks",
  "who owes me a reply",
  "what does Ravi owe me on the design",
  "tasks pending with Priya",
  "how do I create a board",
  "how do I add a member",
  "hi",
  "hello there",
  "thanks",
  "good morning",
  "what can you do",
  "how do I change my password",
  "show my tasks",
  "create a task for Ravi to call the client",
  "remind me to send the report tomorrow",
  "add 10 tasks to the board",
  "move 3 cards to done",
  "how many files did I upload this month",
  "schedule a meeting for 10 at 4",
  "book 2 rooms for 3 days",
  "send the report to Ravi on email",
  "what is my storage limit",
  "how do I invite my team",
  "the client paid attention to detail",
  "balance the workload across the team",
  "how much time did I spend this month",
  "how many hours did I log this week",
  "my team collected feedback this month",
  "we collected 20 survey responses",
  "where are my uploaded documents",
  "how do I export my board",
  "pending approvals",
  "approvals due from manager",
  "what is due today",
  "dues for the gym",
  "show my calendar",
  "summarise this week",
  "invoice template settings",
  "bill payment reminder for Ravi",
  "invoice number format",
  "what is on my plate today",
  "assign this task to Ravi",
  "mark the task as done",
  "who is working on the website",
  "how do I upload a file",
  "can I share a board with a client",
  "how do I delete a board",
  "set a due date for 10 tasks",
  "show tasks due tomorrow",
  "what is overdue on my board",
  "list my pending tasks",
  "pending reviews this week",
  "how much work is left on the project",
  "how many members are in my team",
  "add Ravi to the marketing board",
  "rename the board to Sales Pipeline",
  "show the sales pipeline board",
  "how do I track leads",
  "move the lead to won",
  "my targets for this quarter",
  "what did the team finish this month",
  "report of tasks completed this month",
  "how do I turn on notifications",
  "I forgot my password",
  "log me out",
  "switch workspace",
  "how do I change the theme",
  "is there a mobile app",
  "how do I contact support",
  "what is new in the app",
  "create a checklist for the launch",
  "add a comment on the design task",
  "attach the brochure to the task",
  "who changed this card",
  "undo my last change",
  "how many cards are on the board",
  "archive the old board",
  "show me the files Ravi shared",
  "the order of tasks is wrong",
  "sort tasks by due date",
  "filter by priority",
  "priority 1 tasks",
  "what is the status of the shipment task",
  "send a reminder to Priya",
  "set my working hours",
  "how do I add a holiday",
  "apply for leave tomorrow",
  "my leave balance",
  "how many leaves are pending",
  "thank you so much",
  "estimate 3 days for the website",
  "add estimate 3 hours to the task",
  "estimate 5 story points for the login task",
  "bill 2 hours to Ravi project",
  "invoice 23 is wrong",
  "draft a quote for the newsletter",
  "make a quote of the day post",
  "send bill to Ravi",
  "please send the bill to accounts by 5",
  "who has not paid the gym fees",
  "my electricity bill is pending",
  "my phone bill is still unpaid",
  "pay my pending bills",
  "my hospital bills are pending",
  "total pending bills this month",
  "invoice 5 was missing",
  "show my pending bills",
  "list my pending bills",
  "which bills are pending",
  "show unpaid bills",
  "my unpaid bills",
  "my electricity bill is pending",
  "send reminder for pending invoices",
  "export pending invoices to excel",
  "download unpaid invoices",
  "mark pending invoices as paid",
  "pending invoices not showing",
  "pending invoices for last month",
  "pending invoices for March",
  "pending invoices for more than 60 days",
  "unpaid invoices from last week",
  "which customers have pending complaints",
  "show customers with pending KYC",
  "list customers pending approval",
  "which customers have pending quotations",
];

/** Questions about billing figures, and what each one asks for. */
const FIGURES: [string, unknown][] = [
  ["how much did we collect this month", {"kind":"summary","focus":"received"}],
  ["how much have we collected", {"kind":"summary","focus":"received"}],
  ["collected this month", {"kind":"summary","focus":"received"}],
  ["invoices raised this month", {"kind":"summary","focus":"month"}],
  ["how many invoices this month", {"kind":"summary","focus":"month"}],
  ["show sales this month", {"kind":"summary","focus":"month"}],
  ["how much is pending from Ravi Traders", {"kind":"customer","name":"Ravi Traders"}],
  ["how much does Ravi Traders owe", {"kind":"customer","name":"Ravi Traders"}],
  ["what is the outstanding amount", {"kind":"summary","focus":"collect"}],
  ["what is pending with Ravi Traders", null],
  ["show overdue invoices", {"kind":"unpaid","overdueOnly":true}],
  ["total sales this year", {"kind":"summary","focus":"sales"}],
  ["payments received this month", {"kind":"summary","focus":"received"}],
  ["who owes me", {"kind":"unpaid","overdueOnly":false}],
  ["who owes us money", {"kind":"unpaid","overdueOnly":false}],
  ["who has not paid", {"kind":"unpaid","overdueOnly":false}],
  ["how many invoices are pending", {"kind":"summary","focus":"collect"}],
  ["which invoices are pending", {"kind":"unpaid","overdueOnly":false}],
  ["who has not paid", {"kind":"unpaid","overdueOnly":false}],
  ["who hasn't paid yet", {"kind":"unpaid","overdueOnly":false}],
  ["show pending invoices", {"kind":"unpaid","overdueOnly":false}],
  ["total unpaid invoices", {"kind":"summary","focus":"collect"}],
  ["pending invoices", {"kind":"summary","focus":"collect"}],
  ["unpaid invoices", {"kind":"summary","focus":"collect"}],
  ["invoices pending", {"kind":"summary","focus":"collect"}],
  ["pending invoices of Ravi Traders", {"kind":"customer","name":"Ravi Traders"}],
  ["unpaid invoices of Ravi Traders", {"kind":"customer","name":"Ravi Traders"}],
  ["which customers have pending bills", {"kind":"unpaid","overdueOnly":false}],
  ["list customers with pending bills", {"kind":"unpaid","overdueOnly":false}],
  ["show customers with overdue bills", {"kind":"unpaid","overdueOnly":true}],
  ["how much does Mayur owe", {"kind":"customer","name":"Mayur"}],
  ["how much does Maria owe", {"kind":"customer","name":"Maria"}],
  ["dues from Junaid", {"kind":"customer","name":"Junaid"}],
  ["pending invoices of Augustine", {"kind":"customer","name":"Augustine"}],
  ["how much is pending from Janaki", {"kind":"customer","name":"Janaki"}],
  ["pending invoices list", {"kind":"summary","focus":"collect"}],
  ["any pending invoices", {"kind":"summary","focus":"collect"}],
  ["pending invoices please", {"kind":"summary","focus":"collect"}],
  ["which customers are overdue", {"kind":"unpaid","overdueOnly":true}],
  ["which customers are pending", {"kind":"unpaid","overdueOnly":false}],
  ["list customers with pending balance", {"kind":"unpaid","overdueOnly":false}],
  ["which customers have pending money", {"kind":"unpaid","overdueOnly":false}],
  ["how much is overdue from Ravi Traders", {"kind":"customer","name":"Ravi Traders"}],
  ["overdue amount of Ravi Traders", {"kind":"customer","name":"Ravi Traders"}],
  ["show pending payment from Ravi Traders", {"kind":"customer","name":"Ravi Traders"}],
  ["show overdue invoices of Ravi Traders", {"kind":"customer","name":"Ravi Traders"}],
  ["how much amount Ravi Traders has to pay", {"kind":"customer","name":"Ravi Traders"}],
  // One customer's takings or sales: not the workspace totals.
  ["how much payment received from Ravi Traders", null],
  ["how much did we sell to Ravi Traders", null],
  ["how much did Ravi Traders pay", null],
  ["how much payment received this month", {"kind":"summary","focus":"received"}],
];

/** A shopper asking about their own order, and how-to questions that only look like it. */
const ORDER_QUESTIONS: [string, boolean][] = [
  ["what is the total of this order?", true],
  ["what is the status of this order", true],
  ["what is my receipt", true],
  ["what is my order status", true],
  ["what are the payment modes I can record?", false],
  ["what is the order of steps", false],
  ["what does this order status mean?", false],
  ["what does that order button do", false],
  ["what is this purchase order field", false],
  ["what is my receipt number format", false],
  ["which payment option did I use for my last order", true],
  ["what is the delivery option on my last order", true],
  ["how much did i pay for my last order", true],
  ["how much did Ravi Traders pay", false],
  ["how much payment received from Ravi Traders", false],
];

describe("phrase bank: bills", () => {
  it.each(BILLS)("%s", (phrase, expected) => {
    // Whether the name came without "for" is checked on its own below.
    const { customerBare: _bare, ...read } = parseInvoiceRequest(phrase) ?? {};
    expect(read).toEqual({ kind: "create-invoice", ...expected });
  });

  it("reads the same bill whatever the opening words", () => {
    for (const opener of OPENERS) {
      for (const noun of NOUNS) {
        for (const body of BODIES) {
          const phrase = `${opener} ${noun} ${body}`;
          expect(parseInvoiceRequest(phrase), phrase).toMatchObject(SAME_BILL);
        }
      }
    }
  });
});

describe("phrase bank: not billing", () => {
  it.each(NOT_BILLING)("%s", (phrase) => {
    expect(billingQuestion(phrase)).toBeNull();
    expect(parseInvoiceRequest(phrase)).toBeNull();
  });
});

describe("phrase bank: not a new bill", () => {
  it.each(NOT_A_NEW_BILL)("%s", (phrase) => {
    expect(parseInvoiceRequest(phrase)).toBeNull();
  });
});

describe("phrase bank: billing figures", () => {
  it.each(FIGURES)("%s", (phrase, expected) => {
    expect(billingQuestion(phrase)).toEqual(expected);
  });
});

describe("phrase bank: order questions", () => {
  it.each(ORDER_QUESTIONS)("%s", (phrase, expected) => {
    expect(isOrderQuestion(phrase)).toBe(expected);
  });
});

describe("phrase bank: numbers that are part of a catalogue name", () => {
  const items = [
    { id: "p1", type: "product", name: "iPhone 15", hsn: null, unit: "pcs", taxRate: "18", sellingPrice: "70000", priceIncludesTax: true },
    { id: "p2", type: "product", name: "Cement", hsn: "2523", unit: "bag", taxRate: "5", sellingPrice: "400", priceIncludesTax: false },
    { id: "p3", type: "product", name: "Steel rod 12 mm", hsn: null, unit: "pcs", taxRate: "18", sellingPrice: "800", priceIncludesTax: false },
    { id: "p4", type: "product", name: "Pipe 4 inch", hsn: null, unit: "pcs", taxRate: "18", sellingPrice: "500", priceIncludesTax: false },
  ];

  it("never moves a price that was marked as one", () => {
    for (const q of ["12 steel rod at 750", "steel rod 12 x 750", "4 pipe at 300"]) {
      const line = parseInvoiceRequest(`create invoice for Ravi Traders, ${q}`)!.lines[0];
      expect(withNumberedName(line, items), q).toEqual(line);
    }
  });

  it("keeps a small bare number a count on a cheap item", () => {
    const pen = { id: "p5", type: "product", name: "Pen", hsn: null, unit: "pcs", taxRate: "18", sellingPrice: "8", priceIncludesTax: false };
    expect(planLine({ name: "pens", loose: "5" }, pen, {})).toMatchObject({ quantity: "5", unitPrice: "8" });
    const book = { ...pen, name: "Notebook", sellingPrice: "50" };
    expect(planLine({ name: "notebooks", loose: "30" }, book, {})).toMatchObject({ quantity: "30", unitPrice: "50" });
    expect(planLine({ name: "pens", loose: "100" }, pen, {})).toMatchObject({ quantity: "100", unitPrice: "8" });
  });

  it("asks when a bare number is close to a cheap item's price, or in the thousands", () => {
    const tea = { id: "p6", type: "product", name: "Tea", hsn: null, unit: "pcs", taxRate: "5", sellingPrice: "90", priceIncludesTax: false };
    expect(planLine({ name: "tea", loose: "85" }, tea, {})).toHaveProperty("problem");
    const laptop = { ...tea, name: "Laptop", sellingPrice: "50000" };
    expect(planLine({ name: "laptop", loose: "20000" }, laptop, {})).toHaveProperty("problem");
    expect(planLine({ name: "laptop", loose: "2" }, laptop, {})).toMatchObject({ quantity: "2" });
    const cement = { ...tea, name: "Cement", sellingPrice: "450" };
    for (const n of ["300", "700", "900"]) expect(planLine({ name: "cement", loose: n }, cement, {}), n).toHaveProperty("problem");
    expect(planLine({ name: "cement", loose: "10" }, cement, {})).toMatchObject({ quantity: "10" });
  });

  it("asks when a bare number left over is near the catalogue price", () => {
    const line = withNumberedName(parseInvoiceRequest("create invoice for Ravi Traders, 12 steel rod 750")!.lines[0], items);
    expect(planLine(line, items[2], {})).toHaveProperty("problem");
  });

  it("keeps the model number in the name and the other number as the count", () => {
    for (const phrase of ["create invoice for Ravi Traders, iPhone 15 2", "create invoice for Ravi Traders, 2 iPhone 15"]) {
      const line = parseInvoiceRequest(phrase)!.lines[0];
      expect(withNumberedName(line, items), phrase).toEqual({ name: "iPhone 15", loose: "2" });
    }
  });

  it("leaves lines alone when the catalogue has no such name", () => {
    const line = parseInvoiceRequest("create invoice for Ravi Traders, cement 10 x 450")!.lines[0];
    expect(withNumberedName(line, items)).toEqual(line);
    const priced = parseInvoiceRequest("create invoice for Ravi Traders, 2 iPhone 15 at 70000")!.lines[0];
    expect(withNumberedName(priced, items)).toEqual(priced);
  });
});

describe("phrase bank: customers", () => {
  const ravi = { id: "k", customerName: "Ravi Kumar", companyName: "Ravi Kumar Enterprises", phoneNumber: "9000000000", email: "", gstin: "29ABCDE1234F1Z5", removedAt: null, isActive: true };

  it("finds part of a customer's name only in whole words", () => {
    const person = (n: string) => ({ ...ravi, id: n, customerName: n, companyName: "", phoneNumber: "", gstin: "" });
    const list = [person("Amit Mandal"), person("Fancy Stores"), person("Ravi Bhattacharya")] as never[];
    for (const part of ["dal", "fan", "atta"]) expect(matchCustomer(list, { name: part }), part).toEqual([]);
    expect(matchCustomer(list, { name: "Mandal" })).toMatchObject({ id: "Amit Mandal" });
    expect(matchCustomer([ravi] as never[], { name: "Ravi" })).toMatchObject({ id: "k" });
  });

  it("asks when the customer read is part of a catalogue item with the first line", () => {
    const product = (n: string) => ({ id: n, type: "product", name: n, hsn: null, unit: "nos", taxRate: "5", sellingPrice: "140", priceIncludesTax: false });
    const mandal = { ...ravi, id: "m", customerName: "Amit Mandal", companyName: "" };
    const items = [product("Toor Dal"), product("Ceiling Fan"), product("Sugar")] as never[];
    for (const phrase of ["Bill Dal 5 kg toor", "Bill Fan 2 nos ceiling"]) {
      expect(itemSaidAsCustomer(parseInvoiceRequest(phrase)!, [mandal] as never[], items).customer, phrase).toBe("");
    }
    const ramesh = parseInvoiceRequest("bill Ramesh 5 kg sugar")!;
    expect(itemSaidAsCustomer(ramesh, [mandal] as never[], items).customer).toBe("Ramesh");
  });

  it("puts an item read as the customer back on its line, using the catalogue", () => {
    const saree = { id: "s", type: "product", name: "Saree", hsn: null, unit: "nos", taxRate: "5", sellingPrice: "1500", priceIncludesTax: false };
    const paints = { ...ravi, id: "p", customerName: "Ravi Paints", companyName: "Ravi Paints" };
    const asked = parseInvoiceRequest("Bill Saree 2 nos silk")!;
    expect(asked.customer).toBe("Saree");
    const fixed = itemSaidAsCustomer(asked, [ravi, paints] as never[], [saree] as never[]);
    expect(fixed.customer).toBe("");
    expect(fixed.lines[0]).toMatchObject({ name: "Saree silk", quantity: "2" });
    // "Paint" is an item even though "Ravi Paints" holds the word.
    const paint = { ...saree, name: "Paint" };
    expect(itemSaidAsCustomer({ ...asked, customer: "Paint" }, [paints] as never[], [paint] as never[]).customer).toBe("");
    // A real customer, or one given with a phone, stays a customer.
    const ramesh = parseInvoiceRequest("bill Ramesh 5 kg sugar")!;
    expect(itemSaidAsCustomer(ramesh, [ravi] as never[], [saree] as never[]).customer).toBe("Ramesh");
    expect(itemSaidAsCustomer({ ...asked, customerPhone: "9876543210" }, [] as never[], [saree] as never[]).customer).toBe("Saree");
    // A name typed after "for" is taken as said, even when it is an item's.
    const said = parseInvoiceRequest("bill for Saree, 2 silk at 1500")!;
    expect(said.customer).toBe("Saree");
    expect(itemSaidAsCustomer(said, [] as never[], [saree] as never[]).customer).toBe("Saree");
    const sareeCustomer = { ...ravi, id: "c", customerName: "Saree", companyName: "" };
    expect(itemSaidAsCustomer(asked, [sareeCustomer] as never[], [saree] as never[]).customer).toBe("Saree");
  });

  it("does not pick a customer by part of the name when the phone or GSTIN found no one", () => {
    expect(matchCustomer([ravi] as never[], { name: "Ravi", phone: "9876543210" })).toEqual([]);
    expect(matchCustomer([ravi] as never[], { name: "Ravi", gstin: "27ABCDE1234F1Z5" })).toEqual([]);
    expect(matchCustomer([ravi] as never[], { name: "Ravi" })).toMatchObject({ id: "k" });
    expect(matchCustomer([ravi] as never[], { name: "Ravi Kumar Enterprises", phone: "9876543210" })).toMatchObject({ id: "k" });
  });
});
