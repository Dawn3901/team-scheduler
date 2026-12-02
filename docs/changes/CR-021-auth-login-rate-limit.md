# CR-021：登录失败限流（AUTH-7）

- 日期：2026-12-02
- 状态：**用户要求 · 已实施 · 待 A/B 复核**
- 关联：AUTH-7、SEC-09、NFR-2、[已知限制](../已知限制.md)
- 前置决定（用户 2026-12-02 明确要求）：验收前完成登录失败限流，不再推迟为 P1 预留。

## 1. 需求 AUTH-7（已冻结的 P1）

同一客户端 IP + 同一用户名，60 秒内最多允许 **5 次登录失败**；第 6 次在进入密码校验前返回 `429 RATE_LIMITED`，并带 `Retry-After`。用户不存在与密码错误使用同一错误码，不能借限流差异枚举用户名。

## 2. 口径

- **计数对象**：`401 INVALID_CREDENTIALS`，即用户不存在或密码错误；成功登录清零；400/422/429/5xx 不计入。
- **key**：`(客户端 IP, username)`。username 使用登录请求去除首尾空格后的原值，不改变大小写语义。
- **窗口**：滑动窗口 60 秒；第 5 次失败仍返回 401，第 6 次返回 429。
- **429 响应**：沿用统一错误体 `{"code":"RATE_LIMITED","message":"登录尝试过于频繁，请稍后再试","details":{}}`，并带 `Retry-After: <秒>`。
- **存储**：单进程内存 `dict[(ip, username)] -> deque[monotonic 时间点]`，线程锁保护；重启清零，不跨进程共享。
- **IP 来源**：默认 `request.client.host`（直连真实来源）。仅当 `TRUST_PROXY_HEADERS=1` 时读取 `X-Forwarded-For` 最后一跳（Nginx `$proxy_add_x_forwarded_for` 追加的真实来源；取第一跳会被客户端伪造前缀绕过）；默认关闭，避免直连客户端伪造 IP。
- **内存**：每个 key 最多保留窗口内的失败点；每 60 秒清理一次过期 key，避免一次性用户名长期占用内存。

## 3. 契约

- 不新增/修改端点、请求/响应字段、数据库表或 WS 类型。
- `429 RATE_LIMITED` 已在 [docs/03](../03-概要设计说明书.md) 与 [docs/ai/02](../ai/02-接口与数据契约.md) 的错误码表中；本次只是从“预留”变为“实际返回”。
- 新增环境变量 `TRUST_PROXY_HEADERS`（默认 0），仅影响限流取 IP，不改变认证/JWT/密码策略。
- 部署仍强制单进程 `--workers 1`；限流计数不跨 worker/实例共享。

## 4. 实现

- `server/app/services/login_rate_limit.py`：`LoginRateLimiter`（滑动窗口、线程锁、过期清理、`Retry-After`）与 `client_ip()`。
- `server/app/routers/auth.py`：登录前 `check()`，401 后 `record_failure()`，成功后 `reset()`。
- `server/app/constants.py`：`LOGIN_FAILURE_LIMIT=5`、`LOGIN_FAILURE_WINDOW_SECONDS=60`。
- `server/app/config.py` + `.env.example`：`TRUST_PROXY_HEADERS`。
- 测试：`server/tests/test_login_rate_limit.py`（限流器/IP 解析）+ `server/tests/test_auth.py`（接口 429、按用户名隔离、成功清零、未知用户、可信反代 IP）。
- 前端无需改动：`friendlyMessage` 已把 `RATE_LIMITED` 显示为“操作太频繁，请稍后再试”。

## 5. 验收

- 连续 5 次错误密码 → 401；第 6 次 → 429 `RATE_LIMITED` + `Retry-After`；等待窗口后可再次尝试。
- 同一 IP 下不同用户名互不影响；同一用户名从不同 IP 互不影响（可信反代场景）。
- 成功登录后计数清零；未知用户名同样被限流。
- 默认不信任 `X-Forwarded-For`；直连伪造该头不能绕过。
- 现有 AUTH-1..4/6 用例与 `docs/ai/02` 契约测试保持通过。

## 6. A/B 复核

| 角色 | 姓名 | 结论 | 日期 |
|---|---|---|---|
| A 后端/数据/基础设施 | | | |
| B 前端/交互/三端/产品 | | | |

## 7. 实施记录（2026-12-02）

| 阶段 | 内容 |
|---|---|
| P1 | 限流器 + 登录路由接入 + 配置项 |
| P2 | 17 条后端用例（限流器/IP 解析/接口/配置默认值）；全量 pytest 回归 |
| P3 | 契约/部署/已知限制/验收清单同步 |

验证（2026-12-02，临时 Linux Python 3.14 环境，未改动仓库内 Windows venv）：

- 定向 pytest：`tests/test_login_rate_limit.py`、`tests/test_auth.py`、`tests/test_config.py` → **43 passed**；
- 全量 pytest：**257 passed**（0 失败）；
- `ruff check server` → **All checks passed**；
- CI 首轮失败：接口测试把 `Retry-After` 固定断言为 `60`，而 5 次 bcrypt 校验本身耗时约 1 秒时实际返回 `59`；已改为校验 `1 ≤ Retry-After ≤ 60`，精确的 `60`/`45` 秒由固定时钟单元测试覆盖，避免时间抖动。
- 前端无改动；不需要重新构建 Web。
- 未在 Windows `server/.venv` 复跑；验收机建议再跑一次 `make check` 并记录。
