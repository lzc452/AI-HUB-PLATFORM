ARG NODE_IMAGE=node:24.15.0-bookworm-slim

FROM ${NODE_IMAGE} AS workspace
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@10.34.5 --activate
COPY . .
RUN pnpm install --frozen-lockfile

FROM workspace AS development
CMD ["pnpm", "--filter", "@ai-hub/worker", "dev"]

FROM workspace AS production
ENV NODE_ENV=production
# 编译产物仅用于类型检查/类型导出；运行时通过 worker 自带的 @swc-node/register
# （已移入 dependencies）直接加载 TS 源码，与 api 启动方式一致。
RUN pnpm --filter @ai-hub/worker build \
  && pnpm prune --prod \
  && useradd -m -u 1001 appuser
RUN chown -R appuser:appuser /workspace
USER appuser
# prune --prod 后 tsx（root devDep）被移除；worker 通过 @swc-node/register 加载。
CMD ["pnpm", "--filter", "@ai-hub/worker", "start"]
