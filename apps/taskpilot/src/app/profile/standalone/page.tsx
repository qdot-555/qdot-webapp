import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import ProfileForm from "@/app/settings/ProfileForm";

export default async function StandaloneProfilePage() {
  const user = await getServerUser();
  if (!user) redirect("/login");

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      data-tour="profile-standalone-form"
    >
      <h1 className="sr-only">Personal Profile</h1>
      {/* Cover is edge-to-edge; form fields keep horizontal padding */}
      <ProfileForm fillParent fullBleedHero />
    </div>
  );
}
