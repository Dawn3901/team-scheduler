import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TEAM, USER, cleanupApp, jsonResponse, mockFetch, renderApp } from "../test/utils";

beforeEach(() => {
  vi.stubGlobal("WebSocket", undefined);
  localStorage.clear();
  localStorage.setItem("teamsync.token", "token-1");
  localStorage.setItem("teamsync.tutorial.seen", "1");
});
afterEach(async () => { await cleanupApp(); vi.unstubAllGlobals(); localStorage.clear(); });

it("对话仅生成草稿，明确确认后才创建，并能隐藏恢复", async () => {
  let creates = 0;
  mockFetch((url, init) => {
    if (url === "/api/v1/auth/me") return jsonResponse(USER);
    if (url === "/api/v1/teams/1") return jsonResponse(TEAM);
    if (url.startsWith("/api/v1/teams?")) return jsonResponse({ items: [TEAM], total: 1 });
    if (url.endsWith("/assistant/chat")) return jsonResponse({ answer: "请核对草稿", draft: {
      title: "AI 项目会", start_at: "2035-01-01T07:00:00Z", end_at: "2035-01-01T08:00:00Z",
      all_day: false, visibility: "team", participant_ids: [],
    } });
    if (url.endsWith("/events") && init?.method === "POST") { creates++; return jsonResponse({ id: 123 }); }
    return jsonResponse({ items: [], total: 0 });
  });
  renderApp(["/app/teams/1/members"]);
  fireEvent.click(await screen.findByRole("button", { name: "✦ AI 助手" }), { detail: 0 });
  fireEvent.change(await screen.findByLabelText("给 AI 助手发送消息"), { target: { value: "明天下午创建项目会" } });
  fireEvent.click(screen.getByRole("button", { name: "发送" }));
  expect(await screen.findByText("请核对草稿")).toBeVisible();
  expect(creates).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "确认创建活动" }));
  expect(await screen.findByRole("link", { name: "查看活动" })).toHaveAttribute("href", "/app/teams/1/events/123");
  expect(creates).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "隐藏 AI 助手" }));
  expect(screen.queryByLabelText("AI 助手", { selector: "aside" })).toBeNull();
  expect(localStorage.getItem("teamsync.ai.hidden")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "显示 AI 助手" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "✦ AI 助手" })).toBeVisible());
});

