import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { dateRange, localInput, toUtc } from "@teamsync/shared";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "../components/ToastProvider";
import { USER, jsonResponse } from "../test/utils";
import PersonalCalendarPage from "./PersonalCalendarPage";

const now = Date.now();
const iso = (ms: number) => new Date(now + ms).toISOString();

const agenda = {
  from: iso(-7 * 86400000),
  to: iso(7 * 86400000),
  events: [
    {
      id: "e:31", source_id: 31, kind: "team_event", title: "周会",
      start_at: iso(3 * 3600000), end_at: iso(4 * 3600000), all_day: false, location: null,
      team_id: 2, team_name: "软工大作业", my_response: "pending", needs_confirmation: false, status: "confirmed",
    },
    {
      id: "p:12", source_id: 12, kind: "personal", title: "宿舍",
      start_at: iso(26 * 3600000), end_at: iso(27 * 3600000), all_day: false, location: "宿舍",
      team_id: null, team_name: null, my_response: null, needs_confirmation: false, status: "confirmed",
    },
  ],
  tasks: [
    { id: 41, team_id: 3, team_name: "软工大作业", title: "补交报告", status: "todo", priority: "high", due_at: iso(-86400000), overdue: true },
  ],
};

beforeEach(() => {
  vi.stubGlobal("WebSocket", undefined);
  localStorage.clear();
  localStorage.setItem("teamsync.token", "token-1");
  sessionStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/v1/auth/me") return Promise.resolve(jsonResponse(USER));
      if (url.startsWith("/api/v1/me/agenda")) return Promise.resolve(jsonResponse(agenda));
      return Promise.resolve(jsonResponse({ items: [], total: 0 }));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

function renderPage(route = "/app/me/calendar") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <ToastProvider>
          <PersonalCalendarPage />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("个人日历", () => {
  it("默认周视图，只有 月/周/任务清单 三个视图，没有单日", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "我的日程" })).toBeInTheDocument();
    const group = screen.getByRole("group", { name: "日历视图" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "月" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "周" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "任务清单" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "日" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "周" })).toHaveAttribute("aria-pressed", "true");
  });

  it("编辑个人事件时加载完整对象并保留已有描述", async () => {
    const user = userEvent.setup();
    const personalEvent = {
      id: 12,
      title: "宿舍",
      description: "原描述",
      start_at: iso(0),
      end_at: iso(3600000),
      all_day: false,
      location: "宿舍",
      color: null,
      share_busy: true,
      updated_at: iso(0),
    };
    const agendaNow = {
      ...agenda,
      events: [
        {
          id: "p:12",
          source_id: 12,
          kind: "personal",
          title: "宿舍",
          start_at: personalEvent.start_at,
          end_at: personalEvent.end_at,
          all_day: false,
          location: "宿舍",
          team_id: null,
          team_name: null,
          my_response: null,
          needs_confirmation: false,
          status: "confirmed",
        },
      ],
      tasks: [],
    };
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/v1/auth/me") return Promise.resolve(jsonResponse(USER));
      if (url.startsWith("/api/v1/me/agenda")) return Promise.resolve(jsonResponse(agendaNow));
      if (url.startsWith("/api/v1/me/calendar")) {
        return Promise.resolve(jsonResponse({ items: [personalEvent], total: 1 }));
      }
      if (url === "/api/v1/me/events/12" && init?.method === "PATCH") {
        return Promise.resolve(jsonResponse(personalEvent));
      }
      return Promise.resolve(jsonResponse({ items: [], total: 0 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPage();
    const matches = await screen.findAllByText("宿舍");
    await user.click(matches[0]);
    expect(await screen.findByLabelText("描述")).toHaveValue("原描述");

    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => {
      const patch = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url) === "/api/v1/me/events/12" &&
          (init as RequestInit | undefined)?.method === "PATCH",
      );
      expect(patch).toBeTruthy();
      const body = JSON.parse(String((patch?.[1] as RequestInit).body));
      expect(body.description).toBe("原描述");
    });
  });

  it("按 /auth/me 的用户时区计算议程查询窗口", async () => {
    const nyUser = { ...USER, timezone: "America/New_York" };
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url === "/api/v1/auth/me") return Promise.resolve(jsonResponse(nyUser));
        if (url.startsWith("/api/v1/me/agenda")) {
          return Promise.resolve(jsonResponse({ from: "", to: "", events: [], tasks: [] }));
        }
        return Promise.resolve(jsonResponse({ items: [], total: 0 }));
      }),
    );

    renderPage();
    const today = localInput(new Date().toISOString(), "America/New_York").slice(0, 10);
    const expectedFrom = toUtc(`${dateRange(today, "week")[0]}T00:00`, "America/New_York");

    await waitFor(() => {
      const matched = calls.some(url => {
        if (!url.startsWith("/api/v1/me/agenda")) return false;
        return new URL(url, "http://localhost").searchParams.get("from") === expectedFrom;
      });
      expect(matched).toBe(true);
    });
  });

  it("切到任务清单显示逾期任务并带紧急样式", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "任务清单" }));

    expect(await screen.findByText("补交报告")).toBeInTheDocument();
    const row = screen.getByText("补交报告").closest("li");
    expect(row).toHaveClass("personal-row-urgent");
    expect(screen.getByText(/已逾期/)).toBeInTheDocument();
  });

  it("没有安排时仍渲染空日历，而不是一行提示", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/v1/auth/me") return Promise.resolve(jsonResponse(USER));
        if (url.startsWith("/api/v1/me/agenda")) {
          return Promise.resolve(jsonResponse({ from: "", to: "", events: [], tasks: [] }));
        }
        return Promise.resolve(jsonResponse({ items: [], total: 0 }));
      }),
    );
    renderPage();
    expect(await screen.findByRole("heading", { name: "我的日程" })).toBeInTheDocument();
    expect(await screen.findByLabelText(/可缩放时间轴/)).toBeInTheDocument();
    expect(screen.queryByText("这段时间没有安排")).not.toBeInTheDocument();
  });

  it("月视图不重复渲染“今天/上一页/下一页”工具栏", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "月" }));
    await waitFor(() => {
      const toolbars = document.querySelectorAll(".calendar-filterbar");
      expect(toolbars).toHaveLength(1);
    });
    // 顶部只有一个“今天”；rbc 自带工具栏已关闭，不应再有第二组“今天/上一页/下一页”。
    expect(screen.getAllByRole("button", { name: "今天" })).toHaveLength(1);
    expect(document.querySelectorAll(".rbc-toolbar")).toHaveLength(0);
  });

  it("颜色说明包含红/蓝/绿三种语义", async () => {
    renderPage();
    expect(await screen.findByLabelText("颜色说明")).toHaveTextContent("红：紧急");
    expect(screen.getByLabelText("颜色说明")).toHaveTextContent("蓝：活动待回应");
    expect(screen.getByLabelText("颜色说明")).toHaveTextContent("绿：正常");
  });
});
