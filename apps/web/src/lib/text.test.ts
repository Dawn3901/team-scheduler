import { describe, expect, it } from "vitest";

import { countChars, exceedsCharLimit } from "./text";

describe("字符计数", () => {
  it("按 Unicode 码点计数，emoji 算 1 个字符", () => {
    expect(countChars("😀")).toBe(1);
    expect("😀".length).toBe(2);
  });

  it("超过上限时阻止提交，与后端 len() 同口径", () => {
    expect(exceedsCharLimit("😀".repeat(100_000), 100_000)).toBe(false);
    expect(exceedsCharLimit("😀".repeat(100_001), 100_000)).toBe(true);
  });
});
