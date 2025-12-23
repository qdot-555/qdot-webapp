import { PlaceholderPage } from "@/components/settings";
import { UserCircle } from "lucide-react";

export default function EmployeeProfilePage() {
  return (
    <PlaceholderPage
      icon={UserCircle}
      title="Employee Profile"
      description="Manage employee profiles, roles, and access permissions"
      featureMessage="Employee profile management is currently being developed. You will be able to manage team member profiles here soon."
    />
  );
}

