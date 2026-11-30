import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TeamSummary, UserSummary } from "@teamsync/shared";
import { cleanup, render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";

import App from "../App";
import { ToastProvider } from "../components/ToastProvider";

export const USER: UserSummary = {
  id: 1,
  username: "lin",
  display_name: "林",
  avatar_color: "#4F46E5",
  timezone: "Asia/Shanghai",
};

export const TEAM: TeamSummary = {
  id: 1,
  name: "软工大作业",
  description: "6 周项目",
  invite_code: "AB12CD34",
  owner_id: 1,
  timezone: "Asia/Shanghai",
  my_role: "owner",
  member_count: 1,
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function errorResponse(status: number, code: string, message: string): Response {
  return jsonResponse({ code, message, details: {} }, status);
}

type FetchHandler = (url: string, init: RequestInit) => Response | Promise<Response>;

export function mockFetch(handler: FetchHandler) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(
      // 通知列表默认空数据；用例需要自定义时可先接管 /notifications。
      String(input).startsWith("/api/v1/notifications?") && !overrides.has("notifications")
        ? jsonResponse({items: [], total: 0, unread_count: 0})
        : /\/(members|tasks|events)\?/.test(String(input))
          ? jsonResponse({items: [], total: 0})
          : handler(String(input), init ?? {}),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** 用例自定义的接口前缀：命中后交给 handler（例如通知分组用例要返回真实列表）。 */
const overrides = new Set<string>();

export function overrideDefaults(...prefixes: string[]) {
  prefixes.forEach(prefix => overrides.add(prefix));
}

const clients = new Set<QueryClient>();

// 先卸载 effect，再取消请求/清空缓存，最后恢复 fetch 和 localStorage。
// 防止上一用例的查询、轮询或异步 401 影响下一用例。
export async function cleanupApp() {
  cleanup();
  await Promise.all([...clients].map(client => client.cancelQueries()));
  for (const client of clients) client.clear();
  clients.clear();
  overrides.clear();
}

export function renderApp(initialEntries: string[] = ["/app"]) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: Infinity },
      mutations: { retry: false },
    },
  });

  clients.add(queryClient);
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={createMemoryRouter([{ path: "*", element: <ToastProvider><App /></ToastProvider> }], { initialEntries })} />
    </QueryClientProvider>,
  );

  return { queryClient, ...view };
}

export function authPayload(token = "token-1") {
  return { access_token: token, token_type: "bearer", user: USER };
}
