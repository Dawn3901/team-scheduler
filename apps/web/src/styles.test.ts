import { describe, expect, it } from "vitest";

import demoParityCss from "./demo-parity.css?raw";
import aiAssistantCss from "./components/AiAssistant.css?raw";
import resourcesCss from "./pages/ResourcesPage.css?raw";
import stylesCss from "./styles.css?raw";

describe("CSS 分层（C1-S）", () => {
  it("设计 token 只在 styles.css 定义一次", () => {
    expect(stylesCss.match(/:root\s*\{/g)).toHaveLength(1);
    expect(demoParityCss).not.toMatch(/:root\s*\{/);
    expect(stylesCss).toContain("--bg: #f4f6fb");
    expect(stylesCss).toContain("--sidebar: #0b1220");
    expect(stylesCss).toContain("--shadow: var(--shadow-lg)");
  });

  it("组件 CSS 使用局部变量而非重复裸值", () => {
    expect(resourcesCss).toContain("--res-surface:");
    expect(resourcesCss).toContain("var(--res-line)");
    expect(aiAssistantCss).toContain("--ai-surface:");
    expect(aiAssistantCss).toContain("var(--ai-brand)");
  });
});
