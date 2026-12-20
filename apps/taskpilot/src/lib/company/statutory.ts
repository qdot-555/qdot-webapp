/**
 * Company statutory / taxation types (Tally-style company features & details).
 * Shaped for Indian CA practice: multi-GSTIN, TDS/TCS person responsible,
 * MSME 45-day credit compliance with history, and feature toggles.
 */

export type YesNo = "true" | "false";

/** Full Company Features (F11-style), grouped like Tally. */
export type CompanyFeatures = {
  // Accounting
  maintainAccounts: YesNo;
  enableBillWiseEntry: YesNo;
  enableCostCentres: YesNo;
  enableInterestCalculation: YesNo;
  // Inventory
  maintainInventory: YesNo;
  integrateAccountsWithInventory: YesNo;
  enableMultiplePriceLevels: YesNo;
  enableBatches: YesNo;
  maintainExpiryDateForBatches: YesNo;
  enableJobOrderProcessing: YesNo;
  enableCostTracking: YesNo;
  enableJobCosting: YesNo;
  useDiscountColumnInInvoices: YesNo;
  useSeparateActualAndBilledQty: YesNo;
  // Taxation
  enableGst: YesNo;
  setAlterCompanyGstRateDetails: YesNo;
  enableTds: YesNo;
  enableTcs: YesNo;
  enableVat: YesNo;
  enableExcise: YesNo;
  enableServiceTax: YesNo;
  // Online Access
  enableBrowserAccessForReports: YesNo;
  enableRemoteAccessSync: YesNo;
  // Payroll
  maintainPayroll: YesNo;
  enablePayrollStatutory: YesNo;
  // Others
  enablePaymentRequest: YesNo;
  enableMultipleAddresses: YesNo;
  markModifiedVouchers: YesNo;
};

export const DEFAULT_COMPANY_FEATURES: CompanyFeatures = {
  maintainAccounts: "true",
  enableBillWiseEntry: "true",
  enableCostCentres: "false",
  enableInterestCalculation: "false",
  maintainInventory: "true",
  integrateAccountsWithInventory: "true",
  enableMultiplePriceLevels: "false",
  enableBatches: "false",
  maintainExpiryDateForBatches: "false",
  enableJobOrderProcessing: "false",
  enableCostTracking: "false",
  enableJobCosting: "false",
  useDiscountColumnInInvoices: "false",
  useSeparateActualAndBilledQty: "false",
  enableGst: "true",
  setAlterCompanyGstRateDetails: "false",
  enableTds: "false",
  enableTcs: "false",
  enableVat: "false",
  enableExcise: "false",
  enableServiceTax: "false",
  enableBrowserAccessForReports: "true",
  enableRemoteAccessSync: "false",
  maintainPayroll: "false",
  enablePayrollStatutory: "false",
  enablePaymentRequest: "false",
  enableMultipleAddresses: "false",
  markModifiedVouchers: "false",
};

/** Authorised person for TDS/TCS returns (Form 24Q/27EQ style). */
export type PersonResponsible = {
  name: string;
  fathersName: string;
  designation: string;
  pan: string;
  flatNo: string;
  premises: string;
  street: string;
  area: string;
  city: string;
  state: string;
  pin: string;
  mobile: string;
  email: string;
  stdCode: string;
  phone: string;
};

export const DEFAULT_PERSON_RESPONSIBLE: PersonResponsible = {
  name: "",
  fathersName: "",
  designation: "",
  pan: "",
  flatNo: "",
  premises: "",
  street: "",
  area: "",
  city: "",
  state: "",
  pin: "",
  mobile: "",
  email: "",
  stdCode: "",
  phone: "",
};

export type TaxRateLine = {
  id: string;
  name: string;
  hsnSac: string;
  rate: string;
  taxType: string;
  applicableFrom: string | null;
};

export type GstRateDetails = {
  reverseChargeApplicable: YesNo;
  lutBondApplicable: YesNo;
  eCommerceOperator: YesNo;
  rates: TaxRateLine[];
};

export const DEFAULT_GST_RATE_DETAILS: GstRateDetails = {
  reverseChargeApplicable: "false",
  lutBondApplicable: "false",
  eCommerceOperator: "false",
  rates: [],
};

export type TdsDetails = {
  tanRegistrationNumber: string;
  tan: string;
  deductorType: string;
  deductorBranch: string;
  personResponsibleEnabled: YesNo;
  personResponsible: PersonResponsible;
  ignoreItExemptionLimit: YesNo;
  activateForStockItems: YesNo;
};

