# AI-HUB-PLATFORM 只读基线验证报告

> 角色：后端测试伙伴（只读基线验证）
> 目的：为后续逐项开发区分「既有基线失败」与「新增回归」。本报告只记录基线状态，不修复任何失败。

## 1. 执行元信息

| 项目 | 值 |
|---|---|
| 仓库路径 | `D:\workspace\AI-HUB-PLATFORM` |
| 执行时间 | 2026-11-24 19:04:01 ~ 19:12:57（UTC+8，Asia/Shanghai） |
| 当前分支 | `feature-doubao-work-develop` |
| HEAD（完整） | `46d9eef7715a80d3bdfbc36c2f709cc05c592e4c` |
| HEAD（短） | `46d9eef` |
| 要求基点 | `46d9eef` —— 与当前 HEAD **一致** |
| 最近提交 | `46d9eef fix(admin-web): 修复 typecheck 回归（vite esbuild 类型与员工角色回显导入路径）` |
| Node 版本 | `v22.23.2` |
| 全局 pnpm | `11.20.0`（位于 `D:\Applications\nodejs\pnpm.CMD`，corepack 代理） |
| 项目声明包管理器 | `pnpm@10.34.5`（`package.json` → `packageManager`） |
| `node_modules` | 已存在（未执行安装/升级/重建） |

### 1.1 包管理器版本绕行（未安装、未改配置）

直接调用全局 `pnpm` 被版本闸门拦截，未通过 `pnpm install` 或修改 `package.json` / lockfile 解决：

- 首次命令 `pnpm --dir ... typecheck` 退出码 1，报错：`This project is configured to use 10.34.5 of pnpm. Your current pnpm is v11.20.0`。
- corepack 本地缓存中已存在 pnpm `10.34.5`（未联网下载），后续所有门禁命令均直接调用该缓存副本：

```
node "C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs" --dir "D:\workspace\AI-HUB-PLATFORM" <script>
```

- 未执行 `pnpm install` / `pnpm add` / 锁file 更新；未升级任何依赖。

## 2. 工作树保护说明

### 2.1 执行前 / 执行后 Git 状态（两次复核一致）

```
?? SECURITY_AND_PRODUCTION_AUDIT.md
?? artifacts/
?? docs/page-deploy-design.md
```

- 已跟踪文件：**无任何修改**（`git diff --stat` 为空）。
- 未跟踪内容（用户既有工作，原样保留，未读写其内容做改动）：
  - `SECURITY_AND_PRODUCTION_AUDIT.md`
  - `artifacts/`（既有文件：`database-findings.md`、`database-schema-overview.md`）
  - `docs/page-deploy-design.md`
- HEAD 在执行前后均为 `46d9eef7715a80d3bdfbc36c2f709cc05c592e4c`。

### 2.2 本次明确禁止并遵守的动作

- 未执行 `git reset` / `git checkout` / `git clean` / `git stash`；
- 未改源码、测试、配置、lockfile；未做任何 Git 提交；未写飞书；
- 未执行 `migrate` / `seed` / `verify`；未连数据库；未起真实写链路；未联网拉依赖或 CVE。

## 3. 项目记忆恢复（只读）

按 `project-memory-management` 三层策略读取，`.ai-memory/` 下无 `project_memory.md` / `handoff.md`，仅有以下当日日志：

- `.ai-memory/20260825/daily.md`：记录当时全仓 `pnpm lint`、`pnpm verify` 被未触及的 Web 未使用变量与既有格式问题阻断；定向范围内 lint/format 通过。
- `.ai-memory/20260826/daily.md`：`pnpm lint` 仍仅被 Web 13 个既有未使用变量阻断；`pnpm verify` 仍仅被 7 个既有格式问题阻断。
- `.ai-memory/20260827/daily.md`：存量 Web 未使用变量与格式警告仍未触及。
- `.ai-memory/20260828/daily.md`：通知系统收尾时记录 server 476/476、api 87/87、web 346/346、api 21 场景接线 21/21 等测试计数（**该计数为 2026-08-29 前后旧状态，本次未在当前 HEAD 复跑，不能当作当前基线**）。

## 4. 门禁命令逐项结果

