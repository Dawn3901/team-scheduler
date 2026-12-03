# 恢复 TeamSync（IP + HTTP 部署）

1. 停服务：

   ```bash
   sudo systemctl stop teamsync
   ```

2. 解压备份到临时目录，确认包含 `avatars/`、`files/`、`db-*.sqlite`：

   ```bash
   mkdir -p /tmp/teamsync-restore
   tar -xzf /var/backups/teamsync/teamsync-YYYY-MM-DD-HHMM.tar.gz -C /tmp/teamsync-restore
   ls -R /tmp/teamsync-restore | head
   ```

3. 恢复数据库和文件：

   ```bash
   sudo install -o teamsync -g teamsync -m 600 \
     /tmp/teamsync-restore/db-*.sqlite /var/lib/teamsync/teamsync.db
   sudo rm -rf /var/lib/teamsync/avatars /var/lib/teamsync/files
   sudo install -d -o teamsync -g teamsync -m 700 \
     /var/lib/teamsync/avatars /var/lib/teamsync/files
   sudo cp -a /tmp/teamsync-restore/avatars/. /var/lib/teamsync/avatars/
   sudo cp -a /tmp/teamsync-restore/files/. /var/lib/teamsync/files/
   sudo chown -R teamsync:teamsync /var/lib/teamsync
   ```

4. 启动并自检：

   ```bash
   sudo systemctl start teamsync
   curl -fsS http://127.0.0.1:8000/health
   ```

5. AI 用户 Key 由 `AI_CREDENTIAL_KEY` 解密。恢复数据库时如果 `.env` 中的主密钥与备份时不同，用户会看到“AI 凭证无法解密”，需要重新保存自己的 Key。`.env` 不包含在数据备份中，请从离线密码库恢复。
