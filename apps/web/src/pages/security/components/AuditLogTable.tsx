import { Table, Tag, Tooltip } from "antd";
import type { TableColumnsType } from "antd";

import { EmptyBlock } from "../../../components/common";
import type { AuditLogRow } from "../../../modules/security";

import { ACTION_TYPE_META } from "./constants";

interface AuditLogTableProps {
  loading: boolean;
  onSelect: (traceId: string) => void;
  rows: AuditLogRow[];
  selectedTraceId: string | null;
  /** 后端分页：当前页（从 1 开始）。 */
  page: number;
  /** 后端分页：每页条数。 */
  pageSize: number;
  /** 后端分页：总条数。 */
  total: number;
  /** 分页变化回调（page / pageSize）。 */
  onPageChange: (page: number, pageSize: number) => void;
}

/**
 * 审计日志表格：紧凑密度 + 选中行联动右栏详情 + 后端分页。
 */
export function AuditLogTable({
  loading,
  onSelect,
  rows,
  selectedTraceId,
  page,
  pageSize,
  total,
  onPageChange,
}: AuditLogTableProps) {
  const columns: TableColumnsType<AuditLogRow> = [
    {
      dataIndex: "time",
      title: "时间",
      width: 150,
    },
    {
      dataIndex: "operatorName",
      render: (_: string, row: AuditLogRow) => (
        <div className="leading-[1.4]">
          <div className="text-[13px] text-[#1f1f1f]">{row.operatorName}</div>
          <div className="text-[12px] text-[#8c8c8c]">
            ({row.operatorDepartment})
          </div>
        </div>
      ),
      title: "操作人",
      width: 110,
    },
    {
      dataIndex: "actionType",
      render: (actionType: string) => (
        <Tag color={ACTION_TYPE_META[actionType] ?? "default"}>
          {actionType}
        </Tag>
      ),
      title: "操作类型",
      width: 120,
    },
    {
      dataIndex: "module",
      title: "模块",
      width: 100,
    },
    {
      dataIndex: "summary",
      ellipsis: { showTitle: false },
      render: (summary: string) => (
        <Tooltip placement="topLeft" title={summary}>
          <span className="block truncate text-[13px] text-[#1f1f1f]">
            {summary}
          </span>
        </Tooltip>
      ),
      title: "详情摘要",
    },
    {
      dataIndex: "traceId",
      title: "追踪 ID",
      width: 150,
    },
  ];

  return (
    <Table<AuditLogRow>
      aria-label="审计日志表格"
      className="security-table-compact"
      columns={columns}
      dataSource={rows}
      loading={loading}
      locale={{
        emptyText: <EmptyBlock description="未找到匹配的审计日志" />,
      }}
      onRow={(record) => ({
        onClick: () => onSelect(record.traceId),
      })}
      pagination={{
        current: page,
        pageSize,
        total,
        pageSizeOptions: [10, 20, 50, 100],
        showQuickJumper: true,
        showSizeChanger: true,
        showTotal: (t) => `共 ${t} 条`,
        onChange: onPageChange,
      }}
      rowClassName={(record) =>
        record.traceId === selectedTraceId ? "security-row-selected" : ""
      }
      rowKey="traceId"
      size="small"
    />
  );
}
