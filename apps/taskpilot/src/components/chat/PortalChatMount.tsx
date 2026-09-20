"use client";

import dynamic from "next/dynamic";

const FloatingChatHost = dynamic(
  () => import("@/components/chat/FloatingChatHost"),
  { ssr: false }
);

/** Portal-only messages mount (support threads). */
export default function PortalChatMount({ userId }: { userId: string }) {
  return <FloatingChatHost mode="portal" userId={userId} />;
}
