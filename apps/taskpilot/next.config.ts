import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
    ],
  },
};

export default nextConfig;
