import { NextRequest, NextResponse } from "next/server";
import { rateLimitPerIp } from "@/lib/ratelimit";

export const config = {
  matcher: ["/login", "/api/:path*", "/logout"],
};

export async function middleware(req: NextRequest) {
  const devMode = process.env.DEV_MODE === "true";
  const upstashConfigured =
    !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN;

  // Bypass rate limiting in dev or when Upstash env is not configured
  if (devMode || !upstashConfigured) {
    return NextResponse.next({
      headers: { "X-RateLimit-Skipped": "true" },
    });
  }

  // Extract client IP robustly
  const xff = req.headers.get("x-forwarded-for");
  const ip =
    xff?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-real-ip") ||
    // In dev, hostname might be localhost; use loopback to keep a stable key
    (req.nextUrl.hostname === "localhost" ? "127.0.0.1" : req.nextUrl.hostname) ||
    "127.0.0.1";

  try {
    const { success, limit, remaining, reset } = await rateLimitPerIp.limit(ip);

    if (!success) {
      return new NextResponse("Too Many Requests", {
        status: 429,
        headers: {
          "X-RateLimit-Limit": limit.toString(),
          "X-RateLimit-Remaining": remaining.toString(),
          "X-RateLimit-Reset": reset.toString(),
        },
      });
    }

    return NextResponse.next({
      headers: {
        "X-RateLimit-Limit": limit.toString(),
        "X-RateLimit-Remaining": remaining.toString(),
      },
    });
  } catch (err) {
    // Never break requests due to rate limit infra issues
    return NextResponse.next({
      headers: { "X-RateLimit-Error": "true" },
    });
  }
}

