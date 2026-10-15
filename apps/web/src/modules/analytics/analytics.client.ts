import { PERMISSIONS } from "@ai-hub/contracts";

import { apiFetch } from "../../shared/api/client";

export type DashboardKey =
  | "platform"
  | "market"
  | "application"
  | "innovation"
  | "review"
  | "department"
  | "risk"
  | "runtime"
  | "integration"
  | "demand_value";

export const DASHBOARD_PERMISSIONS: Record<DashboardKey, string> = {
  application: PERMISSIONS.ANALYTICS_APPLICATION_READ,
  demand_value: PERMISSIONS.ANALYTICS_INNOVATION_READ,
  department: PERMISSIONS.ANALYTICS_DEPARTMENT_READ,
  innovation: PERMISSIONS.ANALYTICS_INNOVATION_READ,
  integration: PERMISSIONS.ANALYTICS_INTEGRATION_READ,
  market: PERMISSIONS.ANALYTICS_MARKET_READ,
  platform: PERMISSIONS.ANALYTICS_PLATFORM_READ,
  review: PERMISSIONS.ANALYTICS_REVIEW_READ,
  risk: PERMISSIONS.ANALYTICS_RISK_READ,
  runtime: PERMISSIONS.ANALYTICS_RUNTIME_READ,
};

export interface DailyAggregate {
  metricKey: string;
  metricVersion?: number;
  day: string;
  audienceScopeKey: string;
  value: number;
  sourceEventCount: number;
}

export interface DashboardResult {
  dashboardKey: DashboardKey;
  from: string;
  to: string;
  metrics: DailyAggregate[];
}

export interface AnalyticsDateRange {
  from: string;
  to: string;
}

export function getDashboard(
  dashboardKey: DashboardKey,
  range?: AnalyticsDateRange,
  applicationId?: string,
): Promise<DashboardResult> {
  const params = new URLSearchParams();
  if (range) {
    params.set("from", range.from);
    params.set("to", range.to);
  }
  if (applicationId !== undefined) {
    params.set("applicationId", applicationId);
  }
  const query = params.size > 0 ? `?${params.toString()}` : "";
  return apiFetch<DashboardResult>(
    `/internal/analytics/dashboards/${encodeURIComponent(dashboardKey)}${query}`,
  );
}

export interface AnalyticsExportResult {
  exportId: string;
  target: DashboardKey;
  from: string;
  to: string;
  rows: Array<{
    aggregateId: string;
    occurredAt: string;
    requester?: string | null;
    value: number;
  }>;
}

export function createAnalyticsExport(
  target: DashboardKey,
  range: AnalyticsDateRange,
): Promise<AnalyticsExportResult> {
  return apiFetch<AnalyticsExportResult>("/internal/analytics/exports", {
    body: JSON.stringify({ target, ...range }),
    method: "POST",
  });
}

/**
 * 标记导出文件已被下载。后端同步返回导出结果（rows），
 * 前端拿到 rows 生成 CSV 并触发浏览器下载后调用本接口记账。
 */
export async function markAnalyticsExportDownloaded(
  exportId: string,
): Promise<void> {
  await apiFetch<{ downloaded: boolean; exportId: string }>(
    `/internal/analytics/exports/${encodeURIComponent(exportId)}/download`,
    { method: "POST" },
  );
}
