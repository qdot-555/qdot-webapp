"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Clock3, ListTodo, TimerReset, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { WorkloadSuccessResponse } from "@/lib/workload/types";
import { formatRelativeTimestamp } from "@/lib/workload/dashboard";
import { CHART_AXIS, CHART_TOOLTIP_STYLE } from "@/lib/theme";
import { formatDurationShort, minutesToDecimalHours } from "@/lib/worklog/utils";

const summaryIcons = {
  totalLoggedMinutes: Clock3,
  worklogCount: TimerReset,
  taskCountWithLoggedTime: ListTodo,
  activeLoggers: Users,
} as const;

function formatTooltipHours(value: unknown) {
  const numericValue = typeof value === "number" ? value : Number(value ?? 0);
  return `${numericValue}h`;
}

export function WorklogInsights({ data }: { data: WorkloadSuccessResponse }) {
  const timeSummaryCards = [
    {
      key: "totalLoggedMinutes" as const,
      label: "Logged time",
      value: formatDurationShort(data.time.summary.totalLoggedMinutes),
      helper: "Across the current workload filters",
    },
    {
      key: "worklogCount" as const,
      label: "Entries",
      value: String(data.time.summary.worklogCount),
      helper: `${formatDurationShort(data.time.summary.averageMinutesPerEntry)} average entry`,
    },
    {
      key: "taskCountWithLoggedTime" as const,
      label: "Tracked tasks",
      value: String(data.time.summary.taskCountWithLoggedTime),
      helper: "Tasks with at least one work log in range",
    },
    {
      key: "activeLoggers" as const,
      label: "People logging time",
      value: String(data.time.assignees.length),
      helper: "Grouped by worklog author",
    },
  ];

  const timeTrendData = data.time.trendSeries.map((point) => ({
    ...point,
    hours: minutesToDecimalHours(point.loggedMinutes),
  }));

  const timeAssigneeData = data.time.assignees.slice(0, 8).map((row) => ({
    ...row,
    name: row.displayName ?? "Unknown",
    hours: minutesToDecimalHours(row.loggedMinutes),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Time Reporting</h2>
        <p className="text-sm text-muted-foreground">
          Logged hours stay on the same workspace filters as workload so planning and execution stay aligned.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {timeSummaryCards.map((card) => {
          const Icon = summaryIcons[card.key];
          return (
            <Card key={card.key}>
              <CardContent className="space-y-3 pt-6">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-muted-foreground">{card.label}</span>
                  <Icon className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="text-3xl font-semibold tracking-tight">{card.value}</div>
                <p className="text-xs text-muted-foreground">{card.helper}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Logged hours trend</CardTitle>
            <CardDescription>See how much work was logged each day or week in the selected range.</CardDescription>
          </CardHeader>
          <CardContent className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeTrendData} margin={{ top: 8, right: 12, left: 12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_AXIS.stroke} />
                <XAxis dataKey="bucketLabel" stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                <YAxis allowDecimals stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                <Tooltip formatter={formatTooltipHours} contentStyle={CHART_TOOLTIP_STYLE} />
                <Line type="monotone" dataKey="hours" stroke="var(--chart-1)" strokeWidth={2} dot={false} name="Logged hours" />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top contributors</CardTitle>
            <CardDescription>People who logged the most time in the same reporting window.</CardDescription>
          </CardHeader>
          <CardContent className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeAssigneeData} layout="vertical" margin={{ top: 8, right: 12, left: 12, bottom: 0 }}>
                <CartesianGrid horizontal strokeDasharray="3 3" stroke={CHART_AXIS.stroke} />
                <XAxis type="number" allowDecimals stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                <YAxis type="category" dataKey="name" width={120} stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                <Tooltip formatter={formatTooltipHours} contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar dataKey="hours" fill="var(--chart-2)" radius={[0, 6, 6, 0]} name="Logged hours" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Top tracked tasks</CardTitle>
          <CardDescription>Quick drilldown into the tasks that absorbed the most logged time in range.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.time.topTasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No work logs match the current filters yet.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {data.time.topTasks.map((task) => (
                <div key={task.taskId} className="rounded-lg border p-3">
                  <p className="font-medium">{task.taskTitle}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{task.boardName}</p>
                  <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                    <span>{formatDurationShort(task.loggedMinutes)}</span>
                    <span className="text-xs text-muted-foreground">{task.worklogCount} entries</span>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {task.lastLoggedAt ? `Last logged ${formatRelativeTimestamp(task.lastLoggedAt)}` : "No recent entry"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
