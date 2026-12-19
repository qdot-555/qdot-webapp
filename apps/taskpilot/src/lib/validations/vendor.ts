import { z } from "zod";
import { GSTIN_CHECKSUM_MESSAGE, gstinChecksumOkOrEmpty } from "@/lib/gstin";

const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z][0-9A-Z]$/;
const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export const createVendorSchema = z.object({
  name: z.string().min(1, "Vendor name is required").max(200),
  contactPerson: z.string().max(200).optional().nullable().or(z.literal("")),
  email: z
    .string()
    .email("Invalid email address")
    .max(100)
    .optional()
    .nullable()
    .or(z.literal("")),
  phoneNumber: z.string().max(50).optional().nullable().or(z.literal("")),
  address: z.string().max(500).optional().nullable().or(z.literal("")),
  gstin: z
    .string()
    .max(15)
    .refine(
      (val) => !val || val === "" || gstinRegex.test(val.toUpperCase()),
      { message: "Invalid GSTIN format" }
    )
    .refine((val) => gstinChecksumOkOrEmpty(val, gstinRegex), { message: GSTIN_CHECKSUM_MESSAGE })
    .optional()
    .nullable()
    .or(z.literal("")),
  pan: z
    .string()
    .max(10)
    .refine(
      (val) => !val || val === "" || panRegex.test(val.toUpperCase()),
      { message: "Invalid PAN format" }
    )
    .optional()
    .nullable()
    .or(z.literal("")),
  paymentTerms: z.string().max(200).optional().nullable().or(z.literal("")),
  servicesProvided: z.string().max(500).optional().nullable().or(z.literal("")),
});

export const patchVendorSchema = createVendorSchema.partial();

export type CreateVendorFormValues = z.infer<typeof createVendorSchema>;
export type PatchVendorFormValues = z.infer<typeof patchVendorSchema>;
