/**
 * Zod schemas for company statutory details, features, and related entities.
 */

import { z } from "zod";
import { GSTIN_CHECKSUM_MESSAGE, gstinChecksumOkOrEmpty } from "@/lib/gstin";
import { isIndianState } from "@/lib/location/india-states";

const yesNoSchema = z.enum(["true", "false"]);

const gstinRegex =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z][0-9A-Z]$/;

/**
 * A GST TDS deductor's GSTIN: State code, the deductor's TAN (four letters,
 * five digits, a letter), an entity digit, "D", and the check character.
 */
const deductorGstinRegex = /^[0-9]{2}[A-Z]{4}[0-9]{5}[A-Z][1-9A-Z]D[0-9A-Z]$/;
const anyGstin = (v: string) => gstinRegex.test(v) || deductorGstinRegex.test(v);
const anyGstinPattern = { test: anyGstin } as RegExp;

const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const optionalDateSchema = z
  .union([
    z.literal(""),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
      .nullable(),
  ])
  .optional()
  .transform((v) => (v === "" || v === undefined ? null : v));

const taxRateLineSchema = z.object({
  id: z.string().optional(),
  name: z.string().max(200).default(""),
  hsnSac: z.string().max(20).default(""),
  rate: z.string().max(20).default(""),
  taxType: z.string().max(20).default("IGST"),
  applicableFrom: optionalDateSchema,
});

const commodityRateLineSchema = z.object({
  id: z.string().optional(),
  commodity: z.string().max(200).default(""),
  rate: z.string().max(20).default(""),
  applicableFrom: optionalDateSchema,
});

const exciseTariffLineSchema = z.object({
  id: z.string().optional(),
  chapter: z.string().max(50).default(""),
  heading: z.string().max(50).default(""),
  tariffName: z.string().max(200).default(""),
  dutyRate: z.string().max(20).default(""),
});

const serviceCategoryLineSchema = z.object({
  id: z.string().optional(),
  categoryName: z.string().max(200).default(""),
  rate: z.string().max(20).default(""),
  abatement: z.string().max(20).default(""),
});

export const personResponsibleSchema = z.object({
  name: z.string().max(200).default(""),
  fathersName: z.string().max(200).default(""),
  designation: z.string().max(100).default(""),
  pan: z
    .string()
    .max(10)
    .default("")
    .refine((v) => !v || panRegex.test(v.toUpperCase()), {
      message: "Invalid PAN format",
    }),
  flatNo: z.string().max(50).default(""),
  premises: z.string().max(200).default(""),
  street: z.string().max(200).default(""),
  area: z.string().max(200).default(""),
  city: z.string().max(100).default(""),
  state: z.string().max(100).default(""),
  pin: z.string().max(12).default(""),
  mobile: z.string().max(20).default(""),
  email: z.string().max(100).default(""),
  stdCode: z.string().max(10).default(""),
  phone: z.string().max(20).default(""),
});

export const companyFeaturesSchema = z.object({
  maintainAccounts: yesNoSchema,
  enableBillWiseEntry: yesNoSchema,
  enableCostCentres: yesNoSchema,
  enableInterestCalculation: yesNoSchema,
  maintainInventory: yesNoSchema,
  integrateAccountsWithInventory: yesNoSchema,
  enableMultiplePriceLevels: yesNoSchema,
  enableBatches: yesNoSchema,
  maintainExpiryDateForBatches: yesNoSchema,
  enableJobOrderProcessing: yesNoSchema,
  enableCostTracking: yesNoSchema,
  enableJobCosting: yesNoSchema,
  useDiscountColumnInInvoices: yesNoSchema,
  useSeparateActualAndBilledQty: yesNoSchema,
  enableGst: yesNoSchema,
  setAlterCompanyGstRateDetails: yesNoSchema,
  enableTds: yesNoSchema,
  enableTcs: yesNoSchema,
  enableVat: yesNoSchema,
  enableExcise: yesNoSchema,
  enableServiceTax: yesNoSchema,
  enableBrowserAccessForReports: yesNoSchema,
  enableRemoteAccessSync: yesNoSchema,
  maintainPayroll: yesNoSchema,
  enablePayrollStatutory: yesNoSchema,
  enablePaymentRequest: yesNoSchema,
  enableMultipleAddresses: yesNoSchema,
  markModifiedVouchers: yesNoSchema,
});

