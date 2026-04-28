import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function ReportsKpiCards({ items }: { items: Array<{ label: string; value: number | string }> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <Card key={item.label}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{item.label}</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{item.value}</CardContent>
        </Card>
      ))}
    </div>
  );
}
