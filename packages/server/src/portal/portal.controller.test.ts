import { BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@ai-hub/contracts";
import { PortalController } from "./portal.controller.js";
import type { PortalService } from "./portal.service.js";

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