export const gstRateDetailsSchema = z.object({
  reverseChargeApplicable: yesNoSchema.default("false"),
  lutBondApplicable: yesNoSchema.default("false"),
  eCommerceOperator: yesNoSchema.default("false"),
  rates: z.array(taxRateLineSchema).default([]),
});

export const tdsDetailsSchema = z.object({
  tanRegistrationNumber: z.string().max(50).optional().default(""),
  tan: z.string().max(20).optional().default(""),
  deductorType: z.string().max(100).optional().default("Company"),
  deductorBranch: z.string().max(200).optional().default(""),
  personResponsibleEnabled: yesNoSchema.optional().default("false"),
  personResponsible: personResponsibleSchema.optional(),
  ignoreItExemptionLimit: yesNoSchema.optional().default("false"),
  activateForStockItems: yesNoSchema.optional().default("false"),
});

export const tcsDetailsSchema = z.object({
  tanRegistrationNumber: z.string().max(50).optional().default(""),
  tan: z.string().max(20).optional().default(""),
  collectorType: z.string().max(100).optional().default("Company"),
  collectorBranch: z.string().max(200).optional().default(""),
  personResponsibleEnabled: yesNoSchema.optional().default("false"),
  personResponsible: personResponsibleSchema.optional(),
  ignoreItExemptionLimit: yesNoSchema.optional().default("false"),
});

export const vatDetailsSchema = z.object({
  state: z.string().max(100).optional().default(""),
  tin: z.string().max(50).optional().default(""),
  interstateSalesTaxNumber: z.string().max(50).optional().default(""),
  setAlterTaxRateDetails: yesNoSchema.optional().default("false"),
  defineVatCommodityAsMasters: yesNoSchema.optional().default("false"),
  taxRates: z.array(commodityRateLineSchema).optional().default([]),
  commoditiesAsMasters: z.array(commodityRateLineSchema).optional().default([]),
  deactivateFrom: optionalDateSchema,
});

export const exciseDetailsSchema = z.object({
  unitName: z.string().max(200).optional().default(""),
  address: z.string().max(500).optional().default(""),
  state: z.string().max(100).optional().default(""),
  pincode: z.string().max(12).optional().default(""),
  telephone: z.string().max(20).optional().default(""),
  registrationType: z.string().max(100).optional().default(""),
  eccNumber: z.string().max(50).optional().default(""),
  setAlterTariffDetails: yesNoSchema.optional().default("false"),
  defineTariffAsMasters: yesNoSchema.optional().default("false"),
  tariffs: z.array(exciseTariffLineSchema).optional().default([]),
  tariffsAsMasters: z.array(exciseTariffLineSchema).optional().default([]),
  deactivateFrom: optionalDateSchema,
});

export const serviceTaxDetailsSchema = z.object({
  registrationNumber: z.string().max(50).optional().default(""),
  organisationType: z.string().max(100).optional().default(""),
  setAlterServiceTaxDetails: yesNoSchema.optional().default("false"),
  defineCategoryAsMasters: yesNoSchema.optional().default("false"),
  reverseChargeApplicable: yesNoSchema.optional().default("false"),
  categories: z.array(serviceCategoryLineSchema).optional().default([]),
  categoriesAsMasters: z.array(serviceCategoryLineSchema).optional().default([]),
  reverseChargeCategories: z
    .array(serviceCategoryLineSchema)
    .optional()
    .default([]),
  deactivateFrom: optionalDateSchema,
});

