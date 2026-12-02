# 2026-11-25

## [09:17] - [功能实现]: T-P1-008 Portal 分类目录匿名只读后端

- **文件**:
  - `packages/contracts/src/catalog.ts`（新增 `CategorySummary`、`PortalCategoryListResponse`）
  - `packages/contracts/src/index.ts`（导出上述类型）
  - `packages/server/src/catalog/catalog.types.ts`（复用 contracts `CategorySummary`，移除本地副本）
  - `packages/server/src/portal/portal.types.ts`（`PortalCategoryCatalogPort` 只读端口）
  - `packages/server/src/portal/portal.service.ts`（`categories` 服务方法 + 端口装配）
  - `packages/server/src/portal/portal.dto.ts`（Swagger 投影 DTO）
  - `packages/server/src/portal/portal.controller.ts`（`GET /internal/portal/categories` 路由）
  - `packages/server/src/portal/portal.module.ts`（注入既有 `KyselyCatalogRepository`）
  - `packages/server/src/portal/portal.service.test.ts`、`portal.controller.test.ts`（定向测试）
  - `scripts/p1-008-category-contract-baseline.test.mjs`（契约/边界静态断言）
  - `docs/execution/T-P1-008-category-contract-baseline.md`（基线草案更新为已实现）
- **决策**: 共享类型先登记 contracts；Portal 经窄端口复用既有 catalog 仓储（`enabled=true`、`sort_order` 升序），不在 Portal 侧重写 SQL 或目录不变量；响应 `{count, items}`，`count=items.length`，空态 `{count:0,items:[]}`；不支持 `resourceType`；无新增权限码/迁移/写库；目标 13 个 kebab 分类 key 不回填到后端。
- **验证**: 基线脚本 8/8；contracts 4/4；server portal+catalog 69/69；api 装配 3/3、匿名 e2e 8/8；typecheck 9/9；boundaries 746 模块无违规；lint 9/9；离线 scripts 61/61；governance 通过；prettier 匹配。未跑真实 PG / `test:api-data` / `verify` / migrate/seed / Docker。

## [10:15] - [功能实现]: T-P2-010 会话 me 状态与匿名/已登录轮廓对齐

- **文件**:
  - `packages/server/src/identity/identity.controller.ts`（`getActor` 白名单七字段投影 + 数组拷贝 + 可选字段条件展开）
  - `packages/server/src/identity/identity.controller.test.ts`（新建：剥离内部字段/数组引用隔离/permissions 可选）
  - `packages/server/src/identity/identity.service.test.ts`（追加 actor 七键、无 passwordHash/status/email 用例）
  - `apps/api/test/identity.e2e-spec.ts`（匿名 401 `IDENTITY_CREDENTIALS_REQUIRED` + 已登录 200 白名单轮廓离线用例）
  - `scripts/p2-010-actor-me-baseline.test.mjs`（契约/投影/边界静态断言）
  - `docs/execution/T-P2-010-actor-me-baseline.md`（基线文档）
- **决策**: 契约 `ActorContext` 既有七字段不改结构、不造平行类型；控制器显式白名单投影，数组拷贝，可选键缺省不补；未观察到的登录态字段不补，PII 不进响应。前端 `getCurrentActor` 已 `announceUnauthorized:false`，本轮只读核对、未改 PORTAL。
- **验证**: 基线 7/7；contracts 4/4；server identity+portal 11 文件 / 109 用例；api 离线三套件 3 文件 / 18 用例；typecheck 9/9；boundaries 747 模块无违规；lint 9/9；离线 scripts 75/75；governance 9 文件；prettier 匹配。未跑真实 PG / `test:api-data` / `verify` / migrate/seed / Docker / 真实写链路。
- **附注**: 误派的公开详情/more/推荐侦察与测试归属后续 T-P3-019 预备（`portal-anonymous.e2e-spec.ts`、`portal.controller.test.ts`、`portal.service.test.ts`、`scripts/p3-019-detail-read-prep-baseline.test.mjs`），保留工作树，不并入 010 提交。

## [11:05] - [功能实现]: T-P3-018 Portal 列表查询参数后端证据对齐

- **提交**: `b5ec83785de0a28a6166e0f4eb50f7321e35f45c`，父 `31d6f8a9…`；9 文件，+698/-8。
- **文件**: `portal.dto.ts`、`portal.types.ts`、`portal.repository.ts`（M）；`portal.list-query.test.ts`、`portal-list-query.e2e-spec.ts`、`portal-list-validation.e2e-spec.ts`、`p3-018-list-query-baseline.test.mjs`、`T-P3-018-list-query-baseline.md`（新）；`vitest.input-validation.config.ts`（M，include 追加 validation 规格）。
- **决策**: `q` 为目标关键词参数，旧 `query` 别名兼容且 q 优先；`category` 仅 app 经 `application_catalog_metadata.category_id` EXISTS 过滤，native 三表无分类列不生成条件；sortBy 白名单 `score/updated_at/stars/downloads/installs/latest/name`，`trending/newest` 走管道 400；downloads/installs/stars 无独立计数列，归一收藏分排序并登记缺口；source 筛选、API Key 筛选未实现；不回填 13 个 kebab 分类；无迁移/写库/权限码。
- **验证**: 静态基线 10/10；contracts 4/4；server portal+identity 12 文件 115 例；api 默认离线 4 文件 22 例；swc 枚举边界 2 文件 10 例；typecheck 9/9；boundaries 750 模块 2063 依赖；lint 9/9；scripts 85/85；governance 9 文件；prettier 匹配。未跑真实 PG / `test:api-data` / `verify` / migrate/seed / Docker / 真实写链路。
- **附注**: 400 边界必须在 swc 配置下实证——esbuild 剥离 decoratorMetadata，默认配置 ValidationPipe 会跳过 DTO 校验（测试环境假象）。019-prep 四文件仍在工作树未暂存，未混入本提交；`.ai-memory/`、`SECURITY_AND_PRODUCTION_AUDIT.md`、`artifacts/`、`docs/page-deploy-design.md` 未入库。
- **前端待办**: PORTAL 仓 `SkillsPage.tsx`/`ResourceListView.tsx`/`ExpandableSearch.tsx`/`Pagination.tsx`/`useListUrlState`/`schemas/common.ts` 对齐 `q/category/sortBy/page/pageSize`；视图切换、滚动加载 page=2、`order=desc`、来源/API Key 控件待目标实测后再接。


