import { PlaceholderPage } from "@/components/settings";
import { Lock } from "lucide-react";

export default function PasswordPage() {
  return (
    <PlaceholderPage
      icon={Lock}
      title="Change Password"
      description="Update your account password and security settings"
      featureMessage="Password change functionality is currently being developed. You will be able to update your password securely here soon."
    />
  );
}

