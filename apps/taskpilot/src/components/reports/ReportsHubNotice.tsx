import { Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function ReportsHubNotice({ message }: { message: string }) {
  return (
    <Alert>
      <Info className="h-4 w-4" aria-hidden="true" />
      <AlertTitle>More reports available</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
