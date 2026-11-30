import { expect, test } from "@playwright/test";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("团队文件与表格：上传下载、表格编辑与冲突", async ({ page }) => {
  const suffix = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  const registration = await page.request.post("/api/v1/auth/register", {
    data: {
      username: `files_${suffix}`,
      display_name: "文件创建者",
      password: "resource-test-password",
    },
  });
  expect(registration.status()).toBe(201);
  const owner = await registration.json();
  const ownerHeaders = { Authorization: `Bearer ${owner.access_token}` };
  const teamResponse = await page.request.post("/api/v1/teams", {
    headers: ownerHeaders,
    data: { name: "资源文件团队" },
  });
  const team = await teamResponse.json();
  const base = `/app/teams/${team.id}/resources`;
  await page.addInitScript(token => {
    localStorage.setItem("teamsync.token", token);
    localStorage.setItem("teamsync.ai.hidden", "true");
    localStorage.setItem("teamsync.tutorial.seen", "1");
  }, owner.access_token);
  await page.goto(base);
  await expect(page.getByRole("heading", { name: "团队资源空间" })).toBeVisible();

  // 上传图片：列表出现类型徽标，详情内联预览
  const uploaded = page.waitForResponse(r => r.url().endsWith("/documents/files") && r.request().method() === "POST");
  await page.getByRole("button", { name: "上传文件" }).first().click();
  const dialog = page.getByRole("dialog", { name: "上传文件" });
  await dialog.getByLabel("选择文件").setInputFiles({ name: "团队照片.png", mimeType: "image/png", buffer: PNG });
  await dialog.getByRole("button", { name: "上传", exact: true }).click();
  const fileDoc = await (await uploaded).json();
  await expect(page).toHaveURL(new RegExp(`/resources/${fileDoc.id}$`));
  await expect(page.getByRole("heading", { name: "团队照片.png" })).toBeVisible();
  await expect(page.locator("img.resource-file-preview")).toBeVisible();

  const download = await page.request.get(
    `/api/v1/teams/${team.id}/documents/${fileDoc.id}/download`,
    { headers: ownerHeaders },
  );
  expect(download.status()).toBe(200);
  expect(download.headers()["content-disposition"]).toContain("attachment");
  expect(Buffer.from(await download.body()).equals(PNG)).toBe(true);

  // 新建并保存表格
  await page.locator(".resource-page-head").getByRole("link", { name: "新建表格" }).click();
  await page.getByLabel("表格标题").fill("第 6 周分工");
  await page.getByLabel("列标题").first().fill("任务");
  await page.getByLabel("第 1 行 任务").fill("写演示脚本");
  const created = page.waitForResponse(r => r.url().endsWith("/documents") && r.request().method() === "POST");
  await page.getByRole("button", { name: "保存表格" }).click();
  const sheet = await (await created).json();
  expect(sheet.kind).toBe("spreadsheet");
  await expect(page.getByLabel("第 1 行 任务")).toHaveValue("写演示脚本");

  // 冲突：他人先保存，当前版本过期 → 409 保留本地内容
  const latest = await page.request.get(`/api/v1/teams/${team.id}/documents/${sheet.id}`, {
    headers: ownerHeaders,
  });
  const latestBody = await latest.json();
  const bumped = await page.request.patch(`/api/v1/teams/${team.id}/documents/${sheet.id}`, {
    headers: ownerHeaders,
    data: {
      title: latestBody.title,
      content: JSON.stringify({ columns: [{ id: "c1", title: "任务" }], rows: [{ id: "r1", cells: { c1: "对方先改" } }] }),
      kind: "spreadsheet",
      version: latestBody.version,
    },
  });
  expect(bumped.status()).toBe(200);
  await page.getByLabel("第 1 行 任务").fill("我的本地修改");
  await page.getByRole("button", { name: "保存表格" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("第 1 行 任务")).toHaveValue("我的本地修改");

  // 删除文件后下载 404
  const removed = await page.request.delete(
    `/api/v1/teams/${team.id}/documents/${fileDoc.id}?version=${fileDoc.version}`,
    { headers: ownerHeaders },
  );
  expect(removed.status()).toBe(204);
  const after = await page.request.get(
    `/api/v1/teams/${team.id}/documents/${fileDoc.id}/download`,
    { headers: ownerHeaders },
  );
  expect(after.status()).toBe(404);
});