export const DEFAULT_TDS_DETAILS: TdsDetails = {
  tanRegistrationNumber: "",
  tan: "",
  deductorType: "Company",
  deductorBranch: "",
  personResponsibleEnabled: "false",
  personResponsible: DEFAULT_PERSON_RESPONSIBLE,
  ignoreItExemptionLimit: "false",
  activateForStockItems: "false",
};

export type TcsDetails = {
  tanRegistrationNumber: string;
  tan: string;
  collectorType: string;
  collectorBranch: string;
  personResponsibleEnabled: YesNo;
  personResponsible: PersonResponsible;
  ignoreItExemptionLimit: YesNo;
};

export const DEFAULT_TCS_DETAILS: TcsDetails = {
  tanRegistrationNumber: "",
  tan: "",
  collectorType: "Company",
  collectorBranch: "",
  personResponsibleEnabled: "false",
  personResponsible: DEFAULT_PERSON_RESPONSIBLE,
  ignoreItExemptionLimit: "false",
};

export type CommodityRateLine = {
  id: string;
  commodity: string;
  rate: string;
  applicableFrom: string | null;
};

export type VatDetails = {
  state: string;
  tin: string;
  interstateSalesTaxNumber: string;
  setAlterTaxRateDetails: YesNo;
  defineVatCommodityAsMasters: YesNo;
  taxRates: CommodityRateLine[];
  commoditiesAsMasters: CommodityRateLine[];
  deactivateFrom: string | null;
};

export const DEFAULT_VAT_DETAILS: VatDetails = {
  state: "",
  tin: "",
  interstateSalesTaxNumber: "",
  setAlterTaxRateDetails: "false",
  defineVatCommodityAsMasters: "false",
  taxRates: [],
  commoditiesAsMasters: [],
  deactivateFrom: null,
};

export type ExciseTariffLine = {
  id: string;
  chapter: string;
  heading: string;
  tariffName: string;
  dutyRate: string;
};

export type ExciseDetails = {
  unitName: string;
  address: string;
  state: string;
  pincode: string;
  telephone: string;
  registrationType: string;
  eccNumber: string;
  setAlterTariffDetails: YesNo;
  defineTariffAsMasters: YesNo;
  tariffs: ExciseTariffLine[];
  tariffsAsMasters: ExciseTariffLine[];
  deactivateFrom: string | null;
};

export const DEFAULT_EXCISE_DETAILS: ExciseDetails = {
  unitName: "",
  address: "",
  state: "",
  pincode: "",
  telephone: "",
  registrationType: "",
  eccNumber: "",
  setAlterTariffDetails: "false",
  defineTariffAsMasters: "false",
  tariffs: [],
  tariffsAsMasters: [],
  deactivateFrom: null,
};

export type ServiceCategoryLine = {
  id: string;
  categoryName: string;
  rate: string;
  abatement: string;
};

export type ServiceTaxDetails = {
  registrationNumber: string;
  organisationType: string;
  setAlterServiceTaxDetails: YesNo;
  defineCategoryAsMasters: YesNo;
  reverseChargeApplicable: YesNo;
  categories: ServiceCategoryLine[];
  categoriesAsMasters: ServiceCategoryLine[];
  reverseChargeCategories: ServiceCategoryLine[];
  deactivateFrom: string | null;
};

export const DEFAULT_SERVICE_TAX_DETAILS: ServiceTaxDetails = {
  registrationNumber: "",
  organisationType: "",
  setAlterServiceTaxDetails: "false",
  defineCategoryAsMasters: "false",
  reverseChargeApplicable: "false",
  categories: [],
  categoriesAsMasters: [],
  reverseChargeCategories: [],
  deactivateFrom: null,
};

export type GstRegistrationType = "Regular" | "Composition" | "Regular - SEZ" | "Tax Deductor";
export type Gstr1Periodicity = "Monthly" | "Quarterly";
export type GstModeOfFiling = "Not Applicable" | "DSC" | "EVC";
export type GstRegistrationStatus = "Active" | "Inactive" | "Cancelled";

export type GstRegistrationInput = {
  state: string;
  registrationType: GstRegistrationType;
  assesseeOfOtherTerritory: YesNo;
  gstin: string;
  gstr1Periodicity: Gstr1Periodicity;
  registrationStatus: GstRegistrationStatus;
  gstUsername: string;
  modeOfFiling: GstModeOfFiling;
  eInvoiceApplicable: YesNo;
  eWayBillApplicable: YesNo;
  eWayBillApplicableFrom: string | null;
  eWayBillIntrastate: YesNo;
  isPrimary: YesNo;
  deactivatedFrom: string | null;
};

