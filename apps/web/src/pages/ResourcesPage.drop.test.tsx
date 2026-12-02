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
const uploadedDoc: TeamDocument = {
  ...base,
  id: 12,
  kind: "file",
  title: "员工手册.pdf",
  content: "",
  version: 1,
  file: { filename: "员工手册.pdf", mime: "application/pdf", size: 2048, inline: true },
};

const pdf = () => new File(["%PDF-1.4"], "员工手册.pdf", { type: "application/pdf" });
const png = () => new File(["png"], "照片.png", { type: "image/png" });

function fileDrag(files: File[]) {
  return { types: ["Files"], files, dropEffect: "none" };
}

let uploadBody: FormData | null = null;

beforeEach(() => {
  uploadBody = null;
  vi.stubGlobal("WebSocket", undefined);
  localStorage.clear();
  localStorage.setItem("teamsync.token", "token-1");
  localStorage.setItem("teamsync.ai.hidden", "true");
  mockFetch((url, init) => {
    if (url === "/api/v1/auth/me") return jsonResponse(USER);
    if (url === "/api/v1/teams/1") return jsonResponse(TEAM);
    if (url === "/api/v1/teams/1/documents/files" && init.method === "POST") {
      uploadBody = init.body as FormData;
      return jsonResponse(uploadedDoc, 201);
    }
    if (url === `/api/v1/teams/1/documents/${uploadedDoc.id}`) return jsonResponse(uploadedDoc);
    if (url.startsWith("/api/v1/teams/1/documents?")) return jsonResponse({ items: [], total: 0 });
    return jsonResponse({ items: [], total: 0 });
  });
});

afterEach(async () => {
  await cleanupApp();
  vi.unstubAllGlobals();
  localStorage.clear();
  vi.restoreAllMocks();
});

function resourceSpace() {
  const space = document.querySelector(".resource-space");
  if (!space) throw new Error("资源空间未渲染");
  return space;
}

it("文件拖入资源空间时显示释放提示，移出后收起", async () => {
  renderApp(["/app/teams/1/resources"]);
  await screen.findByRole("heading", { name: "资源空间" });
  const space = resourceSpace();

  fireEvent.dragEnter(space, { dataTransfer: fileDrag([pdf()]) });
  // 子元素之间移动会成对触发 enter/leave，计数未归零前遮罩保持
  fireEvent.dragEnter(space, { dataTransfer: fileDrag([pdf()]) });
  expect(screen.getByText("释放以上传文件")).toBeVisible();

  fireEvent.dragLeave(space, { dataTransfer: fileDrag([pdf()]) });
  expect(screen.getByText("释放以上传文件")).toBeVisible();

  fireEvent.dragLeave(space, { dataTransfer: fileDrag([pdf()]) });
  expect(screen.queryByText("释放以上传文件")).toBeNull();

  // 拖动文字等非文件内容不触发上传提示
  fireEvent.dragEnter(space, { dataTransfer: { types: ["text/plain"], files: [], dropEffect: "none" } });
  expect(screen.queryByText("释放以上传文件")).toBeNull();
});

it("拖入单个文件后带入上传弹窗，确认后完成上传", async () => {
  renderApp(["/app/teams/1/resources"]);
  await screen.findByRole("heading", { name: "资源空间" });
  const space = resourceSpace();

  fireEvent.dragEnter(space, { dataTransfer: fileDrag([pdf()]) });
  fireEvent.drop(space, { dataTransfer: fileDrag([pdf()]) });

  const dialog = await screen.findByRole("dialog", { name: "上传文件" });
  expect(within(dialog).getByText(/员工手册\.pdf ·/)).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "上传" })).toBeEnabled();

  fireEvent.click(within(dialog).getByRole("button", { name: "上传" }));
  await waitFor(() => expect(uploadBody).toBeInstanceOf(FormData));
  expect((uploadBody as unknown as FormData).get("file")).toMatchObject({ name: "员工手册.pdf" });
  expect(await screen.findByRole("heading", { name: "员工手册.pdf" })).toBeVisible();
  expect(screen.queryByRole("dialog", { name: "上传文件" })).toBeNull();
});

it("拖入不支持的文件类型时提示且不能上传", async () => {
  renderApp(["/app/teams/1/resources"]);
  await screen.findByRole("heading", { name: "资源空间" });
  const space = resourceSpace();

  const exe = new File(["MZ"], "病毒.exe", { type: "application/octet-stream" });
  fireEvent.drop(space, { dataTransfer: fileDrag([exe]) });

  const dialog = await screen.findByRole("dialog", { name: "上传文件" });
  expect(within(dialog).getByRole("alert")).toHaveTextContent("不支持该文件类型");
  expect(within(dialog).getByRole("button", { name: "上传" })).toBeDisabled();
});

it("一次拖入多个文件时要求逐个上传", async () => {
  renderApp(["/app/teams/1/resources"]);
  await screen.findByRole("heading", { name: "资源空间" });
  const space = resourceSpace();

  fireEvent.drop(space, { dataTransfer: fileDrag([pdf(), png()]) });

  const dialog = await screen.findByRole("dialog", { name: "上传文件" });
  expect(within(dialog).getByRole("alert")).toHaveTextContent("一次只能上传一个文件");
  expect(within(dialog).getByRole("button", { name: "上传" })).toBeDisabled();
});

it("上传弹窗内也可以把文件拖到虚线区域", async () => {
  renderApp(["/app/teams/1/resources"]);
  fireEvent.click(await screen.findByRole("button", { name: "上传文件" }));
  const dialog = await screen.findByRole("dialog", { name: "上传文件" });

  const zone = within(dialog).getByText("把文件拖到这里").parentElement;
  if (!zone) throw new Error("拖拽区域未渲染");
  fireEvent.drop(zone, { dataTransfer: fileDrag([png()]) });

  expect(await within(dialog).findByText(/照片\.png · 0\.0 KB/)).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "上传" })).toBeEnabled();
});
