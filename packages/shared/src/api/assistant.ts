import type { EventInput } from "./work";
import { request } from "./client";

export interface AssistantMessage { role: "user" | "assistant"; content: string; }
export interface AssistantReply { answer: string; draft: EventInput | null; }

/** 用户自己的 OpenAI 兼容配置；只随单次请求发送，不写入服务端。 */
export interface AssistantProviderConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export function chatWithAssistant(
  teamId: number,
  messages: AssistantMessage[],
  provider?: AssistantProviderConfig | null,
) {
  return request<AssistantReply>(`/teams/${teamId}/assistant/chat`, {
    method: "POST",
    body: JSON.stringify({
      messages,
      ...(provider
        ? {
            provider: {
              api_key: provider.apiKey,
              base_url: provider.baseUrl,
              model: provider.model,
            },
          }
        : {}),
    }),
  }, { timeoutMs: 60_000 });
}
