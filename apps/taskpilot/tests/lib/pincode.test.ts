import { describe, expect, it } from "vitest";
import {
  parsePostalPinCodeResponse,
  parseVercelPincodeResponse,
} from "@/lib/location/pincode";

describe("parseVercelPincodeResponse", () => {
  it("parses Karnataka pin 560016", () => {
    const result = parseVercelPincodeResponse({
      message: "ok",
      data: [
        {
          pincode: "560016",
          office: "Doorvaninagar S.O",
          district: "BENGALURU URBAN",
          state: "KARNATAKA",
        },
        {
          pincode: "560016",
          office: "Ramamurthy Nagar S.O",
          district: "BENGALURU URBAN",
          state: "KARNATAKA",
        },
      ],
    });

    expect(result).toEqual({
      state: "Karnataka",
      city: "Bengaluru Urban",
      areas: ["Doorvaninagar", "Ramamurthy Nagar"],
    });
  });
});

describe("parsePostalPinCodeResponse", () => {
  it("parses legacy array-wrapped response", () => {
    const result = parsePostalPinCodeResponse([
      {
        Status: "Success",
        PostOffice: [
          {
            State: "Karnataka",
            District: "Bangalore",
            Name: "Doorvaninagar",
          },
        ],
      },
    ]);

    expect(result?.state).toBe("Karnataka");
    expect(result?.city).toBe("Bangalore");
  });

  it("parses a successful object response", () => {
    const result = parsePostalPinCodeResponse({
      Status: "Success",
      PostOffice: [
        {
          State: "Maharashtra",
          District: "Mumbai",
          Name: "Fort",
        },
      ],
    });

    expect(result).toEqual({
      state: "Maharashtra",
      city: "Mumbai",
      areas: ["Fort"],
    });
  });

  it("returns null when lookup fails", () => {
    expect(parsePostalPinCodeResponse({ Status: "Error", PostOffice: [] })).toBeNull();
    expect(parsePostalPinCodeResponse([{ Status: "Success", PostOffice: [] }])).toBeNull();
  });
});
