import AuthenticatedAppShell from "@/components/layout/AuthenticatedAppShell";

export default function CatalogueLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthenticatedAppShell>{children}</AuthenticatedAppShell>;
}
