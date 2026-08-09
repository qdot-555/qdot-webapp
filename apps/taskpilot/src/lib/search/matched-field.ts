import { normalizeIdentifier, normalizePhone } from "./normalize";

type FieldSpec = {
  label: string;
  value: string | null | undefined;
  normalize?: "identifier" | "phone";
};

function fieldMatches(query: string, spec: FieldSpec): boolean {
  const raw = spec.value?.trim();
  if (!raw) return false;

  const q = query.toLowerCase();
  if (raw.toLowerCase().includes(q)) return true;

  if (spec.normalize === "phone") {
    const nq = normalizePhone(query);
    const nv = normalizePhone(raw);
    return nq.length >= 3 && nv.includes(nq);
  }

  if (spec.normalize === "identifier") {
    const nq = normalizeIdentifier(query);
    const nv = normalizeIdentifier(raw);
    return nq.length >= 3 && nv.includes(nq);
  }

  return false;
}

export function detectMatchedField(query: string, fields: FieldSpec[]): string {
  for (const field of fields) {
    if (fieldMatches(query, field)) return field.label;
  }
  return fields[0]?.label ?? "Name";
}
