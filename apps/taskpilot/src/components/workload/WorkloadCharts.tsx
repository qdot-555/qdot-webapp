"use client";

import { BarChart3, TrendingUp } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  PRIORITY_COLORS,
  URGENCY_COLORS,
  buildCapacityChartData,
  buildDistributionChartData,
  buildPriorityChartData,
  buildUrgencyChartData,
  getRiskBadgeVariant,
  getRiskLabel,
  sumBreakdown,
  topRiskyTasks,
} from "@/lib/workload/dashboard";
import { CHART_AXIS, CHART_TOOLTIP_STYLE } from "@/lib/theme";
import type { WorkloadBucketKey, WorkloadSuccessResponse } from "@/lib/workload/types";

type DrilldownRequest = {
  assigneeUserId: string | null;
  bucket: WorkloadBucketKey;
  title: string;
};

export function WorkloadCharts({
  data,
  onOpenDrilldown,
}: {
  data: WorkloadSuccessResponse;
  onOpenDrilldown: (request: DrilldownRequest) => void;
}) {
  const distributionData = buildDistributionChartData(data.assignees);
  const urgencyData = buildUrgencyChartData(data.urgencyBreakdown);
  const priorityData = buildPriorityChartData(data.priorityBreakdown);
  const capacityData = buildCapacityChartData(data.capacity.members);
  const highlightedTasks = topRiskyTasks(data);

  return (
    <Tabs defaultValue="overview" className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Analytics</h2>
          <p className="text-sm text-muted-foreground">Overview, trend, and capacity views stay synced to the same filters.</p>
        </div>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="trend">Trend</TabsTrigger>
          <TabsTrigger value="capacity">Capacity</TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="overview" className="space-y-6">
        <div className="grid gap-6 xl:grid-cols-[1.7fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Workload distribution</CardTitle>
              <CardDescription>Click a segment to inspect the specific tasks behind someone&apos;s load.</CardDescription>
            </CardHeader>
            <CardContent className="h-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distributionData} layout="vertical" margin={{ top: 8, right: 12, left: 12, bottom: 0 }}>
                  <CartesianGrid horizontal strokeDasharray="3 3" stroke={CHART_AXIS.stroke} />
                  <XAxis type="number" allowDecimals={false} stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                  <YAxis type="category" dataKey="name" width={120} stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend />
                  <Bar
                    dataKey="overdue"
                    stackId="load"
                    fill={URGENCY_COLORS.overdue}
                    name="Overdue"
                    onClick={(state) =>
                      onOpenDrilldown({
                        assigneeUserId: state?.payload?.userId ?? null,
                        bucket: "overdue",
                        title: `${state?.payload?.name ?? "Assignee"} overdue tasks`,
                      })
                    }
                  />
                  <Bar
                    dataKey="dueWithin7Days"
                    stackId="load"
                    fill={URGENCY_COLORS.dueWithin7Days}
                    name="Due next 7d"
                    onClick={(state) =>
                      onOpenDrilldown({
                        assigneeUserId: state?.payload?.userId ?? null,
                        bucket: "dueWithin7Days",
                        title: `${state?.payload?.name ?? "Assignee"} tasks due in 7 days`,
                      })
                    }
                  />
                  <Bar
                    dataKey="dueLater"
                    stackId="load"
                    fill={URGENCY_COLORS.dueLater}
                    name="Later"
                    onClick={(state) =>
                      onOpenDrilldown({
                        assigneeUserId: state?.payload?.userId ?? null,
                        bucket: "dueLater",
                        title: `${state?.payload?.name ?? "Assignee"} tasks due later`,
                      })
                    }
                  />
                  <Bar
                    dataKey="noDueDate"
                    stackId="load"
                    fill={URGENCY_COLORS.noDueDate}
                    name="No due date"
                    onClick={(state) =>
                      onOpenDrilldown({
                        assigneeUserId: state?.payload?.userId ?? null,
                        bucket: "noDueDate",
                        title: `${state?.payload?.name ?? "Assignee"} tasks without due dates`,
                      })
                    }
                  />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Urgency mix</CardTitle>
                <CardDescription>{sumBreakdown(urgencyData)} open tasks in the current scope.</CardDescription>
              </CardHeader>
              <CardContent className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={urgencyData} dataKey="value" nameKey="label" innerRadius={52} outerRadius={80} paddingAngle={2}>
                      {urgencyData.map((entry) => (
                        <Cell key={entry.key} fill={URGENCY_COLORS[entry.key as keyof typeof URGENCY_COLORS]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Priority mix</CardTitle>
                <CardDescription>High and urgent work indicate concentration of risk.</CardDescription>
              </CardHeader>
              <CardContent className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={priorityData} dataKey="value" nameKey="label" innerRadius={52} outerRadius={80} paddingAngle={2}>
                      {priorityData.map((entry) => (
                        <Cell key={entry.key} fill={PRIORITY_COLORS[entry.key as keyof typeof PRIORITY_COLORS]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Fast insights</CardTitle>
            <CardDescription>These are the quickest places to look if you need to rebalance work today.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-3">
            {data.capacity.members.slice(0, 3).map((member) => (
              <div key={member.userId} className="rounded-xl border p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">{member.displayName ?? "Unknown"}</p>
                    <p className="text-xs text-muted-foreground">
                      {member.assignedOpenTasks} tasks against {member.effectiveCapacity} capacity
                    </p>
                  </div>
                  <Badge variant={getRiskBadgeVariant(member.riskLevel)}>{getRiskLabel(member.riskLevel)}</Badge>
                </div>
                <Progress className="mt-4 h-2" value={Math.min(member.utilizationPercent, 100)} />
                <Button
                  className="mt-4 w-full"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    onOpenDrilldown({
                      assigneeUserId: member.userId,
                      bucket: "allOpen",
                      title: `${member.displayName ?? "Assignee"} open workload`,
                    })
                  }
                >
                  Inspect workload
                </Button>
              </div>
            ))}

            <div className="rounded-xl border p-4 lg:col-span-3">
              <div className="mb-3 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
                <p className="font-medium">Highlighted tasks</p>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {highlightedTasks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No tasks match the current scope.</p>
                ) : (
                  highlightedTasks.map((task) => (
                    <button
                      type="button"
                      key={task.id}
                      className="rounded-lg border p-3 text-left transition-colors hover:bg-muted/50"
                      onClick={() =>
                        onOpenDrilldown({
                          assigneeUserId: task.assigneeUserId,
                          bucket: "allOpen",
                          title: `${task.assigneeDisplayName ?? "Assignee"} open workload`,
                        })
                      }
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium">{task.title}</p>
                        <Badge variant="outline">{task.priority}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {task.boardName} · {task.columnName}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="trend" className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Workload trend</CardTitle>
            <CardDescription>
              Track how open work, overdue pressure, and completed work have moved over the selected time range.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-[360px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.trendSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_AXIS.stroke} />
                <XAxis dataKey="bucketLabel" minTickGap={24} stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                <YAxis allowDecimals={false} stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend />
                <Line type="monotone" dataKey="openTasks" stroke="var(--chart-1)" strokeWidth={2} dot={false} name="Open" />
                <Line
                  type="monotone"
                  dataKey="overdueTasks"
                  stroke="var(--destructive)"
                  strokeWidth={2}
                  dot={false}
                  name="Overdue"
                />
                <Line
                  type="monotone"
                  dataKey="completedTasks"
                  stroke="var(--chart-2)"
                  strokeWidth={2}
                  dot={false}
                  name="Completed"
                />
                <Line
                  type="monotone"
                  dataKey="createdTasks"
                  stroke="var(--chart-4)"
                  strokeWidth={2}
                  dot={false}
                  name="Created"
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="capacity" className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Capacity vs assigned work</CardTitle>
            <CardDescription>
              Capacity currently uses persisted weekly task slots per member so overload is based on a real stored model.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-[360px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={capacityData} margin={{ top: 8, right: 12, left: 12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_AXIS.stroke} />
                <XAxis dataKey="name" minTickGap={24} stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                <YAxis allowDecimals={false} stroke={CHART_AXIS.stroke} tick={CHART_AXIS.tick} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend />
                <Bar dataKey="assignedOpenTasks" fill="var(--chart-1)" name="Assigned tasks" />
                <Bar dataKey="effectiveCapacity" fill="var(--chart-2)" name="Capacity" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.capacity.members.map((member) => (
            <Card key={member.userId}>
              <CardContent className="space-y-4 pt-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{member.displayName ?? "Unknown"}</p>
                    <p className="text-sm text-muted-foreground">
                      {member.assignedOpenTasks} tasks / {member.effectiveCapacity} capacity
                    </p>
                  </div>
                  <Badge variant={getRiskBadgeVariant(member.riskLevel)}>{getRiskLabel(member.riskLevel)}</Badge>
                </div>
                <Progress value={Math.min(member.utilizationPercent, 100)} />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{member.utilizationPercent}% utilized</span>
                  <span>{member.remainingCapacity} slots left</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </TabsContent>
    </Tabs>
  );
}
