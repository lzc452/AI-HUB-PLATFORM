# AI-HUB 平台数据层审计问题清单

> 审计范围：`packages/database/src`（54 个 migration，编号 0001–0045、0048–0056，缺 0046/0047）、`packages/server/src` 下 21 个 `*.repository.ts`、`apps/api/src/main.ts`、`apps/worker/src/main.ts`、`scripts/seed-demo-*.mts`。
>
> 审计口径：只看生产代码，`*.test.ts` / `*.spec.ts` / `*.integration.test.ts` / `*.e2e-spec.ts` 仅用于理解表结构与查询模式，不计入漏洞。
>
> 总体评价：本仓库数据层工程质量在同规模内网平台中属于**上游水平**——outbox claim 用 `FOR UPDATE SKIP LOCKED` + CAS、demand claim 用 `owner_employee_id IS NULL` + `version` 乐观锁、点赞/评分用 `onConflict doNothing/doUpdateSet`、敏感字段全部 `*_hash` 存储、迁移普遍幂等（`if not exists`）。下面列出的问题多为"纵深防御缺口"而非"已可被利用的漏洞"。

---

## High

### H1. `user_sessions.session_id` 明文作为 Bearer Token 落库

- **文件**：`packages/database/src/migrations/0002_identity_organization_authorization.ts:85-99`、`packages/server/src/identity/identity.repository.ts:940-955`
- **代码片段**：
  ```ts
  // 0002
  .createTable("user_sessions")
    .addColumn("session_id", "uuid", (c) =>
      c.primaryKey().defaultTo(sql`gen_random_uuid()))
    .addColumn("employee_id", "varchar(64)", ...)
    // 没有 session_token_hash 列
  ```
  ```ts
  // identity.repository.ts:940
  async findSession(sessionId: string) {
    return this.db.selectFrom("user_sessions").selectAll()
      .where("session_id", "=", sessionId).executeTakeFirst();
  }
  ```
- **业务影响**：Cookie 里下发的就是 `session_id` 这个 UUID 本身。DB 一旦泄露（备份带走、只读账号被滥用、慢查询日志打印），攻击者拿到 UUID 即可直接冒充对应员工，无需再爆破。UUIDv4 虽然不可猜，但它在 DB 里是**明文**，不具备"即使泄露也无法复用"的属性。
- **CWE**：CWE-312（Cleartext Storage of Sensitive Information）、CWE-522（Insufficiently Protected Credentials）
- **修复建议**：
  1. 新增列 `session_token_hash varchar(64)`，存 `sha256(session_token)`；`session_id` 改为内部自增或 uuid 主键，不再出现在 Cookie。
  2. Cookie 下发长随机 token（≥32 字节 CSPRNG），DB 只存哈希。
  3. `findSession` 改为 `where session_token_hash = sha256(提供的 token)`。
  4. 已有会话写迁移脚本一次性回填。

### H2. `seed-demo-accounts.mts` 硬编码 `super_admin` 演示密码

- **文件**：`scripts/seed-demo-accounts.mts:22-25`
- **代码片段**：
  ```ts
  const demoPasswords = Object.freeze({
    "DEMO-EMPLOYEE": "Demo-Employee-2026!",
    "DEMO-SUPER-ADMIN": "Demo-SuperAdmin-2026!",
  });
  ```
- **业务影响**：`DEMO-SUPER-ADMIN` 角色码是 `super_admin`（`packages/database/src/authorization/system-roles.ts:184-187`，permissions 为 `["*"]`）。虽然 `package.json:29` 的 `init:production` 只跑 `pnpm migrate`，不会自动 seed，但：
  - 运维若误在生产 DATABASE_URL 下执行 `pnpm seed:demo-accounts`，会立刻创建一个公开密码的超级管理员后门。
  - 密码写死在仓库里，任何有仓库读权限的人都知道。
- **CWE**：CWE-798（Use of Hard-coded Credentials）
- **修复建议**：
  1. seed 脚本启动时检查 `NODE_ENV === "production"`，若是则直接抛错退出。
  2. 密码改为从环境变量 `DEMO_EMPLOYEE_PASSWORD` / `DEMO_SUPER_ADMIN_PASSWORD` 读取，缺失则抛错。
  3. 部署文档明确"生产禁止执行 seed:demo-*"。

### H3. `createDatabase` 不强制 SSL，生产 TLS 完全依赖 `DATABASE_URL` 自带参数

- **文件**：`packages/database/src/database.ts:93-102`
- **代码片段**：
  ```ts
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: options.max,
    // ... 没有 ssl 配置
  });
  ```
- **业务影响**：内网容器化部署若 `DATABASE_URL` 只写 `postgres://user:pass@pg:5432/db` 而漏写 `?sslmode=require`，连接就是明文。代码层没有 fail-close——只要 URL 里没 sslmode，pg 驱动默认不加密。
- **CWE**：CWE-319（Cleartext Transmission of Sensitive Information）
- **修复建议**：
  1. `parseRuntimeConfig` 增加 `DATABASE_REQUIRE_SSL`（默认 true），在 `createDatabase` 里显式传 `ssl: { rejectUnauthorized: true }`。
  2. 本地开发用 `DATABASE_REQUIRE_SSL=false` 显式关闭。
  3. 生产启动时若 URL 不含 `sslmode=require` 且未显式关闭，启动失败。

