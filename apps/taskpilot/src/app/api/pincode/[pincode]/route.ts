import { NextResponse } from "next/server";
import { fetchIndianPinCode } from "@/lib/location/pincode";

const PIN_RE = /^\d{6}$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ pincode: string }> }
) {
  const { pincode } = await context.params;

  if (!PIN_RE.test(pincode)) {
    return NextResponse.json({ error: "Invalid PIN code" }, { status: 400 });
  }

  try {
    const result = await fetchIndianPinCode(pincode);

    if (!result) {
      return NextResponse.json({ error: "PIN code not found" }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("[pincode] lookup failed:", error);
    return NextResponse.json({ error: "Lookup failed" }, { status: 502 });
  }
}
