import Link from "next/link";
import { Button } from "@/components/ui/button";
import SettingsTabs from "./SettingsTabs";

export default function SettingsPage() {
  return (
    <main className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Settings</h1>
        <Link href="/dashboard">
          <Button variant="outline">Back to Dashboard</Button>
        </Link>
      </div>

      <SettingsTabs />
    </main>
  );
}

