import { describe, expect, it } from "vitest";

import { documentFileUrl } from "./documents";

describe("documentFileUrl", () => {
  it("使用共享 API 前缀拼接下载/预览地址", () => {
    expect(documentFileUrl(2, 7)).toBe(
      "/api/v1/teams/2/documents/7/download?inline=0&v=0",
    );
    expect(documentFileUrl(2, 7, true, 3, "token-1")).toBe(
      "/api/v1/teams/2/documents/7/download?inline=1&v=3&token=token-1",
    );
  });
});