it("服务不可用时保留输入供重试", async () => {
  mockFetch(url => {
    if (url === "/api/v1/auth/me") return jsonResponse(USER);
    if (url === "/api/v1/teams/1") return jsonResponse(TEAM);
    if (url.startsWith("/api/v1/teams?")) return jsonResponse({ items: [TEAM], total: 1 });
    if (url.endsWith("/assistant/chat")) return jsonResponse({ code: "AI_UNAVAILABLE", message: "AI 未配置", details: {} }, 503);
    return jsonResponse({ items: [], total: 0 });
  });
  renderApp(["/app/teams/1/members"]);
  fireEvent.click(await screen.findByRole("button", { name: "✦ AI 助手" }), { detail: 0 });
  fireEvent.change(await screen.findByLabelText("给 AI 助手发送消息"), { target: { value: "我的待办" } });
  fireEvent.click(screen.getByRole("button", { name: "发送" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("AI 未配置");
  expect(screen.getByLabelText("给 AI 助手发送消息")).toHaveValue("我的待办");
});

it("配置只提交到服务端，对话不再携带 provider", async () => {
  type ChatBody = { messages: unknown[]; provider?: unknown };
  const captured: { chat: ChatBody | null; put: Record<string, unknown> | null } = { chat: null, put: null };
  let configured = false;
  mockFetch((url, init) => {
    if (url === "/api/v1/auth/me") return jsonResponse(USER);
    if (url === "/api/v1/teams/1") return jsonResponse(TEAM);
    if (url.startsWith("/api/v1/teams?")) return jsonResponse({ items: [TEAM], total: 1 });
    if (url === "/api/v1/me/ai-credentials") {
      if (init?.method === "PUT") {
        captured.put = JSON.parse(String(init.body));
        configured = true;
        return jsonResponse({
          configured: true, last4: "rivate", base_url: "https://api.example.com/v1",
          model: "my-model", updated_at: "2026-12-03T00:00:00Z", key_version: 1,
        });
      }
      return jsonResponse(configured
        ? { configured: true, last4: "rivate", base_url: "https://api.example.com/v1", model: "my-model", updated_at: "2026-12-03T00:00:00Z", key_version: 1 }
        : { configured: false, last4: null, base_url: null, model: null, updated_at: null, key_version: null });
    }
    if (url.endsWith("/assistant/chat")) {
      captured.chat = JSON.parse(String(init.body)) as ChatBody;
      return jsonResponse({ answer: "收到", draft: null });
    }
    return jsonResponse({ items: [], total: 0 });
  });
  renderApp(["/app/teams/1/members"]);
  fireEvent.click(await screen.findByRole("button", { name: "✦ AI 助手" }), { detail: 0 });

  fireEvent.click(await screen.findByRole("button", { name: "AI 设置" }));
  fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "sk-user-private" } });
  fireEvent.change(screen.getByLabelText("Base URL"), { target: { value: "https://api.example.com/v1" } });
  fireEvent.change(screen.getByLabelText("模型"), { target: { value: "my-model" } });
  fireEvent.click(screen.getByRole("button", { name: "保存并使用" }));

  await waitFor(() => expect(captured.put).toEqual({
    api_key: "sk-user-private", base_url: "https://api.example.com/v1", model: "my-model",
  }));
  expect(localStorage.getItem("teamsync.ai.provider.1")).toBeNull();

  fireEvent.change(await screen.findByLabelText("给 AI 助手发送消息"), { target: { value: "我的待办" } });
  fireEvent.click(screen.getByRole("button", { name: "发送" }));
  await waitFor(() => expect(captured.chat).not.toBeNull());
  expect(captured.chat?.provider).toBeUndefined();
  expect(screen.getByText("收到")).toBeVisible();
});

it("检测到旧本地 Key 时不自动上传，用户明确迁移后才写入服务端", async () => {
  const putBodies: Record<string, unknown>[] = [];
  localStorage.setItem("teamsync.ai.provider.1", JSON.stringify({
    apiKey: "sk-legacy", baseUrl: "https://api.example.com", model: "legacy-model",
  }));
  mockFetch((url, init) => {
    if (url === "/api/v1/auth/me") return jsonResponse(USER);
    if (url === "/api/v1/teams/1") return jsonResponse(TEAM);
    if (url.startsWith("/api/v1/teams?")) return jsonResponse({ items: [TEAM], total: 1 });
    if (url === "/api/v1/me/ai-credentials") {
      if (init?.method === "PUT") {
        putBodies.push(JSON.parse(String(init.body)));
        return jsonResponse({ configured: true, last4: "gacy", base_url: "https://api.example.com", model: "legacy-model", updated_at: "2026-12-03T00:00:00Z", key_version: 1 });
      }
      return jsonResponse({ configured: false, last4: null, base_url: null, model: null, updated_at: null, key_version: null });
    }
    return jsonResponse({ items: [], total: 0 });
  });
  renderApp(["/app/teams/1/members"]);
  fireEvent.click(await screen.findByRole("button", { name: "✦ AI 助手" }), { detail: 0 });
  fireEvent.click(await screen.findByRole("button", { name: "AI 设置" }));

  expect(await screen.findByText(/检测到旧版本保存在本机的 Key/)).toBeVisible();
  expect(putBodies).toHaveLength(0);

  fireEvent.click(screen.getByRole("button", { name: "迁移到服务端" }));
  await waitFor(() => expect(putBodies).toEqual([{
    api_key: "sk-legacy", base_url: "https://api.example.com", model: "legacy-model",
  }]));
  expect(localStorage.getItem("teamsync.ai.provider.1")).toBeNull();
});
