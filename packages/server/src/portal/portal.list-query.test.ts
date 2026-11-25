import { describe, expect, it, vi } from "vitest";
import { toPortalListInput } from "./portal.dto.js";
import { KyselyPortalRepository } from "./portal.repository.js";
import { PortalService } from "./portal.service.js";

describe("T-P3-018 列表查询参数归一", () => {
  it("q 优先于旧 query 别名，关键词透传为 query", () => {
    const input = toPortalListInput({ q: "助手", query: "旧词" });
    expect(input.query).toBe("助手");
  });

  it("仅携带旧 query 时回落到别名", () => {
    const input = toPortalListInput({ query: "插件" });
    expect(input.query).toBe("插件");
  });

  it("category 去除空白；纯空白省略键", () => {
    const withCategory = toPortalListInput({ category: " productivity " });
    expect(withCategory.category).toBe("productivity");

    const blank = toPortalListInput({ category: "   " });
    expect(blank.category).toBeUndefined();
  });

  it("sortBy 缺省 score；非法分页回落默认，pageSize 上限 100", () => {
    const base = toPortalListInput({});
    expect(base.sortBy).toBe("score");
    expect(base.page).toBe(1);
    expect(base.pageSize).toBe(20);

    const paged = toPortalListInput({
      page: "2",
      pageSize: "24",
      sortBy: "updated_at",
    });
    expect(paged.page).toBe(2);
    expect(paged.pageSize).toBe(24);
    expect(paged.sortBy).toBe("updated_at");

    const clamped = toPortalListInput({ page: "abc", pageSize: "99999" });
    expect(clamped.page).toBe(1);
    expect(clamped.pageSize).toBe(100);
  });
});

describe("T-P3-018 服务层列表透传", () => {
  it("把关键词、分类与分页参数透传到仓储列表", async () => {
    const listResources = vi.fn(async () => ({
      items: [],
      total: 0,
      page: 2,
      pageSize: 24,
    }));
    const repository = {
      listResources,
    } as unknown as KyselyPortalRepository;
    const service = new PortalService(repository);

    await service.list(null, "skill", {
      query: "助手",
      category: "productivity",
      sortBy: "updated_at",
      page: 2,
      pageSize: 24,
    });

    expect(listResources).toHaveBeenCalledWith(
      null,
      "skill",
      expect.objectContaining({
        query: "助手",
        category: "productivity",
        page: 2,
        pageSize: 24,
      }),
    );
  });

  it("匿名非 published 列表仍被拒绝，不落仓储", () => {
    const listResources = vi.fn(async () => ({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    }));
    const repository = {
      listResources,
    } as unknown as KyselyPortalRepository;
    const service = new PortalService(repository);

    expect(() =>
      service.list(null, "skill", {
        status: "draft",
        sortBy: "score",
        page: 1,
        pageSize: 20,
      }),
    ).toThrow("PORTAL_RESOURCE_LIST_FORBIDDEN");
    expect(listResources).not.toHaveBeenCalled();
  });
});
