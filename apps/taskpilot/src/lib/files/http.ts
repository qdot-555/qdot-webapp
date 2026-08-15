import { NextResponse } from "next/server";
import { ZodError } from "zod";

const UUID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_RE.test(value));
}

/** Safe JSON error for File Explorer routes — never leak internals. */
export function filesApiError(route: string, e: unknown) {
  console.error(`[${route}]`, e);
  if (e instanceof ZodError) {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }
  return NextResponse.json({ ok: false, error: "Internal error" }, { status: 500 });
}
