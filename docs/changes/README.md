# 变更申请（CR）索引

> 状态以项目组最终签字为准；AI 起草不等于批准。编号不复用，拒绝/暂缓也保留记录。

| CR | 标题 | 状态 | 依赖 / 备注 |
|---|---|---|---|
| [CR-001](CR-001-p0-server-web.md) | 补齐既定 P0 的 server 与 Web 实现 | 已实施 | 历史记录 |
| [CR-002](CR-002-personal-calendar.md) | 个人日历（用户级） | **已批准 · 实施中**（A/B 2026-11-02 批准；2026-11-12 启动） | W4–W5 原排期，12/02 停止线；不含导入/个人任务/提醒 |
| [CR-003](CR-003-external-calendar-import.md) | 外部课表/ICS 导入（可选模块） | **暂缓** | 依赖 CR-002；待真实 ICS 样本 |
| [CR-004](CR-004-quick-add.md) | 自然语言快速添加（Quick Add） | **待定** | 规则版；个人目标依赖 CR-002 |
| [CR-005](CR-005-personal-tasks-ddl-import.md) | 个人任务与 DDL 导入 | **暂缓** | 依赖 CR-002；与 CR-003 一起评估 |
| [CR-006](CR-006-smart-find-free-time.md) | 智能找空闲（AVAIL-6） | **已实施 · 待验收**（PR #23，2026-11-11） | 由 CR-009 统一实施；先于 CR-002 |
| [CR-007](CR-007-rsvp-reconfirmation.md) | 活动变更重新确认（RSVP-6） | **已实施 · 待验收**（PR #23，2026-11-11） | 由 CR-009 统一实施；方案 A |
| [CR-008](CR-008-recurring-events.md) | 重复活动（EVT-10） | **已由 CR-009 实施 · 待验收**（PR #23，2026-11-11） | 原“暂缓”被 CR-009 覆盖；不另开实现 |
| [CR-009](CR-009-four-extensions.md) | 四项协作拓展（AVAIL-6 / EVT-10 / RSVP-6 / TASK-11） | **已实施 · 待验收**（PR #23，2026-11-11） | 含 ADR-002；覆盖 CR-006/007/008 |
| [CR-010](CR-010-calendar-semantic-colors-and-tutorial.md) | 日历颜色语义化与新手教程 | **用户要求 · 已实施 · 待 A/B 复核**（2026-11-11） | 改写 CAL-6；无 API/DB 变更 |
| [CR-011](CR-011-我的日程活动视图.md) | “我的日程”并入我参加的团队活动 | **用户要求 · 已实施 · 待 A/B 复核**（2026-11-12） | 只读投影，无迁移；契约 +1 操作 |
| [CR-012](CR-012-私密活动对参与者按个人活动着色.md) | 私密活动着色 + 我的日程任务视图 | **用户要求 · 已实施 · 待 A/B 复核**（2026-11-12） | 颜色为纯前端；任务视图新增 `/me/tasks`，契约 41 操作 |
| [CR-013](CR-013-个人日历视图改版.md) | 个人日历月/周/任务清单三视图 | **用户确认 · 实施中**（2026-11-14） | 新增 `/me/agenda`（契约 42）；移除 share_busy 开关 |
| [CR-014](CR-014-ai-assistant.md) | 可拖动 AI 日程助手 | **用户要求 · 已实施 · 待 A/B 复核**（2026-11-16） | 新增 `/teams/{id}/assistant/chat` 与 503 `AI_UNAVAILABLE`（契约 43） |
| [CR-015](CR-015-user-avatar-and-notification-merge.md) | 用户上传头像（AUTH-8）+ 同一活动同类通知合并 | **用户要求 · 已实施 · 待 A/B 复核**（2026-11-16） | 新增两个头像接口（契约 45）、迁移 `a71c4f0d2e93`、依赖 python-multipart；侧栏布局修复 |
| [CR-016](CR-016-team-messages-announcements.md) | 团队沟通一期：统一消息 + 通告 + 参与者备注 + 收件箱 | **用户确认 · 已实施 · 待 A/B 复核**（2026-11-17） | 5 张新表 + `event_participants.note`、迁移 `c8f21d4b7a90`、14 个新端点（契约 59）；见 [ADR-006](ADR-006-object-scoped-messaging.md) |
| [CR-018](CR-018-team-resource-files-and-sheets.md) | 团队资源空间：文件附件与可协作表格 | **用户授权 · 已实施 · 待 A/B 复核**（2026-11-29） | 新增 1 表 1 列、2 个端点；契约 66 |
| [CR-019](CR-019-personal-calendar-timezone.md) | 个人日历按用户时区渲染并保留事件描述 | **用户要求 · 已实施 · 待 A/B 复核**（2026-11-30） | `UserOut` 只增只读 `timezone`；无迁移/端点/错误码变更 |
| [CR-020](CR-020-resource-drag-upload.md) | 团队资源空间拖拽上传 | **用户要求 · 已实施 · 待 A/B 复核**（2026-12-02） | RESOURCE-3；纯前端交互，无接口/表/错误码变更 |
| [CR-021](CR-021-auth-login-rate-limit.md) | 登录失败限流（AUTH-7） | **用户要求 · 已实施 · 待 A/B 复核**（2026-12-02） | 429 `RATE_LIMITED` 实际启用；单进程内存计数，无迁移 |
| [CR-022](CR-022-ai-user-provider.md) | AI 助手支持用户自带 API | **已被 CR-023 取代**（2026-12-03） | 原 localStorage 方案不再使用；交互保留 |
| [CR-023](CR-023-ai-credentials-vault.md) | AI 凭证库、Chat 去 Key 与 Cookie 会话 | **用户要求 · 已实施 · 待 A/B 复核**（2026-12-03） | AES-GCM 凭证库、HttpOnly Cookie + CSRF、限流；迁移 `b7c9e2a1d4f6` |
| [CR-024](CR-024-desktop-remote-package.md) | 桌面端远程薄客户端与 Windows 安装包 | **用户要求 · 实施中 · 待验收**（2026-12-03） | 默认加载 HTTPS 服务端；electron-builder NSIS/portable；无 API/DB/WS 变更 |

