import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import ProfileForm from "@/app/settings/ProfileForm";

export default async function StandaloneProfilePage() {
  const user = await getServerUser();
  if (!user) redirect("/login");

  return (
    <div className="min-h-screen h-screen bg-background flex flex-col">
      <div className="container max-w-4xl mx-auto py-8 px-4 flex flex-col flex-1 min-h-0">
        <div className="mb-6 flex-shrink-0">
          <h1 className="text-2xl font-semibold">Personal Profile</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your personal information, avatar, and contact details
          </p>
        </div>
        <div className="bg-card rounded-lg border p-6 flex-1 min-h-0">
          <ProfileForm />
        </div>
      </div>
    </div>
  );
}

