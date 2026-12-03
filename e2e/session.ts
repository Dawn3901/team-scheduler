import type { Page } from "@playwright/test";

/** E2E 里的 API 调用：使用浏览器 Cookie 会话，并自动带 CSRF 头。 */
export async function apiRequest<T = unknown>(
  page: Page,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ path, init }) => {
      const csrf = document.cookie
        .split("; ")
        .find((part) => part.startsWith("teamsync_csrf="))
        ?.slice("teamsync_csrf=".length);
      const method = (init.method ?? "GET").toUpperCase();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (method !== "GET" && method !== "HEAD" && csrf) {
        headers["X-CSRF-Token"] = decodeURIComponent(csrf);
      }
      const response = await fetch(`/api/v1${path}`, {
        method,
        headers,
        credentials: "same-origin",
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      });
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : undefined } as {
        status: number;
        body: T;
      };
    },
    { path, init },
  );
}
