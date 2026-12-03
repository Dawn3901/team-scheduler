import { expect, test, type Page } from "@playwright/test";

async function registerAndCreateTeam(page: Page) {
  const suffix = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  await page.goto("/register");
  await page.getByLabel("用户名").fill(`sec_${suffix}`);
  await page.getByLabel("显示名").fill("安全测试");
  await page.getByLabel("密码").fill("e2e-correct-horse");
  await page.getByRole("button", { name: "注册并登录" }).click();
  await page.getByRole("button", { name: "创建团队" }).click();
  await page.getByLabel("团队名称").fill(`安全队 ${suffix}`);
  await page.getByRole("form", { name: "创建团队表单" }).getByRole("button", { name: "创建团队" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "团队日历" })).toBeVisible();
}

test("登录使用 HttpOnly 会话，JS 读不到 JWT，CSRF Cookie 可读", async ({ page }) => {
  await registerAndCreateTeam(page);

  const state = await page.evaluate(() => ({
    token: localStorage.getItem("teamsync.token"),
    cookie: document.cookie,
  }));
  expect(state.token).toBeNull();
  expect(state.cookie).toContain("teamsync_csrf=");
  expect(state.cookie).not.toContain("teamsync_session=");

  const me = await page.evaluate(async () => {
    const response = await fetch("/api/v1/auth/me");
    return { status: response.status, body: await response.json() };
  });
  expect(me.status).toBe(200);
  expect(me.body.username).toContain("sec_");
});

test("AI Key 只写服务端：响应脱敏、localStorage 不保存，Chat 不携带 provider", async ({ page }) => {
  await registerAndCreateTeam(page);
  await page.getByRole("button", { name: "✦ AI 助手" }).click();
  await page.getByRole("button", { name: "AI 设置" }).click();

  const put = page.waitForResponse(
    (response) => response.url().endsWith("/me/ai-credentials") && response.request().method() === "PUT",
  );
  await page.getByLabel("API Key").fill("sk-e2e-secret-9876");
  await page.getByLabel("Base URL").fill("https://api.example.com/v1");
  await page.getByLabel("模型").fill("e2e-model");
  await page.getByRole("button", { name: "保存并使用" }).click();
  const response = await put;
  const body = await response.json();
  expect(body.configured).toBe(true);
  expect(body.last4).toBe("9876");
  expect(JSON.stringify(body)).not.toContain("sk-e2e-secret");

  const stored = await page.evaluate(() => ({
    legacyKeys: Object.keys(localStorage).filter((key) => key.startsWith("teamsync.ai.provider.")),
    token: localStorage.getItem("teamsync.token"),
  }));
  expect(stored.legacyKeys).toHaveLength(0);
  expect(stored.token).toBeNull();

  let chatBody: Record<string, unknown> | null = null;
  await page.route("**/assistant/chat", async (route) => {
    chatBody = route.request().postDataJSON();
    await route.fulfill({ json: { answer: "收到", draft: null } });
  });
  await page.getByLabel("给 AI 助手发送消息").fill("你好");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await expect.poll(() => chatBody).not.toBeNull();
  expect(chatBody).not.toHaveProperty("provider");
});

test("旧 localStorage Key 不自动上传，显式迁移后才写入", async ({ page }) => {
  await registerAndCreateTeam(page);
  const userId = await page.evaluate(async () => (await (await fetch("/api/v1/auth/me")).json()).id as number);
  await page.evaluate((id) => {
    localStorage.setItem(`teamsync.ai.provider.${id}`, JSON.stringify({
      apiKey: "sk-legacy-1111",
      baseUrl: "https://api.example.com",
      model: "legacy-model",
    }));
  }, userId);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "团队日历" })).toBeVisible();
  await page.getByRole("button", { name: "✦ AI 助手" }).click();
  await page.getByRole("button", { name: "AI 设置" }).click();
  await expect(page.getByText(/检测到旧版本保存在本机的 Key/)).toBeVisible();

  let puts = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/me/ai-credentials") && request.method() === "PUT") puts += 1;
  });
  expect(puts).toBe(0);

  const put = page.waitForResponse(
    (response) => response.url().endsWith("/me/ai-credentials") && response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "迁移到服务端" }).click();
  await put;
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("teamsync.ai.provider.")))).toHaveLength(0);
});