---

## Medium

### M1. 连接池 `max=10` 硬编码默认，生产无推荐值

- **文件**：`packages/database/src/database.ts:16-21`
- **代码片段**：
  ```ts
  export const DATABASE_POOL_DEFAULTS = Object.freeze({
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statementTimeoutMillis: 30_000,
  });
  ```
- **业务影响**：API + Worker 两个进程 × 10 = 20 连接，对 PG 默认 `max_connections=100` 尚可，但如果扩容到 5 个 API 副本就会到 50。代码注释自己也承认"不随环境变化"。
- **CWE**：N/A（运维反模式）
- **修复建议**：在部署文档给出推荐公式 `max = (PG max_connections - 15) / 副本数`，并在 `parseRuntimeConfig` 里对生产环境 `DATABASE_POOL_MAX` 缺失时打 warn。

### M2. 目录搜索 `ilike '%q%'` 前导通配，trgm 索引无法完全覆盖

- **文件**：`packages/server/src/catalog/catalog.repository.ts:129-152`
- **代码片段**：
  ```ts
  const trgmSimilar = sql`metadata.search_name % ${queryText}`;
  const nameFuzzy = sql`metadata.search_name ilike ${fuzzy}`;   // fuzzy = `%${q}%`
  const summaryFuzzy = sql`metadata.search_summary ilike ${fuzzy}`;
  ```
- **业务影响**：0043 建了 `pg_trgm` GIN 索引（`catalog_search_name_trgm` 等），`%` 相似度运算符可以用索引。但 `ilike '%q%'` 前导通配在 PG 里**无法用 B-tree 索引**，trgm GIN 可以加速 `%` 运算符但对 `ilike '%q%'` 的加速取决于数据分布；当 `q` 很短（1-2 字符）时仍可能退化为全表扫。
- **CWE**：N/A（性能反模式）
- **修复建议**：短查询（len<3）直接走 trgm `%` 分支，不走 ilike；或对 `search_summary` 也建 trgm GIN（0043 已建，需确认）。

### M3. `portal.repository.ts` 40+ 处裸 `sql\`...\`` 模板，维护风险高