> 说明：`turbo` 首次运行为缓存命中（FULL TURBO）；为取得当前工作树的新鲜证据，typecheck 与 lint 均追加 `--force` 绕过缓存重跑。boundaries 为 dependency-cruiser 直接执行，不经 turbo 缓存。

### 4.1 `pnpm typecheck` —— 通过（EXIT=0）

- 完整命令（强制重跑）：

```
node "C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs" --dir "D:\workspace\AI-HUB-PLATFORM" typecheck --force
```

- 退出码：**0**
- 结果：`Tasks: 9 successful, 9 total`；`Cached: 0 cached, 9 total`；耗时 `1m24.2s`
- 覆盖 9 个包：`@ai-hub/api`、`@ai-hub/config`、`@ai-hub/contracts`、`@ai-hub/database`、`@ai-hub/server`、`@ai-hub/testing`、`@ai-hub/ui`、`@ai-hub/web`、`@ai-hub/worker`
- 关键错误：无（无 tsc 报错输出）。
- 备注：首次不带 `--force` 的运行为 9/9 缓存命中，结果一致。

### 4.2 `pnpm boundaries` —— 通过（EXIT=0）

- 完整命令：

```
node "C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs" --dir "D:\workspace\AI-HUB-PLATFORM" boundaries
```

- 实际脚本：`dependency-cruiser apps packages --config dependency-cruiser.cjs`
- 退出码：**0**
- 结果：`✔ no dependency violations found (745 modules, 2046 dependencies cruised)`
- 关键错误：无。

### 4.3 `pnpm lint` —— 通过（EXIT=0）

- 完整命令（强制重跑）：

```
node "C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs" --dir "D:\workspace\AI-HUB-PLATFORM" lint --force
```

- 实际脚本：`turbo run lint`（各包 `eslint src` / `eslint src test`）
- 退出码：**0**
- 结果：`Tasks: 9 successful, 9 total`；`Cached: 0 cached, 9 total`；耗时 `1m10.8s`
- 关键错误：无（无 eslint 报错输出）。
- 备注：首次不带 `--force` 的运行为 9/9 缓存命中，结果一致。2026-08 日志中记录的 Web 未使用变量阻断，在当前 HEAD 的强制重跑中**未复现**。

### 4.4 `pnpm test` —— 整体停用（数据库触达边界），仅执行离线子集

#### 4.4.1 根脚本构成（`package.json`）

```
"test": "node --test scripts/*.test.mjs && turbo run test --concurrency=1"
```

分为两段：① Node 原生脚本单元测试（离线）；② turbo 聚合各包 vitest（含数据库背靠背套件）。

#### 4.4.2 第①段：离线脚本单元测试 —— 通过（EXIT=0）

- 完整命令（在仓库根目录执行）：

```
node --test scripts/*.test.mjs
```

- 退出码：**0**
- 结果：`# tests 36` / `# pass 36` / `# fail 0` / `# skipped 0`；耗时 `9079.01ms`
- 覆盖：`api-data-config`、`boundaries-config`、`check-web-tooling-node-compat`、`check-workspace`、`ci-config`、`dev-api-migration`、`repository-governance`、`seed-demo-accounts`、`seed-demo-business`、`verify` 等脚本测试。
- 离线性核对：
  - `dev-api-migration.test.mjs` 通过临时目录注入假 `pnpm` shim（`AI_HUB_TEST_PNPM_LOG` / `AI_HUB_TEST_MIGRATE_EXIT`），不执行真实 migrate；
  - `seed-demo-*.test.mjs` 在删除 `DATABASE_URL` 的环境下断言「缺少配置即拒绝执行」，不连库；
  - `verify.test.mjs` 全部 mock `run`，其中 stderr 打印的「已跳过真实依赖套件：docker daemon 不可用」是**用例内模拟输出**，不是本次真实探测结果。

#### 4.4.3 第②段：`turbo run test` —— **未执行（停止项）**

- 停止原因：该段会收集并执行连接真实 PostgreSQL 的背靠背套件；本次约束为不连数据库、不起真实写链路，故不擅自运行。
- 环境核对：当前 shell `TEST_DATABASE_URL` 为空、`DATABASE_URL` 未设置；`docker` CLI（Rancher Desktop）启动被拒绝，守护进程不可用。

