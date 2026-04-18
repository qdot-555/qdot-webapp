import { VerifiedIdentity } from "@/lib/identity/types";

const SETU_DEFAULT_BASE_URL = "https://dg-sandbox.setu.co";
const SETU_DEFAULT_REASON = "Reason for verifying PAN set by the developer";
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

export class SetuPanConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SetuPanConfigError";
  }
}

export class SetuPanVerificationError extends Error {
  readonly providerMessage: string | null;

  constructor(message: string, providerMessage: string | null = null) {
    super(message);
    this.name = "SetuPanVerificationError";
    this.providerMessage = providerMessage;
  }
}

type SetuPanConfig = {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  productInstanceId: string;
  reason: string;
};

type SetuPanSuccessData = {
  full_name?: string | null;
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
  category?: string | null;
  aadhaar_seeding_status?: string | null;
};

type SetuPanResponse = {
  verification?: string;
  id?: string;
  message?: string;
  data?: SetuPanSuccessData | null;
  traceId?: string;
  error?: { code?: string; message?: string } | string;
};

function readEnvString(name: string): string | null {
  const raw = process.env[name];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readConfig(): SetuPanConfig {
  const baseUrl = readEnvString("SETU_VERIFY_BASE_URL") ?? SETU_DEFAULT_BASE_URL;
  const clientId = readEnvString("SETU_CLIENT_ID");
  const clientSecret = readEnvString("SETU_CLIENT_SECRET");
  const productInstanceId = readEnvString("SETU_PRODUCT_INSTANCE_ID");
  const reason = readEnvString("SETU_PAN_VERIFY_REASON") ?? SETU_DEFAULT_REASON;

  const missing: string[] = [];
  if (!clientId) missing.push("SETU_CLIENT_ID");
  if (!clientSecret) missing.push("SETU_CLIENT_SECRET");
  if (!productInstanceId) missing.push("SETU_PRODUCT_INSTANCE_ID");

  if (missing.length > 0) {
    throw new SetuPanConfigError(
      `Setu PAN verification is not configured. Missing env vars: ${missing.join(", ")}.`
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

export function normalizePan(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidPan(value: string): boolean {
  return PAN_REGEX.test(normalizePan(value));
}

function extractProviderErrorMessage(
  payload: SetuPanResponse | null
): string | null {
  if (!payload) return null;
  if (typeof payload.error === "string") return payload.error;
  if (payload.error && typeof payload.error === "object") {
    return payload.error.message ?? payload.error.code ?? null;
  }
  return payload.message ?? null;
}

function buildVerifiedIdentity(
  payload: SetuPanResponse,
  pan: string
): VerifiedIdentity {
  const data = payload.data ?? {};
  const fullName =
    data.full_name ??
    [data.first_name, data.middle_name, data.last_name]
      .filter((part): part is string => Boolean(part && part.trim().length > 0))
      .join(" ") ??
    null;

  return {
    provider: "setu",
    reference: payload.id ?? null,
    verifiedName: fullName ? fullName.trim() : null,
    verifiedDob: null,
    verifiedGender: null,
    verifiedAddress: null,
    city: null,
    state: null,
    country: null,
    pinCode: null,
    pan,
    documentType: "PAN",
    metadata: {
      provider: "setu",
      firstName: data.first_name ?? null,
      middleName: data.middle_name ?? null,
      lastName: data.last_name ?? null,
      category: data.category ?? null,
      aadhaarSeedingStatus: data.aadhaar_seeding_status ?? null,
      verificationId: payload.id ?? null,
      traceId: payload.traceId ?? null,
      providerMessage: payload.message ?? null,
    },
  };
}

/**
 * Calls Setu's PAN verification endpoint and returns a normalized VerifiedIdentity.
 * Throws SetuPanConfigError for missing configuration and SetuPanVerificationError
 * for any provider-reported failure or network error.
 */
export async function verifyPanWithSetu(params: {
  pan: string;
  consent: "Y" | "N";
}): Promise<VerifiedIdentity> {
  if (params.consent !== "Y") {
    throw new SetuPanVerificationError(
      "PAN verification consent is required before contacting Setu."
    );
  }

  const normalizedPan = normalizePan(params.pan);
  if (!isValidPan(normalizedPan)) {
    throw new SetuPanVerificationError(
      "Please provide a valid PAN (format: ABCDE1234F) before verifying."
    );
  }

  const config = readConfig();

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/api/verify/pan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-client-id": config.clientId,
        "x-client-secret": config.clientSecret,
        "x-product-instance-id": config.productInstanceId,
      },
      body: JSON.stringify({
        pan: normalizedPan,
        consent: "Y",
        reason: config.reason,
      }),
      cache: "no-store",
    });
  } catch (error) {
    throw new SetuPanVerificationError(
      `Could not reach Setu PAN verification service: ${
        error instanceof Error ? error.message : "network error"
      }`
    );
  }

  let payload: SetuPanResponse | null = null;
  try {
    payload = (await response.json()) as SetuPanResponse;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const providerMessage = extractProviderErrorMessage(payload);
    throw new SetuPanVerificationError(
      providerMessage ??
        `Setu PAN verification failed with status ${response.status}.`,
      providerMessage
    );
  }

  if (!payload || payload.verification !== "SUCCESS") {
    const providerMessage = extractProviderErrorMessage(payload);
    throw new SetuPanVerificationError(
      providerMessage ?? "Setu could not verify this PAN.",
      providerMessage
    );
  }

  return buildVerifiedIdentity(payload, normalizedPan);
}
