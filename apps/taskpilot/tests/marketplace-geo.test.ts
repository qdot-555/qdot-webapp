// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  currentPosition,
  locateAddress,
  lookupPincode,
  reverseGeocode,
  type FetchLike,
} from "@/app/marketplace/shop/checkout/geo";

/**
 * A stubbed `fetch` that answers by URL, so a test can say what each service
 * returned without any network involved.
 */
function fetcher(
  answers: Record<string, { ok?: boolean; body?: unknown; throws?: boolean }>
) {
  const calls: string[] = [];
  const impl: FetchLike = async (input) => {
    calls.push(input);
    const key = Object.keys(answers).find((part) => input.includes(part));
    const answer = key ? answers[key] : undefined;
    if (!answer) throw new Error(`unexpected request: ${input}`);
    if (answer.throws) throw new Error("network down");
    return {
      ok: answer.ok ?? true,
      json: async () => answer.body,
    };
  };
  return { impl, calls };
}

/** India Post's shape: one array, one entry, one PostOffice list. */
function postOffices(offices: Record<string, string>[]) {
  return [{ Message: "ok", PostOffice: offices }];
}

const BENGALURU = postOffices([
  { Name: "Bangalore GPO", District: "Bengaluru", State: "Karnataka" },
  { Name: "Vidhana Soudha", District: "Bengaluru", State: "Karnataka" },
  { Name: "Bangalore GPO", District: "Bengaluru", State: "Karnataka" },
]);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lookupPincode", () => {
  it("turns six digits into a city, a state and the localities inside it", async () => {
    const { impl, calls } = fetcher({ "api.postalpincode.in": { body: BENGALURU } });

    expect(await lookupPincode("560001", impl)).toEqual({
      pincode: "560001",
      city: "Bengaluru",
      state: "Karnataka",
      // Sorted and de-duplicated: a PIN often lists the same office twice.
      areas: ["Bangalore GPO", "Vidhana Soudha"],
    });
    expect(calls[0]).toContain("/pincode/560001");
  });

  it("does not go to the network for something that cannot be a PIN code", async () => {
    const { impl, calls } = fetcher({});
    for (const pin of ["", "56000", "0560001", "abcdef"]) {
      expect(await lookupPincode(pin, impl)).toBeNull();
    }
    expect(calls).toEqual([]);
  });

  it("gives up quietly when the service has no answer", async () => {
    const empty = fetcher({ "api.postalpincode.in": { body: postOffices([]) } });
    expect(await lookupPincode("560001", empty.impl)).toBeNull();

    const nulled = fetcher({
      "api.postalpincode.in": { body: [{ Message: "No records found" }] },
    });
    expect(await lookupPincode("560001", nulled.impl)).toBeNull();
  });

  it("gives up quietly when the service is down, rather than throwing", async () => {
    const failed = fetcher({ "api.postalpincode.in": { ok: false } });
    expect(await lookupPincode("560001", failed.impl)).toBeNull();

    const offline = fetcher({ "api.postalpincode.in": { throws: true } });
    expect(await lookupPincode("560001", offline.impl)).toBeNull();
  });

  it("falls back to the division when a PIN has no district on it", async () => {
    const { impl } = fetcher({
      "api.postalpincode.in": {
        body: postOffices([
          { Name: "Head Office", Division: "Mysuru", State: "Karnataka" },
        ]),
      },
    });
    expect((await lookupPincode("570001", impl))?.city).toBe("Mysuru");
  });
});

describe("reverseGeocode", () => {
  const coords = { latitude: 12.9716, longitude: 77.5946 };

  it("reads a street address out of what the map knows", async () => {
    const { impl, calls } = fetcher({
      "nominatim.openstreetmap.org": {
        body: {
          address: {
            road: "MG Road",
            suburb: "Shivaji Nagar",
            city: "Bengaluru",
            state: "Karnataka",
            postcode: "560001",
            amenity: "Cauvery Emporium",
          },
        },
      },
    });

    expect(await reverseGeocode(coords, impl)).toEqual({
      line2: "MG Road, Shivaji Nagar",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      landmark: "Cauvery Emporium",
    });
    expect(calls[0]).toContain("lat=12.9716");
    expect(calls[0]).toContain("lon=77.5946");
  });

  it("fills only what came back, so nothing typed is overwritten by a blank", async () => {
    const { impl } = fetcher({
      "nominatim.openstreetmap.org": {
        body: { address: { village: "Hesaraghatta", state: "Karnataka" } },
      },
    });

    expect(await reverseGeocode(coords, impl)).toEqual({
      city: "Hesaraghatta",
      state: "Karnataka",
    });
  });

  it("ignores a postcode that is not an Indian PIN code", async () => {
    const { impl } = fetcher({
      "nominatim.openstreetmap.org": {
        body: { address: { city: "Colombo", postcode: "00100" } },
      },
    });

    const found = await reverseGeocode(coords, impl);
    expect(found?.pincode).toBeUndefined();
    expect(found?.city).toBe("Colombo");
  });

  it("returns null when the map knows nothing about the spot", async () => {
    const { impl } = fetcher({ "nominatim.openstreetmap.org": { body: {} } });
    expect(await reverseGeocode(coords, impl)).toBeNull();
  });

  it("returns null rather than throwing when the service is unreachable", async () => {
    const { impl } = fetcher({ "nominatim.openstreetmap.org": { throws: true } });
    expect(await reverseGeocode(coords, impl)).toBeNull();
  });
});