**证据链：**

1. `packages/testing/src/postgres-test-container.ts`：`startPostgresTestContainer()` 在无 `TEST_DATABASE_URL` 时通过 testcontainers 启动 `postgres:18.4-bookworm` 容器；有 `TEST_DATABASE_URL` 时直连该库。无「缺库即 skip」守卫。
2. `apps/api/vitest.config.ts`：`include: ["test/**/*.ts"]`，仅排除 `reset-database.ts` 与 `input-validation.e2e-spec.ts`；默认 `vitest run` 会收集下列 real/integration 文件。
3. `packages/database` 无独立 vitest 配置，默认收集 `**/*.{test,spec}.ts`，下列 integration 文件同样被收集。
4. `turbo.json`：`test` 任务声明 `env: ["TEST_DATABASE_URL"]`。
5. `scripts/verify.mjs` 第 18-29 行将 `pnpm test:api-data` 单列为容器背靠背命令；但其注释同时表明 verify 在无 Docker 时仅跳过该套件，默认 `pnpm test` 中的其他 integration/real 文件仍按上述配置被收集。

**停用的数据库背靠背文件清单（本次均未运行）：**

`apps/api/test/`（13 个 real e2e + 8 个 integration）：

- `application-admin-pagination.real.e2e-spec.ts`
- `application.real.e2e-spec.ts`
- `demand-attachment-security.real.e2e-spec.ts`
- `demo-accounts.real.e2e-spec.ts`
- `identity-role-permissions-jsonb.real.e2e-spec.ts`
- `identity-role-status.real.e2e-spec.ts`
- `login-challenge.real.e2e-spec.ts`
- `notification-permissions.real.e2e-spec.ts`
- `phase5.real.e2e-spec.ts`
- `phase6.real.e2e-spec.ts`
- `portal-application-consistency.real.e2e-spec.ts`
- `portal-audience.real.e2e-spec.ts`
- `review-queue-cas.real.e2e-spec.ts`
- `swagger.real.e2e-spec.ts`
- `catalog-delivery-qr.integration.test.ts`
- `catalog-interaction-fields.integration.test.ts`
- `catalog-search.integration.test.ts`
- `model-service-gateway-stream.integration.test.ts`
- `model-service-gateway.integration.test.ts`
- `model-service-key.integration.test.ts`
- `model-service-usage.integration.test.ts`

`packages/database/src/`（9 个，均 import `startPostgresTestContainer`）：

- `analytics-schema.integration.test.ts`
- `catalog-schema.integration.test.ts`
- `demand-schema.integration.test.ts`
- `demo-business-seed.integration.test.ts`
- `demo-seed.integration.test.ts`
- `identity-authorization-integrity.integration.test.ts`
- `portal-app-reconciliation.integration.test.ts`
- `outbox/outbox-store.clock-semantics.spec.ts`
- `outbox/outbox-store.integration.test.ts`

#### 4.4.4 未执行的其他命令（约束范围外）

| 命令 | 原因 |
|---|---|
| `pnpm migrate` / `scripts/migrate.mts` | 数据库迁移，禁止执行 |
| `pnpm seed:demo-accounts` / `seed:demo-business` / `seed:demo-data` | 写库种子，禁止执行 |
| `pnpm verify` | 任务明确禁止；且其编排含 `build`、compose 配置校验与背靠背套件 |
| `pnpm test:api-data` | 真实 PostgreSQL API 回归（`*.real.e2e-spec.ts`） |
| `pnpm test:input-validation` | 非本次规定门禁；代码审查见其使用 mock 仓储、未见直连 DB，但未实测 |
| `pnpm build` / `dev:services` / `dev:api` / `dev:web` / `dev:worker` | 构建/起服务，非本次基线门禁 |
| `docker compose ... config` / 容器构建 | 未执行 |

## 5. 既有基线失败判定证据

### 5.1 本次在当前 HEAD 实测到的状态

| 门禁 | 结果 | 是否存在既有失败 |
|---|---|---|
| typecheck | 9/9 通过（强制重跑，无缓存） | 未观察到既有类型错误 |
| boundaries | 0 违规（745 模块 / 2046 依赖） | 未观察到既有分层违规 |
| lint | 9/9 通过（强制重跑，无缓存） | 未观察到既有 ESLint 错误 |
| 脚本离线单测 | 36/36 通过 | 未观察到既有脚本测试失败 |

