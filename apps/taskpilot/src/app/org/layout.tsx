import AuthenticatedAppShell from "@/components/layout/AuthenticatedAppShell";

export default function OrgLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthenticatedAppShell>{children}</AuthenticatedAppShell>;
}