export const DEFAULT_GST_REGISTRATION: GstRegistrationInput = {
  state: "",
  registrationType: "Regular",
  assesseeOfOtherTerritory: "false",
  gstin: "",
  gstr1Periodicity: "Monthly",
  registrationStatus: "Active",
  gstUsername: "",
  modeOfFiling: "Not Applicable",
  eInvoiceApplicable: "false",
  eWayBillApplicable: "false",
  eWayBillApplicableFrom: null,
  eWayBillIntrastate: "false",
  isPrimary: "false",
  deactivatedFrom: null,
};

export type GstRegistration = GstRegistrationInput & {
  id: string;
  orgId: string | null;
  companyProfileId: string;
  createdAt: string;
  updatedAt: string;
};

export type MsmeHistoryEntry = {
  id: string;
  registrationNumber: string | null;
  registrationType: string | null;
  effectiveFrom: string;
  notes: string | null;
  createdAt: string;
};

export type CreditDaysHistoryEntry = {
  id: string;
  creditDays: number;
  effectiveFrom: string;
  notes: string | null;
  createdAt: string;
};

export type PriceLevel = {
  id: string;
  name: string;
  description: string | null;
  isDefault: YesNo;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type CompanyStatutoryPayload = {
  cinNumber: string | null;
  msmeRegistrationNumber: string | null;
  msmeRegistrationType: string | null;
  msmeCreditDays: number | null;
  gstRateDetails: GstRateDetails;
  tdsDetails: TdsDetails;
  tcsDetails: TcsDetails;
  vatDetails: VatDetails;
  exciseDetails: ExciseDetails;
  serviceTaxDetails: ServiceTaxDetails;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asYesNo(value: unknown, fallback: YesNo = "false"): YesNo {
  if (value === true || value === "true" || value === "Yes" || value === "yes") {
    return "true";
  }
  if (value === false || value === "false" || value === "No" || value === "no") {
    return "false";
  }
  return fallback;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function newLineId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `line_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function normalizeTaxRateLines(value: unknown): TaxRateLine[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const raw = asRecord(item);
    return {
      id: asString(raw.id, newLineId()),
      name: asString(raw.name),
      hsnSac: asString(raw.hsnSac),
      rate: asString(raw.rate),
      taxType: asString(raw.taxType, "IGST"),
      applicableFrom: asNullableString(raw.applicableFrom),
    };
  });
}

function normalizeCommodityLines(value: unknown): CommodityRateLine[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const raw = asRecord(item);
    return {
      id: asString(raw.id, newLineId()),
      commodity: asString(raw.commodity),
      rate: asString(raw.rate),
      applicableFrom: asNullableString(raw.applicableFrom),
    };
  });
}

function normalizeExciseTariffs(value: unknown): ExciseTariffLine[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const raw = asRecord(item);
    return {
      id: asString(raw.id, newLineId()),
      chapter: asString(raw.chapter),
      heading: asString(raw.heading),
      tariffName: asString(raw.tariffName),
      dutyRate: asString(raw.dutyRate),
    };
  });
}

function normalizeServiceCategories(value: unknown): ServiceCategoryLine[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const raw = asRecord(item);
    return {
      id: asString(raw.id, newLineId()),
      categoryName: asString(raw.categoryName),
      rate: asString(raw.rate),
      abatement: asString(raw.abatement),
    };
  });
}

export function normalizePersonResponsible(value: unknown): PersonResponsible {
  const raw = asRecord(value);
  return {
    name: asString(raw.name),
    fathersName: asString(raw.fathersName),
    designation: asString(raw.designation),
    pan: asString(raw.pan).toUpperCase(),
    flatNo: asString(raw.flatNo),
    premises: asString(raw.premises),
    street: asString(raw.street),
    area: asString(raw.area),
    city: asString(raw.city),
    state: asString(raw.state),
    pin: asString(raw.pin),
    mobile: asString(raw.mobile),
    email: asString(raw.email),
    stdCode: asString(raw.stdCode),
    phone: asString(raw.phone),
  };
}

export function normalizeGstRateDetails(value: unknown): GstRateDetails {
  const raw = asRecord(value);
  return {
    reverseChargeApplicable: asYesNo(raw.reverseChargeApplicable),
    lutBondApplicable: asYesNo(raw.lutBondApplicable),
    eCommerceOperator: asYesNo(raw.eCommerceOperator),
    rates: normalizeTaxRateLines(raw.rates),
  };
}

export function normalizeCompanyFeatures(value: unknown): CompanyFeatures {
  const raw = asRecord(value);
  const d = DEFAULT_COMPANY_FEATURES;
  const keys = Object.keys(d) as Array<keyof CompanyFeatures>;
  const out = { ...d };
  for (const key of keys) {
    out[key] = asYesNo(raw[key], d[key]);
  }
  return out;
}

export function normalizeTdsDetails(value: unknown): TdsDetails {
  const raw = asRecord(value);
  return {
    tanRegistrationNumber: asString(raw.tanRegistrationNumber),
    tan: asString(raw.tan).toUpperCase(),
    deductorType: asString(raw.deductorType, DEFAULT_TDS_DETAILS.deductorType),
    deductorBranch: asString(raw.deductorBranch),
    personResponsibleEnabled: asYesNo(raw.personResponsibleEnabled),
    personResponsible: normalizePersonResponsible(raw.personResponsible),
    ignoreItExemptionLimit: asYesNo(raw.ignoreItExemptionLimit),
    activateForStockItems: asYesNo(raw.activateForStockItems),
  };
}

export function normalizeTcsDetails(value: unknown): TcsDetails {
  const raw = asRecord(value);
  return {
    tanRegistrationNumber: asString(raw.tanRegistrationNumber),
    tan: asString(raw.tan).toUpperCase(),
    collectorType: asString(raw.collectorType, DEFAULT_TCS_DETAILS.collectorType),
    collectorBranch: asString(raw.collectorBranch),
    personResponsibleEnabled: asYesNo(raw.personResponsibleEnabled),
    personResponsible: normalizePersonResponsible(raw.personResponsible),
    ignoreItExemptionLimit: asYesNo(raw.ignoreItExemptionLimit),
  };
}

export function normalizeVatDetails(value: unknown): VatDetails {
  const raw = asRecord(value);
  return {
    state: asString(raw.state),
    tin: asString(raw.tin),
    interstateSalesTaxNumber: asString(raw.interstateSalesTaxNumber),
    setAlterTaxRateDetails: asYesNo(raw.setAlterTaxRateDetails),
    defineVatCommodityAsMasters: asYesNo(raw.defineVatCommodityAsMasters),
    taxRates: normalizeCommodityLines(raw.taxRates),
    commoditiesAsMasters: normalizeCommodityLines(raw.commoditiesAsMasters),
    deactivateFrom: asNullableString(raw.deactivateFrom),
  };
}

export function normalizeExciseDetails(value: unknown): ExciseDetails {
  const raw = asRecord(value);
  return {
    unitName: asString(raw.unitName),
    address: asString(raw.address),
    state: asString(raw.state),
    pincode: asString(raw.pincode),
    telephone: asString(raw.telephone),
    registrationType: asString(raw.registrationType),
    eccNumber: asString(raw.eccNumber),
    setAlterTariffDetails: asYesNo(raw.setAlterTariffDetails),
    defineTariffAsMasters: asYesNo(raw.defineTariffAsMasters),
    tariffs: normalizeExciseTariffs(raw.tariffs),
    tariffsAsMasters: normalizeExciseTariffs(raw.tariffsAsMasters),
    deactivateFrom: asNullableString(raw.deactivateFrom),
  };
}

export function normalizeServiceTaxDetails(value: unknown): ServiceTaxDetails {
  const raw = asRecord(value);
  return {
    registrationNumber: asString(raw.registrationNumber),
    organisationType: asString(raw.organisationType),
    setAlterServiceTaxDetails: asYesNo(raw.setAlterServiceTaxDetails),
    defineCategoryAsMasters: asYesNo(raw.defineCategoryAsMasters),
    reverseChargeApplicable: asYesNo(raw.reverseChargeApplicable),
    categories: normalizeServiceCategories(raw.categories),
    categoriesAsMasters: normalizeServiceCategories(raw.categoriesAsMasters),
    reverseChargeCategories: normalizeServiceCategories(raw.reverseChargeCategories),
    deactivateFrom: asNullableString(raw.deactivateFrom),
  };
}

/** Whether a statutory block has meaningful data (Tally “Value exists”). */
export function hasValueExists(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "number") return true;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some((v) => hasValueExists(v));
  }
  return false;
}
