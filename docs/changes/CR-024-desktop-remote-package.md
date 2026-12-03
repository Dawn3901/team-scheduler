# CR-024 · 桌面端远程薄客户端与 Windows 安装包

- 日期：2026-12-03
- 提出人：用户
- 关联需求：DESK-1、DESK-2、DESK-3、DESK-4（P0）
- 类型：技术 / 打包
- 优先级：高

## 1. 背景

服务端已通过 `https://teamsync.dawnzxx.icu` 对外提供 HTTPS/WSS。现有 Electron 壳默认用 `app://teamsync` 加载本地 `apps/web/dist`，而 Web API 使用相对路径 `/api/v1`；在 `app://` 下这些请求不会到达远端服务器，登录和实时通知失败。当前也没有 `electron-builder` 配置，无法交付 Windows 安装包。

## 2. 变更内容

- 桌面端默认改为**远程薄客户端**：加载 `desktop.config.json` 中的 HTTPS 服务器地址；托盘、关闭到托盘、系统通知和点击导航保持不变。
- 支持配置优先级：`--server-url=`（兼容旧 `--web-url=`）> `TEAMSYNC_SERVER_URL`（兼容旧 `TEAMSYNC_WEB_URL`）> `desktop.config.json`。
- 保留 `--local` 参数，用 `app://` 加载本地 `apps/web/dist`，用于离线 UI 冒烟；不改变旧本地模式代码。
- 安装包强制 HTTPS；只允许站点根地址，拒绝 URL 中的账号密码、路径、查询参数和锚点。
- 新增 `electron-builder` 配置：Windows x64 NSIS 安装包 + portable 单文件；输出到根目录 `release/`；无原生模块，关闭 `@electron/rebuild`；复用已安装 Electron，避免重复下载。
- 新增纯函数 `serverConfig.ts` 与 Node 内置测试，覆盖 HTTPS/HTTP、配置优先级和账号密码拒绝。
- 不修改 HTTP API、WS 类型、数据库、迁移或服务端代码。

## 3. 影响分析

- 范围：仅桌面端打包与启动配置；不新增业务功能。
- 进度：桌面端打包补齐 W5 缺口；不影响服务端。
- 数据：无表/迁移。
- 接口：无 API/WS 变更；桌面端加载同一套远端 Web。
- 权限/隐私：远程页面由已部署的 HTTPS 服务端提供；打包模式禁止 HTTP；`will-navigate` 改为精确 origin 比较，避免前缀绕过。
- 测试：`node --test` 覆盖地址解析；Windows 安装包、SmartScreen、真实通知需人工验证。
- 文档：README、`docs/03` §9.1、`docs/dev/01`、`docs/04`、`docs/ai/05`、`docs/已知限制`。
- 演示：桌面端可直接安装 exe，打开即进入 HTTPS 服务器；未签名会有 SmartScreen 提示。
- 风险：桌面端依赖网络，不是离线应用；服务器地址在 `resources/desktop.config.json`，换域名需修改并重新打包/分发配置。

## 4. 替代方案

1. **保留 `app://`，把 Web 的 API/WS 改为绝对远端地址**：可保留本地资源，但要改 API Base、WS URL、CORS、CSP 和打包资源；工作量大，且仍无离线数据能力。未采用。
2. **只提供开发命令 `electron . --web-url=...`**：不需要打包，但用户无法双击 exe；未采用。

## 5. 取舍

- 选择远程薄客户端，换取最小改动和可交付安装包；接受“必须联网”和“未签名”的限制。
- 安装包不内置 Web 构建，因此服务端更新 UI 后桌面端自动使用新版本；不需要每次重发 exe。
- 不把服务器地址写死进 main 代码；放在 `desktop.config.json`，安装后可编辑 `resources/desktop.config.json`。

## 6. 决策

- 结论：**批准**（用户明确要求“走远程薄客户端”）。
- 批准人：用户（2026-12-03）
- 实施负责人：AI/桌面端负责人
- 验收：Windows 上生成 NSIS/portable；安装后能登录 HTTPS 服务器、托盘、通知；真实弹窗需人工确认。

## 7. 验证记录

- `node apps/desktop/node_modules/typescript/bin/tsc -p apps/desktop/tsconfig.json --noEmit` → 通过。
- `node --test apps/desktop/tests/serverConfig.test.cjs` → 9 passed。
- Windows `pnpm install`、`pnpm --filter @teamsync/desktop dist` 与真机安装：待执行。