export const companyStatutorySchema = z.object({
  cinNumber: z
    .string()
    .max(21, "CIN must be 21 characters or less")
    .optional()
    .nullable()
    .or(z.literal("")),
  msmeRegistrationNumber: z.string().max(50).optional().nullable().or(z.literal("")),
  msmeRegistrationType: z.string().max(50).optional().nullable().or(z.literal("")),
  msmeCreditDays: z.number().int().min(0).max(365).optional().nullable(),
  msmeHistoryNote: z.string().max(500).optional().nullable().or(z.literal("")),
  msmeEffectiveFrom: optionalDateSchema,
  creditDaysHistoryNote: z.string().max(500).optional().nullable().or(z.literal("")),
  creditDaysEffectiveFrom: optionalDateSchema,
  gstRateDetails: gstRateDetailsSchema.optional(),
  tdsDetails: tdsDetailsSchema.optional(),
  tcsDetails: tcsDetailsSchema.optional(),
  vatDetails: vatDetailsSchema.optional(),
  exciseDetails: exciseDetailsSchema.optional(),
  serviceTaxDetails: serviceTaxDetailsSchema.optional(),
});

export const gstRegistrationSchema = z.object({
  state: z
    .string()
    .min(1, "State is required")
    .refine((val) => isIndianState(val), { message: "Select a valid Indian state" }),
  registrationType: z.enum(["Regular", "Composition", "Regular - SEZ", "Tax Deductor"]),
  assesseeOfOtherTerritory: yesNoSchema.default("false"),
  gstin: z
    .string()
    .max(15)
    .refine(
      (val) => !val || val === "" || anyGstin(val.toUpperCase()),
      { message: "Invalid GSTIN format" }
    )
    .refine((val) => gstinChecksumOkOrEmpty(val, anyGstinPattern), { message: GSTIN_CHECKSUM_MESSAGE })
    .optional()
    .nullable()
    .or(z.literal("")),
  gstr1Periodicity: z.enum(["Monthly", "Quarterly"]).default("Monthly"),
  registrationStatus: z.enum(["Active", "Inactive", "Cancelled"]).default("Active"),
  gstUsername: z.string().max(100).optional().nullable().or(z.literal("")),
  modeOfFiling: z.enum(["Not Applicable", "DSC", "EVC"]).default("Not Applicable"),
  eInvoiceApplicable: yesNoSchema.default("false"),
  eWayBillApplicable: yesNoSchema.default("false"),
  eWayBillApplicableFrom: optionalDateSchema,
  eWayBillIntrastate: yesNoSchema.default("false"),
  isPrimary: yesNoSchema.default("false"),
  deactivatedFrom: optionalDateSchema,
})
  .superRefine((v, ctx) => {
    const gstin = (v.gstin ?? "").trim().toUpperCase();
    if (v.registrationType === "Tax Deductor") {
      if (!gstin) {
        ctx.addIssue({ code: "custom", path: ["gstin"], message: "Enter the TDS registration's GSTIN (it has D as its 14th character)." });
      } else if (!deductorGstinRegex.test(gstin)) {
        ctx.addIssue({
          code: "custom",
          path: ["gstin"],
          message: "A Tax Deductor GSTIN is built on the TAN and has D as its 14th character, like 29BLRA12345B1DP.",
        });
      }
      if (v.isPrimary === "true") {
        ctx.addIssue({
          code: "custom",
          path: ["isPrimary"],
          message: "A Tax Deductor registration cannot be the primary one: invoices are never issued under it.",
        });
      }
    } else if (deductorGstinRegex.test(gstin)) {
      ctx.addIssue({
        code: "custom",
        path: ["registrationType"],
        message: "This is a TDS deductor GSTIN (D as the 14th character). Choose 'Tax Deductor' as the registration type.",
      });
    }
  })
  // A deductor files GSTR-7 only: it issues no invoices or e-way bills.
  .transform((v) =>
    v.registrationType === "Tax Deductor"
      ? { ...v, eInvoiceApplicable: "false" as const, eWayBillApplicable: "false" as const, eWayBillIntrastate: "false" as const }
      : v
  );

export const priceLevelSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  description: z.string().max(500).optional().nullable().or(z.literal("")),
  isDefault: yesNoSchema.default("false"),
  sortOrder: z.number().int().min(0).max(9999).optional().default(0),
});

export type CompanyFeaturesFormValues = z.infer<typeof companyFeaturesSchema>;
export type CompanyStatutoryFormValues = z.infer<typeof companyStatutorySchema>;
export type GstRegistrationFormValues = z.infer<typeof gstRegistrationSchema>;
export type PriceLevelFormValues = z.infer<typeof priceLevelSchema>;
