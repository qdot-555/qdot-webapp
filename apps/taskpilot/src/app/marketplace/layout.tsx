import AuthenticatedAppShell from "@/components/layout/AuthenticatedAppShell";

export default function MarketplaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthenticatedAppShell>{children}</AuthenticatedAppShell>;
}
