# Handoff

## 最近任务：T-P2-010 会话 me 状态与匿名/已登录轮廓对齐（2026-11-25）

### 已完成（带证据）

- 本机端点 `GET /internal/identity/actor`：`@Authenticated()` 守卫装配 `ActorContext`，
  控制器 `getActor` 改为白名单七字段投影，`roleCodes/permissions/departmentIds` 数组拷贝，
  可选字段缺省不补键；`passwordHash/status/email/employeeNumber` 等内部/PII 字段不进响应。
- 契约 `ActorContext`（`packages/contracts/src/identity.ts`）既有七字段
  `employeeId/displayName/roleCodes/permissions/departmentIds/primaryDepartmentId/sessionId`，
  本轮不改结构、不造平行类型。
- 匿名无凭据 401 `IDENTITY_CREDENTIALS_REQUIRED`，ProblemDetails 信封；会话/员工停用
  reason 透传；前端 `getCurrentActor` 已 `announceUnauthorized:false`，匿名 401 不弹窗。
- 门禁明细见 `docs/execution/T-P2-010-actor-me-baseline.md` §7：
  基线 7/7、contracts 4/4、server identity+portal 11 文件 / 109 用例、
  api 离线三套件 3 文件 / 18 用例、typecheck 9/9、boundaries 747 模块无违规、
  lint 9/9、离线 scripts 75/75、governance 9 文件、prettier 匹配。

### 相关文件（010 本任务）

- `packages/server/src/identity/identity.controller.ts`
- `packages/server/src/identity/identity.controller.test.ts`（新建）
- `packages/server/src/identity/identity.service.test.ts`
- `apps/api/test/identity.e2e-spec.ts`
- `scripts/p2-010-actor-me-baseline.test.mjs`（新建）
- `docs/execution/T-P2-010-actor-me-baseline.md`（新建）

### 未完成 / 下一步

- `AI-HUB-PORTAL` 前端轮廓消费（`useCurrentActor` 渲染）属另一仓库范围，本轮只读核对、
  未改动；如需配套前端调整，由主控另行排期。
- 真实 PostgreSQL e2e、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路
  未在离线环境执行。
- 目标 `/api/v1/auth/me` 登录态响应正文未在会话外读取；字段以既有证据为准，未观察字段不补。

### 工作树隔离：T-P3-019 预备（不并入 010 提交）

- 误派口径下的公开详情/more/推荐侦察与测试保留在工作树，归属后续 019：
  `apps/api/test/portal-anonymous.e2e-spec.ts`、
  `packages/server/src/portal/portal.controller.test.ts`、
  `packages/server/src/portal/portal.service.test.ts`、
  `scripts/p3-019-detail-read-prep-baseline.test.mjs`。
- 提交 010 时只暂存上方 010 文件；上述 019-prep 与 `.ai-memory/`、`artifacts/`、
  `SECURITY_AND_PRODUCTION_AUDIT.md`、`docs/page-deploy-design.md` 一律排除。

### 阻塞项

- 无。
