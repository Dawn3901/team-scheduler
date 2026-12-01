import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { USER, TEAM, cleanupApp, errorResponse, jsonResponse, mockFetch, renderApp } from "../test/utils";

const doc = { id: 1, team_id: 1, title: "团队手册", content: "# 协作规范", excerpt: "# 协作规范", version: 1, created_by: 1, updated_by: 1, creator_name: "林", editor_name: "林", can_delete: true, created_at: "2026-11-23T00:00:00Z", updated_at: "2026-11-23T00:00:00Z" };
beforeEach(() => { vi.stubGlobal("WebSocket", undefined); localStorage.clear(); localStorage.setItem("teamsync.token", "token-1"); localStorage.setItem("teamsync.ai.hidden", "true"); });
afterEach(async () => { await cleanupApp(); vi.unstubAllGlobals(); localStorage.clear(); vi.restoreAllMocks(); });
function mockWorkspace(conflict = false) {
  let current = { ...doc };
  mockFetch((url, init) => {
    if (url === "/api/v1/auth/me") return jsonResponse(USER);
    if (url === "/api/v1/teams/1") return jsonResponse(TEAM);
    if (url.startsWith("/api/v1/teams/1/documents?")) return jsonResponse({ items: [doc], total: 1 });
    if (url === "/api/v1/teams/1/documents/1") {
      if (init.method === "PATCH") { if (conflict) return errorResponse(409, "CONFLICT", "文档已被更新"); current = { ...current, ...JSON.parse(String(init.body)), version: 2 }; return jsonResponse(current); }
      return jsonResponse(current);
    }
    return jsonResponse({ items: [], total: 0 });
  });
}
it("编辑预览及保存团队文档", async () => {
  mockWorkspace(); renderApp(["/app/teams/1/resources/1"]);
  expect(await screen.findByRole("heading", { name: "团队手册" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "编辑文档" }));
  fireEvent.change(screen.getByLabelText("Markdown 正文"), { target: { value: "# 更新后的规范" } });
  fireEvent.click(screen.getByRole("button", { name: "预览", pressed: false }));
  expect(screen.getByRole("heading", { name: "更新后的规范" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "保存文档" }));
  expect(await screen.findByText("版本 2 · 已保存")).toBeVisible();
});
it("正文按码点计数，不按 UTF-16 长度", async () => {
  mockWorkspace(); renderApp(["/app/teams/1/resources/1"]);
  fireEvent.click(await screen.findByRole("button", { name: "编辑文档" }));
  fireEvent.change(screen.getByLabelText("Markdown 正文"), { target: { value: "😀" } });
  expect(screen.getByText("1 / 100,000 字符")).toBeVisible();
  expect(screen.getByLabelText("Markdown 正文")).not.toHaveAttribute("maxlength");
});

it("冲突保留草稿，拒绝丢弃时仍可继续编辑", async () => {
  mockWorkspace(true); vi.stubGlobal("confirm", vi.fn(() => false));
  renderApp(["/app/teams/1/resources/1"]);
  fireEvent.click(await screen.findByRole("button", { name: "编辑文档" }));
  fireEvent.change(screen.getByLabelText("Markdown 正文"), { target: { value: "我的未保存草稿" } });
  fireEvent.click(screen.getByRole("button", { name: "保存文档" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("文档已被更新");
  expect(screen.getByLabelText("Markdown 正文")).toHaveValue("我的未保存草稿");
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(screen.getByLabelText("Markdown 正文")).toHaveValue("我的未保存草稿");
});
