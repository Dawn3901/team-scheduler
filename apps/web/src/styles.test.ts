import { describe, expect, it } from "vitest";

import aiAssistantCss from "./components/AiAssistant.css?raw";
import resourcesCss from "./pages/ResourcesPage.css?raw";
import appCss from "./app.css?raw";

describe("CSS 单入口", () => {
  it("设计 token 只在 app.css 定义一次", () => {
    expect(appCss.match(/:root\s*\{/g)).toHaveLength(1);
    expect(appCss).toContain("--bg: #f4f6fb");
    expect(appCss).toContain("--sidebar: #0b1220");
    expect(appCss).toContain("--shadow: var(--shadow-lg)");
    expect(appCss).toContain("--z-ai: 45");
    expect(appCss).toContain("--text-body:");
    expect(appCss).toContain("--space-5:");
  });

  it("组件 CSS 使用局部变量而非重复裸值", () => {
    expect(resourcesCss).toContain("--res-surface:");
    expect(resourcesCss).toContain("var(--res-line)");
    expect(aiAssistantCss).toContain("--ai-surface:");
    expect(aiAssistantCss).toContain("var(--ai-brand)");
    expect(aiAssistantCss).toContain("--ai-brand: var(--accent)");
    expect(aiAssistantCss).toContain("--ai-brand-gradient");
  });
});
