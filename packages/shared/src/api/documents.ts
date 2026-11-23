import type { Paginated } from "../types";
import { request } from "./client";

export interface TeamDocumentSummary {
  id: number; team_id: number; title: string; excerpt: string;
  created_by: number; updated_by: number; creator_name: string; editor_name: string;
  version: number; created_at: string; updated_at: string; can_delete: boolean;
}
export interface TeamDocument extends TeamDocumentSummary { content: string; }
export interface DocumentInput { title: string; content: string; }
const base = (teamId: number) => `/teams/${teamId}/documents`;
export function listDocuments(teamId: number, q = "", offset = 0) {
  const query = new URLSearchParams({ q, limit: "20", offset: String(offset) });
  return request<Paginated<TeamDocumentSummary>>(`${base(teamId)}?${query}`);
}
export const getDocument = (teamId: number, id: number) => request<TeamDocument>(`${base(teamId)}/${id}`);
export const createDocument = (teamId: number, payload: DocumentInput) =>
  request<TeamDocument>(base(teamId), { method: "POST", body: JSON.stringify(payload) });
export const updateDocument = (teamId: number, id: number, payload: DocumentInput & { version: number }) =>
  request<TeamDocument>(`${base(teamId)}/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
export const deleteDocument = (teamId: number, id: number, version: number) =>
  request<void>(`${base(teamId)}/${id}?version=${version}`, { method: "DELETE" });
