import { PAGE_SIZE } from "../limits";
import type { Paginated } from "../types";
import { apiUrl, request } from "./client";

/** RESOURCE-1/2：资源类型。file 只能通过 uploadDocumentFile 创建。 */
export type DocumentKind = "markdown" | "spreadsheet" | "file";
export const DOCUMENT_KINDS: DocumentKind[] = ["markdown", "spreadsheet", "file"];

export interface DocumentFile {
  filename: string;
  mime: string;
  size: number;
  inline: boolean;
}
export interface TeamDocumentSummary {
  id: number; team_id: number; kind: DocumentKind; title: string; excerpt: string;
  created_by: number; updated_by: number; creator_name: string; editor_name: string;
  version: number; created_at: string; updated_at: string; can_delete: boolean;
  file: DocumentFile | null;
}
export interface TeamDocument extends TeamDocumentSummary { content: string; }
export interface DocumentInput {
  title: string;
  content: string;
  kind?: Exclude<DocumentKind, "file">;
}
const base = (teamId: number) => `/teams/${teamId}/documents`;
export function listDocuments(teamId: number, q = "", offset = 0) {
  const query = new URLSearchParams({ q, limit: String(PAGE_SIZE), offset: String(offset) });
  return request<Paginated<TeamDocumentSummary>>(`${base(teamId)}?${query}`);
}
export const getDocument = (teamId: number, id: number) => request<TeamDocument>(`${base(teamId)}/${id}`);
export const createDocument = (teamId: number, payload: DocumentInput) =>
  request<TeamDocument>(base(teamId), { method: "POST", body: JSON.stringify(payload) });
export const updateDocument = (teamId: number, id: number, payload: DocumentInput & { version: number }) =>
  request<TeamDocument>(`${base(teamId)}/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
export const deleteDocument = (teamId: number, id: number, version: number) =>
  request<void>(`${base(teamId)}/${id}?version=${version}`, { method: "DELETE" });

/** RESOURCE-2：上传文件资源（multipart，20 MB 上限由服务端再校验）。 */
export function uploadDocumentFile(teamId: number, file: File) {
  const body = new FormData();
  body.append("file", file, file.name);
  return request<TeamDocument>(`${base(teamId)}/files`, { method: "POST", body });
}

/**
 * RESOURCE-2：下载地址；inline=1 仅图片/PDF 会内联预览。
 * <img>/<object> 不能带 Authorization 头，所以把令牌放查询参数；
 * 与 `access_token` 放在路径里的做法一致（ADR-009）。
 */
export function documentFileUrl(
  teamId: number,
  id: number,
  inline = false,
  version = 0,
  token: string | null = null,
) {
  const query = new URLSearchParams({ inline: inline ? "1" : "0", v: String(version) });
  if (token) query.set("token", token);
  return apiUrl(`${base(teamId)}/${id}/download?${query}`);
}
