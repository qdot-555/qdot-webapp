import { SettingsPageLayout } from "@/components/settings";
import { User } from "lucide-react";
import ProfileForm from "../ProfileForm";

export default function ProfileSettingsPage() {
  return (
    <SettingsPageLayout
      icon={User}
      title="Personal Profile"
      description="Photo, contact, identity, and payment details"
      maxWidth="lg"
      variant="plain"
    >
      <ProfileForm />
    </SettingsPageLayout>
  );
}