### 5.2 历史记忆与当前状态的对照

- 2026-08-25 ~ 27 日志记录的「Web 13 个未使用变量阻断 lint」「7 个格式问题阻断 verify」属于**当时旧基线**；当前 HEAD 强制 lint 重跑为绿，未见同类阻断。该历史问题是否在后续提交中彻底修复，本次未逐文件回溯提交历史，仅以当前工作树实测为准。
- 2026-08-28/29 记录的 server/api/web/worker 测试通过数为旧状态，本次未复跑，**不计入当前基线证据**。

### 5.3 无法判定的部分

- 所有数据库背靠背 vitest 套件（4.4.3 清单）本次未运行：**既不能判定通过，也不能判定存在既有失败**。后续若这些套件报错，需先对照本清单确认是否为该套件固有环境/数据问题，再判为新增回归。
- 运行时行为、真实联调、外部 LLM/钉钉/ClamAV/S3 等链路**均未验证**。

## 6. 后续开发必须复跑的最小门禁

### 6.1 离线即可运行（不依赖数据库 / Docker）

在与本次相同的只读前提下，改动提交前应复跑：

```
# 包管理器须为 10.34.5；若全局 pnpm 被 11.x 占用，沿用 1.1 的缓存副本调用方式
pnpm typecheck
pnpm boundaries
pnpm lint
node --test scripts/*.test.mjs
```

判定口径：任一命令退出码非 0 即为门禁失败；需区分失败属于本次改动还是 5.3 节未覆盖的既有盲区。

### 6.2 需要数据库 / 容器环境（准备好 TEST_DATABASE_URL 或 Docker 后执行）

```
pnpm test                  # turbo 聚合 vitest，含 api/database integration 与 real e2e
pnpm test:api-data         # 真实 PostgreSQL API 回归
pnpm test:input-validation  # 输入校验 e2e（mock 仓储，建议随离线门禁一起跑）
pnpm verify                # 完整编排：format:check、lint、typecheck、boundaries、test、
                           # input-validation、build、文档链接、仓库治理、compose 配置 + api-data
```

- 6.2 节在未提供 PostgreSQL（`TEST_DATABASE_URL` 或可用 Docker 守护进程）前**不得强行运行**；此时基线结论以 6.1 节离线结果为准。
- 环境提醒：项目 `packageManager` 锁定 pnpm `10.34.5`；全局 pnpm 11.20.0 会被版本闸门拦截，勿用 `--pm-on-fail` 跳过该闸门后直接跑，应切换到 10.34.5。

## 7. 未验证项与限制声明

- 本报告仅覆盖静态检查（typecheck / boundaries / lint）与离线脚本单测；**未验证**应用能否启动、API/Worker 运行时是否正常、数据库迁移与种子是否可用、真实 PostgreSQL 集成与 E2E 是否通过、外部服务（LLM 网关、钉钉 SSO、ClamAV、对象存储、Prometheus）连通性、容器镜像构建与部署。
- 未执行任何写库、写外部服务或真实联调动作；测试过程未产生业务数据。
- turbo 缓存：首次 typecheck/lint 为缓存命中，已用 `--force` 重跑复核；boundaries 与脚本单测不经 turbo 缓存。
- 原始日志留存于本次代理工作区 `logs/` 目录（`01-typecheck.log`、`01-typecheck-force.log`、`02-boundaries.log`、`03-lint.log`、`03-lint-force.log`、`04-test-scripts-only.log`），未写入项目仓库。

## 8. 基线结论（精炼）

- 分支 `feature-doubao-work-develop` @ `46d9eef`，工作树除 3 项既有未跟踪内容外干净；本次未改动任何受版本控制的文件。
- 离线静态基线：**typecheck 9/9 通过、boundaries 0 违规、lint 9/9 通过、脚本离线单测 36/36 通过**，未发现既有静态失败。
- 数据库背靠背套件与运行时/真实联调：**未验证**，属待补盲区；后续开发新增失败需先排除该盲区再判定回归。
