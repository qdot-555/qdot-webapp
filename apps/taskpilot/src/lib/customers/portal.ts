import { and, eq, isNull } from "drizzle-orm";
import { customers } from "@/db/schema";

/** Portal access: linked user and not removed from the account. */
export function portalCustomerForUser(userId: string) {
  return and(eq(customers.userId, userId), isNull(customers.removedAt));
}
