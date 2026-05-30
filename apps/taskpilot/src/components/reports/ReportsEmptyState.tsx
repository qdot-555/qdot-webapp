import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function ReportsEmptyState({ title, description }: { title: string; description: string }) {
  return (
    <Alert>
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
    </Alert>
  );
}
