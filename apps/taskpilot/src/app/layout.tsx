import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";

/**
 * Loaded from Google at request time. next/font downloads the files during
 * the build, and that download fails on the production builder.
 */
const FONT_STYLESHEET =
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap";

const fontVars = {
  "--font-inter": '"Inter", ui-sans-serif, system-ui, sans-serif',
  "--font-geist-mono": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  "--font-plus-jakarta": '"Plus Jakarta Sans", "Inter", ui-sans-serif, sans-serif',
} as CSSProperties;

export const metadata: Metadata = {
  title: process.env.APP_NAME || "TaskPilot",
  description: "JIRA-like task management",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: process.env.APP_NAME || "TaskPilot",
  },
  icons: {
    apple: "/icons/icon-192.png",
  },
};

import Providers from "./providers";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href={FONT_STYLESHEET} rel="stylesheet" />
      </head>
      <body className="font-sans antialiased" style={fontVars}>
        <Providers>{children}</Providers>
        <SpeedInsights />
      </body>
    </html>
  );
}
