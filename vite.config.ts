import basicSsl from "@vitejs/plugin-basic-ssl";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// 局域网设备访问时以 HTTPS 提供安全上下文（crypto.subtle 仅在该上下文中可用）。
// 仅在显式设置 VITE_DEV_HTTPS=1 时启用，避免影响 docker 开发流（nginx 以 HTTP 反代 web）。
const enableHttps = process.env.VITE_DEV_HTTPS === "1";

const contractsEntry = fileURLToPath(
  new URL("./src/contracts-snapshot/index.ts", import.meta.url),
);

export default defineConfig(({ mode }) => ({
  base: "/console/",
  resolve: {
    alias: {
      "@ai-hub/contracts": contractsEntry,
    },
  },
  plugins: [react(), tailwindcss(), ...(enableHttps ? [basicSsl()] : [])],
  // 生产构建剥离 console/debugger，避免日志泄露内部路径、参数与用户数据到浏览器。
  // 开发/测试保留 console 便于调试。
  ...(mode === "production"
    ? { esbuild: { drop: ["console", "debugger"] as Array<"console" | "debugger"> } }
    : {}),
  server: {
    host: true,
    proxy: {
      "/internal": "http://localhost:3001",
    },
  },
  build: {
    // 单页应用只有 index.html 一个入口；src/preview/ 下的预览组件不被
    // main.tsx 引用，不会进入产物。显式声明 input 防止误加多余入口。
    rollupOptions: {
      input: fileURLToPath(new URL("./index.html", import.meta.url)),
    },
  },
  test: {
    // jsdom + antd portal 在本机串行渲染偏慢；断言与权限校验不放宽，仅放宽
    // 单条用例的等待上限，避免受环境 CPU 争用影响误判超时。
    testTimeout: 30_000,
    // Ant Design portal/table 在 jsdom 中共享 window 资源；串行文件执行
    // 避免并行 worker 争用导致偶发超时和未处理的 portal cleanup。
    fileParallelism: false,
    alias: {
      "@ant-design/icons": fileURLToPath(
        new URL("./src/test/icons.tsx", import.meta.url),
      ),
      "echarts-for-react": fileURLToPath(
        new URL("./src/test/echarts.tsx", import.meta.url),
      ),
    },
    environment: "./src/test/environment.ts",
    include: ["src/**/*.test.tsx"],
    setupFiles: ["./src/test/setup.ts"],
  },
}));
