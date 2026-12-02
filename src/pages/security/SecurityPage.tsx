import { DownloadOutlined } from "@ant-design/icons";
import { Button, Tabs } from "antd";
import { useMemo, useState } from "react";

import { EmptyBlock } from "../../components/common";
import { useAuditExport, useSecurityAuditLogs, type SecurityAuditQueryInput } from "../../modules/security";
import { showErrorMessage, showSuccessMessage } from "../../shared/ui/message";

import { AuditFilterBar } from "./components/AuditFilterBar";
import { AuditLogDetail } from "./components/AuditLogDetail";
import { AuditLogTable } from "./components/AuditLogTable";
import {
  createDefaultFilters,
  type AuditFilterValue,
} from "./components/constants";
import { SecurityOverviewCard } from "./components/SecurityOverviewCard";

/** 非审计页签占位（设计图仅给出审计日志页签内容）。 */
const PLACEHOLDER_TABS = [
  { key: "config", label: "安全配置" },
  { key: "session", label: "会话管理" },
  { key: "scan", label: "文件扫描" },
] as const;

/**
 * 系统安全页容器：唯一的数据获取与状态持有位置。
 * 筛选与分页全部透传到后端，前端不再做本地过滤。
 */
export default function SecurityPage() {
  const [activeTab, setActiveTab] = useState<string>("audit");
  const [filters, setFilters] =
    useState<AuditFilterValue>(createDefaultFilters);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // 把页面筛选映射成后端 query 参数。undefined 字段在 client 端构建 query
  // string 时会被跳过，因此这里直接保留 undefined 即可。
  const queryInput = useMemo<SecurityAuditQueryInput>(() => {
    const keyword = filters.searchText.trim();
    return {
      page,
      pageSize,
      ...(keyword ? { keyword } : {}),
      ...(filters.module ? { module: filters.module } : {}),
      ...(filters.actionType ? { action: filters.actionType } : {}),
      ...(filters.operator ? { actor: filters.operator } : {}),
      ...(filters.range?.[0] ? { from: filters.range[0].toISOString() } : {}),
      ...(filters.range?.[1] ? { to: filters.range[1].toISOString() } : {}),
    };
  }, [page, pageSize, filters]);

  const { data, isPending } = useSecurityAuditLogs(queryInput);
  const auditExport = useAuditExport();

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const total = data?.total ?? 0;

  // 默认选中首行（设计图第 1 行高亮），点击行后切换联动右栏详情
  const effectiveSelectedTraceId =
    selectedTraceId ?? rows[0]?.traceId ?? null;
  const selectedRow = useMemo(
    () => rows.find((row) => row.traceId === effectiveSelectedTraceId) ?? null,
    [rows, effectiveSelectedTraceId],
  );

  // 筛选/分页变化时回到第一页
  const handleFilterChange = (patch: Partial<AuditFilterValue>) => {
    setPage(1);
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleExport = async () => {
    try {
      await auditExport.startExport({
        action: filters.actionType || null,
        from: filters.range?.[0]?.toISOString() ?? null,
        keyword: filters.searchText.trim() || null,
        module: filters.module || null,
        operator: filters.operator || null,
        risk: filters.risk || null,
        to: filters.range?.[1]?.toISOString() ?? null,
      });
      showSuccessMessage("审计导出任务已创建，处理完成后可下载");
    } catch (error) {
      showErrorMessage(error, "创建审计导出任务失败");
    }
  };

  const exportStatus = auditExport.state;

  return (
    <div className="space-y-2 px-2 py-2 lg:px-4 lg:py-4 bg-white rounded-xl">
      <Tabs
        activeKey={activeTab}
        items={[
          {
            children: (
              <div className="space-y-2">
                <div className="rounded-xl border border-solid border-[#d9d9d9] bg-white p-2">
                  <AuditFilterBar
                    onChange={handleFilterChange}
                    onExport={handleExport}
                    exporting={exportStatus.phase === "polling"}
                    value={filters}
                  />
                  {exportStatus.phase !== "idle" && (
                    <div className="flex flex-wrap items-center gap-2 px-1 pt-2 text-[13px]">
                      {exportStatus.phase === "polling" && (
                        <span className="text-[#1677ff]">
                          审计导出任务处理中（{exportStatus.exportJobId}
                          ），完成后可下载
                        </span>
                      )}
                      {exportStatus.phase === "completed" && (
                        <>
                          <span className="text-[#52c41a]">
                            审计导出已完成，可下载
                          </span>
                          <Button
                            icon={<DownloadOutlined />}
                            onClick={() => {
                              if (exportStatus.phase !== "completed") return;
                              void auditExport
                                .download(exportStatus.exportJobId)
                                .catch((error: unknown) =>
                                  showErrorMessage(error, "下载审计导出失败"),
                                );
                            }}
                            size="small"
                            type="primary"
                          >
                            下载导出文件
                          </Button>
                        </>
                      )}
                      {exportStatus.phase === "expired" && (
                        <span className="text-[#fa8c16]">
                          审计导出已过期，请重新导出
                        </span>
                      )}
                      {exportStatus.phase === "failed" && (
                        <span className="text-[#ff4d4f]">
                          审计导出失败（
                          {exportStatus.failureCode ?? "未知原因"}
                          ），请重新导出
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-[16px] lg:flex-row lg:items-start">
                  <div className="min-w-0 flex-1 rounded-xl border border-solid border-[#d9d9d9] bg-white p-2">
                    <AuditLogTable
                      loading={isPending}
                      onSelect={setSelectedTraceId}
                      rows={rows}
                      selectedTraceId={effectiveSelectedTraceId}
                      page={page}
                      pageSize={pageSize}
                      total={total}
                      onPageChange={(p, ps) => {
                        setPage(p);
                        setPageSize(ps);
                      }}
                    />
                  </div>
                  <div className="w-full space-y-2 lg:w-[460px] lg:shrink-0">
                    <AuditLogDetail loading={isPending} row={selectedRow} />
                    <SecurityOverviewCard rows={rows} />
                  </div>
                </div>
              </div>
            ),
            key: "audit",
            label: "审计日志",
          },
          ...PLACEHOLDER_TABS.map(({ key, label }) => ({
            children: (
              <EmptyBlock description={`「${label}」模块建设中，敬请期待`} />
            ),
            disabled: true,
            key,
            label,
          })),
        ]}
        onChange={setActiveTab}
      />
    </div>
  );
}
