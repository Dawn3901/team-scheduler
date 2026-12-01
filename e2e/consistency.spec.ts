import { expect, test, type Page } from "@playwright/test";

async function setup(page: Page) {
  const suffix = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  const teamName = `E2E 一致性 ${suffix}`;
  await page.goto("/register");
  await page.getByLabel("用户名").fill(`consistency_${suffix}`);
  await page.getByLabel("显示名").fill("一致性");
  await page.getByLabel("密码").fill("e2e-correct-horse");
  await page.getByRole("button", { name: "注册并登录" }).click();
  await page.getByRole("button", { name: "创建团队" }).click();
  await page.getByLabel("团队名称").fill(teamName);
  await page.getByRole("form", { name: "创建团队表单" }).getByRole("button", { name: "创建团队" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "团队日历" })).toBeVisible();
  const base = page.url().replace(/\/calendar$/, "");
  return { base, teamName };
}

test("C6：页面主标题与浏览器标题跟随路由", async ({ page }) => {
  const { teamName } = await setup(page);
  await expect.poll(() => page.title()).toContain("团队日历");
  await expect.poll(() => page.title()).toContain(teamName);

  await page.getByRole("link", { name: "资源空间", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "资源空间" })).toBeVisible();
  await expect.poll(() => page.title()).toContain("资源空间");

  await page.goto("/app/me/calendar");
  await expect(page.getByRole("heading", { level: 1, name: "我的日程" })).toBeVisible();
  await expect.poll(() => page.title()).toContain("我的日程");
});

test("C7：文档正文按码点计数，且不再用 maxLength 截断 emoji", async ({ page }) => {
  await setup(page);
  await page.getByRole("link", { name: "资源空间", exact: true }).click();
  await page.getByRole("link", { name: "新建文档", exact: true }).click();
  await page.getByLabel("文档标题").fill("码点计数");
  const body = page.getByLabel("Markdown 正文");
  await body.fill("😀");
  await expect(page.getByText("1 / 100,000 字符")).toBeVisible();
  await expect(body).not.toHaveAttribute("maxlength");
});

test("C2/C3：删除文档走统一确认弹窗，Esc 只关闭确认层", async ({ page }) => {
  await setup(page);
  await page.getByRole("link", { name: "资源空间", exact: true }).click();
  await page.getByRole("link", { name: "新建文档", exact: true }).click();
  await page.getByLabel("文档标题").fill("待删除文档");
  await page.getByLabel("Markdown 正文").fill("正文");
  await page.getByRole("button", { name: "保存文档" }).click();
  await expect(page.getByRole("heading", { name: "待删除文档" })).toBeVisible();

  await page.getByRole("button", { name: "删除文档" }).click();
  const dialog = page.getByRole("dialog", { name: "删除文档" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "待删除文档" })).toBeVisible();

  await page.getByRole("button", { name: "删除文档" }).click();
  await page.getByRole("dialog", { name: "删除文档" }).getByRole("button", { name: "删除", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "资源空间" })).toBeVisible();
});

test("C1：AI 浮窗主色与主按钮一致，且低于弹窗遮罩", async ({ page }) => {
  await setup(page);
  const ai = page.locator(".ai-widget");
  const aiZ = Number(await ai.evaluate((node) => getComputedStyle(node).zIndex));
  const launcherBg = await page.locator(".ai-launcher").evaluate((node) => getComputedStyle(node).backgroundImage);
  const primaryBg = await page.locator(".btn-primary").first().evaluate((node) => getComputedStyle(node).backgroundImage);
  expect(aiZ).toBeLessThan(50);
  expect(launcherBg).toBe(primaryBg);

  await page.getByRole("button", { name: "新建活动", exact: true }).click();
  const backdropZ = Number(
    await page.locator(".modal-backdrop").evaluate((node) => getComputedStyle(node).zIndex),
  );
  expect(aiZ).toBeLessThan(backdropZ);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});
