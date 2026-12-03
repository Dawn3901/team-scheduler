# CR-022：AI 助手支持用户自带 API

- 日期：2026-12-02
- 状态：**已被 CR-023 取代**（2026-12-03；Key 改服务端加密凭证库，Chat 不再接收 provider）
- 关联：AI-1（CR-014）、NFR-2 安全、`docs/ai/02`
- 前置决定（用户 2026-12-02 明确要求）：不再由服务端 `.env` 的单一 Key 代表所有用户调用 DeepSeek；用户可以在 AI 助手中配置自己的 API。

## 1. 需求

原实现只读取服务端 `.env` 的 `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL`，所有用户共用项目组的 Key。本次改为：

1. 用户可在 AI 助手的「⚙ 设置」中填写自己的 **API Key、Base URL、模型**；
2. 保存后，后续对话使用该用户的配置；
3. 用户也可以点「使用服务器默认」回到 `.env` 配置；
4. 未配置任何 Key 时，助手提示不可用，不影响其他功能。

## 2. 范围

做：

- AI 助手头部新增设置入口；配置按用户 ID 存在本机 `localStorage`，不写入服务端数据库；
- 每次对话把配置放在请求体 `provider` 中临时发给服务端；服务端只在本次请求中使用，不落库、不写日志；
- 服务端 `provider` 缺失时回退 `.env`，保持旧客户端兼容；
- 用户 Base URL 只允许 **HTTPS 公网地址**；拒绝 localhost、私网/链路本地/保留 IP、单标签主机名、带账号/查询参数/锚点的地址；
- API Key 拒绝空值、超 512 字符和换行/回车，避免 header 注入；
- 新增 422 `VALIDATION_ERROR`（配置不合法）与 503 `AI_UNAVAILABLE`（供应商不可用）路径；
- 前端设置面板、清除配置、错误提示与本地存储说明。

不做：

- 不做服务端加密存储与跨设备同步（避免新增加密依赖和密钥管理）；
- 不做 OAuth/托管登录、供应商专用 SDK、余额查询；
- 不做本地 Ollama 等 HTTP/内网地址直连（安全取舍，见已知限制）；
- 不改数据库表、不改 WS 类型、不新增第三方依赖。

## 3. 契约

`POST /teams/{team_id}/assistant/chat` 请求体新增可选字段：

```json
{
  "messages": [{"role": "user", "content": "我的待办"}],
  "provider": {
    "api_key": "sk-...",
    "base_url": "https://api.deepseek.com",
    "model": "deepseek-chat"
  }
}
```

- `provider` 省略或为 `null`：使用服务端 `.env`；
- `provider` 存在：使用用户配置，`api_key` 必填；
- `400 VALIDATION_ERROR`：字段缺失/类型错误（Pydantic）；
- `422 VALIDATION_ERROR`：Base URL 不是 HTTPS 公网地址、Key 为空/含换行等业务校验；
- `503 AI_UNAVAILABLE`：未配置 Key、供应商不可用、返回格式异常；
- 响应结构不变；HTTP 操作数仍为 66；无迁移、无新依赖。

## 4. 实现

- `packages/shared/src/api/assistant.ts`：`AssistantProviderConfig` 与可选 `provider` 请求；
- `apps/web/src/components/AiAssistant.tsx`：设置面板、按用户 ID 存本机、清除、对话携带配置；
- `server/app/services/assistant.py`：`ProviderCredentials`、HTTPS 公网 URL 校验、Key 校验、`provider` 优先/`.env` 回退；
- 密钥不进入错误消息、响应或日志；供应商异常统一为通用提示；
- `.env.example` 与文档说明服务器默认配置仍是可选项。

## 5. 测试

- 后端：用户配置覆盖 `.env`、请求 URL/Authorization/模型正确、非法 Base URL 全部拒绝且不发起网络请求、端点接收/拒绝 `provider`、原有 AI 用例回归；
- 前端：打开设置、保存配置、对话请求携带 `provider`、切回服务器默认后不再携带、localStorage 清除；
- 全量 pytest / Vitest / typecheck / lint。

## 6. 验收

- 未配置时：提示不可用；服务器有 `.env` 时可对话；
- 配置自己的 HTTPS Key 后：对话使用该 Key/Base URL/模型，服务端无密钥持久化；
- 清除后恢复服务器默认；刷新/重新登录后，同一用户本机配置仍在；
- 非法 HTTP/localhost Base URL 被拒绝，且服务端不访问该地址；
- 日志、错误提示、响应中不出现 API Key。

## 7. A/B 复核

| 角色 | 姓名 | 结论 | 日期 |
|---|---|---|---|
| A 后端/数据/基础设施 | | | |
| B 前端/交互/三端/产品 | | | |

## 8. 实施记录（2026-12-02）

| 阶段 | 内容 |
|---|---|
| P1 | 后端 `ProviderCredentials`、URL/Key 校验、`provider` 接入与 `.env` 回退 |
| P2 | 前端设置面板、本机存储、请求携带/清除；CSS |
| P3 | 后端 14 条、前端 1 条新增用例；契约/用户手册/README/已知限制同步 |

验证：

- 后端定向 `tests/test_assistant.py` → **27 passed**；全量 pytest → **271 passed**；
- Web 全量 Vitest → **41 files / 155 tests passed**；
- Web/shared `tsc --noEmit`、ESLint、`ruff check server` → 通过；
- 未跑 Playwright/真机；本机配置的跨设备同步不在范围内。