/** Stand in for the browser's own geolocation, which jsdom does not have. */
function stubGeolocation(
  behaviour:
    | { coords: { latitude: number; longitude: number } }
    | { error: { code: number } }
) {
  const codes = { PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
  vi.stubGlobal("navigator", {
    geolocation: {
      getCurrentPosition: (
        onOk: (position: { coords: { latitude: number; longitude: number } }) => void,
        onFail: (error: { code: number } & typeof codes) => void
      ) => {
        if ("coords" in behaviour) onOk({ coords: behaviour.coords });
        else onFail({ ...behaviour.error, ...codes });
      },
    },
  });
}

describe("currentPosition", () => {
  it("hands back where the browser says the device is", async () => {
    stubGeolocation({ coords: { latitude: 12.97, longitude: 77.59 } });
    await expect(currentPosition()).resolves.toEqual({
      latitude: 12.97,
      longitude: 77.59,
    });
  });

  it("says what a buyer can do about it when they blocked the prompt", async () => {
    stubGeolocation({ error: { code: 1 } });
    await expect(currentPosition()).rejects.toThrow(/blocked/i);
  });

  it("says so plainly when finding them took too long", async () => {
    stubGeolocation({ error: { code: 3 } });
    await expect(currentPosition()).rejects.toThrow(/too long/i);
  });

  it("says so when the browser cannot share a location at all", async () => {
    vi.stubGlobal("navigator", {});
    await expect(currentPosition()).rejects.toThrow(/cannot share/i);
  });
});

describe("locateAddress", () => {
  it("lets India Post correct the city and state the map guessed", async () => {
    stubGeolocation({ coords: { latitude: 12.97, longitude: 77.59 } });
    const { impl } = fetcher({
      "nominatim.openstreetmap.org": {
        body: {
          address: {
            road: "MG Road",
            // The map's idea of the city; India Post's district wins.
            city: "Bangalore Urban",
            state: "KA",
            postcode: "560001",
          },
        },
      },
      "api.postalpincode.in": { body: BENGALURU },
    });

    expect(await locateAddress(impl)).toEqual({
      line2: "MG Road",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
    });
  });

  it("keeps the map's answer when there is no PIN code to check it against", async () => {
    stubGeolocation({ coords: { latitude: 12.97, longitude: 77.59 } });
    const { impl, calls } = fetcher({
      "nominatim.openstreetmap.org": {
        body: { address: { city: "Bengaluru", state: "Karnataka" } },
      },
    });

    expect(await locateAddress(impl)).toEqual({
      city: "Bengaluru",
      state: "Karnataka",
    });
    // No PIN, so no second lookup to make.
    expect(calls).toHaveLength(1);
  });

  it("returns nothing to fill in when the map has no answer", async () => {
    stubGeolocation({ coords: { latitude: 0, longitude: 0 } });
    const { impl } = fetcher({ "nominatim.openstreetmap.org": { body: {} } });
    expect(await locateAddress(impl)).toEqual({});
  });

  it("passes the browser's refusal on, since only the buyer can undo it", async () => {
    stubGeolocation({ error: { code: 1 } });
    const { impl } = fetcher({});
    await expect(locateAddress(impl)).rejects.toThrow(/blocked/i);
  });
});

describe("the hosts these lookups call", () => {
  /**
   * The env is read once when the module loads, so each of these needs its own
   * copy of it rather than the one imported at the top of this file.
   */
  async function reload() {
    vi.resetModules();
    return import("@/app/marketplace/shop/checkout/geo");
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("calls the configured hosts instead of the defaults", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTAL_PINCODE_API_URL", "https://pins.example/api");
    vi.stubEnv("NEXT_PUBLIC_REVERSE_GEOCODE_API_URL", "https://maps.example/reverse");
    const geo = await reload();

    const pins = fetcher({ "pins.example": { body: BENGALURU } });
    await geo.lookupPincode("560001", pins.impl);
    expect(pins.calls[0]).toBe("https://pins.example/api/560001");

    const maps = fetcher({ "maps.example": { body: {} } });
    await geo.reverseGeocode({ latitude: 12.97, longitude: 77.59 }, maps.impl);
    expect(maps.calls[0]).toContain("https://maps.example/reverse?format=jsonv2");
  });

  it("does not double the slash when a host is configured with one on the end", async () => {
    // A URL is nearly always pasted with its trailing slash, and "//560001" is a
    // 404 rather than a PIN code.
    vi.stubEnv("NEXT_PUBLIC_POSTAL_PINCODE_API_URL", "https://pins.example/api/");
    vi.stubEnv("NEXT_PUBLIC_REVERSE_GEOCODE_API_URL", "https://maps.example/reverse/");
    const geo = await reload();

    const pins = fetcher({ "pins.example": { body: BENGALURU } });
    await geo.lookupPincode("560001", pins.impl);
    expect(pins.calls[0]).toBe("https://pins.example/api/560001");

    const maps = fetcher({ "maps.example": { body: {} } });
    await geo.reverseGeocode({ latitude: 12.97, longitude: 77.59 }, maps.impl);
    expect(maps.calls[0]).toContain("https://maps.example/reverse?format=jsonv2");
  });
});
