import { BadRequestException, NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@ai-hub/contracts";
import { PortalController } from "./portal.controller.js";
import type { PortalService } from "./portal.service.js";
import type { PortalResourceItem } from "./portal.types.js";

const actor: ActorContext = {
  employeeId: "E100",
  roleCodes: ["employee"],
  departmentIds: ["dept-platform"],
  primaryDepartmentId: "dept-platform",
  sessionId: "session-E100",
};

function createController(service: Partial<PortalService>) {
  return new PortalController(service as never);
}

describe("PortalController 分类目录", () => {
  it("匿名（无 actor）以 null 调用 service.categories 并返回信封", async () => {
    const items = [
      { categoryId: "cat-productivity", name: "效率工具", isHot: true },
    ];
    const categories = vi.fn(async () => ({ count: 1, items }));
    const controller = createController({ categories });

    const result = await controller.categories(undefined);

    expect(categories).toHaveBeenCalledWith(null);
    expect(result).toEqual({ count: 1, items });
  });

  it("已登录 actor 原样透传给服务层", async () => {
    const categories = vi.fn(async () => ({ count: 0, items: [] }));
    const controller = createController({ categories });

    await controller.categories(actor);

    expect(categories).toHaveBeenCalledWith(actor);
  });

  it("仓储读取失败的错误码经控制器包装为 400（ProblemDetails 由全局过滤器输出）", async () => {
    const categories = vi.fn(async () => {
      throw new Error("CATALOG_CATEGORIES_READ_FAILED");
    });
    const controller = createController({ categories });

    await expect(controller.categories(undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe("PortalController 公开详情委托", () => {
  const published: PortalResourceItem = {
    resourceId: "00000000-0000-0000-0000-000000000001",
    resourceType: "app",
    ownerEmployeeId: "E-OWNER",
    ownerName: "负责人",
    slug: "my-app",
    name: "我的应用",
    summary: "摘要",
    status: "published",
    metadata: {},
    favoriteCount: 0,
    isFavorited: false,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };

  it("应用详情匿名以 null actor 调用 service.detail，参数原样透传", async () => {
    const detail = vi.fn(async () => published);
    const controller = createController({ detail });

    const result = await controller.app(undefined, "E-OWNER", "my-app");

    expect(detail).toHaveBeenCalledWith(null, "app", "E-OWNER", "my-app");
    expect(result).toEqual(published);
  });

  it("MCP 详情不带 owner，以 null 透传", async () => {
    const detail = vi.fn(async () => published);
    const controller = createController({ detail });

    await controller.mcp(undefined, "mcp-slug");

    expect(detail).toHaveBeenCalledWith(null, "mcp", null, "mcp-slug");
  });

  it("详情 NOT_FOUND 错误码包装为 404", async () => {
    const detail = vi.fn(async () => {
      throw new Error("PORTAL_RESOURCE_NOT_FOUND");
    });
    const controller = createController({ detail });

    await expect(
      controller.app(undefined, "E-OWNER", "missing-app"),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("未知资源类型解析失败包装为 400", async () => {
    const listComments = vi.fn(async () => []);
    const controller = createController({ listComments });

    await expect(
      controller.comments(undefined, "bogus", "R-1"),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
