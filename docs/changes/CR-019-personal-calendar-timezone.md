# CR-019：个人日历按用户时区渲染并保留事件描述

- 日期：2026-11-30
- 状态：**用户要求按审查报告修复 · 已实施 · 待 A/B 复核**
- 关联：CR-002（个人日历）、CR-013（个人日历三视图）；审查报告 [19-硬编码与设计一致性审查](../dev/19-硬编码与设计一致性审查-2026-11-30.md) 的 T1/T2
- 契约影响：`UserOut` 新增只读字段 `timezone`；HTTP 操作数不变（66），无表结构/错误码/WS 类型变更

## 1. 背景

审查发现个人日历有两处问题：

1. `PersonalCalendarPage` 把展示时区写死为 `Asia/Shanghai`，但显示用 `new Date(iso)`（浏览器本地时区），表单/查询/任务分组又按上海时区计算；浏览器不在上海时，同一事件在日历和编辑弹窗里会表现为两个时间。
2. 点开个人事件编辑时，页面从 `/me/agenda` 的展示字段拼出一个 `PersonalEvent`，把 `description` 固定成 `null`；保存后原描述被清空。

后端个人日历的全天事件校验一直以 `users.timezone` 为准（`server/app/services/personal.py::_validate_times`），但 `UserOut` 没有把该字段返回给前端，前端只能猜。

## 2. 变更内容

| 项 | 内容 |
|---|---|
| 用户时区 | `UserOut` 新增只读 `timezone: string`（IANA，来源 `users.timezone`，默认 `Asia/Shanghai`）；登录、注册、`GET/PATCH /auth/me`、头像接口统一返回 |
| 前端类型 | `UserSummary` 新增可选 `timezone?: string`；旧服务端/缓存缺失时用浏览器 IANA 时区兜底（`userTimeZone()`） |
| 统一时区 | `PersonalCalendarPage` 用 `me.timezone` 作为唯一时区：初始日期、查询窗口、任务分组、月/周视图、编辑弹窗全部使用同一 zone |
| 墙上时间 | 个人事件/团队活动改用共享 `calendarDate(iso, zone)` 映射；任务 chip 固定落在截止日的 00:00→次日 00:00，不再用 `due_at + 24h` 跨天 |
| 编辑数据 | 新增 `/me/calendar` 查询（与团队日历共享 `["personal","cross",from,to]` 缓存）；点个人事件时用完整对象进入编辑，不再伪造 `description/color`；保存后同时刷新 agenda 与个人事件 |
| SPA 跳转 | 个人日历内的任务/团队活动跳转由 `window.location.assign` 改为 `useNavigate()`，不再整页刷新 |

不做：不新增/修改 `/me/agenda` 字段；不提供用户时区编辑 UI；不改数据库。

## 3. 影响分析

| 维度 | 影响 |
|---|---|
| 需求 | 修正 CAL-9 个人日历的时区与编辑口径，不新增需求编号 |
| 数据 | 无迁移；`users.timezone` 列已存在 |
| 接口 | `UserOut` 只新增只读字段，旧客户端可忽略；`/me/agenda`、`/me/calendar` 契约不变 |
| 兼容 | 旧服务端不返回 `timezone` 时，前端回退浏览器时区；旧客户端收到新字段不解析也不受影响 |
| 测试 | 后端 `test_auth.py` 断言新字段；shared `dates.test.ts` 覆盖 `userTimeZone` 兜底；Web `PersonalCalendarPage.test.tsx` 新增“编辑保留描述”与“按 /auth/me 时区计算议程窗口”两条用例 |
| 未覆盖 | 非上海时区的浏览器/数据库组合仍缺 E2E；用户时区目前无 UI 入口 |

## 4. 验收

- [x] 个人日历不再出现硬编码 `Asia/Shanghai`（`me.timezone` + 浏览器兜底）
- [x] 个人事件/团队活动/任务在月、周、任务清单三个视图使用同一时区
- [x] 编辑个人事件时描述不丢失，保存请求保留原描述
- [x] 任务截止 chip 只占截止日一天
- [x] 现有个人日历单测 + 新增回归用例通过
- [ ] A/B 复核（时区属于关键路径，按 AGENTS §1.1 需两人 review）

## 5. 验证记录

- `server/.venv/Scripts/python.exe -m pytest server/tests/test_auth.py -q` → 20 passed
- `server/.venv/Scripts/python.exe -m pytest -q` → **236 passed**
- `pnpm --filter @teamsync/shared exec vitest run src/dates.test.ts` → 5 passed
- `pnpm --filter @teamsync/web exec vitest run src/pages/PersonalCalendarPage.test.tsx` → 7 passed
- `pnpm --filter @teamsync/web test` → **32 files / 126 tests passed**
- `pnpm -r typecheck` / `pnpm -r lint` → exit 0（WSL pnpm store 锁警告不影响）
