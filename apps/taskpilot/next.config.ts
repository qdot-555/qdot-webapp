import type { NextConfig } from "next";

function supabaseHostname(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

const supabaseHost = supabaseHostname();

const nextConfig: NextConfig = {
  transpilePackages: ["@taskpilot/notification-sdk"],
  // Headless Chrome for invoice PDFs: loaded at run time, and its compressed
  // binary shipped with the route that uses it (packages are hoisted to the root).
  serverExternalPackages: ["puppeteer-core", "@sparticuz/chromium"],
  outputFileTracingIncludes: {
    "/api/billing/documents/[id]/pdf": [
      "./node_modules/@sparticuz/chromium/bin/**",
      "../../node_modules/@sparticuz/chromium/bin/**",
    ],
  },
  images: {
    remotePatterns: [
      // Google OAuth profile photos (user_metadata.picture / avatar_url)
      {
        protocol: "https",
        hostname: "*.googleusercontent.com",
        pathname: "/**",
      },
      // Microsoft OAuth profile photos
      {
        protocol: "https",
        hostname: "graph.microsoft.com",
        pathname: "/**",
      },
      // Supabase Storage (profile-media avatars / banners)
      ...(supabaseHost
        ? [
            {
              protocol: "https" as const,
              hostname: supabaseHost,
              pathname: "/storage/v1/object/public/**",
            },
          ]
        : []),
    ],
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
