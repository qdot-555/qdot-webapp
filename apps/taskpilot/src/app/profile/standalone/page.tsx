import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import ProfileForm from "@/app/settings/ProfileForm";

export default async function StandaloneProfilePage() {
  const user = await getServerUser();
  if (!user) redirect("/login");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 w-full flex-1 flex-col px-4 py-5 sm:px-6 lg:px-8 xl:px-10 lg:py-6">
        <header
          className="mb-4 shrink-0"
          data-tour="profile-standalone-header"
        >
          <h1 className="text-2xl font-semibold tracking-tight text-primary">
            Personal Profile
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Photo, contact, identity, and payment details
          </p>
        </header>
        <div
          className="flex min-h-0 flex-1 flex-col"
          data-tour="profile-standalone-form"
        >
          <ProfileForm fillParent />
        </div>
      </div>
    </div>
  );
}
