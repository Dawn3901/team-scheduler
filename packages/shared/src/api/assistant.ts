import type { EventInput } from "./work";
import { request } from "./client";

export interface AssistantMessage { role: "user" | "assistant"; content: string; }
export interface AssistantReply { answer: string; draft: EventInput | null; }

/** 服务端只返回脱敏状态；完整 Key 永不回传浏览器。 */
export interface AssistantCredentialStatus {
  configured: boolean;
  last4: string | null;
  base_url: string | null;
  model: string | null;
  updated_at: string | null;
  key_version: number | null;
}

export function getAssistantCredentials(): Promise<AssistantCredentialStatus> {
  return request<AssistantCredentialStatus>("/me/ai-credentials");
}

export function saveAssistantCredentials(input: {
  apiKey: string;
  baseUrl: string;
  model: string;
}): Promise<AssistantCredentialStatus> {
  return request<AssistantCredentialStatus>("/me/ai-credentials", {
    method: "PUT",
    body: JSON.stringify({
      api_key: input.apiKey,
      base_url: input.baseUrl,
      model: input.model,
    }),
  });
}

export function deleteAssistantCredentials(): Promise<void> {
  return request<void>("/me/ai-credentials", { method: "DELETE" });
}

export function chatWithAssistant(teamId: number, messages: AssistantMessage[]) {
  return request<AssistantReply>(`/teams/${teamId}/assistant/chat`, {
    method: "POST",
    body: JSON.stringify({ messages }),
  }, { timeoutMs: 60_000 });
}