> **本期排期顺序**：CR-006 → CR-007 → CR-002（2026-11-09 决定）。整体排期见 [六周计划 §5 P1 排期](../01-六周项目计划.md) 和 [W2 进度与 P1 排期](../dev/08-W2进度与P1排期-2026-11-09.md)；任一门禁风险时 P1 先让路。
>
> **2026-11-12 状态**：CR-006/007/008 与 TASK-11 已由 CR-009 实施；CR-002 个人日历已按用户要求启动实施（迁移 `6b4e82bbf137`、`/me/*` 端点与“我的日程”页面），另有 [ADR-004](ADR-004-个人日历与团队单日历边界.md) 待复核。自动化与验证记录见 [四项拓展记录](../dev/10-四项拓展实现与验证-2026-11-09.md)；人类评审/验收仍待 A/B。

## ADR 索引

| ADR | 标题 | 状态 | 说明 |
|---|---|---|---|
| ADR-002 | 四项协作拓展实施（与 CR-009 同文） | 已实施 · 待验收 | [CR-009](CR-009-four-extensions.md) |
| [ADR-003](ADR-003-实现现状与冻结基线差异.md) | 实现现状与冻结基线差异 | Proposed（待 A/B 批准） | APScheduler/Zustand/RHF/Zod/Tailwind/Radix/Capacitor 与当前实现的差异 |
| [ADR-004](ADR-004-个人日历与团队单日历边界.md) | 个人日历与“单团队单日历”边界 | Proposed（待 A/B 复核） | CR-002 的用户级忙碌层，不是团队多日历 |
| [ADR-006](ADR-006-object-scoped-messaging.md) | 团队沟通采用“对象内消息”，不做 IM | Proposed（待 A/B 复核） | CR-016；通告是对象、备注是字段级可见性、阻塞不改枚举 |

## 未立 CR / 明确暂不做

| 方向 | 处理 |
|---|---|
| 任务依赖（DAG、依赖图） | 已由 CR-009 纳入 TASK-11 实施；不再列为未立 CR |
| LMS 账号对接/服务端爬取 | 明确不做：凭据安全、ToS、维护成本 |
| 第三方插件运行时/插件市场 | 明确不做：安全与测试成本过高；只做内置可选模块 |
| Google/Outlook 双向同步 | 明确不做：超出单团队单日历范围 |
| 离线写入/CRDT | 明确不做：保持服务器权威 |
