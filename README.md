# TeamSync（同频）

面向 3–20 人小团队的共享日程 + 轻量任务协作工具：团队日历、活动邀请/RSVP、忙闲冲突、任务截止、通知提醒、团队资源空间与 AI 助手。

三端共用一套 Web 功能：Web、Windows Electron 桌面壳、Android WebView 壳。本仓库是最终源码包，不包含测试、演示原型、部署材料和过程文档。

## 技术栈

- 服务端：Python 3.12、FastAPI、SQLAlchemy 2.0、Alembic、SQLite、WebSocket
- Web：React 19、Vite、TypeScript、TanStack Query
- 桌面：Electron 45、TypeScript、electron-builder
- Android：Kotlin、WebView、AlarmManager
- 共享：`packages/shared` 的 API Client、类型、日期工具

## 源代码清单

```text
team-scheduler/
├── README.md
├── Makefile
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── .env.example
├── .gitignore
│
├── server/
│   ├── app/                    # FastAPI 路由、服务、模型、schema、调度器
│   ├── migrations/             # Alembic 迁移
│   ├── data/.gitkeep
│   ├── alembic.ini
│   └── pyproject.toml
│
├── apps/
│   ├── web/
│   │   ├── src/                # React 页面、组件、hooks、lib
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vite.config.ts
│   │   └── eslint.config.js
│   ├── desktop/
│   │   ├── src/                # Electron main / preload / serverConfig
│   │   ├── assets/             # 安装包图标、托盘图标
│   │   ├── desktop.config.json # 远程服务器地址
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── mobile/todolist/
│       ├── app/src/            # Kotlin、Manifest、资源、WebView 壳
│       ├── app/build.gradle.kts
│       ├── gradle/             # 含 gradle-wrapper.jar
│       ├── gradle.properties
│       ├── gradlew / gradlew.bat
│       ├── build.gradle.kts
│       └── settings.gradle.kts
│
├── packages/shared/
│   ├── src/                    # API Client、WS、日期、类型
│   ├── package.json
│   └── tsconfig.json
│
├── scripts/
│   ├── init_env.py             # 生成 .env
│   └── build_android.mjs       # Android 构建入口
│
└── docs/
    └── 用户手册.md
```

## 环境要求

- Python 3.12+
- Node.js 22 + pnpm
- Windows 10/11（构建 Electron 安装包）
- JDK 17/21 + Android SDK 37（构建 Android APK）

## 启动服务端

```bash
# 1. 生成 .env（已有 .env 时不会覆盖）
python scripts/init_env.py

# 2. 安装依赖
cd server
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/WSL: source .venv/bin/activate
pip install -e .

# 3. 初始化数据库
alembic upgrade head

# 4. 启动（单进程）
uvicorn app.main:app --reload --port 8000
```

生产/静态托管时设置：

```dotenv
SERVE_WEB=1
WEB_DIST=apps/web/dist
```

## 启动 Web

```bash
pnpm install
pnpm --filter @teamsync/web dev
```

构建静态文件：

```bash
pnpm --filter @teamsync/web build
```

## 构建 Windows 桌面端

桌面端默认加载 `apps/desktop/desktop.config.json` 中的：

```text
https://teamsync.dawnzxx.icu/
```

构建：

```powershell
pnpm --filter @teamsync/desktop build
pnpm --filter @teamsync/desktop dist
```

输出：

```text
release\TeamSync-Setup-0.1.0.exe
release\TeamSync-0.1.0-portable.exe
```

安装包未签名，Windows 可能提示 SmartScreen。桌面端依赖网络，不提供离线数据。

## 构建 Android

在 Android Studio 打开：

```text
apps/mobile/todolist
```

或命令行：

```powershell
cd apps\mobile\todolist
.\gradlew.bat :app:assembleDebug
```

APK：

```text
apps\mobile\todolist\app\build\outputs\apk\debug\app-debug.apk
```

默认服务器地址在：

```text
apps/mobile/todolist/app/src/main/java/com/qba/todolist/MainActivity.kt
```

当前为 `https://teamsync.dawnzxx.icu/`。局域网调试可临时改为电脑 IP 或使用 `adb reverse`。

## 功能概览

- 账号注册/登录、团队创建与邀请码加入
- 团队日历、活动创建、邀请、RSVP、私密活动脱敏
- 忙闲视图、冲突提示与强制保存
- 任务负责人、状态、截止时间、逾期标记
- 站内通知、WebSocket 实时刷新、桌面系统通知
- 团队通告、对象内讨论、收件箱
- Markdown 文档、表格协作、文件上传/预览
- 个人日历、AI 助手、登录限流

## 已知限制

- 不做离线写入和离线数据缓存；断网时不能修改。
- Electron 安装包未签名，依赖网络；Linux/macOS 安装包未提供。
- Android 为 WebView 壳，当前未完成真机验收。
- 本源码包不包含测试文件、部署脚本、demo 原型和过程文档。
- 用户 AI Key 由服务端加密保存；生产必须使用 HTTPS。

## 文档

- [用户手册](docs/用户手册.md)
