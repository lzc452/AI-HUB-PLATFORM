# AI Hub 平台

本仓为 AI Hub Console 前端（React SPA，部署在 `/console/` 路径）。后端 API 与 outbox worker、数据库迁移、种子数据与容器编排均在独立的 `AI-HUB-SERVER` 仓，不在本仓范围内。支持的运行环境为 Node.js >18；Node.js 24.15.0 是仓库与 CI 的基础版本，包管理器经 corepack 使用 `pnpm@10.34.5`。

## 开发

### 安装 / 验证 / 构建

```powershell
# 安装依赖
corepack pnpm@10.34.5 install --frozen-lockfile

# 本地门禁：契约快照校验、类型、lint、测试、构建与产物校验
corepack pnpm@10.34.5 verify:local

# 仅构建（产物输出到 dist/）
corepack pnpm@10.34.5 build
```

本地联调启动 Vite 开发服务器：`corepack pnpm@10.34.5 dev`，`/internal` 请求代理到本机 API `127.0.0.1:3001`。

### 本地统一栈入口

三仓本地联调经 AI-HUB-SERVER 统一网关访问，Console 入口为 `http://127.0.0.1:18080/console/`。本机 8080 被既有 `deploy/sso-keycloak` 占用（禁止触碰），**8080 未验收，不得写成 8080 已通过**。三仓统一的安装、初始化、启动、登录、评测与停止步骤见 [AI-HUB-SERVER 本地统一栈运行手册](../AI-HUB-SERVER/docs/runbooks/local-stack-runbook.md)。

以下凭据仅用于本地开发与测试，严禁在生产环境使用。V1 仅分发 `employee` 与 `super_admin` 两种角色；其余预置角色（如 `application_admin`、`demand_operator`、`organization_admin`）保留定义但不实施分发：

| 员工 ID            | 角色          | 密码                    |
| ------------------ | ------------- | ----------------------- |
| `DEMO-EMPLOYEE`    | `employee`    | `Demo-Employee-2026!`   |
| `DEMO-SUPER-ADMIN` | `super_admin` | `Demo-SuperAdmin-2026!` |

完整演示账号口径见 `../AI-HUB-SERVER/docs/local-demo-data.md`。

## GitHub 交付工作流

开发工作通过 `development` 分支集成，通过 `main` 分支发布。请使用阶段级 `feature/phase-XX-*` 分支，每个任务保持一个 Conventional Commit，并在阶段推进过程中持续更新一个草稿 PR。功能 PR 通过 squash 合并进入 `development`；发布分支通过 release PR 进入 `main`。必要的门禁、评审证据、回滚流程与命名规则请参见[分支与交付指南](docs/development/git-branching.md)和[PR 模板](.github/pull_request_template.md)。

GitHub Actions 是权威的 CI/CD 平台。PR 必须通过 `verify` 与 `container-smoke` 检查。语义化版本标签会将不可变的 SHA 镜像发布到 GHCR，并附带包含镜像摘要、SBOM 与供应链证明的发布清单。生产发布审批由 `production` GitHub Environment 保护。

## 项目文档

- [文档总索引](docs/README.md)
- [当前完整需求基线与业务链路](docs/requirements/README.md)
- [需求—实现—测试追踪矩阵](docs/requirements/traceability.md)
- [统一验收手册与发布门禁](docs/requirements/acceptance.md)
- [开发指南](docs/development/README.md)
- [历史设计与阶段计划](docs/superpowers/README.md)
- [阶段 1 基础计划](docs/superpowers/plans/2026-07-31-ai-hub-phase-01-foundation.md)
- [Windows Docker Compose 指南](docs/development/windows-docker-compose.md)
- [跨设备开发指南](docs/development/cross-device-development.md)
- [分支、交付与历史迁移](docs/development/git-branching.md)
- [ADR 0001：React SPA 与 NestJS 模块化单体](docs/adr/0001-modular-monolith.md)
- [ADR 0002：PostgreSQL 事务性 outbox](docs/adr/0002-postgres-outbox.md)
- [ADR 0003：Garage 对象存储](docs/adr/0003-garage-object-storage.md)
