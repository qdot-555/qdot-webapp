import { NotificationSettings } from "@/components/push/NotificationSettings";

export default function NotificationsSettingsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Control browser alerts for Messages and other in-app activity.
        </p>
      </div>
      <NotificationSettings />
    </div>
  );
}
