#!/usr/bin/env bash
# TeamSync 每日备份：SQLite + 头像 + 团队资源文件。
# .env / AI_CREDENTIAL_KEY 不进入本备份，必须另行离线保管。
set -euo pipefail

DATA_DIR="${DATA_DIR:-/var/lib/teamsync}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/teamsync}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%F-%H%M)"

install -d -m 700 "$BACKUP_DIR"
DB_SNAPSHOT="$BACKUP_DIR/db-$STAMP.sqlite"

sqlite3 "$DATA_DIR/teamsync.db" ".backup '$DB_SNAPSHOT'"

tar -czf "$BACKUP_DIR/teamsync-$STAMP.tar.gz" \
  -C "$DATA_DIR" avatars files \
  -C "$BACKUP_DIR" "db-$STAMP.sqlite"
chmod 600 "$BACKUP_DIR/teamsync-$STAMP.tar.gz"
rm -f "$DB_SNAPSHOT"

find "$BACKUP_DIR" -name 'teamsync-*.tar.gz' -mtime "+$KEEP_DAYS" -delete
echo "backup written: $BACKUP_DIR/teamsync-$STAMP.tar.gz"
