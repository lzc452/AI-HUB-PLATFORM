import type {
  ActorContext,
  ApplicationDraft,
  CategorySummary,
} from "@ai-hub/contracts";
import type { PortalResourceStatus } from "@ai-hub/database";

export type PortalResourceType = "app" | "skill" | "plugin" | "mcp";
export type PortalNativeResourceType = Exclude<PortalResourceType, "app">;

/**
 * 分类目录只读端口：Portal 适配层复用既有 catalog 仓储能力，
 * 不在 Portal 侧重复 SQL、过滤排序或目录不变量。
 */
export interface PortalCategoryCatalogPort {
  listCategories(): Promise<readonly CategorySummary[]>;
}

/**
 * 列表排序取值：目标侧五值 `score/updated_at/stars/downloads/installs`，
 * 外加旧契约别名 `latest`（= updated_at）与 `name`（名称升序）。
 * `stars/downloads/installs` 在门户列表读模型里暂无独立计数列，
 * 仓储层归一到收藏分排序，缺口登记在执行文档，不新造计数列。
 */
export type PortalListSortBy =
  | "score"
  | "updated_at"
  | "stars"
  | "downloads"
  | "installs"
  | "latest"
  | "name";

export interface PortalListInput {
  query?: string;
  ownerEmployeeId?: string;
  status?: PortalResourceStatus;
  sortBy: PortalListSortBy;
  /** 分类目录 categoryId；仅 app 有目录元数据列，native 资源暂无分类列证据。 */
  category?: string;
  page: number;
  pageSize: number;
}

export interface PortalResourceItem {
  resourceId: string;
  resourceType: PortalResourceType;
  ownerEmployeeId: string;
  ownerName: string;
  slug: string;
  name: string;
  summary: string;
  status: PortalResourceStatus;
  /** app 对应 Application 的当前已生效版本；Portal 自有资源不返回该字段。 */
  currentVersionId?: string | null;
  metadata: unknown;
  favoriteCount: number;
  isFavorited: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PortalListResult {
  items: PortalResourceItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PortalApplicationDraftDetail {
  resource: PortalResourceItem;
  applicationDraft: ApplicationDraft;
  draftUpdatedAt: string;
}

export interface PortalDraftInput {
  resourceType: PortalResourceType;
  slug: string;
  name: string;
  summary: string;
  metadata?: unknown;
  /**
   * Portal 写入 app 时使用的标准应用草稿。`metadata` 仅保留为旧调用方的
   * 兼容输入；实际持久化统一委托 ApplicationService。
   */
  applicationDraft?: ApplicationDraft;
}

/** Portal 自有资源的写入输入；app 不得再经 PortalRepository 写入。 */
export interface PortalNativeDraftInput
  extends Omit<PortalDraftInput, "resourceType"> {
  resourceType: PortalNativeResourceType;
}

export interface PortalVersionInput {
  version: string;
  changelog: string;
  metadata?: unknown;
}

export interface PortalCommentItem {
  commentId: string;
  resourceType: PortalResourceType;
  resourceId: string;
  resourceName: string;
  resourceHref: string;
  body: string;
  kind: "comment" | "reply";
  author: {
    employeeId: string;
    displayName: string;
  };
  parentComment: {
    commentId: string;
    body: string;
    author: {
      employeeId: string;
      displayName: string;
    };
  } | null;
  createdAt: Date;
}

export interface DashboardCommentQuery {
  view: "replies" | "mine";
  resourceType?: PortalResourceType;
  sort: "latest" | "oldest";
  page: number;
  pageSize: number;
}

/** `portal_skill_files` 清单条目；表内只有 `name`，无目录层级列，path 即文件名。 */
export interface PortalSkillFileItem {
  fileId: string;
  path: string;
  sizeBytes: number;
  sha256: string | null;
  mimeType: string;
  scanStatus: "pending" | "passed" | "failed";
  version: string;
}

/** 单文件 Markdown/文本预览；二进制与超限时 content 为 null，不回外流。 */
export interface PortalSkillFilePreview extends PortalSkillFileItem {
  language: string | undefined;
  binary: boolean;
  truncated: boolean;
  content: string | null;
}

/**
 * 门户 native 资源版本历史条目；仅投影版本表既有列。
 * `securityReports`/`namespace` 无列证据，不登记字段与参数。
 */
export interface PortalResourceVersionItem {
  versionId: string;
  version: string;
  changelog: string;
  createdAt: Date;
  isCurrent: boolean;
  scanStatus: "pending" | "passed" | "failed";
}

export interface PortalRepository {
  listResources(
    actor: ActorContext | null,
    type: PortalResourceType,
    input: PortalListInput,
  ): Promise<PortalListResult>;
  findResource(
    actor: ActorContext | null,
    type: PortalResourceType,
    ownerEmployeeId: string | null,
    slug: string,
  ): Promise<PortalResourceItem | null>;
  findResourceById(
    actor: ActorContext | null,
    type: PortalResourceType,
    resourceId: string,
  ): Promise<PortalResourceItem | null>;
  createDraft(
    actor: ActorContext,
    input: PortalNativeDraftInput,
  ): Promise<PortalResourceItem>;
  updateDraft(
    actor: ActorContext,
    type: PortalNativeResourceType,
    resourceId: string,
    input: Omit<PortalNativeDraftInput, "resourceType">,
  ): Promise<PortalResourceItem>;
  saveVersion(
    actor: ActorContext,
    type: PortalNativeResourceType,
    resourceId: string,
    input: PortalVersionInput,
  ): Promise<void>;
  transition(
    actor: ActorContext,
    type: PortalNativeResourceType,
    resourceId: string,
    from: readonly PortalResourceStatus[],
    to: PortalResourceStatus,
  ): Promise<PortalResourceItem>;
  setFavorite(
    actor: ActorContext,
    type: PortalResourceType,
    resourceId: string,
    active: boolean,
  ): Promise<boolean>;
  listFavorites(
    actor: ActorContext,
    page: number,
    pageSize: number,
  ): Promise<PortalListResult>;
  listComments(
    type: PortalResourceType,
    resourceId: string,
    sort?: "new" | null,
  ): Promise<PortalCommentItem[]>;
  listVersions(
    type: PortalNativeResourceType,
    resourceId: string,
  ): Promise<PortalResourceVersionItem[]>;
  listSkillFiles(
    actor: ActorContext | null,
    ownerEmployeeId: string,
    slug: string,
    versionLabel: string | null,
  ): Promise<PortalSkillFileItem[]>;
  findSkillFile(
    actor: ActorContext | null,
    ownerEmployeeId: string,
    slug: string,
    path: string,
    versionLabel: string | null,
  ): Promise<(PortalSkillFileItem & { storageKey: string }) | null>;
  createComment(
    actor: ActorContext,
    type: PortalResourceType,
    resourceId: string,
    body: string,
    parentCommentId: string | null,
  ): Promise<PortalCommentItem>;
  listDashboardComments(
    actor: ActorContext,
    input: DashboardCommentQuery,
  ): Promise<{
    items: PortalCommentItem[];
    total: number;
    page: number;
    pageSize: number;
  }>;
}
