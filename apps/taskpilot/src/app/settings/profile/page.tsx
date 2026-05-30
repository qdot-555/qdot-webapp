import { SettingsPageLayout } from "@/components/settings";
import { User } from "lucide-react";
import ProfileForm from "../ProfileForm";

export default function ProfileSettingsPage() {
  return (
    <SettingsPageLayout
      icon={User}
      title="Personal Profile"
      description="Manage your personal information, avatar, and contact details"
      maxWidth="lg"
      variant="plain"
    >
      <ProfileForm />
    </SettingsPageLayout>
  );
}

