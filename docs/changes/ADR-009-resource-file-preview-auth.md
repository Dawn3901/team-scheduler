# ADR-009：文件预览与下载的鉴权方式

- 日期：2026-11-29
- 关联：RESOURCE-2 / CR-018 / ADR-008
- 状态：**Proposed（随 CR-018 实施，待 A/B 批准）**

## 背景

资源空间要在线预览图片与 PDF。浏览器加载 `<img src>`、`<object data>` 与 `<a download>` 时**无法附加 `Authorization` 头**，因此带 Bearer 头的下载端点对这三种调用一律 401，表现为“破图”。

项目已有同类先例：头像走 `/users/{id}/avatar/{version}` 的**版本化路径**按路径鉴权，未登录也可读，因为头像本身不是敏感数据。但团队文件是**按团队隔离**的，不能公开。

## 决策

下载端点 `GET /teams/{team_id}/documents/{document_id}/download` 同时接受两种凭据：

1. `Authorization: Bearer <token>`（优先，供 API 客户端与 `fetch` 使用）；
2. `?token=<token>`（仅供浏览器原生的 `<img>` / `<object>` / `<a>` 使用）。

实现位于 `deps.get_current_user`：`token` 查询参数作为可选参数，仅当没有 Bearer 头时生效；其它所有端点调用该函数时都走默认空值，行为不变。

## 理由

- 不改前端存储方式（仍是 `localStorage` 单一令牌，与现状一致）；
- 不改 `/me/avatar/{version}` 那类**公开**接口的语义，团队文件仍然要求团队成员身份；
- 与“路径中带令牌”的既有做法（头像版本号）同一思路，只是更显式。

## 风险与缓解

| 风险 | 缓解 |
|---|---|
| 令牌出现在浏览器历史/Referer/代理日志 | 响应头 `Referrer-Policy: no-referrer`（全局已设）；预览地址不进入地址栏，仅作资源 URL；`?v=<version>` 变更即换 URL |
| 令牌长期有效（7 天） | 与现有令牌策略一致；退出登录后本地令牌被删除，旧 URL 仍可能有效直到过期 —— 与 Bearer 头同风险 |
| XSS 可读取令牌 | 令牌本就在 `localStorage`，XSS 已可读取，不新增风险 |

## 替代方案（未采用）

- **签名 URL（HMAC + 过期时间）**：更安全，但需要新配置项与签名校验，属于额外范围；
- **同源 Cookie 会话**：会引入 CSRF 面，且与现有 Bearer 模型不符；
- **`<object>` 用 fetch+blob**：可行但代码更复杂，且 `<a download>` 仍需处理。

## 影响

- `docs/03` 契约表中下载端点补充 `token` 查询参数说明；
- 新增 1 条测试：`?token=` 可下载、非成员 404、缺凭据 401、坏令牌 401；
- 不新增表、不新增端点、不改变令牌格式与有效期。
