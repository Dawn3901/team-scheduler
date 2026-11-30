import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { TeamDocument } from "@teamsync/shared";

import { TEAM, USER, cleanupApp, jsonResponse, mockFetch, renderApp } from "../test/utils";

const base: Omit<TeamDocument, "id" | "kind" | "title" | "content" | "version" | "file"> = {
  team_id: 1,
  excerpt: "",
  created_by: 1,
  updated_by: 1,
  creator_name: "林",
  editor_name: "林",
  can_delete: true,
  created_at: "2026-11-29T00:00:00Z",
  updated_at: "2026-11-29T00:00:00Z",
};
const pdfDoc: TeamDocument = {
  ...base,
  id: 7,
  kind: "file",
  title: "员工手册.pdf",
  content: "",
  version: 1,
  file: { filename: "员工手册.pdf", mime: "application/pdf", size: 2048, inline: true },
};
const docxDoc: TeamDocument = {
  ...base,
  id: 8,
  kind: "file",
  title: "方案.docx",
  content: "",
  version: 1,
  file: { filename: "方案.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 4096, inline: false },
};
const sheetDoc: TeamDocument = {
  ...base,
  id: 9,
  kind: "spreadsheet",
  title: "分工表",
  content: JSON.stringify({ columns: [{ id: "c1", title: "任务" }], rows: [{ id: "r1", cells: { c1: "写文档" } }] }),
  version: 3,
  file: null,
};

beforeEach(() => {
  vi.stubGlobal("WebSocket", undefined);
  localStorage.clear();
  localStorage.setItem("teamsync.token", "token-1");
  localStorage.setItem("teamsync.ai.hidden", "true");
});
afterEach(async () => {
  await cleanupApp();
  vi.unstubAllGlobals();
  localStorage.clear();
  vi.restoreAllMocks();
});

function mockWorkspace(detail: TeamDocument, onPatch?: (body: unknown) => Response) {
  mockFetch((url, init) => {
    if (url === "/api/v1/auth/me") return jsonResponse(USER);
    if (url === "/api/v1/teams/1") return jsonResponse(TEAM);
    if (url.startsWith("/api/v1/teams/1/documents?")) {
      return jsonResponse({ items: [pdfDoc, docxDoc, sheetDoc], total: 3 });
    }
    if (url === `/api/v1/teams/1/documents/${detail.id}`) {
      if (init.method === "PATCH" && onPatch) return onPatch(JSON.parse(String(init.body)));
      return jsonResponse(detail);
    }
    return jsonResponse({ items: [], total: 0 });
  });
}

it("文件列表按类型显示图标与大小", async () => {
  mockWorkspace(pdfDoc);
  renderApp(["/app/teams/1/resources"]);
  expect(await screen.findByText("员工手册.pdf")).toBeVisible();
  // 列表里每个资源带类型徽标：文件 / 表 / MD（“上传文件”按钮文字也会命中，故限定列表内）。
  const library = screen.getByRole("complementary", { name: "团队文档列表" });
  expect(within(library).getAllByText("文件").length).toBeGreaterThan(0);
  expect(within(library).getByText("表")).toBeInTheDocument();
  expect(screen.getByText(/2\.0 KB/)).toBeInTheDocument();
});

it("PDF 文件内联预览并提供下载链接", async () => {
  mockWorkspace(pdfDoc);
  renderApp(["/app/teams/1/resources/7"]);
  expect(await screen.findByRole("heading", { name: "员工手册.pdf" })).toBeVisible();
  const preview = document.querySelector("object.resource-file-preview");
  expect(preview?.getAttribute("data")).toContain("inline=1");
  const download = screen.getByRole("link", { name: "下载" });
  expect(download.getAttribute("href")).toContain("inline=0");
});

it("不可预览的 Word 文件提示下载", async () => {
  mockWorkspace(docxDoc);
  renderApp(["/app/teams/1/resources/8"]);
  expect(await screen.findByText(/不支持在线预览/)).toBeVisible();
  expect(document.querySelector("object.resource-file-preview")).toBeNull();
});

it("表格可编辑单元格并保存", async () => {
  mockWorkspace(sheetDoc, body =>
    jsonResponse({ ...sheetDoc, ...(body as object), version: 4 } as TeamDocument),
  );
  renderApp(["/app/teams/1/resources/9"]);
  const cell = await screen.findByLabelText("第 1 行 任务");
  expect(cell).toHaveValue("写文档");
  fireEvent.change(cell, { target: { value: "写测试" } });
  fireEvent.click(screen.getByRole("button", { name: "保存表格" }));
  await waitFor(() => expect(screen.getByText(/版本 4/)).toBeVisible());
});

it("表格冲突时保留本地内容", async () => {
  mockWorkspace(sheetDoc, () => jsonResponse({ code: "CONFLICT", message: "文档已被更新", details: {} }, 409));
  renderApp(["/app/teams/1/resources/9"]);
  const cell = await screen.findByLabelText("第 1 行 任务");
  fireEvent.change(cell, { target: { value: "本地草稿" } });
  fireEvent.click(screen.getByRole("button", { name: "保存表格" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("文档已被更新");
  expect(cell).toHaveValue("本地草稿");
});
