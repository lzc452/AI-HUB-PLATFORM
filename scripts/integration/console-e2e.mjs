// T02 Console 本地联调：真实浏览器检查登录守卫、管理员/普通员工权限差异、
// 后端无权限拒绝、关键页面、/console/ 深链与上传下载。
//
// 用法：
//   node scripts/integration/console-e2e.mjs
// 环境变量：
//   BASE_URL       网关基址，默认 http://127.0.0.1:18080；
//                  可通过环境变量覆盖为其他本地入口。
//   OUT_DIR        证据目录，默认平级 AI-HUB-SERVER 的 local-evaluation/T02。
//   PLAYWRIGHT_MODULE_PATH  playwright 包路径（本机复用 AI-HUB-PORTAL 的安装）。
//   NO_EMULATION   置 1 时仅跑原生（不做 Origin 改写），用于复现原生阻断。
//
// 约束：只读浏览 + 预览型上传；不 reset/seed、不重启服务、不改共享 demo 基线。
//
// 关于 Origin 改写（emulated 阶段，仅兜底）：脚本先探测服务端接受的 Origin；
// 若与 BASE_URL 同源则全程 native 直连。仅当探测到 CSRF_ORIGIN_REQUIRED（本地栈
// 未配置 PUBLIC_ORIGIN）时，才在测试夹具网络层把 Origin 改写为服务端已配置源，
// 以兜底验证登录/权限/页面链路；不改服务端进程、不改数据库基线，也不构成生产源验收。

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(here, "../../..");
const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:18080";
const OUT_DIR =
  process.env.OUT_DIR ??
  join(workspace, "AI-HUB-SERVER/artifacts/local-evaluation/T02");
const RUN_EMULATION = process.env.NO_EMULATION !== "1";

const EMPLOYEE = {
  employeeId: "DEMO-EMPLOYEE",
  password: "Demo-Employee-2026!",
};
const ADMIN = {
  employeeId: "DEMO-SUPER-ADMIN",
  password: "Demo-SuperAdmin-2026!",
};

