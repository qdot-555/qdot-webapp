import { VerifiedCompanyIdentity } from "@/lib/identity/types";
import { gstinChecksumOk } from "@/lib/gstin";

const SETU_DEFAULT_BASE_URL = "https://dg-sandbox.setu.co";
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z][0-9A-Z]$/;

export class SetuGstConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SetuGstConfigError";
  }
}

export class SetuGstVerificationError extends Error {
  readonly providerMessage: string | null;

  constructor(message: string, providerMessage: string | null = null) {
    super(message);
    this.name = "SetuGstVerificationError";
    this.providerMessage = providerMessage;
  }
}

type SetuGstConfig = {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  productInstanceId: string;
  reason: string | null;
};

type SetuGstAddressBlock = {
  buildingName?: string | null;
  buildingNumber?: string | null;
  city?: string | null;
  district?: string | null;
  floorNo?: string | null;
  latitude?: string | null;
  location?: string | null;
  longitude?: string | null;
  naturePlaceOfBusiness?: string | null;
  pinCode?: string | null;
  stateCode?: string | null;
  street?: string | null;
};

type SetuGstSuccessData = {
  address?: {
    additional?: SetuGstAddressBlock[] | null;
    principle?: SetuGstAddressBlock | null;
  } | null;
  company?: {
    constitutionOfBusiness?: string | null;
    name?: string | null;
    natureOfBusinessActivity?: string | null;
    state?: string | null;
    status?: string | null;
    taxPayerType?: string | null;
    tradeName?: string | null;
    type?: string | null;
  } | null;
  gst?: {
    dateOfCancellation?: string | null;
    id?: string | null;
    lastUpdatedDate?: string | null;
    registrationDate?: string | null;
  } | null;
  jurisdiction?: {
    centre?: string | null;
    centreCode?: string | null;
    state?: string | null;
    stateCode?: string | null;
  } | null;
};

type SetuGstResponse = {
  verification?: string;
  requestId?: string;
  message?: string;
  data?: SetuGstSuccessData | null;
  traceId?: string;
  error?: { code?: string; message?: string } | string;
};

