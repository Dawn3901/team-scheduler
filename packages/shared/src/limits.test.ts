import { describe, expect, it } from "vitest";

import {
  AVATAR_MAX_BYTES,
  DOCUMENT_CONTENT_MAX,
  MAX_RANGE_DAYS,
  TASK_HORIZON_DAYS,
  TITLE_MAX,
  UPLOAD_MAX_BYTES,
} from "./limits";

describe("共享限制", () => {
  it("与后端契约约定的数值保持一致", () => {
    expect(TITLE_MAX).toBe(100);
    expect(AVATAR_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(UPLOAD_MAX_BYTES).toBe(20 * 1024 * 1024);
    expect(DOCUMENT_CONTENT_MAX).toBe(100_000);
    expect(MAX_RANGE_DAYS).toBe(92);
    expect(TASK_HORIZON_DAYS).toBe(30);
  });
});
