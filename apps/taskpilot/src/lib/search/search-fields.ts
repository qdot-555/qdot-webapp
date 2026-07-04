import { normalizeIdentifier, normalizePhone } from "./normalize";

export function customerSearchFields(input: {
  phoneNumber?: string;
  companyPhone?: string | null;
  gstin?: string | null;
}) {
  const fields: {
    phoneDigits?: string | null;
    companyPhoneDigits?: string | null;
    gstinNormalized?: string | null;
  } = {};

  if (input.phoneNumber !== undefined) {
    fields.phoneDigits = normalizePhone(input.phoneNumber) || null;
  }
  if (input.companyPhone !== undefined) {
    fields.companyPhoneDigits = input.companyPhone
      ? normalizePhone(input.companyPhone) || null
      : null;
  }
  if (input.gstin !== undefined) {
    fields.gstinNormalized = input.gstin
      ? normalizeIdentifier(input.gstin) || null
      : null;
  }

  return fields;
}

export function profileSearchFields(input: {
  phoneNumber?: string | null;
  pan?: string | null;
}) {
  const fields: {
    phoneDigits?: string | null;
    panNormalized?: string | null;
  } = {};

  if (input.phoneNumber !== undefined) {
    fields.phoneDigits = input.phoneNumber
      ? normalizePhone(input.phoneNumber) || null
      : null;
  }
  if (input.pan !== undefined) {
    fields.panNormalized = input.pan ? normalizeIdentifier(input.pan) || null : null;
  }

  return fields;
}