const SCREENSHOT_DIR = join(OUT_DIR, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

const cases = [];
const httpProbes = [];

function newCase(phase, id, role, kind, path) {
  const item = {
    phase,
    id,
    role,
    kind,
    path,
    startedAt: new Date().toISOString(),
    status: null,
    checks: [],
    console: [],
    pageErrors: [],
    failedRequests: [],
    screenshot: null,
    note: null,
  };
  cases.push(item);
  return item;
}

function check(item, name, pass, expected, actual) {
  item.checks.push({ name, pass: Boolean(pass), expected, actual });
}

function attach(page, item) {
  page.on("console", (m) => {
    item.console.push({ type: m.type(), text: m.text().slice(0, 300) });
  });
  page.on("pageerror", (e) => {
    item.pageErrors.push(String(e).slice(0, 300));
  });
  page.on("requestfailed", (r) => {
    item.failedRequests.push({
      kind: "network",
      method: r.method(),
      url: r.url(),
      error: r.failure()?.errorText ?? "requestfailed",
    });
  });
  page.on("response", async (r) => {
    if (r.status() >= 400) {
      let body = "";
      try {
        body = (await r.text()).slice(0, 300);
      } catch {
        body = "<unavailable>";
      }
      item.failedRequests.push({
        kind: "http",
        method: r.request().method(),
        status: r.status(),
        url: r.url(),
        body,
      });
    }
  });
}

async function navTexts(page) {
  return page
    .locator('[aria-label="主导航"] .ant-menu-title-content')
    .allInnerTexts()
    .catch(() => []);
}

async function visit(page, item, relPath, { waitMs = 900 } = {}) {
  const url = `${BASE_URL}${relPath}`;
  const resp = await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(waitMs);
  item.status = resp?.status() ?? 0;
  item.finalUrl = page.url();
  item.title = await page.title().catch(() => "");
  item.bodyText = (
    await page
      .locator("body")
      .innerText()
      .catch(() => "")
  ).slice(0, 1200);
  item.nav = await navTexts(page);
  return item;
}

async function screenshot(page, item) {
  const file = `${item.id}.png`;
  await page.screenshot({ path: join(SCREENSHOT_DIR, file) });
  item.screenshot = `screenshots/${file}`;
}

async function api(page, method, path, options = {}) {
  return page.evaluate(
    async ({ method, path, body, file }) => {
      const headers = {};
      const mutating = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
      if (mutating) {
        const csrf = document.cookie
          .split("; ")
          .find((c) => c.startsWith("csrf_token="))
          ?.slice("csrf_token=".length);
        if (csrf) headers["x-csrf-token"] = csrf;
        headers["x-request-nonce"] = crypto.randomUUID();
        headers["x-request-timestamp"] = new Date().toISOString();
      }
      let payload;
      if (file) {
        const fd = new FormData();
        fd.append(
          file.field,
          new File([file.content], file.name, { type: file.type }),
        );
        payload = fd;
      } else if (body !== undefined) {
        headers["content-type"] = "application/json";
        payload = JSON.stringify(body);
      }
      const r = await fetch(path, {
        method,
        credentials: "same-origin",
        headers,
        body: payload,
      });
      const text = await r.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      return {
        status: r.status,
        contentType: r.headers.get("content-type") ?? "",
        body: json ?? text.slice(0, 400),
      };
    },
    { method, path, body: options.body, file: options.file },
  );
}

async function login(page, item, account) {
  await page.goto(`${BASE_URL}/console/login`, {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  await page.waitForSelector('[aria-label="工号"]', { timeout: 10000 });
  await page.fill('[aria-label="工号"]', account.employeeId);
  await page.fill('[aria-label="密码"]', account.password);

  let loginResponse = null;
  page.on("response", async (r) => {
    if (r.url().includes("/login/password")) {
      try {
        loginResponse = { status: r.status(), body: await r.text() };
      } catch {
        loginResponse = { status: r.status(), body: "<unavailable>" };
      }
    }
  });

  await page.click('form[aria-label="登录表单"] button[type="submit"]');
  await page
    .waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15000 })
    .catch(() => {});

  const actorResp = await api(page, "GET", "/internal/identity/actor");
  item.loginResponse = loginResponse;
  item.actorStatus = actorResp.status;
  item.actor = actorResp.status === 200 ? actorResp.body : actorResp.body;
  return actorResp;
}

async function httpProbeNode(id, method, path, expectStatus) {
  const started = Date.now();
  try {
    const r = await fetch(`${BASE_URL}${path}`, { method, redirect: "manual" });
    const text = await r.text();
    const entry = {
      id,
      method,
      path,
      status: r.status,
      contentType: r.headers.get("content-type") ?? "",
      length: text.length,
      title: text.match(/<title>([^<]*)<\/title>/)?.[1] ?? null,
      hasRootDiv: text.includes('id="root"'),
      ms: Date.now() - started,
      expectStatus,
      pass: r.status === expectStatus,
    };
    httpProbes.push(entry);
    return entry;
  } catch (err) {
    const entry = {
      id,
      method,
      path,
      status: 0,
      error: String(err?.message ?? err),
      expectStatus,
      pass: false,
      ms: Date.now() - started,
    };
    httpProbes.push(entry);
    return entry;
  }
}

/** 探测服务端 CSRF 接受的 Origin（写操作越过 origin 校验即视为匹配）。 */
async function detectAcceptedOrigin() {
  const candidates = [
    BASE_URL,
    "http://localhost:18080",
    "https://localhost",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
  ];
  const evidence = [];
  for (const origin of candidates) {
    try {
      const r = await fetch(`${BASE_URL}/internal/identity/logout`, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: "{}",
      });
      const body = await r.text();
      const accepted = !body.includes("CSRF_ORIGIN_REQUIRED");
      evidence.push({
        origin,
        status: r.status,
        body: body.slice(0, 120),
        accepted,
      });
      if (accepted) return { origin, evidence };
    } catch (err) {
      evidence.push({
        origin,
        error: String(err?.message ?? err),
        accepted: false,
      });
    }
  }
  return { origin: null, evidence };
}

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  const candidates = [
    process.env.PLAYWRIGHT_MODULE_PATH,
    "playwright",
    join(workspace, "AI-HUB-PORTAL/node_modules/playwright"),
  ].filter(Boolean);
  for (const mod of candidates) {
    try {
      return req(mod);
    } catch {
      // 尝试下一个候选路径
    }
  }
  throw new Error(
    "未找到 playwright；请设置 PLAYWRIGHT_MODULE_PATH 指向已安装的 playwright 包",
  );
}

