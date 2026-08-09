import type { CustomerData } from "@/lib/validations";

export type CustomerLite = {
  id: string;
  customerName: string;
  email: string;
  phoneNumber: string;
  companyName: string | null;
  gstin: string | null;
};

export function toCustomerLite(customer: Pick<
  CustomerData,
  "id" | "customerName" | "email" | "phoneNumber" | "companyName" | "gstin"
>): CustomerLite {
  return {
    id: customer.id,
    customerName: customer.customerName,
    email: customer.email,
    phoneNumber: customer.phoneNumber,
    companyName: customer.companyName ?? null,
    gstin: customer.gstin ?? null,
  };
}

export function sortCustomersByName(customers: CustomerLite[]): CustomerLite[] {
  return [...customers].sort((a, b) =>
    a.customerName.localeCompare(b.customerName, undefined, { sensitivity: "base" })
  );
}

export function filterCustomers(customers: CustomerLite[], query: string): CustomerLite[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return customers;

  return customers.filter((customer) => {
    const fields = [
      customer.customerName,
      customer.email,
      customer.phoneNumber,
      customer.companyName,
      customer.gstin,
    ];
    return fields.some((field) => field?.toLowerCase().includes(normalized));
  });
}