- **文件**：`packages/server/src/portal/portal.repository.ts:215,241,285,320,355,387,421,647,675,701,719,741,776,842,908,922,968,990,1007,1039,1057,1077,1100,1161,1180,1202,1211,1221,1229,1245,1286,1302,1387`
- **代码片段**：见上述 grep 结果。
- **业务影响**：所有用户输入都走 `${...}` 参数绑定，**当前无 SQL 注入**；但 40+ 处裸 SQL 意味着任何一处维护者手滑把字符串拼接进来就会变成注入点。动态表名/列名通过 `sql.table(config.table)` / `sql.ref(config.id)` 走白名单，是安全的。
- **CWE**：N/A（可维护性风险）
- **修复建议**：新代码优先用 Kysely query builder；对必须裸 SQL 的复杂 CTE，加单元测试覆盖参数绑定路径。

### M4. `notification.createForEvent` 存在 TOCTOU 窗口（虽有 unique 兜底）

- **文件**：`packages/server/src/notification/notification.service.ts:29-56`
- **代码片段**：
  ```ts
  const existing = await this.repository.findByIdempotencyKey(idempotencyKey);
  if (existing !== null) return existing;
  const notification = await this.repository.withTransaction(async (repository) => {
    const current = await repository.findByIdempotencyKey(idempotencyKey);
    if (current !== null) return current;
    return repository.create({ ... });  // 依赖 notifications.idempotency_key unique 兜底
  });
  ```
- **业务影响**：0005 migration 给 `notifications.idempotency_key` 建了 unique 约束，并发双写会有一个抛 23503。但 service 层没 catch unique violation，会直接 500 返回给上游 outbox handler。
- **CWE**：CWE-362（Concurrent Execution using Shared Resource with Improper Synchronization）
- **修复建议**：`create` 里 `onConflict(idempotency_key).doNothing()` + `returning`，冲突时再 select 一次；service 层不抛 500。

### M5. `outbox_events.last_error` 长度 128 可能截断

- **文件**：`packages/database/src/migrations/0001_system_foundation.ts:25`
- **代码片段**：
  ```ts
  .addColumn("last_error", "varchar(128)")
  ```
- **业务影响**：outbox handler 抛错时 `errorCode` 经过 `sanitizeErrorCode` 正则 `^[A-Z][A-Z0-9_]{0,63}$` 过滤，最长 64，目前够。但如果未来想把异常 message 落库，128 会截断。
- **修复建议**：改 `text` 或 `varchar(512)`，低优先级。

### M6. `application.service.ts` 版本重复检查是 check-then-insert

- **文件**：`packages/server/src/application/application.service.ts:462-466`
- **代码片段**：
  ```ts
  const versions = await this.repository.listVersions(applicationId);
  if (versions.some((v) => v.version === input.version)) {
    throw new Error("VERSION_ALREADY_EXISTS");
  }
  return this.repository.withTransaction(async (repository) => {
    const version = await repository.createVersion({ ... });
  ```
- **业务影响**：0003 migration 建了 `application_versions_application_id_version_unique` 唯一约束（line 60），所以并发双写会有一个撞 unique。但 service 层没把 23503 翻译成 `VERSION_ALREADY_EXISTS`，会直接 500。
- **修复建议**：catch `err.code === '23505'` 后抛业务错误。

---

## Low

### L1. `demo-seed.ts` 硬编码员工 ID `DEMO-EMPLOYEE` / `DEMO-SUPER-ADMIN`

- **文件**：`packages/database/src/demo-seed.ts:65-79`
- **说明**：这两个 ID 是字符串主键，一旦 seed 在生产跑过，员工表里就会留下这两行。与 H2 联动风险。

### L2. `employees.password_hash` 长度 255 足够

- **文件**：`packages/database/src/migrations/0002_identity_organization_authorization.ts:30`
- **说明**：bcrypt 哈希 60 字符、argon2 约 100 字符，255 够。无问题，仅记录。

### L3. `llm_api_keys.key_hash` HMAC-SHA256 存储正确

- **文件**：`packages/database/src/migrations/0056_llm_gateway_foundation.ts:39,56-58`
- **说明**：`key_hash varchar(64)` = SHA-256 hex 长度，`key_prefix` 仅供展示，明文只在创建响应里出现一次。✅