function readEnvString(name: string): string | null {
  const raw = process.env[name];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readConfig(): SetuGstConfig {
  const baseUrl = readEnvString("SETU_VERIFY_BASE_URL") ?? SETU_DEFAULT_BASE_URL;
  const clientId = readEnvString("SETU_GST_CLIENT_ID");
  const clientSecret = readEnvString("SETU_GST_CLIENT_SECRET");
  const productInstanceId = readEnvString("SETU_GST_PRODUCT_INSTANCE_ID");
  const reason = readEnvString("SETU_GST_VERIFY_REASON");

  const missing: string[] = [];
  if (!clientId) missing.push("SETU_GST_CLIENT_ID");
  if (!clientSecret) missing.push("SETU_GST_CLIENT_SECRET");
  if (!productInstanceId) missing.push("SETU_GST_PRODUCT_INSTANCE_ID");

  if (missing.length > 0) {
    throw new SetuGstConfigError(
      `Setu GST verification is not configured. Missing env vars: ${missing.join(", ")}.`
    );
  }

  return {
    baseUrl: baseUrl.replace(/\/$/, ""),
    clientId: clientId!,
    clientSecret: clientSecret!,
    productInstanceId: productInstanceId!,
    reason,
  };
}

export function normalizeGstin(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidGstin(value: string): boolean {
  const gstin = normalizeGstin(value);
  return GSTIN_REGEX.test(gstin) && gstinChecksumOk(gstin);
}

function extractProviderErrorMessage(
  payload: SetuGstResponse | null
): string | null {
  if (!payload) return null;
  if (typeof payload.error === "string") return payload.error;
  if (payload.error && typeof payload.error === "object") {
    return payload.error.message ?? payload.error.code ?? null;
  }
  return payload.message && payload.message.trim().length > 0
    ? payload.message
    : null;
}

function flattenPrincipalAddress(
  address: SetuGstAddressBlock | null | undefined
): string | null {
  if (!address) return null;
  const parts = [
    address.buildingNumber,
    address.buildingName,
    address.floorNo,
    address.street,
    address.location,
    address.city,
    address.district,
    address.stateCode,
    address.pinCode,
  ]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter((part) => part.length > 0);
  return parts.length > 0 ? parts.join(", ") : null;
}

function buildVerifiedCompanyIdentity(
  payload: SetuGstResponse,
  gstin: string
): VerifiedCompanyIdentity {
  const data = payload.data ?? {};
  const company = data.company ?? {};
  const gst = data.gst ?? {};
  const jurisdiction = data.jurisdiction ?? {};
  const principal = data.address?.principle ?? null;
  const principalAddress = flattenPrincipalAddress(principal);

  return {
    provider: "setu",
    reference: payload.requestId ?? gst.id ?? null,
    verifiedName: company.name ? company.name.trim() : null,
    verifiedTradeName: company.tradeName ? company.tradeName.trim() : null,
    verifiedAddress: principalAddress,
    gstin,
    documentType: "GSTIN",
    metadata: {
      provider: "setu",
      tradeName: company.tradeName ?? null,
      constitutionOfBusiness: company.constitutionOfBusiness ?? null,
      taxPayerType: company.taxPayerType ?? null,
      companyStatus: company.status ?? null,
      natureOfBusinessActivity: company.natureOfBusinessActivity ?? null,
      companyType: company.type ?? null,
      companyState: company.state ?? null,
      registrationDate: gst.registrationDate ?? null,
      dateOfCancellation: gst.dateOfCancellation ?? null,
      lastUpdatedDate: gst.lastUpdatedDate ?? null,
      jurisdictionCentre: jurisdiction.centre ?? null,
      jurisdictionCentreCode: jurisdiction.centreCode ?? null,
      jurisdictionState: jurisdiction.state ?? null,
      jurisdictionStateCode: jurisdiction.stateCode ?? null,
      principalAddress,
      requestId: payload.requestId ?? null,
      traceId: payload.traceId ?? null,
      providerMessage: payload.message ?? null,
    },
  };
}

/**
 * Calls Setu's GST verification endpoint and returns a normalized
 * VerifiedCompanyIdentity.  Throws SetuGstConfigError for missing configuration
 * and SetuGstVerificationError for any provider-reported failure or network
 * error.
 */
export async function verifyGstWithSetu(params: {
  gstin: string;
}): Promise<VerifiedCompanyIdentity> {
  const normalizedGstin = normalizeGstin(params.gstin);
  if (!isValidGstin(normalizedGstin)) {
    throw new SetuGstVerificationError(
      "Please provide a valid 15-character GSTIN before verifying."
    );
  }

  const config = readConfig();

  const body: Record<string, unknown> = { gstin: normalizedGstin };
  if (config.reason) body.reason = config.reason;

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/api/verify/gst`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-client-id": config.clientId,
        "x-client-secret": config.clientSecret,
        "x-product-instance-id": config.productInstanceId,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch (error) {
    throw new SetuGstVerificationError(
      `Could not reach Setu GST verification service: ${
        error instanceof Error ? error.message : "network error"
      }`
    );
  }

  let payload: SetuGstResponse | null = null;
  try {
    payload = (await response.json()) as SetuGstResponse;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const providerMessage = extractProviderErrorMessage(payload);
    throw new SetuGstVerificationError(
      providerMessage ??
        `Setu GST verification failed with status ${response.status}.`,
      providerMessage
    );
  }

  const verification = (payload?.verification ?? "").toString().toLowerCase();
  if (!payload || verification !== "success") {
    const providerMessage = extractProviderErrorMessage(payload);
    throw new SetuGstVerificationError(
      providerMessage ?? "Setu could not verify this GSTIN.",
      providerMessage
    );
  }

  return buildVerifiedCompanyIdentity(payload, normalizedGstin);
}
