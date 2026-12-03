# CR-023：AI 凭证库、Chat 去 Key 与 Cookie 会话

- 日期：2026-12-03
- 状态：**用户要求 · 已实施 · 待 A/B 复核**
- 关联：AI-1（CR-014 / CR-022）、NFR-2 安全、`docs/ai/02`、`docs/03`
- 取代：CR-022 的“Key 只存 localStorage、随请求临时转发”方案；CR-022 其余交互保留。

## 1. 背景

CR-022 把用户 API Key 存在浏览器 localStorage，并按用户 ID 隔离。该方案与 JWT 一样暴露在 XSS 下：任何注入脚本、浏览器扩展或共享电脑使用者都能读取长期 Key；前端“加密后存 localStorage”也没有意义，因为解密逻辑同样在攻击者可达的 JS 环境里。

## 2. 决定

### 2.1 服务端加密凭证库

新增 `ai_credentials` 表：

```text
user_id PK/FK users.id ON DELETE CASCADE
base_url, model
key_ciphertext, key_nonce
key_version
key_last4
created_at, updated_at
```

- AES-GCM；主密钥来自 `AI_CREDENTIAL_KEY`（32 字节 base64），**不写数据库、不提交仓库**。
- AAD 绑定 `user_id + key_version`；密文不能跨用户复用。
- 只存 `last4`；明文只在保存/调用供应商时短暂存在于进程内存。
- 轮换：`AI_CREDENTIAL_KEY_VERSION` + `AI_CREDENTIAL_KEY_PREVIOUS`；旧版本记录在读取时用当前版本重加密。

### 2.2 接口

```text
PUT    /me/ai-credentials   # 写入/替换，Key 只进不出
GET    /me/ai-credentials   # {configured,last4,base_url,model,updated_at,key_version}
DELETE /me/ai-credentials   # 204
```

- `POST /teams/{team_id}/assistant/chat` 删除 `provider` 字段；服务端按当前用户读取凭证，缺失时回退 `.env`。
- 配置非法 `422 VALIDATION_ERROR`；主密钥/供应商不可用 `503 AI_UNAVAILABLE`；超限 `429 RATE_LIMITED`。

### 2.3 限流

按用户单进程内存计数：`AI_RATE_PER_MINUTE`（默认 10/分钟）与 `AI_DAILY_QUOTA`（默认 200/天）。XSS 拿不到 Key，但仍可能代用户消耗额度，因此限流是必要配套。

### 2.4 会话 Cookie + CSRF

- 登录/注册写 `teamsync_session`（HttpOnly、SameSite=Lax、生产 `COOKIE_SECURE=1`）和 `teamsync_csrf`（可读，双提交）。
- Cookie 认证的非安全方法必须带 `X-CSRF-Token`；`Authorization: Bearer` 保持兼容，不要求 CSRF。
- 新增 `POST /auth/logout` 清除两个 Cookie；前端登录不再写 localStorage JWT，旧 `teamsync.token` 仅作回退。
- WebSocket 优先读取 Cookie；旧客户端仍可用 `?token=`。

### 2.5 旧 localStorage Key

检测到 `teamsync.ai.provider.<user_id>` 时只提示，不自动上传；用户必须显式点“迁移到服务端”或“删除本地 Key”。迁移成功/删除后清除 localStorage。

### 2.6 XSS 防护边界

- Web CSP 收紧：`script-src-attr 'none'`、`connect-src 'self'`、`frame-src 'none'`、`worker-src 'self'`；保留 `object-src 'self'` 供 PDF 预览。React 转义和只生成 React 节点的 Markdown 渲染不变，不引入 `dangerouslySetInnerHTML`。
- 依赖审计：CI 增加 `pip-audit` + `pnpm audit --prod`；漏洞优先升级，无法立即修复的登记 `security/audit-exemptions.json`（负责人 + 到期日），未登记豁免阻塞合并。
- 服务端凭证库降低“Key 被偷”的影响面，但不能阻止 XSS 代用户调用 AI；限流、CSP、依赖审计仍需保留。

## 3. 契约与迁移

- HTTP 操作 66 → 70：`POST /auth/logout`、`GET/PUT/DELETE /me/ai-credentials`。
- Chat 请求体移除可选 `provider`；旧客户端发送 `provider` 会被 `extra="forbid"` 拒绝。
- 新增迁移 `b7c9e2a1d4f6_ai_credentials`；新增依赖 `cryptography>=44,<47`。
- `.env.example` 新增 `AI_CREDENTIAL_KEY`、`AI_CREDENTIAL_KEY_PREVIOUS`、`AI_CREDENTIAL_KEY_VERSION`、`AI_RATE_PER_MINUTE`、`AI_DAILY_QUOTA`、`COOKIE_SECURE`。

## 4. 测试

- 凭证 PUT/GET/DELETE、`last4` 脱敏、响应/数据库无明文、跨用户隔离、非法 Key/Base URL 拒绝。
- Chat 不再接受 `provider`；限流 429；凭证解密后调用供应商；旧主密钥轮换重加密。
- 登录 Set-Cookie（HttpOnly/CSRF）、Cookie 写请求缺 CSRF 403、Bearer 不受 CSRF、登出清 Cookie。
- 前端：设置面板只提交 PUT、不再写 localStorage、对话 body 无 `provider`、旧 Key 显式迁移。
- 全量 pytest / Vitest / typecheck / lint / Playwright。

## 5. 风险与后续

- **不解决 XSS 本身**：攻击者仍可代用户调用 AI、读取用户可见数据；需要 CSP、限流、输入校验和依赖审计共同防护。
- 服务端被完全攻破（含主密钥）仍可能解密；生产应把主密钥放 KMS/Secret Manager，不与数据库同备份。
- 主密钥轮换需保留 `PREVIOUS` 直到所有记录被读取/重加密；长期未登录用户可能一直保留旧版本。
- 浏览器扩展、恶意依赖、用户主动粘贴 Key 到钓鱼页面不在应用可控范围。
- Playwright 需在 Windows 终端执行；当前 WSL 环境只验证了 `--list`。
