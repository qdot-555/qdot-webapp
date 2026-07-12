import AuthenticatedAppShell from "@/components/layout/AuthenticatedAppShell";

export default function ProfileLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthenticatedAppShell
      className="h-dvh overflow-hidden"
      mainClassName="min-h-0 overflow-hidden"
    >
      {children}
    </AuthenticatedAppShell>
  );
}
