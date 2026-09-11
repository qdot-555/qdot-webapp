import { describe, expect, it } from "vitest";

import {
  formatServiceDuration,
  hasServiceDetails,
  isService,
  SERVICE_LOCATIONS,
  serviceDurationLabel,
  serviceIncludesList,
  serviceLocationLabel,
} from "@/app/catalogue/products-and-services/service-details";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

/** A service with nothing filled in, so each test adds only the field it is about. */
function service(overrides: Partial<GoodsServiceRecord> = {}): GoodsServiceRecord {
  return {
    id: "id-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    type: "service",
    item: "AC service",
    media: [],
    ...overrides,
  } as GoodsServiceRecord;
}

describe("formatServiceDuration", () => {
  it("says minutes under the hour", () => {
    expect(formatServiceDuration("45")).toBe("45 min");
    expect(formatServiceDuration("1")).toBe("1 min");
  });

  it("says whole hours without a stray zero", () => {
    expect(formatServiceDuration("60")).toBe("1 hr");
    expect(formatServiceDuration("120")).toBe("2 hr");
  });

  it("says both parts when there is a remainder", () => {
    expect(formatServiceDuration("90")).toBe("1 hr 30 min");
    expect(formatServiceDuration("155")).toBe("2 hr 35 min");
  });

  it("says nothing rather than guessing", () => {
    // A blank field means the seller did not answer, and "0 min" would read as a
    // service that takes no time at all.
    expect(formatServiceDuration("")).toBeNull();
    expect(formatServiceDuration(undefined)).toBeNull();
    expect(formatServiceDuration("0")).toBeNull();
    // Junk can only come from a record saved by hand or by an older build.
    expect(formatServiceDuration("about an hour")).toBeNull();
    expect(formatServiceDuration("45.5")).toBeNull();
    expect(formatServiceDuration("-30")).toBeNull();
  });
});

describe("serviceDurationLabel", () => {
  it("says how long a service takes", () => {
    expect(serviceDurationLabel(service({ serviceDuration: "90" }))).toBe("1 hr 30 min");
  });

  it("says nothing on a product that kept an answer from being a service", () => {
    // Switching the type back in the form leaves the service fields on the
    // record. A product has no duration, so none is shown for one.
    expect(
      serviceDurationLabel(service({ type: "product", serviceDuration: "90" }))
    ).toBeNull();
  });

  it("says nothing when the seller left it blank", () => {
    expect(serviceDurationLabel(service())).toBeNull();
    expect(serviceDurationLabel(service({ serviceDuration: "" }))).toBeNull();
  });
});

describe("serviceIncludesList", () => {
  it("reads one line as one entry", () => {
    expect(serviceIncludesList("Deep clean\nGas top-up")).toEqual([
      "Deep clean",
      "Gas top-up",
    ]);
  });

  it("drops the bullet a seller types out of habit", () => {
    expect(serviceIncludesList("- Deep clean\n• Gas top-up\n* Tools brought")).toEqual([
      "Deep clean",
      "Gas top-up",
      "Tools brought",
    ]);
  });

  it("drops blank lines, so a stray return is not an empty bullet", () => {
    expect(serviceIncludesList("Deep clean\n\n   \nGas top-up\n")).toEqual([
      "Deep clean",
      "Gas top-up",
    ]);
  });

  it("is empty for nothing at all", () => {
    expect(serviceIncludesList("")).toEqual([]);
    expect(serviceIncludesList(undefined)).toEqual([]);
    expect(serviceIncludesList("\n\n")).toEqual([]);
  });
});

describe("serviceLocationLabel", () => {
  it("says whose place it is from the reader's side", () => {
    const record = service({ serviceLocation: "at-customer" });

    expect(serviceLocationLabel(record, "buyer")).toBe("At your place");
    expect(serviceLocationLabel(record, "seller")).toBe("At the customer's place");
  });

  it("reads for the buyer unless asked otherwise", () => {
    expect(serviceLocationLabel(service({ serviceLocation: "at-provider" }))).toBe(
      "At the seller's place"
    );
  });

  it("says the same thing to both sides when the place is nobody's", () => {
    const record = service({ serviceLocation: "remote" });

    expect(serviceLocationLabel(record, "buyer")).toBe("Online");
    expect(serviceLocationLabel(record, "seller")).toBe("Online");
  });

  it("says nothing for a product, which is not delivered by anyone visiting", () => {
    expect(
      serviceLocationLabel(service({ type: "product", serviceLocation: "at-customer" }))
    ).toBeNull();
  });

  it("says nothing when the field is missing or unrecognised", () => {
    // Records saved before the field existed have no value at all.
    expect(serviceLocationLabel(service())).toBeNull();
    expect(
      serviceLocationLabel(
        service({ serviceLocation: "somewhere" as never })
      )
    ).toBeNull();
  });

  it("offers a label for every choice the form can set", () => {
    for (const option of SERVICE_LOCATIONS) {
      const record = service({ serviceLocation: option.value });
      expect(serviceLocationLabel(record, "buyer")).toBe(option.buyerLabel);
      expect(serviceLocationLabel(record, "seller")).toBe(option.sellerLabel);
    }
  });
});

describe("isService", () => {
  it("is true only for a service", () => {
    expect(isService(service())).toBe(true);
    expect(isService(service({ type: "product" }))).toBe(false);
  });
});

describe("hasServiceDetails", () => {
  it("is false for a service the seller has not described", () => {
    expect(hasServiceDetails(service())).toBe(false);
    // Blank and whitespace-only are the same thing: nothing was said.
    expect(
      hasServiceDetails(
        service({
          serviceDuration: "",
          serviceIncludes: "",
          serviceArea: "   ",
          serviceAvailability: " ",
          serviceCancellation: "\n",
        })
      )
    ).toBe(false);
  });

  it("is true as soon as any one field is answered", () => {
    expect(hasServiceDetails(service({ serviceDuration: "60" }))).toBe(true);
    expect(hasServiceDetails(service({ serviceLocation: "remote" }))).toBe(true);
    expect(hasServiceDetails(service({ serviceIncludes: "Deep clean" }))).toBe(true);
    expect(hasServiceDetails(service({ serviceArea: "Jayanagar" }))).toBe(true);
    expect(hasServiceDetails(service({ serviceAvailability: "Mon–Sat" }))).toBe(true);
    expect(hasServiceDetails(service({ serviceCancellation: "Free to cancel" }))).toBe(
      true
    );
  });

  it("is false for a product, whatever is stored on it", () => {
    // A product could carry these fields from having once been saved as a
    // service. None of it belongs on a product's listing.
    expect(
      hasServiceDetails(
        service({ type: "product", serviceDuration: "60", serviceArea: "Jayanagar" })
      )
    ).toBe(false);
  });
});