### L4. `portal-app-reconciliation` 是 CLI 运维工具，非运行时反向同步

- **文件**：`packages/database/src/portal-app-reconciliation.ts`、`portal-app-reconciliation-runner.ts`、`scripts/reconcile-portal-apps.mts`
- **说明**：
  - 纯函数 `planPortalAppReconciliation` 不碰 DB。
  - runner 用 CAS `update applications set ... where status = before.status and current_version_id is not distinct from ...`，并发安全。
  - 写 `security_audit_events` + `outbox_events` 留痕，幂等键 `application.reconciled:${batchId}:${appId}`。
  - 由 `pnpm reconcile:portal-apps` 手动触发，不在 API/Worker 启动链路里。
  - **不会把 portal 表数据反向写回主库**，只修 `applications` 表的 status/current_version_id/pending_version_id。

### L5. 迁移整体幂等，无生产数据丢失操作

- **说明**：
  - 54 个 migration 中没有 `DROP TABLE` 在 up() 里（down() 里的 drop 是迁移回退，正常生产不跑 down）。
  - 0015 `drop column if exists employee_number` 在 down() 里，up() 只 add column。
  - 0055 注释明确说明"曾在开发库被应用过旧版，所有 DDL 用 if not exists 幂等"。
  - 0024 改 outbox status check 是 drop + add，无锁表风险（小表）。

### L6. outbox claim 用 `clock_timestamp()` 修正时钟偏差

- **文件**：`packages/database/src/outbox/outbox-store.ts:118-130`
- **说明**：注释详细记录了"写入用应用时钟 new Date()、claim 用 now() 比较导致事件永久跳过"的事故，已改用 `clock_timestamp()`。✅

### L7. 敏感字段全部哈希存储

- **文件**：
  - `employees.password_hash`（bcrypt/argon2）
  - `password_reset_challenges.token_hash`
  - `login_challenges.nonce_hash`
  - `dingtalk_sso_transactions.state_hash` / `browser_context_binding_hash` / `handoff_token_hash`
  - `request_replay_nonces.nonce_hash`
  - `llm_api_keys.key_hash`（HMAC-SHA256）
- **说明**：唯一例外是 H1 的 `user_sessions.session_id`。

### L8. `application_likes` / `application_ratings` / `ai_demand_likes` 唯一约束齐全

- **说明**：
  - `application_likes (application_id, employee_id)` unique（0040）
  - `application_ratings (application_id, employee_id)` unique（0004:188）
  - `ai_demand_likes (demand_id, employee_id)` PK（0006:138）
  - `ai_demand_comment_likes (comment_id, employee_id)` PK（0014:18）
  - `portal_favorites (employee_id, resource_type, resource_id)` unique（0053:163）
  - `portal_app_hunt_votes (period_id, employee_id)` partial unique where active=true（0054）
  - 软删除与唯一约束冲突问题已通过 partial unique index 解决。✅

---

## Info（已正确实现，记录备查）

- I1. outbox claim 用 `FOR UPDATE SKIP LOCKED` + CAS（status+claimed_by+attempts），多 worker 安全。
- I2. demand claim 用 `owner_employee_id IS NULL` + `version=expectedVersion` 双 CAS。
- I3. 所有跨表写操作（interaction/demand/application/notification service）都包在 `withTransaction` 里。
- I4. `init:production` 只跑 `pnpm migrate`，不跑 seed（`package.json:29`）。
- I5. `apps/api/src/main.ts`、`apps/worker/src/main.ts` 启动时不自动 seed。
- I6. 连接池 `pool.on('error')` 监听器已注册，避免空闲连接错误打挂进程。
- I7. `statement_timeout=30s` 兜底防慢查询拖死连接。
- I8. 0055 补了 `application_audiences.application_id`、`departments.parent_department_id`、`employee_roles.role_code`、`roles.permissions` GIN 索引。