async function makeContext(browser, emulateOrigin) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "zh-CN",
  });
  if (emulateOrigin) {
    await context.route("**/internal/**", async (route) => {
      const headers = {
        ...route.request().headers(),
        origin: emulateOrigin,
      };
      await route.continue({ headers });
    });
  }
  return context;
}

async function main() {
  const playwright = loadPlaywright();
  const browser = await playwright.chromium.launch({ headless: true });

  const originProbe = await detectAcceptedOrigin();
  const baseOrigin = new URL(BASE_URL).origin;
  const nativeWorks = originProbe.origin === baseOrigin;
  const emulateOrigin = nativeWorks ? null : originProbe.origin;
  const PHASE = nativeWorks ? "native" : "emulated";
  const meta = {
    startedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    baseOrigin,
    note: "BASE_URL 默认 8080 仅为占位；本轮统一栈入口以实际运行值为准，证据不宣称 8080 已验收。",
    accounts: { employee: EMPLOYEE.employeeId, admin: ADMIN.employeeId },
    csrf: {
      nativeOriginAccepted: nativeWorks,
      acceptedOrigin: originProbe.origin,
      probe: originProbe.evidence,
      fallbackOriginRewrite: emulateOrigin,
    },
  };

  // 0. 匿名 HTTP 静态/SPA 回退探针（无 Cookie）
  await httpProbeNode("http-healthz", "GET", "/healthz", 200);
  await httpProbeNode("http-console-root", "GET", "/console/", 200);
  await httpProbeNode(
    "http-console-deep-delivery",
    "GET",
    "/console/applications/app-001/delivery",
    200,
  );
  await httpProbeNode("http-api-live", "GET", "/internal/health/live", 200);

  // 1. 匿名登录守卫（原生，无改写）
  {
    const context = await makeContext(browser, null);
    const page = await context.newPage();

    const anonMarket = newCase(
      "native",
      "anon-marketplace-guard",
      "anonymous",
      "guard",
      "/console/marketplace",
    );
    attach(page, anonMarket);
    await visit(page, anonMarket, "/console/marketplace", { waitMs: 600 });
    check(
      anonMarket,
      "redirect-to-login",
      anonMarket.finalUrl.includes("/console/login"),
      "/console/login",
      anonMarket.finalUrl,
    );
    await screenshot(page, anonMarket);

    const anonNotif = newCase(
      "native",
      "anon-notifications-guard",
      "anonymous",
      "guard",
      "/console/notifications",
    );
    attach(page, anonNotif);
    await visit(page, anonNotif, "/console/notifications", { waitMs: 600 });
    check(
      anonNotif,
      "redirect-to-login",
      anonNotif.finalUrl.includes("/console/login"),
      "/console/login",
      anonNotif.finalUrl,
    );
    await screenshot(page, anonNotif);

    await context.close();
  }

  // 2. 原生登录阻断复现：仅当服务端未接受网关回环源时记录 CSRF 阻断。
  if (!nativeWorks) {
    const context = await makeContext(browser, null);
    const page = await context.newPage();
    const item = newCase(
      "native",
      "native-employee-login-blocked",
      EMPLOYEE.employeeId,
      "login",
      "/console/login",
    );
    attach(page, item);
    await login(page, item, EMPLOYEE);
    check(
      item,
      "blocked-by-csrf",
      item.actorStatus === 401,
      "401 after blocked login",
      item.actorStatus,
    );
    const blockedBody = item.loginResponse?.body ?? "";
    check(
      item,
      "csrf-origin-rejected",
      blockedBody.includes("CSRF_ORIGIN_REQUIRED"),
      "CSRF_ORIGIN_REQUIRED",
      blockedBody.slice(0, 120),
    );
    item.note =
      "原生浏览器写操作被服务端 CSRF Origin 校验拦截；登录未建立会话。";
    await screenshot(page, item);
    await context.close();
  }

  if (!RUN_EMULATION && !nativeWorks) {
    await browser.close();
    return finalize(meta);
  }

  // 3. 功能联调阶段：原生源匹配则直连；否则在夹具层改写 Origin 兜底验证链路。
  let employeeAppId = null;
  let employeeChannels = [];

  {
    const context = await makeContext(browser, emulateOrigin);
    const page = await context.newPage();

    const loginCase = newCase(
      PHASE,
      "employee-login",
      EMPLOYEE.employeeId,
      "login",
      "/console/login",
    );
    attach(page, loginCase);
    await login(page, loginCase, EMPLOYEE);
    check(
      loginCase,
      "actor-200",
      loginCase.actorStatus === 200,
      200,
      loginCase.actorStatus,
    );
    const perms = loginCase.actor?.permissions ?? [];
    check(
      loginCase,
      "employee-role",
      (loginCase.actor?.roleCodes ?? []).includes("employee"),
      ["employee"],
      loginCase.actor?.roleCodes,
    );
    check(
      loginCase,
      "no-wildcard",
      !perms.includes("*"),
      "not *",
      perms.includes("*") ? "*" : perms,
    );
    await screenshot(page, loginCase);

    const catalog = await api(
      page,
      "GET",
      "/internal/catalog?page=1&pageSize=5&sort=recommended",
    );
    if (catalog.status === 200) {
      const first = catalog.body?.items?.[0];
      employeeAppId = first?.applicationId ?? null;
      employeeChannels = first?.deliveryChannels ?? [];
    }

    const allowedPages = [
      ["employee-marketplace", "/console/marketplace"],
      ["employee-innovation", "/console/innovation"],
      ["employee-applications", "/console/applications"],
      ["employee-model-service", "/console/model-service"],
      ["employee-model-keys", "/console/model-service/keys"],
      ["employee-notifications", "/console/notifications"],
      ["employee-creator-create", "/console/creator/create"],
    ];
    for (const [id, rel] of allowedPages) {
      const item = newCase(PHASE, id, EMPLOYEE.employeeId, "page", rel);
      attach(page, item);
      await visit(page, item, rel);
      check(
        item,
        "no-forbidden-block",
        !item.bodyText.includes("没有访问权限"),
        "rendered",
        item.bodyText.slice(0, 80),
      );
      check(
        item,
        "not-redirected-login",
        !item.finalUrl.includes("/login"),
        "console route",
        item.finalUrl,
      );
      await screenshot(page, item);
    }

    if (employeeAppId) {
      const detail = newCase(
        PHASE,
        "employee-marketplace-detail",
        EMPLOYEE.employeeId,
        "page",
        `/console/marketplace/${employeeAppId}`,
      );
      attach(page, detail);
      await visit(page, detail, `/console/marketplace/${employeeAppId}`);
      check(
        detail,
        "no-forbidden-block",
        !detail.bodyText.includes("没有访问权限"),
        "rendered",
        detail.bodyText.slice(0, 80),
      );
      await screenshot(page, detail);

      const delivery = newCase(
        PHASE,
        "employee-delivery",
        EMPLOYEE.employeeId,
        "page",
        `/console/applications/${employeeAppId}/delivery`,
      );
      attach(page, delivery);
      await visit(
        page,
        delivery,
        `/console/applications/${employeeAppId}/delivery`,
      );
      check(
        delivery,
        "no-forbidden-block",
        !delivery.bodyText.includes("没有访问权限"),
        "rendered",
        delivery.bodyText.slice(0, 80),
      );
      await screenshot(page, delivery);
    }

    const forbiddenPages = [
      ["employee-organization-forbidden", "/console/organization"],
      ["employee-security-forbidden", "/console/security"],
      ["employee-analytics-forbidden", "/console/analytics"],
      ["employee-model-admin-forbidden", "/console/model-service/admin"],
    ];
    for (const [id, rel] of forbiddenPages) {
      const item = newCase(PHASE, id, EMPLOYEE.employeeId, "guard", rel);
      attach(page, item);
      await visit(page, item, rel);
      check(
        item,
        "forbidden-block",
        item.bodyText.includes("没有访问权限"),
        "没有访问权限",
        item.bodyText.slice(0, 80),
      );
      await screenshot(page, item);
    }
    if (employeeAppId) {
      const review = newCase(
        PHASE,
        "employee-review-forbidden",
        EMPLOYEE.employeeId,
        "guard",
        `/console/applications/${employeeAppId}/review`,
      );
      attach(page, review);
      await visit(
        page,
        review,
        `/console/applications/${employeeAppId}/review`,
      );
      check(
        review,
        "forbidden-block",
        review.bodyText.includes("没有访问权限"),
        "没有访问权限",
        review.bodyText.slice(0, 80),
      );
      await screenshot(page, review);
    }

    const probes = [
      ["employee-api-actor", "GET", "/internal/identity/actor", 200],
      [
        "employee-api-catalog",
        "GET",
        "/internal/catalog?page=1&pageSize=3&sort=recommended",
        200,
      ],
      [
        "employee-api-employees-forbidden",
        "GET",
        "/internal/identity/employees/page?page=1&pageSize=10",
        403,
      ],
      [
        "employee-api-audit-forbidden",
        "GET",
        "/internal/security/audit-logs?page=1&pageSize=10",
        403,
      ],
      [
        "employee-api-model-admin-forbidden",
        "GET",
        "/internal/model-service/admin/keys?page=1&pageSize=10",
        403,
      ],
    ];
    for (const [id, method, path, expect] of probes) {
      const item = newCase(PHASE, id, EMPLOYEE.employeeId, "api", path);
      attach(page, item);
      const resp = await api(page, method, path);
      item.apiStatus = resp.status;
      item.apiBody = resp.body;
      check(item, "status", resp.status === expect, expect, resp.status);
      await screenshot(page, item);
    }

    if (employeeAppId && employeeChannels.length > 0) {
      const dl = newCase(
        PHASE,
        "employee-delivery-download",
        EMPLOYEE.employeeId,
        "download",
        `/internal/catalog/${employeeAppId}/deliveries/*/asset`,
      );
      attach(page, dl);
      dl.channels = [];
      for (const channel of employeeChannels) {
        const resolve = await api(
          page,
          "POST",
          `/internal/catalog/${employeeAppId}/deliveries/${channel}/resolve`,
        );
        const asset = await page.evaluate(
          async ({ appId, channel }) => {
            const r = await fetch(
              `/internal/catalog/${appId}/deliveries/${channel}/asset`,
              { credentials: "same-origin" },
            );
            const buf = r.status === 200 ? await r.arrayBuffer() : null;
            return {
              status: r.status,
              contentType: r.headers.get("content-type") ?? "",
              size: buf ? buf.byteLength : 0,
              fileName: r.headers.get("content-disposition") ?? "",
            };
          },
          { appId: employeeAppId, channel },
        );
        dl.channels.push({ channel, resolve: resolve.body, asset });
      }
      // 仅 download 渠道要求二进制资产 200；web_redirect/qr/unavailable 无资产，404 属预期。
      const missingBlob = dl.channels.filter(
        (c) => c.resolve?.kind === "download" && c.asset.status !== 200,
      );
      check(
        dl,
        "resolve-and-asset-reasoned",
        missingBlob.length === 0,
        "download 渠道有 Blob；其余渠道按跳转/二维码回退",
        dl.channels
          .map((c) => `${c.channel}:${c.resolve?.kind}:${c.asset.status}`)
          .join(","),
      );
      await screenshot(page, dl);
    }

    await context.close();
  }

  // 4. 错误口令负向用例（emulated）
  {
    const context = await makeContext(browser, emulateOrigin);
    const page = await context.newPage();
    const bad = newCase(
      PHASE,
      "login-wrong-password",
      EMPLOYEE.employeeId,
      "negative",
      "/console/login",
    );
    attach(page, bad);
    await page.goto(`${BASE_URL}/console/login`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector('[aria-label="工号"]', { timeout: 10000 });
    await page.fill('[aria-label="工号"]', EMPLOYEE.employeeId);
    await page.fill('[aria-label="密码"]', "wrong-password-0000");
    await page.click('form[aria-label="登录表单"] button[type="submit"]');
    await page.waitForTimeout(1200);
    bad.bodyText = (
      await page
        .locator("body")
        .innerText()
        .catch(() => "")
    ).slice(0, 800);
    check(
      bad,
      "credential-error-shown",
      bad.bodyText.includes("工号或密码错误"),
      "工号或密码错误",
      bad.bodyText.slice(0, 80),
    );
    await screenshot(page, bad);
    await context.close();
  }

  // 5. 超级管理员（emulated）
  let adminAppId = employeeAppId;
  {
    const context = await makeContext(browser, emulateOrigin);
    const page = await context.newPage();

    const loginCase = newCase(
      PHASE,
      "admin-login",
      ADMIN.employeeId,
      "login",
      "/console/login",
    );
    attach(page, loginCase);
    await login(page, loginCase, ADMIN);
    check(
      loginCase,
      "actor-200",
      loginCase.actorStatus === 200,
      200,
      loginCase.actorStatus,
    );
    const adminPerms = loginCase.actor?.permissions ?? [];
    check(loginCase, "wildcard", adminPerms.includes("*"), "*", adminPerms);
    await screenshot(page, loginCase);

    const adminPages = [
      ["admin-marketplace", "/console/marketplace"],
      ["admin-innovation", "/console/innovation"],
      ["admin-applications", "/console/applications"],
      ["admin-analytics", "/console/analytics"],
      ["admin-organization", "/console/organization"],
      ["admin-security", "/console/security"],
      ["admin-model-service", "/console/model-service"],
      ["admin-model-admin", "/console/model-service/admin"],
      ["admin-notifications", "/console/notifications"],
    ];
    for (const [id, rel] of adminPages) {
      const item = newCase(PHASE, id, ADMIN.employeeId, "page", rel);
      attach(page, item);
      await visit(page, item, rel);
      check(
        item,
        "no-forbidden-block",
        !item.bodyText.includes("没有访问权限"),
        "rendered",
        item.bodyText.slice(0, 80),
      );
      check(
        item,
        "not-redirected-login",
        !item.finalUrl.includes("/login"),
        "console route",
        item.finalUrl,
      );
      await screenshot(page, item);
    }

    const adminNavCase = cases.find((c) => c.id === "admin-marketplace");
    const adminNav = newCase(
      PHASE,
      "admin-nav-all",
      ADMIN.employeeId,
      "nav",
      "/console/marketplace",
    );
    adminNav.nav = adminNavCase?.nav ?? [];
    for (const label of [
      "应用市场",
      "创新广场",
      "应用管理",
      "数据看板",
      "组织管理",
      "系统安全",
      "模型服务",
      "站内通知",
    ]) {
      check(
        adminNav,
        `nav-${label}`,
        adminNav.nav.some((t) => t.includes(label)),
        label,
        adminNav.nav,
      );
    }
    await screenshot(page, adminNav);

    const employeeNavCase = cases.find((c) => c.id === "employee-marketplace");
    const navDiff = newCase(
      PHASE,
      "nav-permission-diff",
      "compare",
      "nav",
      "navigation",
    );
    navDiff.employeeNav = employeeNavCase?.nav ?? [];
    navDiff.adminNav = adminNav.nav;
    check(
      navDiff,
      "admin-sees-organization",
      adminNav.nav.some((t) => t.includes("组织管理")),
      "组织管理",
      adminNav.nav,
    );
    check(
      navDiff,
      "employee-hides-organization",
      !navDiff.employeeNav.some((t) => t.includes("组织管理")),
      "hidden",
      navDiff.employeeNav,
    );
    check(
      navDiff,
      "admin-sees-security",
      adminNav.nav.some((t) => t.includes("系统安全")),
      "系统安全",
      adminNav.nav,
    );
    check(
      navDiff,
      "employee-hides-security",
      !navDiff.employeeNav.some((t) => t.includes("系统安全")),
      "hidden",
      navDiff.employeeNav,
    );

    const adminProbes = [
      [
        "admin-api-employees",
        "GET",
        "/internal/identity/employees/page?page=1&pageSize=10",
        200,
      ],
      [
        "admin-api-audit",
        "GET",
        "/internal/security/audit-logs?page=1&pageSize=10",
        200,
      ],
      [
        "admin-api-model-admin-keys",
        "GET",
        "/internal/model-service/admin/keys?page=1&pageSize=10",
        200,
      ],
    ];
    for (const [id, method, path, expect] of adminProbes) {
      const item = newCase(PHASE, id, ADMIN.employeeId, "api", path);
      attach(page, item);
      const resp = await api(page, method, path);
      item.apiStatus = resp.status;
      item.apiBody = resp.body;
      check(item, "status", resp.status === expect, expect, resp.status);
      await screenshot(page, item);
    }

    if (!adminAppId) {
      const catalog = await api(
        page,
        "GET",
        "/internal/catalog?page=1&pageSize=5&sort=recommended",
      );
      adminAppId = catalog.body?.items?.[0]?.applicationId ?? null;
    }
    if (adminAppId) {
      const deep = newCase(
        PHASE,
        "admin-deep-delivery",
        ADMIN.employeeId,
        "deep-link",
        `/console/applications/${adminAppId}/delivery`,
      );
      attach(page, deep);
      await visit(page, deep, `/console/applications/${adminAppId}/delivery`);
      check(
        deep,
        "loaded-not-login",
        !deep.finalUrl.includes("/login"),
        "console route",
        deep.finalUrl,
      );
      check(
        deep,
        "no-forbidden-block",
        !deep.bodyText.includes("没有访问权限"),
        "rendered",
        deep.bodyText.slice(0, 80),
      );
      await screenshot(page, deep);

      const reload = newCase(
        PHASE,
        "admin-deep-delivery-reload",
        ADMIN.employeeId,
        "deep-link-reload",
        `/console/applications/${adminAppId}/delivery`,
      );
      attach(page, reload);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page
        .waitForLoadState("networkidle", { timeout: 8000 })
        .catch(() => {});
      await page.waitForTimeout(900);
      reload.finalUrl = page.url();
      reload.title = await page.title().catch(() => "");
      reload.bodyText = (
        await page
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(0, 1000);
      check(
        reload,
        "still-console-after-reload",
        !reload.finalUrl.includes("/login"),
        "console route",
        reload.finalUrl,
      );
      check(
        reload,
        "no-forbidden-block",
        !reload.bodyText.includes("没有访问权限"),
        "rendered",
        reload.bodyText.slice(0, 80),
      );
      await screenshot(page, reload);
    }

    const csv = [
      "employeeId,displayName,primaryDepartmentId,roleCodes,status,password",
      "DEMO-E2E-TMP,临时联调虚构员工,demo-rnd,employee,active,Demo-Tmp-2026!",
    ].join("\n");
    const upload = newCase(
      PHASE,
      "admin-employee-import-preview",
      ADMIN.employeeId,
      "upload",
      "/internal/identity/employees/imports/preview",
    );
    attach(page, upload);
    const preview = await api(
      page,
      "POST",
      "/internal/identity/employees/imports/preview",
      {
        file: {
          field: "file",
          name: "t02-fake-employees.csv",
          type: "text/csv",
          content: csv,
        },
      },
    );
    upload.apiStatus = preview.status;
    upload.apiBody = preview.body;
    const previewOk =
      (preview.status >= 200 && preview.status < 300) || preview.status === 400;
    check(
      upload,
      "preview-accepted-or-validated",
      previewOk,
      "2xx/400",
      preview.status,
    );
    writeFileSync(join(OUT_DIR, "t02-fake-employees.csv"), csv, "utf8");
    await screenshot(page, upload);

    await context.close();
  }

  await browser.close();
  return finalize(meta);
}

function summarize() {
  const pass = (list) => list.filter((c) => c.checks.every((x) => x.pass));
  return {
    http: {
      total: httpProbes.length,
      pass: httpProbes.filter((h) => h.pass).length,
    },
    cases: { total: cases.length, pass: pass(cases).length },
    byPhase: Object.fromEntries(
      ["native", "emulated"].map((phase) => {
        const list = cases.filter((c) => c.phase === phase);
        return [phase, { total: list.length, pass: pass(list).length }];
      }),
    ),
  };
}

function finalize(meta) {
  const summary = {
    meta,
    httpProbes,
    cases,
    totals: summarize(),
    finishedAt: new Date().toISOString(),
  };
  writeFileSync(
    join(OUT_DIR, "results.json"),
    JSON.stringify(summary, null, 2),
    "utf8",
  );

  const lines = [];
  lines.push(`# T02 Console 本地联调日志（${summary.finishedAt}）`);
  lines.push(`BASE_URL=${BASE_URL}`);
  lines.push(
    `nativeOriginAccepted=${meta.csrf.nativeOriginAccepted} acceptedOrigin=${meta.csrf.acceptedOrigin}`,
  );
  lines.push(
    `HTTP 探针: ${summary.totals.http.pass}/${summary.totals.http.total}`,
  );
  lines.push(
    `用例: ${summary.totals.cases.pass}/${summary.totals.cases.total}`,
  );
  lines.push("");
  for (const h of httpProbes) {
    lines.push(
      `[${h.pass ? "PASS" : "FAIL"}] ${h.id} ${h.method} ${h.path} -> ${h.status} ${h.contentType}`,
    );
  }
  for (const c of cases) {
    const ok = c.checks.every((x) => x.pass);
    lines.push(
      `[${ok ? "PASS" : "FAIL"}] (${c.phase}) ${c.id} (${c.role}) ${c.kind} ${c.path}`,
    );
    for (const x of c.checks) {
      if (!x.pass)
        lines.push(
          `   ✗ ${x.name}: expected=${x.expected} actual=${JSON.stringify(x.actual)}`,
        );
    }
    if (c.pageErrors.length > 0)
      lines.push(`   pageerror: ${c.pageErrors.join(" | ")}`);
    for (const f of c.failedRequests.filter((x) => x.kind === "http")) {
      lines.push(`   http ${f.status} ${f.method} ${f.url} ${f.body ?? ""}`);
    }
    if (c.screenshot) lines.push(`   screenshot=${c.screenshot}`);
  }
  writeFileSync(join(OUT_DIR, "e2e-run.log"), lines.join("\n"), "utf8");

  const allPass =
    summary.totals.http.pass === summary.totals.http.total &&
    summary.totals.cases.pass === summary.totals.cases.total;
  console.log(lines.join("\n"));
  process.exit(allPass ? 0 : 1);
}

main().catch((err) => {
  const fatal = {
    fatal: String(err?.stack ?? err),
    finishedAt: new Date().toISOString(),
  };
  writeFileSync(
    join(OUT_DIR, "fatal.json"),
    JSON.stringify(fatal, null, 2),
    "utf8",
  );
  console.error(err);
  process.exit(2);
});
