# TeamSync 服务端部署分支

这是从开发仓库收口出来的**VPS 部署分支**，只保留服务端运行、静态 Web 产物和部署配置。

- 运行形态：FastAPI + SQLite + 单进程，Caddy 反向代理。
- VPS **不需要 Node/pnpm**；`web/` 是预构建静态文件。
- 适用：IP + HTTP 的课程验收/临时演示；正式公网请加域名和 HTTPS。
- 开发、客户端、测试归档在 `main`，不在本分支。

## 目录

```text
server/           # FastAPI、迁移、依赖
web/              # 预构建 Web 静态文件
deploy/           # systemd、Caddy/Nginx、备份脚本
docs/部署文档.md  # 从零部署到 VPS 的完整步骤
.env.example      # 生产配置模板
scripts/init_env.py
```

## 快速开始

VPS 上按 [docs/部署文档.md](docs/部署文档.md) 操作，核心顺序：

```bash
# 1) 上传本分支到 /opt/teamsync
# 2) 安装 Python 依赖
sudo -u teamsync python3.12 -m venv /opt/teamsync/server/.venv
sudo -u teamsync /opt/teamsync/server/.venv/bin/pip install /opt/teamsync/server

# 3) 生成 .env（脚本会复制模板并生成 SECRET_KEY / AI_CREDENTIAL_KEY）
sudo -u teamsync python3 /opt/teamsync/scripts/init_env.py

# 4) 迁移
cd /opt/teamsync/server
sudo -u teamsync .venv/bin/alembic upgrade head

# 5) 启动
sudo cp /opt/teamsync/deploy/systemd/teamsync.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now teamsync
```

访问 `http://<VPS_IP>/`，首次注册的用户即可创建团队。

## Web 更新

VPS 不安装 Node。Web 有改动时：

1. 在 `main` 构建：`pnpm --filter @teamsync/web build`；
2. 把 `apps/web/dist/` 内容同步到本分支 `web/`；
3. 提交部署分支并更新 VPS。

## 重要限制

- **IP + HTTP 仅用于测试**：没有 TLS，登录 Cookie、密码和 JWT 在网络上不加密；不要输入真实 AI Key 或正式密码。
- `AI_CREDENTIAL_KEY` 是 AI 用户 Key 的服务端加密主密钥，必须与数据库分开保管；丢失后用户需要重新保存自己的 Key。
- 单进程、单 worker；不要开多副本。
- 备份必须包含数据库、`avatars/`、`files/`；`.env` 和 `AI_CREDENTIAL_KEY` 另行离线保管。
- 本分支不包含 `server/tests`；测试在 `main` 上运行。
