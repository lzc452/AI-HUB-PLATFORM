/**
 * W02 构建产物与部署配置断言（只读，独立模式）。
 *
 * 前置：`pnpm build` 已生成 `dist/`。
 * 校验项：
 *   1. `dist/index.html` 存在，且资源引用落在 `/console/` base 下；
 *   2. Vite base、Router basename、Nginx 回退三者一致（`/console/`）；
 *   3. Nginx 提供 `/healthz` 与 `/console/` SPA 回退；
 *   4. 产物 chunk 不包含跨仓 / 后端源码标记（SERVER、PORTAL、apps/api、apps/worker、
 *      packages/server、packages/database）。
 *
 * 退出码：0 全部通过；1 存在不一致。本脚本不读取主副本、不引用 SERVER 源码。
 */

import { readFile, readdir, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");

const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

async function readText(relPath) {
  return readFile(path.join(repoRoot, relPath), "utf8");
}

// 1. 产物入口存在且 base 一致
const indexPath = path.join(repoRoot, "dist", "index.html");
try {
  await access(indexPath);
} catch {
  failures.push("缺少产物 dist/index.html（请先执行 pnpm build）");
  process.exit(1);
}

const indexHtml = await readFile(indexPath, "utf8");
check(
  indexHtml.includes("/console/assets/"),
  "dist/index.html 资源引用未使用 /console/ base",
);

// 2. 三处配置一致
const viteConfig = await readText("vite.config.ts");
check(
  /base:\s*"\/console\/"/.test(viteConfig),
  "vite.config.ts 未配置 base: \"/console/\"",
);

const routerBase = await readText("src/router/base.ts");
check(
  /CONSOLE_BASENAME\s*=\s*"\/console"/.test(routerBase),
  "src/router/base.ts CONSOLE_BASENAME 不是 \"/console\"",
);

const nginxConf = await readText("infra/docker/web.nginx.conf");
check(nginxConf.includes("/healthz"), "nginx 配置缺少 /healthz");
check(
  nginxConf.includes("location /console/"),
  "nginx 配置缺少 /console/ SPA 回退 location",
);
check(
  nginxConf.includes("@console_index"),
  "nginx 配置缺少 SPA 回退 named location",
);

// 3. 产物不携带跨仓 / 后端标记
const CROSS_REPO_TOKENS = [
  "AI-HUB-SERVER",
  "AI-HUB-PORTAL",
  "apps/api",
  "apps/worker",
  "packages/server",
  "packages/database",
];

async function walkFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walkFiles(abs)));
    else files.push(abs);
  }
  return files;
}

const distDir = path.join(repoRoot, "dist");
const distFiles = await walkFiles(distDir);
const textFiles = distFiles.filter((file) =>
  /\.(js|css|html|json)$/.test(file),
);

for (const file of textFiles) {
  const content = await readFile(file, "utf8");
  for (const token of CROSS_REPO_TOKENS) {
    if (content.includes(token)) {
      failures.push(
        `产物 ${path.relative(repoRoot, file)} 含跨仓标记 ${token}`,
      );
    }
  }
}

if (failures.length === 0) {
  console.log("[verify-artifacts] PASS（产物入口、base/路由/nginx 一致，无跨仓标记）");
  process.exit(0);
}

for (const failure of failures) console.error(`  ✗ ${failure}`);
console.error(`[verify-artifacts] FAIL：${failures.length} 项不一致`);
process.exit(1);
