"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import type {
  AuditReportData,
  CustomersReportData,
  MembersReportData,
  ProductivityReportData,
  ReportSuccessResponse,
  TasksReportData,
  WorklogReportData,
} from "@/lib/reports/types";

export const reportKeys = {
  all: ["reports"] as const,
  tasks: (orgId: string, query: string) => [...reportKeys.all, "tasks", orgId, query] as const,
  worklog: (orgId: string, query: string) => [...reportKeys.all, "worklog", orgId, query] as const,
  productivity: (orgId: string, query: string) => [...reportKeys.all, "productivity", orgId, query] as const,
  audit: (orgId: string, query: string) => [...reportKeys.all, "audit", orgId, query] as const,
  customers: (orgId: string, query: string) => [...reportKeys.all, "customers", orgId, query] as const,
  members: (orgId: string, query: string) => [...reportKeys.all, "members", orgId, query] as const,
};

function withQuery(path: string, query: URLSearchParams): string {
  const q = query.toString();
  return q ? `${path}?${q}` : path;
}

type Options = { orgId: string | null; query: URLSearchParams };

export function useTasksReport({ orgId, query }: Options) {
  return useQuery({
    queryKey: reportKeys.tasks(orgId ?? "", query.toString()),
    enabled: !!orgId,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      apiClient.get<ReportSuccessResponse<TasksReportData>>(
        withQuery(API.ORG_REPORT_TASKS(orgId!), query),
        API_ERRORS.REPORTS_LOAD
      ),
  });
}

export function useWorklogReport({ orgId, query }: Options) {
  return useQuery({
    queryKey: reportKeys.worklog(orgId ?? "", query.toString()),
    enabled: !!orgId,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      apiClient.get<ReportSuccessResponse<WorklogReportData>>(
        withQuery(API.ORG_REPORT_WORKLOG(orgId!), query),
        API_ERRORS.REPORTS_LOAD
      ),
  });
}

export function useProductivityReport({ orgId, query }: Options) {
  return useQuery({
    queryKey: reportKeys.productivity(orgId ?? "", query.toString()),
    enabled: !!orgId,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      apiClient.get<ReportSuccessResponse<ProductivityReportData>>(
        withQuery(API.ORG_REPORT_PRODUCTIVITY(orgId!), query),
        API_ERRORS.REPORTS_LOAD
      ),
  });
}

export function useAuditReport({ orgId, query }: Options) {
  return useQuery({
    queryKey: reportKeys.audit(orgId ?? "", query.toString()),
    enabled: !!orgId,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      apiClient.get<ReportSuccessResponse<AuditReportData>>(
        withQuery(API.ORG_REPORT_AUDIT(orgId!), query),
        API_ERRORS.REPORTS_LOAD
      ),
  });
}

export function useCustomersReport({ orgId, query }: Options) {
  return useQuery({
    queryKey: reportKeys.customers(orgId ?? "", query.toString()),
    enabled: !!orgId,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      apiClient.get<ReportSuccessResponse<CustomersReportData>>(
        withQuery(API.ORG_REPORT_CUSTOMERS(orgId!), query),
        API_ERRORS.REPORTS_LOAD
      ),
  });
}

export function useMembersReport({ orgId, query }: Options) {
  return useQuery({
    queryKey: reportKeys.members(orgId ?? "", query.toString()),
    enabled: !!orgId,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      apiClient.get<ReportSuccessResponse<MembersReportData>>(
        withQuery(API.ORG_REPORT_MEMBERS(orgId!), query),
        API_ERRORS.REPORTS_LOAD
      ),
  });
}
